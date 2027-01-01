import { JArray, JObject } from "./phone-vm.js";
import { box, define, encode, entries, items, keyOf, list, make, mapPut, newMap, readAll, typeFrom, unsigned, writeTo } from "./phone-java.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const isRef = (value) => (value === 0 || value === undefined ? null : value);
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));
const SIZES = { B: 1, C: 2, D: 8, F: 4, I: 4, J: 8, S: 2, Z: 1 };
const MAX_DEPTH = 600;
const dots = (type) => (type[0] === "[" ? type.replaceAll("/", ".") : type.slice(1, -1).replaceAll("/", "."));

const damaged = (vm, text) => vm.error(J("io/StreamCorruptedException"), text);
const ended = (vm) => vm.error(J("io/EOFException"));

function take(vm, s, count) {
  const { n } = s;
  if (n.at + count > n.data.length) throw ended(vm);
  n.at += count;
  return new DataView(n.data.buffer, n.data.byteOffset + n.at - count, count);
}
const byte = (vm, s) => take(vm, s, 1).getUint8(0);
const text = (vm, s, size) => { const view = take(vm, s, size); let out = ""; for (let i = 0; i < size; i++) { const b = view.getUint8(i); if (b < 128) out += String.fromCharCode(b); else if ((b & 0xe0) === 0xc0) out += String.fromCharCode(((b & 31) << 6) | (view.getUint8(++i) & 63)); else { out += String.fromCharCode(((b & 15) << 12) | ((view.getUint8(i + 1) & 63) << 6) | (view.getUint8(i + 2) & 63)); i += 2; } } return out; };
const word = (vm, s) => text(vm, s, take(vm, s, 2).getUint16(0));
const value = (vm, s, letter) => { const view = take(vm, s, SIZES[letter]); return { B: () => view.getInt8(0), C: () => view.getUint16(0), D: () => view.getFloat64(0), F: () => view.getFloat32(0), I: () => view.getInt32(0), J: () => view.getBigInt64(0), S: () => view.getInt16(0), Z: () => view.getUint8(0) }[letter](); };
const hold = (s, one) => { s.n.handles.push(one); return s.n.handles.length - 1; };

function block(vm, s) {
  const { n } = s;
  while (n.block === 0 && n.at < n.data.length) {
    const tag = n.data[n.at];
    if (tag === 0x77) { n.at++; n.block = byte(vm, s); } else if (tag === 0x7a) { n.at++; n.block = take(vm, s, 4).getInt32(0); } else return 0;
  }
  return n.block;
}
function plain(vm, s, count) {
  const out = new Uint8Array(count);
  for (let at = 0; at < count;) {
    const ready = Math.min(block(vm, s), count - at);
    if (!ready) throw ended(vm);
    const view = take(vm, s, ready);
    out.set(new Uint8Array(view.buffer, view.byteOffset, ready), at);
    s.n.block -= ready;
    at += ready;
  }
  return new DataView(out.buffer);
}

function classShape(vm, s) {
  const tag = byte(vm, s);
  if (tag === 0x70) return null;
  if (tag === 0x71) return s.n.handles[take(vm, s, 4).getInt32(0) - 0x7e0000] ?? null;
  if (tag === 0x7d) {
    const shape = { name: "proxy", faces: [], fields: [], flags: 2, parent: null };
    hold(s, shape);
    for (let i = take(vm, s, 4).getInt32(0); i > 0; i--) shape.faces.push(typeFrom(word(vm, s)));
    annotations(vm, s);
    shape.parent = classShape(vm, s);
    return shape;
  }
  if (tag !== 0x72) throw damaged(vm, `invalid type code: ${tag.toString(16).toUpperCase().padStart(2, "0")}`);
  const shape = { name: typeFrom(word(vm, s)), fields: [], parent: null };
  take(vm, s, 8);
  hold(s, shape);
  shape.flags = byte(vm, s);
  for (let i = take(vm, s, 2).getUint16(0); i > 0; i--) { const letter = String.fromCharCode(byte(vm, s)), name = word(vm, s); shape.fields.push({ name, type: SIZES[letter] ? letter : content(vm, s) }); }
  annotations(vm, s);
  shape.parent = classShape(vm, s);
  if (s.cls) { const own = vm.findVirtual(s.cls, "resolveClass(Ljava/io/ObjectStreamClass;)Ljava/lang/Class;"); if (own?.offset) { const found = vm.call(own, s, [make(J("io/ObjectStreamClass"), "streamclass", shape)]); if (typeof found?.n === "string") shape.name = found.n; } }
  return shape;
}

function annotations(vm, s) {
  const found = [];
  s.n.block = 0;
  while (byte(vm, s) !== 0x78) {
    const { n } = s;
    n.at--;
    const tag = n.data[n.at];
    if (tag === 0x77 || tag === 0x7a) { const count = block(vm, s), view = take(vm, s, count); found.push(new Uint8Array(view.buffer, view.byteOffset, count)); n.block = 0; } else found.push({ value: content(vm, s) });
  }
  return found;
}

