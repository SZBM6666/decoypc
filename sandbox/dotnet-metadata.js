const S = "s", G = "g", B = "b";
const coded = (bits, ...tables) => ({ bits, tables });
const TypeDefOrRef = coded(2, 2, 1, 27), HasConstant = coded(2, 4, 8, 23), HasAttribute = coded(5, 6, 4, 1, 2, 8, 9, 10, 0, 14, 23, 20, 17, 26, 27, 32, 35, 38, 39, 40, 42, 44, 43);
const HasMarshal = coded(1, 4, 8), HasSecurity = coded(2, 2, 6, 32), MemberParent = coded(3, 2, 1, 26, 6, 27), HasSemantics = coded(1, 20, 23), MethodDefOrRef = coded(1, 6, 10);
const Forwarded = coded(1, 4, 6), Implementation = coded(2, 38, 35, 39), AttributeType = coded(3, null, null, 6, 10, null), Scope = coded(2, 0, 26, 35, 1), TypeOrMethod = coded(1, 2, 6);
const TABLES = {
  0: [["generation", 2], ["name", S], ["mvid", G], ["enc", G], ["encBase", G]], 1: [["scope", Scope], ["name", S], ["space", S]],
  2: [["flags", 4], ["name", S], ["space", S], ["extends", TypeDefOrRef], ["fields", [4]], ["methods", [6]]], 3: [["field", [4]]], 4: [["flags", 2], ["name", S], ["signature", B]], 5: [["method", [6]]],
  6: [["rva", 4], ["implFlags", 2], ["flags", 2], ["name", S], ["signature", B], ["params", [8]]], 7: [["param", [8]]], 8: [["flags", 2], ["sequence", 2], ["name", S]], 9: [["type", [2]], ["face", TypeDefOrRef]],
  10: [["parent", MemberParent], ["name", S], ["signature", B]], 11: [["type", 2], ["parent", HasConstant], ["value", B]], 12: [["parent", HasAttribute], ["type", AttributeType], ["value", B]], 13: [["parent", HasMarshal], ["native", B]],
  14: [["action", 2], ["parent", HasSecurity], ["set", B]], 15: [["packing", 2], ["size", 4], ["parent", [2]]], 16: [["offset", 4], ["field", [4]]], 17: [["signature", B]], 18: [["parent", [2]], ["events", [20]]], 19: [["event", [20]]],
  20: [["flags", 2], ["name", S], ["type", TypeDefOrRef]], 21: [["parent", [2]], ["properties", [23]]], 22: [["property", [23]]], 23: [["flags", 2], ["name", S], ["signature", B]], 24: [["semantics", 2], ["method", [6]], ["association", HasSemantics]],
  25: [["type", [2]], ["body", MethodDefOrRef], ["declaration", MethodDefOrRef]], 26: [["name", S]], 27: [["signature", B]], 28: [["flags", 2], ["member", Forwarded], ["name", S], ["scope", [26]]], 29: [["rva", 4], ["field", [4]]],
  30: [["a", 4], ["b", 4]], 31: [["a", 4]], 32: [["hash", 4], ["major", 2], ["minor", 2], ["build", 2], ["revision", 2], ["flags", 4], ["key", B], ["name", S], ["culture", S]], 33: [["a", 4]], 34: [["a", 4], ["b", 4], ["c", 4]],
  35: [["major", 2], ["minor", 2], ["build", 2], ["revision", 2], ["flags", 4], ["key", B], ["name", S], ["culture", S], ["hash", B]], 36: [["a", 4], ["ref", [35]]], 37: [["a", 4], ["b", 4], ["c", 4], ["ref", [35]]],
  38: [["flags", 4], ["name", S], ["hash", B]], 39: [["flags", 4], ["id", 4], ["name", S], ["space", S], ["implementation", Implementation]], 40: [["offset", 4], ["flags", 4], ["name", S], ["implementation", Implementation]],
  41: [["inner", [2]], ["outer", [2]]], 42: [["number", 2], ["flags", 2], ["owner", TypeOrMethod], ["name", S]], 43: [["method", MethodDefOrRef], ["instantiation", B]], 44: [["owner", [42]], ["constraint", TypeDefOrRef]],
};

const LARGEST_IMAGE = 400 * 1024 * 1024;

