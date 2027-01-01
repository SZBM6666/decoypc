import { Arr, Box, Del, Obj, Ref } from "./dotnet-types.js";
import { doneTask } from "./dotnet-threads.js";
import { LIBRARY, Period, equal, format, inherit, lib, show, sorter } from "./dotnet-core.js";

const G = "System.Collections.Generic.", C = "System.Collections.", R = "System.Runtime.CompilerServices.", I = "System.Runtime.InteropServices.", Y = "System.Collections.Immutable.";
const LIST = LIBRARY.get(`${G}List\`1`), DICT = LIBRARY.get(`${G}Dictionary\`2`), SET = LIBRARY.get(`${G}HashSet\`1`);
const many = (vm, v) => (v === null || v === undefined ? [] : [...vm.each(v)]);
const made = (vm, name, targs, n) => vm.native(name, n, null, targs);

const copies = {
  list: (n) => ({ ...n, items: n.items.slice() }),
  dict: (n) => ({ ...n, map: new Map([...n.map].map(([k, p]) => [k, p.slice()])), same: undefined }),
  set: (n) => ({ ...n, set: new Map(n.set), same: undefined }),
};
const sized = (n) => (n.items?.length ?? n.map?.size ?? n.set?.size ?? 0);
const again = (kind, m, name) => (vm, self, ...a) => { const next = new Obj(self?.t ?? vm.m.t, []); next.n = self?.n ? copies[kind](self.n) : { items: [] }; vm.spend(sized(next.n) * 8); m[name](vm, next, ...a); return next; };
const renew = (kind, m, names) => Object.fromEntries(names.filter((n) => m[n]).map((n) => [n, again(kind, m, n)]));
const GROW = ["Add", "AddRange", "Insert", "InsertRange", "Remove", "RemoveAt", "RemoveRange", "RemoveAll", "Clear", "Sort", "Reverse"];
const builder = (vm, name, t, n) => made(vm, `${name}+Builder`, t.args, n);
const itemized = { ...LIST.m, ...renew("list", LIST.m, GROW), SetItem: again("list", LIST.m, "set_Item"), Replace: (vm, l, a, b) => { const next = again("list", LIST.m, "Reverse")(vm, l, 0, 0), at = next.n.items.findIndex((x) => equal(vm, x, a)); if (at >= 0) next.n.items[at] = b; return next; } };

for (const name of ["ImmutableArray`1", "ImmutableList`1"]) {
  const full = Y + name, isValue = name.startsWith("ImmutableArray");
  const self = (fn) => (vm, l, ...a) => { if (!l) throw vm.fault("System.NullReferenceException", "Object reference not set to an instance of an object."); return fn(vm, l, ...a); };
  const m = Object.fromEntries(Object.entries(itemized).filter(([k]) => k !== ".ctor").map(([k, fn]) => [k, self(fn)]));
  lib(full, { ...(isValue ? { base: "System.ValueType", value: true, zero: () => null } : {}), faces: LIST.faces, statics: (vm, t) => ({ Empty: made(vm, full, t.args, { items: [] }) }), m: {
    ...m, get_Length: (vm, l) => (l ? l.n.items.length : 0), get_IsEmpty: (vm, l) => !l?.n.items.length, get_IsDefault: (vm, l) => !l, get_IsDefaultOrEmpty: (vm, l) => !l?.n.items.length, op_Equality: (vm, a, b) => a === b || a?.n.items === b?.n.items, op_Inequality: (vm, a, b) => !(a === b || a?.n.items === b?.n.items), "Equals/1": (vm, a, b) => a === b || Boolean(a && a?.n.items === (b?.v ?? b)?.n?.items),
    ToBuilder: (vm, l) => builder(vm, full, l.t, copies.list(l.n)), AsSpan: self((vm, l) => { const a = LIST.m.ToArray(vm, l), s = new Obj(vm.types.native("System.ReadOnlySpan`1", [a.t.elem]), []); s.n = { a, from: 0, n: a.a.length }; return s; }), OfType: undefined, CastUp: (vm, l) => l, get_Item: self(LIST.m.get_Item), ItemRef: self((vm, l, i) => new Ref(l.n.items, i, l.t.args[0])),
  } });
  lib(`${full}+Builder`, { faces: LIST.faces, m: { ...LIST.m, ToImmutable: (vm, l) => made(vm, full, l.t.args, copies.list(l.n)), MoveToImmutable: (vm, l) => made(vm, full, l.t.args, copies.list(l.n)), DrainToImmutable: (vm, l) => { const next = made(vm, full, l.t.args, copies.list(l.n)); l.n.items = []; return next; }, set_Count: (vm, l, n) => { l.n.items.length = Math.min(n, l.n.items.length); while (l.n.items.length < n) { vm.spend(8); l.n.items.push(vm.types.zero(l.t.args[0])); } }, AddRange: (vm, l, src, n) => { const all = many(vm, src); LIST.m.AddRange(vm, l, vm.list(typeof n === "number" ? all.slice(0, n) : all, vm.types.array(l.t.args[0]))); } } });
  lib(`${full}+Enumerator`, { value: true, m: LIBRARY.get(`${G}List\`1+Enumerator`).m });
  const of = (vm, items) => { vm.spend(items.length * 8); return made(vm, full, [vm.m.margs.at(-1)], { items }); };
  const plain = full.replace("`1", "");
  const isMany = (vm, i) => { const t = vm.m.sig.params[i]; return Boolean(t && (t.elem || t.args)); };
  lib(plain, { m: {
    Create: (vm, ...a) => (a.length === 1 && isMany(vm, 0) && a[0] && (a[0] instanceof Arr || a[0].n) ? of(vm, many(vm, spread(vm, a[0]))) : a.length === 3 && isMany(vm, 0) && typeof a[1] === "number" ? of(vm, many(vm, a[0]).slice(a[1], a[1] + a[2])) : of(vm, a)),
    CreateRange: (vm, src, f) => of(vm, f instanceof Del ? many(vm, src).map((v) => vm.call(f, v)) : many(vm, src)), CreateBuilder: (vm) => builder(vm, full, { args: vm.m.margs }, { items: [] }), [`To${plain.slice(Y.length)}`]: (vm, src) => of(vm, many(vm, spread(vm, src))),
  } });
}
function spread(vm, v) { return v instanceof Obj && v.n && "from" in v.n && "a" in v.n ? (v.n.a ? new Arr(v.n.a.t, v.n.a.a.slice(v.n.from, v.n.from + v.n.n)) : null) : v; }