const skipRest = (vm, s) => { const { n } = s; if (n.block) { take(vm, s, n.block); n.block = 0; } annotations(vm, s); };

function content(vm, s, depth = (s.n.depth ?? 0) + 1) {
  const { n } = s;
  if (depth > MAX_DEPTH) throw vm.error(J("lang/StackOverflowError"));
  const before = n.depth;
  n.depth = depth;
  try {
    if (n.block) throw vm.error(J("io/OptionalDataException"));
    const tag = byte(vm, s);
    vm.charge(40);
    switch (tag) {
      case 0x70: return null;
      case 0x71: { const found = n.handles[take(vm, s, 4).getInt32(0) - 0x7e0000]; return found === undefined ? null : found; }
      case 0x74: { const at = hold(s, null); return (n.handles[at] = word(vm, s)); }
      case 0x7c: { const at = hold(s, null); return (n.handles[at] = text(vm, s, Number(take(vm, s, 8).getBigInt64(0)))); }
      case 0x75: {
        const shape = classShape(vm, s), at = hold(s, null), count = take(vm, s, 4).getInt32(0), type = shape.name.slice(1);
        if (count < 0 || count > n.data.length * 8 + 64) throw damaged(vm, "Array size");
        const array = vm.newArray(shape.name, count);
        n.handles[at] = array;
        if (type === "B") unsigned(array).set(new Uint8Array(take(vm, s, count).buffer, n.data.byteOffset + n.at - count, count));
        else for (let i = 0; i < count; i++) array.data[i] = SIZES[type] ? value(vm, s, type) : content(vm, s) ?? 0;
        return array;
      }
      case 0x7e: { const shape = classShape(vm, s), at = hold(s, null), name = content(vm, s); let type = shape; while (type.parent && type.parent.name !== J("lang/Enum")) type = type.parent; return (n.handles[at] = vm.find(type.name) ? vm.call(vm.methodNamed(vm.find(type.name), "valueOf", 1), null, [name]) : make(type.name, "enum", { name, ordinal: 0 })); }
      case 0x76: { const shape = classShape(vm, s), mirror = vm.mirror(shape.name); hold(s, mirror); return mirror; }
      case 0x72: case 0x7d: { n.at--; return make(J("io/ObjectStreamClass"), "streamclass", classShape(vm, s)); }
      case 0x73: return unpack(vm, s);
      case 0x79: n.handles = []; return content(vm, s);
      case 0x7b: { n.handles = []; throw vm.error(J("io/WriteAbortedException"), "writing aborted"); }
      case 0x77: case 0x7a: n.at--; throw vm.error(J("io/OptionalDataException"));
      default: throw damaged(vm, `invalid type code: ${tag.toString(16).toUpperCase().padStart(2, "0")}`);
    }
  } finally { n.depth = before; }
}

function fieldsOf(vm, s, shape) {
  const found = new Map();
  for (const field of shape.fields) found.set(field.name, SIZES[field.type] ? value(vm, s, field.type) : content(vm, s));
  return found;
}
const slotIn = (cls, name) => { for (const [id, slot] of cls.slots) if (id.startsWith(`${name}:`) && !cls.staticSlots.has(id)) return { slot, type: id.slice(name.length + 1) }; return null; };
function fill(vm, object, cls, fields) {
  for (const [name, one] of fields) { const place = cls && slotIn(cls, name); if (place) object.set(place.slot, vm.toRaw(place.type, one)); else if (!cls) (object.packed ??= new Map()).set(name, one); }
}

