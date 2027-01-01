import { Arr, Obj, Ref } from "./dotnet-types.js";
import { LIBRARY, lib } from "./dotnet-core.js";
import { methodObject } from "./dotnet-reflect.js";
import "./dotnet-system.js";

const F = "System.Reflection.";
const PUBLIC = 16, HIDDEN = 32, STATIC = 8, INSTANCE = 4, OWN = 2, SOFT = 1, USUAL = 28;
const listOf = (vm, items, name) => vm.list(items, vm.types.array(vm.type(name)));
const chain = (vm, t) => { const out = []; for (let at = t; at; at = vm.types.base(at)) out.push(at); return out; };
const allowed = (flags, access, still, inherited) => Boolean(flags & (access === 6 ? PUBLIC : HIDDEN)) && Boolean(flags & (still ? STATIC : INSTANCE)) && !(inherited && (access === 1 || flags & OWN || (still && !(flags & 64))));
const called = (flags, wanted) => (flags & SOFT ? (name) => name.toLowerCase() === wanted.toLowerCase() : (name) => name === wanted);
const flagsIn = (list, usual = USUAL) => { const first = list.find((x) => typeof x === "number"); return first && first & (PUBLIC | HIDDEN) && first & (STATIC | INSTANCE) ? first : (first ?? 0) & SOFT ? usual | SOFT : first === undefined || first === 0 ? usual : first; };
const typesIn = (list) => { const found = list.find((x) => x instanceof Arr && x.t.elem?.name === "System.Type"); return found ? Array.from(found.a, (t) => t.n) : null; };
const same = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);
const accepts = (vm, params, types) => params.length === types.length && params.every((p, i) => p === types[i] || (types[i] && vm.types.fits(types[i], p)));
const accessOf = (p) => Math.max(...[p.n.get, p.n.set].map((m) => (m ? m.flags & 7 : 0)));
const stillOf = (p) => Boolean((p.n.get ?? p.n.set)?.still);
const newSlot = (m) => Boolean(m.flags & 0x100) || !(m.flags & 0x40);
const indexTypes = (p) => p.n.get?.sig.params ?? p.n.set?.sig.params.slice(0, -1) ?? [];