for (const [name, sorted] of [["ImmutableDictionary`2", false], ["ImmutableSortedDictionary`2", true]]) {
  const full = Y + name, plain = full.replace("`2", ""), fresh = (vm, how = null) => ({ map: new Map(), how: sorted ? null : how, by: sorted ? how : null, sorted });
  const without = (vm, d, keys) => { const next = made(vm, full, d.t.args, copies.dict(d.n)); for (const k of many(vm, keys)) DICT.m.Remove(vm, next, k); return next; };
  const plus = (vm, d, src) => { const next = made(vm, full, d.t.args, copies.dict(d.n)); for (const p of many(vm, src)) DICT.m.set_Item(vm, next, p.key, p.value); return next; };
  lib(full, { faces: DICT.faces, statics: (vm, t) => ({ Empty: made(vm, full, t.args, fresh(vm)) }), m: { ...DICT.m, Add: again("dict", DICT.m, "Add"), SetItem: again("dict", DICT.m, "set_Item"), Remove: again("dict", DICT.m, "Remove"), Clear: again("dict", DICT.m, "Clear"), AddRange: plus, SetItems: plus, RemoveRange: without, WithComparers: (vm, d, how) => plus(vm, made(vm, full, d.t.args, fresh(vm, how ?? null)), d), get_IsEmpty: (vm, d) => !d.n.map.size, get_KeyComparer: (vm, d) => d.n.how, ToBuilder: (vm, d) => builder(vm, full, d.t, copies.dict(d.n)) } });
  lib(`${full}+Builder`, { faces: DICT.faces, m: { ...DICT.m, AddRange: (vm, d, src) => { for (const p of many(vm, src)) DICT.m.set_Item(vm, d, p.key, p.value); }, ToImmutable: (vm, d) => made(vm, full, d.t.args, copies.dict(d.n)), GetValueOrDefault: (vm, d, k, v) => { const ref = new Ref([null], 0, d.t.args[1]); return DICT.m.TryGetValue(vm, d, k, ref) ? ref.get() : v ?? vm.types.zero(d.t.args[1]); } } });
  lib(`${full}+Enumerator`, { value: true, m: LIBRARY.get(`${G}Dictionary\`2+Enumerator`).m });
  const how = (a) => a.find((v) => v instanceof Obj && !(v instanceof Del) && !v.n?.map && !v.n?.items) ?? null;
  const gather = (vm, src, ...a) => {
    const work = a.filter((v) => v instanceof Del), { margs } = vm.m, targs = work.length ? (vm.m.sig.returns.args ?? margs.slice(-2)) : margs, next = made(vm, full, targs, fresh(vm, how(a)));
    for (const v of many(vm, src)) { if (work.length) DICT.m.set_Item(vm, next, vm.call(work[0], v), work[1] ? vm.call(work[1], v) : v); else DICT.m.set_Item(vm, next, v.key, v.value); }
    return next;
  };
  lib(plain, { m: { Create: (vm, ...a) => made(vm, full, vm.m.margs, fresh(vm, how(a))), CreateBuilder: (vm, ...a) => builder(vm, full, { args: vm.m.margs }, fresh(vm, how(a))), CreateRange: (vm, ...a) => gather(vm, a.find((v) => v?.n && (v.n.map || v.n.items || v.n.make)) ?? a.at(-1), ...a), [`To${plain.slice(Y.length)}`]: gather, GetValueOrDefault: (vm, d, k, v) => { const ref = new Ref([null], 0, d.t.args[1]); return DICT.m.TryGetValue(vm, d, k, ref) ? ref.get() : v ?? vm.types.zero(d.t.args[1]); }, Contains: (vm, d, k) => DICT.m.ContainsKey(vm, d, k) } });
}
for (const [name, sorted] of [["ImmutableHashSet`1", false], ["ImmutableSortedSet`1", true]]) {
  const full = Y + name, plain = full.replace("`1", ""), fresh = (how = null) => ({ set: new Map(), how: sorted ? null : how, sorted });
  const joined = (vm, s, src) => { const next = made(vm, full, s.t.args, copies.set(s.n)); for (const v of many(vm, src)) SET.m.Add(vm, next, v); return next; };
  lib(full, { faces: SET.faces, statics: (vm, t) => ({ Empty: made(vm, full, t.args, fresh()) }), m: { ...SET.m, ...renew("set", SET.m, ["Add", "Remove", "Clear"]), Union: joined, Except: (vm, s, src) => { const next = made(vm, full, s.t.args, copies.set(s.n)); for (const v of many(vm, src)) SET.m.Remove(vm, next, v); return next; }, Intersect: (vm, s, src) => { const next = made(vm, full, s.t.args, { ...s.n, set: new Map(), same: undefined }); for (const v of many(vm, src)) if (SET.m.Contains(vm, s, v)) SET.m.Add(vm, next, v); return next; }, WithComparer: (vm, s, how) => joined(vm, made(vm, full, s.t.args, fresh(how)), s), get_IsEmpty: (vm, s) => !s.n.set.size, ToBuilder: (vm, s) => builder(vm, full, s.t, copies.set(s.n)) } });
  lib(`${full}+Builder`, { faces: SET.faces, m: { ...SET.m, ToImmutable: (vm, s) => made(vm, full, s.t.args, copies.set(s.n)) } });
  lib(`${full}+Enumerator`, { value: true, m: LIBRARY.get(`${G}HashSet\`1+Enumerator`).m });
  const isHow = (v) => v instanceof Obj && !v.n?.items && !v.n?.set && !v.n?.map && !v.n?.make;
  const build = (vm, ...a) => { const next = made(vm, full, [vm.m.margs.at(-1)], fresh(a.find((v, i) => isHow(v) && /Comparer/.test(vm.m.sig.params[i]?.name ?? "")) ?? null)); a.forEach((v, i) => { const t = vm.m.sig.params[i]; if (/Comparer/.test(t?.name ?? "")) return; if (t?.elem || t?.args) for (const x of many(vm, spread(vm, v))) SET.m.Add(vm, next, x); else SET.m.Add(vm, next, v); }); return next; };
  lib(plain, { m: { Create: build, CreateRange: build, CreateBuilder: (vm, how) => builder(vm, full, { args: vm.m.margs }, fresh(how)), [`To${plain.slice(Y.length)}`]: build } });
}
lib(`${Y}ImmutableInterlocked`, { m: { InterlockedCompareExchange: (vm, ref, v, old) => { const was = ref.get(); if (was === old || was?.n?.items === old?.n?.items) ref.set(v); return was; }, InterlockedExchange: (vm, ref, v) => { const was = ref.get(); ref.set(v); return was; }, InterlockedInitialize: (vm, ref, v) => { if (ref.get()) return false; ref.set(v); return true; }, Update: (vm, ref, f, x) => { const was = ref.get(), next = vm.call(f, was, x); ref.set(next); return was !== next; }, GetOrAdd: (vm, ref, k, v, x) => { const d = ref.get(), out = new Ref([null], 0, d.t.args[1]); if (DICT.m.TryGetValue(vm, d, k, out)) return out.get(); const value = v instanceof Del ? (vm.m.sig.params.length === 4 ? vm.call(v, k, x) : vm.call(v, k)) : v; ref.set(again("dict", DICT.m, "set_Item")(vm, d, k, value)); return value; }, TryAdd: (vm, ref, k, v) => { const d = ref.get(); if (DICT.m.ContainsKey(vm, d, k)) return false; ref.set(again("dict", DICT.m, "set_Item")(vm, d, k, v)); return true; }, TryRemove: (vm, ref, k, out) => { const d = ref.get(), had = DICT.m.TryGetValue(vm, d, k, out); if (had) ref.set(again("dict", DICT.m, "Remove")(vm, d, k)); return had; } } });

