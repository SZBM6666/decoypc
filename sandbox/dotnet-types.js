import { Metadata, Reader } from "./dotnet-metadata.js";
import { Halt } from "./shells.js";
import { digest } from "./phone-crypto.js";

export const I4 = 0, I8 = 1, R8 = 2, N = 3, O = 4, REF = 5, VT = 6, VOID = 7;
export const BASIC = { 1: ["System.Void", VOID, 0], 2: ["System.Boolean", I4, 1], 3: ["System.Char", I4, 2], 4: ["System.SByte", I4, 1], 5: ["System.Byte", I4, 1], 6: ["System.Int16", I4, 2], 7: ["System.UInt16", I4, 2], 8: ["System.Int32", I4, 4], 9: ["System.UInt32", I4, 4], 10: ["System.Int64", I8, 8], 11: ["System.UInt64", I8, 8], 12: ["System.Single", R8, 4], 13: ["System.Double", R8, 8], 14: ["System.String", O, 8], 22: ["System.TypedReference", O, 16], 24: ["System.IntPtr", N, 8], 25: ["System.UIntPtr", N, 8], 28: ["System.Object", O, 8] };
const CODES = new Map(Object.entries(BASIC).map(([code, [name]]) => [name, Number(code)]));
const FRAMEWORK = /^(?:mscorlib|netstandard|system|system\..+|microsoft\.(?:visualbasic|csharp|win32\..+|visualbasic\..+)|windowsbase|presentation\w+|accessibility|uiautomation\w+|cscompmgd|sysglobl)$/i;

export class NetError extends Error {
  constructor(value) { super("A .NET exception"); this.value = value; }
}
export class Val {
  constructor(t, f) { this.t = t; this.f = f; }
  clone() { const f = this.f.slice(); for (let i = 0; i < f.length; i++) if (f[i] instanceof Val) f[i] = f[i].clone(); return new Val(this.t, f); }
}
export class Box { constructor(t, v) { this.t = t; this.a = [v]; } get v() { return this.a[0]; } }
export class Arr { constructor(t, a, sizes = null) { this.t = t; this.a = a; this.sizes = sizes; this.lows = null; } }
export class Obj { constructor(t, f) { this.t = t; this.f = f; this.n = null; } }
export class Del { constructor(t, target, m) { this.t = t; this.target = target; this.m = m; this.list = null; } }
export class Ref { constructor(a, i, t) { this.a = a; this.i = i; this.t = t; } get() { return this.a[this.i]; } set(v) { this.a[this.i] = v; } }
export class Fn { constructor(m) { this.m = m; } }

export class Type {
  constructor(id, name, k) {
    this.id = id; this.name = name; this.k = k; this.code = 0; this.args = null; this.elem = null; this.shape = "class"; this.value = k !== O && k !== REF && k !== VOID; this.enum = false; this.under = null;
    this.mod = null; this.row = null; this.lib = null; this.baseType = undefined; this.faceList = null; this.layout = null; this.methodList = null; this.targets = new Map(); this.started = false; this.statics = null; this.open = false; this.root = null; this.object = null;
  }
  get space() { const plain = this.name.split("+")[0], at = plain.lastIndexOf("."); return at < 0 ? "" : plain.slice(0, at); }
  get short() { const name = this.name.slice(this.name.lastIndexOf("+") + 1); return name === this.name ? name.slice(name.lastIndexOf(".") + 1) : name; }
  toString() { return this.name; }
}

const zeroOf = (size) => (size === 1 ? Uint8Array : size === 2 ? Uint16Array : size === 4 ? Int32Array : BigInt64Array);
const STORES = { 2: Uint8Array, 3: Uint16Array, 4: Int8Array, 5: Uint8Array, 6: Int16Array, 7: Uint16Array, 8: Int32Array, 9: Int32Array, 10: BigInt64Array, 11: BigInt64Array, 12: Float32Array, 13: Float64Array };

export class Types {
  constructor(vm, library) {
    this.vm = vm; this.library = library; this.held = new Map(); this.modules = []; this.pointer = 8;
    for (const [code, [name, k]] of Object.entries(BASIC)) { const t = new Type(name, name, k); t.code = Number(code); t.lib = library.get(name) ?? null; if (t.code === 28 || t.code === 14 || t.code === 1) t.value = false; if (t.code === 22) t.value = true; this.held.set(name, t); }
    this.null = new Type("null", "null", O);
  }
  basic(code) { return this.held.get(BASIC[code]?.[0]) ?? this.held.get("System.Object"); }
  get(name) { return this.held.get(name) ?? this.native(name); }

