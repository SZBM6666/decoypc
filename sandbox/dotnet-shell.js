import { Com } from "./com-object.js";
import { makeVm } from "./dotnet.js";
import { fallback } from "./dotnet-windows.js";
import { lateCall, lateGet, lateSet, loadBytes, reflectCall } from "./dotnet-reflect.js";
import { Arr, Box, Del, NetError, Obj as NetObj } from "./dotnet-types.js";
import { Thread } from "./dotnet-vm.js";
import { Moment, Period, enumText, plainDate } from "./dotnet-core.js";
import { Block, Char, List, Obj, PsError, Span, TypeRef, Word, isList, items, str } from "./powershell-values.js";
import { Halt } from "./shells.js";
import { parsePe } from "../core/pe.js";

const TYPE = "System.RuntimeType";
const bare = (key) => key.replace(/[(/].*$/, "");

class Foreign extends Com {
  constructor(bridge, v, t = null) {
    const { vm } = bridge, type = t ?? vm.typeOf(v);
    super(type.name, {});
    this.bridge = bridge; this.net = v; this.type = type; this.foreign = true; this.still = v === null;
    this.members = { get: (key) => this.find(key), has: (key) => Boolean(this.find(key)), set: () => undefined, values: () => [] };
  }
  find(name) {
    const key = name.toLowerCase(), held = this.bridge.names(this.type), kind = held.get(key);
    if (kind === undefined) return undefined;
    if (kind.call) return { name: kind.name, call: true };
    return { name: kind.name, get: () => this.bridge.read(this, kind.name), set: (v) => this.bridge.write(this, kind.name, v) };
  }
  has(name) { return Boolean(this.find(name)); }
  get(name, args = []) { const found = this.find(name); return found && !found.call ? found.get() : this.bridge.run(this, found?.name ?? name, args); }
  set(name, value) { this.bridge.write(this, this.find(name)?.name ?? name, value); }
  toString() { return this.net === null ? this.type.name : this.bridge.guard("ToString", () => this.bridge.vm.text(this.net)); }
}

class Bridge {
  constructor(session, e) {
    this.session = session; this.e = e;
    this.vm = session.net ?? makeVm(session);
    session.net ??= this.vm;
    if (!this.vm.program) this.vm.types.pointer = 8;
    this.lists = new Map();
    session.later.push(() => this.rest());
  }
  rest() {
    const { vm } = this, main = { get done() { return true; } };
    if (vm.threads.some((t) => !t.done && !t.background)) return vm.run(main);
    return undefined;
  }
  guard(name, work) {
    const { vm } = this, before = vm.thread;
    vm.thread ??= new Thread("shell");
    try { return work(); } catch (error) {
      if (error instanceof NetError) {
        let inside = error.value; while (inside?.n?.inner) inside = inside.n.inner;
        throw new PsError(`Exception calling "${name}": "${vm.message(inside)}"`, { kind: vm.typeOf(inside).name });
      }
      if (error instanceof Halt && error.reason === "quiet") throw new Halt("exit", "exit");
      throw error;
    } finally { vm.thread = before; }
  }
  names(t) {
    const old = this.lists.get(t);
    if (old) return old;
    const made = new Map(), { types } = this.vm, put = (name, call) => { const key = name.toLowerCase(); if (!made.has(key) || (call && !made.get(key).call && !made.get(key).own)) made.set(key, { name, call, own: !call }); };
    for (let at = t; at; at = types.base(at)) {
      if (at.row) { types.layout(at); for (const f of at.own ?? []) put(f.name, false); for (const m of types.methods(at)) { const got = /^[gs]et_(.+)$/.exec(m.name); if (got) put(got[1], false); else if (m.name !== ".ctor" && m.name !== ".cctor") put(m.name, true); } } else for (const raw of Object.keys(at.lib?.m ?? {})) { const name = bare(raw), got = /^[gs]et_(.+)$/.exec(name); if (got) put(got[1], false); else if (!name.startsWith(".")) put(name, true); }
      if (!at.row) for (const face of types.faces(at)) for (const raw of Object.keys(face.lib?.m ?? {})) { const name = bare(raw), got = /^[gs]et_(.+)$/.exec(name); if (got) put(got[1], false); }
    }
    this.lists.set(t, made);
    return made;
  }
  into(v, t = null) {
    const { vm } = this, { types } = vm, small = (code) => vm.box(v, types.basic(code));
    if (v === null || v === undefined) return null;
    if (v instanceof Foreign) return v.net;
    if (v instanceof TypeRef) { const own = this.type(v.name); if (own) return vm.typeObject(own); const name = /^[\w.]+$/.test(v.toString()) ? v.toString() : "System.Object"; return vm.typeObject(types.exists(name) ? types.get(name) : types.basic(28)); }
    if (typeof v === "string") return v;
    if (v instanceof Char) return vm.box(String(v).charCodeAt(0), types.basic(3));
    if (v instanceof Word) return typeof v.n === "number" ? vm.box(v.n, types.basic(8)) : String(v);
    if (typeof v === "boolean") return vm.box(v ? 1 : 0, types.basic(2));
    if (typeof v === "bigint") return small(10);
    if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) < 2147483648 ? small(8) : Number.isSafeInteger(v) ? vm.box(BigInt(v), types.basic(10)) : small(13);
    if (v instanceof Uint8Array) return vm.bytes(v);
    if (v instanceof Block) { if (!t || !types.derives(t, "System.Delegate")) return vm.native("System.Object", {}); return vm.delegate(t, (...a) => this.into(this.e.callBlock(v, a.map((x) => this.from(x))))); }
    if (isList(v) || v instanceof List) { const all = items(v).map((x) => this.into(x)); vm.spend(all.length * 8); const elem = all.length && all.every((x) => typeof x === "string") ? types.basic(14) : types.basic(28); return vm.list(all, types.array(elem)); }
    if (v instanceof Obj || v instanceof Com) return vm.native("System.Object", {});
    return String(v);
  }
  from(v, t = null) {
    const { vm } = this;
    if (v === null || v === undefined) return null;
    if (v instanceof Box) { t = v.t; v = v.v; }
    if (t?.enum && (typeof v === "number" || typeof v === "bigint")) return new Word(t.name, enumText(vm, t, v), Number(v));
    if (typeof v === "string") return v;
    if (typeof v === "boolean") return v;
    if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v;
    if (typeof v === "number") return t?.code === 2 ? v !== 0 : t?.code === 3 ? new Char(String.fromCharCode(v)) : t?.code === 9 ? v >>> 0 : v;
    if (v instanceof Moment) return plainDate(v);
    if (v instanceof Period) return new Span(Number(v.ticks) / 10000);
    if (v instanceof Arr) { if (v.t.elem.code === 5) return v.a; vm.spend(v.a.length * 8); return Array.from(v.a, (x) => this.from(x, v.t.elem)); }
    if (v instanceof NetObj && v.t.name === TYPE && v.n?.row) { const made = new TypeRef(v.n.name); made.net = v.n; return made; }
    return new Foreign(this, v, t && vm.typeOf(v) === undefined ? t : null);
  }
  fit(v, t) {
    const { vm } = this;
    if (t.shape === "array" && v instanceof Arr && v.t.elem !== t.elem) { const all = Array.from(v.a, (x) => (t.elem.value ? vm.raw(this.convert(x, t.elem)) : this.fit(x, t.elem))), Store = vm.types.store(t.elem); return new Arr(vm.types.array(t.elem), Store ? Store.from(all) : all); }
    if (t.shape === "array" && t.elem.code === 5 && Array.isArray(v)) return vm.bytes(Uint8Array.from(v));
    if (t.value && v !== null) return this.convert(v, t);
    if (t.code === 14 && v !== null && typeof v !== "string") return vm.text(v);
    return v;
  }
  convert(v, t) { const { vm } = this; if (v instanceof Box && v.t === t) return v; try { return vm.box(fallback.convert(vm, v, t), t); } catch (error) { if (error instanceof NetError || error instanceof Halt) throw error; return v; } }
  named(t, name) { const key = name.toLowerCase(), out = []; for (let at = t; at?.row; at = this.vm.types.base(at)) for (const m of this.vm.types.methods(at)) if (m.name.toLowerCase() === key) out.push(m); return out; }
  whole(t) { for (let at = t; at; at = this.vm.types.base(at)) if (!at.row && !at.lib) return false; return true; }
  pick(list, count) { return list.filter((m) => m.sig.params.length === count); }
  score(m, args) { let n = 0; m.sig.params.forEach((p, i) => { const v = args[i]; if (v === null || v === undefined ? !p.value : this.vm.is(v, p)) n += 2; else if (p.shape === "array" ? v instanceof Arr : !(v instanceof Arr)) n += 1; }); return n; }
  run(self, name, given) {
    const { vm } = this;
    return this.guard(name, () => {
      const args = given.map((v) => this.into(v));
      if (self.net?.n?.m && /^Invoke$/i.test(name)) {
        const { m } = self.net.n, making = m.name === ".ctor", target = making || args.length < 2 ? null : args[0], list = args.at(-1), wanted = m.sig.params;
        const all = list === null || list === undefined ? [] : list instanceof Arr ? Array.from(list.a) : [list];
        if (list instanceof Arr && all.length !== wanted.length && wanted.length === 1 && wanted[0].shape === "array") all.splice(0, all.length, list);
        return this.from(reflectCall(vm, self.net, target, vm.list(all.map((v, i) => (wanted[i] ? this.fit(v, wanted[i]) : v)), vm.types.array(vm.types.basic(28)))));
      }
      const own = this.pick(this.named(self.type, name), args.length).filter((m) => !self.still || m.still).sort((a, b) => this.score(b, args) - this.score(a, args))[0];
      if (!own && self.type.row && !this.names(self.type).has(name.toLowerCase()) && this.whole(self.type)) throw new PsError(`Method invocation failed because [${self.type.name}] does not contain a method named '${name}'.`);
      const ready = own ? args.map((v, i) => { const p = own.sig.params[i]; return given[i] instanceof Block ? this.into(given[i], p) : this.fit(v, p); }) : args;
      return this.from(lateCall(vm, self.net, self.type, name, ready));
    });
  }
  read(self, name) { return this.guard(name, () => this.from(lateGet(this.vm, self.net, self.type, name))); }
  write(self, name, v) { this.guard(name, () => lateSet(this.vm, self.net, self.type, name, [this.into(v)])); }
  type(name) {
    const key = String(name).toLowerCase();
    for (const mod of this.vm.assemblies) { mod.byKey ??= new Map(Array.from({ length: mod.md.count[2] - 1 }, (_, i) => mod.def(i + 2)).map((t) => [t.name.toLowerCase(), t])); const found = mod.byKey.get(key); if (found) return found; }
    return null;
  }
  typed(ref) { const t = ref.net ?? this.type(ref.name); return t ? new Foreign(this, this.vm.typeObject(t)) : null; }
  still(t) { return new Foreign(this, null, t); }
  create(t, given) {
    return this.guard(".ctor", () => {
      const args = given.map((v) => this.into(v)), own = this.pick(this.vm.types.methods(t).filter((m) => m.name === ".ctor"), args.length).sort((a, b) => this.score(b, args) - this.score(a, args))[0];
      if (!own) return this.from(this.vm.activate(t, args));
      return this.from(lateCall(this.vm, null, t, ".ctor", args.map((v, i) => this.fit(v, own.sig.params[i]))));
    });
  }
  load(bytes, how) {
    if (!parsePe(bytes)?.isDotNet) return null;
    const { vm } = this, made = this.guard("Load", () => loadBytes(vm, bytes.slice(), how));
    if (!made?.n?.mod) return null;
    vm.program ??= made.n.mod;
    return new Foreign(this, made);
  }
}

export const hostDotNet = (session, e) => (session.bridge ??= new Bridge(session, e));