const refuse = (vm, kind, text) => vm.fault(`System.${kind}`, text);
lib("System.ArgumentNullException", { m: { ThrowIfNull: (vm, v, name) => { if (v === null || v === 0) throw refuse(vm, "ArgumentNullException", `Value cannot be null.${name ? `\r\nParameter name: ${name}` : ""}`); } } });
const empty = (blank) => (vm, v, name) => { if (v === null) throw refuse(vm, "ArgumentNullException", `Value cannot be null.${name ? `\r\nParameter name: ${name}` : ""}`); if (blank ? !v.trim() : !v) throw refuse(vm, "ArgumentException", `The value cannot be an empty string.${name ? ` (Parameter '${name}')` : ""}`); };
lib("System.ArgumentException", { m: { ThrowIfNullOrEmpty: empty(false), ThrowIfNullOrWhiteSpace: empty(true) } });
const bound = (bad) => (vm, v, ...r) => { const two = r.length > 1, name = r.at(-1); if (bad(v, two ? r[0] : 0)) throw refuse(vm, "ArgumentOutOfRangeException", `${typeof name === "string" ? name : "value"} is out of range.`); };
lib("System.ArgumentOutOfRangeException", { m: { ThrowIfNegative: bound((v) => v < 0), ThrowIfZero: bound((v) => v == 0), ThrowIfNegativeOrZero: bound((v) => v <= 0), ThrowIfGreaterThan: bound((v, w) => v > w), ThrowIfGreaterThanOrEqual: bound((v, w) => v >= w), ThrowIfLessThan: bound((v, w) => v < w), ThrowIfLessThanOrEqual: bound((v, w) => v <= w), ThrowIfEqual: bound((v, w) => v === w), ThrowIfNotEqual: bound((v, w) => v !== w) } });
lib("System.ObjectDisposedException", { m: { ThrowIf: (vm, on) => { if (on) throw refuse(vm, "ObjectDisposedException", "Cannot access a disposed object."); } } });
lib("System.OperatingSystem", { m: { IsWindows: () => true, IsOSPlatform: (vm, s) => /^windows$/i.test(s ?? ""), IsLinux: () => false, IsMacOS: () => false, IsAndroid: () => false, IsIOS: () => false, IsBrowser: () => false, IsFreeBSD: () => false, IsWasi: () => false, IsTvOS: () => false, IsWatchOS: () => false, IsMacCatalyst: () => false, IsWindowsVersionAtLeast: (vm, a, b = 0, c = 0) => a < 10 || (a === 10 && !b && c <= 26200), IsOSPlatformVersionAtLeast: (vm, s, a = 0) => /^windows$/i.test(s ?? "") && a <= 10 } });
lib("System.Threading.Timeout", { statics: () => ({ Infinite: -1, InfiniteTimeSpan: new Period(-10000n) }) });
lib("System.Nullable", { m: { GetUnderlyingType: (vm, t) => (t?.n?.name?.startsWith("System.Nullable`1") && t.n.args ? vm.typeObject(t.n.args[0]) : null) } });