  native(name, args = null, value = null) {
    const id = args ? `${name}<${args.map((a) => a.id).join(",")}>` : name;
    let t = this.held.get(id);
    if (t) { if (value === true && !t.lib && !t.value && t.shape === "class") { t.value = true; t.enum = true; t.under = this.basic(8); t.k = I4; } return t; }
    const lib = this.library.get(name) ?? null;
    t = new Type(id, name, O);
    t.lib = lib; t.args = args; t.open = !args && /`\d+/.test(name);
    if (lib?.enum) { t.enum = t.value = true; t.under = this.basic(lib.wide ? 10 : lib.byte ? 5 : 8); t.k = t.under.k; } else if (lib?.value) { t.value = true; t.k = lib.fields ? VT : O; if (lib.fields) t.fresh = true; } else if (!lib && value) { t.value = t.enum = true; t.under = this.basic(8); t.k = I4; } else t.value = false;
    if (args) t.root = this.native(name);
    this.held.set(id, t);
    return t;
  }
  exists(name) { return this.library.has(name) || CODES.has(name); }

  array(elem, rank = 0) {
    const id = rank ? `${elem.id}[${rank === 1 ? "*" : ",".repeat(rank - 1)}]` : `${elem.id}[]`;
    let t = this.held.get(id);
    if (!t) { t = new Type(id, rank ? `${elem.name}[${rank === 1 ? "*" : ",".repeat(rank - 1)}]` : `${elem.name}[]`, O); t.elem = elem; t.shape = "array"; t.rank = rank || 1; t.vector = !rank; t.value = false; this.held.set(id, t); }
    return t;
  }
  wrap(elem, shape) {
    const id = `${elem.id}${shape === "ptr" ? "*" : "&"}`;
    let t = this.held.get(id);
    if (!t) { t = new Type(id, `${elem.name}${shape === "ptr" ? "*" : "&"}`, shape === "ptr" ? N : REF); t.elem = elem; t.shape = shape; t.value = false; this.held.set(id, t); }
    return t;
  }
  param(n, method) {
    const id = method ? `!!${n}` : `!${n}`;
    let t = this.held.get(id);
    if (!t) { t = new Type(id, id, O); t.shape = "param"; t.value = false; t.position = n; t.ofMethod = method; this.held.set(id, t); }
    return t;
  }

  store(elem) { return elem.enum ? STORES[elem.under.code] : STORES[elem.code] ?? null; }
  makeArray(elem, size, t = null) {
    if (size < 0 || size > 0x7fffffc7) throw this.vm.fault("System.OverflowException", "Arithmetic operation resulted in an overflow.");
    const Store = this.store(elem);
    const bytes = size * (Store?.BYTES_PER_ELEMENT ?? 8);
    if (bytes >= 0x40000000) throw this.vm.fault("System.OutOfMemoryException", "Exception of type 'System.OutOfMemoryException' was thrown.");
    this.vm.spend(bytes + 32);
    if (Store) return new Arr(t ?? this.array(elem), new Store(size));
    const a = new Array(size), zero = this.zero(elem);
    if (elem.k === VT) for (let i = 0; i < size; i++) a[i] = zero.clone(); else a.fill(zero);
    return new Arr(t ?? this.array(elem), a);
  }
  zero(t) {
    switch (t.k) {
      case I4: case R8: case N: return 0;
      case I8: return 0n;
      case VT: return this.fresh(t);
      default: return t.value && t.lib?.zero ? t.lib.zero() : null;
    }
  }
  fresh(t) { this.layout(t); const f = t.blank.slice(); for (const [at, type] of t.nested) f[at] = this.fresh(type); return new Val(t, f); }
  make(t) { this.layout(t); if (!t.nested.length) return new Obj(t, t.blank.length ? t.blank.slice() : t.blank); const f = t.blank.slice(); for (const [at, type] of t.nested) f[at] = this.fresh(type); return new Obj(t, f); }

  base(t) {
    if (t.baseType !== undefined) return t.baseType;
    t.baseType = null;
    if (t.shape === "array") t.baseType = this.get("System.Array");
    else if (t.shape !== "class") t.baseType = null;
    else if (t.row) t.baseType = t.row.extends ? t.mod.type(t.row.extends, t.args) : null;
    else if (t.name !== "System.Object") t.baseType = t.enum ? this.get("System.Enum") : t.lib?.base ? this.named(t.lib.base, t.args) : /Attribute$/.test(t.name) && t.name !== "System.Attribute" ? this.get("System.Attribute") : /.Exception$/.test(t.name) && t.name !== "System.Exception" && !t.lib ? this.get("System.Exception") : /^(?:System|Microsoft)\..*.EventHandler$/.test(t.name) && !t.lib ? this.get("System.MulticastDelegate") : t.value ? this.get("System.ValueType") : t.lib?.face || this.isFaceName(t) ? null : this.get("System.Object");
    let seen = 0;
    for (let at = t.baseType; at && seen < 200; at = at.baseType) { if (at === t) seen = 200; seen++; }
    if (seen >= 200) throw new Halt("crash", "The .NET tables are damaged");
    return t.baseType;
  }
  isFaceName(t) { return !t.lib && /^I[A-Z][a-z]/.test(t.short); }
  isFace(t) { return t.row ? Boolean(t.row.flags & 32) : Boolean(t.lib?.face) || this.isFaceName(t); }
  named(text, args = null) {
    const at = text.indexOf("<");
    if (at < 0) return /^!\d+$/.test(text) ? args?.[Number(text.slice(1))] ?? this.param(Number(text.slice(1)), false) : text.endsWith("[]") ? this.array(this.named(text.slice(0, -2), args)) : this.get(text);
    const parts = [];
    let depth = 0, from = at + 1;
    for (let i = at + 1; i < text.length; i++) { const c = text[i]; if (c === "<") depth++; else if (c === ">" && depth-- === 0) { parts.push(text.slice(from, i)); break; } else if (c === "," && !depth) { parts.push(text.slice(from, i)); from = i + 1; } }
    return this.native(text.slice(0, at), parts.map((p) => this.named(p.trim(), args)));
  }
  faces(t) {
    if (t.faceList) return t.faceList;
    const out = new Map();
    t.faceList = [];
    const add = (face) => { if (face && !out.has(face.id)) { out.set(face.id, face); for (const more of this.faces(face)) if (!out.has(more.id)) out.set(more.id, more); } };
    if (t.shape === "array") { for (const name of ["System.Collections.IList", "System.Collections.ICollection", "System.Collections.IEnumerable", "System.ICloneable"]) add(this.get(name)); if (t.vector) for (const name of ["IList", "ICollection", "IEnumerable", "IReadOnlyList", "IReadOnlyCollection"]) add(this.native(`System.Collections.Generic.${name}\`1`, [t.elem])); } else {
      if (t.row) for (const row of t.mod.md.find(9, "type", t.row.id)) add(t.mod.type(row.face, t.args)); else for (const name of t.lib?.faces ?? []) add(this.named(name, t.args));
      const base = this.base(t);
      if (base) for (const face of this.faces(base)) if (!out.has(face.id)) out.set(face.id, face);
    }
    return (t.faceList = [...out.values()]);
  }
  subclass(t, of) { for (let at = t; at; at = this.base(at)) if (at === of) return true; return false; }
  derives(t, name) { for (let at = t; at; at = this.base(at)) if (at.name === name) return true; return false; }
  fits(from, to) {
    if (from === to || to.code === 28) return true;
    let known = (from.fitting ??= new Map()).get(to);
    if (known === undefined) from.fitting.set(to, (known = this.fitsNow(from, to)));
    return known;
  }
  fitsNow(from, to) {
    if (from.enum && to.code && from.under === to) return true;
    if (from.shape === "array" && to.shape === "array") {
      if (from.rank !== to.rank) return false;
      const a = from.elem, b = to.elem;
      if (a === b) return true;
      if (a.value || b.value) { const x = a.enum ? a.under : a, y = b.enum ? b.under : b; return x.code > 0 && y.code > 0 && x.k === y.k && this.size(x) === this.size(y) && x.code !== 2 && y.code !== 2 && x.code !== 3 && y.code !== 3 && x.k !== R8; }
      return this.fits(a, b);
    }
    if (to.name === "System.Nullable`1") return from === to.args?.[0];
    if (from.name === "System.__ComObject" && (to.row ? to.row.flags & 0x1020 : /^System\.Runtime\.InteropServices\.ComTypes\./.test(to.name))) return true;
    if (this.isFace(to)) return this.faces(from).some((face) => this.matches(face, to)) || (this.isFace(from) && this.matches(from, to));
    for (let at = from; at; at = this.base(at)) if (at === to || (at.args && this.matches(at, to))) return true;
    return to.name === "System.ValueType" && from.value;
  }
  matches(a, b) {
    if (a === b) return true;
    if (a.name !== b.name || a.mod !== b.mod || !a.args || !b.args || a.args.length !== b.args.length) return false;
    return a.args.every((x, i) => x === b.args[i] || (!x.value && !b.args[i].value && (this.fits(x, b.args[i]) || this.fits(b.args[i], x))));
  }

  size(t) {
    if (t.shape === "ptr" || t.k === N || (t.k === O && !t.value) || t.k === REF) return this.pointer;
    if (t.enum) return this.size(t.under);
    if (t.code) return BASIC[t.code][2];
    if (t.k !== VT) return t.lib?.size ?? 16;
    this.layout(t);
    return t.bytes;
  }
  layout(t) {
    if (t.layout) return t.layout;
    t.layout = [];
    const base = t.value ? null : this.base(t), above = base && (base.row || base.layout || base.lib?.fields) ? (this.layout(base), base) : null;
    const slots = above ? above.layout.slice() : [], stills = [];
    t.blank = above ? above.blank.slice() : []; t.nested = above ? above.nested.slice() : []; t.own = [];
    if (t.lib?.fields && !t.row) for (const [name, type] of t.lib.fields) { const field = { t, name, type: this.named(type, t.args), still: false, slot: slots.length, flags: 6 }; slots.push(field); t.own.push(field); t.blank.push(null); }
    if (t.row) {
      const [from, to] = t.mod.md.range(2, t.row.id, "fields", 4);
      for (let id = from; id < to; id++) {
        const row = t.mod.field(id), reader = new Reader(t.mod.md.blob(row.signature), 1);
        const field = { t, name: row.name, row, flags: row.flags, still: Boolean(row.flags & 16), type: t.mod.make(reader.type(), t.args, null), slot: 0 };
        if (field.still) { field.slot = stills.length; stills.push(field); } else { field.slot = slots.length; slots.push(field); t.blank.push(null); }
        t.own.push(field);
      }
    }
    t.layout = slots;
    for (const field of t.own) if (!field.still) { if (field.type.k === VT && field.type !== t) t.nested.push([field.slot, field.type]); else t.blank[field.slot] = this.zero(field.type); }
    t.statics = stills.map((field) => this.zero(field.type));
    t.stills = stills;
    if (t.k === VT || t.row?.flags & 0x18) this.place(t);
    for (const field of stills) if (field.flags & 64) t.statics[field.slot] = this.constant(t.mod, field.row.id | 0x4000000, field.type); else if (field.flags & 256) this.filled(t, field);
    return slots;
  }
  place(t) {
    const pack = t.row ? t.mod.md.find(15, "parent", t.row.id)[0] : null, fixed = t.row && (t.row.flags & 0x18) === 0x10, limit = pack?.packing || 8;
    let at = 0, widest = 1, end = 0;
    const taken = [];
    for (const field of t.layout) {
      const size = this.marshalSize(field), align = Math.min(limit, field.text ? (this.wideText(field.t) ? 2 : 1) : field.count && field.type.elem ? this.alignment(field.type.elem) : this.alignment(field.type));
      widest = Math.max(widest, align);
      if (fixed && field.row) at = t.mod.md.find(16, "field", field.row.id)[0]?.offset ?? at; else at = Math.ceil(at / align) * align;
      field.at = at;
      if (fixed) { if (taken.some(([a, b]) => at < b && at + size > a)) t.shared = true; taken.push([at, at + size]); }
      at += size; end = Math.max(end, at);
    }
    t.align = widest;
    t.bytes = Math.max(pack?.size ?? 0, Math.ceil(end / widest) * widest, 1);
  }
  alignment(t) { if (t.k === VT) { this.layout(t); return t.align ?? 8; } return Math.min(8, this.size(t)); }
  marshalSize(field) {
    const mark = field.row && field.type.k === O ? field.t.mod.md.find(13, "parent", field.row.id | 0x4000000)[0] : null;
    if (mark) { const r = new Reader(field.t.mod.md.blob(mark.native)), kind = r.byte(); if (kind === 0x17) { field.text = r.number(); return field.text * (this.wideText(field.t) ? 2 : 1); } if (kind === 0x1e) { field.count = r.number(); return field.count * this.size(field.type.elem ?? this.basic(5)); } }
    return this.size(field.type);
  }
  wideText(t) { return ((t.row?.flags ?? 0) & 0x30000) === 0x10000 || ((t.row?.flags ?? 0) & 0x30000) === 0x20000; }
  constant(mod, parent, type) {
    const row = mod.md.find(11, "parent", parent)[0];
    if (!row) return this.zero(type);
    const b = mod.md.blob(row.value), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    switch (row.type & 255) { case 2: case 5: return b[0]; case 3: case 7: return v.getUint16(0, true); case 4: return v.getInt8(0); case 6: return v.getInt16(0, true); case 8: case 9: return v.getInt32(0, true); case 10: case 11: return v.getBigInt64(0, true); case 12: return v.getFloat32(0, true); case 13: return v.getFloat64(0, true); case 14: return new TextDecoder("utf-16le").decode(b); default: return null; }
  }
  filled(t, field) {
    const rva = t.mod.md.find(29, "field", field.row.id)[0]?.rva;
    if (!rva) return;
    field.rva = rva;
    const size = this.size(field.type), Store = this.store(field.type);
    if (Store) t.statics[field.slot] = new Store(t.mod.md.image.slice(rva, rva + size).buffer)[0]; else if (field.type.k === VT) { const memory = this.vm.memory; if (field.type.layout.length) t.statics[field.slot] = memory.decode(t.mod.md.image.subarray(rva, rva + size), field.type); t.statics[field.slot].raw = { mod: t.mod, rva, size }; }
  }
  field(t, name) { for (let at = t; at; at = this.base(at)) { this.layout(at); const found = at.own?.find((f) => f.name === name); if (found) return found; } return null; }

  methods(t) {
    if (t.methodList) return t.methodList;
    t.methodList = [];
    if (!t.row) return t.methodList;
    const [from, to] = t.mod.md.range(2, t.row.id, "methods", 6);
    for (let id = from; id < to; id++) t.methodList.push(new Method(this, t, t.mod, t.mod.md.row(6, id)));
    return t.methodList;
  }
  method(t, name, key = null) {
    for (let at = t; at; at = this.base(at)) { if (!at.row) return null; const found = this.methods(at).find((m) => m.name === name && (key === null || m.key === key)); if (found) return found; }
    return null;
  }
  overrides(t) {
    if (t.overrideMap) return t.overrideMap;
    t.overrideMap = [];
    if (t.row) for (const row of t.mod.md.find(25, "type", t.row.id)) {
      try { const body = t.mod.method(row.body, t.args, null), declared = t.mod.method(row.declaration, t.args, null); t.overrideMap.push([declared, this.methods(t).find((m) => m.row.id === body.row?.id && body.t.name === t.name) ?? body]); } catch (error) { if (error instanceof Halt) throw error; }
    }
    return t.overrideMap;
  }
  target(t, m) {
    let found = t.targets.get(m);
    if (found === undefined) {
      if (m.margs) { const plain = this.targetNow(t, m.root ?? m); found = plain?.row && plain !== m.root ? plain.bind(m.margs) : plain === m.root ? m : plain; } else found = this.targetNow(t, m);
      t.targets.set(m, found);
    }
    return found;
  }
  targetNow(t, m) {
    const face = this.isFace(m.t);
    if (!face && !m.virtual) return m;
    for (let at = t; at; at = this.base(at)) {
      if (!at.row) break;
      for (const [declared, body] of this.overrides(at)) if (declared.name === m.name && declared.t.id === m.t.id && declared.key === m.key) return body;
      if (face) for (const [declared, body] of this.overrides(at)) if (declared.name === m.name && declared.t.name === m.t.name && declared.sig.params.length === m.sig.params.length && this.matches(declared.t, m.t)) return body;
      for (const own of this.methods(at)) if (own.name === m.name && own.virtual && own.key === m.key && (face || !m.row || this.slotOf(own) === this.slotOf(m))) return own;
      if (!face && at === m.t) return m;
    }
    if (face && t.row) for (let at = t; at; at = this.base(at)) if (at.row) for (const own of this.methods(at)) if (own.name === m.name && own.virtual && own.sig.params.length === m.sig.params.length && own.generic === m.generic && !own.still && m.t.args) return own;
    return face && m.row && m.row.rva ? m : null;
  }
  slotOf(m) {
    if (m.slotRoot) return m.slotRoot;
    let at = m;
    if (!m.fresh) for (let base = this.base(m.t); base; base = this.base(base)) { if (!base.row) { at = { name: m.name, native: base }; at = (base.slots ??= new Map()).get(m.name) ?? (base.slots.set(m.name, at), at); break; } const above = this.methods(base).find((o) => o.name === m.name && o.virtual && o.key === m.key); if (above) { at = this.slotOf(above); break; } }
    return (m.slotRoot = at);
  }
}

