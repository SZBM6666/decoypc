import "./services.js";
import { APIS, INVALID, add, handleOf } from "./api.js";
import { FILE_TIME, fileNumber } from "./kernel.js";
import { objectName, status, viaKernel, withArguments } from "./system.js";

const N = "ntdll.dll";
const SMALL = 0xc0000004, MORE = 0x80000005, BAD_HANDLE = 0xc0000008, WRONG = 0xc000000d, UNKNOWN_KIND = 0xc0000003, MISSING = 0xc0000034, NO_PATH = 0xc000003a, TAKEN = 0xc0000035, IS_FOLDER = 0xc00000ba, NOT_FOLDER = 0xc0000103;
const FOLDER_ONLY = 1, FILE_ONLY = 0x40, FOR_BACKUP = 0x2000000, REMOVE_AT_END = 0x4000000;
const OPENED = 1, CREATED = 2, REPLACED = 3;
const plainPath = (name) => name.replace(/^\\\?\?\\/, "").replace(/^\\DosDevices\\/i, "");
const drop = (path) => path.replace(/^[a-z]:/i, "");
const openNative = (c, nameAt, statusAt, access, choice, options) => {
  const path = plainPath(objectName(c, nameAt)), args = withArguments(c), { pc } = c, isDevice = path.startsWith("\\"), isFile = Boolean(pc.lookup(path)), isFolder = !isFile && pc.isDirectory(path), there = isFile || isFolder;
  if (options & FOLDER_ONLY && isFile) return status(c, statusAt, NOT_FOLDER, 0);
  if (options & FILE_ONLY && isFolder) return status(c, statusAt, IS_FOLDER, 0);
  if (there && choice === 2 && !isDevice) return status(c, statusAt, TAKEN, 0);
  if (options & FOLDER_ONLY && !there && (choice === 2 || choice === 3)) viaKernel(c, "CreateDirectoryW", [c.m.newString(path, true), 0]);
  const handle = viaKernel(c, "CreateFileW", [c.m.newString(path, true), access, 0, 0, options & FOLDER_ONLY ? 3 : [2, 3, 1, 4, 5, 2][choice] ?? 3, FOR_BACKUP | (options & 0x1000 ? REMOVE_AT_END : 0), 0]);
  if (handle === INVALID) return status(c, statusAt, !isDevice && /\\.*\\/.test(drop(path)) && !pc.isDirectory(path.replace(/\\[^\\]*$/, "")) ? NO_PATH : MISSING, 0);
  c.m.putPtr(args[0], handle);
  return status(c, statusAt, 0, !there ? CREATED : [0, 4, 5].includes(choice) ? REPLACED : OPENED);
};
const isPlain = (c) => { const root = c.m.handles.get(c.m.ptr(c.n(2) + c.m.word)); return root ? root.kind !== "pipe" : !/^\\(?:Device\\|\?\?\\pipe)/i.test(objectName(c, c.n(2))); };
for (const [name, count, open] of [["NtCreateFile", 11, (c) => openNative(c, c.n(2), c.n(3), c.n(1), c.d(7), c.d(8))], ["NtOpenFile", 6, (c) => openNative(c, c.n(2), c.n(3), c.n(1), 1, c.d(5))]]) {
  const [, special] = APIS[name];
  add(N, name, count, (c) => (isPlain(c) ? open(c) : special(c)));
}

