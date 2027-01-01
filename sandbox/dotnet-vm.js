import { Compiler, signed } from "./dotnet-compile.js";
import { Arr, Box, Del, Fn, I4, I8, Method, Module, N, NetError, O, Obj, R8, REF, Ref, Type, Types, VOID, VT, Val, Walker } from "./dotnet-types.js";
import { Memory } from "./dotnet-memory.js";
import { Trouble } from "./com-object.js";
import { PsError } from "./powershell-values.js";
import { Halt } from "./shells.js";

const DEEPEST = 6000, NESTED = 180, FUEL = 20000, QUIET = 400, LONGEST = 4 * 3600000;

export class Wait {
  constructor(ready, milliseconds = Infinity, late = undefined) { this.ready = ready; this.milliseconds = milliseconds; this.late = late; this.until = 0; }
}
const MISSES = 20000;
const VIEWS = /^System\.(?:(?:ReadOnly)?(?:Span|Memory)`1|MemoryExtensions|Buffers\.|Numerics\.Vector|Runtime\.(?:Intrinsics|InteropServices\.(?:Memory|Collections)Marshal|CompilerServices\.(?:Unsafe|RuntimeHelpers|DefaultInterpolated)))/, INPUT = /^System\.ReadOnly(?:Span|Memory)`1$/;
const plainCopy = (vm, o, t) => { const { a, from = 0, n = 0 } = o?.n ?? {}, elem = t.args[0], cells = a ? a.a.slice(from, from + n) : []; if (elem.code === 3) { let s = ""; for (let i = 0; i < cells.length; i += 8192) s += String.fromCharCode(...cells.slice(i, i + 8192)); return s; } const Store = vm.types.store(elem); return new Arr(vm.types.array(elem), Store && !(cells instanceof Store) ? Store.from(cells) : cells); };
const unwrapped = (fn, params) => {
  const at = params.flatMap((p, i) => (p.args && INPUT.test(p.name) ? [i] : []));
  if (!at.length) return fn;
  const skip = (vm) => (vm.m.sig.instance ? 1 : 0);
  return (vm, ...a) => { const { m } = vm; for (const i of at) { const k = i + skip(vm), v = a[k]; if (v === null || v === undefined || (v instanceof Obj && v.n && "from" in v.n)) a[k] = plainCopy(vm, v, params[i]); } vm.m = m; return fn(vm, ...a); };
};
const CORE = /^(?:mscorlib|netstandard|system|system\.(?:core|runtime|private\..+))$/i;
export class Leave extends Halt { constructor(code) { super("exit", "The program ended itself"); this.exitCode = code; } }
export class Handle { constructor(kind, value) { this.kind = kind; this.value = value; } }

class Frame {
  constructor(m, body, R) { this.m = m; this.body = body; this.R = R; this.pc = 0; this.dest = -1; this.conts = null; this.caught = null; }
}
let threads = 0;
export class Thread {
  constructor(name = null) { this.id = ++threads; this.name = name; this.frames = []; this.wait = null; this.background = true; this.done = false; this.nested = 0; this.object = null; this.result = undefined; this.after = null; this.failed = null; }
}

const DIVIDE = "Attempted to divide by zero.", OVERFLOW = "Arithmetic operation resulted in an overflow.";

export class Vm {
  constructor(session, library, { fallback = null } = {}) {
    this.session = session; this.pc = session.pc; this.fallback = fallback; this.library = library;
    this.types = new Types(this, library); this.memory = new Memory(this);
    this.threads = []; this.thread = null; this.fuel = FUEL; this.offset = 0; this.started = performance.now(); this.locks = new Map(); this.handles = new Map(); this.quiet = 0; this.last = 0; this.steps = 0; this.missing = null; this.resolvers = []; this.assemblies = []; this.ref = null; this.m = null; this.pool = []; this.hooks = {}; this.objects = new WeakMap(); this.ids = 0; this.pages = null;
    const divide = (work, wide) => (a, b) => { if (b === (wide ? 0n : 0)) throw this.fault("System.DivideByZeroException", DIVIDE); return work(a, b); };
    this.divisions = [
      [divide((a, b) => { if (b === -1 && a === -2147483648) throw this.fault("System.OverflowException", OVERFLOW); return (a / b) | 0; }), divide((a, b) => signed(a / b), true)],
      [divide((a, b) => ((a >>> 0) / (b >>> 0)) | 0), divide((a, b) => signed(BigInt.asUintN(64, a) / BigInt.asUintN(64, b)), true)],
      [divide((a, b) => (a % b) | 0), divide((a, b) => a % b, true)],
      [divide((a, b) => ((a >>> 0) % (b >>> 0)) | 0), divide((a, b) => signed(BigInt.asUintN(64, a) % BigInt.asUintN(64, b)), true)],
    ];
    this.compiler = new Compiler(this);
  }

  now() { return performance.now() - this.started + this.offset; }
  date() { return new Date(Date.now() + this.session.offset); }
  skip(ms) { if (ms > 0) { this.offset += ms; this.session.offset += ms; } }
  tick() { this.session.tick(); }
  spend(size) { this.session.spend(size); return size; }

  type(name) { return this.types.named(name); }
  fault(name, message = "", inner = null) { const made = this.exception(name, message, inner); made.n.ours = true; return new NetError(made); }
  exception(name, message = "", inner = null) { const made = new Obj(this.types.get(name), []); made.n = { message, inner, data: null, result: null, trace: null, source: null }; return made; }
  nothing() { return this.fault("System.NullReferenceException", "Object reference not set to an instance of an object."); }
  stop(what) { return new Halt("crash", `It stopped at ${what}, which the fake PC does not know yet`); }
  miss(what) { this.missed ??= what; if (this.absentFrom && !this.lost) { const type = what.replace(/\.\.c?ctor$/, "").replace(/\.[^.]*$/, "").split("+")[0], held = [type, what.replace(/\.\.c?ctor$/, "")].find((x) => this.absentFrom.has(x)); if (held) this.lost = `${held} (${this.absentFrom.get(held)})`; } if (this.host || this.session.net === this) this.session.blind ??= this.stop(what).message; this.misses = (this.misses ?? 0) + 1; if (this.misses > MISSES) throw this.stop(what); if (this.gaps?.has(what) || this.gaps?.size >= 60) return; (this.gaps ??= new Set()).add(what); this.session.info("Used a function that the fake PC does not have", what); }
  absent(assembly, name) { (this.outside ??= new Set()).add(name); (this.absentFrom ??= new Map()).set(name, assembly); }

  typeOf(v) {
    if (typeof v === "string") return this.types.basic(14);
    if (v === null || v === undefined) return null;
    if (v.t instanceof Type) return v.t;
    if (typeof v === "number") return this.types.basic(Number.isInteger(v) ? 8 : 13);
    if (typeof v === "bigint") return this.types.basic(10);
    if (typeof v === "boolean") return this.types.basic(2);
    if (v.constructor?.called) return this.types.get(v.constructor.called);
    return this.types.basic(28);
  }
  is(v, t) { return this.types.fits(this.typeOf(v), t); }
  castTo(v, t) { if (v === null || this.is(v, t)) return v; if (v.n?.wild !== undefined) return this.fallback.wild(this, v, t); throw this.fault("System.InvalidCastException", `Unable to cast object of type '${this.typeOf(v).name}' to type '${t.name}'.`); }
  box(v, t) {
    if (!t.value) return v;
    if (t.name === "System.Nullable`1") return v === null || v === undefined ? null : this.box(v, t.args[0]);
    return new Box(t, v);
  }
  unbox(v, t) {
    if (!t.value) return this.castTo(v, t);
    if (t.name === "System.Nullable`1") return v === null ? null : this.unbox(v, t.args[0]);
    if (v === null) throw this.nothing();
    if (v.n?.wild !== undefined) return this.fallback.wild(this, v, t);
    if (v instanceof Box) { const a = v.t.enum ? v.t.under : v.t, b = t.enum ? t.under : t; if (a !== b && !(a.name === b.name && a.k === b.k)) throw this.fault("System.InvalidCastException", "Specified cast is not valid."); return v.v instanceof Val ? v.v.clone() : v.v; }
    if (v instanceof Val && v.t === t) return v.clone();
    if (typeof v !== "string" && t.k === O) return v;
    throw this.fault("System.InvalidCastException", "Specified cast is not valid.");
  }
  unboxRef(v, t) { if (v === null) throw this.nothing(); if (v instanceof Box) { this.unbox(v, t); return new Ref(v.a, 0, t); } return new Ref([v], 0, t); }
  raw(v) { return v instanceof Box ? v.v : v; }

  wrap(v, t) {
    switch (t.k) {
      case VOID: return undefined;
      case I4: return typeof v === "number" ? v | 0 : typeof v === "boolean" ? Number(v) : typeof v === "bigint" ? Number(BigInt.asIntN(32, v)) : typeof v === "string" ? v.charCodeAt(0) : v instanceof Box ? this.wrap(v.v, t) : 0;
      case I8: return typeof v === "bigint" ? BigInt.asIntN(64, v) : v instanceof Box ? this.wrap(v.v, t) : BigInt(Math.trunc(Number(v ?? 0)) || 0);
      case R8: return Number(v ?? 0);
      case N: return v === null || v === undefined ? 0 : typeof v === "bigint" ? Number(v) : typeof v === "boolean" ? Number(v) : v;
      case VT: return v instanceof Val ? v.clone() : v instanceof Box ? v.v.clone() : v ?? this.types.zero(t);
      default: return t.value ? v ?? null : this.object(v, t);
    }
  }
  object(v, t = null) {
    if (v === null || v === undefined) return null;
    switch (typeof v) { case "string": return v; case "number": return new Box(this.types.basic(Number.isInteger(v) && Math.abs(v) <= 2147483648 ? 8 : 13), v); case "bigint": return new Box(this.types.basic(10), v); case "boolean": return new Box(this.types.basic(2), Number(v)); default: }
    if (v.t instanceof Type) return v instanceof Val ? new Box(v.t, v) : v;
    if (v instanceof Uint8Array) return new Arr(this.types.array(this.types.basic(5)), v.buffer === this.view ? v.slice() : v);
    if (Array.isArray(v)) return this.list(v, t);
    if (v instanceof Type) return this.typeObject(v);
    return v;
  }
  list(items, t = null) {
    const array = t?.shape === "array" ? t : this.types.array(t?.args?.length === 1 ? t.args[0] : items.length && items.every((i) => typeof i === "string") ? this.types.basic(14) : this.types.basic(28)), Store = this.types.store(array.elem);
    if (Store) return new Arr(array, Store.from(items));
    return new Arr(array, items.map((i) => this.wrap(i, array.elem)));
  }
  strings(items) { return new Arr(this.types.array(this.types.basic(14)), items); }
  bytes(data) { return new Arr(this.types.array(this.types.basic(5)), data); }
  typeObject(t) { if (!t.object) { t.object = new Obj(this.types.get("System.RuntimeType"), []); t.object.n = t; } return t.object; }
  handle(kind, value) { value.handle ??= new Handle(kind, value); return value.handle; }
  hash(v) { if (typeof v !== "object" || v === null) return 0; let id = this.objects.get(v); if (!id) { id = (Math.imul(++this.ids, 0x2545f491) >>> 6) | 1; this.objects.set(v, id); } return id; }

  nativeStatics(t) { return (t.nativeHeld ??= Object.create(t.lib?.statics ? t.lib.statics(this, t) : null)); }
  nativeStatic(field) {
    const { t, name } = field, held = this.nativeStatics(t);
    if (name in held) return typeof held[name] === "function" ? held[name](this, t) : held[name];
    if (t.enum && t.lib?.enum && name in t.lib.enum) return t.lib.enum[name];
    const soft = this.fallback?.field(this, field);
    if (soft !== undefined) return soft;
    throw this.stop(`${t.name}.${name}`);
  }
  nativeField(v, field) { if (v instanceof Ref) v = v.get(); if (v === null) throw this.nothing(); const held = v.n ?? v; if (field.name in held) return held[field.name]; return this.nativeStatic(field); }

  elementRef(x, n, t) { if (x === null) throw this.nothing(); if (!(n >= 0 && n < x.a.length)) throw this.range(); return new Ref(x.a, n, x.t.elem.k === t.k ? x.t.elem : t); }
  range() { return this.fault("System.IndexOutOfRangeException", "Index was outside the bounds of the array."); }
  spot(array, at) {
    if (array === null) throw this.nothing();
    let n = 0;
    for (let i = 0; i < at.length; i++) { const size = array.sizes?.[i] ?? array.a.length, k = Number(at[i]) - (array.lows?.[i] ?? 0); if (!(k >= 0 && k < size)) throw this.range(); n = n * size + k; }
    return [array, n];
  }
  makeRanked(t, sizes) {
    const rank = t.rank, lows = sizes.length === rank * 2 ? sizes.filter((_, i) => !(i & 1)).map(Number) : null, lengths = (lows ? sizes.filter((_, i) => i & 1) : sizes).map(Number);
    const made = this.types.makeArray(t.elem, lengths.reduce((a, b) => a * b, 1), t);
    if (rank > 1 || lows) { made.sizes = lengths; made.lows = lows; }
    return made;
  }

  loadAt(p, t) {
    if (p instanceof Ref) {
      if (p.t === t || !p.t || typeof p.i !== "number") return p.a[p.i];
      const a = p.t;
      if (a.k === t.k && (a.k >= N || this.types.size(a) === this.types.size(t))) { const v = p.a[p.i]; return t.k === I4 && a.code !== t.code ? this.memory.cast(v, t) : v; }
      if (t.k === O || t.k === VT && a.k === VT) return p.a[p.i];
      return this.memory.read(this.address(p), t);
    }
    if (p === null || p === 0) throw this.nothing();
    if (p instanceof Box) return p.v;
    if (p instanceof Val && t.k === VT) return p;
    return this.memory.read(this.address(p), t);
  }
  fetch(p, t) { const v = this.loadAt(p, t); return v instanceof Val ? v.clone() : v; }
  put(p, t, v) {
    if (p instanceof Ref) {
      const a = p.t;
      if (!a || a === t || typeof p.i !== "number" || (a.k === t.k && (a.k >= N || this.types.size(a) === this.types.size(t))) || t.k === O || a.k === O) { p.a[p.i] = v; return; }
      this.memory.write(this.address(p), t, v); return;
    }
    if (p === null || p === 0) throw this.nothing();
    this.memory.write(this.address(p), t, v);
  }
  fieldRef(o, field) {
    if (o instanceof Ref) { const held = o.a[o.i]; if (held instanceof Val) return new Ref(held.f, field.slot, field.type); if (held === null) throw this.nothing(); return this.address(o) + field.at; }
    if (o === null) throw this.nothing();
    if (o.f) { const made = new Ref(o.f, field.slot, field.type); if (field.t.shared) made.shared = [o, field]; return made; }
    return this.address(o) + field.at;
  }
  fieldLoad(o, field) { if (typeof o === "number") { if (o === 0) throw this.nothing(); return this.memory.read(o + field.at, field.type); } if (o === null) throw this.nothing(); if (o instanceof Val || o instanceof Obj) return o.f[field.slot]; if (o instanceof Ref) { const held = o.a[o.i]; if (held?.f) return held.f[field.slot]; } return this.memory.read(this.address(o) + field.at, field.type); }
  fieldStore(o, field, v) { if (o instanceof Ref) { const held = o.a[o.i]; if (held?.f) { held.f[field.slot] = v; return; } } else if (o?.f) { o.f[field.slot] = v; return; } if (o === null || o === 0) throw this.nothing(); this.memory.write(this.address(o) + field.at, field.type, v); }
  holder(o) { if (o === null) throw this.nothing(); return o instanceof Ref ? o.a[o.i] : o; }
  sharedLoad(o, field) { return typeof o === "number" ? this.fieldLoad(o, field) : this.holder(o).f[field.slot]; }
  sharedStore(o, field, v) {
    if (typeof o === "number") return this.fieldStore(o, field, v);
    const held = this.holder(o), t = held.t, size = this.types.size(field.type);
    held.f[field.slot] = v;
    if (field.type.k === O) return undefined;
    const data = this.memory.encode(v, field.type);
    for (const other of t.layout) {
      if (other === field || other.type.k === O || other.at >= field.at + size || other.at + this.types.size(other.type) <= field.at) continue;
      const own = this.memory.encode(held.f[other.slot], other.type);
      for (let i = 0; i < own.length; i++) { const from = other.at + i - field.at; if (from >= 0 && from < data.length) own[i] = data[from]; }
      held.f[other.slot] = this.memory.decode(own, other.type);
    }
    return undefined;
  }
  address(v) { return this.memory.address(v); }
  pointerMath(op, p, q) {
    if (op === 0x58 || op === 0x59) {
      const r = p instanceof Ref ? p : op === 0x58 && q instanceof Ref ? q : null, n = r === p ? q : p;
      if (r && (typeof n === "number" || typeof n === "bigint") && r.a.BYTES_PER_ELEMENT && Number(n) % r.a.BYTES_PER_ELEMENT === 0 && !r.rva) { const to = r.i + (op === 0x58 ? 1 : -1) * Number(n) / r.a.BYTES_PER_ELEMENT; if (to >= 0 && to <= r.a.length) return new Ref(r.a, to, r.t); }
    }
    const a = typeof p === "bigint" ? Number(p) : typeof p === "number" ? p : this.address(p), b = typeof q === "bigint" ? Number(q) : typeof q === "number" ? q : this.address(q);
    let r;
    switch (op) {
      case 0x58: r = a + b; break; case 0x59: r = a - b; break; case 0x5a: r = a * b; break;
      case 0x5b: case 0x5c: if (!b) throw this.fault("System.DivideByZeroException", DIVIDE); r = Math.trunc(a / b); break;
      case 0x5d: case 0x5e: if (!b) throw this.fault("System.DivideByZeroException", DIVIDE); r = a % b; break;
      default: { const x = BigInt(Math.trunc(a)), y = BigInt(Math.trunc(b)); r = Number(BigInt.asIntN(64, op === 0x5f ? x & y : op === 0x60 ? x | y : x ^ y)); }
    }
    if (!Number.isSafeInteger(r)) r = Number.isFinite(r) ? Number(BigInt.asIntN(64, BigInt(Math.trunc(a)) * (op === 0x5a ? BigInt(Math.trunc(b)) : 1n) + (op === 0x58 ? BigInt(Math.trunc(b)) : op === 0x59 ? -BigInt(Math.trunc(b)) : 0n))) : 0;
    return this.types.pointer === 4 && (r > 4294967295 || r < -2147483648) ? r | 0 : r;
  }

  virtual(self, m) {
    if (self instanceof Del && m.name === "Invoke") return m;
    const t = this.typeOf(self);
    if (t.row) { const found = this.types.target(t, m); if (found?.row && (found.row.rva || found !== m)) return found; if (found && !found.row && found !== m) return found; let base = t; while (base?.row) base = this.types.base(base); return this.nativeOf(base ?? this.types.basic(28), m); }
    if (m.row && m.row.rva && !this.types.isFace(m.t)) return m;
    return this.nativeOf(t.enum ? this.types.get("System.Enum") : t, m);
  }
  staticOf(t, m) {
    if (t.row) for (let at = t; at?.row; at = this.types.base(at)) { for (const [declared, body] of this.types.overrides(at)) if (declared.name === m.name && declared.t.name === m.t.name && declared.sig.params.length === m.sig.params.length) return m.margs ? body.bind(m.margs) : body; const own = this.types.methods(at).find((o) => o.name === m.name && o.still && o.sig.params.length === m.sig.params.length); if (own) return m.margs ? own.bind(m.margs) : own; }
    return m.row?.rva ? m : t.row ? m : this.nativeOf(t, m);
  }
  nativeOf(t, m) {
    const held = (t.natives ??= new Map());
    let made = held.get(m);
    if (!made) {
      made = new Method(this.types, t, m.mod, null, m.margs);
      made.name = m.name; made.signature = m.sig; made.still = !m.sig.instance; made.origin = m.t;
      held.set(m, made);
    }
    return made;
  }
  look(t, name, sig) {
    const params = sig?.params, full = params ? `${name}(${params.map((p) => p.short.replace("&", "").toLowerCase()).join(",")})` : null, some = params ? `${name}/${params.length}` : null;
    for (let at = t; at; at = this.types.base(at)) { const own = at.lib?.m; if (own) { const found = (full && own[full]) ?? (some && own[some]) ?? own[name]; if (found && Object.hasOwn(own, found === own[full] ? full : found === own[some] ? some : name)) return found; } }
    return null;
  }
  bindNative(m) {
    const { sig, name } = m;
    let fn = this.look(m.t, name, sig);
    if (fn && name === ".ctor" && sig?.params.length && m.t.code !== 28 && fn === this.types.basic(28).lib?.m?.[".ctor"]) fn = this.fallback?.method(this, m) ?? fn;
    if (!fn && m.origin) { fn = this.look(m.origin, name, sig); if (!fn) for (const face of this.types.faces(m.origin)) if ((fn = this.look(face, name, sig))) break; }
    if (!fn) { const bare = name.slice(name.lastIndexOf(".") + 1); if (bare !== name && bare !== "ctor" && bare !== "cctor") fn = this.look(m.t, bare, sig); }
    if (!fn) for (const face of this.types.faces(m.t)) if (face.lib && (fn = this.look(face, name, sig))) break;
    if (!fn && name === ".ctor" && !sig?.params.length && (m.t.lib || m.t.code === 28)) fn = () => undefined;
    if (fn && !VIEWS.test(m.t.name)) fn = unwrapped(fn, sig?.params ?? []);
    fn ??= this.fallback?.method(this, m);
    if (!fn) { const what = `${(m.origin && !this.types.isFace(m.origin) ? m.origin : m.t).name}.${name}`; fn = this.fallback?.ghost?.(this, m, what) ?? (() => { throw this.stop(what); }); fn.missing = what; }
    return fn;
  }
  callNative(m, args) {
    const fn = (m.fn ??= this.bindNative(m));
    this.ref = null;
    if (m.sig.instance) {
      let self = args[0];
      if (self instanceof Ref && (m.t.value || m.t.k !== REF)) { this.ref = self; self = this.loadAt(self, m.t.value ? m.t : self.t ?? m.t); if (m.name === ".ctor" && m.t.value) { const make = this.look(m.t, ".new", m.sig) ?? (m.t.k === VT ? (vm, ...rest) => { const fresh = vm.types.fresh(m.t); fn(vm, fresh, ...rest); return fresh; } : fn); this.m = m; const made = make(this, ...args.slice(1)); this.put(args[0], m.t, made ?? this.types.zero(m.t)); return undefined; } } else if (typeof self === "number" && m.t.value && m.t.k !== N) self = self ? this.memory.read(self, m.t) : null;
      this.held = null;
      if (self instanceof Box && m.t.value) { this.held = self; self = self.v; }
      if (self === null && m.t.name !== "System.Nullable`1" && !(m.t.value && m.t.k === O)) throw this.nothing();
      args[0] = self;
    }
    this.m = m;
    return fn(this, ...args);
  }

  prepare(m) {
    if (m.row && !m.t.mod.awake) this.moduleStart(m.t.mod);
    if (m.code) return m.code;
    if (!m.row || m.special) return null;
    if (m.margs && m.t.name === "<PrivateImplementationDetails>" && m.name.startsWith("InlineArray")) { m.special = "cells"; return null; }
    if (m.name === "ComputeStringHash" && m.still && m.sig.params.length === 1 && m.sig.params[0].code === 14) { m.special = "hash"; return null; }
    if (m.row.rva && !(m.row.implFlags & 3) && !m.abstract || m.body) return (m.code = this.compiler.compile(m));
    m.special = m.flags & 0x2000 ? "native" : (m.row.implFlags & 3) === 3 ? "runtime" : "abstract";
    return null;
  }
  special(m, args) {
    if (this.host && args[0] instanceof Obj && args[0].n?.host) return this.fallback.hosted(this, m, args);
    if (!m.row) return this.callNative(m, args);
    if (m.special === "cells") return this.fallback.inlineCells(this, m, args);
    if (m.special === "hash") return this.fallback.commandHash(this, args[0]);
    if (m.special === "native") return this.fallback.native(this, m, args);
    if (m.special === "runtime") {
      const self = args[0];
      if (self === null) throw this.nothing();
      if (m.name === "Invoke") return this.call(self, ...args.slice(1));
      if (m.name === "BeginInvoke") return this.beginInvoke(self, args.slice(1, -2), args.at(-2), args.at(-1));
      if (m.name === "EndInvoke") return this.endInvoke(args.at(-1));
    }
    if (m.name === "BeginInvoke" || m.name === "EndInvoke") return m.name === "BeginInvoke" ? this.beginInvoke(args[0], args.slice(1, -2), args.at(-2), args.at(-1)) : this.endInvoke(args.at(-1));
    throw this.stop(m.called);
  }

  delegated(del, args) {
    const { m, target } = del, count = m.sig.params.length;
    if (m.still || !m.sig.instance) return count > args.length ? [target, ...args] : args;
    if (args.length > count) return args;
    return [target instanceof Box && m.t.value ? new Ref(target.a, 0, m.t) : target, ...args];
  }
  call(del, ...args) {
    if (del === null) throw this.nothing();
    if (typeof del === "function") return del(...args);
    if (!(del instanceof Del)) throw this.stop("a delegate");
    let r;
    for (const one of del.list ?? [del]) r = one.work ? one.work(...args) : this.invoke(one.m, this.delegated(one, args.slice()));
    return r;
  }
  combine(a, b) { if (!a) return b; if (!b) return a; const made = new Del(a.t, a.target, a.m); made.list = [...(a.list ?? [a]), ...(b.list ?? [b])]; made.work = a.work; return made; }
  delegate(t, work) { const made = new Del(t, null, null); made.work = work; return made; }
  sameDelegate(a, b) { return a === b || (a.m === b.m && a.target === b.target && a.work === b.work && !a.list && !b.list); }
  separate(a, b) {
    if (!a || !b) return a;
    const all = (a.list ?? [a]).slice(), gone = b.list ?? [b];
    for (let i = all.length - gone.length; i >= 0; i--) if (gone.every((g, k) => this.sameDelegate({ ...g, list: null }, { ...all[i + k], list: null }))) { all.splice(i, gone.length); if (!all.length) return null; if (all.length === 1) return all[0]; const made = new Del(a.t, all.at(-1).target, all.at(-1).m); made.list = all; return made; }
    return a;
  }
  callPointer(f, sig, args) {
    if (f instanceof Fn) return this.invoke(f.m, args);
    if (typeof f === "number") return this.fallback.pointer(this, f, args, sig);
    throw this.nothing();
  }

  frame(m, body, args) {
    const R = body.init.slice();
    for (let i = 0; i < args.length && i < body.arity; i++) R[i] = args[i];
    for (let i = 0; i < body.fresh.length; i++) R[body.fresh[i][0]] = this.types.fresh(body.fresh[i][1]);
    return new Frame(m, body, R);
  }
  invoke(m, args) {
    const thread = this.thread ?? (this.thread = new Thread()), before = this.m;
    if (m.sig.instance && args[0] instanceof Box && m.t.value && m.row) args[0] = new Ref(args[0].a, 0, m.t);
    if (m.row && m.still) this.begun(m.t);
    const body = m.code ?? this.prepare(m);
    if (!body) { const r = this.special(m, args), out = this.wrap(r instanceof Wait ? this.pump(r) : r, m.sig.returns); this.m = before; return out; }
    const floor = thread.frames.length;
    if (thread.nested >= NESTED) throw new Halt("crash", "The program called itself too deep");
    thread.frames.push(this.frame(m, body, args));
    thread.nested++;
    try { return this.execute(thread, floor); } finally { thread.nested--; thread.frames.length = floor; this.thread = thread; this.m = before; }
  }
  send(self, name, ...args) {
    const found = this.managed(self, name, args.length);
    if (found) return this.invoke(found, [self, ...args]);
    const t = this.typeOf(self), m = this.lateNative(t, name, args.length);
    const before = this.m, r = this.callNative(m, [self, ...args]), out = r instanceof Wait ? this.pump(r) : r;
    this.m = before;
    return out;
  }
  lateNative(t, name, count, still = false) {
    const key = `${name}/${count}/${still}`, held = (t.late ??= new Map());
    let m = held.get(key);
    if (!m) {
      let base = t;
      while (base?.row) base = this.types.base(base);
      m = new Method(this.types, base ?? this.types.basic(28), null, null); m.name = name; m.still = still; m.signature = { instance: !still, params: Array.from({ length: count }, () => this.types.basic(28)), returns: this.types.basic(28), generic: 0 }; m.loose = true;
      held.set(key, m);
    }
    return m;
  }
  managed(self, name, count) {
    const t = this.typeOf(self);
    if (!t?.row) return null;
    const held = (t.sends ??= new Map()), key = `${name}/${count}`;
    let m = held.get(key);
    if (m === undefined) { m = null; for (let at = t; at?.row && !m; at = this.types.base(at)) m = this.types.methods(at).find((o) => o.name === name && !o.still && o.sig.params.length === count && !o.abstract) ?? this.types.overrides(at).find(([d, b]) => d.name === name && b.row && d.sig.params.length === count)?.[1] ?? null; held.set(key, m); }
    return m;
  }
  text(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v;
    const own = this.managed(v instanceof Box && v.v instanceof Val ? v : v, "ToString", 0);
    if (own) return this.invoke(own, [v]) ?? "";
    return this.fallback.show(this, v);
  }

  begun(t) {
    if (t.started || !t.row) return;
    if (!t.mod.awake) this.moduleStart(t.mod);
    if (t.started) return;
    t.started = true;
    const m = this.types.methods(t).find((o) => o.name === ".cctor");
    if (!m) return;
    try { this.invoke(m, []); } catch (error) { if (!(error instanceof NetError)) throw error; const wrapped = this.fault("System.TypeInitializationException", `The type initializer for '${t.name}' threw an exception.`, error.value); t.broken = wrapped; throw wrapped; }
  }

  brought(name) {
    const known = (this.parts ??= new Map()), key = name.toLowerCase();
    if (!known.has(key)) {
      const found = CORE.test(name) ? null : this.fallback.neighbour(this, name);
      if (found) found.spare = true;
      known.set(key, found);
    }
    return known.get(key);
  }
  assemblyNamed(name, from = null, quiet = false) {
    const key = name.split(",")[0].trim().toLowerCase();
    const found = this.assemblies.find((a) => a.name.toLowerCase() === key);
    if (found || quiet) return found ?? null;
    this.asked ??= new Set();
    const request = `${key}/${this.resolvers.length}`;
    if (this.asked.has(request)) return null;
    this.asked.add(request);
    const near = this.fallback.neighbour(this, name.split(",")[0].trim());
    if (near) return near;
    if (this.resolvers.length && this.thread) for (const del of this.resolvers.slice()) { const args = new Obj(this.types.get("System.ResolveEventArgs"), []); args.n = { Name: /,/.test(name) ? name : `${name}, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null`, RequestingAssembly: from ? this.fallback.assembly(this, from) : null }; const made = this.call(del, this.fallback.domain(this), args); if (made?.n?.mod) { this.asked.delete(key); return made.n.mod; } }
    return null;
  }
  load(bytes, origin = "") { const mod = new Module(this.types, bytes, origin); this.assemblies.push(mod); return mod; }
  moduleStart(mod) { mod.awake = true; const t = mod.def(1); if (!t.started) this.begun(t); }

  spawn(work, { name = null, background = true, args = [], after = null, flow = this.thread?.flow } = {}) {
    const thread = new Thread(name);
    thread.flow = flow;
    thread.clicked = this.thread?.clicked ?? flow?.get("clicked") ?? null;
    thread.background = background; thread.after = after; thread.first = { work, args };
    if (this.threads.length > 3000) { this.threads = this.threads.filter((t) => !t.done); if (this.threads.length > 3000) throw new Halt("crash", "It started too many threads"); }
    this.threads.push(thread);
    return thread;
  }
  resume(thread) {
    const before = this.thread, seen = this.pc.events.length;
    this.thread = thread;
    try {
      if (thread.first) {
        const { work, args } = thread.first;
        thread.first = null;
        if (work instanceof Del && !work.list && !work.work && this.prepare(work.m)) { if (work.m.still) this.begun(work.m.t); thread.frames.push(this.frame(work.m, work.m.code, this.delegated(work, args.slice(0, work.m.sig.params.length)))); } else if (work instanceof Method && this.prepare(work)) { this.begun(work.t); thread.frames.push(this.frame(work, work.code, args)); } else {
          thread.nested++;
          thread.result = work instanceof Method ? this.invoke(work, args) : this.call(work, ...args);
          thread.nested--;
          const wait = thread.result;
          if (wait instanceof Wait) { thread.result = undefined; wait.until = this.now() + wait.milliseconds; wait.deliver = (v) => { thread.result = v; }; thread.wait = wait; return; }
        }
      }
      if (thread.raise && !thread.frames.length) { const error = thread.raise; thread.raise = null; throw error; }
      if (thread.frames.length) { const r = this.execute(thread, 0); if (thread.frames.length) return; thread.result = r; }
      thread.done = true;
    } catch (error) {
      if (!(error instanceof NetError)) throw error;
      thread.done = true; thread.failed = error; thread.frames.length = 0; thread.nested = 0;
    } finally { this.thread = before; if (thread.clicked) this.fallback?.ownClick?.(this, thread.clicked, seen); }
    if (thread.after) { thread.after(thread); return; }
    if (thread.failed) this.crashed(thread.failed.value, thread);
  }
  crashed(ex, thread = this.thread) {
    const t = this.typeOf(ex);
    if (t.name === "System.Threading.ThreadAbortException") return;
    if (thread?.clicked) { this.session.info("A button showed an error when we clicked it", `${t.name}: ${this.message(ex)}`); return; }
    for (const del of this.hooks.unhandled ?? []) { const args = new Obj(this.types.get("System.UnhandledExceptionEventArgs"), []); args.n = { ExceptionObject: ex, IsTerminating: 1 }; this.hooks.unhandled = null; this.call(del, null, args); }
    let inside = ex, why = ""; while (inside.n?.inner) inside = inside.n.inner; if (inside !== ex) why = ` (${this.typeOf(inside).name}: ${this.message(inside)})`; const said = this.message(ex);
    if (inside === ex && !ex.n?.ours && !this.arguments?.length && !this.gaps?.size && !this.lost && /Argument|InvalidOperation|^System\.Exception$/.test(t.name) && /\barguments?\b.*(?:missing|required|invalid|expected|not (?:given|specified|supplied|provided))|(?:missing|required|invalid|expected|unexpected|wrong|not enough).*\barguments?\b|command.?line.*(?:missing|required|invalid|expected)|\busage:|^no .{2,60} (?:given|specified|supplied|provided)\b/i.test(said)) { this.session.info("It needs command line words from another program and stopped without them", said.slice(0, 200)); throw new Halt("exit", ""); }
    throw new Halt("crash", `The program stopped by itself: ${t.name}: ${said}${why}`);
  }
  message(ex) { const own = this.managed(ex, "get_Message", 0); try { return own ? this.invoke(own, [ex]) : this.fallback.messageOf(this, ex); } catch { return ""; } }

  poll(thread) {
    const { wait } = thread;
    if (!wait) return true;
    let value, got;
    try { got = wait.ready ? wait.ready() : undefined; } catch (error) { if (!(error instanceof NetError)) throw error; thread.wait = null; thread.raise = error; return true; }
    if (got) value = got[0]; else if (wait.until <= this.now()) value = typeof wait.late === "function" ? wait.late() : wait.late; else return false;
    thread.wait = null; thread.naps = got ? 0 : (thread.naps ?? 0) + 1;
    if (wait.deliver) wait.deliver(value);
    return true;
  }
  next(except = null) {
    const list = this.threads;
    for (let i = 0; i < list.length; i++) {
      const at = (this.turn = ((this.turn ?? 0) + 1) % list.length), thread = list[at];
      if (thread.done || thread.nested || thread === except) continue;
      if (this.poll(thread)) return thread;
    }
    return null;
  }
  idle(extra = null) {
    let soonest = extra ? extra.until : Infinity;
    for (const thread of this.threads) if (!thread.done && !thread.nested && thread.wait) soonest = Math.min(soonest, thread.wait.until);
    if (this.hooks.message?.(this)) return true;
    if (soonest === Infinity) return false;
    const events = this.pc.events.length;
    if (events !== this.last) { this.last = events; this.quiet = 0; } else if (++this.quiet > QUIET) {
      let next = extra ? extra.until : Infinity;
      for (const thread of this.threads) if (!thread.done && !thread.nested && thread.wait && (thread.naps ?? 0) < 40) next = Math.min(next, thread.wait.until);
      if (next === Infinity || (this.jumps = (this.jumps ?? 0) + 1) > 60) return false;
      this.quiet = QUIET - 40; soonest = next;
    }
    if (this.offset > LONGEST) return false;
    this.skip(soonest - this.now() + 0.01);
    return true;
  }
  pump(wait) {
    wait.until = this.now() + wait.milliseconds;
    const mine = this.thread;
    for (;;) {
      const got = wait.ready ? wait.ready() : undefined;
      if (got) return got[0];
      if (wait.until <= this.now()) return typeof wait.late === "function" ? wait.late() : wait.late;
      this.session.check();
      const thread = this.next(mine);
      if (thread) { this.resume(thread); this.thread = mine; continue; }
      if (!this.idle(wait)) throw new Halt("quiet", "It waits for something that never comes");
    }
  }
  async run(main, pause = async () => {}) {
    let breath = performance.now();
    for (;;) {
      this.session.check();
      if (performance.now() - breath > 60) { await pause(); breath = performance.now(); }
      if (main.done && !this.threads.some((t) => !t.done && !t.background)) return "ended";
      const thread = this.next();
      if (thread) this.resume(thread); else if (!this.idle()) return "waiting";
      if (this.threads.length > 60) this.threads = this.threads.filter((t) => !t.done);
    }
  }

  refuel(yielding) {
    this.fuel = FUEL; this.steps += FUEL;
    this.session.check();
    return yielding && this.threads.length > 1;
  }

  lineAt(body, pc) { const { lines } = body; let low = 0, high = lines.length / 2 - 1; while (low < high) { const mid = (low + high + 1) >> 1; if (lines[mid * 2] <= pc) low = mid; else high = mid - 1; } return lines[low * 2 + 1] ?? 0; }
  trace(thread) { const out = []; for (let i = thread.frames.length - 1; i >= 0 && out.length < 40; i--) out.push(`   at ${thread.frames[i].m.called}(${thread.frames[i].m.sig.params.map((p) => p.short).join(", ")})`); return out.join("\r\n"); }

  search(frame, ex, at, from) {
    const { clauses, slot } = frame.body;
    for (let i = from; i < clauses.length; i++) {
      const c = clauses[i];
      if (at < c.start || at >= c.end) continue;
      if (c.flags === 0) { if (this.is(ex, c.type)) { this.enter(frame, c, ex); return true; } } else if (c.flags === 1) { (frame.conts ??= []).push({ kind: 1, ex, at, next: i + 1, c }); frame.R[slot] = ex; frame.pc = c.filter; return true; } else { (frame.conts ??= []).push({ kind: 0, ex, at, next: i + 1, c }); frame.pc = c.entry; return true; }
    }
    return false;
  }
  enter(frame, c, ex) {
    const { conts } = frame;
    while (conts?.length && !(conts.at(-1).c.handler <= c.start && c.end <= conts.at(-1).c.last)) conts.pop();
    (frame.caught ??= []).push([c, ex]);
    if (frame.caught.length > 50) frame.caught = frame.caught.filter(([k]) => k.handler <= c.handler && c.last <= k.last).slice(-50);
    frame.R[frame.body.slot] = ex; frame.pc = c.entry;
  }
  unwind(thread, floor, ex, at, from = 0) {
    for (;;) {
      const frame = thread.frames.at(-1);
      if (this.search(frame, ex, at, from)) return;
      thread.frames.pop();
      if (thread.frames.length === floor) throw new NetError(ex);
      const above = thread.frames.at(-1);
      at = this.lineAt(above.body, above.pc); from = 0;
    }
  }
  thrown(error) {
    if (error instanceof NetError) return error.value;
    if (error instanceof Halt) throw error;
    if (error instanceof PsError) return this.exception(/^System\./.test(error.kind) && !/Automation/.test(error.kind) ? error.kind : "System.Exception", error.message);
    if (error instanceof Trouble) return this.exception("System.Runtime.InteropServices.COMException", error.message);
    if (error instanceof RangeError) { if (/call stack/i.test(error.message)) throw new Halt("crash", "The program called itself too deep"); return this.exception("System.OutOfMemoryException", "Insufficient memory to continue the execution of the program."); }
    if (this.missed && error instanceof TypeError) return this.exception("System.NullReferenceException", "Object reference not set to an instance of an object.");
    const where = this.m ? this.m.called : "";
    const halt = new Halt("crash", `It stopped at ${where}: ${error?.message ?? error}`);
    halt.cause = error;
    throw halt;
  }

  native(name, n = null, args = null, targs = null) {
    const t = targs ? this.types.native(name, targs) : this.types.get(name), made = new Obj(t, []);
    made.n = n;
    if (n === null && args) { const before = this.m, m = this.lateNative(t, ".ctor", args.length); this.callNative(m, [made, ...args]); this.m = before; }
    return made;
  }
  collection(name, targs, items) { const made = new Obj(targs ? this.types.native(name, targs) : this.types.get(name), []); made.n = { items }; this.spend(items.length * 8); return made; }
  walker(list, elem = null) { return new Walker(this.types.get("Walker"), list, elem); }
  lazy(make, elem) { return this.native("Lazy", { make, elem }, null, [elem ?? this.types.basic(28)]); }
  *each(v) {
    if (v === null || v === undefined) throw this.nothing();
    if (v instanceof Box) v = v.v;
    if (v instanceof Arr) { for (let i = 0; i < v.a.length; i++) { this.tick(); yield v.a[i]; } return; }
    if (typeof v === "string") { for (let i = 0; i < v.length; i++) yield v.charCodeAt(i); return; }
    const w = v instanceof Walker ? v : this.enumerator(v);
    if (w instanceof Walker) { for (;;) { this.tick(); const step = w.it.next(); if (step.done) return; yield step.value; } }
    const move = this.slotFor(w, "MoveNext"), now = this.slotFor(w, "get_Current");
    if (!move || !now) { while (this.raw(this.send(w, "MoveNext"))) yield this.send(w, "get_Current"); return; }
    try { while (this.invoke(move, [w])) yield this.invoke(now, [w]); } finally { if (this.slotFor(w, "Dispose")) this.send(w, "Dispose"); }
  }
  *eachBoxed(v) {
    const w = v instanceof Arr ? null : v instanceof Walker ? v : this.enumerator(v), elem = v instanceof Arr ? v.t.elem : w instanceof Walker ? w.elem : this.slotFor(w, "get_Current")?.sig.returns;
    for (const x of this.each(w ?? v)) yield elem?.value ? this.box(x, elem) : this.object(x);
  }
  enumerator(v) { const own = this.slotFor(v, "GetEnumerator"); if (own) return this.raw(this.invoke(own, [v instanceof Val ? new Ref([v], 0, v.t) : v])); return this.raw(this.send(v, "GetEnumerator")); }
  slotFor(v, name) {
    const t = this.typeOf(v);
    if (!t?.row) return null;
    const held = (t.walks ??= new Map());
    let m = held.get(name);
    if (m === undefined) {
      m = null;
      for (let at = t; at?.row && !m; at = this.types.base(at)) {
        const all = this.types.overrides(at).filter(([d, b]) => d.name === name && b.row && !d.sig.params.length);
        m = (all.find(([d]) => d.t.args) ?? null)?.[1] ?? this.types.methods(at).find((o) => o.name === name && !o.still && !o.abstract && !o.sig.params.length) ?? all[0]?.[1] ?? null;
      }
      held.set(name, m);
    }
    return m;
  }
  waitFor(ready, milliseconds = Infinity, late = undefined) { return new Wait(ready, milliseconds, late); }
  typeArity(del) { if (!del?.m) return undefined; const one = del.list?.[0] ?? del, count = one.m.sig.params.length; return !one.m.sig.instance && one.target !== null && one.target !== undefined ? count - 1 : count; }
  formatted(v, how) { const own = this.managed(v, "ToString", 2); if (own && own.sig.params[0].code === 14) return this.invoke(own, [v, how, null]) ?? ""; return this.fallback.format(this, v, how); }
  enumNames(t) {
    if (t.enumList) return t.enumList;
    if (!t.row) return Object.entries(t.lib?.enum ?? {});
    this.types.layout(t);
    return (t.enumList = t.stills.filter((f) => f.flags & 64).map((f) => [f.name, t.statics[f.slot]]));
  }
  attributeOwner(mod, row) { const table = row.type >>> 24, id = row.type & 0xffffff; if (table === 6) { mod.owners ??= mod.methodOwners(); return mod.def(mod.owners[id]); } const parent = mod.md.row(10, id)?.parent; return parent ? mod.type(parent) : null; }
  attributeName(mod, row) { return this.attributeOwner(mod, row)?.name ?? ""; }
  activate(t, args = []) {
    if (t.row) {
      if (this.types.isFace(t) || t.row.flags & 128) throw this.fault("System.MissingMethodException", "Cannot create an instance of an interface.");
      const all = this.types.methods(t).filter((m) => m.name === ".ctor" && m.sig.params.length === args.length), m = all.find((o) => o.sig.params.every((p, i) => args[i] === null ? !p.value : this.is(args[i], p))) ?? all[0];
      if (!m) { if (t.k === VT && !args.length) return this.types.fresh(t); throw this.fault("System.MissingMethodException", "No parameterless constructor defined for this object."); }
      return this.create(m, t, args.map((a, i) => (m.sig.params[i].value ? this.unbox(a, m.sig.params[i]) : a)));
    }
    if (t.value && !args.length) return this.types.zero(t);
    const m = new Method(this.types, t, null, null); m.name = ".ctor"; m.signature = { instance: true, params: args.map((a) => (a === null ? this.types.basic(28) : this.typeOf(a))), returns: this.types.basic(1), generic: 0 };
    return this.create(m, t, args.map((a) => this.raw(a)));
  }
  beginInvoke(del, args, callback, state) {
    const result = this.native("System.Runtime.Remoting.Messaging.AsyncResult", { state, done: false, value: undefined, failed: null, del });
    this.spawn(del, { args, after: (thread) => { result.n.done = true; result.n.value = thread.result; result.n.failed = thread.failed; if (callback) this.spawn(callback, { args: [result] }); } });
    return result;
  }
  endInvoke(result) { return new Wait(() => { if (!result.n.done) return null; if (result.n.failed) throw result.n.failed; return [result.n.value]; }); }

  prepareCall(site, R, virtual) {
    const { args: regs, m } = site, args = new Array(regs.length);
    for (let i = 0; i < regs.length; i++) args[i] = R[regs[i]];
    let target = m;
    if (site.check || virtual) {
      const self = args[0];
      if (self === null) throw this.nothing();
      if (virtual && !(self instanceof Ref) && typeof self !== "number") {
        const t = this.typeOf(self);
        if (site.t === t) target = site.target; else { target = this.virtual(self, m); site.t = t; site.target = target; }
        if (self instanceof Box && target.t.value && target.row) args[0] = new Ref(self.a, 0, target.t);
      }
    }
    if (args[0] instanceof Del && target.name === "Invoke" && !args[0].list && !args[0].work && target.sig.instance) { const del = args[0]; target = del.m; const passed = this.delegated(del, args.slice(1)); if (target.still && target.row) this.begun(target.t); return [target, passed]; }
    return [target, args];
  }

  execute(thread, floor) {
    let { frames } = thread, F = frames[frames.length - 1], { R, pc } = F, { code, refs } = F.body;
    for (;;) {
      try {
        if (thread.raise) { const error = thread.raise; thread.raise = null; throw error; }
        for (;;) {
          switch (code[pc]) {
            case 0: pc += 5; continue;
            case 1: R[code[pc + 1]] = R[code[pc + 2]]; pc += 5; continue;
            case 2: { const v = R[code[pc + 2]]; R[code[pc + 1]] = v instanceof Val ? v.clone() : v; pc += 5; continue; }
            case 3: R[code[pc + 1]] = (R[code[pc + 2]] + R[code[pc + 3]]) | 0; pc += 5; continue;
            case 4: R[code[pc + 1]] = (R[code[pc + 2]] - R[code[pc + 3]]) | 0; pc += 5; continue;
            case 5: R[code[pc + 1]] = Math.imul(R[code[pc + 2]], R[code[pc + 3]]); pc += 5; continue;
            case 6: R[code[pc + 1]] = R[code[pc + 2]] & R[code[pc + 3]]; pc += 5; continue;
            case 7: R[code[pc + 1]] = R[code[pc + 2]] | R[code[pc + 3]]; pc += 5; continue;
            case 8: R[code[pc + 1]] = R[code[pc + 2]] ^ R[code[pc + 3]]; pc += 5; continue;
            case 9: R[code[pc + 1]] = R[code[pc + 2]] << R[code[pc + 3]]; pc += 5; continue;
            case 10: R[code[pc + 1]] = R[code[pc + 2]] >> R[code[pc + 3]]; pc += 5; continue;
            case 11: R[code[pc + 1]] = (R[code[pc + 2]] >>> R[code[pc + 3]]) | 0; pc += 5; continue;
            case 74: R[code[pc + 1]] = ~R[code[pc + 2]]; pc += 5; continue;
            case 75: R[code[pc + 1]] = -R[code[pc + 2]] | 0; pc += 5; continue;
            case 12: R[code[pc + 1]] = BigInt.asIntN(64, R[code[pc + 2]] + R[code[pc + 3]]); pc += 5; continue;
            case 13: R[code[pc + 1]] = BigInt.asIntN(64, R[code[pc + 2]] - R[code[pc + 3]]); pc += 5; continue;
            case 14: R[code[pc + 1]] = BigInt.asIntN(64, R[code[pc + 2]] * R[code[pc + 3]]); pc += 5; continue;
            case 15: R[code[pc + 1]] = R[code[pc + 2]] & R[code[pc + 3]]; pc += 5; continue;
            case 16: R[code[pc + 1]] = R[code[pc + 2]] | R[code[pc + 3]]; pc += 5; continue;
            case 17: R[code[pc + 1]] = R[code[pc + 2]] ^ R[code[pc + 3]]; pc += 5; continue;
            case 18: R[code[pc + 1]] = R[code[pc + 2]] + R[code[pc + 3]]; pc += 5; continue;
            case 19: R[code[pc + 1]] = R[code[pc + 2]] - R[code[pc + 3]]; pc += 5; continue;
            case 20: R[code[pc + 1]] = R[code[pc + 2]] * R[code[pc + 3]]; pc += 5; continue;
            case 21: R[code[pc + 1]] = R[code[pc + 2]] / R[code[pc + 3]]; pc += 5; continue;
            case 22: F.pc = pc; R[code[pc + 1]] = refs[code[pc + 4]](R[code[pc + 2]], R[code[pc + 3]]); pc += 5; continue;
            case 23: F.pc = pc; R[code[pc + 1]] = refs[code[pc + 4]](R[code[pc + 2]]); pc += 5; continue;
            case 73: F.pc = pc; R[code[pc + 1]] = refs[code[pc + 4]](R); pc += 5; continue;
            case 24: R[code[pc + 1]] = R[code[pc + 2]] === R[code[pc + 3]] ? 1 : 0; pc += 5; continue;
            case 25: R[code[pc + 1]] = R[code[pc + 2]] < R[code[pc + 3]] ? 1 : 0; pc += 5; continue;
            case 26: R[code[pc + 1]] = R[code[pc + 2]] > R[code[pc + 3]] ? 1 : 0; pc += 5; continue;
            case 27: R[code[pc + 1]] = R[code[pc + 2]] >>> 0 < R[code[pc + 3]] >>> 0 ? 1 : 0; pc += 5; continue;
            case 28: pc = code[pc + 4]; continue;
            case 29: if (R[code[pc + 2]]) pc = code[pc + 4]; else pc += 5; continue;
            case 30: if (R[code[pc + 2]]) pc += 5; else pc = code[pc + 4]; continue;
            case 31: { const v = R[code[pc + 2]]; if (v === null || v === 0) pc = code[pc + 4]; else pc += 5; continue; }
            case 32: { const v = R[code[pc + 2]]; if (v === null || v === 0) pc += 5; else pc = code[pc + 4]; continue; }
            case 33: if (R[code[pc + 2]] === R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 34: if (R[code[pc + 2]] !== R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 35: if (R[code[pc + 2]] < R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 36: if (R[code[pc + 2]] <= R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 37: if (R[code[pc + 2]] > R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 38: if (R[code[pc + 2]] >= R[code[pc + 3]]) pc = code[pc + 4]; else pc += 5; continue;
            case 39: if (R[code[pc + 2]] >>> 0 < R[code[pc + 3]] >>> 0) pc = code[pc + 4]; else pc += 5; continue;
            case 40: if (R[code[pc + 2]] >>> 0 <= R[code[pc + 3]] >>> 0) pc = code[pc + 4]; else pc += 5; continue;
            case 41: if (R[code[pc + 2]] >>> 0 > R[code[pc + 3]] >>> 0) pc = code[pc + 4]; else pc += 5; continue;
            case 42: if (R[code[pc + 2]] >>> 0 >= R[code[pc + 3]] >>> 0) pc = code[pc + 4]; else pc += 5; continue;
            case 43: pc += 5; if (--this.fuel < 0 && this.refuel(floor === 0 && !thread.nested)) { F.pc = pc; return undefined; } continue;
            case 44: R[code[pc + 1]] = (R[code[pc + 2]] << 24) >> 24; pc += 5; continue;
            case 45: R[code[pc + 1]] = R[code[pc + 2]] & 255; pc += 5; continue;
            case 46: R[code[pc + 1]] = (R[code[pc + 2]] << 16) >> 16; pc += 5; continue;
            case 47: R[code[pc + 1]] = R[code[pc + 2]] & 65535; pc += 5; continue;
            case 48: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); R[code[pc + 1]] = o.f[code[pc + 4]]; pc += 5; continue; }
            case 50: { const o = R[code[pc + 2]]; if (o instanceof Ref) { const held = o.a[o.i]; if (held instanceof Val) { R[code[pc + 1]] = held.f[code[pc + 4]]; pc += 5; continue; } } F.pc = pc; R[code[pc + 1]] = this.fieldLoad(o, refs[code[pc + 3]]); pc += 5; continue; }
            case 49: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); o.f[code[pc + 4]] = R[code[pc + 3]]; pc += 5; continue; }
            case 51: { const o = R[code[pc + 2]]; if (o instanceof Ref) { const held = o.a[o.i]; if (held instanceof Val) { held.f[code[pc + 4]] = R[code[pc + 3]]; pc += 5; continue; } } F.pc = pc; this.fieldStore(o, refs[code[pc + 1]], R[code[pc + 3]]); pc += 5; continue; }
            case 52: R[code[pc + 1]] = refs[code[pc + 4]][code[pc + 3]]; pc += 5; continue;
            case 53: refs[code[pc + 4]][code[pc + 3]] = R[code[pc + 2]]; pc += 5; continue;
            case 54: { const t = refs[code[pc + 4]]; if (!t.started) { F.pc = pc; this.begun(t); } else if (t.broken) throw t.broken; code[pc] = 0; pc += 5; continue; }
            case 55: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); const i = R[code[pc + 3]], { a } = o; if (i < 0 || i >= a.length) throw this.range(); R[code[pc + 1]] = a[i]; pc += 5; continue; }
            case 56: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); const i = R[code[pc + 3]], { a } = o; if (i < 0 || i >= a.length) throw this.range(); const v = a[i]; R[code[pc + 1]] = v instanceof Val ? v.clone() : v; pc += 5; continue; }
            case 57: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); const i = R[code[pc + 3]], { a } = o; if (i < 0 || i >= a.length) throw this.range(); a[i] = R[code[pc + 1]]; pc += 5; continue; }
            case 58: { const o = R[code[pc + 2]]; if (o === null) throw this.nothing(); R[code[pc + 1]] = o.a.length; pc += 5; continue; }
            case 59: { const p = R[code[pc + 2]], t = refs[code[pc + 4]]; if (p instanceof Ref && p.t === t) R[code[pc + 1]] = p.a[p.i]; else { F.pc = pc; R[code[pc + 1]] = this.loadAt(p, t); } pc += 5; continue; }
            case 60: { const p = R[code[pc + 2]], t = refs[code[pc + 4]]; if (p instanceof Ref && p.t === t) p.a[p.i] = R[code[pc + 3]]; else { F.pc = pc; this.put(p, t, R[code[pc + 3]]); } pc += 5; continue; }
            case 61: R[code[pc + 1]] = new Ref(R, code[pc + 2], refs[code[pc + 4]]); pc += 5; continue;
            case 63: case 64: {
              F.pc = pc;
              const site = refs[code[pc + 4]];
              let { m } = site, args = null, body = m.code;
              if (code[pc] === 64 || site.check || !body) {
                [m, args] = this.prepareCall(site, R, code[pc] === 64);
                body = m.code ?? this.prepare(m);
                if (!body) {
                  let r = this.special(m, args);
                  if (r instanceof Wait) {
                    if (floor === 0 && !thread.nested) { const dest = code[pc + 1], at = pc, regs = R, frame = F, { returns } = site; r.until = this.now() + r.milliseconds; r.deliver = (v) => { if (returns.k !== VOID) regs[dest] = this.wrap(v, returns); frame.pc = at + 5; }; thread.wait = r; return undefined; }
                    r = this.pump(r);
                  }
                  if (site.returns.k !== VOID) R[code[pc + 1]] = this.wrap(r, site.returns);
                  pc += 5; continue;
                }
              }
              const next = body.init.slice();
              if (args) for (let i = 0; i < args.length; i++) next[i] = args[i]; else { const regs = site.args; for (let i = 0; i < regs.length; i++) next[i] = R[regs[i]]; }
              if (body.fresh.length) for (let i = 0; i < body.fresh.length; i++) next[body.fresh[i][0]] = this.types.fresh(body.fresh[i][1]);
              F.dest = code[pc + 1];
              if (frames.length > DEEPEST) throw new Halt("crash", "The program called itself too deep");
              if (--this.fuel < 0) this.refuel(false);
              F = new Frame(m, body, next); frames.push(F);
              R = next; code = body.code; refs = body.refs; pc = 0;
              continue;
            }
            case 65: {
              F.pc = pc;
              const site = refs[code[pc + 4]], { m, args: regs, t } = site, dest = code[pc + 1];
              if (!m.row) { R[dest] = this.construct(site, R); pc += 5; continue; }
              const body = m.code ?? this.prepare(m);
              if (!body) { R[dest] = this.construct(site, R); pc += 5; continue; }
              const next = body.init.slice();
              for (let i = 0; i < regs.length; i++) next[i + 1] = R[regs[i]];
              for (let i = 0; i < body.fresh.length; i++) next[body.fresh[i][0]] = this.types.fresh(body.fresh[i][1]);
              if (t.k === VT) { R[dest] = this.types.fresh(t); next[0] = new Ref(R, dest, t); } else { next[0] = R[dest] = this.types.make(t); this.spend(48); }
              F.dest = -1;
              if (frames.length > DEEPEST) throw new Halt("crash", "The program called itself too deep");
              if (--this.fuel < 0) this.refuel(false);
              F = new Frame(m, body, next); frames.push(F);
              R = next; code = body.code; refs = body.refs; pc = 0;
              continue;
            }
            case 66: {
              const from = code[pc + 2], value = from < 0 ? undefined : R[from];
              frames.pop();
              if (frames.length === floor) return value;
              F = frames[frames.length - 1]; R = F.R; code = F.body.code; refs = F.body.refs;
              if (F.dest >= 0 && value !== undefined) R[F.dest] = value;
              pc = F.pc + 5;
              continue;
            }
            case 67: { F.pc = pc; const ex = R[code[pc + 2]]; if (ex === null) throw this.nothing(); if (ex.n && !ex.n.trace) ex.n.trace = this.trace(thread); throw new NetError(ex); }
            case 68: { F.pc = pc; const at = this.lineAt(F.body, pc), held = F.caught?.findLast(([c]) => at >= c.handler && at < c.last); if (!held) throw this.nothing(); throw new NetError(held[1]); }
            case 69: {
              const at = code[pc + 3], to = code[pc + 1], target = code[pc + 4], list = F.body.clauses.filter((c) => c.flags === 2 && at >= c.start && at < c.end && !(to >= c.start && to < c.end));
              if (F.caught?.length) F.caught = F.caught.filter(([c]) => to >= c.handler && to < c.last);
              if (!list.length) { pc = target; continue; }
              (F.conts ??= []).push({ kind: 2, list, at: 0, target, c: list[0] });
              pc = list[0].entry; continue;
            }
            case 70: {
              const cont = F.conts?.pop();
              if (!cont) throw new Halt("crash", "The .NET code is damaged");
              if (cont.kind === 2) { if (++cont.at < cont.list.length) { cont.c = cont.list[cont.at]; F.conts.push(cont); pc = cont.c.entry; } else pc = cont.target; continue; }
              this.unwind(thread, floor, cont.ex, cont.at, cont.next);
              F = frames[frames.length - 1]; ({ R, pc } = F); ({ code, refs } = F.body); continue;
            }
            case 71: {
              const cont = F.conts.pop();
              if (R[code[pc + 2]]) { this.enter(F, cont.c, cont.ex); pc = F.pc; continue; }
              this.unwind(thread, floor, cont.ex, cont.at, cont.next);
              F = frames[frames.length - 1]; ({ R, pc } = F); ({ code, refs } = F.body); continue;
            }
            case 72: { const table = refs[code[pc + 4]], n = R[code[pc + 2]] >>> 0; pc = n < table.length ? table[n] : pc + 5; continue; }
            default: throw new Halt("crash", `The code of ${F.m.called} is damaged`);
          }
        }
      } catch (error) {
        this.thread = thread;
        if (frames.length <= floor) throw error;
        F.pc = pc;
        const ex = this.thrown(error);
        if (ex?.n && ex.n.trace === null) ex.n.trace = this.trace(thread);
        this.unwind(thread, floor, ex, this.lineAt(F.body, pc));
        F = frames[frames.length - 1]; ({ R, pc } = F); ({ code, refs } = F.body);
      }
    }
  }

  construct(site, R) {
    const { m, args: regs, t } = site, args = new Array(regs.length);
    for (let i = 0; i < regs.length; i++) args[i] = R[regs[i]];
    return this.create(m, t, args);
  }
  create(m, t, args) {
    if (args.length === 2 && args[1] instanceof Fn) return new Del(t, args[0], args[1].m);
    if (t.row && t.row.flags & 0x1000) { const made = this.fallback.imported(this, t); if (made) return made; }
    if (t.row) { const made = t.k === VT ? this.types.fresh(t) : this.types.make(t), hold = [made]; this.begun(t); this.invoke(m, [t.k === VT ? new Ref(hold, 0, t) : made, ...args]); return hold[0]; }
    if (t.shape === "array") return this.makeRanked(t, args);
    this.m = m;
    m.maker ??= this.look(t, ".new", m.sig);
    if (m.maker) { const made = m.maker(this, ...args); return made instanceof Wait ? this.pump(made) : made; }
    if (t.value) { if (t.k === VT && this.look(t, ".ctor", m.sig)) { const made = this.types.fresh(t); this.look(t, ".ctor", m.sig)(this, made, ...args); return made; } const blank = this.fallback?.blank(this, t); if (blank) return blank; throw this.stop(`${t.name}..ctor`); }
    const made = new Obj(t, []);
    this.spend(64);
    this.callNative(m, [made, ...args]);
    return made;
  }
}
export { N, R8 };
