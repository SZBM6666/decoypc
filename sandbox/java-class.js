const MAX_POOL = 65536;
const SIZES = new Map([[3, 4], [4, 4], [5, 8], [6, 8], [7, 2], [8, 2], [9, 4], [10, 4], [11, 4], [12, 4], [15, 3], [16, 2], [17, 4], [18, 4], [19, 2], [20, 2]]);
export const isWideType = (type) => type === "J" || type === "D";
export const typeOf = (name) => (name[0] === "[" ? name : `L${name};`);

const shapes = new Map();
export function shapeOf(text) {
  let shape = shapes.get(text);
  if (shape) return shape;
  const parameters = [];
  const end = text.lastIndexOf(")");
  for (let at = 1; at < end;) {
    let stop = at;
    while (text[stop] === "[") stop++;
    stop = text[stop] === "L" ? text.indexOf(";", stop) + 1 : stop + 1;
    if (stop <= at) break;
    parameters.push(text.slice(at, stop));
    at = stop;
  }
  shape = { parameters, returns: text.slice(end + 1) || "V", words: parameters.reduce((n, p) => n + (isWideType(p) ? 2 : 1), 0) };
  if (shapes.size < 200000) shapes.set(text, shape);
  return shape;
}
export const describe = (parameters, returns) => `(${parameters.join("")})${returns}`;

function readText(bytes, from, length) {
  let text = "";
  const end = from + length;
  const part = [];
  for (let at = from; at < end;) {
    const a = bytes[at++];
    if (a < 0x80) part.push(a);
    else if ((a & 0xe0) === 0xc0) part.push(((a & 31) << 6) | (bytes[at++] & 63));
    else { part.push(((a & 15) << 12) | ((bytes[at] & 63) << 6) | (bytes[at + 1] & 63)); at += 2; }
    if (part.length > 8000) { text += String.fromCharCode.apply(null, part); part.length = 0; }
  }
  return text + String.fromCharCode.apply(null, part);
}

export const isClassFile = (bytes) => bytes.length > 24 && bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe && ((bytes[6] << 8) | bytes[7]) >= 45 && ((bytes[6] << 8) | bytes[7]) < 100;

export class ClassFile {
  constructor(bytes) {
    if (!isClassFile(bytes)) throw new Error("This is not a Java class");
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.version = this.view.getUint16(6);
    this.refs = [];
    this.constants = [];
    this.texts = [];
    this.tags = [];
    this.at = [];
    const count = this.view.getUint16(8);
    let at = 10;
    for (let i = 1; i < count && i < MAX_POOL; i++) {
      const tag = bytes[at++];
      this.tags[i] = tag;
      this.at[i] = at;
      if (tag === 1) at += 2 + this.view.getUint16(at);
      else if (SIZES.has(tag)) at += SIZES.get(tag);
      else throw new Error("The list of constants is damaged");
      if (tag === 5 || tag === 6) i++;
    }
    this.access = this.view.getUint16(at);
    this.name = this.type(this.view.getUint16(at + 2));
    const parent = this.view.getUint16(at + 4);
    this.parent = parent ? this.type(parent) : null;
    this.interfaces = [];
    const faces = this.view.getUint16(at + 6);
    at += 8;
    for (let i = 0; i < faces; i++, at += 2) this.interfaces.push(this.type(this.view.getUint16(at)));
    const cursor = { at };
    this.fields = this.members(cursor);
    this.methods = this.members(cursor);
    this.attributes = this.readAttributes(cursor);
  }

  members(cursor) {
    const list = [];
    const count = this.view.getUint16(cursor.at);
    cursor.at += 2;
    for (let i = 0; i < count; i++) {
      const access = this.view.getUint16(cursor.at), name = this.text(this.view.getUint16(cursor.at + 2)), type = this.text(this.view.getUint16(cursor.at + 4));
      cursor.at += 6;
      list.push({ access, name, type, attributes: this.readAttributes(cursor) });
    }
    return list;
  }

  readAttributes(cursor) {
    const found = new Map();
    const count = this.view.getUint16(cursor.at);
    cursor.at += 2;
    for (let i = 0; i < count && cursor.at + 6 <= this.bytes.length; i++) {
      const name = this.text(this.view.getUint16(cursor.at));
      const length = this.view.getUint32(cursor.at + 2);
      if (!found.has(name)) found.set(name, { at: cursor.at + 6, length });
      cursor.at += 6 + length;
    }
    return found;
  }

  text(index) {
    const known = this.texts[index];
    if (known !== undefined) return known;
    if (this.tags[index] !== 1) return "";
    const at = this.at[index];
    return (this.texts[index] = readText(this.bytes, at + 2, this.view.getUint16(at)));
  }