const written = (vm, v, t, how, wide) => { let s = v === null || v === undefined ? "" : v instanceof Obj && v.n && "from" in v.n ? String.fromCharCode(...many(vm, spread(vm, v))) : how ? format(vm, `{0:${how}}`, [t?.value && !(v instanceof Box) ? vm.box(v, t) : v]) : show(vm, v, t); if (wide) s = wide < 0 ? s.padEnd(Math.min(-wide, 10000)) : s.padStart(Math.min(wide, 10000)); vm.spend(s.length * 2); return s; };
const HANDLER = {
  AppendLiteral: (vm, h, s) => { h.n.put(s ?? ""); return true; },
  AppendFormatted: (vm, h, v, ...r) => { const t = vm.m.margs?.[0] ?? vm.m.sig.params[0]; h.n.put(written(vm, v, t, r.find((x) => typeof x === "string") ?? null, r.find((x) => typeof x === "number") ?? 0)); return true; },
};
const collector = (vm, target) => { const n = { s: "" }; n.put = target ?? ((s) => { n.s += s; }); return n; };
lib(`${R}DefaultInterpolatedStringHandler`, { base: "System.ValueType", value: true, m: { ".new": (vm) => made(vm, `${R}DefaultInterpolatedStringHandler`, null, collector(vm)), ...HANDLER, ToStringAndClear: (vm, h) => { const { s } = h.n; h.n.s = ""; return s; }, ToString: (vm, h) => h.n.s, Clear: (vm, h) => { h.n.s = ""; } } });
lib("System.Text.StringBuilder+AppendInterpolatedStringHandler", { base: "System.ValueType", value: true, m: { ".new": (vm, a, b, sb) => made(vm, "System.Text.StringBuilder+AppendInterpolatedStringHandler", null, collector(vm, (s) => vm.send(sb, "Append", s))), ...HANDLER } });
const ownBuilder = LIBRARY.get("System.Text.StringBuilder").m;
for (const name of ["Append", "AppendLine"]) {
  const plain = ownBuilder[name], isHandler = (v) => v instanceof Obj && v.n?.put;
  if (plain) ownBuilder[name] = (vm, sb, ...a) => { if (!a.some((v) => isHandler(v instanceof Ref ? v.get() : v))) return plain(vm, sb, ...a); if (name === "AppendLine") vm.send(sb, "Append", "\r\n"); return sb; };
}
const ownString = LIBRARY.get("System.String").m;
ownString.Create ??= (vm, ...a) => { const h = a.map((v) => (v instanceof Ref ? v.get() : v)).find((v) => v?.n?.put); if (h) return h.n.s; const [n, state, work] = a; if (typeof n !== "number" || !(work instanceof Del)) throw vm.stop("System.String.Create"); vm.spend(n * 2); const chars = new Arr(vm.types.array(vm.types.basic(3)), new Uint16Array(n)), s = made(vm, "System.Span`1", [vm.types.basic(3)], { a: chars, from: 0, n }); vm.call(work, s, state); return Array.from(chars.a, (c) => String.fromCharCode(c)).join(""); };

