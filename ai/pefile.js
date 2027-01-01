import { ordinalName } from "./ordinals.js";

export class PeFormatError extends Error {}
export class PeUnreadable extends Error {}

const PE32 = 0x10b;
const PE32_PLUS = 0x20b;
const MAX_STRING_LENGTH = 0x100000;
const MAX_IMPORT_SYMBOLS = 0x2000;
const MAX_NAME_LENGTH = 0x200;
const MAX_SECTIONS = 0x800;
const MAX_RESOURCE_ENTRIES = 0x8000;
const MAX_RESOURCE_DEPTH = 32;
const MAX_SYMBOL_EXPORTS = 0x2000;
const MAX_TEXT_WORK = 2 ** 28;
const MAX_SECTION_WORK = 2 ** 31;
const MAX_ADDRESS_SPREAD = 128 * 2 ** 20;

const DIRECTORY = { export: 0, import: 1, resource: 2, exception: 3, security: 4, relocation: 5, debug: 6, tls: 9, loadConfig: 10, boundImport: 11, delayImport: 13 };

const LOAD_CONFIG_32 = [4, 4, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];
const LOAD_CONFIG_64 = [4, 4, 2, 2, 4, 4, 4, 8, 8, 8, 8, 8, 8, 4, 2, 2, 8, 8, 8, 8, 8, 8, 8, 8, 4, 2, 2, 4, 4, 8, 8, 8, 8, 8, 8, 8, 8, 4, 2, 2, 8, 4, 4, 8, 8, 8, 8, 8, 8, 8, 8, 8];
const RELOC_TABLE_OFFSET_FIELD = 37;

const allow = (text) => {
  const table = new Uint8Array(256);
  for (const char of text) table[char.charCodeAt(0)] = 1;
  return table;
};
const ALPHANUMERIC = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const FILE_NAME = allow(`${ALPHANUMERIC}!#$%&'()-@^_\`{}~+,.;=[]:\\/`);
const FUNCTION_NAME = allow(`${ALPHANUMERIC}._?@$()<>`);
const EXPORT_NAME = allow(`${ALPHANUMERIC}!"#$%&'()*+,-./:<>?[\\]^_\`{|}~@`);
const PRINTABLE = new Uint8Array(256);
for (let i = 32; i < 127; i++) PRINTABLE[i] = 1;
for (let i = 9; i < 14; i++) PRINTABLE[i] = 1;

const consistsOf = (bytes, table) => {
  for (let i = 0; i < bytes.length; i++) if (!table[bytes[i]]) return false;
  return true;
};
const latin1 = new TextDecoder("latin1");
const text = (bytes) => latin1.decode(bytes);
const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes, at) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
const u64 = (bytes, at) => u32(bytes, at + 4) * 0x100000000 + u32(bytes, at);
const allZero = (bytes) => {
  for (let i = 0; i < bytes.length; i++) if (bytes[i]) return false;
  return true;
};
const slice = (bytes, start, end = bytes.length) => {
  const clamp = (value) => Math.min(Math.max(value < 0 ? value + bytes.length : value, 0), bytes.length);
  const from = clamp(start);
  return bytes.subarray(from, Math.max(clamp(end), from));
};
const isPowerOfTwo = (value) => value !== 0 && (value & (value - 1)) === 0;
const alignVersion = (offset, base) => (((offset + base + 3) & 0xfffffffc) >>> 0) - ((base & 0xfffffffc) >>> 0);

const decodeWide = (bytes) => {
  let value = "";
  let utf8Length = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const unit = u16(bytes, i);
    value += String.fromCharCode(unit);
    utf8Length += unit < 0x80 ? 1 : unit < 0x800 ? 2 : unit >= 0xd800 && unit < 0xe000 ? 6 : 3;
  }
  return { value, utf8Length };
};

export function byteCounts(bytes) {
  const counts = new Float64Array(256);
  const lanes = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const [a, b, c, d] = lanes;
  const even = bytes.length & ~3;
  for (let i = 0; i < even; i += 4) {
    a[bytes[i]]++;
    b[bytes[i + 1]]++;
    c[bytes[i + 2]]++;
    d[bytes[i + 3]]++;
  }
  for (let i = even; i < bytes.length; i++) a[bytes[i]]++;
  for (let i = 0; i < 256; i++) counts[i] = a[i] + b[i] + c[i] + d[i];
  return counts;
}