function unpack(vm, s) {
  const shape = classShape(vm, s);
  if (!shape) throw damaged(vm, "Class");
  const chain = [];
  for (let one = shape; one; one = one.parent) chain.unshift(one);
  if (shape.faces) {
    const object = make("Ljava/lang/reflect/Proxy;", "proxy", { interfaces: shape.faces, handler: null });
    hold(s, object);
    const parts = chain.map((one) => fieldsOf(vm, s, one));
    object.n.handler = parts.find((one) => one.has("h"))?.get("h") ?? null;
    return object;
  }
  const own = vm.find(shape.name);
  if (!own && !vm.isPlatform(shape.name) && !READERS.has(shape.name)) throw vm.error(J("lang/ClassNotFoundException"), dots(shape.name));
  const object = own ? vm.create(shape.name) : new JObject(shape.name), at = hold(s, object);
  if (shape.flags & 4) { if (own) vm.invoke(object, "<init>", []); if (shape.flags & 8) s.n.block = 0; vm.invoke(object, "readExternal", [s]); if (shape.flags & 8) skipRest(vm, s); return resolved(vm, s, object, at); }
  const parts = [];
  for (const one of chain) {
    const cls = vm.find(one.name), reads = cls?.methods.get("readObject(Ljava/io/ObjectInputStream;)V");
    if (reads?.offset) {
      const outer = s.n.reading;
      s.n.reading = { shape: one, object, cls, done: false };
      s.n.block = 0;
      try { vm.call(reads, object, [s]); } finally { s.n.reading = outer; }
      if (one.flags & 1) skipRest(vm, s);
      continue;
    }
    const fields = fieldsOf(vm, s, one);
    if (cls) fill(vm, object, cls, fields);
    const part = { name: one.name, fields, extra: [] };
    parts.push(part);
    if (one.flags & 1) { const reader = STREAMED.get(one.name); if (reader && !cls) { s.n.block = 0; reader(vm, s, object, fields); skipRest(vm, s); part.read = true; } else part.extra = annotations(vm, s); }
  }
  const build = own ? null : READERS.get(shape.name) ?? READERS.get(chain.findLast((one) => READERS.has(one.name))?.name);
  if (build) build(vm, object, new Map(parts.flatMap((part) => [...part.fields])), parts);
  else if (!own) for (const part of parts) fill(vm, object, null, part.fields);
  if (!own && /(?:Exception|Error|Throwable);$/.test(shape.name)) { object.kind = "throwable"; object.n = { message: object.packed?.get("detailMessage") ?? "", cause: null, trace: [] }; }
  return resolved(vm, s, object, at);
}
function resolved(vm, s, object, at) {
  let out = object;
  if (object.cls) for (let cls = object.cls; cls; cls = cls.parent) { const method = cls.methods.get("readResolve()Ljava/lang/Object;"); if (method?.offset) { out = vm.call(method, object, []); break; } }
  else if (object.replaced !== undefined) out = object.replaced;
  if (out !== object) s.n.handles[at] = out;
  return out;
}

