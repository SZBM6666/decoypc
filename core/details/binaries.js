import { toLatin1 } from "../bytes.js";
import { measurePiece, pieceReader, spread, UNREAD_PIECE } from "./hashes.js";

const ELF_MACHINES = { 2: "SPARC", 3: "Intel 80386", 8: "MIPS", 20: "PowerPC", 21: "64-bit PowerPC", 22: "IBM S/390", 40: "ARM", 42: "Renesas SH", 43: "SPARC V9", 50: "IA-64", 62: "x86-64", 183: "ARM aarch64", 243: "UCB RISC-V", 258: "LoongArch" };
const ELF_SYSTEMS = { 0: "SYSV", 1: "HP-UX", 2: "NetBSD", 3: "GNU/Linux", 6: "Solaris", 9: "FreeBSD", 12: "OpenBSD", 97: "ARM", 255: "embedded" };
const ELF_KINDS = { 1: "relocatable", 2: "executable", 3: "shared object", 4: "core file" };
const MAX_LIST = 2000;

function textAt(bytes, at, limit = 4096) {
  if (!(at >= 0) || at >= bytes.length) return "";
  const end = bytes.subarray(at, at + limit).indexOf(0);
  return toLatin1(bytes.subarray(at, end < 0 ? Math.min(bytes.length, at + limit) : at + end));
}

export function elfDetails(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const wide = bytes[4] === 2;
  const little = bytes[5] !== 2;
  const u16 = (at) => view.getUint16(at, little);
  const u32 = (at) => view.getUint32(at, little);
  const word = (at) => (wide ? Number(view.getBigUint64(at, little)) : u32(at));
  const size = wide ? 8 : 4;
  const programs = [];
  const [programAt, sectionAt] = [word(24 + size), word(24 + size * 2)];
  const counts = 24 + size * 3 + 6;
  for (let i = 0; i < u16(counts + 2) && i < MAX_LIST; i++) {
    const at = programAt + i * u16(counts);
    if (at + (wide ? 56 : 32) > bytes.length) break;
    programs.push(wide ? { type: u32(at), offset: word(at + 8), address: word(at + 16), size: word(at + 32) } : { type: u32(at), offset: u32(at + 4), address: u32(at + 8), size: u32(at + 16) });
  }
  const raw = [];
  for (let i = 0; i < u16(counts + 6) && i < MAX_LIST; i++) {
    const at = sectionAt + i * u16(counts + 4);
    if (at + (wide ? 64 : 40) > bytes.length) break;
    raw.push({ name: u32(at), type: u32(at + 4), flags: word(at + 8), address: word(at + 8 + size), offset: word(at + 8 + size * 2), size: word(at + 8 + size * 3), link: u32(at + 8 + size * 4) });
  }
  const names = raw[u16(counts + 8)]?.offset ?? -1;
  const dataOf = ({ type, offset, size: length }) => (type === 8 ? new Uint8Array() : bytes.subarray(offset, offset + length));
  const measured = pieceReader();
  const sections = raw.slice(1).map((section) => {
    const { entropy, md5 } = measured(dataOf(section), measurePiece) ?? UNREAD_PIECE;
    return { name: names < 0 ? "" : textAt(bytes, names + section.name, 256), virtualAddress: section.address, rawOffset: section.offset, size: section.size, entropy, md5, flags: [[2, "read"], [1, "write"], [4, "execute"]].filter(([bit]) => section.flags & bit).map(([, name]) => name) };
  });
  const offsetOf = (address) => {
    const part = programs.find((program) => program.type === 1 && address >= program.address && address < program.address + program.size);
    return part ? address - part.address + part.offset : -1;
  };
  const dynamic = programs.find(({ type }) => type === 2);
  const tags = [];
  for (let at = dynamic?.offset ?? bytes.length; tags.length < MAX_LIST && at + size * 2 <= bytes.length; at += size * 2) {
    const tag = word(at);
    if (!tag) break;
    tags.push({ tag, value: word(at + size) });
  }
  const strings = offsetOf(tags.find(({ tag }) => tag === 5)?.value ?? -1);
  const texts = (wanted) => (strings < 0 ? [] : tags.filter(({ tag }) => tag === wanted).map(({ value }) => textAt(bytes, strings + value, 512)));
  const interpreter = programs.find(({ type }) => type === 3);
  const byName = (name) => { const i = sections.findIndex((section) => section.name === name); return i < 0 ? null : dataOf(raw[i + 1]); };
  const idNote = byName(".note.gnu.build-id");
  const comments = byName(".comment");
  const kind = ELF_KINDS[u16(16)] ?? "file";
  const pie = u16(16) === 3 && Boolean(interpreter);
  const machine = ELF_MACHINES[u16(18)] ?? `machine ${u16(18)}`;
  const stripped = !raw.some(({ type }) => type === 2);
  const linkedWith = interpreter ? textAt(bytes, interpreter.offset, 256) : null;
  const magic = [`ELF ${wide ? 64 : 32}-bit ${little ? "LSB" : "MSB"} ${pie ? "pie executable" : kind}`, machine, `version 1 (${ELF_SYSTEMS[bytes[7]] ?? bytes[7]})`, dynamic ? "dynamically linked" : u16(16) === 2 ? "statically linked" : "", linkedWith ? `interpreter ${linkedWith}` : "", stripped ? "stripped" : "not stripped"].filter(Boolean).join(", ");
  return {
    magic, bits: wide ? 64 : 32, machine, kind: pie ? "position independent executable" : kind, system: ELF_SYSTEMS[bytes[7]] ?? String(bytes[7]), entryPoint: word(24), interpreter: linkedWith, stripped,
    buildId: idNote?.length > 16 ? Array.from(idNote.subarray(16), (byte) => byte.toString(16).padStart(2, "0")).join("") : null,
    libraries: texts(1), soname: texts(14)[0] ?? null, runPath: texts(29)[0] ?? texts(15)[0] ?? null,
    compilers: comments ? [...new Set(toLatin1(comments).split("\0").filter(Boolean))].slice(0, 20) : sections.some(({ name }) => name === ".go.buildinfo") ? ["Go"] : [],
    sections,
  };
}