const copySections = (file, image, sections) => { for (const { rva, raw, rawSize, size } of sections) if (raw < file.length) image.set(file.subarray(raw, Math.min(file.length, raw + Math.min(rawSize, size ? ((size + 4095) & ~4095) >>> 0 : rawSize), raw + image.length - rva)), rva); };

export function mapImage(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 256 || view.getUint16(0, true) !== 0x5a4d) return null;
  const pe = view.getUint32(60, true);
  if (pe + 256 > file.length || view.getUint32(pe, true) !== 0x4550) return null;
  const count = view.getUint16(pe + 6, true), optional = pe + 24, size = view.getUint16(pe + 20, true), wide = view.getUint16(optional, true) === 0x20b;
  const directories = optional + (wide ? 112 : 96), clr = view.getUint32(directories + 14 * 8, true), headers = view.getUint32(optional + 60, true);
  if (!clr) return null;
  const sections = [];
  let end = Math.max(headers, view.getUint32(optional + 56, true));
  for (let i = 0; i < Math.min(count, 96); i++) {
    const at = optional + size + i * 40;
    if (at + 40 > file.length) break;
    const section = { name: at, size: view.getUint32(at + 8, true), rva: view.getUint32(at + 12, true), rawSize: view.getUint32(at + 16, true), raw: view.getUint32(at + 20, true) };
    sections.push(section);
    end = Math.max(end, section.rva + Math.max(section.size, Math.min(section.rawSize, file.length)));
  }
  if (end > LARGEST_IMAGE) return null;
  const image = new Uint8Array(end);
  image.set(file.subarray(0, Math.min(headers, end, file.length)));
  copySections(file, image, sections);
  const base = wide ? Number(view.getBigUint64(optional + 24, true)) : view.getUint32(optional + 28, true);
  return { image, clr, base, wide, dll: (view.getUint16(pe + 22, true) & 0x2000) !== 0, machine: view.getUint16(pe + 4, true), stamp: view.getUint32(pe + 8, true), sections, resources: view.getUint32(directories + 16, true) };
}

const HEAPS = { "#Strings": "strings", "#US": "user", "#GUID": "guids", "#Blob": "blobs" };
const decodeName = new TextDecoder("utf-8"), decodeWide = new TextDecoder("utf-16le");

export class Metadata {
  constructor(file) {
    const pe = mapImage(file);
    if (!pe) throw new Error("This is not a .NET program");
    this.pe = pe; this.file = file; this.mapped = pe.image; this.flat = null; this.stale = false;
    const v = (this.view = new DataView(pe.image.buffer));
    this.flags = v.getUint32(pe.clr + 16, true);
    this.entry = v.getUint32(pe.clr + 20, true);
    this.resourceBase = v.getUint32(pe.clr + 24, true);
    this.resourceSize = v.getUint32(pe.clr + 28, true);
    const root = v.getUint32(pe.clr + 8, true);
    if (v.getUint32(root, true) !== 0x424a5342) throw new Error("The .NET tables are damaged");
    const length = v.getUint32(root + 12, true);
    this.version = decodeName.decode(pe.image.subarray(root + 16, root + 16 + length)).replace(/\0.*$/s, "");
    let at = root + 16 + length;
    const streams = v.getUint16(at + 2, true);
    at += 4;
    this.strings = this.blobs = this.guids = this.user = new Uint8Array(1);
    let tables = 0;
    for (let i = 0; i < Math.min(streams, 64); i++) {
      const offset = root + v.getUint32(at, true), size = v.getUint32(at + 4, true);
      let end = at + 8;
      while (pe.image[end]) end++;
      const name = decodeName.decode(pe.image.subarray(at + 8, end)), heap = pe.image.subarray(offset, offset + size);
      if (name === "#~" || name === "#-") tables ||= offset;
      else { const key = HEAPS[name]; if (key && heap.length > this[key].length) this[key] = heap; }
      at += 8 + ((end - at - 8 + 4) & ~3);
    }
    if (!tables) throw new Error("The .NET tables are missing");
    this.readTables(tables);
    this.names = new Map(); this.held = new Map(); this.texts = new Map();
  }

