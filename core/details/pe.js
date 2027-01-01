import { parsePeFile, PeFormatError } from "../../ai/pefile.js";
import { toLatin1 } from "../bytes.js";
import { authentihash, imphash, md5, measurePiece, pieceReader, spread, UNREAD_PIECE } from "./hashes.js";
import { describeResources, listResources, readVersion } from "./resources.js";
import { readSignatures } from "./signature.js";
import { findTools } from "./tools.js";

const MACHINES = { 0x14c: ["Intel 386 or later", "Intel 80386"], 0x8664: ["x64", "x86-64"], 0xaa64: ["ARM64", "Aarch64"], 0x1c0: ["ARM", "ARM"], 0x1c4: ["ARM Thumb-2", "ARMv7 Thumb"], 0x200: ["Intel Itanium", "Intel Itanium"], 0xebc: ["EFI byte code", "EFI byte code"] };
const SUBSYSTEMS = {
  0: ["Unknown", null], 1: ["Native", "native"], 2: ["Windows GUI", "GUI"], 3: ["Windows command line", "console"], 5: ["OS/2 command line", "OS/2 CUI"], 7: ["POSIX command line", "POSIX CUI"],
  9: ["Windows CE", "Windows CE"], 10: ["EFI application", "EFI application"], 11: ["EFI boot service driver", "EFI boot service driver"], 12: ["EFI runtime driver", "EFI runtime driver"], 13: ["EFI ROM", "EFI ROM"], 14: ["Xbox", "XBOX"], 16: ["Windows boot application", "Windows boot application"],
};
const MAX_FUNCTIONS = 8192;

const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes, at) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;
const utf8 = new TextDecoder("utf-8");
const clean = (bytes) => utf8.decode(bytes).replace(/\0[^]*$/, "");
const date = (seconds) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const hexOf = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function richHeader(pe, bytes) {
  if (!pe.richValues?.length) return null;
  const start = 0x80;
  const end = toLatin1(bytes.subarray(start, 4096)).indexOf("Rich");
  if (end < 0) return null;
  const key = bytes.subarray(start + end + 4, start + end + 8);
  const plain = bytes.slice(start, start + end).map((byte, i) => byte ^ key[i & 3]);
  const entries = [];
  for (let i = 0; i + 1 < pe.richValues.length; i += 2) entries.push({ product: pe.richValues[i] >>> 16, build: pe.richValues[i] & 0xffff, count: pe.richValues[i + 1] });
  return { hash: md5(plain), entries };
}

export function debugFacts(pe, bytes) {
  const directory = pe.directories[6];
  const facts = { pdb: null, pdbId: null, repeatable: false };
  if (!directory?.virtualAddress) return facts;
  for (let i = 0; i < Math.min(directory.size / 28, 32); i++) {
    const entry = pe.dataAt(directory.virtualAddress + i * 28, 28);
    if (entry?.length !== 28) break;
    const kind = u32(entry, 12);
    const data = bytes.subarray(u32(entry, 24), u32(entry, 24) + u32(entry, 16));
    if (kind === 16) facts.repeatable = true;
    if (kind !== 2 || facts.pdb) continue;
    const signature = clean(data.subarray(0, 4));
    if (signature === "RSDS") {
      const guid = data.subarray(4, 20);
      const flip = (from, to) => hexOf(guid.slice(from, to).reverse());
      facts.pdb = clean(data.subarray(24));
      facts.pdbId = `${flip(0, 4)}-${flip(4, 6)}-${flip(6, 8)}-${hexOf(guid.subarray(8, 10))}-${hexOf(guid.subarray(10))}-${u32(data, 20)}`;
    } else if (signature === "NB10") facts.pdb = clean(data.subarray(16));
  }
  return facts;
}

function managedVersion(pe) {
  const directory = pe.directories[14];
  if (!directory?.virtualAddress) return null;
  const header = pe.dataAt(directory.virtualAddress, 72);
  if (!(header?.length >= 16)) return true;
  const root = pe.dataAt(u32(header, 8), 272);
  return root?.length > 16 && u32(root, 0) === 0x424a5342 ? clean(root.subarray(16, 16 + Math.min(255, u32(root, 12)))) || true : true;
}

const listFunctions = (libraries) => {
  let left = MAX_FUNCTIONS;
  return libraries.map(({ library, symbols }) => {
    const functions = symbols.slice(0, left).map(({ name, ordinal }) => name || `#${ordinal}`);
    left -= functions.length;
    return { library, count: symbols.length, functions };
  });
};

