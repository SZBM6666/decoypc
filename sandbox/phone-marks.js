import { EXTRA_KINDS, extraCalls } from "./java-extras.js";
import { GENERIC_KINDS, genericCalls } from "./java-generic.js";
import { JAVA_KINDS, moreJava } from "./java-library.js";
import { MORE_KINDS, moreCalls } from "./java-more.js";
import { KINDS, make, methodObject } from "./phone-java.js";
import { JArray } from "./phone-vm.js";

const MARK = "Ljava/lang/annotation/Annotation;";
const SHAPED = new Set(["class", "method", "field", "parameter"]);
const same = (value) => value;
const EMPTY = { cls: [], fields: new Map(), methods: new Map(), parameters: new Map() };

let calls = null;
export function sharedCall(id) {
  calls ??= new Map([...moreJava(), ...extraCalls(), ...genericCalls(), ...moreCalls()].filter(([key]) => /^Ljavax?\/(?!security|crypto|net)/.test(key)));
  return calls.get(id) ?? null;
}
export function sharedKind(kind, name) {
  for (const table of [GENERIC_KINDS, MORE_KINDS, EXTRA_KINDS, JAVA_KINDS]) { const found = table.get(kind)?.get(name); if (found) return found; }
  return null;
}

function marksOf(cls) {
  if (cls.marks) return cls.marks;
  try { cls.marks = cls.dex.annotations(cls.info.marksOffset); } catch { cls.marks = EMPTY; }
  return cls.marks;
}

function signatureIn(cls, marks) {
  const parts = marks?.find((one) => one.type === "Ldalvik/annotation/Signature;")?.values.get("value")?.value;
  return Array.isArray(parts) ? parts.map((part) => cls.dex.string(part.value)).join("") : "";
}
const shaped = (cls, marks) => { const text = signatureIn(cls, marks); return new Map(text ? [["Signature", { at: text }]] : []); };

function shape(cls) {
  if (!cls || cls.file) return cls;
  const marks = marksOf(cls), { dex, members } = cls;
  cls.file = {
    text: same, view: { getUint16: same }, attributes: shaped(cls, marks.cls),
    fields: [...members.staticFields, ...members.instanceFields].map((entry) => { const field = dex.field(entry.id); return { name: field?.name, type: field?.type, access: entry.access, attributes: shaped(cls, marks.fields.get(entry.id)) }; }),
  };
  for (const method of cls.methods.values()) method.member = { attributes: shaped(cls, marks.methods.get(method.id)) };
  return cls;
}

function readValue(vm, cls, given, type) {
  const { dex } = cls, { kind, value } = given;
  if (kind === 0x17) return dex.string(value);
  if (kind === 0x18) return vm.mirror(dex.type(value));
  if (kind === 0x1b || kind === 0x19) {
    const field = dex.field(value), holder = field && vm.find(field.owner);
    if (!holder) return field ? make(field.owner, "enum", { name: field.name, ordinal: 0 }) : null;
    vm.initialize(holder);
    return holder.statics.get(holder.slots.get(`${field.name}:${field.type}`)) ?? null;
  }
  if (kind === 0x1c) {
    const inner = type[0] === "[" ? type.slice(1) : "Ljava/lang/Object;", array = vm.newArray(`[${inner}`, value.length);
    value.forEach((one, i) => { array.data[i] = vm.toRaw(inner, readValue(vm, cls, one, inner)); });
    return array;
  }
  if (kind === 0x1d) return markObject(cls, value);
  if (kind === 0x1f) return value;
  return value;
}

const markObject = (cls, mark) => make(mark.type, "mark", { cls, mark });
export function markValue(vm, object, name, returns) {
  const { cls, mark } = object.n;
  if (name === "annotationType") return vm.mirror(mark.type);
  if (name === "toString") return `@${mark.type.slice(1, -1).replaceAll("/", ".")}`;
  if (name === "hashCode") return 1;
  const face = vm.find(mark.type), type = returns === "?" ? [...(face?.methods.values() ?? [])].find((m) => m.name === name)?.proto.returns ?? "Ljava/lang/Object;" : returns;
  if (mark.values.has(name)) return readValue(vm, cls, mark.values.get(name), type);
  const usual = face && marksOf(face).cls.find((one) => one.type === "Ldalvik/annotation/AnnotationDefault;")?.values.get("value")?.value;
  if (usual?.values?.has(name)) return readValue(vm, face, usual.values.get(name), type);
  return undefined;
}