const view = (vm, o) => (o?.n && "from" in o.n ? o.n : o instanceof Arr ? { a: o, from: 0, n: o.a.length } : { a: null, from: 0, n: 0 });
const cells = (vm, o) => { const v = view(vm, o); return v.a ? Array.from(v.a.a.slice(v.from, v.from + v.n)) : []; };
const span = (vm, name, a, from, n, t) => made(vm, `System.${name}\`1`, [t], { a, from, n });
const pinned = (vm, o) => { const v = view(vm, o), t = o?.t.args?.[0] ?? vm.m.t.args?.[0] ?? vm.m.margs?.[0]; return v.a && v.n ? new Ref(v.a.a, v.from, t) : new Ref([vm.types.zero(t)], 0, t); };
for (const name of ["Span", "ReadOnlySpan"]) lib(`System.${name}\`1`, { m: { GetPinnableReference: pinned, TryCopyTo: (vm, o, to) => { const s = view(vm, o), d = view(vm, to); if (s.n > d.n) return false; cells(vm, o).forEach((v, i) => { d.a.a[d.from + i] = v; }); return true; }, op_Equality: (vm, a, b) => { const x = view(vm, a), y = view(vm, b); return x.n === y.n && x.a === y.a && x.from === y.from; }, GetEnumerator: (vm, o) => { const v = view(vm, o), t = o?.t.args?.[0] ?? vm.m.t.args?.[0]; return Object.assign(vm.walker(cells(vm, o).map((_, i) => v.from + i), t), { over: v.a }); } } });
for (const name of ["Span", "ReadOnlySpan"]) lib(`System.${name}\`1+Enumerator`, { value: true, m: { ...LIBRARY.get(`${G}List\`1+Enumerator`).m, get_Current: (vm, w) => new Ref(w.over?.a ?? [w.now], w.over ? w.now : 0, w.elem ?? vm.m.t.args?.[0]) } });
lib(`${I}MemoryMarshal`, { m: { GetReference: pinned, GetArrayDataReference: (vm, a) => new Ref(a.a, 0, a.t.elem), CreateReadOnlySpan: (vm, r, n) => span(vm, "ReadOnlySpan", new Arr(vm.types.array(vm.m.margs[0]), r.a), r.i, n, vm.m.margs[0]), CreateSpan: (vm, r, n) => span(vm, "Span", new Arr(vm.types.array(vm.m.margs[0]), r.a), r.i, n, vm.m.margs[0]) } });
lib(`${I}CollectionsMarshal`, { m: { AsSpan: (vm, l) => span(vm, "Span", new Arr(vm.types.array(l.t.args[0]), l.n.items), 0, l.n.items.length, l.t.args[0]), SetCount: (vm, l, n) => { vm.spend(n * 8); while (l.n.items.length < n) l.n.items.push(vm.types.zero(l.t.args[0])); l.n.items.length = n; } } });
export function inlineCells(vm, m, args) {
  const [buffer, count] = args, held = buffer.a[buffer.i], t = m.margs[1], want = Math.max(64, count ?? 0);
  if (!held.cells || held.cells.a.length < count) { const made0 = vm.types.makeArray(t, want); held.cells?.a.forEach((v, i) => { made0.a[i] = v; }); held.cells = made0; }
  if (m.name.includes("Element")) return new Ref(held.cells.a, count ?? 0, t);
  return span(vm, m.name.includes("ReadOnly") ? "ReadOnlySpan" : "Span", held.cells, 0, count, t);
}
const pieces = (vm, o, marks, any) => { const all = cells(vm, o), out = []; let from = 0; const size = any ? 1 : marks.length; for (let i = 0; i + size <= all.length; i++) if (size && (any ? marks.includes(all[i]) : marks.every((v, j) => all[i + j] === v))) { out.push([from, i]); from = i + size; i += size - 1; } out.push([from, all.length]); return out; };
const edge = (vm, v) => vm.native("System.Index", { v, end: false }), between = (vm, [a, b]) => vm.native("System.Range", { start: edge(vm, a), stop: edge(vm, b) });
const cut = (any) => (vm, o, v, ...r) => { const wanted = typeof v === "object" && v !== null ? cells(vm, v) : [v, ...r.filter((x) => typeof x !== "object")]; if (view(vm, v).a?.t.elem.k === 0) return null; return Object.assign(vm.walker(pieces(vm, o, wanted, any).map((p) => between(vm, p)), vm.type("System.Range")), {}); };
lib("System.MemoryExtensions+SpanSplitEnumerator`1", { value: true, m: { ...LIBRARY.get(`${G}List\`1+Enumerator`).m, GetEnumerator: (vm, w) => w } });
const placed = (any) => (vm, o, to, mark, how) => { let list = pieces(vm, o, typeof mark === "object" ? cells(vm, mark) : [mark], any); const all = cells(vm, o), blank = (c) => c === 32 || (c > 8 && c < 14); if (how & 2) list = list.map(([a, b]) => { while (a < b && blank(all[a])) a++; while (b > a && blank(all[b - 1])) b--; return [a, b]; }); if (how & 1) list = list.filter(([a, b]) => b > a); const d = view(vm, to), n = Math.min(d.n, list.length); for (let i = 0; i < n; i++) d.a.a[d.from + i] = between(vm, i === n - 1 && list.length > n ? [list[i][0], all.length] : list[i]); return n; };
lib("System.MemoryExtensions", { m: { "Split/2": cut(false), "SplitAny/2": cut(true), "Split/4": placed(false), "SplitAny/4": placed(true) } });
const same = (vm, a, b, loose) => { if (a.length !== b.length) return false; return a.every((v, i) => v === b[i] || (loose && String.fromCharCode(v).toLowerCase() === String.fromCharCode(b[i]).toLowerCase())); };
const isLoose = (how) => how === 1 || how === 3 || how === 5;
const trimmed = (from, to) => (vm, o) => { const v = view(vm, o), all = cells(vm, o), blank = (c) => c === 32 || (c > 8 && c < 14) || c === 0xa0; let a = 0, b = all.length; if (from) while (a < b && blank(all[a])) a++; if (to) while (b > a && blank(all[b - 1])) b--; return span(vm, o?.t.name.startsWith("System.Span") ? "Span" : "ReadOnlySpan", v.a, v.from + a, b - a, o?.t.args[0] ?? vm.types.basic(3)); };
const anyOf = (last, not) => (vm, o, ...w) => { const wanted = new Set(w.flatMap((v) => (typeof v === "object" && v !== null ? v.n?.values ?? cells(vm, v) : [v]))), all = cells(vm, o), hit = (v) => wanted.has(v) !== not; return last ? all.findLastIndex(hit) : all.findIndex(hit); };
const equalSpans = LIBRARY.get("System.MemoryExtensions").m.SequenceEqual;
lib("System.MemoryExtensions", { m: {
  IndexOfAny: anyOf(false, false), LastIndexOfAny: anyOf(true, false), IndexOfAnyExcept: anyOf(false, true), ContainsAny: (vm, ...a) => anyOf(false, false)(vm, ...a) >= 0, LastIndexOf: (vm, o, v) => (typeof v === "object" ? String.fromCharCode(...cells(vm, o)).lastIndexOf(String.fromCharCode(...cells(vm, v))) : cells(vm, o).lastIndexOf(v)),
  Contains: (vm, o, v, how) => { if (typeof v !== "object") return cells(vm, o).includes(v); const s = String.fromCharCode(...cells(vm, o)), w = String.fromCharCode(...cells(vm, v)); return isLoose(how) ? s.toLowerCase().includes(w.toLowerCase()) : s.includes(w); },
  StartsWith: (vm, o, v, how) => (typeof v === "object" ? same(vm, cells(vm, o).slice(0, view(vm, v).n), cells(vm, v), isLoose(how)) : cells(vm, o)[0] === v), EndsWith: (vm, o, v, how) => (typeof v === "object" ? (view(vm, v).n ? same(vm, cells(vm, o).slice(-view(vm, v).n), cells(vm, v), isLoose(how)) : true) : cells(vm, o).at(-1) === v),
  Equals: (vm, a, b, how) => same(vm, cells(vm, a), cells(vm, b), isLoose(how)), SequenceEqual: equalSpans, Trim: trimmed(true, true), TrimStart: trimmed(true, false), TrimEnd: trimmed(false, true), IsWhiteSpace: (vm, o) => cells(vm, o).every((c) => c === 32 || (c > 8 && c < 14)), Overlaps: (vm, a, b) => { const x = view(vm, a), y = view(vm, b); return Boolean(x.a && x.a.a === y.a?.a && x.from < y.from + y.n && y.from < x.from + x.n); },
  "AsMemory/1": (vm, v) => { const isText = typeof v === "string", a = v === null ? null : isText ? new Arr(vm.types.array(vm.types.basic(3)), Uint16Array.from(v, (c) => c.charCodeAt(0))) : v; return span(vm, isText || (v === null && !vm.m.margs?.length) ? "ReadOnlyMemory" : "Memory", a, 0, a ? a.a.length : 0, a?.t.elem ?? vm.m.margs?.[0] ?? vm.types.basic(3)); },
} });
lib("System.Buffers.BuffersExtensions", { m: { ToArray: (vm, s) => { const all = cells(vm, s), t = s?.t.args?.[0] ?? vm.m.margs[0], Store = vm.types.store(t); return new Arr(vm.types.array(t), Store ? Store.from(all) : all); } } });
lib("System.Buffers.SearchValues", { m: { Create: (vm, v) => made(vm, "System.Buffers.SearchValues`1", [v?.t.args?.[0] ?? vm.types.basic(3)], { values: cells(vm, v) }) } });
lib("System.Buffers.SearchValues`1", { m: { Contains: (vm, s, v) => s.n.values.includes(v) } });
lib(`${R}RuntimeHelpers`, { m: {
  CreateSpan: (vm, h) => { const f = h.value, t = vm.m.margs[0], Store = vm.types.store(t); if (!f?.rva || !Store) throw vm.stop("RuntimeHelpers.CreateSpan"); vm.types.layout(f.t); const size = vm.types.size(f.type), data = f.t.mod.md.image.slice(f.rva, f.rva + size); vm.spend(size); return span(vm, "ReadOnlySpan", new Arr(vm.types.array(t), new Store(data.buffer, 0, Math.floor(size / Store.BYTES_PER_ELEMENT))), 0, Math.floor(size / Store.BYTES_PER_ELEMENT), t); },
  IsReferenceOrContainsReferences: (vm) => !vm.m.margs[0].value, GetSubArray: (vm, a, r) => { const at = (x) => (x?.n ? (x.n.end ? a.a.length - x.n.v : x.n.v) : 0), from = at(r.n.start), to = at(r.n.stop); if (from < 0 || to < from || to > a.a.length) throw vm.fault("System.ArgumentOutOfRangeException", "Specified argument was out of the range of valid values."); return new Arr(a.t, a.a.slice(from, to)); },
} });
const index = (vm, v, end) => made(vm, "System.Index", null, { v, end: Boolean(end) });
lib("System.Index", { base: "System.ValueType", value: true, m: { ".new": (vm, v, end) => index(vm, v, end), op_Implicit: (vm, v) => index(vm, v, false), get_Start: (vm) => index(vm, 0, false), get_End: (vm) => index(vm, 0, true), get_Value: (vm, x) => x?.n.v ?? 0, get_IsFromEnd: (vm, x) => x?.n.end ?? false, GetOffset: (vm, x, n) => (x ? (x.n.end ? n - x.n.v : x.n.v) : 0) } });
const range = (vm, start, stop) => made(vm, "System.Range", null, { start, stop });
lib("System.Range", { base: "System.ValueType", value: true, m: { ".new": (vm, a, b) => range(vm, a, b), StartAt: (vm, a) => range(vm, a, index(vm, 0, true)), EndAt: (vm, b) => range(vm, index(vm, 0, false), b), get_All: (vm) => range(vm, index(vm, 0, false), index(vm, 0, true)), get_Start: (vm, r) => r.n.start, get_End: (vm, r) => r.n.stop } });

