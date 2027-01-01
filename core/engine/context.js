import { parsePeFile } from "../../ai/pefile.js";
import { imphash } from "../details/hashes.js";

const latin1 = new TextDecoder("latin1");

export function readPe(bytes) {
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return null;
  try { return parsePeFile(bytes); } catch { return null; }
}

export function contextOf(bytes, pe = readPe(bytes)) {
  const context = { size: bytes.length, header: bytes, pe: null };
  if (!pe) return context;
  const entry = pe.header.addressOfEntryPoint;
  const section = pe.sections.find((s) => pe.containsRva(s, entry));
  context.pe = {
    number_of_sections: pe.sectionCount,
    number_of_exports: pe.exports?.length ?? 0,
    number_of_imports: pe.imports.length,
    timestamp: pe.timestamp,
    characteristics: pe.characteristics,
    entry_point: section ? entry - section.virtualAddress + section.pointerToRawData : NaN,
    isDll: (pe.characteristics & 0x2000) !== 0,
    exports: (pe.exports ?? []).map(({ name }) => name),
    sectionNames: pe.sections.map((s) => latin1.decode(s.nameBytes).replace(/\0+$/, "")),
    imphash: imphash(pe.imports),
  };
  return context;
}
