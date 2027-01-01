import { debugFacts } from "../core/details/pe.js";
import { listResources, readVersion } from "../core/details/resources.js";

const GUI = 2, DLL = 0x2000, VERSION = 16;
const OPEN_PACKER = /^UPX\d/;

function describesItself(pe) {
  try {
    const data = listResources(pe).find(({ type, bytes }) => type === VERSION && bytes.length > 6);
    const strings = data ? readVersion(data.bytes)?.strings ?? {} : {};
    const has = (name) => String(strings[name] ?? "").trim().length > 1;
    return has("FileDescription") || (has("CompanyName") && has("LegalCopyright"));
  } catch {
    return false;
  }
}

function namesItsSource(pe, bytes) {
  try { return Boolean(debugFacts(pe, bytes).pdb); } catch { return false; }
}

export function looksOf(pe, bytes) {
  const used = (i) => Boolean(pe.directories[i]?.size);
  const program = !(pe.characteristics & DLL) && pe.header.subsystem === GUI;
  return {
    anonymous: program && !used(4) && !used(14) && !describesItself(pe) && !namesItsSource(pe, bytes),
    packedOpenly: pe.sections.some((section) => OPEN_PACKER.test(String.fromCharCode(...section.nameBytes))),
  };
}
