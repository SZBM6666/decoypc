import { toLatin1 } from "./bytes.js";

export function parsePe(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 64 || view.getUint16(0, true) !== 0x5a4d) return null;
  const header = view.getUint32(60, true);
  if (header + 24 > bytes.length || view.getUint32(header, true) !== 0x4550) return null;

  const optional = header + 24;
  if (optional + 2 > bytes.length) return null;
  const is64 = view.getUint16(optional, true) === 0x20b;
  const directories = optional + (is64 ? 112 : 96);
  if (directories + 128 > bytes.length) return null;
  const directory = (n) => ({
    rva: view.getUint32(directories + n * 8, true),
    size: view.getUint32(directories + n * 8 + 4, true),
  });
  const sectionTable = optional + view.getUint16(header + 20, true);
  const sections = [];
  for (let i = 0; i < view.getUint16(header + 6, true); i++) {
    const at = sectionTable + i * 40;
    if (at + 40 > bytes.length) break;
    sections.push({
      name: toLatin1(bytes.subarray(at, at + 8)).replace(/\0+$/, ""),
      virtualSize: view.getUint32(at + 8, true),
      rva: view.getUint32(at + 12, true),
      rawSize: view.getUint32(at + 16, true),
      raw: view.getUint32(at + 20, true),
      executable: (view.getUint32(at + 36, true) & 0x20000000) !== 0,
    });
  }

  const offset = (rva) => {
    const s = sections.find((x) => rva >= x.rva && rva < x.rva + x.rawSize);
    return s ? rva - s.rva + s.raw : -1;
  };
  const read = (rva, size) => {
    const at = offset(rva);
    return at < 0 || at + size > bytes.length ? null : bytes.subarray(at, at + size);
  };
  const text = (rva) => {
    const at = offset(rva);
    if (at < 0) return "";
    let end = at;
    while (end < bytes.length && bytes[end] && end - at < 512) end++;
    return toLatin1(bytes.subarray(at, end));
  };

  const pe = {
    is64,
    isDll: (view.getUint16(header + 22, true) & 0x2000) !== 0,
    timestamp: view.getUint32(header + 8, true),
    imageBase: is64 ? Number(view.getBigUint64(optional + 24, true)) : view.getUint32(optional + 28, true),
    isDotNet: directory(14).rva !== 0,
    clr: directory(14),
    hasSignature: directory(4).size !== 0,
    sections, read, offset,
    imports: new Set(), importedDlls: new Set(), exports: [], rcdata: [],
  };
  const safely = (task) => { try { task(); } catch { pe.damaged = true; } };

  safely(() => {
    const at = offset(directory(1).rva);
    if (!directory(1).rva || at < 0) return;
    for (let i = 0; i < 512; i++) {
      const entry = at + i * 20;
      const name = view.getUint32(entry + 12, true);
      if (!name) break;
      pe.importedDlls.add(text(name).toLowerCase());
      let thunk = offset(view.getUint32(entry, true) || view.getUint32(entry + 16, true));
      const size = is64 ? 8 : 4;
      for (let n = 0; n < 8192 && thunk >= 0 && thunk + size <= bytes.length; n++, thunk += size) {
        const low = view.getUint32(thunk, true);
        const high = is64 ? view.getUint32(thunk + 4, true) : low;
        if (!low && !(is64 && high)) break;
        if (!(high & 0x80000000)) pe.imports.add(text(low + 2));
      }
    }
  });
  safely(() => {
    const at = offset(directory(0).rva);
    if (!directory(0).rva || at < 0) return;
    const names = offset(view.getUint32(at + 32, true));
    for (let i = 0; i < Math.min(view.getUint32(at + 24, true), 4096); i++) pe.exports.push(text(view.getUint32(names + i * 4, true)));
  });
  safely(() => {
    const root = directory(2).rva;
    const base = offset(root);
    if (!root || base < 0) return;
    const entries = (at) => {
      const count = view.getUint16(at + 12, true) + view.getUint16(at + 14, true);
      return Array.from({ length: Math.min(count, 1024) }, (_, i) => ({
        id: view.getUint32(at + 16 + i * 8, true),
        to: view.getUint32(at + 20 + i * 8, true),
      }));
    };
    for (const type of entries(base)) {
      if (type.id !== 10 || !(type.to & 0x80000000)) continue;
      for (const item of entries(base + (type.to & 0x7fffffff))) {
        if (!(item.to & 0x80000000)) continue;
        for (const leaf of entries(base + (item.to & 0x7fffffff))) {
          const data = base + leaf.to;
          pe.rcdata.push({ id: item.id, rva: view.getUint32(data, true), size: view.getUint32(data + 4, true) });
        }
      }
    }
  });
  return pe;
}