const fillList = (vm, s, object, count) => { object.kind = "list"; object.n = []; if (count > s.n.data.length) throw damaged(vm, "Size"); for (let i = 0; i < count; i++) object.n.push(content(vm, s) ?? 0); };
const fillMap = (vm, s, object, count) => { if (count > s.n.data.length) throw damaged(vm, "Size"); for (let i = 0; i < count; i++) { const key = content(vm, s); mapPut(vm, object, key, content(vm, s)); } };
const freshFor = (vm, object, args = []) => { vm.world.call(vm, { owner: object.type, name: "<init>", key: "<init>", parameters: [], returns: "V" }, object, args); };
const fillSet = (vm, s, object, count) => { for (let i = 0; i < count; i++) { const one = content(vm, s), id = keyOf(vm, one, object.n); if (!object.n.has(id)) object.n.set(id, [one, true]); } };
const int = (vm, s) => plain(vm, s, 4).getInt32(0);
const STREAMED = new Map([
  ...["ArrayList", "LinkedList", "ArrayDeque"].map((name) => [U(name), (vm, s, object) => { const count = int(vm, s); fillList(vm, s, object, name === "ArrayList" ? object.count ?? count : count); }]),
  [U("concurrent/CopyOnWriteArrayList"), (vm, s, object) => fillList(vm, s, object, int(vm, s))], [U("PriorityQueue"), (vm, s, object, fields) => { freshFor(vm, object, fields.get("comparator") ? [fields.get("comparator")] : []); int(vm, s); for (let i = fields.get("size") ?? 0; i > 0; i--) object.n.push(content(vm, s) ?? 0); }],
  ...["HashMap", "Hashtable"].map((name) => [U(name), (vm, s, object) => { object.kind = "map"; object.n = new Map(); int(vm, s); fillMap(vm, s, object, int(vm, s)); }]), [U("IdentityHashMap"), (vm, s, object) => { object.kind = "map"; object.n = new Map(); fillMap(vm, s, object, int(vm, s)); }],
  [U("EnumMap"), (vm, s, object) => { freshFor(vm, object); fillMap(vm, s, object, int(vm, s)); }], [U("TreeMap"), (vm, s, object, fields) => { freshFor(vm, object, fields.get("comparator") ? [fields.get("comparator")] : []); fillMap(vm, s, object, int(vm, s)); }], [U("concurrent/ConcurrentHashMap"), (vm, s, object) => { object.kind = "map"; object.n = new Map(); for (;;) { const key = content(vm, s), one = content(vm, s); if (key === null) break; mapPut(vm, object, key, one); } }],
  [U("HashSet"), (vm, s, object) => { object.kind = "set"; object.n = new Map(); plain(vm, s, 8); fillSet(vm, s, object, int(vm, s)); }], [U("TreeSet"), (vm, s, object) => { const order = content(vm, s); freshFor(vm, object, order ? [order] : []); fillSet(vm, s, object, int(vm, s)); }], [U("Date"), (vm, s, object) => { object.kind = "date"; object.n = Number(plain(vm, s, 8).getBigInt64(0)); }],
  [U("CollSer"), (vm, s, object, fields) => { const all = [], count = int(vm, s); for (let i = 0; i < count; i++) all.push(content(vm, s)); const tag = fields.get("tag") & 255; if (tag === 3) { const map = newMap(); for (let i = 0; i + 1 < all.length; i += 2) mapPut(vm, map, all[i], all[i + 1]); object.replaced = map; } else if (tag === 2) { object.replaced = make(U("HashSet"), "set", new Map()); for (const one of all) object.replaced.n.set(keyOf(vm, one, object.replaced.n), [one, true]); } else object.replaced = list(all.map((one) => one ?? 0)); }],
]);
const boxed = (letter) => (vm, object, fields) => { object.replaced = box(letter, fields.get("value") ?? 0); };
const wrapped = (kind, name) => (vm, object, fields) => { const inner = fields.get(name); if (inner) Object.assign(object, { kind: inner.kind, n: inner.n, comparator: inner.comparator }); else Object.assign(object, { kind, n: kind === "list" ? [] : new Map() }); };
const READERS = new Map([
  ...[["Integer", "I"], ["Long", "J"], ["Boolean", "Z"], ["Byte", "B"], ["Short", "S"], ["Character", "C"], ["Float", "F"], ["Double", "D"]].map(([name, letter]) => [J(`lang/${name}`), boxed(letter)]),
  [J("math/BigInteger"), (vm, object, fields) => { let n = 0n; for (const one of unsigned(fields.get("magnitude"))) n = (n << 8n) | BigInt(one); object.kind = "big"; object.n = fields.get("signum") < 0 ? -n : n; }], [J("math/BigDecimal"), (vm, object, fields) => { object.kind = "decimal"; object.n = { u: fields.get("intVal")?.n ?? 0n, d: fields.get("scale") ?? 0 }; }], [J("io/File"), (vm, object, fields) => { freshFor(vm, object, [fields.get("path") ?? ""]); }],
  [U("UUID"), (vm, object, fields) => { const half = (name) => BigInt.asUintN(64, fields.get(name) ?? 0n).toString(16).padStart(16, "0"), all = half("mostSigBits") + half("leastSigBits"); object.kind = "uuid"; object.n = `${all.slice(0, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}-${all.slice(16, 20)}-${all.slice(20)}`; }], [U("Arrays$ArrayList"), (vm, object, fields) => { object.kind = "list"; object.n = fields.get("a")?.data ?? []; }],
  [U("Vector"), (vm, object, fields) => { object.kind = "list"; object.n = [...(fields.get("elementData")?.data ?? [])].slice(0, fields.get("elementCount") ?? 0); }], [U("Collections$SingletonList"), (vm, object, fields) => { object.kind = "list"; object.n = [fields.get("element") ?? 0]; }], [U("Collections$EmptyList"), (vm, object) => { object.kind = "list"; object.n = []; }], [U("Collections$EmptyMap"), (vm, object) => { object.kind = "map"; object.n = new Map(); }],
  [U("Collections$UnmodifiableCollection"), wrapped("list", "c")], [U("Collections$SynchronizedCollection"), wrapped("list", "c")], [U("Collections$UnmodifiableMap"), wrapped("map", "m")], [U("Collections$SynchronizedMap"), wrapped("map", "m")], [U("concurrent/atomic/AtomicInteger"), (vm, object, fields) => { object.kind = "atomic"; object.n = { value: fields.get("value") ?? 0 }; }], [U("concurrent/atomic/AtomicLong"), (vm, object, fields) => { object.kind = "atomic"; object.n = { value: fields.get("value") ?? 0n }; }],
  [U("AbstractMap$SimpleEntry"), (vm, object, fields) => { object.kind = "entry"; object.n = { k: fields.get("key") ?? null, v: fields.get("value") ?? null }; }], [U("BitSet"), (vm, object, fields) => { object.kind = "bits"; object.n = new Set(); [...(fields.get("bits")?.data ?? [])].forEach((one, i) => { for (let k = 0; k < 64; k++) if ((BigInt.asUintN(64, one) >> BigInt(k)) & 1n) object.n.add(i * 64 + k); }); }],
]);