export class Method {
  constructor(types, t, mod, row, margs = null) {
    this.types = types; this.t = t; this.mod = mod; this.row = row; this.margs = margs; this.root = null; this.name = row?.name ?? ""; this.flags = row?.flags ?? 0;
    this.still = Boolean(this.flags & 16); this.virtual = Boolean(this.flags & 64); this.fresh = Boolean(this.flags & 256); this.abstract = Boolean(this.flags & 1024);
    this.code = null; this.fn = null; this.held = null; this.signature = null; this.id = null; this.count = 0;
  }
  get ast() { return (this.shape ??= new Reader(this.mod.md.blob(this.row.signature)).method()); }
  get generic() { return this.signature ? this.signature.generic : this.ast.generic; }
  get sig() {
    if (this.signature) return this.signature;
    const { returns, params, instance, generic, fixed, vararg } = this.ast, make = (a) => this.mod.make(a, this.t.args, this.margs);
    return (this.signature = { instance, generic, fixed, vararg, returns: make(returns), params: params.map(make) });
  }
  get key() { return (this.keyed ??= keyOf(this.sig)); }
  bind(margs) {
    if (!margs) return this;
    this.bound ??= new Map();
    const id = margs.map((a) => a.id).join(",");
    let made = this.bound.get(id);
    if (!made) {
      made = new Method(this.types, this.t, this.mod, this.row, margs);
      made.root = this;
      if (!this.row) { Object.assign(made, { name: this.name, still: this.still, virtual: this.virtual, signature: { ...this.signature, returns: this.mod ? this.mod.make(this.ast0.returns, this.t.args, margs) : this.signature.returns, params: this.mod ? this.ast0.params.map((p) => this.mod.make(p, this.t.args, margs)) : this.signature.params }, ast0: this.ast0 }); }
      made.keyed = this.key;
      this.bound.set(id, made);
    }
    return made;
  }
  get called() { return `${this.t.name}.${this.name}`; }
  toString() { return this.called; }
}
export const keyOf = (sig) => `${sig.generic || ""}(${sig.params.map((p) => p.id).join(",")})${sig.returns.id}`;

