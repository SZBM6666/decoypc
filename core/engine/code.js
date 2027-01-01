import { toLatin1 } from "../bytes.js";

const MAX_FUNCTIONS = 60000;
const MAX_IMPORTS = 20000;
const MAX_TEXT = 1024;
const isPrintable = (b) => (b >= 32 && b < 127) || b === 9 || b === 10 || b === 13;

export function openImage(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 256 || view.getUint16(0, true) !== 0x5a4d) return null;
  const header = view.getUint32(60, true);
  if (header + 264 > bytes.length || view.getUint32(header, true) !== 0x4550) return null;
  const optional = header + 24;
  const wide = view.getUint16(optional, true) === 0x20b;
  const base = wide ? Number(view.getBigUint64(optional + 24, true)) : view.getUint32(optional + 28, true);
  const directories = optional + (wide ? 112 : 96);
  const amount = Math.min(view.getUint32(directories - 4, true), 16);
  const directory = (n) => (n < amount && directories + n * 8 + 8 <= bytes.length ? { rva: view.getUint32(directories + n * 8, true), size: view.getUint32(directories + n * 8 + 4, true) } : { rva: 0, size: 0 });
  const sections = [];
  const table = optional + view.getUint16(header + 20, true);
  for (let i = 0; i < Math.min(view.getUint16(header + 6, true), 96) && table + i * 40 + 40 <= bytes.length; i++) {
    const at = table + i * 40;
    const raw = view.getUint32(at + 20, true) & ~0x1ff;
    sections.push({ name: toLatin1(bytes.subarray(at, at + 8)).replace(/\0[\s\S]*$/, ""), rva: view.getUint32(at + 12, true), raw, size: Math.max(0, Math.min(view.getUint32(at + 16, true), bytes.length - raw)), executable: (view.getUint32(at + 36, true) & 0x20000000) !== 0 });
  }
  let last = sections[0];
  const offsetOf = (rva) => {
    if (last && rva >= last.rva && rva < last.rva + last.size) return rva - last.rva + last.raw;
    for (const section of sections) if (rva >= section.rva && rva < section.rva + section.size) { last = section; return rva - section.rva + section.raw; }
    return -1;
  };
  const textAt = (rva, limit = 256) => {
    const at = offsetOf(rva);
    if (at < 0) return "";
    let end = at;
    while (end < bytes.length && end - at < limit && bytes[end]) end++;
    return toLatin1(bytes.subarray(at, end));
  };
  return { bytes, view, header, optional, wide, base, machine: view.getUint16(header + 4, true), isDll: (view.getUint16(header + 22, true) & 0x2000) !== 0, directory, sections, offsetOf, textAt, entry: view.getUint32(optional + 16, true) };
}

export function readImports(image) {
  const { view, bytes, wide, base, directory, offsetOf, textAt } = image;
  const slots = new Map();
  const step = wide ? 8 : 4;
  const readTable = (library, namesRva, slotsRva) => {
    let at = offsetOf(namesRva || slotsRva);
    for (let i = 0; at >= 0 && at + step <= bytes.length && slots.size < MAX_IMPORTS; i++, at += step) {
      const low = view.getUint32(at, true);
      const high = wide ? view.getUint32(at + 4, true) : 0;
      if (!low && !high) break;
      const isOrdinal = ((wide ? high : low) & 0x80000000) !== 0;
      const name = isOrdinal ? `#${low & 0xffff}` : textAt(low + 2);
      if (name) slots.set(slotsRva + i * step, { library: library.toLowerCase().replace(/\.(?:dll|drv|ocx|sys)$/, ""), name });
    }
  };
  const imports = offsetOf(directory(1).rva);
  for (let at = imports; directory(1).rva && imports >= 0 && at + 20 <= bytes.length && at < imports + 20 * 1024; at += 20) {
    const name = view.getUint32(at + 12, true);
    if (!name) break;
    readTable(textAt(name), view.getUint32(at, true), view.getUint32(at + 16, true));
  }
  const delayed = offsetOf(directory(13).rva);
  for (let at = delayed; directory(13).rva && delayed >= 0 && at + 32 <= bytes.length && at < delayed + 32 * 512; at += 32) {
    const shift = view.getUint32(at, true) & 1 ? 0 : base;
    const name = view.getUint32(at + 4, true) - shift;
    if (name <= 0) break;
    readTable(textAt(name), view.getUint32(at + 16, true) - shift, view.getUint32(at + 12, true) - shift);
  }
  return slots;
}