const ensure = (vm, ref, ...a) => { if (ref.get() !== null && ref.get() !== undefined) return ref.get(); const f = a.find((v) => v instanceof Del), v = f ? vm.call(f) : vm.activate(vm.m.margs[0]); ref.set(v); return v; };
lib("System.Threading.LazyInitializer", { m: { EnsureInitialized: (vm, ref, ...a) => { const flag = a.find((v) => v instanceof Ref && v.t?.code === 2); if (flag) { if (flag.get()) return ref.get(); const f = a.find((v) => v instanceof Del); ref.set(f ? vm.call(f) : vm.activate(vm.m.margs[0])); flag.set(1); return ref.get(); } return ensure(vm, ref, ...a); } } });
const held = (t) => (t.n ??= { kept: new Map() }).kept;
lib("System.Threading.NamedWaitHandleOptions", { value: true, base: "System.ValueType", fields: [["user", "System.Boolean"], ["session", "System.Boolean"]], m: { get_CurrentUserOnly: (vm, o) => o.f[0], set_CurrentUserOnly: (vm, o, v) => { o.f[0] = v; }, get_CurrentSessionOnly: (vm, o) => o.f[1], set_CurrentSessionOnly: (vm, o, v) => { o.f[1] = v; } } });
lib(`${R}ConditionalWeakTable\`2`, { m: { ".ctor": (vm, t) => { t.n = { kept: new Map() }; }, Add: (vm, t, k, v) => { held(t).set(k, v); vm.spend(16); }, AddOrUpdate: (vm, t, k, v) => { held(t).set(k, v); vm.spend(16); }, Remove: (vm, t, k) => held(t).delete(k), TryGetValue: (vm, t, k, ref) => { const found = held(t).has(k); ref.set(found ? held(t).get(k) : null); return found; }, GetValue: (vm, t, k, f) => { if (!held(t).has(k)) held(t).set(k, vm.call(f, k)); return held(t).get(k); }, GetOrCreateValue: (vm, t, k) => { if (!held(t).has(k)) held(t).set(k, vm.activate(t.t.args[1])); return held(t).get(k); } } });
const handle = (h) => (h.n ??= { handle: 0 });
const SAFE = { ".ctor": (vm, h, bad) => { h.n = { handle: typeof bad === "number" && vm.m.sig.params.length === 2 ? bad : 0 }; }, SetHandle: (vm, h, v) => { handle(h).handle = v; }, SetHandleAsInvalid: (vm, h) => { handle(h).off = true; }, DangerousGetHandle: (vm, h) => handle(h).handle ?? handle(h).h ?? 0, DangerousAddRef: (vm, h, ref) => { ref.set(1); }, DangerousRelease: () => undefined, get_IsClosed: (vm, h) => Boolean(handle(h).off) };
lib([`${I}SafeHandle`, `${I}CriticalHandle`], { m: SAFE });
const start = (bad) => (vm, h, given) => { h.n = { handle: vm.m.sig.params.length === 2 ? given : bad }; };
lib("Microsoft.Win32.SafeHandles.SafeHandleZeroOrMinusOneIsInvalid", { base: `${I}SafeHandle`, m: { ".ctor": start(0), get_IsInvalid: (vm, h) => !handle(h).handle || handle(h).handle === -1 } });
lib("Microsoft.Win32.SafeHandles.SafeHandleMinusOneIsInvalid", { base: `${I}SafeHandle`, m: { ".ctor": start(-1), get_IsInvalid: (vm, h) => handle(h).handle === -1 } });
for (const kind of ["File", "Process", "Wait", "Registry", "AccessToken", "Pipe", "MemoryMappedFile"]) lib(`Microsoft.Win32.SafeHandles.Safe${kind}Handle`, { base: "Microsoft.Win32.SafeHandles.SafeHandleZeroOrMinusOneIsInvalid", m: { ".ctor": start(0) } });
lib(`${C}ReadOnlyCollectionBase`, { faces: [`${C}ICollection`, `${C}IEnumerable`], m: { ".ctor": (vm, l) => { l.n = { items: [] }; }, get_InnerList: (vm, l) => (l.n.inner ??= Object.assign(vm.collection(`${C}ArrayList`, null, []), { n: l.n })), ...inherit(LIST.m, "get_Count", "GetEnumerator", "CopyTo") } });
lib(`${R}Unsafe`, { m: { SkipInit: (vm, ref) => { ref.set(vm.types.zero(vm.m.margs[0])); }, As: (vm, v) => v, AsRef: (vm, v) => v, SizeOf: (vm) => vm.types.size(vm.m.margs[0]), Add: (vm, ref, n) => new Ref(ref.a, ref.i + Number(n), ref.t), IsNullRef: (vm, ref) => !ref, AreSame: (vm, a, b) => a.a === b.a && a.i === b.i } });