let numbers = 0;
const hexOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const tokenOf = (key) => (key?.length > 8 ? hexOf(digest("SHA1", key).slice(-8).reverse()) : key?.length ? hexOf(key) : "null");
const fullName = (name, row) => `${name}, Version=${row ? [row.major, row.minor, row.build, row.revision].join(".") : "0.0.0.0"}, Culture=${row?.culture || "neutral"}, PublicKeyToken=${tokenOf(row?.key)}`;
export class Module {
  constructor(types, bytes, origin = "") {
    this.types = types; this.vm = types.vm; this.md = new Metadata(bytes); this.n = ++numbers; this.origin = origin; this.held = new Map(); this.made = new Map(); this.fieldRows = new Map();
    const row = this.md.row(32, 1), mod = this.md.row(0, 1);
    this.moduleName = mod?.name ?? "";
    this.name = row?.name ?? this.moduleName;
    this.version = row ? [row.major, row.minor, row.build, row.revision] : [0, 0, 0, 0];
    this.full = fullName(this.name, row);
    this.object = null;
    types.modules.push(this);
  }
  field(id) { return this.md.row(4, id); }

  def(id, args = null) {
    const key = args ? `${id}<${args.map((a) => a.id).join(",")}>` : id;
    let t = this.made.get(key);
    if (t) return t;
    const row = this.md.row(2, id);
    if (!row) throw new Halt("crash", "The .NET tables are damaged");
    let name = row.space ? `${row.space}.${row.name}` : row.name;
    const outer = this.md.find(41, "inner", id)[0]?.outer;
    if (outer && outer !== id) name = `${this.def(outer).name}+${row.name}`;
    t = new Type(`${this.n}:${key}`, name, O);
    this.made.set(key, t);
    t.mod = this; t.row = row; t.value = false;
    t.args = args; t.open = false;
    const above = row.extends ? this.nameOf(row.extends) : "";
    if (above === "System.Enum") { t.value = t.enum = true; t.k = I4; const [from, to] = this.md.range(2, id, "fields", 4); t.under = this.types.basic(8); for (let i = from; i < to; i++) { const field = this.field(i); if (!(field.flags & 16)) { t.under = this.make(new Reader(this.md.blob(field.signature), 1).type(), null, null); break; } } t.k = t.under.k; } else if (above === "System.ValueType" && name !== "System.Enum") { t.value = true; t.k = VT; }
    if (args) t.root = this.def(id); else { const generic = this.md.find(42, "owner", 0x2000000 | id); if (generic.length) { t.open = true; t.params = generic.length; } }
    return t;
  }
  nameOf(token) {
    const table = token >>> 24, row = this.md.row(table, token & 0xffffff);
    if (table === 27) return "";
    return row ? (row.space ? `${row.space}.${row.name}` : row.name) : "";
  }