function readTextAt(image, rva) {
  const { bytes } = image;
  const at = image.offsetOf(rva);
  if (at < 0) return null;
  let end = at;
  const limit = Math.min(bytes.length, at + MAX_TEXT);
  while (end < limit && isPrintable(bytes[end])) end++;
  if (end - at >= 4) return toLatin1(bytes.subarray(at, end));
  let wide = "";
  for (let i = at; i + 1 < limit && isPrintable(bytes[i]) && bytes[i + 1] === 0; i += 2) wide += String.fromCharCode(bytes[i]);
  return wide.length >= 3 ? wide : null;
}

function functionStarts(image) {
  const { bytes, view, directory, offsetOf, sections, wide, entry } = image;
  const starts = new Set([entry]);
  const parents = new Map();
  if (wide && image.machine === 0x8664 && directory(3).size >= 12) {
    const table = offsetOf(directory(3).rva);
    for (let at = table; table >= 0 && at + 12 <= Math.min(bytes.length, table + directory(3).size) && starts.size < MAX_FUNCTIONS; at += 12) {
      const begin = view.getUint32(at, true);
      const unwind = offsetOf(view.getUint32(at + 8, true));
      if (!begin) break;
      starts.add(begin);
      if (unwind < 0 || unwind + 4 > bytes.length || !(bytes[unwind] & 0x20)) continue;
      const parentAt = unwind + 4 + ((bytes[unwind + 2] + 1) & ~1) * 2;
      if (parentAt + 4 <= bytes.length) parents.set(begin, view.getUint32(parentAt, true));
    }
  }
  if (!wide || starts.size < 8) {
    for (const section of sections) {
      if (!section.executable) continue;
      for (let at = section.raw + 1, end = section.raw + section.size - 5; at < end && starts.size < MAX_FUNCTIONS; at++) {
        const byte = bytes[at];
        if (byte === 0xe8) {
          const target = at - section.raw + section.rva + 5 + view.getInt32(at + 1, true);
          if (target > section.rva && target < section.rva + section.size) {
            const to = target - section.rva + section.raw;
            const before = bytes[to - 1];
            if (before === 0xcc || before === 0x90 || before === 0xc3 || before === 0 || bytes[to] === 0x55 || bytes[to - 3] === 0xc2) starts.add(target);
          }
        } else if (byte === 0x55 && bytes[at + 1] === 0x8b && bytes[at + 2] === 0xec) starts.add(at - section.raw + section.rva);
      }
    }
  }
  return { starts: [...starts].filter((rva) => offsetOf(rva) >= 0).sort((a, b) => a - b), parents };
}