export async function peDetails(bytes, counts, attempt) {
  let pe;
  try {
    pe = parsePeFile(bytes, counts);
  } catch (error) {
    if (error instanceof PeFormatError) return null;
    throw error;
  }
  const { header } = pe;
  const plus = header.magic === 0x20b;
  const [machine, machineShort] = MACHINES[pe.machine] ?? [`Unknown (0x${pe.machine.toString(16)})`, `unknown processor 0x${pe.machine.toString(16)}`];
  const [subsystem, subsystemShort] = SUBSYSTEMS[header.subsystem] ?? [`Unknown (${header.subsystem})`, null];
  const isDll = (pe.characteristics & 0x2000) !== 0;
  const managed = pe.directories[14]?.virtualAddress ? await attempt("the .NET header", () => managedVersion(pe), true) : null;
  const magic = [
    `PE32${plus ? "+" : ""} executable`, isDll ? "(DLL)" : "", subsystemShort ? `(${subsystemShort})` : "", machineShort, managed ? "Mono/.Net assembly" : "",
  ].filter(Boolean).join(" ") + `, for MS Windows, ${pe.sectionCount} section${pe.sectionCount === 1 ? "" : "s"}`;

  const measured = pieceReader();
  const sections = pe.sections.map((section) => {
    const data = pe.sectionData(section);
    return {
      name: clean(section.nameBytes), virtualAddress: section.virtualAddress, virtualSize: section.virtualSize, rawSize: section.sizeOfRawData, rawOffset: section.pointerToRawData,
      ...(measured(data, measurePiece) ?? UNREAD_PIECE),
      flags: [[0x40000000, "read"], [0x80000000, "write"], [0x20000000, "execute"]].filter(([bit]) => section.characteristics & bit).map(([, name]) => name),
    };
  });
  const entrySection = pe.sections.findIndex((section) => pe.containsRva(section, header.addressOfEntryPoint));
  const rich = await attempt("the Rich header", () => richHeader(pe, bytes));
  const debug = await attempt("the debug data", () => debugFacts(pe, bytes), { pdb: null, pdbId: null, repeatable: false });
  const resourceList = await attempt("the resources", () => listResources(pe), []);
  const versionData = resourceList.find(({ type, bytes: data }) => type === 16 && data.length > 6);
  const signature = await attempt("the signature", () => readSignatures(bytes));
  const signed = bytes.length && pe.directories[4];
  const overlayStart = bytes.length - pe.overlay.length;
  const overlayIsSignature = Boolean(signed?.size && signed.virtualAddress === overlayStart && signed.virtualAddress + signed.size === bytes.length);

  return {
    magic,
    isDll,
    is64: plus,
    machine,
    subsystem,
    compiled: debug.repeatable ? null : date(pe.timestamp),
    compiledRaw: pe.timestamp,
    compiledIsHash: debug.repeatable,
    entryPoint: header.addressOfEntryPoint,
    entrySection: entrySection < 0 ? null : sections[entrySection].name,
    imageBase: header.imageBase,
    checksum: header.checkSum,
    authentihash: await attempt("the Authentihash", () => authentihash(bytes)),
    imphash: await attempt("the Imphash", () => imphash(pe.imports)),
    richHeader: rich,
    dotNet: managed ? { version: managed === true ? null : managed } : null,
    sections,
    imports: listFunctions(pe.imports),
    delayImports: listFunctions(pe.delayImports),
    exports: { count: pe.exports?.length ?? 0, functions: (pe.exports ?? []).slice(0, MAX_FUNCTIONS).map(({ name, ordinal }) => name || `#${ordinal}`) },
    resources: await attempt("the resource list", () => describeResources(resourceList), { count: 0, byType: {}, byLanguage: {}, items: [] }),
    version: versionData ? await attempt("the version details", () => readVersion(versionData.bytes)) : null,
    pdb: debug.pdb,
    pdbId: debug.pdbId,
    overlay: pe.overlay.length ? { offset: overlayStart, size: pe.overlay.length, entropy: spread(pe.overlay).entropy, isSignature: overlayIsSignature } : null,
    signature,
    tools: await attempt("the build tools", () => findTools(pe, bytes, { sectionNames: sections.map(({ name }) => name), rich, managed }), []),
  };
}