  readTables(start) {
    const v = this.view, heaps = v.getUint8(start + 6), low = v.getUint32(start + 8, true), high = v.getUint32(start + 12, true);
    const present = (i) => (i < 32 ? (low >>> i) & 1 : (high >>> (i - 32)) & 1);
    this.count = new Uint32Array(64);
    let at = start + 24;
    for (let i = 0; i < 64; i++) if (present(i)) { this.count[i] = v.getUint32(at, true); at += 4; }
    if (heaps & 0x40) at += 4;
    const wide = { s: heaps & 1 ? 4 : 2, g: heaps & 2 ? 4 : 2, b: heaps & 4 ? 4 : 2 };
    this.tables = [];
    for (let i = 0; i < 45; i++) {
      const columns = TABLES[i], made = [];
      let size = 0;
      for (const [name, type] of columns) {
        let width, kind;
        if (typeof type === "number") { width = type; kind = "n"; } else if (typeof type === "string") { width = wide[type]; kind = type; } else if (Array.isArray(type)) { width = this.count[type[0]] < 65536 ? 2 : 4; kind = "n"; } else {
          width = type.tables.every((t) => t === null || this.count[t] < 1 << (16 - type.bits)) ? 2 : 4; kind = type;
        }
        made.push({ name, kind, width, at: size });
        size += width;
      }
      this.tables[i] = { start: at, size, columns: made };
      at += size * this.count[i];
    }
  }

  row(table, id) {
    const key = table * 0x1000000 + id;
    let row = this.held.get(key);
    if (row) return row;
    const t = this.tables[table];
    if (id < 1 || id > this.count[table]) return null;
    row = { id };
    for (const c of t.columns) {
      const at = t.start + (id - 1) * t.size + c.at, n = c.width === 2 ? this.view.getUint16(at, true) : this.view.getUint32(at, true);
      if (c.kind === "n" || c.kind === "b" || c.kind === "g") row[c.name] = n;
      else if (c.kind === "s") row[c.name] = this.name(n);
      else { const which = c.kind.tables[n & ((1 << c.kind.bits) - 1)]; row[c.name] = which === undefined || which === null || !(n >>> c.kind.bits) ? 0 : (which << 24) | (n >>> c.kind.bits); }
    }
    this.held.set(key, row);
    return row;
  }

  name(at) {
    let text = this.names.get(at);
    if (text === undefined) {
      let end = at;
      while (end < this.strings.length && this.strings[end]) end++;
      this.names.set(at, (text = decodeName.decode(this.strings.subarray(at, end))));
    }
    return text;
  }
  sized(heap, at) {
    const a = heap[at];
    if (a === undefined) return [0, at];
    if (a < 0x80) return [a, at + 1];
    if (a < 0xc0) return [((a & 0x3f) << 8) | heap[at + 1], at + 2];
    return [((a & 0x1f) * 0x1000000) + ((heap[at + 1] << 16) | (heap[at + 2] << 8) | heap[at + 3]), at + 4];
  }
  blob(at) { const [size, from] = this.sized(this.blobs, at); return this.blobs.subarray(from, from + size); }
  guid(n) { return this.guids.subarray((n - 1) * 16, n * 16); }
  text(at) {
    let text = this.texts.get(at);
    if (text === undefined) { const [size, from] = this.sized(this.user, at); this.texts.set(at, (text = decodeWide.decode(this.user.subarray(from, from + ((size - 1) & ~1))))); }
    return text;
  }
  range(table, id, column, target) {
    const from = this.row(table, id)[column], to = id < this.count[table] ? this.row(table, id + 1)[column] : this.count[target] + 1;
    return [from, Math.max(from, Math.min(to, this.count[target] + 1))];
  }
  index(table, column) {
    const key = `${table}.${column}`;
    this.indexes ??= new Map();
    let map = this.indexes.get(key);
    if (!map) {
      map = new Map();
      for (let i = 1; i <= this.count[table]; i++) { const row = this.row(table, i), at = row[column], list = map.get(at); if (list) list.push(row); else map.set(at, [row]); }
      this.indexes.set(key, map);
    }
    return map;
  }
  find(table, column, value) { return this.index(table, column).get(value) ?? []; }

  get image() { if (this.stale) { this.stale = false; copySections(this.flat, this.mapped, this.pe.sections); } return this.mapped; }
  get plain() { return (this.flat ??= this.file.slice()); }

