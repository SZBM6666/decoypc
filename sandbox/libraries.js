import { parsePe } from "../core/pe.js";

const KNOWN = /^(?:ntdll|kernel32|kernelbase|user32|gdi32|gdi32full|advapi32|sechost|rpcrt4|ole32|oleaut32|combase|shell32|shlwapi|ws2_32|imm32|msctf|setupapi|psapi|normaliz|wldap32|nsi|bcryptprimitives|clbcatq|comdlg32|shcore|difxapi|coml2)\.dll$/;
const OURS = /^(?:ucrtbase|vcruntime\d+(?:_\d+)?|msvcrt|crtdll)d?\.dll$/;
const align = (n, step = 4096) => Math.ceil(n / step) * step;

const nameOf = (name) => { const last = name.toLowerCase().split(/[\\/]/).pop(); return /\.[a-z0-9]{1,4}$/.test(last) ? last : `${last}.dll`; };
export function findLibrary(m, name, near = "") {
  const key = nameOf(name);
  if (KNOWN.test(key) || OURS.test(key) || /^(?:api-ms-win|ext-ms)-/.test(key)) return null;
  const direct = /[\\/]/.test(name), own = m.program.replace(/\\[^\\]+$/, "");
  const folders = direct ? [""] : [near, own, m.state.folder, ...(m.state.libraryFolders ?? []), ...(m.state.variables?.get("path") ?? "").split(";")].filter(Boolean);
  for (const folder of folders) {
    const path = m.pc.normalize(direct ? name.replace(/[^\\/]+$/, key) : `${folder}\\${key}`), file = m.pc.files.get(path.toLowerCase());
    if (file?.data?.length > 1024 && file.data[0] === 0x4d && file.data[1] === 0x5a) return file;
  }
  return null;
}

export function mapLibrary(m, file, fresh) {
  const path = file.path.toLowerCase(), known = m.libraries.get(path);
  if (known) return known;
  const bytes = file.data, pe = parsePe(bytes);
  if (!pe || pe.isDotNet || pe.is64 !== m.is64) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), header = view.getUint32(60, true), optional = header + 24;
  const size = align(view.getUint32(optional + 56, true));
  if (!size || size > 0x10000000) return null;
  const preferred = pe.imageBase, base = m.tryMap(preferred, size, "library") || m.pages(size, 0, "library");
  if (!base) return null;
  m.write(base, bytes.subarray(0, Math.min(view.getUint32(optional + 60, true), size)));
  for (const s of pe.sections) {
    const length = Math.min(s.rawSize, size - s.rva);
    if (length > 0 && s.raw < bytes.length) m.write(base + s.rva, bytes.subarray(s.raw, Math.min(s.raw + length, bytes.length)));
  }
  const image = { path: file.path, name: nameOf(file.path), base, size, view, directories: optional + (m.is64 ? 112 : 96), pe, entry: view.getUint32(optional + 16, true) };
  m.libraries.set(path, image);
  m.loadOrder.push([file.path, base, size]);
  if (base !== preferred) relocate(m, image, base - preferred);
  m.linkImports(image, fresh);
  addTls(m, image);
  fresh.push(image);
  if (m.peb) m.linkModules();
  return image;
}

function relocate(m, image, delta) {
  const at = m.directoryOf(image, 5), total = image.view.getUint32(image.directories + 44, true), change = BigInt(delta);
  if (!at) return;
  const data = m.read(image.base + at, total), view = new DataView(data.buffer);
  for (let block = 0; block + 8 <= total;) {
    const page = view.getUint32(block, true), size = view.getUint32(block + 4, true);
    if (size < 8) break;
    const now = m.read(image.base + page, Math.min(4104, image.size - page)), words = new DataView(now.buffer);
    for (let i = block + 8; i + 2 <= block + size && i + 2 <= total; i += 2) {
      const entry = view.getUint16(i, true), kind = entry >> 12, place = entry & 4095;
      if (kind === 10) words.setBigUint64(place, BigInt.asUintN(64, words.getBigUint64(place, true) + change), true);
      else if (kind === 3) words.setUint32(place, (words.getUint32(place, true) + delta) >>> 0, true);
    }
    m.write(image.base + page, now);
    block += size;
  }
}

export function exportOf(m, image, name, depth = 0) {
  const table = m.directoryOf(image, 0);
  if (!table || depth > 8) return 0;
  const at = image.base + table;
  if (!image.exports) {
    image.exports = new Map();
    const count = Math.min(m.u32(at + 24), 65536), names = image.base + m.u32(at + 32), order = image.base + m.u32(at + 36);
    for (let i = 0; i < count; i++) image.exports.set(m.string(image.base + m.u32(names + i * 4), false), m.u16(order + i * 2));
  }
  const index = typeof name === "number" ? name - m.u32(at + 16) : image.exports.get(name);
  if (index === undefined || index < 0 || index >= m.u32(at + 20)) return 0;
  const rva = m.u32(image.base + m.u32(at + 28) + index * 4);
  if (!rva) return 0;
  if (rva < table || rva >= table + image.view.getUint32(image.directories + 4, true)) return image.base + rva;
  const [dll, wanted] = m.string(image.base + rva, false).split(/\.(?=[^.]+$)/), file = findLibrary(m, `${dll}.dll`, image.path.replace(/\\[^\\]+$/, ""));
  const target = file && mapLibrary(m, file, []);
  return target ? exportOf(m, target, /^#/.test(wanted) ? Number(wanted.slice(1)) : wanted, depth + 1) : m.address(wanted, `${dll}.dll`);
}

function addTls(m, image) {
  const at = m.directoryOf(image, 9);
  if (!at) return;
  const place = m.ptr(image.base + at + m.word * 2), index = m.tlsImages.push(image) - 1;
  if (place) m.put32(place, index);
  for (const thread of m.threads) if (!thread.done) fillTls(m, thread.teb, image, index);
}
export function fillTls(m, teb, image, index) {
  const at = image.base + m.directoryOf(image, 9), from = m.ptr(at), size = Math.max(0, m.ptr(at + m.word) - from), zero = m.u32(at + m.word * 4);
  let slots = m.ptr(teb + m.word * 11);
  if (!slots) { slots = m.alloc(m.word * 128); m.putPtr(teb + m.word * 11, slots); }
  const block = m.alloc(Math.max(size + zero, 16));
  if (size > 0) m.write(block, m.read(from, size));
  m.putPtr(slots + index * m.word, block);
}
export function tlsCallbacks(m, image) {
  const table = m.directoryOf(image, 9), out = [];
  if (!table) return out;
  let at = m.ptr(image.base + table + m.word * 3);
  for (let i = 0; at && i < 16; i++, at += m.word) { const target = m.ptr(at); if (!target) break; out.push(target); }
  return out;
}

export function* startLibraries(m, fresh, atStart = 0) {
  for (const image of fresh) {
    for (const target of tlsCallbacks(m, image)) yield { target, args: [image.base, 1, atStart] };
    if (!image.entry) continue;
    const fine = yield { target: image.base + image.entry, args: [image.base, 1, atStart] };
    if (!(Number(fine) & 0xff)) image.refused = true;
  }
}
