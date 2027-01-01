import { define, iterate, list, make } from "./phone-java.js";
import { stream } from "./java-library.js";
import { typeFacts } from "./java-real.js";
import { JArray } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const R = (name) => J(`lang/reflect/${name}`);
const OBJECT = J("lang/Object");
const kinds = (given) => new Map(Object.entries(given).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));
const dotted = (type) => type.slice(1, -1).replaceAll("/", ".");

class Reader {
  constructor(vm, text, scope, place) { Object.assign(this, { vm, text, scope, place, at: 0 }); }

  held(key, build) {
    const known = (this.vm.generics ??= new Map());
    if (!known.has(key)) known.set(key, build());
    return known.get(key);
  }

  variable(name, bounds = []) { return this.held(`T${this.scope}:${name}`, () => make(R("TypeVariable"), "typevariable", { name, bounds, place: this.place })); }

  parameters() {
    const found = [];
    if (this.text[this.at] !== "<") return found;
    this.at++;
    while (this.at < this.text.length && this.text[this.at] !== ">") {
      const end = this.text.indexOf(":", this.at), name = this.text.slice(this.at, end), bounds = [];
      this.at = end;
      const variable = this.variable(name);
      while (this.text[this.at] === ":") { this.at++; if (this.text[this.at] !== ":") bounds.push(this.type()); }
      if (!variable.n.bounds.length) variable.n.bounds = bounds;
      found.push(variable);
    }
    this.at++;
    return found;
  }

  type() {
    const letter = this.text[this.at++];
    if (letter === "T") { const end = this.text.indexOf(";", this.at), name = this.text.slice(this.at, end); this.at = end + 1; return this.variable(name); }
    if (letter === "[") {
      const from = this.at, inner = this.type();
      if (inner.kind === "class") return this.vm.mirror(`[${inner.n}`);
      return this.held(`[${this.scope}${this.text.slice(from, this.at)}`, () => make(R("GenericArrayType"), "genericarray", inner));
    }
    if (letter !== "L") return this.vm.mirror(letter ?? "V");
    const from = this.at;
    let name = "", args = [], owner = null;
    for (;;) {
      const next = this.text[this.at];
      if (next === undefined) break;
      if (next === "<") {
        this.at++;
        args = [];
        while (this.at < this.text.length && this.text[this.at] !== ">") args.push(this.argument());
        this.at++;
      } else if (next === ".") { this.at++; owner = args.length ? this.made(name, args, owner, from) : this.vm.mirror(`L${name};`); name += "$"; args = []; } else if (next === ";") { this.at++; break; } else { name += next; this.at++; }
    }
    return args.length || owner?.kind === "parametrized" ? this.made(name, args, owner, from) : this.vm.mirror(`L${name};`);
  }

  made(name, args, owner, from) {
    const raw = this.vm.mirror(`L${name};`), cut = name.lastIndexOf("$");
    const key = `L${this.text.slice(from, this.at)}`;
    return this.held(/[<;]T/.test(key) ? this.scope + key : key, () => make(R("ParameterizedType"), "parametrized", { raw, args, owner: owner ?? (cut > 0 && this.vm.find(raw.n) ? this.vm.mirror(`L${name.slice(0, cut)};`) : null) }));
  }

  argument() {
    const letter = this.text[this.at];
    if (letter !== "*" && letter !== "+" && letter !== "-") return this.type();
    const from = this.at++;
    const bound = letter === "*" ? null : this.type(), object = this.vm.mirror(OBJECT);
    return this.held(`${this.scope}?${this.text.slice(from, this.at)}`, () => make(R("WildcardType"), "wildcard", { upper: letter === "+" ? [bound] : [object], lower: letter === "-" ? [bound] : [] }));
  }
}

const signatureOf = (file, attributes) => { const place = attributes?.get("Signature"); return place ? file.text(file.view.getUint16(place.at)) : null; };
const typesOf = (values) => new JArray(`[${R("Type")}`, values);

