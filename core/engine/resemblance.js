import { hash53 } from "./hash.js";

const FLAGS = { CNT_CODE: 0x20, CNT_INITIALIZED_DATA: 0x40, CNT_UNINITIALIZED_DATA: 0x80, MEM_EXECUTE: 0x20000000, MEM_READ: 0x40000000, MEM_WRITE: 0x80000000 };
const FLAG_MASK = Object.values(FLAGS).reduce((sum, flag) => (sum | flag) >>> 0, 0);
const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });
const round = (value) => value.toFixed(5);

export function byteEntropy(bytes) {
  if (!bytes.length) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) counts[bytes[i]]++;
  let sum = 0;
  for (const count of counts) if (count) sum -= (count / bytes.length) * Math.log2(count / bytes.length);
  return sum;
}

const cleanName = (bytes) => utf8.decode(bytes).replace(/^\0+|\0+$/g, "").replaceAll("\ufffd", "").toLowerCase();
const symbolName = (library, { name, ordinal }) => name || `ordinal${ordinal}`;

export function shapeOfPe(pe, size) {
  const { header } = pe;
  const libraries = new Map();
  for (const { library, symbols } of pe.imports) libraries.set(library, symbols.map((symbol) => symbolName(library, symbol)));
  return {
    size,
    wide: header.magic === 0x20b || pe.machine === 0x8664 || pe.machine === 0xaa64,
    linker: `${header.majorLinkerVersion}.${header.minorLinkerVersion}`,
    timestamp: pe.timestamp,
    codeSize: header.sizeOfCode,
    entry: header.addressOfEntryPoint,
    imageSize: header.sizeOfImage,
    sections: pe.sections.map((section) => ({
      name: cleanName(section.nameBytes),
      size: section.sizeOfRawData,
      memorySize: section.virtualSize,
      entropy: byteEntropy(pe.sectionData(section)),
      flags: (section.characteristics & FLAG_MASK) >>> 0,
    })),
    imports: [...libraries],
    exports: (pe.exports ?? []).map(({ name, ordinal }) => name || `ordinal${ordinal}`),
    rich: pe.richValues ?? [],
    overlay: pe.overlay.length,
  };
}

export function shapeOfDatasetRow(row) {
  const { coff, optional } = row.header;
  return {
    size: row.general.size,
    wide: optional.magic === 0x20b,
    linker: `${optional.major_linker_version}.${optional.minor_linker_version}`,
    timestamp: coff.timestamp,
    codeSize: optional.sizeof_code,
    entry: optional.address_of_entrypoint,
    imageSize: optional.sizeof_image,
    sections: (row.section.sections ?? []).map((section) => ({
      name: section.name.replace(/^\0+|\0+$/g, "").toLowerCase(),
      size: section.size,
      memorySize: section.vsize,
      entropy: section.entropy,
      flags: section.props.reduce((sum, name) => (sum | (FLAGS[name] ?? 0)) >>> 0, 0),
    })),
    imports: Object.entries(row.imports ?? {}).map(([library, names]) => [library, names.map((name) => name.replace(/^.*:(?=ordinal\d+$)/, ""))]),
    exports: row.exports ?? [],
    rich: (row.richheader ?? []).flat(),
    overlay: row.section.overlay?.size ?? 0,
  };
}

export const KINDS = ["build", "imports", "layout", "section", "exports", "toolchain"];

export function fingerprints(shape) {
  const found = [];
  const add = (kind, text) => found.push({ kind, key: hash53(`${kind}|${text}`) });
  const bits = shape.wide ? 64 : 32;
  const functions = shape.imports.flatMap(([library, names]) => names.map((name) => `${library.toLowerCase().replace(/\.(?:dll|ocx|sys|drv)$/, "")}.${name.toLowerCase()}`)).sort();
  const managed = functions.length <= 2 && functions.some((name) => name.startsWith("mscoree."));
  if (shape.codeSize && shape.timestamp) add("build", [bits, shape.linker, shape.timestamp, shape.codeSize, shape.entry].join());
  if (functions.length >= 8) add("imports", functions.join());
  const outline = shape.sections.map((s) => `${s.name}:${s.flags}:${s.memorySize}`).join();
  if (shape.sections.length > 1) add("layout", [bits, shape.linker, shape.codeSize, managed, outline].join());
  if (shape.exports.length >= 3) add("exports", [...shape.exports].sort().join());
  if (shape.rich.length >= 8 && functions.length >= 8) add("toolchain", [bits, shape.rich.join(), functions.length, shape.sections.map((s) => s.name).join()].join());
  for (const section of shape.sections) {
    if (section.size >= 2048 && section.memorySize >= 1024 && section.entropy > 1) add("section", [section.size, section.memorySize, round(section.entropy)].join());
  }
  return found;
}