const shown = (cls, marks) => (marks ?? []).filter((one) => one.visibility === 1).map((one) => markObject(cls, one));
function marksOn(vm, object) {
  if (object.kind === "class") { const cls = vm.find(object.n); return cls ? shown(cls, marksOf(cls).cls) : []; }
  if (object.kind === "field") { const { cls, name } = object.n; if (!cls) return []; for (const [id, marks] of marksOf(cls).fields) if (cls.dex.field(id)?.name === name) return shown(cls, marks); return []; }
  if (object.kind === "method") { const { method } = object.n; return method ? shown(method.cls, marksOf(method.cls).methods.get(method.id)) : []; }
  if (object.kind === "parameter") { const { method } = object.n.method.n; return method ? shown(method.cls, marksOf(method.cls).parameters.get(method.id)?.[object.n.i]) : []; }
  return [];
}
const array = (values) => new JArray(`[${MARK}`, values);
const find = (s, a, vm) => marksOn(vm, s).find((one) => one.type === a[0]?.n) ?? null;
const READS = new Map(Object.entries({
  getAnnotations: (s, a, vm) => array(marksOn(vm, s)), getDeclaredAnnotations: (s, a, vm) => array(marksOn(vm, s)), getAnnotation: find, getDeclaredAnnotation: find, isAnnotationPresent: (s, a, vm) => Boolean(find(s, a, vm)), getAnnotationsByType: (s, a, vm) => array(marksOn(vm, s).filter((one) => one.type === a[0]?.n)),
  getParameterAnnotations: (s, a, vm) => new JArray(`[[${MARK}`, s.n.parameters.map((_, i) => array(shown(s.n.method?.cls, s.n.method && marksOf(s.n.method.cls).parameters.get(s.n.method.id)?.[i])))),
}));

const dotted = (type) => type.slice(1, -1).replaceAll("/", ".");
function nesting(vm, type) {
  const cls = vm.find(type);
  if (!cls) { const at = type.lastIndexOf("$"); return { outer: at > 0 && type[0] === "L" ? `${type.slice(0, at)};` : null, member: at > 0, name: type.slice(at + 1, -1), method: null }; }
  if (cls.nesting) return cls.nesting;
  const marks = marksOf(cls).cls, value = (kind, name) => marks.find((one) => one.type === `Ldalvik/annotation/${kind};`)?.values.get(name);
  const own = value("InnerClass", "name"), holder = value("EnclosingClass", "value"), id = value("EnclosingMethod", "value"), method = id ? cls.dex.method(id.value) : null;
  return (cls.nesting = { flags: value("InnerClass", "accessFlags")?.value ?? null, inner: Boolean(own), outer: holder ? cls.dex.type(holder.value) : method?.owner ?? null, member: Boolean(holder), name: own?.kind === 0x17 ? cls.dex.string(own.value) : null, method });
}
function around(vm, type, start) {
  const { method } = nesting(vm, type), holder = method && (method.name === "<init>") === start ? vm.find(method.owner) : null;
  return holder ? methodObject(method.owner, method.name, method.parameters, holder.methods.get(method.key), method.returns) : null;
}
const isNameless = (vm, s) => { const { inner, name } = nesting(vm, s.n); return Boolean(inner) && !name; };
const NESTED = new Map(Object.entries({
  getModifiers: (s, a, vm) => Number(nesting(vm, s.n).flags ?? vm.find(s.n)?.info.access ?? 1) & 0xffff,
  getEnclosingMethod: (s, a, vm) => around(vm, s.n, false), getEnclosingConstructor: (s, a, vm) => around(vm, s.n, true), isAnonymousClass: (s, a, vm) => isNameless(vm, s), isMemberClass: (s, a, vm) => nesting(vm, s.n).member,
  isLocalClass: (s, a, vm) => { const { method, name } = nesting(vm, s.n); return Boolean(method && name); },
  getEnclosingClass: (s, a, vm) => { const { outer } = nesting(vm, s.n); return outer ? vm.mirror(outer) : null; }, getDeclaringClass: (s, a, vm) => { const { outer, member } = nesting(vm, s.n); return outer && member ? vm.mirror(outer) : null; },
  getSimpleName: (s, a, vm) => (isNameless(vm, s) ? "" : nesting(vm, s.n).inner ? nesting(vm, s.n).name : dotted(s.n).split(vm.find(s.n) ? "." : /[.$]/).pop()),
  getCanonicalName: (s, a, vm) => { const { method, outer, inner, name } = nesting(vm, s.n); if (isNameless(vm, s) || method) return null; return inner && outer ? dotted(s.n).replaceAll("$", ".") : vm.find(s.n) ? dotted(s.n) : dotted(s.n).replaceAll("$", "."); },
}));

export function shapedCall(kind, name) {
  if (!SHAPED.has(kind)) return null;
  const read = READS.get(name), nested = kind === "class" && NESTED.get(name);
  if (nested) return (s, a, vm, ref) => (s.n[0] === "L" ? nested : KINDS.get("class").get(name) ?? sharedKind("class", name))(s, a, vm, ref);
  if (read) return read;
  const found = /Generic|TypeParameters|Annotated|ParameterizedType|^getParameters$/.test(name) ? GENERIC_KINDS.get(kind)?.get(name) : null;
  if (!found) return null;
  return (s, a, vm, ref) => {
    const owner = s.kind === "class" ? vm.find(s.n) : s.kind === "field" ? s.n.cls ?? vm.find(s.n.owner) : (s.kind === "parameter" ? s.n.method.n : s.n).method?.cls;
    for (let cls = owner; cls; cls = cls.parent) shape(cls);
    return found(s, a, vm, ref);
  };
}