  refer(id, value = null) {
    const known = this.held.get(id);
    if (known) { if (value && !known.value && !known.row) this.types.native(known.name, null, true); return known; }
    const row = this.md.row(1, id);
    if (!row) throw new Halt("crash", "The .NET tables are damaged");
    let t;
    const table = row.scope >>> 24, at = row.scope & 0xffffff, name = row.space ? `${row.space}.${row.name}` : row.name;
    if (table === 1) {
      const outer = this.refer(at);
      t = outer.row ? outer.mod.inner(outer, row.name) : this.types.native(`${outer.name}+${row.name}`, null, value);
    } else if (table === 35) {
      const from = this.md.row(35, at), system = FRAMEWORK.test(from.name);
      if (system && !(from.name === "System" && !name.startsWith("System.") && !name.startsWith("Microsoft."))) {
        const near = this.vm.assemblyNamed(from.name, this, true), known = this.types.exists(name);
        t = (near?.spare && known ? null : near?.find(name)) ?? (known ? null : this.vm.brought(from.name)?.find(name)) ?? this.types.native(name, null, value);
      }
      else { const found = this.vm.assemblyNamed(fullName(from.name, from), this); t = found?.find(name) ?? null; if (!t && !this.types.exists(name)) this.vm.absent(from.name, name); t ??= this.types.native(name, null, value); }
    } else t = this.find(name) ?? this.types.native(name, null, value);
    this.held.set(id, t);
    return t;
  }
  inner(outer, name) { for (const row of this.md.find(41, "outer", outer.row.id)) if (this.md.row(2, row.inner)?.name === name) return this.def(row.inner); return this.types.native(`${outer.name}+${name}`); }
  find(name) {
    if (!this.names) {
      this.names = new Map();
      for (let i = 1; i <= this.md.count[2]; i++) { const row = this.md.row(2, i); if (!this.md.find(41, "inner", i).length) this.names.set(row.space ? `${row.space}.${row.name}` : row.name, i); }
    }
    const [top, ...rest] = name.split("+"), id = this.names.get(top);
    if (!id) return null;
    let t = this.def(id);
    for (const part of rest) { t = this.inner(t, part); if (!t.row) return null; }
    return t;
  }

