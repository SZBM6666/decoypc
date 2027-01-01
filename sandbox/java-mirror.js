import { JArray } from "./phone-vm.js";
import { typeFacts } from "./java-real.js";

const J = (name) => `Ljava/${name};`;
const OBJECT = J("lang/Object");
const NAMES = new Map([["I", "int"], ["J", "long"], ["Z", "boolean"], ["B", "byte"], ["C", "char"], ["S", "short"], ["F", "float"], ["D", "double"], ["V", "void"]]);
const dotted = (type) => NAMES.get(type) ?? (type[0] === "[" ? type : type.slice(1, -1)).replaceAll("/", ".");
const classes = (vm, types) => new JArray("[Ljava/lang/Class;", types.map((type) => vm.mirror(type)));
const outer = (type) => { const at = type.lastIndexOf("$"); return at > 0 ? `${type.slice(0, at)};` : null; };
const FLAT = 0x411;
const factsOf = (type) => (type.length === 1 ? { access: FLAT, faces: [], parent: null, plain: 0, simple: true } : type[0] === "[" ? { access: FLAT, faces: ["Ljava/lang/Cloneable;", "Ljava/io/Serializable;"], parent: OBJECT, plain: 0 } : typeFacts(type));
const refused = (vm, s, given) => vm.error(J("lang/NoSuchMethodException"), `${dotted(s.n)}.<init>(${given.map((one) => dotted(one?.n ?? OBJECT)).join(", ")})`);
const parameters = (value) => (value instanceof JArray ? [...value.data] : []);

const MIRROR = new Map(Object.entries({
  getModifiers: (facts) => facts.access, isInterface: (facts) => Boolean(facts.access & 0x200), isAnnotation: (facts) => Boolean(facts.access & 0x2000), isEnum: (facts) => Boolean(facts.access & 0x4000), isMemberClass: (facts, s) => s.n[0] === "L" && s.n.includes("$"), isRecord: (facts) => facts.parent === J("lang/Record"),
  getSuperclass: (facts, s, a, vm) => (facts.parent && !(facts.access & 0x200) ? vm.mirror(facts.parent) : null), getInterfaces: (facts, s, a, vm) => classes(vm, facts.faces), getPackageName: (facts, s) => { const element = s.n.replace(/^\[+/, ""); return element.length === 1 ? "java.lang" : dotted(element).replace(/\.?[^.]*$/, ""); },
  getEnclosingClass: (facts, s, a, vm) => { const around = s.n[0] === "L" ? outer(s.n) : null; return around ? vm.mirror(around) : null; }, isAssignableFrom: (facts, s, a, vm, ref, before) => (facts.simple || a[0]?.n.length === 1 ? a[0]?.n === s.n : before(s, a, vm, ref)),
  getConstructor: (facts, s, a, vm, ref, before) => { const given = parameters(a[0]); if (facts.access & 0x200 || s.n[0] !== "L" || !given.length && facts.plain !== 1) throw refused(vm, s, given); return before(s, a, vm, ref); },
  getDeclaredConstructor: (facts, s, a, vm, ref, before) => { const given = parameters(a[0]); if (facts.access & 0x200 || s.n[0] !== "L" || !given.length && !facts.plain) throw refused(vm, s, given); return before(s, a, vm, ref); },
  newInstance: (facts, s, a, vm, ref, before) => { if (facts.access & 0x600 || !facts.plain) throw vm.error(J("lang/InstantiationException"), dotted(s.n)); return before(s, a, vm, ref); },
}));

export function mirrored(name, before) {
  const answer = MIRROR.get(name);
  if (!answer || !before) return before;
  return (s, a, vm, ref) => {
    const own = vm.find(s.n), facts = own?.file && !typeFacts(s.n) ? null : factsOf(s.n);
    if (!facts) { const value = before(s, a, vm, ref); if (name === "getModifiers") return innerAccess(own) ?? value & ~0x20; return name === "getSuperclass" && own?.info.access & 0x200 ? null : value; }
    return answer(facts, s, a, vm, ref, before);
  };
}

function innerAccess(cls) {
  const inner = cls?.file?.attributes.get("InnerClasses");
  if (!inner || !cls.name.includes("$")) return null;
  const { file } = cls, { view } = file, many = view.getUint16(inner.at);
  for (let i = 0; i < many && i < 2000; i++) { const at = inner.at + 2 + i * 8; if (file.type(view.getUint16(at)) === cls.name) return view.getUint16(at + 6); }
  return null;
}

export const constructorName = (s) => (s.type === J("lang/reflect/Constructor") ? dotted(s.n.owner) : null);
export const absentType = (type) => /^Ljava\/(?:lang|util|io|net|nio|text|time|math|security|awt|beans|sql)\//.test(type) && !type.includes("$") && !typeFacts(type);
