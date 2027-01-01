export const WIDTHS = (() => {
  const widths = new Uint8Array(256).fill(1);
  const set = (from, to, width) => widths.fill(width, from, to + 1);
  for (const op of [0x02, 0x05, 0x08, 0x13, 0x15, 0x16, 0x19, 0x1a, 0x1c, 0x1f, 0x20, 0x22, 0x23, 0x29, 0xfe, 0xff]) widths[op] = 2;
  for (const op of [0x03, 0x06, 0x09, 0x14, 0x17, 0x1b, 0x24, 0x25, 0x26, 0x2a, 0x2b, 0x2c, 0xfc, 0xfd]) widths[op] = 3;
  widths[0x18] = 5;
  set(0x2d, 0x3d, 2);
  set(0x44, 0x6d, 2);
  set(0x6e, 0x72, 3);
  set(0x74, 0x78, 3);
  set(0x90, 0xaf, 2);
  set(0xd0, 0xe2, 2);
  set(0xfa, 0xfb, 4);
  return widths;
})();

const scratch = new DataView(new ArrayBuffer(8));

export const isDex = (bytes) => bytes?.length > 0x70 && bytes[0] === 0x64 && bytes[1] === 0x65 && bytes[2] === 0x78 && bytes[3] === 0x0a;

export function dexFiles(bytes) {
  const files = [];
  for (let at = 0; at < bytes.length && files.length < 100;) {
    if (!isDex(bytes.subarray(at))) break;
    const dex = new Dex(bytes, at);
    files.push(dex);
    if (dex.version < 41 || !dex.fileSize) break;
    at += dex.fileSize;
  }
  return files;
}

