const MAX_STREAM = 64 * 1024 * 1024;
const END = 0xfffffffe;

export const isOle = (bytes) => bytes.length > 512 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

export function openOle(bytes) {
  if (!isOle(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  const miniShift = view.getUint16(32, true);
  if (sectorShift < 7 || sectorShift > 16 || miniShift < 4 || miniShift >= sectorShift) return null;
  const sectorSize = 1 << sectorShift;
  const sectorCount = Math.ceil(bytes.length / sectorSize);
  const sector = (n) => bytes.subarray((n + 1) * sectorSize, (n + 2) * sectorSize);

  const fatSectors = [];
  for (let i = 0; i < 109; i++) {
    const n = view.getUint32(76 + i * 4, true);
    if (n < sectorCount) fatSectors.push(n);
  }
  const perSector = sectorSize / 4;
  const seenTables = new Set();
  for (let next = view.getUint32(68, true); next < sectorCount && !seenTables.has(next);) {
    seenTables.add(next);
    const table = sector(next);
    if (table.length < sectorSize) break;
    const tableView = new DataView(table.buffer, table.byteOffset, table.byteLength);
    for (let i = 0; i < perSector - 1; i++) {
      const n = tableView.getUint32(i * 4, true);
      if (n < sectorCount) fatSectors.push(n);
    }
    next = tableView.getUint32((perSector - 1) * 4, true);
  }
  const fat = new Uint32Array(sectorCount + perSector).fill(END);
  fatSectors.slice(0, Math.ceil(sectorCount / perSector) + 1).forEach((n, index) => {
    const at = (n + 1) * sectorSize;
    for (let i = 0; i < perSector && at + i * 4 + 4 <= bytes.length && index * perSector + i < fat.length; i++) fat[index * perSector + i] = view.getUint32(at + i * 4, true);
  });

  const chain = (start, table, pick, size) => {
    const seen = new Set();
    const parts = [];
    let total = 0;
    for (let n = start; n < table.length && n < END && !seen.has(n) && total < size; n = table[n]) {
      seen.add(n);
      const part = pick(n);
      if (!part.length) break;
      parts.push(part);
      total += part.length;
    }
    const out = new Uint8Array(Math.min(total, size));
    let at = 0;
    for (const part of parts) {
      const piece = part.subarray(0, out.length - at);
      out.set(piece, at);
      at += piece.length;
    }
    return out;
  };

  const directory = chain(view.getUint32(48, true), fat, sector, 8 * 1024 * 1024);
  const directoryView = new DataView(directory.buffer);
  const entries = [];
  for (let at = 0; at + 128 <= directory.length && entries.length < 20000; at += 128) {
    const nameLength = Math.min(64, directoryView.getUint16(at + 64, true));
    entries.push({
      name: new TextDecoder("utf-16le").decode(directory.subarray(at, at + Math.max(0, nameLength - 2))),
      type: directory[at + 66], left: directoryView.getUint32(at + 68, true), right: directoryView.getUint32(at + 72, true), child: directoryView.getUint32(at + 76, true),
      start: directoryView.getUint32(at + 116, true), size: directoryView.getUint32(at + 120, true), classId: directory.subarray(at + 80, at + 96),
    });
  }
  const root = entries[0];
  if (root?.type !== 5) return null;
  const visited = new Set();
  const stack = [[root.child, ""]];
  while (stack.length) {
    const [index, folder] = stack.pop();
    const entry = entries[index];
    if (!entry || visited.has(index)) continue;
    visited.add(index);
    entry.path = folder + entry.name;
    stack.push([entry.left, folder], [entry.right, folder]);
    if (entry.type === 1) stack.push([entry.child, `${entry.path}/`]);
  }

  const cutoff = view.getUint32(56, true);
  let mini = null;
  let miniFat = null;
  const read = (entry) => {
    const size = Math.min(entry.size, MAX_STREAM);
    if (entry.size >= cutoff) return chain(entry.start, fat, sector, size);
    mini ??= chain(root.start, fat, sector, MAX_STREAM);
    if (!miniFat) {
      const raw = chain(view.getUint32(60, true), fat, sector, MAX_STREAM);
      const rawView = new DataView(raw.buffer);
      miniFat = Uint32Array.from({ length: raw.length >> 2 }, (_, i) => rawView.getUint32(i * 4, true));
    }
    return chain(entry.start, miniFat, (n) => mini.subarray(n << miniShift, (n + 1) << miniShift), size);
  };
  const streams = entries.filter((e) => e.type === 2 && e.path !== undefined);
  return { streams, read, classId: [...root.classId].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

export const isInstaller = (ole) => /^84100c00|^86100c00/.test(ole.classId);

export function decompressMacro(bytes, from = 0) {
  if (bytes[from] !== 1) return null;
  const out = [];
  let at = from + 1;
  while (at + 2 <= bytes.length && out.length < 8 * 1024 * 1024) {
    const header = bytes[at] | (bytes[at + 1] << 8);
    if (((header >> 12) & 7) !== 3) break;
    const end = Math.min(bytes.length, at + (header & 0xfff) + 3);
    at += 2;
    if (!(header & 0x8000)) {
      for (let i = 0; i < 4096 && at < bytes.length; i++) out.push(bytes[at++]);
      continue;
    }
    const start = out.length;
    while (at < end) {
      const flags = bytes[at++];
      for (let bit = 0; bit < 8 && at < end; bit++) {
        if (!((flags >> bit) & 1)) { out.push(bytes[at++]); continue; }
        if (at + 1 >= bytes.length) { at = end; break; }
        const token = bytes[at] | (bytes[at + 1] << 8);
        at += 2;
        const position = out.length - start;
        let offsetBits = 4;
        while (1 << offsetBits < position) offsetBits++;
        const lengthBits = 16 - offsetBits;
        const length = (token & ((1 << lengthBits) - 1)) + 3;
        const source = out.length - (token >> lengthBits) - 1;
        if (source < start || position + length > 4096) { at = end; break; }
        for (let i = 0; i < length; i++) out.push(out[source + i]);
      }
    }
    at = end;
  }
  return Uint8Array.from(out);
}

const ATTRIBUTE = [0x00, 0x41, 0x74, 0x74, 0x72, 0x69, 0x62, 0x75, 0x74, 0x00, 0x65];

export function readMacros(ole) {
  const modules = [];
  let project = false;
  for (const entry of ole.streams) {
    if (/(?:^|\/)_VBA_PROJECT$/i.test(entry.path)) project = true;
    if (!/(?:^|\/)VBA\//i.test(entry.path) || /\/(?:dir|_VBA_PROJECT|__SRP_\w+)$/i.test(entry.path) || modules.length >= 500) continue;
    const stream = ole.read(entry);
    for (let at = stream.indexOf(0x41); at >= 0; at = stream.indexOf(0x41, at + 1)) {
      if (at < 4 || stream[at - 4] !== 1 || !ATTRIBUTE.every((b, i) => stream[at - 1 + i] === b)) continue;
      const code = decompressMacro(stream, at - 4);
      if (code?.length) modules.push({ name: entry.name, text: new TextDecoder("windows-1252").decode(code) });
      break;
    }
  }
  return { project, modules };
}

export function readPackages(ole) {
  const found = [];
  for (const entry of ole.streams) {
    if (!/\x01Ole10Native$/i.test(entry.path) || found.length >= 50) continue;
    const stream = ole.read(entry);
    let at = 6;
    const string = () => {
      const from = at;
      while (at < stream.length && stream[at]) at++;
      return new TextDecoder("windows-1252").decode(stream.subarray(from, at++));
    };
    const label = string();
    const path = string();
    at += 4;
    if (at + 4 > stream.length) continue;
    const view = new DataView(stream.buffer);
    const temporary = view.getUint32(at, true);
    at += 4 + temporary;
    if (at + 4 > stream.length) continue;
    const size = view.getUint32(at, true);
    found.push({ name: (label || path || "object").split(/[\\/]/).pop().slice(0, 120), bytes: stream.subarray(at + 4, at + 4 + size) });
  }
  return found;
}

export function hasOldMacros(ole) {
  const entry = ole.streams.find((e) => /^(?:Workbook|Book)$/i.test(e.path));
  if (!entry) return false;
  const stream = ole.read(entry);
  for (let at = 0; at + 4 <= stream.length;) {
    const type = stream[at] | (stream[at + 1] << 8);
    const size = stream[at + 2] | (stream[at + 3] << 8);
    if (type === 0x85 && stream[at + 9] === 1) return true;
    if (type === 0x0a) return false;
    at += 4 + size;
  }
  return false;
}