const attributesOf = (h) => (h.kind === "folder" ? 0x10 : 0x20);
const bytes = (size, fill) => { const out = new Uint8Array(size); fill(new DataView(out.buffer), out); return out; };
const lengthOf = (h) => BigInt(h.data?.length ?? 0);
const spaceOf = (h) => (lengthOf(h) + 4095n) & ~4095n;
const NAME = (h) => { const text = drop(h.path ?? ""); return bytes(4 + text.length * 2, (view) => { view.setUint32(0, text.length * 2, true); for (let i = 0; i < text.length; i++) view.setUint16(4 + i * 2, text.charCodeAt(i), true); }); };
const times = (view, at) => { for (let i = 0; i < 4; i++) view.setBigUint64(at + i * 8, BigInt(FILE_TIME), true); };
const DETAILS = {
  4: [40, (h) => bytes(40, (view) => { times(view, 0); view.setUint32(32, attributesOf(h), true); })],
  5: [24, (h) => bytes(24, (view, out) => { view.setBigUint64(0, spaceOf(h), true); view.setBigUint64(8, lengthOf(h), true); view.setUint32(16, 1, true); out[20] = h.removeAtEnd ? 1 : 0; out[21] = h.kind === "folder" ? 1 : 0; })],
  6: [8, (h) => bytes(8, (view) => view.setUint32(0, fileNumber(h), true))],
  7: [4, () => new Uint8Array(4)],
  8: [4, () => bytes(4, (view) => view.setUint32(0, 0x12019f, true))],
  9: [8, NAME],
  14: [8, (h) => bytes(8, (view) => view.setBigUint64(0, BigInt(h.at ?? 0), true))],
  16: [4, () => bytes(4, (view) => view.setUint32(0, 0x20, true))],
  17: [4, () => new Uint8Array(4)],
  34: [56, (h) => bytes(56, (view) => { times(view, 0); view.setBigUint64(32, spaceOf(h), true); view.setBigUint64(40, lengthOf(h), true); view.setUint32(48, attributesOf(h), true); })],
  35: [8, (h) => bytes(8, (view) => view.setUint32(0, attributesOf(h), true))],
  48: [8, NAME],
};
const ALL = [4, 5, 6, 7, 8, 14, 16, 17, 9];
DETAILS[18] = [104, (h) => { const parts = ALL.map((kind) => DETAILS[kind][1](h)), out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; }];
const answer = (c, [least, data], to, room, statusAt) => {
  if (room < least) return status(c, statusAt, SMALL, 0);
  c.m.write(to, data.subarray(0, room));
  return status(c, statusAt, room < data.length ? MORE : 0, Math.min(room, data.length));
};
add(N, "NtQueryInformationFile", 5, (c) => {
  const h = handleOf(c), found = DETAILS[c.d(4)];
  if (!h) return BAD_HANDLE;
  if (!found) return UNKNOWN_KIND;
  return answer(c, [found[0], found[1](h)], c.n(2), c.d(3), c.n(1));
});
add(N, "NtSetInformationFile", 5, (c) => {
  const h = handleOf(c), at = c.n(2), kind = c.d(4), w = c.m.word;
  if (!h) return BAD_HANDLE;
  if (kind === 14) h.at = Number(c.m.big(at));
  if ((kind === 13 && c.m.u8(at)) || (kind === 64 && c.m.u32(at) & 1)) { h.removeAtEnd = true; if (h.path) c.pc.remove(h.path); }
  if ((kind === 10 || kind === 65 || kind === 11) && h.path) {
    const size = Math.min(c.m.u32(at + w * 2), 65534), root = c.m.handles.get(c.m.ptr(at + w))?.path, given = plainPath(new TextDecoder("utf-16le").decode(c.m.read(at + w * 2 + 4, size))), folder = h.path.replace(/\\[^\\]*$/, "");
    if (!given) return status(c, c.n(1), WRONG, 0);
    const to = root ? `${root}\\${given}` : /[\\/]/.test(given) ? given : `${folder}\\${given}`, statusAt = c.n(1);
    if (c.pc.lookup(to) && !(c.m.u8(at) & 1)) return status(c, statusAt, TAKEN, 0);
    if (h.dirty && h.data) { c.pc.write(h.path, h.data); h.dirty = false; }
    viaKernel(c, kind === 11 ? "CreateHardLinkW" : "MoveFileExW", kind === 11 ? [c.m.newString(to, true), c.m.newString(h.path, true), 0] : [c.m.newString(h.path, true), c.m.newString(to, true), 1]);
    if (kind !== 11) h.path = c.pc.normalize(to);
    return status(c, statusAt, 0, 0);
  }
  if (kind === 20 && h.data) {
    const size = Number(c.m.big(at)), next = new Uint8Array(Math.min(size, 256 * 1024 * 1024));
    next.set(h.data.subarray(0, next.length));
    h.data = next; h.room = null; h.dirty = true;
  }
  return status(c, c.n(1), 0, 0);
});
const LABEL = "Windows", KIND = "NTFS";
const words = (view, at, text) => { for (let i = 0; i < text.length; i++) view.setUint16(at + i * 2, text.charCodeAt(i), true); };
const VOLUME = {
  1: [24, () => bytes(18 + LABEL.length * 2, (view, out) => { view.setBigUint64(0, BigInt(FILE_TIME), true); view.setUint32(8, 0x1a2b3c4d, true); view.setUint32(12, LABEL.length * 2, true); out[16] = 1; words(view, 18, LABEL); })],
  3: [24, () => bytes(24, (view) => { view.setBigUint64(0, 243967999n, true); view.setBigUint64(8, 125000000n, true); view.setUint32(16, 8, true); view.setUint32(20, 512, true); })],
  5: [16, () => bytes(12 + KIND.length * 2, (view) => { view.setUint32(0, 0x3e706ff, true); view.setUint32(4, 255, true); view.setUint32(8, KIND.length * 2, true); words(view, 12, KIND); })],
  7: [32, () => bytes(32, (view) => { view.setBigUint64(0, 243967999n, true); view.setBigUint64(8, 125000000n, true); view.setBigUint64(16, 125000000n, true); view.setUint32(24, 8, true); view.setUint32(28, 512, true); })],
};
add(N, "NtQueryVolumeInformationFile", 5, (c) => {
  const h = handleOf(c), kind = c.d(4), isScreen = c.n(0) < 0x20 || h?.console;
  if (kind === 4) { if (c.d(3) < 8) return SMALL; c.m.put32(c.n(2), isScreen ? 0x50 : h?.kind === "pipe" ? 0x11 : 7); c.m.put32(c.n(2) + 4, isScreen || h?.kind === "pipe" ? 0 : 0x20020); return status(c, c.n(1), 0, 8); }
  if (!h) return BAD_HANDLE;
  if (!VOLUME[kind]) return UNKNOWN_KIND;
  return answer(c, [VOLUME[kind][0], VOLUME[kind][1]()], c.n(2), c.d(3), c.n(1));
});