const later = LIBRARY.get("System.Linq.Enumerable").m;
later.GroupJoin ??= (vm, a, b, f, g, r) => { const { margs } = vm.m, elem = margs.at(-1); return vm.lazy(function* j() { const groups = made(vm, `${G}Dictionary\`2`, [margs[2], margs[1]], { map: new Map(), how: null }); for (const v of vm.each(b)) { const k = vm.call(g, v), out = new Ref([null], 0, null); if (k === null) continue; if (DICT.m.TryGetValue(vm, groups, k, out) && out.get()) out.get().list.push(v); else DICT.m.set_Item(vm, groups, k, { list: [v] }); } for (const v of vm.each(a)) { const k = vm.call(f, v), out = new Ref([null], 0, null), found = k !== null && DICT.m.TryGetValue(vm, groups, k, out) ? out.get().list : []; yield vm.call(r, v, vm.list(found, vm.types.array(margs[1]))); } }, elem); };
later.Chunk ??= (vm, src, n) => { const t = vm.types.array(vm.m.margs[0]); return vm.lazy(function* c() { let part = []; for (const v of vm.each(src)) { part.push(v); if (part.length === n) { yield vm.list(part, t); part = []; } } if (part.length) yield vm.list(part, t); }, t); };
later.Order ??= (vm, src) => { const t = vm.m.margs[0]; return vm.lazy(() => [...vm.each(src)].sort(sorter(vm, null, t)), t); };