export function parsePeFile(data, counts = byteCounts(data)) {
  const warnings = new Set();
  const warn = (message) => warnings.add(message);

  const unpack = (bytes, size) => {
    if (bytes.length < size) {
      warn("Corrupt header ");
      return null;
    }
    return bytes.length > size ? bytes.subarray(0, size) : bytes;
  };

  counts.forEach((count, byte) => {
    if (count / data.length > (byte === 0 ? 0.5 : 0.15)) warn("Byte 0x");
  });

  const dos = data.subarray(0, 64);
  if (dos.length !== 64) throw new PeFormatError("Truncated DOS header");
  if (u16(dos, 0) !== 0x5a4d) throw new PeFormatError("DOS header magic not found");
  const ntOffset = u32(dos, 60);
  if (ntOffset > data.length) throw new PeFormatError("Invalid e_lfanew");
  const nt = unpack(slice(data, ntOffset, ntOffset + 8), 4);
  if (!nt || u32(nt, 0) !== 0x4550) throw new PeFormatError("Invalid NT headers signature");
  const file = unpack(slice(data, ntOffset + 4, ntOffset + 36), 20);
  if (!file) throw new PeFormatError("File header missing");

  const machine = u16(file, 0);
  const sectionCount = u16(file, 2);
  const optionalSize = u16(file, 16);
  const optionalOffset = ntOffset + 24;
  const readOptional = (size, window, minimum) => {
    const exact = unpack(slice(data, optionalOffset, optionalOffset + window), size);
    if (exact) return exact;
    const available = slice(data, optionalOffset, optionalOffset + 0x200);
    if (available.length < minimum) return null;
    const padded = new Uint8Array(available.length + 128);
    padded.set(available);
    return unpack(padded, size);
  };
  let optional = readOptional(96, 256, 69);
  let type = null;
  if (optional) {
    const magic = u16(optional, 0);
    if (magic === PE32) type = PE32;
    else if (magic === PE32_PLUS) {
      type = PE32_PLUS;
      optional = readOptional(112, 0x200, 73);
    }
  }
  if (!optional) throw new PeFormatError("No optional header");
  if (type === null) warn("Invalid type 0x");

  const plus = type === PE32_PLUS;
  const headerSize = plus ? 112 : 96;
  const wide = (index) => (plus ? u64(optional, 72 + index * 8) : u32(optional, 72 + index * 4));
  const header = {
    magic: u16(optional, 0),
    majorLinkerVersion: optional[2],
    minorLinkerVersion: optional[3],
    sizeOfCode: u32(optional, 4),
    sizeOfInitializedData: u32(optional, 8),
    sizeOfUninitializedData: u32(optional, 12),
    addressOfEntryPoint: u32(optional, 16),
    baseOfCode: u32(optional, 20),
    imageBase: plus ? Number((BigInt(u32(optional, 28)) << 32n) | BigInt(u32(optional, 24))) : u32(optional, 28),
    sectionAlignment: u32(optional, 32),
    fileAlignment: u32(optional, 36),
    majorOperatingSystemVersion: u16(optional, 40),
    minorOperatingSystemVersion: u16(optional, 42),
    majorImageVersion: u16(optional, 44),
    minorImageVersion: u16(optional, 46),
    majorSubsystemVersion: u16(optional, 48),
    minorSubsystemVersion: u16(optional, 50),
    sizeOfImage: u32(optional, 56),
    sizeOfHeaders: u32(optional, 60),
    checkSum: u32(optional, 64),
    subsystem: u16(optional, 68),
    dllCharacteristics: u16(optional, 70),
    sizeOfStackReserve: wide(0),
    sizeOfStackCommit: wide(1),
    sizeOfHeapReserve: wide(2),
    sizeOfHeapCommit: wide(3),
    numberOfRvaAndSizes: u32(optional, headerSize - 4),
  };

  if (header.addressOfEntryPoint < header.sizeOfHeaders) warn("SizeOfHeaders is smaller than AddressOfEntryPoint");
  if (header.numberOfRvaAndSizes > 16) warn("Suspicious NumberOfRvaAndSizes in the Optional Header");

  const directories = [];
  for (let i = 0, offset = optionalOffset + headerSize; i < (header.numberOfRvaAndSizes & 0x7fffffff) && i < 16; i++, offset += 8) {
    if (data.length === offset) break;
    const entry = new Uint8Array(8);
    entry.set(slice(data, offset, offset + 8));
    directories.push({ virtualAddress: u32(entry, 0), size: u32(entry, 4) });
  }

  const sections = [];
  const adjustPointer = (value) => {
    if (header.fileAlignment >= 0x200 && !isPowerOfTwo(header.fileAlignment)) warn("If FileAlignment > 0x200 it should be a power of 2. Value");
    return value - (value % 0x200);
  };
  const adjustAddress = (value) => {
    if (header.sectionAlignment < 0x1000 && header.fileAlignment !== header.sectionAlignment) warn("If SectionAlignment");
    const alignment = header.sectionAlignment < 0x1000 ? header.fileAlignment : header.sectionAlignment;
    return alignment ? value - (value % alignment) : value;
  };

  const sectionTable = optionalOffset + optionalSize;
  for (let i = 0; i < sectionCount; i++) {
    if (i >= MAX_SECTIONS) {
      warn("Too many sections");
      break;
    }
    const raw = slice(data, sectionTable + i * 40, sectionTable + i * 40 + 40);
    if (raw.length === 40 && allZero(raw)) {
      warn(". Contents are null-bytes.");
      break;
    }
    if (!raw.length) {
      warn(". No data in the file (is this corkami's virtsectblXP?).");
      break;
    }
    if (raw.length < 40) throw new PeFormatError("Section header is cut off");
    const section = {
      nameBytes: raw.subarray(0, 8),
      virtualSize: u32(raw, 8),
      virtualAddress: u32(raw, 12),
      sizeOfRawData: u32(raw, 16),
      pointerToRawData: u32(raw, 20),
      characteristics: u32(raw, 36),
      next: null,
      from: -1,
      to: -1,
    };
    let errors = 0;
    const complain = (message) => {
      errors++;
      warn(message);
    };
    if (section.sizeOfRawData + section.pointerToRawData > data.length) complain("SizeOfRawData is larger than file.");
    if (adjustPointer(section.pointerToRawData) > data.length) complain("PointerToRawData points beyond the end of the file.");
    if (section.virtualSize > 0x10000000) complain("Suspicious value found parsing section");
    if (adjustAddress(section.virtualAddress) > 0x10000000) complain("Suspicious value found parsing section");
    if (header.fileAlignment !== 0 && section.pointerToRawData % header.fileAlignment !== 0) {
      complain("PointerToRawData should normally be a multiple of FileAlignment, this might imply the file is trying to confuse tools which parse this incorrectly.");
    }
    if (errors >= 3) {
      warn("Too many warnings parsing section. Aborting");
      break;
    }
    if (section.characteristics & 0x80000000 && section.characteristics & 0x20000000) {
      const isPage = text(section.nameBytes).replace(/\0+$/, "") === "PAGE";
      if (isPage && directories[DIRECTORY.import]?.virtualAddress) throw new PeUnreadable("pefile stops on writable PAGE sections");
      warn("Suspicious flags set for section");
    }
    section.rawStart = adjustPointer(section.pointerToRawData);
    if (header.sectionAlignment < 0x1000 && section.pointerToRawData === section.virtualAddress) section.rawStart = section.virtualAddress;
    section.memoryStart = adjustAddress(section.virtualAddress);
    sections.push(section);
  }
  sections.sort((a, b) => a.virtualAddress - b.virtualAddress);
  sections.forEach((section, i) => { section.next = sections[i + 1]?.virtualAddress ?? null; });

  const headersEnd = sections.length ? sectionTable + 40 * sectionCount : sectionTable;
  const rawStarts = sections.filter((s) => s.pointerToRawData > 0).map((s) => adjustPointer(s.pointerToRawData));
  const lowest = rawStarts.length ? rawStarts.reduce((a, b) => Math.min(a, b)) : 0;
  const headerBytes = slice(data, 0, !lowest || lowest < headersEnd ? headersEnd : lowest);

  const containsRva = (section, rva) => {
    if (section.from < 0) {
      let size = data.length - section.rawStart < section.sizeOfRawData ? section.virtualSize : Math.max(section.sizeOfRawData, section.virtualSize);
      if (section.next !== null && section.next > section.virtualAddress && section.memoryStart + size > section.next) size = section.next - section.memoryStart;
      section.from = section.memoryStart;
      section.to = section.memoryStart + size;
    }
    return section.from <= rva && rva < section.to;
  };
  let lastSection = null;
  const sectionByRva = (rva) => {
    if (lastSection && containsRva(lastSection, rva)) return lastSection;
    for (const section of sections) if (containsRva(section, rva)) return (lastSection = section);
    return null;
  };
  const sectionByOffset = (offset) => sections.find((s) => s.rawStart <= offset && offset < s.rawStart + s.sizeOfRawData) ?? null;
  const sectionData = (section, rva = null, length = section.sizeOfRawData) => {
    const offset = rva === null ? section.rawStart : rva - section.memoryStart + section.rawStart;
    return slice(data, offset, Math.min(offset + length, section.pointerToRawData + section.sizeOfRawData));
  };
  const dataAt = (rva, length) => {
    const section = sectionByRva(rva);
    if (section) return sectionData(section, rva, length);
    if (rva < headerBytes.length) return slice(headerBytes, rva, rva + length);
    if (rva < data.length) return slice(data, rva, rva + length);
    throw new PeFormatError("Data at RVA can't be fetched");
  };
  const offsetOf = (rva) => {
    const section = sectionByRva(rva);
    if (section) return rva - section.memoryStart + section.rawStart;
    if (rva < data.length) return rva;
    throw new PeFormatError("Data at RVA can't be fetched");
  };
  const tryDataAt = (rva, length) => {
    try {
      return dataAt(rva, length);
    } catch (error) {
      if (error instanceof PeFormatError) return null;
      throw error;
    }
  };
  const untilZero = (bytes) => {
    const end = bytes.indexOf(0);
    return end < 0 ? bytes : bytes.subarray(0, end);
  };
  const stringAt = (rva, limit = MAX_STRING_LENGTH) => {
    const section = sectionByRva(rva);
    return untilZero(section ? sectionData(section, rva, limit) : slice(data, rva, rva + limit));
  };
  let textWork = 0;
  const wideStringAt = (rva, limit = 0x10000) => {
    if (limit === 0) return { value: "", utf8Length: 0 };
    dataAt(rva, 2);
    const maximum = limit * 2;
    const bytes = dataAt(rva, maximum);
    let end = 0;
    while (end + 1 < bytes.length && (bytes[end] || bytes[end + 1])) end += 2;
    textWork += end + 64;
    if (textWork > MAX_TEXT_WORK) throw new PeUnreadable("Too much text to read");
    if (maximum > 256 && end >= 256) dataAt(rva + 256, maximum - 256);
    return decodeWide(bytes.subarray(0, end));
  };

  if (sectionByRva(header.addressOfEntryPoint)) {
    if (offsetOf(header.addressOfEntryPoint) > data.length) warn("Possibly corrupt file. AddressOfEntryPoint lies outside the file");
  } else warn("AddressOfEntryPoint lies outside the sections' boundaries");

  let totalImportSymbols = 0;
  const normalizeAddress = (address) =>
    header.imageBase <= address && address < header.imageBase + header.sizeOfImage ? address - header.imageBase : address;

  const importTable = (start, maximum, containsAddresses) => {
    const table = [];
    const size = plus ? 8 : 4;
    const seen = new Set();
    const seenWide = new Set();
    let [min, max, minWide, maxWide] = [Infinity, -Infinity, null, null];
    let repeated = 0;
    let rva = start;
    while (rva) {
      if (rva >= start + maximum) {
        warn("Error parsing the import table. Entries go beyond bounds");
        break;
      }
      if (totalImportSymbols > MAX_IMPORT_SYMBOLS) {
        warn("Excessive number of imports");
        break;
      }
      totalImportSymbols++;
      if (repeated >= 15 || max - min > MAX_ADDRESS_SPREAD) return [];
      if (minWide !== null && maxWide - minWide > BigInt(MAX_ADDRESS_SPREAD)) return [];
      const bytes = tryDataAt(rva, size);
      if (!bytes || bytes.length !== size) {
        warn("Error parsing the import table. Invalid data at RVA");
        return null;
      }
      const zero = allZero(bytes);
      let low = u32(bytes, 0);
      const high = plus ? u32(bytes, 4) : 0;
      if (containsAddresses && !high) low = normalizeAddress(low);
      const address = high * 0x100000000 + low;
      if (address >= start && address <= rva) {
        warn("Error parsing the import table. AddressOfData overlaps with THUNK_DATA for THUNK at RVA");
        break;
      }
      const byOrdinal = ((plus ? high : low) & 0x80000000) !== 0;
      if (address) {
        if (byOrdinal) {
          if ((low & 0x7fffffff) > 0xffff) return [];
        } else if (high) {
          const exact = (BigInt(high) << 32n) | BigInt(low);
          if (seenWide.has(exact)) repeated++;
          seenWide.add(exact);
          if (minWide === null || exact < minWide) minWide = exact;
          if (maxWide === null || exact > maxWide) maxWide = exact;
        } else {
          if (seen.has(low)) repeated++;
          seen.add(low);
          min = Math.min(min, low);
          max = Math.max(max, low);
        }
      }
      if (zero) break;
      rva += size;
      table.push({ address, low, byOrdinal });
    }
    return table;
  };

  const importSymbols = (originalThunk, firstThunk, maximum, containsAddresses = false) => {
    const names = importTable(originalThunk, maximum, containsAddresses);
    const addresses = importTable(firstThunk, maximum, containsAddresses);
    const table = names?.length ? names : addresses;
    if (!table?.length) {
      warn("Damaged Import Table information");
      return [];
    }
    const symbols = [];
    let invalid = 0;
    table.forEach(({ address, low, byOrdinal }, index) => {
      let ordinal = null;
      let name = null;
      if (address && byOrdinal) ordinal = low & 0xffff;
      else if (address && tryDataAt(address, 2)) {
        name = stringAt(address + 2, MAX_NAME_LENGTH);
        if (!consistsOf(name, FUNCTION_NAME)) {
          if (invalid > 1000 && invalid === index) throw new PeFormatError("Too many invalid names");
          invalid++;
          return;
        }
      }
      if (ordinal === null && name === null) throw new PeFormatError("Invalid entries");
      if (ordinal || name?.length) symbols.push({ ordinal, name: name === null ? null : text(name) });
    });
    return symbols;
  };

  const libraryName = (rva) => {
    const name = stringAt(rva, MAX_NAME_LENGTH);
    return consistsOf(name, FILE_NAME) ? text(name) : "*invalid*";
  };

  const parseImports = (start) => {
    const libraries = [];
    let errors = 0;
    for (let rva = start; ;) {
      const bytes = tryDataAt(rva, 20);
      if (!bytes) {
        warn("Error parsing the import directory at RVA");
        break;
      }
      const fileOffset = offsetOf(rva);
      const entry = unpack(bytes, 20);
      if (!entry || allZero(entry)) break;
      rva += 20;
      const [originalThunk, nameRva, firstThunk] = [u32(entry, 0), u32(entry, 12), u32(entry, 16)];
      let maximum = data.length - fileOffset;
      if (rva > originalThunk || rva > firstThunk) maximum = Math.max(rva - originalThunk, rva - firstThunk);
      let symbols = [];
      try {
        symbols = importSymbols(originalThunk, firstThunk, maximum);
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
        warn("Error parsing the import directory. Invalid Import data at RVA");
      }
      if (errors > 5) {
        warn("Too many errors parsing the import directory");
        break;
      }
      if (!symbols.length) {
        errors++;
        continue;
      }
      const library = libraryName(nameRva);
      if (!library) continue;
      for (const symbol of symbols) symbol.name ??= ordinalName(library.toLowerCase(), symbol.ordinal);
      libraries.push({ library, symbols });
    }
    const all = libraries.flatMap(({ symbols }) => symbols);
    const loaders = all.filter(({ name }) => name && /^(?:LoadLibrary|GetProcAddress)/.test(name)).length;
    if (loaders === 2 && all.length < 20) warn("Imported symbols contain entries typical of packed executables");
    return libraries;
  };

  const parseDelayImports = (start) => {
    const libraries = [];
    let errors = 0;
    for (let rva = start; ;) {
      const bytes = tryDataAt(rva, 32);
      if (!bytes) {
        warn("Error parsing the Delay import directory at RVA");
        break;
      }
      const fileOffset = offsetOf(rva);
      const entry = unpack(bytes, 32);
      if (!entry || allZero(entry)) break;
      const containsAddresses = u32(entry, 0) === 0 && machine === 0x14c;
      const field = (at) => (containsAddresses ? normalizeAddress(u32(entry, at)) : u32(entry, at));
      const [addressTable, nameTable] = [field(12), field(16)];
      rva += 32;
      let maximum = data.length - fileOffset;
      if (rva > nameTable || rva > addressTable) maximum = Math.max(rva - nameTable, rva - addressTable);
      let symbols = [];
      try {
        symbols = importSymbols(nameTable, addressTable, maximum, containsAddresses);
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
        warn("Error parsing the Delay import directory");
      }
      if (errors > 5) {
        warn("Too many errors parsing the Delay import directory");
        break;
      }
      if (!symbols.length) {
        errors++;
        continue;
      }
      if (totalImportSymbols > MAX_IMPORT_SYMBOLS) {
        warn("Error, too many imported symbols");
        break;
      }
      const library = libraryName(field(4));
      for (const symbol of symbols) symbol.name ??= ordinalName(library.toLowerCase(), symbol.ordinal);
      if (library) libraries.push({ library, symbols });
    }
    return libraries;
  };

  const parseExports = (rva, size) => {
    const bytes = tryDataAt(rva, 40);
    if (!bytes) {
      warn("Error parsing export directory at RVA");
      return null;
    }
    const entry = unpack(bytes, 40);
    if (!entry) return null;
    const [base, functionCount, nameCount, functionsRva, namesRva, ordinalsRva] = [16, 20, 24, 28, 32, 36].map((at) => u32(entry, at));
    let names;
    let ordinals;
    let functions;
    try {
      const upTo = (address, count) => dataAt(address, Math.min(data.length - offsetOf(address), count * 4));
      names = upTo(namesRva, nameCount);
      ordinals = upTo(ordinalsRva, nameCount);
      functions = upTo(functionsRva, functionCount);
    } catch (error) {
      if (!(error instanceof PeFormatError)) throw error;
      warn("Error parsing export directory at RVA");
      return null;
    }
    const boundary = (address) => {
      const section = sectionByRva(address);
      return Math.trunc((section ? section.virtualAddress + sectionData(section).length - address : data.length) / 4);
    };
    const inDirectory = (address) => address >= rva && address < rva + size;

    const symbols = [];
    const used = new Set();
    let complete = true;
    let failures = 10;
    let repeats = new Map();
    const nameLimit = Math.min(nameCount, boundary(namesRva));
    for (let i = 0; i < nameLimit; i++) {
      const ordinal = i * 2 + 2 <= ordinals.length ? u16(ordinals, i * 2) : null;
      if (ordinal === null || ordinal * 4 >= functions.length) return null;
      if (ordinal * 4 + 4 > functions.length) continue;
      const address = u32(functions, ordinal * 4);
      if (!address) continue;
      if (inDirectory(address)) {
        stringAt(address);
        try {
          offsetOf(address);
        } catch {
          continue;
        }
      }
      if (i * 4 + 4 > names.length) {
        complete = false;
        break;
      }
      const nameAddress = u32(names, i * 4);
      const name = stringAt(nameAddress, MAX_NAME_LENGTH);
      if (!consistsOf(name, EXPORT_NAME)) {
        complete = false;
        break;
      }
      try {
        offsetOf(nameAddress);
      } catch {
        failures -= 2;
        if (failures > 0) continue;
        complete = false;
        break;
      }
      const label = text(name);
      const key = `${address} ${label}`;
      const seen = (repeats.get(key) ?? 0) + 1;
      repeats.set(key, seen);
      if (seen > 10) {
        warn("Assuming corrupt.");
        break;
      }
      if (repeats.size > MAX_SYMBOL_EXPORTS) {
        warn("symbol entries. Assuming corrupt.");
        break;
      }
      offsetOf(ordinalsRva + 2 * i);
      offsetOf(functionsRva + 4 * ordinal);
      symbols.push({ ordinal: base + ordinal, name: label });
      used.add(base + ordinal);
    }
    if (!complete) warn("RVA AddressOfNames in the export directory points to an invalid");

    complete = true;
    repeats = new Map();
    failures = 10;
    const functionLimit = Math.min(functionCount, boundary(functionsRva));
    for (let i = 0; i < functionLimit; i++) {
      if (used.has(i + base)) continue;
      const address = i * 4 + 4 <= functions.length ? u32(functions, i * 4) : null;
      if (address === null && --failures <= 0) {
        complete = false;
        break;
      }
      if (address === 0) continue;
      if (address !== null && inDirectory(address)) stringAt(address);
      const seen = (repeats.get(address) ?? 0) + 1;
      repeats.set(address, seen);
      if (seen > 120) {
        warn("Assuming corrupt.");
        break;
      }
      if (repeats.size > MAX_SYMBOL_EXPORTS) {
        warn("ordinal entries. Assuming corrupt.");
        break;
      }
      symbols.push({ ordinal: base + i, name: null });
    }
    if (!complete) {
      warn("RVA AddressOfFunctions in the export directory points to an invalid");
      return null;
    }
    return symbols;
  };

  let resourceEntries = 0;
  let resourceBytes = 0;
  let resourceLimitReached = false;

  const parseVersion = (dataRva, size) => {
    let start;
    try {
      start = offsetOf(dataRva);
    } catch {
      warn("Error parsing the version information, attempting to read OffsetToData with RVA");
      return;
    }
    const raw = slice(data, start, start + size);
    const readHead = (offset) => {
      const head = unpack(slice(raw, offset), 6);
      return head && { length: u16(head, 0), valueLength: u16(head, 2), type: u16(head, 4) };
    };
    const readText = (rva, what, limit) => {
      try {
        return wideStringAt(rva, limit);
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
        if (what) warn(`Error parsing the version information, attempting to read ${what}`);
        return null;
      }
    };
    const info = readHead(0);
    if (!info) return;
    const titleRva = dataRva + 6;
    const section = sectionByRva(titleRva);
    const sectionEnd = section ? section.virtualAddress + Math.max(section.sizeOfRawData, section.virtualSize) : null;
    const title = readText(titleRva, "VS_VERSION_INFO string", sectionEnd === null ? undefined : Math.floor((sectionEnd - titleRva) / 2));
    if (title?.value !== "VS_VERSION_INFO") {
      warn("Invalid VS_VERSION_INFO block");
      return;
    }
    const fixedOffset = alignVersion(6 + 2 * 16, dataRva);
    if (!unpack(slice(raw, fixedOffset), 52)) return;

    for (let blockOffset = alignVersion(fixedOffset + 52, dataRva); ;) {
      const block = readHead(blockOffset);
      if (!block) {
        warn("Error parsing StringFileInfo/VarFileInfo struct");
        return;
      }
      const label = readText(dataRva + blockOffset + 6, "StringFileInfo string");
      if (!label) break;
      const simple = block.type <= 1 && block.valueLength === 0;
      const childOffset = alignVersion(blockOffset + 6 + 2 * (label.utf8Length + 1), dataRva);
      if (label.value.startsWith("StringFileInfo") && simple) {
        for (let tableOffset = childOffset; ;) {
          const table = readHead(tableOffset);
          if (!table) break;
          const language = readText(dataRva + tableOffset + 6, "StringTable string");
          if (!language) break;
          let entryOffset = alignVersion(tableOffset + 6 + 2 * (language.utf8Length + 1), dataRva);
          while (entryOffset < tableOffset + table.length) {
            const entry = readHead(entryOffset);
            if (!entry) break;
            const key = readText(dataRva + entryOffset + 6, "StringTable Key string");
            if (!key) break;
            const valueRva = dataRva + alignVersion(2 * (key.utf8Length + 1) + entryOffset + 6, dataRva);
            if (!readText(valueRva, "", entry.valueLength)) break;
            try {
              offsetOf(valueRva);
            } catch {
              break;
            }
            entryOffset = entry.length === 0 ? tableOffset + table.length : alignVersion(entry.length + entryOffset, dataRva);
          }
          const nextOffset = alignVersion(table.length + tableOffset, dataRva);
          if (nextOffset === tableOffset) break;
          tableOffset = nextOffset;
          if (tableOffset >= block.length) break;
        }
      } else if (label.value.startsWith("VarFileInfo") && simple) {
        if (readHead(childOffset)) readText(dataRva + childOffset + 6, "VarFileInfo Var string");
      }
      blockOffset = alignVersion(block.length + blockOffset, dataRva);
      if (block.length === 0 || blockOffset >= info.length) break;
    }
  };

  const parseResources = (start, base, level, ancestors) => {
    if (level > MAX_RESOURCE_DEPTH) {
      warn("Error parsing the resources directory. Excessively nested table depth");
      return null;
    }
    const bytes = tryDataAt(start, 16);
    if (!bytes) {
      warn("Invalid resources directory. Can't read");
      return null;
    }
    const head = unpack(bytes, 16);
    if (!head) {
      warn("Invalid resources directory. Can't parse directory data at RVA");
      return null;
    }
    const count = u16(head, 12) + u16(head, 14);
    if (count > 4096) {
      warn("Error parsing the resources directory. The directory contains");
      return null;
    }
    resourceEntries += count;
    if (resourceEntries > MAX_RESOURCE_ENTRIES) {
      warn("Error parsing the resources directory. The file contains at least");
      return null;
    }
    const entries = [];
    const labels = [];
    let previous = null;
    let rva = start + 16;
    for (let i = 0; i < count; i++, rva += 8) {
      if (!resourceLimitReached && resourceBytes > data.length) {
        resourceLimitReached = true;
        warn("Resource size");
      }
      const slot = tryDataAt(rva, 8);
      const entry = slot && unpack(slot, 8);
      if (!entry) break;
      const name = u32(entry, 0);
      const target = u32(entry, 4);
      const id = name & 0x80000000 ? null : name;
      if (id === null) {
        const at = base + (name & 0x7fffffff);
        const lengthBytes = tryDataAt(at, 2);
        const length = lengthBytes?.length === 2 ? u16(lengthBytes, 0) : 0;
        resourceBytes += length;
        if (previous && previous.start < at && previous.end >= at) {
          labels.pop();
          warn("Error parsing the resources directory, attempting to read entry name. Entry names overlap");
          break;
        }
        previous = { start: at, end: at + length };
        labels.push({ at, length });
      }
      const targetRva = base + (target & 0x7fffffff);
      if (target & 0x80000000) {
        if (ancestors.includes(targetRva)) break;
        const directory = parseResources(targetRva, base, level + 1, [...ancestors, targetRva]);
        if (!directory) break;
        if (id === 6) {
          for (const group of directory.entries) {
            for (const leaf of group.directory?.entries ?? []) {
              if (leaf.data && group.id !== null && !tryDataAt(leaf.data.rva, leaf.data.size)) warn("Error parsing resource of type RT_STRING at");
            }
          }
        }
        entries.push({ id, directory, data: null });
      } else {
        const leafBytes = tryDataAt(targetRva, 16);
        if (!leafBytes) {
          warn("Error parsing a resource directory data entry");
          break;
        }
        const leaf = unpack(leafBytes, 16);
        if (!leaf) break;
        const resource = { rva: u32(leaf, 0), size: u32(leaf, 4) };
        resourceBytes += resource.size;
        entries.push({ id, directory: null, data: resource });
      }
      if (level === 0 && (name & 0xffff) === 16) {
        for (const version of entries.at(-1).directory?.entries[0]?.directory?.entries ?? []) {
          if (version.data) parseVersion(version.data.rva, version.data.size);
        }
      }
    }
    for (const { at, length } of labels) {
      try {
        wideStringAt(at + 2, length);
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
        warn("Failed rendering pascal string, attempting to read from RVA 0x");
      }
    }
    return { entries };
  };

  const parseDebug = (rva, size) => {
    for (let i = 0; i < Math.trunc(size / 28); i++) {
      const bytes = tryDataAt(rva + 28 * i, 28);
      if (!bytes) {
        warn("Invalid debug information");
        return;
      }
      const entry = unpack(bytes, 28);
      if (!entry) return;
      const kind = u32(entry, 12);
      const length = u32(entry, 16);
      const payload = slice(data, u32(entry, 24), u32(entry, 24) + length);
      if (kind === 2) {
        const signature = text(payload.subarray(0, 4));
        if (signature === "RSDS") unpack(payload, Math.max(24, length));
        else if (signature === "NB10") unpack(payload, Math.max(16, length));
      } else if (kind === 4) {
        const partial = unpack(payload, 12);
        if (partial && partial[8] <= 1) unpack(payload, Math.max(12, length));
      } else if (kind === 20 && !unpack(payload, 4)) throw new PeUnreadable("Cut-off debug entry");
    }
  };

  const seen = new Uint32Array(65536);
  let stamp = 0;
  const parseRelocations = (start, size, entrySize = 0) => {
    const end = start + size;
    let blocks = 0;
    for (let rva = start; rva < end;) {
      const bytes = tryDataAt(rva, 8);
      if (!bytes) warn("Invalid relocation information. Can't read");
      const head = bytes && unpack(bytes, 8);
      if (!head) break;
      const [page, blockSize] = [u32(head, 0), u32(head, 4)];
      if (page > header.sizeOfImage) {
        warn("Invalid relocation information. VirtualAddress outside");
        break;
      }
      if (blockSize > header.sizeOfImage) {
        warn("Invalid relocation information. SizeOfBlock too large");
        break;
      }
      blocks++;
      stamp++;
      try {
        const body = dataAt(rva + 8, blockSize - 8);
        offsetOf(rva + 8);
        const step = entrySize || 2;
        for (let at = 0; at + step <= body.length; at += step) {
          const word = u16(body, at);
          const key = entrySize ? word & 0xfff : word;
          if (seen[key] === stamp) {
            warn("Overlapping offsets in relocation data");
            break;
          }
          seen[key] = stamp;
        }
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
        warn("Bad RVA in relocation data");
      }
      if (!blockSize) break;
      rva += blockSize;
    }
    return blocks;
  };

  const parseFunctionOverrides = (start) => {
    let rva = start;
    const head = unpack(dataAt(rva, 4), 4);
    if (!head) return warn("Invalid function override header");
    rva += 4;
    const end = rva + u32(head, 0);
    while (rva < end) {
      const info = unpack(dataAt(rva, 16), 16);
      if (!info) return warn("Invalid function override info");
      rva += 16;
      const overrides = Math.floor(u32(info, 8) / 4);
      for (let i = 0; i < overrides; i++, rva += 4) if (dataAt(rva, 4).length < 4) throw new PeUnreadable("Cut-off override table");
      parseRelocations(rva, u32(info, 12));
      rva += u32(info, 12);
    }
    const info = unpack(dataAt(rva, 8), 8);
    if (!info) return warn("Invalid bdd info");
    rva += 8;
    const count = Math.floor(u32(info, 4) / 8);
    for (let i = 0; i < count; i++, rva += 8) if (!unpack(dataAt(rva, 8), 8)) return warn("Invalid bdd dynamic relocation");
  };

  const parseDynamicRelocations = (tableOffset, sectionNumber) => {
    if (!tableOffset || !sectionNumber || sectionNumber > sections.length) return 0;
    let rva = sections[sectionNumber - 1].virtualAddress + tableOffset;
    const bytes = tryDataAt(rva, 8);
    if (!bytes) {
      warn("Invalid IMAGE_DYNAMIC_RELOCATION_TABLE information");
      return 0;
    }
    const table = unpack(bytes, 8);
    if (!table) throw new PeUnreadable("Cut-off dynamic relocation table");
    if (u32(table, 0) !== 1) {
      warn("No parsing available for IMAGE_DYNAMIC_RELOCATION_TABLE");
      return 0;
    }
    rva += 8;
    const end = rva + u32(table, 4);
    const headSize = plus ? 12 : 8;
    let found = 0;
    while (rva < end) {
      const headBytes = tryDataAt(rva, headSize);
      if (!headBytes) warn("Invalid relocation information. Can't read");
      const head = headBytes && unpack(headBytes, headSize);
      if (!head) break;
      rva += headSize;
      const symbol = plus ? u64(head, 0) : u32(head, 0);
      const size = u32(head, headSize - 4);
      if (symbol >= 3) found++;
      if (symbol >= 3 && symbol <= 5) parseRelocations(rva, size, symbol === 3 ? 4 : 2);
      else if (symbol === 7) parseFunctionOverrides(rva);
      else if (symbol > 5) parseRelocations(rva, size);
      rva += size;
    }
    return found;
  };

  const parseLoadConfig = (rva) => {
    if (type === null) {
      warn("Don't know how to parse LOAD_CONFIG information for non-PE32");
      return false;
    }
    const sizeBytes = tryDataAt(rva, 4);
    const declared = sizeBytes?.length === 4 ? u32(sizeBytes, 0) : null;
    const fields = plus ? LOAD_CONFIG_64 : LOAD_CONFIG_32;
    let used = 0;
    let size = 0;
    let tableAt = 0;
    while (used < fields.length) {
      if (used === RELOC_TABLE_OFFSET_FIELD) tableAt = size;
      size += fields[used++];
      if (size === declared) break;
    }
    const bytes = tryDataAt(rva, size);
    if (!bytes) {
      warn("Invalid LOAD_CONFIG information");
      return false;
    }
    const config = unpack(bytes, size);
    if (!config || used <= 35) return false;
    if (used < RELOC_TABLE_OFFSET_FIELD + 2) throw new PeUnreadable("Load config ends inside the relocation fields");
    return parseDynamicRelocations(u32(config, tableAt), u16(config, tableAt + 4)) > 0;
  };

  const parseTls = (rva) => {
    const size = plus ? 40 : 24;
    const bytes = tryDataAt(rva, size);
    if (bytes) unpack(bytes, size);
    else warn("Invalid TLS information. Can't read");
  };

  const parseBoundImports = (start) => {
    const validName = (offset) => {
      const name = untilZero(slice(data, start + offset, start + offset + MAX_STRING_LENGTH));
      return { length: name.length, valid: name.length <= 256 && consistsOf(name, PRINTABLE) };
    };
    for (let rva = start; ;) {
      const entry = unpack(slice(data, rva, rva + 8), 8);
      if (!entry) {
        warn("The Bound Imports directory exists but can't be parsed");
        return;
      }
      if (allZero(entry)) return;
      rva += 8;
      let section = sectionByOffset(rva);
      const fileOffset = offsetOf(rva);
      let boundary = data.length - fileOffset;
      if (section) boundary = section.pointerToRawData + sectionData(section).length - fileOffset;
      else {
        const later = sections.map((s) => s.pointerToRawData).filter((pointer) => pointer > fileOffset);
        if (later.length) {
          section = sectionByOffset(later.reduce((a, b) => Math.min(a, b)));
          if (section) boundary = section.pointerToRawData - fileOffset;
        }
      }
      if (!section) {
        warn("RVA of IMAGE_BOUND_IMPORT_DESCRIPTOR points");
        return;
      }
      const references = Math.min(u16(entry, 6), Math.trunc(boundary / 8));
      for (let i = 0; i < references; i++) {
        const reference = unpack(slice(data, rva, rva + 8), 8);
        if (!reference) throw new PeFormatError("IMAGE_BOUND_FORWARDER_REF cannot be read");
        rva += 8;
        if (!validName(u16(reference, 4)).valid) break;
      }
      const name = validName(u16(entry, 4));
      if (!name.valid || !name.length) return;
    }
  };

  const readUnwind = (rva) => {
    offsetOf(rva);
    const head = dataAt(rva, 4);
    if (head.length < 4) throw new PeFormatError("Cut-off unwind info");
    const version = head[0] & 7;
    const flags = head[0] >> 3;
    const codes = head[2];
    const handlerAt = 4 + ((codes + 1) & ~1) * 2;
    const size = handlerAt + (flags ? 4 : 0);
    const bytes = size > 4 ? dataAt(rva, size) : head;
    if (bytes.length < size) return { next: null };
    if (version !== 1 && version !== 2) return { warning: "Unsupported version of UNWIND_INFO" };
    let epilogSeen = false;
    for (let at = 4, left = codes; left > 0;) {
      if (at + 2 > bytes.length) throw new PeFormatError("Cut-off unwind code");
      const operation = bytes[at + 1] & 15;
      const detail = bytes[at + 1] >> 4;
      let slots = 1;
      if (operation === 1) slots = detail === 0 ? 2 : 3;
      else if (operation === 4 || operation === 8) slots = 2;
      else if (operation === 5 || operation === 9) slots = 3;
      else if (operation === 6) {
        slots = !epilogSeen && (detail & 1) === 0 ? 2 : 1;
        epilogSeen = true;
      } else if (operation === 7 || operation > 10) return { warning: "Unknown UNWIND_CODE at" };
      if (at + slots * 2 > bytes.length) throw new PeFormatError("Cut-off unwind code");
      at += slots * 2;
      left -= slots;
    }
    return { next: flags & 4 ? u32(bytes, handlerAt) : null };
  };

  const parseExceptions = (rva, size) => {
    if (machine !== 0x8664 && machine !== 0x200) return;
    const known = new Map();
    const starts = new Set();
    const chained = [];
    const count = Math.floor(size / 12);
    for (let i = 0; i < count; i++) {
      const at = rva + i * 12;
      const entry = unpack(dataAt(at, 12), 12);
      if (!entry) break;
      const unwindRva = u32(entry, 8);
      if (!(unwindRva & 1)) {
        let unwind = known.get(unwindRva);
        if (!unwind) {
          unwind = readUnwind(unwindRva);
          if (unwind.warning) {
            warn(unwind.warning);
            break;
          }
          known.set(unwindRva, unwind);
        }
        if (unwind.next !== null) chained.push(unwind);
      }
      starts.add(u32(entry, 0));
    }
    const resolved = new Set();
    for (const unwind of chained) {
      if (!starts.has(unwind.next)) warn("FunctionEntry of UNWIND_INFO at");
      else if (resolved.has(unwind)) warn("Failed parsing FunctionEntry of UNWIND_INFO at");
      else resolved.add(unwind);
    }
  };

  const parseRichHeader = () => {
    let at = -1;
    for (let i = 0x80; i + 4 <= optionalOffset; i++) {
      if (data[i] === 0x52 && data[i + 1] === 0x69 && data[i + 2] === 0x63 && data[i + 3] === 0x68) {
        at = i;
        break;
      }
    }
    if (at < 0) return null;
    const bytes = slice(data, 0x80, at + 8);
    const words = Array.from({ length: bytes.length >> 2 }, (_, i) => u32(bytes, i * 4));
    const marker = words.indexOf(0x68636952);
    if (marker < 0) return null;
    const key = words[marker + 1];
    if (((words[0] ^ key) >>> 0) !== 0x536e6144 || words[1] !== key || words[2] !== key || words[3] !== key) {
      warn("Rich Header is not in Microsoft format, possibly malformed");
    }
    const values = [];
    for (let i = 4; i + 1 < words.length; i += 2) {
      if (words[i] === 0x68636952) {
        if (words[i + 1] !== key) warn("Rich Header is malformed");
        break;
      }
      values.push((words[i] ^ key) >>> 0, (words[i + 1] ^ key) >>> 0);
    }
    return values;
  };

  const found = { imports: [], delayImports: [], exports: null, relocations: 0, dynamicRelocations: false };
  const parsers = [
    [DIRECTORY.import, (rva) => { found.imports = parseImports(rva); }],
    [DIRECTORY.export, (rva, size) => { found.exports = parseExports(rva, size); }],
    [DIRECTORY.resource, (rva) => { parseResources(rva, rva, 0, [rva]); }],
    [DIRECTORY.debug, parseDebug],
    [DIRECTORY.relocation, (rva, size) => { found.relocations = parseRelocations(rva, size); }],
    [DIRECTORY.tls, parseTls],
    [DIRECTORY.loadConfig, (rva) => { found.dynamicRelocations = parseLoadConfig(rva); }],
    [DIRECTORY.delayImport, (rva) => { found.delayImports = parseDelayImports(rva); }],
    [DIRECTORY.boundImport, parseBoundImports],
    [DIRECTORY.exception, parseExceptions],
  ];
  for (const [index, parse] of parsers) {
    const directory = directories[index];
    if (!directory) break;
    if (!directory.virtualAddress) continue;
    try {
      parse(directory.virtualAddress, directory.size);
    } catch (error) {
      if (!(error instanceof PeFormatError)) throw error;
      warn("Failed to process directory");
    }
  }
  const sectionWork = sections.reduce((sum, section) => sum + sectionData(section).length, 0);
  if (sectionWork > Math.max(MAX_SECTION_WORK, data.length * 4)) throw new PeUnreadable("Sections overlap too much");
  const richValues = parseRichHeader();

  const overlayStart = () => {
    let end = 0;
    const extend = (offset, size) => {
      if (offset + size > end && offset + size <= data.length) end = offset + size;
    };
    extend(optionalOffset, optionalSize);
    for (const section of sections) extend(section.pointerToRawData, section.sizeOfRawData);
    directories.forEach((directory, index) => {
      if (index === DIRECTORY.security) return;
      try {
        extend(offsetOf(directory.virtualAddress), directory.size);
      } catch (error) {
        if (!(error instanceof PeFormatError)) throw error;
      }
    });
    return end;
  };

  return {
    dos,
    machine,
    sectionCount,
    timestamp: u32(file, 4),
    pointerToSymbolTable: u32(file, 8),
    numberOfSymbols: u32(file, 12),
    optionalSize,
    characteristics: u16(file, 18),
    header,
    directories,
    sections,
    ...found,
    richValues,
    warnings,
    overlay: data.subarray(overlayStart()),
    sectionData: (section) => sectionData(section),
    containsRva,
    dataAt: tryDataAt,
    stringAt: (rva, limit) => text(stringAt(rva, limit)),
  };
}