export class Dex {
  constructor(bytes, base = 0) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.version = Number(String.fromCharCode(...bytes.subarray(base + 4, base + 7))) || 35;
    const word = (at) => this.view.getUint32(base + at, true);
    this.fileSize = word(0x20);
    this.origin = this.version >= 41 ? 0 : base;
    const table = (at, width) => {
      const from = this.origin + word(at + 4);
      return { count: Math.min(word(at), Math.max(0, Math.floor((bytes.length - from) / width))), from };
    };
    this.stringIds = table(0x38, 4);
    this.typeIds = table(0x40, 4);
    this.protoIds = table(0x48, 12);
    this.fieldIds = table(0x50, 8);
    this.methodIds = table(0x58, 8);
    this.classDefs = table(0x60, 32);
    this.stringCache = new Array(this.stringIds.count);
    this.methodCache = [];
    this.protoCache = [];
    this.damaged = false;
    this.room = Math.max(64 * 1024 * 1024, bytes.length * 4);
  }

  string(index) {
    if (!(index < this.stringIds.count)) return "";
    const known = this.stringCache[index];
    if (known !== undefined) return known;
    let text = "";
    try { text = this.readString(this.origin + this.view.getUint32(this.stringIds.from + index * 4, true)); } catch { this.damaged = true; }
    return (this.stringCache[index] = text);
  }

  readString(at) {
    const { bytes } = this;
    while (bytes[at++] & 0x80);
    let out = "";
    let codes = [];
    for (;;) {
      const a = bytes[at++];
      if (!a) break;
      if (a < 0x80) codes.push(a);
      else if ((a & 0xe0) === 0xc0) codes.push(((a & 0x1f) << 6) | (bytes[at++] & 0x3f));
      else { codes.push(((a & 0x0f) << 12) | ((bytes[at] & 0x3f) << 6) | (bytes[at + 1] & 0x3f)); at += 2; }
      if (--this.room < 0) { this.damaged = true; break; }
      if (codes.length >= 4096) { out += String.fromCharCode.apply(null, codes); codes = []; }
    }
    return out + String.fromCharCode.apply(null, codes);
  }

  type(index) {
    return index < this.typeIds.count ? this.string(this.view.getUint32(this.typeIds.from + index * 4, true)) : "";
  }

  typeList(offset) {
    if (!offset) return [];
    const at = this.origin + offset;
    const list = [];
    const count = Math.min(this.view.getUint32(at, true), 65535);
    for (let i = 0; i < count; i++) list.push(this.type(this.view.getUint16(at + 4 + i * 2, true)));
    return list;
  }

  proto(index) {
    if (this.protoCache[index]) return this.protoCache[index];
    const at = this.protoIds.from + index * 12;
    const parameters = this.typeList(this.view.getUint32(at + 8, true));
    const returns = this.type(this.view.getUint32(at + 4, true));
    return (this.protoCache[index] = { parameters, returns, text: `(${parameters.join("")})${returns}` });
  }

  method(index) {
    if (this.methodCache[index]) return this.methodCache[index];
    if (!(index < this.methodIds.count)) return null;
    const at = this.methodIds.from + index * 8;
    const proto = this.proto(this.view.getUint16(at + 2, true));
    const name = this.string(this.view.getUint32(at + 4, true));
    return (this.methodCache[index] = { owner: this.type(this.view.getUint16(at, true)), name, proto, key: name + proto.text });
  }

  methodName(index) {
    if (!(index < this.methodIds.count)) return "";
    const at = this.methodIds.from + index * 8;
    return `${this.type(this.view.getUint16(at, true))}.${this.string(this.view.getUint32(at + 4, true))}`;
  }

  field(index) {
    if (!(index < this.fieldIds.count)) return null;
    const at = this.fieldIds.from + index * 8;
    return { owner: this.type(this.view.getUint16(at, true)), type: this.type(this.view.getUint16(at + 2, true)), name: this.string(this.view.getUint32(at + 4, true)) };
  }

  className(index) {
    return this.type(this.view.getUint32(this.classDefs.from + index * 32, true));
  }

  classInfo(index) {
    const at = this.classDefs.from + index * 32;
    const parent = this.view.getUint32(at + 8, true);
    return {
      name: this.className(index), access: this.view.getUint32(at + 4, true), parent: parent === 0xffffffff ? null : this.type(parent),
      interfaces: this.typeList(this.view.getUint32(at + 12, true)), marksOffset: this.view.getUint32(at + 20, true), dataOffset: this.view.getUint32(at + 24, true), valuesOffset: this.view.getUint32(at + 28, true),
    };
  }

  leb(cursor) {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = this.bytes[cursor.at++];
      value |= (byte & 0x7f) << shift;
      if (!(byte & 0x80)) break;
    }
    return value >>> 0;
  }

  members(dataOffset) {
    const result = { staticFields: [], instanceFields: [], direct: [], virtual: [] };
    if (!dataOffset) return result;
    const cursor = { at: this.origin + dataOffset };
    const counts = [this.leb(cursor), this.leb(cursor), this.leb(cursor), this.leb(cursor)];
    for (const [i, list] of [result.staticFields, result.instanceFields].entries()) {
      for (let n = 0, id = 0; n < Math.min(counts[i], 65536); n++) { id += this.leb(cursor); list.push({ id, access: this.leb(cursor) }); }
    }
    for (const [i, list] of [result.direct, result.virtual].entries()) {
      for (let n = 0, id = 0; n < Math.min(counts[i + 2], 65536); n++) { id += this.leb(cursor); list.push({ id, access: this.leb(cursor), code: this.leb(cursor) }); }
    }
    return result;
  }

  staticValues(offset) {
    if (!offset) return [];
    const cursor = { at: this.origin + offset };
    const values = [];
    const count = Math.min(this.leb(cursor), 65536);
    for (let i = 0; i < count; i++) values.push(this.encodedValue(cursor));
    return values;
  }

  mark(cursor) {
    const type = this.type(this.leb(cursor)), values = new Map();
    for (let n = Math.min(this.leb(cursor), 4096); n > 0; n--) { const name = this.string(this.leb(cursor)); values.set(name, this.encodedValue(cursor, true)); }
    return { type, values };
  }

  markSet(offset) {
    if (!offset) return [];
    const at = this.origin + offset, found = [];
    for (let i = 0; i < Math.min(this.view.getUint32(at, true), 4096); i++) {
      const cursor = { at: this.origin + this.view.getUint32(at + 4 + i * 4, true) }, visibility = this.bytes[cursor.at++];
      found.push({ visibility, ...this.mark(cursor) });
    }
    return found;
  }

  annotations(offset) {
    const result = { cls: [], fields: new Map(), methods: new Map(), parameters: new Map() };
    if (!offset) return result;
    const { view } = this, at = this.origin + offset, count = (place) => Math.min(view.getUint32(at + place, true), 65536);
    result.cls = this.markSet(view.getUint32(at, true));
    let next = at + 16;
    for (const [table, size] of [[result.fields, count(4)], [result.methods, count(8)]]) for (let i = 0; i < size; i++, next += 8) table.set(view.getUint32(next, true), this.markSet(view.getUint32(next + 4, true)));
    for (let i = 0, size = count(12); i < size; i++, next += 8) {
      const refs = this.origin + view.getUint32(next + 4, true);
      result.parameters.set(view.getUint32(next, true), Array.from({ length: Math.min(view.getUint32(refs, true), 256) }, (_, n) => this.markSet(view.getUint32(refs + 4 + n * 4, true))));
    }
    return result;
  }

  encodedValue(cursor, deep = false) {
    const head = this.bytes[cursor.at++];
    const kind = head & 31;
    const extra = head >> 5;
    if (deep && kind === 0x1c) return { kind, value: Array.from({ length: Math.min(this.leb(cursor), 65536) }, () => this.encodedValue(cursor, true)) };
    if (deep && kind === 0x1d) return { kind, value: this.mark(cursor) };
    if (kind === 0x1c) { for (let n = this.leb(cursor); n > 0; n--) this.encodedValue(cursor); return { kind, value: null }; }
    if (kind === 0x1d) { this.leb(cursor); for (let n = this.leb(cursor); n > 0; n--) { this.leb(cursor); this.encodedValue(cursor); } return { kind, value: null }; }
    if (kind === 0x1e) return { kind, value: null };
    if (kind === 0x1f) return { kind, value: extra ? 1 : 0 };
    let value = 0n;
    for (let i = 0; i <= extra; i++) value |= BigInt(this.bytes[cursor.at++] ?? 0) << BigInt(i * 8);
    const width = (extra + 1) * 8;
    if (kind === 0x10 || kind === 0x11) {
      const full = value << BigInt((kind === 0x10 ? 32 : 64) - width);
      scratch.setBigUint64(0, kind === 0x10 ? full << 32n : full);
      return { kind, value: kind === 0x10 ? scratch.getFloat32(0) : scratch.getFloat64(0) };
    }
    if (kind === 6) return { kind, value: BigInt.asIntN(width, value) };
    if (kind === 0 || kind === 2 || kind === 4) return { kind, value: Number(BigInt.asIntN(width, value)) };
    return { kind, value: Number(value) };
  }

  code(offset) {
    const at = this.origin + offset;
    const { view } = this;
    const size = view.getUint32(at + 12, true);
    return { registers: view.getUint16(at, true), ins: view.getUint16(at + 2, true), tries: view.getUint16(at + 6, true), size, from: at + 16, until: Math.min(this.bytes.length, at + 16 + size * 2) };
  }

  walk(offset, visit) {
    const { bytes, view } = this;
    const { from, until } = this.code(offset);
    for (let at = from; at + 2 <= until;) {
      const op = bytes[at];
      if (op === 0 && bytes[at + 1]) {
        const kind = bytes[at + 1];
        const size = view.getUint16(at + 2, true);
        if (kind === 1) at += size * 4 + 8;
        else if (kind === 2) at += size * 8 + 4;
        else if (kind === 3) at += 8 + ((size * view.getUint32(at + 4, true) + 1) & ~1);
        else at += 2;
        continue;
      }
      visit(op, at);
      at += WIDTHS[op] * 2;
    }
  }
}