function declaredProperties(vm, t) {
  if (!t.row) return [];
  if (t.propList) return t.propList;
  const { md } = t.mod, map = md.find(21, "parent", t.row.id)[0], out = (t.propList = []);
  if (!map) return out;
  const [from, to] = md.range(21, map.id, "properties", 23), methods = vm.types.methods(t);
  for (let id = from; id < to; id++) {
    const row = md.row(23, id), own = md.find(24, "association", id | 0x17000000);
    const pick = (bit) => { const found = own.find((s) => s.semantics & bit); return found ? methods.find((m) => m.row.id === (found.method & 0xffffff)) ?? null : null; };
    out.push(vm.native(`${F}PropertyInfo`, { name: row.name, get: pick(2), set: pick(1), t, propRow: id, propMod: t.mod }));
  }
  return out;
}
const KNOWN = { Walker: [["Current", 28]], "System.Version": [["Major", 8], ["Minor", 8], ["Build", 8], ["Revision", 8], ["MajorRevision", 6], ["MinorRevision", 6]], "System.Collections.DictionaryEntry": [["Key", 28], ["Value", 28]], "System.Collections.Generic.KeyValuePair`2": [["Key", "0"], ["Value", "1"]] };
function libraryProperties(vm, t) {
  if (t.propList) return t.propList;
  const names = KNOWN[t.name] ?? (/^System\.Tuple`\d$/.test(t.name) ? (t.args ?? []).map((_, i) => [i < 7 ? `Item${i + 1}` : "Rest", String(i)]) : []);
  return (t.propList = names.map(([name, type]) => { const m = vm.lateNative(t, `get_${name}`, 0); m.flags = 0x806; m.signature = { ...m.sig, returns: typeof type === "string" ? t.args?.[Number(type)] ?? vm.types.basic(28) : vm.types.basic(type) }; return vm.native(`${F}PropertyInfo`, { name, t, get: m, set: null, late: false }); }));
}
function properties(vm, t, flags) {
  if (!t.row && flags & PUBLIC && flags & INSTANCE) { const listed = libraryProperties(vm, t); if (listed.length) return listed; }
  const out = [], hidden = [];
  chain(vm, t).forEach((at, depth) => {
    for (const p of declaredProperties(vm, at)) {
      const main = p.n.get ?? p.n.set;
      if (!main || hidden.some(([name, params]) => name === p.n.name && same(params, indexTypes(p)))) continue;
      if (!newSlot(main)) hidden.push([p.n.name, indexTypes(p)]);
      if (allowed(flags, accessOf(p), stillOf(p), depth > 0)) out.push(p);
    }
  });
  return out;
}
function methods(vm, t, flags) {
  const out = [], hidden = [];
  chain(vm, t).forEach((at, depth) => {
    if (!at.row) return;
    for (const m of vm.types.methods(at)) {
      if (m.name === ".ctor" || m.name === ".cctor" || hidden.some((x) => x.name === m.name && same(x.sig.params, m.sig.params))) continue;
      if (m.virtual && !newSlot(m)) hidden.push(m);
      if (allowed(flags, m.flags & 7, m.still, depth > 0)) out.push(m);
    }
  });
  return out;
}
const makersOf = (vm, t) => {
  const number = vm.types.basic(8);
  if (t.name === "System.Version") return [["major", "minor", "build", "revision"], ["major", "minor", "build"], ["major", "minor"]].map((list) => list.map((label) => [number, label])).concat([[[vm.types.basic(14), "version"]], []]);
  if (/^System\.Tuple`\d$/.test(t.name)) return [(t.args ?? []).map((type, i) => [type, `item${i + 1}`])];
  if (t.name === "System.Collections.Generic.KeyValuePair`2") return [[[t.args?.[0], "key"], [t.args?.[1], "value"]]];
  return [[]];
};
function constructors(vm, t, flags) {
  if (t.row) return vm.types.methods(t).filter((m) => (m.name === ".ctor" || (m.name === ".cctor" && flags & STATIC)) && allowed(flags, m.flags & 7, m.name === ".cctor", false)).map((m) => methodObject(vm, m));
  if (!(flags & INSTANCE) || !(flags & PUBLIC) || t.shape !== "class" || (t.value && !/KeyValuePair/.test(t.name)) || t.enum || vm.types.isFace(t) || t.code === 14 || !vm.look(t, ".ctor")) return [];
  return (t.makerList ??= makersOf(vm, t).map((list) => vm.native(`${F}ConstructorInfo`, { t, name: ".ctor", params: list.map(([type]) => type), labels: list.map(([, label]) => label), still: false })));
}
const fields = (vm, o, flags) => Array.from(vm.look(vm.type("System.Type"), "GetFields")(vm, o, flags).a).filter((f) => f.n.f.t === o.n || (f.n.f.flags & 7) !== 1);
const nested = (vm, t, flags) => (t.row ? t.mod.md.find(41, "outer", t.row.id).map((row) => t.mod.def(row.inner)).filter((x) => flags & ((x.row.flags & 7) === 2 ? PUBLIC : HIDDEN)).map((x) => vm.typeObject(x)) : []);
const late = (vm, t, name) => (!t.row || chain(vm, t).some((at) => !at.row && at.lib && at.name !== "System.Object")) && (vm.look(t, `get_${name}`) || vm.look(t, `set_${name}`)) ? vm.native(`${F}PropertyInfo`, { name, t, late: true, still: false }) : null;
const pickProperty = (vm, o, name, list) => {
  const flags = flagsIn(list), fits = called(flags, name), types = typesIn(list), all = properties(vm, o.n, flags).filter((p) => fits(p.n.name)), fine = types ? all.filter((p) => accepts(vm, indexTypes(p), types)) : all;
  if (fine.length > 1 && fine[0].n.t === fine[1].n.t) throw vm.fault(`${F}AmbiguousMatchException`, "Ambiguous match found.");
  return fine[0] ?? late(vm, o.n, name) ?? (!o.n.row && flags & HIDDEN && !(o.n.lib && vm.types.derives(o.n, "System.Delegate")) && list.some((one) => typeof one === "number") ? vm.native(`${F}PropertyInfo`, { name, t: o.n, late: true, still: false }) : null);
};
const everything = (vm, o, flags) => [...methods(vm, o.n, flags).map((m) => methodObject(vm, m)), ...constructors(vm, o.n, flags), ...properties(vm, o.n, flags), ...fields(vm, o, flags), ...events(vm, o.n, flags), ...nested(vm, o.n, flags)];
const nameOf = (o) => (o.t.name === "System.RuntimeType" || o.t.name === "System.Type" ? o.n.short ?? o.n.name : o.n.m?.name ?? o.n.f?.name ?? o.n.name);
const openType = (t) => Boolean(t.open) || (!t.row && !t.args && /`\d+$/.test(t.name));

const usualMaker = LIBRARY.get("System.Type").m.GetConstructor;
lib("System.Type", { m: {
  GetProperty: (vm, o, name, ...list) => { if (name === null) throw vm.fault("System.ArgumentNullException", "Value cannot be null.\r\nParameter name: name"); return pickProperty(vm, o, name, list); },
  GetProperties: (vm, o, flags = USUAL) => listOf(vm, properties(vm, o.n, flags), `${F}PropertyInfo`),
  GetMethods: (vm, o, flags = USUAL) => listOf(vm, methods(vm, o.n, flags).map((m) => methodObject(vm, m)), `${F}MethodInfo`),
  GetConstructor: (vm, o, ...list) => {
    const types = typesIn(list) ?? [], all = constructors(vm, o.n, flagsIn(list, PUBLIC | INSTANCE) & ~STATIC), params = (one) => one.n.m?.sig.params ?? one.n.params;
    return all.find((one) => same(params(one), types)) ?? all.find((one) => accepts(vm, params(one), types)) ?? (o.n.row ? null : usualMaker(vm, o, ...list));
  },
  GetConstructors: (vm, o, flags = PUBLIC | INSTANCE) => listOf(vm, constructors(vm, o.n, flags), `${F}ConstructorInfo`),
  GetMembers: (vm, o, flags = USUAL) => listOf(vm, everything(vm, o, flags), `${F}MemberInfo`),
  GetMember: (vm, o, name, ...list) => {
    const numbers = list.filter((x) => typeof x === "number"), flags = numbers.length ? numbers.at(-1) : USUAL, kinds = numbers.length > 1 ? numbers[0] : 191, start = name.endsWith("*") ? name.slice(0, -1) : null, fits = start === null ? called(flags, name) : (one) => one.startsWith(start);
    return listOf(vm, everything(vm, o, flags).filter((one) => fits(nameOf(one)) && kinds & ({ ConstructorInfo: 1, EventInfo: 2, FieldInfo: 4, MethodInfo: 8, PropertyInfo: 16, RuntimeType: 128 }[one.t.short] ?? 191)), `${F}MemberInfo`);
  },
  GetNestedTypes: (vm, o, flags = PUBLIC) => listOf(vm, nested(vm, o.n, flags), "System.Type"),
  get_IsGenericType: (vm, o) => Boolean(o.n.args) || openType(o.n), get_IsGenericTypeDefinition: (vm, o) => openType(o.n), get_ContainsGenericParameters: (vm, o) => o.n.shape === "param" || openType(o.n) || Boolean(o.n.args?.some((t) => t.shape === "param")),
  get_IsConstructedGenericType: (vm, o) => Boolean(o.n.args) && !openType(o.n),
  GetGenericTypeDefinition: (vm, o) => { if (o.n.row) return vm.typeObject(o.n.root ?? o.n); if (!o.n.args && !openType(o.n)) throw vm.fault("System.InvalidOperationException", "This operation is only valid on generic types."); return vm.typeObject(vm.types.get(o.n.name)); },
} });
const shown = (vm, t) => (t.name === "System.Void" || (t.code >= 2 && t.code <= 13) || t.code === 24 || t.code === 25 ? t.name.replace("System.", "") : vm.look(vm.type("System.Type"), "ToString")(vm, vm.typeObject(t)));
lib(`${F}FieldInfo`, { m: { ToString: (vm, o) => `${shown(vm, o.n.f.type)} ${o.n.f.name}` } });
lib(`${F}MethodBase`, { m: { ToString: (vm, o) => (o.n.m ? `${shown(vm, o.n.m.sig.returns)} ${o.n.m.name}(${o.n.m.sig.params.map((p) => shown(vm, p)).join(", ")})` : `${o.n.name}`) } });
const visible = (vm, m, hidden) => (m && ((m.flags & 7) === 6 || hidden) ? methodObject(vm, m) : null);
lib(`${F}PropertyInfo`, { m: {
  GetGetMethod: (vm, o, hidden = 0) => visible(vm, o.n.get, hidden), GetSetMethod: (vm, o, hidden = 0) => visible(vm, o.n.set, hidden),
  GetAccessors: (vm, o, hidden = 0) => listOf(vm, [o.n.get, o.n.set].map((m) => visible(vm, m, hidden)).filter(Boolean), `${F}MethodInfo`),
  GetIndexParameters: (vm, o) => { const m = o.n.get ?? o.n.set; return listOf(vm, m ? Array.from(vm.look(vm.type(`${F}MethodInfo`), "GetParameters")(vm, methodObject(vm, m)).a).slice(0, indexTypes(o).length) : [], `${F}ParameterInfo`); },
  get_Attributes: () => 0, get_IsSpecialName: () => false, GetOptionalCustomModifiers: (vm) => listOf(vm, [], "System.Type"), GetRequiredCustomModifiers: (vm) => listOf(vm, [], "System.Type"),
  ToString: (vm, o) => `${shown(vm, o.n.get?.sig.returns ?? o.n.set?.sig.params.at(-1) ?? vm.types.basic(28))} ${o.n.name}`,
} });
lib(`${F}MethodBase`, { m: {
  get_ContainsGenericParameters: (vm, o) => Boolean((o.n.m?.generic && !o.n.m.margs) || (o.n.m?.t && openType(o.n.m.t))), get_IsFinal: (vm, o) => Boolean(o.n.m?.flags & 0x20), get_IsFamily: (vm, o) => (o.n.m?.flags & 7) === 4, get_IsAssembly: (vm, o) => (o.n.m?.flags & 7) === 3, get_IsHideBySig: (vm, o) => Boolean(o.n.m?.flags & 0x80),
  get_IsFamilyOrAssembly: (vm, o) => (o.n.m?.flags & 7) === 5, get_IsFamilyAndAssembly: (vm, o) => (o.n.m?.flags & 7) === 2,
  GetBaseDefinition: (vm, o) => { let found = o.n.m; if (!found?.virtual || newSlot(found)) return o; for (const at of chain(vm, vm.types.base(found.t))) { if (!at.row) break; const above = vm.types.methods(at).find((m) => m.name === found.name && m.virtual && same(m.sig.params, found.sig.params)); if (above) { found = above; if (newSlot(above)) break; } } return methodObject(vm, found); },
} });
lib("System.Runtime.CompilerServices.RuntimeFeature", { m: { get_IsDynamicCodeCompiled: () => true, get_IsDynamicCodeSupported: () => true, IsSupported: () => true } });

const marks = { GetCustomAttributes: (vm, o, ...a) => vm.list(vm.fallback.attributes(vm, o, a[0]?.n?.name ? a[0].n : null), a[0]?.n?.name ? vm.types.array(a[0].n) : undefined), IsDefined: (vm, o, t) => vm.fallback.attributes(vm, o, t.n).length > 0 };
lib([`${F}PropertyInfo`, `${F}EventInfo`], { m: marks });

const DYNAMIC = "System.Dynamic.IDynamicMetaObjectProvider", FREE = "System.Dynamic.DynamicObject", TEXT = 14, ANY = 28;
const kindOf = (vm, o) => (!(o instanceof Obj) || !o.t.row ? "" : vm.types.derives(o.t, FREE) ? "own" : vm.types.faces(o.t).some((t) => t.name === DYNAMIC) ? "keyed" : "");
const ownMethod = (vm, t, name, fits) => { for (let at = t; at?.row; at = vm.types.base(at)) { const found = vm.types.methods(at).find((m) => m.name === name && fits(m.sig.params, m)); if (found) return found; } return null; };
const asked = (vm, o, name, binder, ...rest) => {
  const m = vm.managed(o, name, rest.length + 2);
  if (!m) return null;
  const cell = [null], done = vm.invoke(m, [o, binder, ...rest, new Ref(cell, 0, vm.types.basic(ANY))]);
  return vm.raw(done) ? cell : null;
};
const binderFor = (vm, kind, name, count = 0) => vm.native(`System.Dynamic.${kind}Binder`, { Name: name, IgnoreCase: 0, ReturnType: vm.typeObject(vm.types.basic(ANY)), CallInfo: vm.native("System.Dynamic.CallInfo", { ArgumentCount: count, ArgumentNames: vm.strings([]) }) });
const everyArgument = (vm, a) => vm.list(a, vm.types.array(vm.types.basic(ANY)));
const reshaped = (vm, v, t) => {
  if (v === null || vm.is(v, t)) return v;
  const from = vm.typeOf(v), pick = (at) => ["op_Implicit", "op_Explicit"].map((name) => ownMethod(vm, at, name, (p, m) => p.length === 1 && m.sig.returns === t && vm.types.fits(from, p[0]))).find(Boolean), m = (from.row && pick(from)) || (t.row && pick(t));
  if (m) return vm.box(vm.invoke(m, [m.sig.params[0].value ? vm.unbox(v, m.sig.params[0]) : v]), m.sig.returns);
  return undefined;
};
const CALLS = LIBRARY.get("Microsoft.CSharp.RuntimeBinder.Binder").m;
const before = (name, make) => { const own = CALLS[name]; CALLS[name] = (vm, ...a) => { const binder = own(vm, ...a), usual = binder.n.work; binder.n.work = make(vm, usual, ...a); return binder; }; };
before("GetMember", (vm, usual, flags, name) => (o, ...a) => {
  const kind = kindOf(vm, o);
  if (kind === "own") { const got = asked(vm, o, "TryGetMember", binderFor(vm, "GetMember", name)); if (got) return got[0]; }
  const find = kind === "keyed" && ownMethod(vm, o.t, "get_Item", (p) => p.length === 1 && p[0].code === TEXT);
  return find ? vm.invoke(find.virtual ? vm.virtual(o, find) : find, [o, name]) : usual(o, ...a);
});
before("SetMember", (vm, usual, flags, name) => (o, v) => {
  const kind = kindOf(vm, o);
  if (kind === "own") { const m = vm.managed(o, "TrySetMember", 2); if (m && vm.raw(vm.invoke(m, [o, binderFor(vm, "SetMember", name), v]))) return v; }
  const put = kind === "keyed" && ownMethod(vm, o.t, "set_Item", (p) => p.length === 2 && p[0].code === TEXT);
  if (!put) return usual(o, v);
  const ready = reshaped(vm, v, put.sig.params[1]);
  vm.invoke(put.virtual ? vm.virtual(o, put) : put, [o, name, ready === undefined ? v : ready]);
  return v;
});
before("InvokeMember", (vm, usual, flags, name) => (o, ...a) => {
  if (kindOf(vm, o) === "own" && !ownMethod(vm, o.t, name, (p) => p.length === a.length)) { const got = asked(vm, o, "TryInvokeMember", binderFor(vm, "InvokeMember", name, a.length), everyArgument(vm, a)); if (got) return got[0]; }
  return usual(o, ...a);
});
before("GetIndex", (vm, usual) => (o, ...a) => {
  if (kindOf(vm, o) === "own") { const got = asked(vm, o, "TryGetIndex", binderFor(vm, "GetIndex", "", a.length), everyArgument(vm, a)); if (got) return got[0]; }
  const types = a.map((v) => vm.typeOf(v)), find = o instanceof Obj && o.t.row && (ownMethod(vm, o.t, "get_Item", (p) => p.length === a.length && p.every((x, i) => x === types[i])) ?? ownMethod(vm, o.t, "get_Item", (p) => p.length === a.length && p.every((x, i) => types[i] === null || vm.types.fits(types[i], x))));
  return find ? vm.box(vm.invoke(find.virtual ? vm.virtual(o, find) : find, [o, ...a.map((v, i) => (find.sig.params[i].value ? vm.unbox(v, find.sig.params[i]) : v))]), find.sig.returns) : usual(o, ...a);
});
before("Convert", (vm, usual, flags, t) => (v) => { const made = v instanceof Obj && v.t.row ? reshaped(vm, v, t.n) : undefined; return made === undefined ? usual(v) : made; });
LIBRARY.get("System.Type").m.GetTypeInfo ??= (vm, o) => o;
const SAME = { op_Equality: (vm, a, b) => (a ?? null) === (b ?? null), op_Inequality: (vm, a, b) => (a ?? null) !== (b ?? null), Equals: (vm, a, b) => a === b, GetHashCode: (vm, o) => vm.hash(o) };
lib([`${F}MemberInfo`, `${F}PropertyInfo`, `${F}FieldInfo`, `${F}MethodInfo`, `${F}ConstructorInfo`, `${F}MethodBase`, `${F}EventInfo`, `${F}ParameterInfo`, `${F}Module`, `${F}Assembly`], { m: SAME });

const eventsOf = (vm, t) => {
  if (!t.row) return [];
  if (t.eventList) return t.eventList;
  const { md } = t.mod, map = md.find(18, "parent", t.row.id)[0], out = (t.eventList = []);
  if (!map) return out;
  const [from, to] = md.range(18, map.id, "events", 20), methods = vm.types.methods(t);
  for (let id = from; id < to; id++) {
    const row = md.row(20, id), own = md.find(24, "association", id | 0x14000000), pick = (bit) => { const found = own.find((s) => s.semantics & bit); return found ? methods.find((m) => m.row.id === (found.method & 0xffffff)) ?? null : null; };
    out.push(vm.native(`${F}EventInfo`, { name: row.name, add: pick(8), remove: pick(16), t, handler: row.type }));
  }
  return out;
};
const events = (vm, t, flags) => chain(vm, t).flatMap((at, depth) => eventsOf(vm, at).filter((e) => e.n.add && allowed(flags, e.n.add.flags & 7, e.n.add.still, depth > 0)));
const joinEvent = (which) => (vm, o, target, handler) => { const m = o.n[which]; vm.invoke(m, m.sig.instance ? [target, handler] : [handler]); };
lib("System.Type", { m: { GetEvents: (vm, o, flags = USUAL) => listOf(vm, events(vm, o.n, flags), `${F}EventInfo`), GetEvent: (vm, o, name, flags = USUAL) => events(vm, o.n, flags).find((e) => called(flags, name)(e.n.name)) ?? null } });
lib(`${F}EventInfo`, { base: `${F}MemberInfo`, m: {
  get_Name: (vm, o) => o.n.name, get_EventHandlerType: (vm, o) => vm.typeObject(o.n.add.sig.params[0]), AddEventHandler: joinEvent("add"), RemoveEventHandler: joinEvent("remove"), GetAddMethod: (vm, o, hidden = 0) => visible(vm, o.n.add, hidden), GetRemoveMethod: (vm, o, hidden = 0) => visible(vm, o.n.remove, hidden),
  get_AddMethod: (vm, o) => methodObject(vm, o.n.add), get_RemoveMethod: (vm, o) => methodObject(vm, o.n.remove), get_DeclaringType: (vm, o) => vm.typeObject(o.n.t), get_ReflectedType: (vm, o) => vm.typeObject(o.n.t), get_MemberType: () => 2, GetRaiseMethod: () => null, get_IsSpecialName: () => false, get_IsMulticast: () => true,
} });

const plainName = LIBRARY.get(`${F}ParameterInfo`).m.get_Name, plainList = LIBRARY.get(`${F}MethodBase`).m.GetParameters;
lib(`${F}MethodBase`, { m: { GetParameters: (vm, o) => { const list = plainList(vm, o); if (o.n.labels) Array.from(list.a).forEach((p, i) => { p.n.label = o.n.labels[i]; p.n.owner = o; }); return list; } } });
lib(`${F}ParameterInfo`, { m: { get_Name: (vm, p) => p.n.label ?? plainName(vm, p), get_Member: (vm, p) => p.n.owner ?? methodObject(vm, p.n.m) } });
const paramRow = (p) => { if (!p.n.m?.row) return null; const { md } = p.n.m.mod, [from, to] = md.range(6, p.n.m.row.id, "params", 8); for (let id = from; id < to; id++) { const row = md.row(8, id); if (row.sequence === p.n.i + 1) return { ...row, id }; } return null; };
const given = (vm, p) => { const row = paramRow(p); return row && row.flags & 0x1000 ? vm.box(vm.types.constant(p.n.m.mod, row.id | 0x8000000, p.n.t), p.n.t) : null; };
lib(`${F}ParameterInfo`, { m: {
  get_IsOut: (vm, p) => Boolean(paramRow(p)?.flags & 2), get_IsIn: (vm, p) => Boolean(paramRow(p)?.flags & 1), get_IsOptional: (vm, p) => Boolean(paramRow(p)?.flags & 16), get_HasDefaultValue: (vm, p) => Boolean(paramRow(p)?.flags & 0x1000), get_IsRetval: (vm, p) => p.n.i < 0, get_Attributes: (vm, p) => paramRow(p)?.flags ?? 0,
  get_DefaultValue: (vm, p) => given(vm, p) ?? (paramRow(p)?.flags & 0x1000 ? null : vm.fallback.dbNull(vm)), get_RawDefaultValue: (vm, p) => given(vm, p), GetCustomAttributes: (vm, p, t) => { const row = paramRow(p); const shape = t?.n?.name ? vm.types.array(t.n) : undefined; return row ? vm.list(vm.fallback.attributes(vm, { n: { paramRow: row.id, propMod: p.n.m.mod } }, t?.n?.name ? t.n : null), shape) : vm.list([], shape); },
  ToString: (vm, p) => `${shown(vm, p.n.t)} ${paramRow(p)?.name ?? ""}`,
} });