class Packer {
  constructor(vm, s) { this.vm = vm; this.s = s; this.handles = new Map(); this.shapes = new Map(); this.block = []; this.out = []; this.count = 0; this.depth = 0; }
  raw(...bytes) { this.flushBlock(); for (const one of bytes) this.out.push(one & 255); }
  number(size, value) { const view = new DataView(new ArrayBuffer(size)); view.setBigInt64 && size === 8 ? view.setBigInt64(0, BigInt(value)) : size === 4 ? view.setInt32(0, Number(value)) : view.setUint16(0, Number(value) & 65535); this.raw(...new Uint8Array(view.buffer)); }
  word(given) { const bytes = coded(given); this.number(2, bytes.length); this.raw(...bytes); }
  data(bytes) { for (const one of bytes) this.block.push(one); }
  flushBlock() { const all = this.block; this.block = []; for (let at = 0; at < all.length; at += 1024) { const part = all.slice(at, at + 1024); if (part.length < 256) this.out.push(0x77, part.length); else this.out.push(0x7a, 0, 0, part.length >> 8, part.length & 255); this.out.push(...part); } }
  flush() { this.flushBlock(); if (!this.out.length) return; const bytes = Uint8Array.from(this.out); this.out = []; writeTo(this.vm, this.s.n.target, bytes); }
  reference(at) { this.raw(0x71); this.number(4, 0x7e0000 + at); }
  shape(type, flags, fields, parent = null, id = KNOWN.get(type) ?? 1n) {
    if (this.shapes.has(type)) return this.reference(this.shapes.get(type));
    this.raw(0x72);
    this.word(dots(type));
    this.number(8, id);
    this.shapes.set(type, this.count++);
    this.raw(flags);
    this.number(2, fields.length);
    for (const [name, kind] of fields) { this.raw(kind[0].charCodeAt(0)); this.word(name); if (!SIZES[kind[0]]) this.value(kind); }
    this.raw(0x78);
    if (parent) parent(); else this.raw(0x70);
    return undefined;
  }
  primitive(letter, value) { const size = SIZES[letter]; if (size === 1) this.raw(Number(value)); else if (letter === "D" || letter === "F") { const view = new DataView(new ArrayBuffer(size)); if (size === 8) view.setFloat64(0, value); else view.setFloat32(0, value); this.raw(...new Uint8Array(view.buffer)); } else this.number(size, value); }
  int(value) { this.data([value >>> 24, value >>> 16, value >>> 8, value].map((one) => one & 255)); }
  value(given) {
    const { vm } = this;
    vm.charge(60);
    if (isRef(given) === null) return this.raw(0x70);
    if (this.handles.has(given)) return this.reference(this.handles.get(given));
    if (++this.depth > MAX_DEPTH) throw vm.error(J("lang/StackOverflowError"));
    try {
      if (typeof given === "string") { const bytes = coded(given); this.handles.set(given, this.count++); if (bytes.length < 65536) { this.raw(0x74); this.number(2, bytes.length); } else { this.raw(0x7c); this.number(8, bytes.length); } for (const one of bytes) this.out.push(one); return undefined; }
      if (given instanceof JArray) { const type = given.type.slice(1); this.raw(0x75); this.shape(given.type, 2, []); this.handles.set(given, this.count++); this.number(4, given.data.length); for (const one of given.data) if (SIZES[type]) this.primitive(type, one); else this.value(one); return undefined; }
      return given.cls ? this.own(given) : this.known(given);
    } finally { this.depth--; }
  }
  own(given) {
    const { vm } = this;
    for (let cls = given.cls; cls; cls = cls.parent) { const method = cls.methods.get("writeReplace()Ljava/lang/Object;"); if (method?.offset) { const other = vm.call(method, given, []); if (other !== given) return this.value(other); break; } }
    if (!vm.isInstance(given, J("io/Serializable"))) throw vm.error(J("io/NotSerializableException"), dots(given.type));
    if (vm.isInstance(given, J("lang/Enum"))) { const type = given.cls.parent?.name && given.cls.parent.name !== J("lang/Enum") ? given.cls.parent.name : given.type; this.raw(0x7e); this.shape(type, 0x12, [], () => this.shape(J("lang/Enum"), 0x12, [], null, 0n), 0n); this.handles.set(given, this.count++); return this.value(vm.invoke(given, "name", [])); }
    const external = vm.isInstance(given, J("io/Externalizable")), chain = [];
    for (let cls = given.cls; cls; cls = cls.parent) if (vm.isType(cls.name, J("io/Serializable"))) chain.push(cls);
    const base = external ? null : BASES.find(([kind]) => kind === given.kind && chain.length)?.[1];
    const writer = (cls) => cls.methods.get("writeObject(Ljava/io/ObjectOutputStream;)V")?.offset ? cls.methods.get("writeObject(Ljava/io/ObjectOutputStream;)V") : null;
    const describe = (i) => { if (i >= chain.length) return base ? base.shape(this) : this.raw(0x70); const cls = chain[i]; return this.shape(cls.name, external ? 12 : writer(cls) ? 3 : 2, external ? [] : fieldList(cls).map((one) => [one.name, one.type]), () => describe(i + 1), serial(vm, cls)); };
    this.raw(0x73);
    describe(0);
    this.handles.set(given, this.count++);
    if (external) { vm.invoke(given, "writeExternal", [this.s]); return this.raw(0x78); }
    if (base) base.body(this, given);
    for (const cls of [...chain].reverse()) {
      const method = writer(cls);
      if (method) { const outer = this.writing; this.writing = { given, cls }; try { vm.call(method, given, [this.s]); } finally { this.writing = outer; } this.raw(0x78); } else this.fields(given, cls);
    }
    return undefined;
  }
  fields(given, cls) { for (const one of fieldList(cls)) { const value = given.get(one.slot); if (SIZES[one.type]) this.primitive(one.type, value === undefined ? 0 : this.vm.fromRaw(one.type, value)); else this.value(isRef(value)); } }
  known(given) {
    const { kind, n, type } = given;
    const one = BASES.find(([name]) => name === kind)?.[1];
    if (kind === "box") { const letter = { Integer: "I", Long: "J", Boolean: "Z", Byte: "B", Short: "S", Character: "C", Float: "F", Double: "D" }[type.slice(11, -1)]; this.raw(0x73); this.shape(type, 2, [["value", letter]], /Boolean|Character/.test(type) ? null : () => this.shape(J("lang/Number"), 2, [])); this.handles.set(given, this.count++); return this.primitive(letter, n); }
    if (kind === "enum") { this.raw(0x7e); this.shape(type, 0x12, [], () => this.shape(J("lang/Enum"), 0x12, [], null, 0n), 0n); this.handles.set(given, this.count++); return this.value(n.name); }
    if (kind === "class") { this.raw(0x76); return this.shape(n, 2, []); }
    if (!one) throw this.vm.error(J("io/NotSerializableException"), dots(type));
    this.raw(0x73);
    one.shape(this, given);
    this.handles.set(given, this.count++);
    return one.body(this, given);
  }
}
const coded = (given) => { const out = []; for (let i = 0; i < given.length; i++) { const one = given.charCodeAt(i); if (one && one < 128) out.push(one); else if (one < 0x800) out.push(0xc0 | (one >> 6), 0x80 | (one & 63)); else out.push(0xe0 | (one >> 12), 0x80 | ((one >> 6) & 63), 0x80 | (one & 63)); } return out; };
const fieldList = (cls) => (cls.packs ??= cls.file.fields.filter((one) => !(one.access & 0x88)).map((one) => ({ name: one.name, type: one.type, slot: cls.slots.get(`${one.name}:${one.type}`) })).sort((x, y) => (SIZES[x.type] ? 0 : 1) - (SIZES[y.type] ? 0 : 1) || (x.name < y.name ? -1 : 1)));
const KNOWN = new Map([["Integer", 1360826667806852920n], ["Number", -8742448824652078965n], ["Long", 4290774380558885855n], ["Boolean", -3665804199014368530n], ["Double", -9172774392245257468n], ["Float", -2671257302660747028n], ["Short", 7515723908773894738n], ["Byte", -7183698231559129828n], ["Character", 3786198910865385080n]].map(([name, id]) => [J(`lang/${name}`), id]));
const serial = (vm, cls) => { const slot = cls.slots.get("serialVersionUID:J"); vm.initialize(cls); const found = slot && cls.statics.get(slot); return typeof found === "bigint" ? found : 1n; };
const BASES = [
  ["list", { shape: (p, given) => (/Vector|Stack|LinkedList/.test(given?.type ?? "") ? p.shape(U("LinkedList"), 3, []) : p.shape(U("ArrayList"), 3, [["size", "I"]], null, 8683452581122892189n)), body: (p, given) => { if (!/Vector|Stack|LinkedList/.test(given.type)) p.number(4, given.n.length); p.int(given.n.length); for (const one of [...given.n]) p.value(one); p.raw(0x78); } }],
  ["map", { shape: (p, given) => (given?.n.spot ? p.shape(U("TreeMap"), 3, [["comparator", U("Comparator")]], null, 919286545866124006n) : p.shape(U("HashMap"), 3, [["loadFactor", "F"], ["threshold", "I"]], null, 362498820763181265n)), body: (p, given) => { if (given.n.spot) p.value(given.comparator?.cls ? given.comparator : null); else { p.primitive("F", 0.75); p.number(4, 12); p.int(16); } p.int(given.n.size); for (const [k, v] of entries(p.vm, given)) { p.value(k); p.value(v); } p.raw(0x78); } }],
  ["set", { shape: (p) => p.shape(U("HashSet"), 3, [], null, -5024744406713321676n), body: (p, given) => { const all = items(p.vm, given); p.int(16); p.data([0x3f, 0x40, 0, 0]); p.int(all.length); for (const one of all) p.value(one); p.raw(0x78); } }],
  ["date", { shape: (p) => p.shape(U("Date"), 3, [], null, 7523967970034938905n), body: (p, given) => { const view = new DataView(new ArrayBuffer(8)); view.setBigInt64(0, BigInt(Math.trunc(given.n))); p.data(new Uint8Array(view.buffer)); p.raw(0x78); } }],
  ["file", { shape: (p) => p.shape(J("io/File"), 3, [["path", J("lang/String")]], null, 301077366599181567n), body: (p, given) => { p.value(String(given.n)); p.data([0, 0x5c]); p.raw(0x78); } }],
  ["uuid", { shape: (p) => p.shape(U("UUID"), 2, [["leastSigBits", "J"], ["mostSigBits", "J"]], null, -4856846361193249489n), body: (p, given) => { const all = given.n.replaceAll("-", ""); p.number(8, BigInt.asIntN(64, BigInt(`0x${all.slice(16)}`))); p.number(8, BigInt.asIntN(64, BigInt(`0x${all.slice(0, 16)}`))); } }],
  ["big", { shape: (p) => p.shape(J("math/BigInteger"), 3, [["bitCount", "I"], ["bitLength", "I"], ["firstNonzeroByteNum", "I"], ["lowestSetBit", "I"], ["signum", "I"], ["magnitude", "[B"]], () => p.shape(J("lang/Number"), 2, []), -8287574255936472291n), body: (p, given) => { for (const one of [-1, -1, -2, -2, given.n < 0n ? -1 : given.n ? 1 : 0]) p.number(4, one); const hex = (given.n < 0n ? -given.n : given.n).toString(16), text = hex.length % 2 ? `0${hex}` : hex; p.value(p.vm.bytes(given.n ? Uint8Array.from(text.match(/../g), (one) => parseInt(one, 16)) : new Uint8Array())); p.raw(0x78); } }],
  ["throwable", { shape: (p, given) => p.shape(given?.cls ? J("lang/Exception") : given?.type ?? J("lang/Throwable"), 2, [["detailMessage", J("lang/String")]]), body: (p, given) => { p.value(given.n?.message ?? null); } }],
];

