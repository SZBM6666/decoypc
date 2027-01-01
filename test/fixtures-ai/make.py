import datetime
import importlib.util
import json
import os
import random
import struct
import sys

if len(sys.argv) != 5:
    sys.exit("Usage: python -I make.py <packages folder> <signify 0.7.1 folder> <EMBER2024 features.py> <models folder>")
packages, signify_folder, features_path, models_folder = sys.argv[1:]
sys.path[:0] = [signify_folder, packages]

import lightgbm
import numpy
from asn1crypto import core, keys, x509

here = os.path.dirname(os.path.abspath(__file__))
u16 = lambda value: struct.pack("<H", value & 0xFFFF)
u32 = lambda value: struct.pack("<I", value & 0xFFFFFFFF)
u64 = lambda value: struct.pack("<Q", value)
pad = lambda data, size: data + bytes(-len(data) % size)
FILE, MEMORY = 0x200, 0x1000


def rich_header(entries, key):
    words = [0x536E6144 ^ key, key, key, key]
    for value, count in entries:
        words += [value ^ key, count ^ key]
    return b"".join(map(u32, words)) + b"Rich" + u32(key) + bytes(8)


def build(sections, directories, entry, plus=False, dll=False, rich=b"", overlay=b"", stamp=0x65000000, subsystem=3, count=16):
    stub = b"MZ" + struct.pack("<13H", 0x90, 3, 0, 4, 0, 0xFFFF, 0, 0xB8, 0, 0, 0, 0x40, 0) + bytes(32)
    stub += u32(0x80 + len(rich)) + bytes.fromhex("0e1fba0e00b409cd21b8014ccd21") + b"This program cannot be run in DOS mode.\r\r\n$"
    head = pad(stub, 0x80)[:0x80] + rich
    optional_size = (112 if plus else 96) + 8 * count
    raw = len(pad(head + bytes(24 + optional_size + 40 * len(sections)), FILE))
    headers_size, table, body = raw, b"", b""
    for name, address, data, flags, virtual in sections:
        content = pad(data, FILE)
        table += name.ljust(8, b"\0") + struct.pack("<IIIIIIHHI", virtual or len(data), address, len(content), raw if content else 0, 0, 0, 0, 0, flags)
        body += content
        raw += len(content)
    image = max(address + max(virtual or 0, len(data)) for _, address, data, _, virtual in sections)
    optional = struct.pack("<HBBIIIII", 0x20B if plus else 0x10B, 14, 29, 0x400, 0x600, 0, entry, 0x1000)
    optional += u64(0x140000000) if plus else u32(0x2000) + u32(0x400000)
    optional += struct.pack("<IIHHHHHHIIIIHH", MEMORY, FILE, 6, 0, 1, 2, 6, 0, 0, (image + 0xFFF) & ~0xFFF, headers_size, 0, subsystem, 0x8160)
    optional += b"".join(map(u64 if plus else u32, (0x100000, 0x1000, 0x100000, 0x1000))) + u32(0) + u32(count)
    optional += b"".join(u32(a) + u32(s) for a, s in (directories.get(i, (0, 0)) for i in range(count)))
    file_header = struct.pack("<HHIIIHH", 0x8664 if plus else 0x14C, len(sections), stamp, 0, 0, optional_size, 0x2022 if dll else 0x102)
    return pad(head + b"PE\0\0" + file_header + optional + table, FILE) + body + overlay


def imports(base, libraries, plus):
    width, pack, flag = (8, u64, 1 << 63) if plus else (4, u32, 1 << 31)
    tables, names = b"", b""
    tables_at = base + 20 * (len(libraries) + 1)
    names_at = tables_at + sum(2 * width * (len(symbols) + 1) for _, symbols in libraries)
    descriptors = b""
    for library, symbols in libraries:
        thunks = b""
        for symbol in symbols:
            if isinstance(symbol, int):
                thunks += pack(flag | symbol)
            else:
                thunks += pack(names_at + len(names))
                names += pad(u16(0) + symbol.encode() + b"\0", 2)
        thunks += pack(0)
        first = tables_at + len(tables)
        descriptors += struct.pack("<IIIII", first, 0, 0, names_at + len(names), first + len(thunks))
        names += pad(library.encode() + b"\0", 2)
        tables += thunks * 2
    return descriptors + bytes(20) + tables + names


