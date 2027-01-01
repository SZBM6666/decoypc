import { readAuthenticode } from "./authenticode.js";
import { hashInto, hashNamesInto } from "./hashing.js";
import { byteCounts, parsePeFile, PeFormatError, PeUnreadable } from "./pefile.js";
import { analyzeStrings, pairwiseSum, PATTERN_NAMES } from "./strings.js";
import { warningIndex } from "./warnings.js";

export const FEATURE_COUNT = 2568;
export const BASIC_FEATURE_COUNT = 696;
export const LAYOUT = {
  general: 0,
  histogram: 7,
  byteEntropy: 263,
  strings: 519,
  header: 696,
  section: 770,
  imports: 994,
  exports: 2276,
  directories: 2405,
  rich: 2439,
  authenticode: 2472,
  warnings: 2480,
};
export const STRING_PATTERNS = PATTERN_NAMES;

const fround = Math.fround;
const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });

const MACHINES = [
  0, 0x14c, 0x162, 0x166, 0x168, 0x169, 0x184, 0x1a2, 0x1a3, 0x1a4, 0x1a6, 0x1a8, 0x1c0, 0x1c2, 0x1c4, 0x1d3, 0x1f0, 0x1f1, 0x200, 0x266, 0x284,
  0x284, 0x366, 0x466, 0x520, 0xcef, 0xebc, 0x5032, 0x5064, 0x5128, 0x6232, 0x6264, 0x8664, 0x9041, 0xaa64, 0xc0ee,
];
const SUBSYSTEMS = [0, 1, 2, 3, 5, 7, 8, 9, 10, 11, 12, 13, 14, 16];
const DOS_FIELDS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 36, 38];
const SECTION_FLAGS = [
  ["TYPE_DSECT", 0x1], ["TYPE_NOLOAD", 0x2], ["TYPE_GROUP", 0x4], ["TYPE_NO_PAD", 0x8], ["TYPE_COPY", 0x10], ["CNT_CODE", 0x20],
  ["CNT_INITIALIZED_DATA", 0x40], ["CNT_UNINITIALIZED_DATA", 0x80], ["LNK_OTHER", 0x100], ["LNK_INFO", 0x200], ["LNK_OVER", 0x400],
  ["LNK_REMOVE", 0x800], ["LNK_COMDAT", 0x1000], ["MEM_PROTECTED", 0x4000], ["NO_DEFER_SPEC_EXC", 0x4000], ["GPREL", 0x8000],
  ["MEM_FARDATA", 0x8000], ["MEM_SYSHEAP", 0x10000], ["MEM_PURGEABLE", 0x20000], ["MEM_16BIT", 0x20000], ["MEM_LOCKED", 0x40000],
  ["MEM_PRELOAD", 0x80000], ["ALIGN_1BYTES", 0x100000], ["ALIGN_2BYTES", 0x200000], ["ALIGN_4BYTES", 0x300000], ["ALIGN_8BYTES", 0x400000],
  ["ALIGN_16BYTES", 0x500000], ["ALIGN_32BYTES", 0x600000], ["ALIGN_64BYTES", 0x700000], ["ALIGN_128BYTES", 0x800000],
  ["ALIGN_256BYTES", 0x900000], ["ALIGN_512BYTES", 0xa00000], ["ALIGN_1024BYTES", 0xb00000], ["ALIGN_2048BYTES", 0xc00000],
  ["ALIGN_4096BYTES", 0xd00000], ["ALIGN_8192BYTES", 0xe00000], ["ALIGN_MASK", 0xf00000], ["LNK_NRELOC_OVFL", 0x1000000],
  ["MEM_DISCARDABLE", 0x2000000], ["MEM_NOT_CACHED", 0x4000000], ["MEM_NOT_PAGED", 0x8000000], ["MEM_SHARED", 0x10000000],
  ["MEM_EXECUTE", 0x20000000], ["MEM_READ", 0x40000000], ["MEM_WRITE", 0x80000000],
];

const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes, at) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;

function entropyOf(bytes, counts = byteCounts(bytes)) {
  const present = [];
  for (let byte = 0; byte < 256; byte++) if (counts[byte]) present.push({ count: counts[byte], first: bytes.indexOf(byte) });
  present.sort((a, b) => a.first - b.first);
  let entropy = 0;
  for (const { count } of present) {
    const share = count / bytes.length;
    entropy -= share * (Math.log(share) / Math.LN2);
  }
  return entropy;
}

function setNormalized(target, start, counts) {
  const single = Float32Array.from(counts);
  const sum = pairwiseSum(single, 0, single.length, fround);
  for (let i = 0; i < single.length; i++) target[start + i] = single[i] / sum;
}

function setGeneral(target, bytes, counts, isPe) {
  target[0] = bytes.length;
  target[1] = entropyOf(bytes, counts);
  target[2] = isPe ? 1 : 0;
  for (let i = 0; i < 4; i++) target[3 + i] = bytes[i] ?? 0;
}