const reader = (letter) => (s, a, vm) => { const view = plain(vm, s, SIZES[letter]); return { B: () => view.getInt8(0), C: () => view.getUint16(0), D: () => view.getFloat64(0), F: () => view.getFloat32(0), I: () => view.getInt32(0), J: () => view.getBigInt64(0), S: () => view.getInt16(0), Z: () => view.getUint8(0) !== 0 }[letter](); };
const open = (s) => (s.n.packer);
const writer = (letter, size) => (s, a) => { const view = new DataView(new ArrayBuffer(size)); if (letter === "D") view.setFloat64(0, a[0]); else if (letter === "F") view.setFloat32(0, a[0]); else if (letter === "J") view.setBigInt64(0, BigInt(a[0])); else if (size === 4) view.setInt32(0, a[0]); else if (size === 2) view.setInt16(0, a[0]); else view.setInt8(0, Number(a[0])); open(s).data(new Uint8Array(view.buffer)); };
const readBytes = (vm, s, target, from, count, whole) => { let done = 0; while (done < count) { const ready = Math.min(block(vm, s), count - done); if (!ready) { if (whole) throw ended(vm); break; } const view = take(vm, s, ready); target.set(new Uint8Array(view.buffer, view.byteOffset, ready), from + done); s.n.block -= ready; done += ready; if (!whole) break; } return done || (count ? -1 : 0); };
const defaults = (vm, s) => { const { reading } = s.n; if (!reading) throw vm.error(J("io/NotActiveException"), "not in call to readObject"); const fields = fieldsOf(vm, s, reading.shape); s.n.block = 0; return fields; };