  short(index, offset = 0) { return this.view.getUint16(this.at[index] + offset); }
  type(index) { return this.tags[index] === 7 ? typeOf(this.text(this.short(index))) : "Ljava/lang/Object;"; }
  pair(index) { return { name: this.text(this.short(index)), type: this.text(this.short(index, 2)) }; }

  member(index) {
    const known = this.refs[index];
    if (known) return known;
    const tag = this.tags[index];
    if (tag !== 9 && tag !== 10 && tag !== 11) return null;
    const owner = this.type(this.short(index));
    const { name, type } = this.pair(this.short(index, 2));
    const ref = tag === 9 ? { owner, name, type, field: true, holder: undefined, slot: name } : { owner, name, key: name + type, ...shapeOf(type), target: undefined, face: tag === 11 };
    return (this.refs[index] = ref);
  }

  code(member) {
    const place = member.attributes.get("Code");
    if (!place) return null;
    const { view } = this;
    const at = place.at;
    const size = view.getUint32(at + 4);
    if (at + 8 + size > this.bytes.length) throw new Error("The code is cut off");
    const handlers = [];
    let table = at + 8 + size;
    const count = view.getUint16(table);
    table += 2;
    for (let i = 0; i < count; i++, table += 8) {
      const kind = view.getUint16(table + 6);
      handlers.push({ from: view.getUint16(table), to: view.getUint16(table + 2), catches: [{ pc: view.getUint16(table + 4), type: kind ? this.type(kind) : null }] });
    }
    const extra = this.readAttributes({ at: table });
    const lines = extra.get("LineNumberTable");
    return { stack: view.getUint16(at), locals: view.getUint16(at + 2), bytes: this.bytes.subarray(at + 8, at + 8 + size), handlers, lines: lines ? this.lines(lines.at) : [] };
  }

  lines(at) {
    const out = [];
    const count = this.view.getUint16(at);
    for (let i = 0; i < count; i++) out.push([this.view.getUint16(at + 2 + i * 4), this.view.getUint16(at + 4 + i * 4)]);
    return out.sort((a, b) => a[0] - b[0]);
  }

  bootstrap(index) {
    if (!this.bootstraps) {
      this.bootstraps = [];
      const place = this.attributes.get("BootstrapMethods");
      if (place) {
        let at = place.at + 2;
        for (let i = this.view.getUint16(place.at); i > 0; i--) {
          const args = [];
          const handle = this.view.getUint16(at), count = this.view.getUint16(at + 2);
          at += 4;
          for (let n = 0; n < count; n++, at += 2) args.push(this.view.getUint16(at));
          this.bootstraps.push({ handle, args });
        }
      }
    }
    return this.bootstraps[index] ?? null;
  }

  handle(index) { return this.tags[index] === 15 ? { kind: this.bytes[this.at[index]], ref: this.member(this.view.getUint16(this.at[index] + 1)) } : null; }

  source() {
    const place = this.attributes.get("SourceFile");
    return place ? this.text(this.view.getUint16(place.at)) : null;
  }

  annotations(attributes) {
    const found = [];
    for (const name of ["RuntimeVisibleAnnotations", "RuntimeInvisibleAnnotations"]) {
      const place = attributes.get(name);
      if (!place) continue;
      try {
        const cursor = { at: place.at + 2 };
        for (let i = this.view.getUint16(place.at); i > 0; i--) found.push(this.annotation(cursor));
      } catch {}
    }
    return found;
  }

  annotation(cursor) {
    const type = this.text(this.view.getUint16(cursor.at));
    const values = new Map();
    const count = this.view.getUint16(cursor.at + 2);
    cursor.at += 4;
    for (let i = 0; i < count; i++) {
      const name = this.text(this.view.getUint16(cursor.at));
      cursor.at += 2;
      values.set(name, this.element(cursor));
    }
    return { type, values };
  }

  element(cursor) {
    const tag = String.fromCharCode(this.bytes[cursor.at++]);
    if (tag === "[") {
      const out = [];
      let count = this.view.getUint16(cursor.at);
      cursor.at += 2;
      while (count--) out.push(this.element(cursor));
      return out;
    }
    if (tag === "@") return this.annotation(cursor);
    const index = this.view.getUint16(cursor.at);
    cursor.at += 2;
    if (tag === "e") { const value = this.text(this.view.getUint16(cursor.at)); cursor.at += 2; return value; }
    if (tag === "s" || tag === "c") return this.text(index);
    const kind = this.tags[index], at = this.at[index];
    return kind === 3 ? this.view.getInt32(at) : kind === 4 ? this.view.getFloat32(at) : kind === 5 ? this.view.getBigInt64(at) : kind === 6 ? this.view.getFloat64(at) : 0;
  }
}

const JAR = /\.(?:jar|war|litemod|jarmod)$/i;
export function isJava(name, bytes) {
  if (isClassFile(bytes)) return /\.class$/i.test(name) || !/\.[a-z0-9]{1,5}$/i.test(name);
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && JAR.test(name);
}