  type(token, targs = null, margs = null, value = null) {
    const table = token >>> 24, id = token & 0xffffff;
    if (table === 2) { const t = this.def(id); return t; }
    if (table === 1) { const t = this.refer(id, value); return t; }
    if (table === 27) return this.make(new Reader(this.md.blob(this.md.row(27, id)?.signature ?? 0)).type(), targs, margs);
    throw new Halt("crash", "The .NET tables are damaged");
  }
  instance(open, args) { if (open.row) return open.mod.def(open.row.id, args); return this.types.native(open.name, args, open.value || null); }
  make(shape, targs, margs) {
    const types = this.types;
    switch (shape.k) {
      case "basic": return types.basic(shape.code);
      case "token": { const t = this.type(shape.token, null, null, shape.value); if (shape.value && !t.value && !t.row) types.native(t.name, null, true); return t.lib || t.code ? types.held.get(t.name) ?? t : t; }
      case "var": return targs?.[shape.n] ?? types.param(shape.n, false);
      case "mvar": return margs?.[shape.n] ?? types.param(shape.n, true);
      case "vector": return types.array(this.make(shape.of, targs, margs));
      case "array": return types.array(this.make(shape.of, targs, margs), shape.rank);
      case "ptr": return types.wrap(this.make(shape.of, targs, margs), "ptr");
      case "ref": return types.wrap(this.make(shape.of, targs, margs), "ref");
      case "generic": return this.instance(this.make(shape.base, null, null), shape.args.map((a) => this.make(a, targs, margs)));
      case "function": return types.basic(24);
      default: return types.basic(28);
    }
  }

