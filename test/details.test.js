import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { authentihash, fileDetails, imphash, md5, ssdeep, tlsh, tlshDistance } from "../core/details.js";
import { buildApk } from "./android-kit.js";
import { archive } from "./archives-kit.js";
import { zip } from "./files-kit.js";

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures-ai/${name}`, import.meta.url)));
const text = (value) => new TextEncoder().encode(value);
const noise = (size, seed, spread = 256) => {
  let state = seed;
  return Uint8Array.from({ length: size }, () => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) >>> 16) % spread);
};
const LARGE_TLSH = "7414123D4853F8DAAE988D0EA3453778DD1828D4D3929FC87522C5B0573EB69EC99CE0";
const TEXT_TLSH = "9EA19F9B1BB41C110A239118FD924EE336AD65CA935954DF11FF1F94573CA34E077D90";
const SMALL_TLSH = "2FE0EB176328C9430600A73C32F6388C0A0803B3ACEC36779A301198CAE039B886D12A";

test("MD5 matches Node for every length around a block", () => {
  for (const size of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 5000]) assert.equal(md5(noise(size, 9)), createHash("md5").update(noise(size, 9)).digest("hex"));
});

test("SSDEEP and TLSH match the reference programs", () => {
  assert.equal(ssdeep(noise(300, 1)), "6:GQRn/tIVIYQKbKeoRdXQ76nufcAN5WKXGe+UT/Is3yln:P86KbKBvQ76nRA6He+n1");
  assert.equal(ssdeep(noise(5000, 2, 60)), "96:ttF/9DysFPSGGTn3Fa+XeHgqN/xR+gMj8pYG+1AKzPzswkm:ttF/JFcZqERj8uG1Kzh7");
  assert.equal(ssdeep(noise(200000, 3)), "6144:qHIEVobOtnK0UqpzPX/RZNnTxvyEE3eXrq6/:r2gwKKpzHRZNVvyET");
  assert.equal(ssdeep(new Uint8Array(4096)), "3::");
  assert.equal(tlsh(noise(300, 1)), SMALL_TLSH);
  assert.equal(tlsh(noise(5000, 2, 60)), TEXT_TLSH);
  assert.equal(tlsh(noise(200000, 3)), LARGE_TLSH);
  assert.equal(tlsh(new Uint8Array(4096)), null);
  assert.equal(tlsh(noise(49, 1)), null);
});

test("TLSH distances match the reference program", () => {
  const changed = noise(200000, 3).fill(7, 50000, 52000);
  assert.equal(tlshDistance(LARGE_TLSH, LARGE_TLSH), 0);
  assert.equal(tlshDistance(`T1${LARGE_TLSH}`, tlsh(changed)), 18);
  assert.equal(tlshDistance(LARGE_TLSH, TEXT_TLSH), 781);
  assert.equal(tlshDistance(TEXT_TLSH, SMALL_TLSH), 456);
});

test("a program shows its structure, imports, resources and version", async () => {
  const result = await fileDetails("demo.exe", fixture("signed64.bin"));
  const { pe } = result;
  assert.equal(result.magic, "PE32+ executable (GUI) x86-64, for MS Windows, 5 sections");
  assert.equal(result.ssdeep, "48:CQga0Bkeu8dpWuxjB3XbB3rp8B3X331vzB36luPB33IG:1OBpeydXF9aXnJN6lux3IG");
  assert.equal(result.tlsh, "T1B1C13F1207EBB09DECEECAF390467B2DE434B77046B3970A6778005E986825AD63C765");
  assert.equal(pe.imphash, "a19013101d933ee55dc49ee93344ed8e");
  assert.equal(pe.richHeader.hash, "641ab30f97c95d2a8868384a19f8ad58");
  assert.deepEqual([pe.machine, pe.subsystem, pe.entryPoint, pe.entrySection, pe.compiled], ["x64", "Windows GUI", 4096, ".text", "2023-09-12T06:06:56.000Z"]);
  assert.equal(pe.sections[0].md5, "dd3cb3039acf26be00e710ba8ff545a0");
  assert.deepEqual([pe.sections[0].entropy, pe.sections[0].chi2, pe.sections[0].flags], [3, 35840, ["read", "execute"]]);
  assert.deepEqual(pe.imports[0], { library: "USER32.dll", count: 2, functions: ["MessageBoxW", "GetMessageW"] });
  assert.deepEqual(pe.resources.byType, { RT_VERSION: 1, RT_MANIFEST: 1 });
  assert.equal(pe.version.strings.FileDescription, "Teszt árvíz");
  assert.deepEqual([pe.overlay.offset, pe.overlay.size, pe.overlay.isSignature], [4608, 1056, true]);
  assert.deepEqual(pe.tools.map(({ name }) => name), ["Microsoft Linker", "Microsoft Visual C++"]);
  assert.deepEqual(result.unread, []);
});

test("the signature is described, compared with the file and never called verified", async () => {
  const bytes = fixture("signed64.bin");
  const { signature } = (await fileDetails("demo.exe", bytes)).pe;
  assert.equal(signature.status, "not verified");
  assert.deepEqual(signature.signatures[0].chain.map(({ name }) => name), ["Signer", "Root"]);
  assert.equal(signature.signatures[0].matchesFile, false);
  assert.equal(signature.signatures[0].signedAt, "2024-02-03T04:05:06.000Z");
  const digest = await authentihash(bytes);
  const place = Buffer.from(bytes).indexOf(Buffer.alloc(32, 3));
  const repaired = bytes.slice();
  repaired.set(Buffer.from(digest, "hex"), place);
  assert.equal((await fileDetails("demo.exe", repaired)).pe.signature.signatures[0].matchesFile, true);
});

test("Authentihash skips the checksum and the signature only", async () => {
  const bytes = fixture("signed64.bin");
  const digest = await authentihash(bytes);
  const at = new DataView(bytes.buffer, bytes.byteOffset).getUint32(60, true) + 24;
  const edited = (place) => { const copy = bytes.slice(); copy[place] ^= 1; return copy; };
  assert.equal(await authentihash(edited(at + 64)), digest);
  assert.equal(await authentihash(edited(bytes.length - 1)), digest);
  assert.notEqual(await authentihash(edited(1100)), digest);
  assert.deepEqual((await Promise.all(["MD5", "SHA1", "SHA-256"].map((name) => authentihash(bytes, name)))).map((value) => value.length), [32, 40, 64]);
  assert.equal(await authentihash(text("not a program")), null);
});

test("Imphash follows the usual spelling rules", () => {
  const plain = createHash("md5").update("ws2_32.socket,comctl32.ord17").digest("hex");
  assert.equal(imphash([{ library: "WS2_32.dll", symbols: [{ name: "Socket" }] }, { library: "COMCTL32.DLL", symbols: [{ ordinal: 17 }] }]), plain);
  assert.equal(imphash([]), null);
});

function elf() {
  const bytes = Buffer.alloc(0x300);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  bytes.writeUInt16LE(3, 16); bytes.writeUInt16LE(62, 18); bytes.writeBigUInt64LE(0x1000n, 24); bytes.writeBigUInt64LE(64n, 32); bytes.writeUInt16LE(56, 54); bytes.writeUInt16LE(3, 56);
  const program = (index, type, offset, size) => { const at = 64 + index * 56; bytes.writeUInt32LE(type, at); bytes.writeBigUInt64LE(BigInt(offset), at + 8); bytes.writeBigUInt64LE(BigInt(offset), at + 16); bytes.writeBigUInt64LE(BigInt(size), at + 32); };
  program(0, 1, 0, 0x300); program(1, 3, 0x200, 28); program(2, 2, 0x240, 48);
  bytes.write("/lib64/ld-linux-x86-64.so.2\0", 0x200); bytes.write("\0libc.so.6\0", 0x2a0);
  [[5n, 0x2a0n], [1n, 1n], [0n, 0n]].flat().forEach((value, i) => bytes.writeBigUInt64LE(value, 0x240 + i * 8));
  return new Uint8Array(bytes);
}

function macho() {
  const bytes = Buffer.alloc(120);
  [0xfeedfacf, 0x100000c, 0, 2, 2, 88, 0, 0].forEach((value, i) => bytes.writeUInt32LE(value, i * 4));
  [50, 24, 1, 0xd0100, 0, 0].forEach((value, i) => bytes.writeUInt32LE(value, 32 + i * 4));
  [12, 56, 24].forEach((value, i) => bytes.writeUInt32LE(value, 56 + i * 4));
  bytes.write("/usr/lib/libSystem.B.dylib", 80);
  return new Uint8Array(bytes);
}

test("Linux and macOS programs", async () => {
  const linux = await fileDetails("tool", elf());
  assert.equal(linux.magic, "ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped");
  assert.deepEqual(linux.elf.libraries, ["libc.so.6"]);
  const mac = await fileDetails("tool", macho());
  assert.equal(mac.magic, "Mach-O 64-bit arm64 executable");
  assert.deepEqual([mac.macho.slices[0].minimumSystem, mac.macho.slices[0].libraries], ["13.1", ["/usr/lib/libSystem.B.dylib"]]);
});

test("Android apps and Java programs", async () => {
  const { apk, type } = await fileDetails("demo.apk", buildApk({ permissions: ["READ_SMS"] }));
  assert.equal(type, "Android app");
  assert.deepEqual([apk.packageName, apk.label, apk.permissions.length, apk.signer.name], ["com.example.demo", "Demo", 1, "Demo"]);
  const { jar, archive: files } = await fileDetails("demo.jar", zip([["META-INF/MANIFEST.MF", "Manifest-Version: 1.0\r\nMain-Class: demo.Ma\r\n in\r\n\r\n"], ["demo/Main.class", Uint8Array.of(0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 61)]]));
  assert.deepEqual([jar.mainClass, jar.classes, jar.javaVersion, files.files], ["demo.Main", 1, 17, 2]);
});

test("documents", async () => {
  const pdf = await fileDetails("a.pdf", text("%PDF-1.6\n1 0 obj<</Title(A \\(b\\) \\303)/Author<FEFF0041>/CreationDate(D:20240203040506Z)>>endobj\n2 0 obj<</Type/Page>>endobj\n3 0 obj<</Type/Pages>>endobj\n4 0 obj<</S/JavaScript/JS(x)>>endobj"));
  assert.deepEqual([pdf.pdf.version, pdf.pdf.pages, pdf.pdf.title, pdf.pdf.author, pdf.pdf.created, pdf.pdf.scripts], ["1.6", 1, "A (b) Ã", "A", "2024-02-03 04:05:06", 2]);
  const word = await fileDetails("a.docx", zip([["[Content_Types].xml", "<Types/>"], ["word/document.xml", "<w/>"], ["word/vbaProject.bin", "x"], ["docProps/core.xml", "<c><dc:title>R &amp; D</dc:title><dc:creator>Someone</dc:creator></c>"], ["docProps/app.xml", "<P><Application>Writer</Application><Pages>3</Pages></P>"]]));
  assert.equal(word.type, "Word document");
  assert.deepEqual([word.office.title, word.office.author, word.office.program, word.office.pages, word.office.macros], ["R & D", "Someone", "Writer", 3, true]);
});

test("archives and plain files", async () => {
  assert.deepEqual((await fileDetails("a.cab", archive("tool.cab"))).archive.names, [{ name: "tool.py", size: 15 }]);
  assert.equal((await fileDetails("a.zip", archive("aes.zip"))).archive.encrypted, true);
  assert.equal((await fileDetails("a.rar", archive("plain.rar"))).type, "RAR archive");
  assert.equal((await fileDetails("a.7z", archive("plain.7z"))).type, "7z archive");
  assert.equal((await fileDetails("a.gz", new Uint8Array(gzipSync(text("hello"))))).archive.unpackedSize, 5);
  assert.equal((await fileDetails("a.py", text("#!/usr/bin/env python3\nprint(1)\n"))).magic, "python3 script, ASCII text executable");
  assert.equal((await fileDetails("a.bin", Uint8Array.of(0, 1, 2, 200))).type, "Unknown file type");
  const empty = await fileDetails("empty", new Uint8Array());
  assert.deepEqual([empty.size, empty.md5, empty.ssdeep, empty.tlsh, empty.entropy], [0, "d41d8cd98f00b204e9800998ecf8427e", null, null, 0]);
});

test("results are plain JSON", async () => {
  for (const bytes of [fixture("signed64.bin"), elf(), macho(), buildApk({}), archive("tool.cab")]) {
    const result = await fileDetails("a", bytes);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  }
});

test("the slow similarity hashes can be left out", async () => {
  const result = await fileDetails("demo.exe", fixture("signed64.bin"), { similarity: false });
  assert.deepEqual([result.ssdeep, result.tlsh, result.md5], [null, null, "29367586e497ad2d3ee5fd745b42f8cc"]);
});

test("damaged files never throw", async () => {
  const samples = [fixture("signed64.bin"), fixture("console32.bin"), fixture("packed32.bin"), fixture("cut-off.bin"), elf(), macho(), buildApk({}), archive("tool.cab"), archive("plain.rar"), text("%PDF-1.6 1 0 obj<</Title(A\\"), new Uint8Array(gzipSync(text("hello")))];
  const random = noise(20000, 77);
  let at = 0;
  for (const sample of samples) {
    for (let round = 0; round < 40; round++) {
      const copy = sample.slice(0, round % 4 ? sample.length : (random[at++ % 20000] * sample.length) >> 8);
      for (let i = 0; i < 1 + (round % 9); i++) copy[Math.floor(((random[at++ % 20000] * 256 + random[at++ % 20000]) / 65536) * Math.min(copy.length, round % 2 ? 1024 : copy.length))] = random[at++ % 20000];
      assert.equal((await fileDetails("damaged", copy)).size, copy.length);
    }
  }
});