const MAC_CPUS = { 7: "i386", 0x1000007: "x86_64", 12: "arm", 0x100000c: "arm64", 18: "ppc", 0x1000012: "ppc64" };
const MAC_KINDS = { 1: "object", 2: "executable", 4: "core", 6: "dynamically linked shared library", 7: "dynamic linker", 8: "bundle", 10: "debug symbols", 11: "kernel extension" };
const PLATFORMS = { 1: "macOS", 2: "iOS", 3: "tvOS", 4: "watchOS", 6: "Mac Catalyst", 7: "iOS simulator", 11: "visionOS" };

function thinMac(bytes, measured) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const little = magic === 0xfeedface || magic === 0xfeedfacf;
  const u32 = (at) => view.getUint32(at, little);
  const wide = u32(0) === 0xfeedfacf;
  if (!wide && u32(0) !== 0xfeedface) return null;
  const version = (value) => `${value >>> 16}.${(value >>> 8) & 255}${value & 255 ? `.${value & 255}` : ""}`;
  const result = { cpu: MAC_CPUS[u32(4)] ?? `cpu ${u32(4)}`, kind: MAC_KINDS[u32(12)] ?? `type ${u32(12)}`, platform: null, minimumSystem: null, uuid: null, entryPoint: null, encrypted: false, signed: false, identifier: null, teamId: null, libraries: [], segments: [] };
  for (let i = 0, at = wide ? 32 : 28; i < Math.min(u32(16), MAX_LIST) && at + 8 <= bytes.length; i++) {
    const [command, size] = [u32(at) & 0x7fffffff, u32(at + 4)];
    if (size < 8 || at + size > bytes.length) break;
    if (command === 12 || command === 24 || command === 31) result.libraries.push(textAt(bytes, at + u32(at + 8), size));
    else if (command === 27) result.uuid = Array.from(bytes.subarray(at + 8, at + 24), (byte) => byte.toString(16).padStart(2, "0")).join("");
    else if (command === 40) result.entryPoint = u32(at + 8);
    else if (command === 50) { result.platform = PLATFORMS[u32(at + 8)] ?? String(u32(at + 8)); result.minimumSystem = version(u32(at + 12)); }
    else if (command === 36 || command === 37) { result.platform = command === 36 ? "macOS" : "iOS"; result.minimumSystem = version(u32(at + 8)); }
    else if (command === 33 || command === 44) result.encrypted = u32(at + 16) !== 0;
    else if (command === 1 || command === 25) {
      const [from, length] = command === 25 ? [u32(at + 40), u32(at + 48)] : [u32(at + 32), u32(at + 36)];
      const data = bytes.subarray(from, from + length);
      result.segments.push({ name: textAt(bytes, at + 8, 16), rawOffset: from, size: data.length, entropy: measured(data, (piece) => spread(piece).entropy) });
    } else if (command === 29) readMacSignature(bytes, view, u32(at + 8), result);
    at += size;
  }
  return result;
}

function readMacSignature(bytes, view, start, result) {
  if (start + 12 > bytes.length || view.getUint32(start) !== 0xfade0cc0) return;
  result.signed = true;
  for (let i = 0; i < Math.min(view.getUint32(start + 8), 32); i++) {
    const at = start + view.getUint32(start + 16 + i * 8);
    if (at + 52 > bytes.length || view.getUint32(at) !== 0xfade0c02) continue;
    result.identifier ??= textAt(bytes, at + view.getUint32(at + 20), 256) || null;
    const team = view.getUint32(at + 8) >= 0x20200 ? view.getUint32(at + 48) : 0;
    if (team) result.teamId ??= textAt(bytes, at + team, 64) || null;
  }
}

export function machoDetails(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const slices = [];
  const measured = pieceReader();
  if (view.getUint32(0) === 0xcafebabe) {
    for (let i = 0; i < Math.min(view.getUint32(4), 20); i++) {
      const [offset, size] = [view.getUint32(16 + i * 20), view.getUint32(20 + i * 20)];
      const slice = offset + 32 < bytes.length ? thinMac(bytes.subarray(offset, offset + size), measured) : null;
      if (slice) slices.push(slice);
    }
  } else slices.push(thinMac(bytes, measured));
  if (!slices[0]) return null;
  const describe = ({ cpu, kind }) => `${/64/.test(cpu) ? "64-bit " : ""}${cpu} ${kind}`;
  const magic = slices.length > 1 ? `Mach-O universal binary with ${slices.length} architectures: ${slices.map(describe).join(", ")}` : `Mach-O ${describe(slices[0])}`;
  return { magic, slices };
}