const settled = LIBRARY.get("System.Threading.Tasks.ValueTask`1").m;
for (const name of ["System.Threading.Tasks.ValueTask", "System.Threading.Tasks.ValueTask`1"]) { const { m } = LIBRARY.get(name); for (const key of ["GetAwaiter", "ConfigureAwait", "AsTask", "Preserve", "get_IsCompleted", "get_IsCompletedSuccessfully", "get_Result", "get_IsFaulted", "get_IsCanceled"]) { const own = settled[key]; if (own) m[key] = (vm, task, ...a) => { const t = vm.m.t.args?.[0] ?? null; return own(vm, task ?? doneTask(vm, t ? vm.types.zero(t) : null, t), ...a); }; } }
lib(`${I}ImmutableCollectionsMarshal`, { m: { AsImmutableArray: (vm, a) => (a === null ? null : made(vm, `${Y}ImmutableArray\`1`, [vm.m.margs[0]], { items: Array.from(a.a) })), AsArray: (vm, l) => (l ? LIST.m.ToArray(vm, l) : null) } });
lib("System.Linq.ImmutableArrayExtensions", { m: later });
lib("System.AppContext", { m: { GetData: () => null, SetSwitch: () => undefined, get_BaseDirectory: (vm) => vm.pc.program.replace(/[^\\]*$/, ""), get_TargetFrameworkName: () => ".NETFramework,Version=v4.8" } });
const KINDS = ["Lu", "Ll", "Lt", "Lm", "Lo", "Mn", "Mc", "Me", "Nd", "Nl", "No", "Zs", "Zl", "Zp", "Cc", "Cf", "Cs", "Co", "Pc", "Pd", "Ps", "Pe", "Pi", "Pf", "Po", "Sm", "Sc", "Sk", "So"].map((k) => new RegExp(`^\\p{${k}}$`, "u"));
const kindOf = (code) => { const s = String.fromCodePoint(code), at = KINDS.findIndex((k) => k.test(s)); return at < 0 ? 29 : at; };
const category = (vm, v, i) => kindOf(typeof v === "string" ? v.charCodeAt(i ?? 0) || 0 : Number(v));
lib("System.Globalization.CharUnicodeInfo", { m: { GetUnicodeCategory: category } });
LIBRARY.get("System.Char").m.GetUnicodeCategory ??= category;
for (const [name, n, base, from] of [["FrozenSet", 1, SET, "ImmutableHashSet"], ["FrozenDictionary", 2, DICT, "ImmutableDictionary"]]) {
  const full = `${C}Frozen.${name}`, of = LIBRARY.get(Y + from).m, turned = (work) => (vm, ...a) => { const v = work(vm, ...a); return made(vm, `${full}\`${n}`, v.t.args, v.n); };
  lib(`${full}\`${n}`, { faces: base.faces, statics: (vm, t) => ({ Empty: made(vm, `${full}\`${n}`, t.args, LIBRARY.get(`${Y}${from}\`${n}`).statics(vm, t).Empty.n) }), m: base.m });
  lib(`${full}\`${n}+Enumerator`, { value: true, m: LIBRARY.get(`${G}${n === 1 ? "HashSet`1" : "Dictionary`2"}+Enumerator`).m });
  lib(full, { m: { Create: turned(of.Create), [`To${name}`]: turned(of[`To${from}`]) } });
}
