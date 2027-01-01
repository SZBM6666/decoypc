const OPERATORS = { 0: "ctor", 1: "dtor", 2: "new", 3: "delete", 4: "=", 5: ">>", 6: "<<", 7: "!", 8: "==", 9: "!=", A: "[]", B: "bool", R: "()", _D: "vdtor", _7: "vtable" };
const BIG = new Set(["_J", "_K", "N", "O"]);
const SLOTS = { fpos: 6, locale: 2, istreambuf_iterator: 2, ostreambuf_iterator: 2, exception_ptr: 2, function: 10 };

class Reader {
  constructor(text) { this.text = text; this.at = 0; this.names = []; this.types = []; }
  peek(size = 1) { return this.text.substr(this.at, size); }
  take(size = 1) { const part = this.peek(size); if (part.length < size) throw new Error("short"); this.at += size; return part; }
  eat(part) { if (!this.text.startsWith(part, this.at)) return false; this.at += part.length; return true; }
  keep(name) { if (this.names.length < 10 && !this.names.some((one) => one.raw === name.raw)) this.names.push(name); return name; }
  fragment() {
    const from = this.at;
    if (/\d/.test(this.peek())) return this.names[Number(this.take())];
    if (this.eat("?$")) {
      const { names, types } = this;
      this.names = []; this.types = [];
      const name = this.simple(), given = [];
      while (!this.eat("@")) given.push(this.templateValue());
      this.names = names; this.types = types;
      return this.keep({ name, given, raw: this.text.slice(from, this.at) });
    }
    if (this.eat("?A")) { this.simple(); return this.keep({ name: "", raw: this.text.slice(from, this.at) }); }
    const name = this.simple();
    return this.keep({ name, raw: `${name}@` });
  }
  simple() { const end = this.text.indexOf("@", this.at); if (end < 0) throw new Error("open"); const name = this.text.slice(this.at, end); this.at = end + 1; return name; }
  templateValue() {
    if (this.eat("$0")) return this.number();
    if (this.eat("$$V")) return "";
    return this.type();
  }
  number() { const minus = this.eat("?"); if (/\d/.test(this.peek())) return (Number(this.take()) + 1) * (minus ? -1 : 1); return parseInt(this.simple().replace(/[A-P]/g, (c) => (c.charCodeAt(0) - 65).toString(16)) || "0", 16) * (minus ? -1 : 1); }
  scope() { const parts = []; while (!this.eat("@")) parts.push(this.fragment()); return parts; }
  type() {
    const first = this.take();
    if (/\d/.test(first)) return this.types[Number(first)];
    if ("CDEFGHIJKMNOX".includes(first)) return first;
    if (first === "_") return first + this.take();
    if (first === "?") { this.take(); return this.type(); }
    if (first === "W") { this.take(); this.scope(); return "e"; }
    if ("TUV".includes(first)) return this.scope()[0].name;
    if (first === "$") { if (this.eat("$Q")) { this.eat("E"); this.take(); return `p${this.type()}`; } if (this.eat("$A6")) return this.callable(); if (this.eat("$C")) { this.take(); return this.type(); } throw new Error("kind"); }
    if ("PQRSAB".includes(first)) {
      if (this.eat("6")) return this.callable();
      if (this.eat("8")) { this.scope(); this.eat("E"); this.take(); return this.callable(); }
      this.eat("E"); this.eat("I");
      this.take();
      return `p${this.type()}`;
    }
    throw new Error("kind");
  }
  callable() { this.take(); if (!this.eat("@")) this.type(); this.list(); return "f"; }
  list() {
    const all = [];
    if (this.eat("X")) { this.eat("Z"); return all; }
    while (!this.eat("@")) {
      if (this.eat("Z")) return Object.assign(all, { open: true });
      const from = this.at, type = this.type();
      if (this.at - from > 1 && this.types.length < 10) this.types.push(type);
      all.push(type);
    }
    this.eat("Z");
    return all;
  }
}

export const slotsOf = (type, is64) => (is64 ? 1 : BIG.has(type) ? 2 : SLOTS[type] ?? 1);

export function readMangled(text) {
  if (text[0] !== "?") return null;
  const reader = new Reader(text);
  reader.at = 1;
  try {
    let method;
    if (reader.eat("?")) { const code = reader.eat("_") ? `_${reader.take()}` : reader.take(); if (code === "$") { reader.at -= 2; method = reader.fragment().name; } else method = OPERATORS[code] ?? code; } else method = reader.fragment().name;
    const from = reader.at, scope = reader.scope(), place = text.slice(from, reader.at), owner = scope[0] ?? { name: "" };
    const found = { text, method, place, owner: owner.name, given: owner.given ?? [], scope: scope.map((part) => part.name) }, access = reader.take();
    if (/[0-7]/.test(access)) return { ...found, data: true };
    const member = !/[CDKLSTYZ]/.test(access);
    if (member) { if (/[GHOPWX]/.test(access)) reader.number(); reader.eat("E"); reader.take(); }
    const convention = reader.take(), hidden = !reader.eat("@") && /^\?A[VUT]/.test(reader.peek(3));
    if (hidden || !/^(?:ctor|dtor)$/.test(method)) reader.type();
    return { ...found, member, convention, hidden, args: reader.list() };
  } catch { return null; }
}

const counts = new Map();
export function argumentsOf(name, is64) {
  const key = `${is64}${name}`;
  if (!counts.has(key)) {
    const found = readMangled(name);
    counts.set(key, !found || found.data ? undefined : found.convention === "A" || found.args.open ? 0 : found.args.reduce((sum, type) => sum + slotsOf(type, is64), found.hidden ? 1 : 0));
  }
  return counts.get(key);
}