export function readNativeFunctions(image) {
  const slots = readImports(image);
  const { bytes, view, wide, base, sections } = image;
  if (image.machine !== 0x14c && image.machine !== 0x8664) return { slots, functions: [] };
  const { starts, parents } = functionStarts(image);
  const found = new Map();
  const texts = new Map();
  const rootOf = (rva) => { let root = rva; for (let i = 0; i < 16 && parents.has(root); i++) root = parents.get(root); return root; };
  const stubs = new Map();
  const slotAt = (address) => slots.get(address);
  const stubAt = (target) => {
    if (stubs.has(target)) return stubs.get(target);
    let rva = target;
    let at = image.offsetOf(rva);
    let slot = null;
    if (at >= 0 && at + 6 <= bytes.length) {
      if (bytes[at] === 0x48 && bytes[at + 1] === 0xff) { at++; rva++; }
      if (bytes[at] === 0xff && bytes[at + 1] === 0x25) slot = slotAt(wide ? rva + 6 + view.getInt32(at + 2, true) : view.getUint32(at + 2, true) - base) ?? null;
    }
    stubs.set(target, slot);
    return slot;
  };
  const textOf = (rva) => {
    if (!texts.has(rva)) texts.set(rva, readTextAt(image, rva));
    return texts.get(rva);
  };
  const low = Math.min(...sections.map((s) => s.rva));
  const high = Math.max(...sections.map((s) => s.rva + s.size));
  let next = 0;
  for (const section of sections) {
    if (!section.executable) continue;
    while (next < starts.length && starts[next] < section.rva) next++;
    let current = null;
    const open = () => {
      const root = rootOf(starts[next]);
      if (!found.has(root)) found.set(root, { start: root, chunks: [], apis: [], texts: [] });
      current = found.get(root);
      const from = starts[next] - section.rva + section.raw;
      const stop = next + 1 < starts.length && starts[next + 1] < section.rva + section.size ? starts[next + 1] - section.rva + section.raw : section.raw + section.size;
      current.chunks.push([from, Math.min(stop, from + 65536)]);
      next++;
    };
    const shift = section.rva - section.raw;
    for (let at = section.raw, end = section.raw + section.size - 7; at < end; at++) {
      while (next < starts.length && starts[next] <= at + shift && starts[next] < section.rva + section.size) open();
      if (!current) continue;
      const byte = bytes[at];
      if (byte === 0xff && (bytes[at + 1] === 0x15 || bytes[at + 1] === 0x25)) {
        const slot = slotAt(wide ? at + shift + 6 + view.getInt32(at + 2, true) : view.getUint32(at + 2, true) - base);
        if (slot) current.apis.push(slot);
      } else if (byte === 0xe8 || byte === 0xe9) {
        const target = at + shift + 5 + view.getInt32(at + 1, true);
        if (target >= low && target < high) { const slot = stubAt(target); if (slot) current.apis.push(slot); }
      } else if (wide) {
        if ((byte === 0x48 || byte === 0x4c) && (bytes[at + 1] === 0x8d || bytes[at + 1] === 0x8b) && (bytes[at + 2] & 0xc7) === 5) {
          const target = at + shift + 7 + view.getInt32(at + 3, true);
          if (bytes[at + 1] === 0x8b) { const slot = slotAt(target); if (slot) current.apis.push(slot); }
          else if (target >= low && target < high) { const text = textOf(target); if (text) current.texts.push(text); }
        }
      } else if (byte === 0x68 || (byte >= 0xb8 && byte <= 0xbf) || byte === 0xa1 || (byte === 0x8b && (bytes[at + 1] & 0xc7) === 5) || (byte === 0xc7 && (bytes[at + 1] === 0x45 || bytes[at + 1] === 0x04 || bytes[at + 1] === 0x44))) {
        const operand = byte === 0x8b ? at + 2 : byte === 0xc7 ? at + (bytes[at + 1] === 0x44 ? 4 : 3) : at + 1;
        const target = view.getUint32(operand, true) - base;
        if (target < low || target >= high) continue;
        const slot = byte === 0xa1 || byte === 0x8b ? slotAt(target) : null;
        if (slot) current.apis.push(slot);
        else { const text = textOf(target); if (text) current.texts.push(text); }
      }
    }
  }
  return { slots, functions: [...found.values()] };
}