export const OBJECT_KINDS = table({
  packed: {
    readObject: (s, a, vm) => content(vm, s), readUnshared: (s, a, vm) => content(vm, s), defaultReadObject: (s, a, vm) => { const fields = defaults(vm, s); fill(vm, s.n.reading.object, s.n.reading.cls, fields); }, readFields: (s, a, vm) => make(J("io/ObjectInputStream$GetField"), "getfield", defaults(vm, s)),
    readInt: reader("I"), readLong: reader("J"), readShort: reader("S"), readByte: reader("B"), readChar: reader("C"), readBoolean: reader("Z"), readFloat: reader("F"), readDouble: reader("D"), readUnsignedByte: (s, a, vm) => plain(vm, s, 1).getUint8(0), readUnsignedShort: (s, a, vm) => plain(vm, s, 2).getUint16(0),
    readUTF: (s, a, vm) => { const count = plain(vm, s, 2).getUint16(0), view = plain(vm, s, count); return text(vm, { n: { data: new Uint8Array(view.buffer), at: 0 } }, count); }, read: (s, a, vm) => { if (!a.length) return block(vm, s) ? plain(vm, s, 1).getUint8(0) : -1; return readBytes(vm, s, unsigned(a[0]), a[1] ?? 0, a[2] ?? a[0].data.length, false); }, readFully: (s, a, vm) => { readBytes(vm, s, unsigned(a[0]), a[1] ?? 0, a[2] ?? a[0].data.length, true); },
    available: (s, a, vm) => block(vm, s), close: () => {}, skipBytes: (s, a, vm) => { const count = Math.min(a[0], block(vm, s)); plain(vm, s, count); return count; }, enableResolveObject: () => false, registerValidation: () => {}, setObjectInputFilter: () => {}, getObjectInputFilter: () => null, resolveClass: (s, a, vm) => { const { name } = a[0].n; if (!vm.find(name) && !vm.isPlatform(name)) throw vm.error(J("lang/ClassNotFoundException"), dots(name)); return vm.mirror(name); }, resolveObject: (s, a) => a[0],
  },
  packing: {
    writeObject: (s, a, vm) => { const p = open(s); p.flushBlock(); p.value(a[0]); if (!p.depth) p.flush(); }, writeUnshared: (s, a) => { const p = open(s); p.value(a[0]); if (!p.depth) p.flush(); }, defaultWriteObject: (s, a, vm) => { const p = open(s); if (!p.writing) throw vm.error(J("io/NotActiveException"), "not in call to writeObject"); p.fields(p.writing.given, p.writing.cls); }, putFields: (s) => make(J("io/ObjectOutputStream$PutField"), "putfield", { packer: open(s), values: new Map() }), writeFields: (s) => { const p = open(s), { cls, given } = p.writing; for (const one of fieldList(cls)) { const kept = given.get(one.slot), value = p.putting?.get(one.name) ?? (kept === undefined ? null : p.vm.fromRaw(one.type, kept)); if (SIZES[one.type]) p.primitive(one.type, value ?? 0); else p.value(value ?? null); } },
    writeInt: writer("I", 4), writeLong: writer("J", 8), writeShort: writer("S", 2), writeChar: writer("S", 2), writeByte: writer("B", 1), writeBoolean: writer("B", 1), writeFloat: writer("F", 4), writeDouble: writer("D", 8), writeUTF: (s, a) => { const bytes = coded(a[0]); open(s).data([bytes.length >> 8, bytes.length & 255, ...bytes]); }, writeBytes: (s, a) => { open(s).data(encode(a[0], "latin1")); }, writeChars: (s, a) => { for (const one of a[0]) open(s).data([one.charCodeAt(0) >> 8, one.charCodeAt(0) & 255]); },
    write: (s, a) => { open(s).data(typeof a[0] === "number" ? [a[0] & 255] : unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)); }, flush: (s, a, vm) => { const p = open(s); if (!p.depth) p.flush(); if (s.n.target?.kind) vm.invoke(s.n.target, "flush", []); }, close: (s, a, vm) => { open(s).flush(); vm.invoke(s.n.target, "close", []); }, reset: (s) => { const p = open(s); p.raw(0x79); p.handles.clear(); p.shapes.clear(); p.count = 0; }, useProtocolVersion: () => {}, enableReplaceObject: () => false, annotateClass: () => {}, replaceObject: (s, a) => a[0],
  },
  getfield: { get: (s, a) => { const found = s.n.get(a[0]); return found === undefined ? a[1] : found; }, defaulted: (s, a) => !s.n.has(a[0]) },
  putfield: { put: (s, a) => { (s.n.packer.putting = s.n.values).set(a[0], a[1]); } },
  streamclass: { getName: (s) => dots(s.n.name), getSerialVersionUID: () => 1n, forClass: (s, a, vm) => vm.mirror(s.n.name), getFields: () => new JArray("[Ljava/io/ObjectStreamField;", []), toString: (s) => `${dots(s.n.name)}: static final long serialVersionUID = 1L;` },
});

export function objectCalls() {
  const H = new Map();
  define(H, J("io/ObjectInputStream"), { "<init>": (s, a, vm) => {
    s.kind = "packed";
    s.n = { data: a[0] ? readAll(vm, a[0]).slice() : new Uint8Array(), at: 0, block: 0, handles: [], reading: null, depth: 0 };
    if (!a[0]) return;
    if (take(vm, s, 4).getUint32(0) !== 0xaced0005) throw damaged(vm, `invalid stream header: ${[...s.n.data.subarray(0, 4)].map((one) => one.toString(16).padStart(2, "0")).join("").toUpperCase()}`);
  } });
  define(H, J("io/ObjectOutputStream"), { "<init>": (s, a, vm) => { s.kind = "packing"; s.n = { target: a[0] ?? null, packer: null }; s.n.packer = new Packer(vm, s); if (a[0]) writeTo(vm, a[0], Uint8Array.of(0xac, 0xed, 0, 5)); } });
  define(H, J("io/ObjectStreamClass"), { lookup: (s, a) => make(J("io/ObjectStreamClass"), "streamclass", { name: a[0].n }) });
  return H;
}