function classShape(vm, type) {
  const cls = vm.find(type), text = cls?.file ? signatureOf(cls.file, cls.file.attributes) : typeFacts(type)?.signature;
  if (!text) return null;
  const kept = cls?.file ? cls : ((vm.shapes ??= new Map()).get(type) ?? vm.shapes.set(type, {}).get(type));
  if (kept.shape) return kept.shape;
  const reader = new Reader(vm, text, type, vm.mirror(type));
  const shape = { parameters: reader.parameters(), above: reader.type(), faces: [] };
  while (reader.at < text.length) shape.faces.push(reader.type());
  return (kept.shape = shape);
}

function methodShape(vm, object) {
  const { method } = object.n, text = method?.member && signatureOf(method.cls.file, method.member.attributes);
  const plain = { variables: [], parameters: object.n.parameters.map((type) => vm.mirror(type)), returns: vm.mirror(object.n.returns ?? "V") };
  if (!text) return plain;
  const reader = new Reader(vm, text, `${method.cls.name}.${method.key}`, object), outer = classShape(vm, method.cls.name);
  const inside = new Map((outer?.parameters ?? []).map((one) => [one.n.name, one]));
  const own = Reader.prototype.variable;
  reader.known = new Set();
  reader.variable = function (name) { return !this.known.has(name) && inside.has(name) ? inside.get(name) : own.call(this, name); };
  for (const [, name] of (/^<(.*)>\(/.exec(text)?.[1] ?? "").matchAll(/(?:^|;)(\w+):/g)) reader.known.add(name);
  const variables = reader.parameters(), parameters = [];
  reader.at++;
  while (reader.at < text.length && text[reader.at] !== ")") parameters.push(reader.type());
  reader.at++;
  return { variables, parameters: parameters.length === plain.parameters.length ? parameters : plain.parameters, returns: reader.type() };
}

function fieldType(vm, object) {
  let cls = object.n.cls?.file ? object.n.cls : vm.find(object.n.owner);
  for (; cls?.file; cls = cls.parent) {
    const field = cls.file.fields.find((one) => one.name === object.n.name);
    if (!field) continue;
    const text = signatureOf(cls.file, field.attributes);
    if (!text) break;
    return new Reader(vm, text, cls.name, vm.mirror(cls.name)).type();
  }
  return vm.mirror(object.n.type);
}

const annotated = (type) => make(R(type?.kind === "parametrized" ? "AnnotatedParameterizedType" : type?.kind === "genericarray" ? "AnnotatedArrayType" : type?.kind === "wildcard" ? "AnnotatedWildcardType" : type?.kind === "typevariable" ? "AnnotatedTypeVariable" : "AnnotatedType"), "annotatedtype", type);
const annotatedList = (values) => new JArray(`[${R("AnnotatedType")}`, values.map(annotated));
const NO_MARKS = { getAnnotations: () => new JArray("[Ljava/lang/annotation/Annotation;", []), getDeclaredAnnotations: () => new JArray("[Ljava/lang/annotation/Annotation;", []), getAnnotation: () => null, getDeclaredAnnotation: () => null, isAnnotationPresent: () => false, getAnnotationsByType: () => new JArray("[Ljava/lang/annotation/Annotation;", []) };

export function nameOf(value) {
  if (value?.kind === "class") return value.n[0] === "[" ? `${nameOf({ kind: "class", n: value.n.slice(1) })}[]` : value.n.length === 1 ? ({ I: "int", J: "long", Z: "boolean", B: "byte", C: "char", S: "short", F: "float", D: "double", V: "void" })[value.n] : dotted(value.n);
  if (value?.kind === "parametrized") return `${nameOf(value.n.raw)}<${value.n.args.map(nameOf).join(", ")}>`;
  if (value?.kind === "genericarray") return `${nameOf(value.n)}[]`;
  if (value?.kind === "wildcard") return value.n.lower.length ? `? super ${nameOf(value.n.lower[0])}` : value.n.upper[0]?.n === OBJECT ? "?" : `? extends ${nameOf(value.n.upper[0])}`;
  return value?.n?.name ?? "";
}

const named = { getTypeName: (s) => nameOf(s), toString: (s) => nameOf(s) };
const parameterOf = (vm, method, i) => make(R("Parameter"), "parameter", { method, i, type: method.n.parameters[i] });
const marksOn = (vm, s) => {
  const { method } = s.n.method.n, file = method?.cls?.file;
  for (const name of ["RuntimeVisibleParameterAnnotations", "RuntimeInvisibleParameterAnnotations"]) {
    const place = method?.member?.attributes.get(name);
    if (!place) continue;
    const cursor = { at: place.at + 1 };
    for (let i = 0; i < file.bytes[place.at]; i++) { const count = file.view.getUint16(cursor.at); cursor.at += 2; const found = Array.from({ length: count }, () => file.annotation(cursor)); if (i === s.n.i) return found.map((one) => make(one.type, "annotation", one.values)); }
  }
  return [];
};

export const GENERIC_KINDS = kinds({
  parametrized: { getRawType: (s) => s.n.raw, getOwnerType: (s) => s.n.owner, getActualTypeArguments: (s) => typesOf(s.n.args), ...named },
  typevariable: { getName: (s) => s.n.name, getBounds: (s, a, vm) => typesOf(s.n.bounds.length ? s.n.bounds : [vm.mirror(OBJECT)]), getGenericDeclaration: (s) => s.n.place, getAnnotatedBounds: (s, a, vm) => annotatedList(s.n.bounds.length ? s.n.bounds : [vm.mirror(OBJECT)]), ...NO_MARKS, ...named },
  wildcard: { getUpperBounds: (s) => typesOf(s.n.upper), getLowerBounds: (s) => typesOf(s.n.lower), ...named },
  genericarray: { getGenericComponentType: (s) => s.n, ...named },
  annotatedtype: { getType: (s) => s.n, getAnnotatedOwnerType: () => null, getAnnotatedActualTypeArguments: (s) => annotatedList(s.n.kind === "parametrized" ? s.n.n.args : []), getAnnotatedGenericComponentType: (s) => annotated(s.n.n), getAnnotatedUpperBounds: (s) => annotatedList(s.n.n.upper ?? []), getAnnotatedLowerBounds: (s) => annotatedList(s.n.n.lower ?? []), getAnnotatedBounds: (s) => annotatedList(s.n.n.bounds ?? []), ...NO_MARKS },
  parameter: { getName: (s) => `arg${s.n.i}`, getType: (s, a, vm) => vm.mirror(s.n.type), getParameterizedType: (s, a, vm) => methodShape(vm, s.n.method).parameters[s.n.i], getAnnotatedType: (s, a, vm) => annotated(methodShape(vm, s.n.method).parameters[s.n.i]), getDeclaringExecutable: (s) => s.n.method, isNamePresent: () => false, isVarArgs: () => false, isSynthetic: () => false, isImplicit: () => false, getModifiers: () => 0, ...NO_MARKS, getAnnotation: (s, a, vm) => marksOn(vm, s).find((one) => one.type === a[0]?.n) ?? null, getDeclaredAnnotation: (s, a, vm) => marksOn(vm, s).find((one) => one.type === a[0]?.n) ?? null, isAnnotationPresent: (s, a, vm) => marksOn(vm, s).some((one) => one.type === a[0]?.n), getAnnotations: (s, a, vm) => new JArray("[Ljava/lang/annotation/Annotation;", marksOn(vm, s)), getDeclaredAnnotations: (s, a, vm) => new JArray("[Ljava/lang/annotation/Annotation;", marksOn(vm, s)) },
  class: {
    getGenericSuperclass: (s, a, vm) => { const cls = vm.find(s.n); const facts = typeFacts(s.n); if (s.n === OBJECT || s.n.length === 1 || (cls?.info.access ?? facts?.access ?? 0) & 0x200) return null; return classShape(vm, s.n)?.above ?? vm.mirror(cls?.info.parent ?? facts?.parent ?? OBJECT); },
    getGenericInterfaces: (s, a, vm) => typesOf(classShape(vm, s.n)?.faces ?? (vm.find(s.n)?.interfaces ?? typeFacts(s.n)?.faces ?? []).map((type) => vm.mirror(type))),
    getTypeParameters: (s, a, vm) => new JArray(`[${R("TypeVariable")}`, classShape(vm, s.n)?.parameters ?? []),
    getAnnotatedSuperclass: (s, a, vm) => { const above = GENERIC_KINDS.get("class").get("getGenericSuperclass")(s, a, vm); return above && annotated(above); },
    getAnnotatedInterfaces: (s, a, vm) => annotatedList([...GENERIC_KINDS.get("class").get("getGenericInterfaces")(s, a, vm).data]),
    getRecordComponents: (s, a, vm) => {
      const cls = vm.find(s.n);
      if (cls?.info.parent !== J("lang/Record")) return null;
      return new JArray(`[${R("RecordComponent")}`, cls.file.fields.filter((one) => !(one.access & 8)).map((one) => make(R("RecordComponent"), "recordpart", { name: one.name, type: one.type, owner: s.n })));
    },
  },
  recordpart: { getName: (s) => s.n.name, getType: (s, a, vm) => vm.mirror(s.n.type), getGenericType: (s, a, vm) => fieldType(vm, s), getAnnotatedType: (s, a, vm) => annotated(fieldType(vm, s)), getAccessor: (s, a, vm) => vm.invoke(vm.mirror(s.n.owner), "getMethod", [s.n.name, new JArray("[Ljava/lang/Class;", [])]), getDeclaringRecord: (s, a, vm) => vm.mirror(s.n.owner), ...NO_MARKS },
  method: {
    getGenericReturnType: (s, a, vm) => methodShape(vm, s).returns, getGenericParameterTypes: (s, a, vm) => typesOf(methodShape(vm, s).parameters), getGenericExceptionTypes: () => typesOf([]), getTypeParameters: (s, a, vm) => new JArray(`[${R("TypeVariable")}`, methodShape(vm, s).variables),
    getParameters: (s, a, vm) => new JArray(`[${R("Parameter")}`, s.n.parameters.map((_, i) => parameterOf(vm, s, i))), getAnnotatedReturnType: (s, a, vm) => annotated(methodShape(vm, s).returns), getAnnotatedParameterTypes: (s, a, vm) => annotatedList(methodShape(vm, s).parameters), getAnnotatedReceiverType: () => null, isVarArgs: (s) => Boolean((s.n.method?.access ?? 0) & 0x80), isDefault: (s) => Boolean(s.n.method?.offset && s.n.method.cls.info.access & 0x200 && !(s.n.method.access & 8)),
    getParameterAnnotations: (s, a, vm) => new JArray("[[Ljava/lang/annotation/Annotation;", s.n.parameters.map((_, i) => new JArray("[Ljava/lang/annotation/Annotation;", marksOn(vm, parameterOf(vm, s, i))))),
  },
  field: { getGenericType: (s, a, vm) => fieldType(vm, s), getAnnotatedType: (s, a, vm) => annotated(fieldType(vm, s)) },
  services: { iterator: (s, a, vm) => iterate(startAll(vm, s)), forEach: (s, a, vm) => { for (const one of startAll(vm, s)) vm.invoke(a[0], "accept", [one]); }, findFirst: (s, a, vm) => make(J("util/Optional"), "optional", startAll(vm, s)[0] ?? null), stream: (s, a, vm) => stream(s.n.names.map((name) => make(J("util/ServiceLoader$Provider"), "service", { type: name, loader: s })).filter((one) => vm.find(one.n.type))), reload: (s) => { s.n.made = null; }, spliterator: (s, a, vm) => vm.invoke(list(startAll(vm, s)), "spliterator", []), toString: (s) => `java.util.ServiceLoader[${dotted(s.n.face)}]` },
  service: { type: (s, a, vm) => vm.mirror(s.n.type), get: (s, a, vm) => vm.construct(s.n.type) },
});

function startAll(vm, s) { return (s.n.made ??= s.n.names.filter((name) => vm.find(name)).map((name) => vm.construct(name))); }

function servicesOf(vm, face) {
  const names = new Set();
  for (const text of vm.world.packageTexts(`META-INF/services/${dotted(face)}`)) for (const line of text.split(/\r?\n/)) { const name = line.replace(/#.*$/, "").trim(); if (/^[\w$.]+$/.test(name)) names.add(`L${name.replaceAll(".", "/")};`); }
  return make(J("util/ServiceLoader"), "services", { face, names: [...names].slice(0, 200), made: null });
}

export function genericCalls() {
  const H = new Map();
  const load = (s, a, vm) => servicesOf(vm, (a[0]?.kind === "class" ? a[0] : a[1])?.n ?? OBJECT);
  define(H, J("util/ServiceLoader"), { load, loadInstalled: load });
  return H;
}