const TABLE_COLUMNS = {
  0: "2sggg", 1: "Rss", 2: "4ssTfm", 3: "f", 4: "2sb", 5: "m", 6: "422sbp", 7: "p", 8: "22s", 9: "tT", 10: "Psb", 11: "2Cb", 12: "HAb", 13: "Fb", 14: "2Db", 15: "24t", 16: "4f", 17: "b", 18: "te", 19: "e", 20: "2sT", 21: "tr", 22: "r", 23: "2sb", 24: "2mS", 25: "tMM", 26: "s", 27: "b", 28: "2Lsu", 29: "4f",
  32: "422224bss", 33: "4", 34: "444", 35: "22224bssb", 36: "4R", 37: "444R", 38: "4sb", 39: "44ssI", 40: "44sI", 41: "tt", 42: "22Os", 43: "Mb", 44: "nT",
};
const CODED = { T: [2, [2, 1, 27]], C: [2, [4, 23, 8]], H: [1, [4, 8]], F: [1, [4, 8]], D: [2, [2, 6, 32]], P: [3, [2, 1, 26, 6, 27]], S: [1, [20, 23]], M: [1, [6, 10]], L: [1, [4, 6]], I: [2, [38, 35, 39]], A: [3, [6, 10]], R: [2, [0, 26, 35, 1]], O: [1, [2, 6]] };
const HAS_ATTRIBUTE = [6, 4, 1, 2, 8, 9, 10, 0, 14, 23, 20, 17, 26, 27, 32, 35, 38, 39, 40, 42, 44, 43];
const SIMPLE = { f: 4, m: 6, p: 8, t: 2, e: 20, r: 23, u: 26, n: 42 };