const entropyTerms = new Float32Array(2049);
for (let count = 1; count <= 2048; count++) {
  const share = count / 2048;
  entropyTerms[count] = -share * fround(Math.log2(share));
}

function setByteEntropy(target, bytes) {
  const output = new Float64Array(256);
  const addWindow = (counts) => {
    const terms = [];
    for (let i = 0; i < 16; i++) if (counts[i]) terms.push(entropyTerms[counts[i]]);
    const entropy = fround(pairwiseSum(terms, 0, terms.length, fround) * 2);
    const row = Math.min(Math.trunc(fround(entropy * 2)), 15) * 16;
    for (let i = 0; i < 16; i++) output[row + i] += counts[i];
  };
  const countNibbles = (from, to) => {
    const counts = new Uint32Array(16);
    for (let i = from; i < to; i++) counts[bytes[i] >> 4]++;
    return counts;
  };
  if (bytes.length < 2048) addWindow(countNibbles(0, bytes.length));
  else {
    let previous = countNibbles(0, 1024);
    for (let start = 0; start + 2048 <= bytes.length; start += 1024) {
      const current = countNibbles(start + 1024, start + 2048);
      addWindow(previous.map((count, i) => count + current[i]));
      previous = current;
    }
  }
  setNormalized(target, LAYOUT.byteEntropy, output);
}

function setStrings(target, bytes) {
  const { strings, averageLength, characters, distribution, entropy, found } = analyzeStrings(bytes);
  const at = LAYOUT.strings;
  target[at] = strings;
  target[at + 1] = averageLength;
  target[at + 2] = characters;
  for (let i = 0; i < 96; i++) target[at + 3 + i] = distribution[i] / (characters || 1);
  target[at + 99] = entropy;
  target.set(found, at + 100);
}

function setHeader(target, pe) {
  const { header } = pe;
  const values = [
    pe.timestamp, pe.sectionCount, pe.numberOfSymbols, pe.optionalSize, pe.pointerToSymbolTable,
    Math.max(MACHINES.lastIndexOf(pe.machine), 0), Math.max(SUBSYSTEMS.indexOf(header.subsystem), 0),
    header.majorImageVersion, header.minorImageVersion, header.majorLinkerVersion, header.minorLinkerVersion,
    header.majorOperatingSystemVersion, header.minorOperatingSystemVersion, header.majorSubsystemVersion, header.minorSubsystemVersion,
    header.sizeOfCode, header.sizeOfHeaders, header.sizeOfImage, header.sizeOfInitializedData, header.sizeOfUninitializedData,
    header.sizeOfStackReserve, header.sizeOfStackCommit, header.sizeOfHeapReserve, header.sizeOfHeapCommit,
    header.addressOfEntryPoint, header.baseOfCode, header.imageBase, header.sectionAlignment, header.checkSum, header.numberOfRvaAndSizes,
  ];
  for (let bit = 0; bit < 16; bit++) values.push((pe.characteristics >> bit) & 1);
  for (let bit = 5; bit < 16; bit++) values.push((header.dllCharacteristics >> bit) & 1);
  for (const at of DOS_FIELDS) values.push(u16(pe.dos, at));
  values.push(u32(pe.dos, 60));
  target.set(values, LAYOUT.header);
}

const sectionName = (section) => {
  const { nameBytes } = section;
  let [from, to] = [0, nameBytes.length];
  while (from < to && !nameBytes[from]) from++;
  while (to > from && !nameBytes[to - 1]) to--;
  return utf8.decode(nameBytes.subarray(from, to)).replaceAll("\ufffd", "").toLowerCase();
};