  method(token, targs = null, margs = null) {
    const table = token >>> 24, id = token & 0xffffff;
    if (table === 6) {
      this.owners ??= this.methodOwners();
      let owner = this.def(this.owners[id]);
      if (owner.open && targs?.length === owner.params) owner = this.def(owner.row.id, targs);
      const found = this.types.methods(owner).find((m) => m.row.id === id);
      if (!found) throw new Halt("crash", "The .NET tables are damaged");
      return found;
    }
    if (table === 43) {
      const row = this.md.row(43, id), reader = new Reader(this.md.blob(row.instantiation), 1), count = reader.number(), args = [];
      for (let i = 0; i < count; i++) args.push(this.make(reader.type(), targs, margs));
      return this.method(row.method, targs, margs).bind(args);
    }
    if (table === 10) return this.member(this.md.row(10, id), targs, margs);
    throw new Halt("crash", "The .NET tables are damaged");
  }
  methodOwners() { const out = new Uint32Array(this.md.count[6] + 1); for (let i = 1; i <= this.md.count[2]; i++) { const [from, to] = this.md.range(2, i, "methods", 6); for (let m = from; m < to; m++) out[m] = i; } return out; }
  fieldOwners() { const out = new Uint32Array(this.md.count[4] + 1); for (let i = 1; i <= this.md.count[2]; i++) { const [from, to] = this.md.range(2, i, "fields", 4); for (let m = from; m < to; m++) out[m] = i; } return out; }