  body(rva) {
    const at = rva, image = this.image, v = this.view, first = image[at];
    if (rva <= 0 || rva >= image.length) return null;
    if ((first & 3) === 2) return { code: at + 1, size: first >> 2, stack: 8, locals: 0, clauses: [], zero: true };
    if ((first & 3) !== 3) return null;
    const flags = v.getUint16(at, true), stack = v.getUint16(at + 2, true), size = v.getUint32(at + 4, true), locals = v.getUint32(at + 8, true), code = at + (flags >> 12) * 4, clauses = [];
    if (flags & 8) {
      let section = (code + size + 3) & ~3;
      for (let more = true, n = 0; more && n < 64; n++) {
        const kind = image[section], fat = kind & 0x40, length = fat ? v.getUint32(section, true) >>> 8 : image[section + 1];
        more = Boolean(kind & 0x80);
        if (kind & 1) for (let p = section + 4, end = section + length; p + (fat ? 24 : 12) <= end; p += fat ? 24 : 12) clauses.push(fat
          ? { flags: v.getUint32(p, true), start: v.getUint32(p + 4, true), end: v.getUint32(p + 4, true) + v.getUint32(p + 8, true), handler: v.getUint32(p + 12, true), last: v.getUint32(p + 12, true) + v.getUint32(p + 16, true), token: v.getUint32(p + 20, true) }
          : { flags: v.getUint16(p, true), start: v.getUint16(p + 2, true), end: v.getUint16(p + 2, true) + image[p + 4], handler: v.getUint16(p + 5, true), last: v.getUint16(p + 5, true) + image[p + 7], token: v.getUint32(p + 8, true) });
        section = (section + length + 3) & ~3;
      }
    }
    return { code, size, stack, locals, clauses, zero: Boolean(flags & 16) };
  }
}

export class Reader {
  constructor(bytes, at = 0) { this.bytes = bytes; this.at = at; }
  byte() { return this.bytes[this.at++] ?? 0; }
  number() {
    const a = this.byte();
    if (a < 0x80) return a;
    if (a < 0xc0) return ((a & 0x3f) << 8) | this.byte();
    return ((a & 0x1f) * 0x1000000) + ((this.byte() << 16) | (this.byte() << 8) | this.byte());
  }
  token() { const n = this.number(); return ([2, 1, 27][n & 3] << 24) | (n >>> 2); }
  type(depth = 0) {
    if (depth > 60) throw new Error("The .NET tables are damaged");
    const code = this.byte();
    switch (code) {
      case 0x0f: return { k: "ptr", of: this.type(depth + 1) };
      case 0x10: return { k: "ref", of: this.type(depth + 1) };
      case 0x11: case 0x12: return { k: "token", token: this.token(), value: code === 0x11 };
      case 0x13: return { k: "var", n: this.number() };
      case 0x1e: return { k: "mvar", n: this.number() };
      case 0x14: { const of = this.type(depth + 1), rank = this.number(), sizes = this.number(); for (let i = 0; i < sizes; i++) this.number(); const lows = this.number(); for (let i = 0; i < lows; i++) this.number(); return { k: "array", of, rank }; }
      case 0x15: { const base = this.type(depth + 1), count = this.number(), args = []; for (let i = 0; i < Math.min(count, 256); i++) args.push(this.type(depth + 1)); return { k: "generic", base, args }; }
      case 0x1b: return { k: "function", signature: this.method(depth + 1) };
      case 0x1d: return { k: "vector", of: this.type(depth + 1) };
      case 0x1f: case 0x20: { const token = this.token(), of = this.type(depth + 1); return code === 0x1f ? { ...of, required: token } : of; }
      case 0x41: return this.type(depth + 1);
      case 0x45: return { ...this.type(depth + 1), pinned: true };
      default: return { k: "basic", code };
    }
  }
  method(depth = 0) {
    const flags = this.byte(), generic = flags & 0x10 ? this.number() : 0, count = this.number(), returns = this.type(depth), params = [];
    let fixed = count;
    for (let i = 0; i < Math.min(count, 1000); i++) { if (this.bytes[this.at] === 0x41) { this.at++; fixed = i; } params.push(this.type(depth)); }
    return { flags, instance: Boolean(flags & 0x20), generic, returns, params, fixed, vararg: (flags & 15) === 5 };
  }
}