function setSections(target, pe, fileSize) {
  const at = LAYOUT.section;
  const sections = pe.sections.map((section) => ({
    name: sectionName(section),
    size: section.sizeOfRawData,
    memorySize: section.virtualSize,
    entropy: entropyOf(pe.sectionData(section)),
    flags: SECTION_FLAGS.filter(([, flag]) => section.characteristics & flag).map(([name]) => name),
  }));
  let entry = "";
  pe.sections.forEach((section, i) => {
    if (pe.containsRva(section, pe.header.addressOfEntryPoint)) entry = sections[i].name;
  });
  for (let i = 0; entry === "" && i < sections.length; i++) {
    if (pe.sections[i].characteristics & 0x20000000) entry = sections[i].name;
  }
  const overlayEntropy = entropyOf(pe.overlay);
  const overlayRatio = pe.overlay.length / fileSize;
  const extremes = (values) => [values.reduce((a, b) => Math.max(a, b)), values.reduce((a, b) => Math.min(a, b))];
  target.set([
    sections.length,
    sections.filter(({ size }) => size === 0).length,
    sections.filter(({ name }) => name === "").length,
    sections.filter(({ flags }) => flags.includes("MEM_READ") && flags.includes("MEM_EXECUTE")).length,
    sections.filter(({ flags }) => flags.includes("MEM_WRITE")).length,
    ...extremes([...sections.map(({ entropy }) => entropy), overlayEntropy, 0]),
    ...extremes([...sections.map(({ size }) => size / fileSize), overlayRatio, 0]),
    ...extremes([...sections.map(({ size, memorySize }) => size / Math.max(memorySize, 1)), 0]),
  ], at);
  hashInto(target, at + 11, 50, sections.map(({ name, size }) => [name, size]));
  hashInto(target, at + 61, 50, sections.map(({ name, memorySize }) => [name, memorySize]));
  hashInto(target, at + 111, 50, sections.map(({ name, entropy }) => [name, entropy]));
  hashNamesInto(target, at + 161, 50, sections.flatMap(({ name, flags }) => flags.map((flag) => `${name}:${flag}`)));
  hashNamesInto(target, at + 211, 10, [entry]);
  target.set([pe.overlay.length, overlayRatio, overlayEntropy], at + 221);
}

function setImports(target, pe) {
  if (!pe.imports.length) return;
  const at = LAYOUT.imports;
  const byLibrary = new Map();
  for (const { library, symbols } of pe.imports) {
    byLibrary.set(library, symbols.map(({ name, ordinal }) => name || `${library}:ordinal${ordinal}`));
  }
  const libraries = [...new Set([...byLibrary.keys()].map((library) => library.toLowerCase()))];
  const functions = [...byLibrary].flatMap(([library, names]) => names.map((name) => `${library.toLowerCase()}:${name}`));
  target[at] = functions.length;
  target[at + 1] = libraries.length;
  hashNamesInto(target, at + 2, 256, libraries, false);
  hashNamesInto(target, at + 258, 1024, functions, false);
}

function setExports(target, pe) {
  if (!pe.exports?.length) return;
  target[LAYOUT.exports] = 128;
  hashNamesInto(target, LAYOUT.exports + 1, 128, pe.exports.map(({ name, ordinal }) => name || `ordinal${ordinal}`));
}

function setDirectories(target, pe) {
  const at = LAYOUT.directories;
  pe.directories.slice(0, -1).forEach(({ size, virtualAddress }, i) => {
    target[at + 2 * i] = size;
    target[at + 2 * i + 1] = virtualAddress;
  });
  target[at + 32] = pe.relocations ? 1 : 0;
  target[at + 33] = pe.dynamicRelocations ? 1 : 0;
}

function setRichHeader(target, pe) {
  const values = pe.richValues ?? [];
  if (!values.length) return;
  const pairs = [];
  for (let i = 0; i + 1 < values.length; i += 2) pairs.push([String(values[i]), values[i + 1]]);
  target[LAYOUT.rich] = pairs.length;
  hashInto(target, LAYOUT.rich + 1, 32, pairs);
}

function setAuthenticode(target, summary) {
  target.set([
    summary.signatures, summary.selfSigned, summary.emptyProgramName, summary.noCountersigner,
    summary.parseError, summary.longestChain, summary.latestSigningTime, summary.signingTimeDifference,
  ], LAYOUT.authenticode);
}

function setWarnings(target, pe) {
  const indexes = new Set([...pe.warnings].map(warningIndex).filter((index) => index >= 0));
  for (const index of indexes) target[LAYOUT.warnings + index] = 1;
  target[LAYOUT.warnings + 87] = indexes.size;
}

function openPe(bytes, counts) {
  try {
    return parsePeFile(bytes, counts);
  } catch (error) {
    if (error instanceof PeFormatError || error instanceof PeUnreadable) return null;
    throw error;
  }
}

export function extractFeatures(bytes, { basicOnly = false, onProgress = () => {} } = {}) {
  const target = new Float32Array(basicOnly ? BASIC_FEATURE_COUNT : FEATURE_COUNT);
  if (!bytes.length) return { features: target, pe: null };
  const counts = byteCounts(bytes);
  const pe = basicOnly ? null : openPe(bytes, counts);
  onProgress(0.15);
  setGeneral(target, bytes, counts, pe !== null);
  setNormalized(target, LAYOUT.histogram, counts);
  setByteEntropy(target, bytes);
  onProgress(0.35);
  setStrings(target, bytes);
  onProgress(0.75);
  if (pe) {
    setHeader(target, pe);
    setSections(target, pe, bytes.length);
    setImports(target, pe);
    setExports(target, pe);
    setDirectories(target, pe);
    setRichHeader(target, pe);
    setAuthenticode(target, readAuthenticode(bytes, pe.timestamp));
    setWarnings(target, pe);
  }
  onProgress(0.95);
  return { features: target, pe };
}