  member(row, targs, margs) {
    if (!row) throw new Halt("crash", "The .NET tables are damaged");
    const parent = row.parent >>> 24;
    if (parent === 6) return this.method(row.parent, targs, margs);
    const t = parent === 26 ? this.def(1) : this.type(row.parent, targs, margs), shape = (row.shape ??= new Reader(this.md.blob(row.signature)).method());
    t.members ??= new Map();
    const key = `${this.n}:${row.id}`;
    let made = t.members.get(key);
    if (made) return made;
    const make = (a) => this.make(a, t.args, null), sig = { instance: shape.instance, generic: shape.generic, fixed: shape.fixed, vararg: shape.vararg, returns: make(shape.returns), params: shape.params.map(make) };
    let missing = false;
    if (t.row) {
      const wanted = keyOf({ ...sig, params: sig.vararg ? sig.params.slice(0, sig.fixed) : sig.params });
      made = this.types.method(t, row.name, wanted);
      if (!made) for (let at = t; at?.row && !made; at = this.types.base(at)) { const some = this.types.methods(at).filter((m) => m.name === row.name && m.sig.params.length === sig.params.length); if (some.length === 1) made = some[0]; }
      missing = !made;
    }
    if (!made) {
      let owner = t;
      if (missing) while (owner?.row) owner = this.types.base(owner);
      made = new Method(this.types, owner ?? this.types.get("System.Object"), this, null);
      made.name = row.name; made.still = !shape.instance; made.virtual = shape.instance; made.signature = sig; made.ast0 = shape; made.shape = shape;
    }
    t.members.set(key, made);
    return made;
  }

  fieldOf(token, targs = null, margs = null) {
    const table = token >>> 24, id = token & 0xffffff;
    if (table === 4) {
      this.fieldsBy ??= this.fieldOwners();
      let owner = this.def(this.fieldsBy[id]);
      if (owner.open && targs?.length === owner.params) owner = this.def(owner.row.id, targs);
      this.types.layout(owner);
      return owner.own.find((f) => f.row.id === id);
    }
    const row = this.md.row(10, id);
    if (table !== 10 || !row) throw new Halt("crash", "The .NET tables are damaged");
    const t = this.type(row.parent, targs, margs);
    if (t.row) { const found = this.types.field(t, row.name); if (found) return found; }
    this.types.layout(t);
    const own = t.layout?.find((f) => f.name === row.name);
    if (own) return own;
    const type = this.make(new Reader(this.md.blob(row.signature), 1).type(), t.args, margs);
    return { t, name: row.name, type, native: true, still: true, slot: row.name };
  }

  resources() {
    if (this.files) return this.files;
    this.files = [];
    for (let i = 1; i <= this.md.count[40]; i++) {
      const row = this.md.row(40, i);
      if (row.implementation) { const ref = row.implementation >>> 24 === 35 ? this.md.row(35, row.implementation & 0xffffff) : null; this.files.push({ name: row.name, bytes: null, from: ref ? fullName(ref.name, ref) : null }); continue; }
      const at = this.md.resourceBase + row.offset;
      if (!this.md.resourceBase || at + 4 > this.md.image.length) continue;
      const size = this.md.view.getUint32(at, true);
      this.files.push({ name: row.name, bytes: this.md.image.subarray(at + 4, Math.min(this.md.image.length, at + 4 + size)) });
    }
    return this.files;
  }
}

export class Walker {
  constructor(t, list, elem) { this.t = t; this.it = list[Symbol.iterator](); this.now = undefined; this.elem = elem; }
}