def exports(base, library, names, first):
    count = len(names)
    functions_at = base + 40
    names_at = functions_at + 4 * count
    named = [name for name in names if name]
    ordinals_at = names_at + 4 * len(named)
    text_at = ordinals_at + 2 * len(named)
    text, pointers, ordinals = library.encode() + b"\0", b"", b""
    for index, name in enumerate(names):
        if name:
            pointers += u32(text_at + len(text))
            ordinals += u16(index)
            text += name.encode() + b"\0"
    head = struct.pack("<IIHHIIIIIII", 0, 0, 0, 0, text_at, first, count, len(named), functions_at, names_at, ordinals_at)
    return head + b"".join(u32(0x1000 + 16 * i) for i in range(count)) + pointers + ordinals + text


def version_block(key, value, children=b"", text=False):
    head = key.encode("utf-16-le") + b"\0\0"
    body = pad(bytes(6) + head, 4) + value
    body = (pad(body, 4) if children else body) + children
    return pad(u16(len(body)) + u16(len(value) // 2 if text else len(value)) + u16(int(text)) + body[6:], 4)


def resources(base, leaves):
    kinds = sorted({kind for kind, _, _ in leaves})
    directory = lambda entries: bytes(12) + u16(0) + u16(len(entries)) + b"".join(u32(i) + u32(t) for i, t in entries)
    size = 16 + 8 * len(kinds) + sum(16 + 8 for _ in leaves) + sum(16 + 8 for _ in leaves)
    data_at, blob_at = size, size + 16 * len(leaves)
    root, seconds, thirds, records, blobs = [], b"", b"", b"", b""
    second_at = 16 + 8 * len(kinds)
    third_at = second_at + 24 * len(leaves)
    for index, (kind, name, data) in enumerate(leaves):
        root.append((kind, 0x80000000 | (second_at + 24 * index)))
        seconds += directory([(name, 0x80000000 | (third_at + 24 * index))])
        thirds += directory([(0x409, data_at + 16 * index)])
        records += struct.pack("<IIII", base + blob_at + len(blobs), len(data), 0, 0)
        blobs += pad(data, 4)
    return directory(root) + seconds + thirds + records + blobs


def certificate(subject, issuer, serial):
    name = lambda text: x509.Name.build({"common_name": text, "organization_name": "Fixture"})
    when = lambda year: x509.Time({"utc_time": datetime.datetime(year, 1, 1, tzinfo=datetime.timezone.utc)})
    public = keys.PublicKeyInfo({"algorithm": {"algorithm": "rsa"}, "public_key": keys.RSAPublicKey({"modulus": 0xC0FFEE1234567, "public_exponent": 65537})})
    body = {"version": "v3", "serial_number": serial, "signature": {"algorithm": "sha256_rsa"}, "issuer": name(issuer), "validity": {"not_before": when(2020), "not_after": when(2040)}, "subject": name(subject), "subject_public_key_info": public}
    return x509.Certificate({"tbs_certificate": body, "signature_algorithm": {"algorithm": "sha256_rsa"}, "signature_value": b"\1" * 32})


def der(tag, *parts):
    body = b"".join(parts)
    size = bytes([len(body)]) if len(body) < 128 else bytes([0x82]) + struct.pack(">H", len(body))
    return bytes([tag]) + size + body


def oid(text):
    return core.ObjectIdentifier(text).dump()


def signature(image_hash):
    sha256 = der(0x30, oid("2.16.840.1.101.3.4.2.1"), b"\5\0")
    rsa = der(0x30, oid("1.2.840.113549.1.1.1"), b"\5\0")
    chain = [certificate("Root", "Root", 1), certificate("Signer", "Root", 2)]
    attribute = lambda kind, value: der(0x30, oid(kind), der(0x31, value))
    moment = lambda text: der(0x17, text.encode())

    def signer(kind, extra, unsigned=b""):
        signed = [attribute("1.2.840.113549.1.9.3", oid(kind)), attribute("1.2.840.113549.1.9.4", der(4, image_hash)), *extra]
        issuer = der(0x30, chain[1].issuer.dump(), b"\2\1\2")
        return der(0x30, b"\2\1\1", issuer, sha256, der(0xA0, *signed), rsa, der(4, b"\2" * 32), unsigned)

    indirect = "1.3.6.1.4.1.311.2.1.4"
    counter = signer("1.2.840.113549.1.7.1", [attribute("1.2.840.113549.1.9.5", moment("240203040506Z"))])
    main = signer(indirect, [attribute("1.3.6.1.4.1.311.2.1.12", der(0x30, der(0xA0, der(0x80, "Fixture".encode("utf-16-be")))))], der(0xA1, attribute("1.2.840.113549.1.9.6", counter)))
    page = der(0x30, oid("1.3.6.1.4.1.311.2.1.15"), der(0x30, b"\3\1\0", der(0xA0, der(0xA2, der(0x80, b"")))))
    content = der(0x30, oid(indirect), der(0xA0, der(0x30, page, der(0x30, sha256, der(4, image_hash)))))
    signed_data = der(0x30, b"\2\1\1", der(0x31, sha256), content, der(0xA0, *(c.dump() for c in chain)), der(0x31, main))
    return der(0x30, oid("1.2.840.113549.1.7.2"), der(0xA0, signed_data))


def add_signature(image, plus):
    envelope = pad(signature(b"\3" * 32), 8)
    image = bytearray(pad(image, 8))
    at = struct.unpack_from("<I", image, 60)[0] + 24 + (112 if plus else 96) + 32
    image[at:at + 8] = u32(len(image)) + u32(len(envelope) + 8)
    return bytes(image) + u32(len(envelope) + 8) + u16(0x200) + u16(2) + envelope


def console32():
    code = bytes.fromhex("5589e583ec1031c0c9c3") * 40
    libraries = [("KERNEL32.dll", ["CreateFileW", "ReadFile", "ExitProcess", "GetLastError"]), ("WS2_32.dll", [1, 2, 23, 999]), ("helper.dll", [7, "Start"])]
    table = imports(0x2000, libraries, False)
    exported_at = 0x2000 + len(pad(table, 16))
    exported = exports(exported_at, "fixture.exe", ["Alpha", None, "Beta"], 5)
    text = b"Usage: fixture <file>\0https://example.com/help\0Error: file not found\0C:/temp/log.txt\0contact 192.168.10.20\0"
    data = pad(table, 16) + pad(exported, 16) + text
    sections = [(b".text", 0x1000, code, 0x60000020, None), (b".rdata", 0x2000, data, 0x40000040, None), (b".data", 0x3000, b"", 0xC0000040, 0x400)]
    return build(sections, {0: (exported_at, len(exported)), 1: (0x2000, 20 * 4)}, 0x1010, rich=rich_header([(0x01041F6F, 12), (0x00937809, 3)], 0x1234ABCD))


def signed64():
    plus = True
    code = bytes.fromhex("4883ec28e8000000004883c428c3cccc") * 64
    table = imports(0x2000, [("USER32.dll", ["MessageBoxW", "GetMessageW"]), ("KERNEL32.dll", ["GetModuleHandleW", "HeapAlloc"]), ("OLEAUT32.dll", [2, 6])], plus)
    unwind = bytes([1, 4, 1, 0, 4, 0x42, 0, 0])
    functions = struct.pack("<III", 0x1000, 0x1010, 0x3000) + struct.pack("<III", 0x1010, 0x1020, 0x3000)
    fixed = struct.pack("<13I", 0xFEEF04BD, 0x10000, 0x10002, 0, 0x10002, 0, 0x3F, 0, 0x40004, 1, 0, 0, 0)
    strings = version_block("040904b0", b"", b"".join(version_block(k, (v + "\0").encode("utf-16-le"), text=True) for k, v in [("CompanyName", "Fixture"), ("FileDescription", "Teszt \u00e1rv\u00edz"), ("ProductVersion", "1.2.0.1")]), True)
    info = version_block("VS_VERSION_INFO", fixed, version_block("StringFileInfo", b"", strings, True) + version_block("VarFileInfo", b"", version_block("Translation", u16(0x409) + u16(1200)), True))
    manifest = b"<?xml version='1.0'?><assembly xmlns='urn:schemas-microsoft-com:asm.v1' manifestVersion='1.0'></assembly>"
    tree = resources(0x4000, [(16, 1, info), (24, 1, manifest)])
    relocations = struct.pack("<II", 0x2000, 12) + u16(0xA010) + u16(0xA018)
    sections = [(b".text", 0x1000, code, 0x60000020, None), (b".rdata", 0x2000, table, 0x40000040, None), (b".pdata", 0x3000, pad(unwind, 16) + functions, 0x40000040, None), (b".rsrc", 0x4000, tree, 0x40000040, None), (b".reloc", 0x5000, relocations, 0x42000040, None)]
    image = build(sections, {1: (0x2000, 80), 2: (0x4000, len(tree)), 3: (0x3010, 24), 5: (0x5000, 12)}, 0x1000, plus, rich=rich_header([(0x01057F3A, 9)], 0x0BADF00D), subsystem=2)
    return add_signature(image, plus)


def packed32():
    noise = random.Random(2024).randbytes(40000)
    table = imports(0x2000, [("kernel32.dll", ["LoadLibraryA", "GetProcAddress"])], False)
    sections = [(b"UPX0", 0x1000, b"", 0xE0000080, 0x1000), (b".idata", 0x2000, table, 0xC0000040, None), (b"UPX1", 0x3000, noise, 0xE0000040, None)]
    words = b"powershell -enc cmd.exe /c download http://203.0.113.9/a password cookie wallet 1BoatSLRHtKNngkdXEeobR76b53LETtpyT\n"
    return build(sections, {1: (0x2000, 40)}, 0x9000, overlay=words * 3 + noise[:3000], stamp=0, subsystem=2)


def document():
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>", b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Annots [5 0 R] >>"]
    stream = b"BT /F1 12 Tf 20 100 Td (A small self-made document for tests) Tj ET\n" * 30
    objects += [b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"endstream", b"<< /Type /Annot /Subtype /Link /Rect [0 0 9 9] /A << /S /URI /URI (https://example.com/) >> >>"]
    out, places = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        places.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1) + b"".join(b"%010d 00000 n \n" % place for place in places)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, start)


spec = importlib.util.spec_from_file_location("features", features_path)
features = importlib.util.module_from_spec(spec)
spec.loader.exec_module(features)
extractor = features.PEFeatureExtractor()
models = {kind: lightgbm.Booster(model_file=os.path.join(models_folder, f"EMBER2024_{kind.upper()}.model")) for kind in ("pe", "pdf")}

plain = console32()
files = {"console32": plain, "signed64": signed64(), "packed32": packed32(), "cut-off": plain[:len(plain) - 700], "document": document()}
expected = {}
for name, data in files.items():
    with open(os.path.join(here, name + ".bin"), "wb") as output:
        output.write(data)
    raw = extractor.raw_features(data)
    vector = extractor.process_raw_features(raw)
    kind = "pdf" if name == "document" else "pe"
    expected[name] = {"model": kind, "score": float(models[kind].predict(vector[None])[0]), "features": {str(i): float(vector[i]) for i in numpy.flatnonzero(vector)}}
    print(name, len(data), expected[name]["score"], "imports", vector[994], "exports", vector[2276], "signature", vector[2472:2480].tolist(), raw["pefilewarnings"])
with open(os.path.join(here, "expected.json"), "w", newline="\n") as output:
    json.dump(expected, output, separators=(",", ":"))