export function readManaged(image) {
  const { bytes, view, directory, offsetOf } = image;
  const header = offsetOf(directory(14).rva);
  if (!directory(14).rva || header < 0 || header + 24 > bytes.length) return null;
  const root = offsetOf(view.getUint32(header + 8, true));
  if (root < 0 || root + 32 > bytes.length || view.getUint32(root, true) !== 0x424a5342) return null;
  let at = root + 16 + view.getUint32(root + 12, true) + 4;
  const streams = {};
  for (let i = view.getUint16(at - 2, true); i > 0 && at + 8 < bytes.length; i--) {
    let end = at + 8;
    while (bytes[end] && end < at + 40) end++;
    const name = toLatin1(bytes.subarray(at + 8, end));
    streams[name] ??= { from: root + view.getUint32(at, true), size: view.getUint32(at + 4, true) };
    at += 8 + ((end - at - 8 + 4) & ~3);
  }
  const tables = streams["#~"] ?? streams["#-"];
  if (!tables || !streams["#Strings"]) return null;
  const heaps = bytes[tables.from + 6];
  const present = view.getBigUint64(tables.from + 8, true);
  at = tables.from + 24;
  const rows = new Array(64).fill(0);
  for (let i = 0; i < 64; i++) if ((present >> BigInt(i)) & 1n) { rows[i] = view.getUint32(at, true); at += 4; }
  if (heaps & 0x40) at += 4;
  const sizes = { 2: 2, 4: 4, s: heaps & 1 ? 4 : 2, g: heaps & 2 ? 4 : 2, b: heaps & 4 ? 4 : 2 };
  for (const [letter, table] of Object.entries(SIMPLE)) sizes[letter] = rows[table] > 0xffff ? 4 : 2;
  for (const [letter, [bits, list]] of Object.entries(CODED)) sizes[letter] = Math.max(...list.map((t) => rows[t])) >= 1 << (16 - bits) ? 4 : 2;
  sizes.A = Math.max(...HAS_ATTRIBUTE.map((t) => rows[t])) >= 1 << 11 ? 4 : 2;
  sizes.H = sizes.A;
  sizes.A = Math.max(rows[6], rows[10]) >= 1 << 13 ? 4 : 2;
  const layout = {};
  for (let i = 0; i < 64; i++) {
    if (!rows[i]) continue;
    if (!TABLE_COLUMNS[i]) return null;
    const columns = [];
    let width = 0;
    for (const letter of TABLE_COLUMNS[i]) { columns.push([width, sizes[letter]]); width += sizes[letter]; }
    layout[i] = { from: at, width, columns };
    at += width * rows[i];
  }
  const cell = (table, row, column) => {
    const { from, width, columns } = layout[table];
    const place = from + (row - 1) * width + columns[column][0];
    return columns[column][1] === 4 ? view.getUint32(place, true) : view.getUint16(place, true);
  };
  const names = new Map();
  const nameAt = (offset) => {
    if (!names.has(offset)) {
      const from = streams["#Strings"].from + offset;
      let end = from;
      while (end < bytes.length && bytes[end] && end - from < 512) end++;
      names.set(offset, toLatin1(bytes.subarray(from, end)));
    }
    return names.get(offset);
  };
  const valid = (table, row) => row > 0 && row <= rows[table];
  const typeName = (table, row) => {
    if (!valid(table, row) || (table !== 1 && table !== 2)) return "";
    const space = nameAt(cell(table, row, 2));
    return `${space ? `${space}.` : ""}${nameAt(cell(table, row, 1))}`;
  };
  const members = new Map();
  const memberName = (row) => {
    if (!members.has(row)) {
      const parent = valid(10, row) ? cell(10, row, 0) : 0;
      const type = typeName([2, 1, 26, 6, 27][parent & 7], parent >>> 3);
      members.set(row, type ? `${type}::${nameAt(cell(10, row, 1))}` : null);
    }
    return members.get(row);
  };
  const natives = new Map();
  for (let row = 1; row <= Math.min(rows[28], 20000); row++) {
    const forwarded = cell(28, row, 1);
    if (forwarded & 1 && valid(26, cell(28, row, 3))) natives.set(forwarded >>> 1, { library: nameAt(cell(26, cell(28, row, 3), 0)).toLowerCase().replace(/\.dll$/, ""), name: nameAt(cell(28, row, 2)) });
  }
  const userText = (offset) => {
    const heap = streams["#US"];
    if (!heap || offset >= heap.size) return "";
    let from = heap.from + offset;
    const first = bytes[from];
    const size = first < 0x80 ? first : first < 0xc0 ? ((first & 0x3f) << 8) | bytes[from + 1] : ((first & 0x1f) << 24) | (bytes[from + 1] << 16) | (bytes[from + 2] << 8) | bytes[from + 3];
    from += first < 0x80 ? 1 : first < 0xc0 ? 2 : 4;
    let text = "";
    for (let i = from; i + 1 < Math.min(from + size, from + MAX_TEXT * 2); i += 2) text += String.fromCharCode(view.getUint16(i, true));
    return text;
  };
  const functions = [];
  for (let row = 1; row <= Math.min(rows[6], MAX_FUNCTIONS); row++) {
    const body = offsetOf(cell(6, row, 0));
    if (cell(6, row, 0) === 0 || body < 0 || body + 12 > bytes.length) continue;
    const tiny = (bytes[body] & 3) === 2;
    const from = tiny ? body + 1 : body + 12;
    const size = tiny ? bytes[body] >>> 2 : view.getUint32(body + 4, true);
    const to = Math.min(from + Math.min(size, 65536), bytes.length - 5);
    const method = { start: row, chunks: [[from, to]], apis: [], members: [], texts: [] };
    for (let i = from; i < to; i++) {
      const code = bytes[i];
      if (code !== 0x28 && code !== 0x6f && code !== 0x73 && code !== 0x72 && !(code === 6 && bytes[i - 1] === 0xfe)) continue;
      const kind = bytes[i + 4];
      const id = bytes[i + 1] | (bytes[i + 2] << 8) | (bytes[i + 3] << 16);
      if (code === 0x72) { if (kind !== 0x70) continue; const text = userText(id); if (text) method.texts.push(text); }
      else if (kind === 0x0a && valid(10, id)) { const name = memberName(id); if (name) method.members.push(name); }
      else if (kind === 0x2b && valid(43, id)) { const target = cell(43, id, 0); const name = target & 1 && valid(10, target >>> 1) ? memberName(target >>> 1) : null; if (name) method.members.push(name); }
      else if (kind === 0x06 && valid(6, id)) { const native = natives.get(id); if (native) method.apis.push(native); }
      else continue;
      i += 4;
    }
    functions.push(method);
  }
  return { functions, natives: [...natives.values()] };
}
