import { Blank, Com, Trouble, collection, createCom, getObject } from "./com.js";
import { Pattern } from "./pattern.js";
import { REPLY } from "./pc.js";
import { Halt, baseName, decodeEncoded, finish, folderName, latin1, openScript } from "./shells.js";
import { connect, laterJavaScript, runMarkup, waited } from "./tools.js";

class SyntaxProblem extends Error {}
class Quit { constructor(code) { this.code = code; } }
class Nothing { toString() { return ""; } }
const NOTHING = new Nothing();
class Grid {
  constructor(bounds, data = null) { this.bounds = bounds; this.data = data ?? new Array(bounds.reduce((n, b) => n * (b + 1), 1)); }
  at(index) { let place = 0; if (index.length !== this.bounds.length) throw new Trouble("Subscript out of range", 9); for (let i = index.length - 1; i >= 0; i--) { const n = Math.round(number(index[i])); if (n < 0 || n > this.bounds[i]) throw new Trouble(`Subscript out of range: '[number: ${n}]'`, 9); place = place * (this.bounds[i] + 1) + n; } return place; }
}
const listOf = (items) => new Grid([items.length - 1], items);
class Instance { constructor(shape) { this.shape = shape; this.fields = new Map(); } }
class Routine { constructor(node, self = null) { this.node = node; this.self = self; } }

const TOKEN = /[ \t\u00a0]+|_[ \t]*\r?\n|('[^\n]*|rem(?=[ \t\r\n]|$)[^\n]*)|"((?:[^"\n]|"")*)("?)|(&h[0-9a-f]+&?|&o?[0-7]+&?)(?!(?!_[ \t]*\r?\n)[\w])|(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|#([^#\n]+)#|\[([^\]\n]*)\]|([A-Za-z_\u00aa-\uffff][\w\u00aa-\uffff]*)|(<>|><|<=|=<|>=|=>|[-+*/\\^&=<>().,])|(\r?\n|:)|([\s\S])/giy;
function tokens(source, tick) {
  const out = [];
  let line = 1;
  TOKEN.lastIndex = 0;
  for (let m; TOKEN.lastIndex < source.length && (m = TOKEN.exec(source)); ) {
    tick();
    if (m[1] !== undefined) { if (/^rem/i.test(m[1]) && out.length && out.at(-1).t !== "end" && !/^(?:then|else)$/.test(out.at(-1).v)) { TOKEN.lastIndex = m.index + 3; out.push({ t: "name", v: "rem", raw: m[1].slice(0, 3), line }); } continue; }
    if (m[2] !== undefined) { if (!m[3]) throw new SyntaxProblem(`Line ${line}: The text has no end`); out.push({ t: "const", v: m[2].replace(/""/g, '"'), line }); } else if (m[4]) { const plain = m[4].replace(/&$/, ""), v = /^&h/i.test(plain) ? parseInt(plain.slice(2), 16) : parseInt(plain.replace(/^&o?/i, ""), 8); out.push({ t: "const", v: /^&h/i.test(plain) && plain.length <= 6 && !m[4].endsWith("&") && v > 32767 ? v - 65536 : v | 0, line }); } else if (m[5]) out.push({ t: "const", v: Number(m[5]), line }); else if (m[6]) out.push({ t: "const", v: date(m[6]), line });
    else if (m[7] !== undefined) out.push({ t: "name", v: m[7].toLowerCase(), raw: m[7], held: true, line }); else if (m[8]) out.push({ t: "name", v: m[8].toLowerCase(), raw: m[8], line, tight: source[m.index - 1] === "." }); else if (m[9]) out.push({ t: "op", v: { "><": "<>", "=<": "<=", "=>": ">=" }[m[9]] ?? m[9], line, gap: /\s/.test(source[m.index - 1] ?? " "), next: /\s/.test(source[TOKEN.lastIndex] ?? " ") }); else if (m[10]) { out.push({ t: "end", v: m[10], line }); if (m[10] !== ":") line++; } else if (m[11] && m[11] !== "\r" && m[11] !== "\ufeff" && m[11] !== "\0" && m[11] !== "\x1a") throw new SyntaxProblem(`Line ${line}: Unexpected ${JSON.stringify(m[11])}`); else if (m[0].includes("\n")) line++;
  }
  out.push({ t: "end", v: "\n", line, last: true });
  return out;
}

const LEVELS = [["imp"], ["eqv"], ["xor"], ["or"], ["and"]];
const COMPARE = new Set(["=", "<>", "<", ">", "<=", ">=", "is"]);
class Parser {
  constructor(list, tick) { this.list = list; this.i = 0; this.tick = tick; this.deep = 0; }
  get now() { return this.list[this.i]; }
  fail(what) { throw new SyntaxProblem(`Line ${this.now?.line ?? "?"}: ${what}${this.now && !this.now.last ? ` near ${String(this.now.raw ?? this.now.v).slice(0, 40).trim()}` : ""}`); }
  is(value) { const t = this.now; return t.t !== "const" && !t.held && t.v === value; }
  take(value) { if (!this.is(value)) return false; this.i++; return true; }
  need(value) { if (!this.take(value)) this.fail(`Expected ${value}`); }
  name() { const t = this.now; if (t.t !== "name") this.fail("Expected a name"); this.i++; return t.v; }
  ends() { while (this.now.t === "end" && !this.now.last) this.i++; }
  over() { return this.now.t === "end"; }
  program() { const list = this.statements(() => false); if (!this.now.last) this.fail("Unexpected text"); return list; }
  statements(stop) {
    if (++this.deep > 200) this.fail("The code is nested too deeply");
    const list = [];
    for (;;) {
      this.ends(); this.tick();
      if (this.now.last || stop()) { this.deep--; return list; }
      const line = this.now.line, node = this.statement();
      if (node) { node.line = line; list.push(node); }
      if (!this.over() && !(this.inline && this.is("else"))) this.fail("Expected the end of the statement");
    }
  }
  closes(...words) { return () => { const t = this.now, next = this.list[this.i + 1]; return words.some((w) => { const [a, b] = w.split(" "); return this.is(a) && (!b || (next.t === "name" && next.v === b)); }); }; }
  block(...words) { const before = this.inline; this.inline = false; const list = this.statements(this.closes(...words)); this.inline = before; return list; }
  finish(words) { for (const word of words.split(" ")) this.need(word); }

  statement() {
    const t = this.now;
    if (t.t === "op" && t.v === ".") return this.simple();
    if (t.t !== "name") this.fail("Expected a statement");
    if (t.held) return this.simple();
    const next = this.list[this.i + 1];
    if (next.t === "op" && (next.v === "=" || next.v === "." && !next.gap)) return this.simple();
    switch (t.v) {
      case "dim": this.i++; return this.dims();
      case "redim": { this.i++; const keep = this.take("preserve"), items = []; do { const target = this.name(); this.need("("); items.push([target, this.args(")")]); } while (this.take(",")); return { k: "redim", keep, items }; }
      case "const": { this.i++; const items = []; do { const name = this.name(); this.need("="); items.push([name, this.expr()]); } while (this.take(",")); return { k: "const", items }; }
      case "set": case "let": { this.i++; const target = this.reference(); this.need("="); return { k: "assign", target, value: this.expr(), set: t.v === "set" }; }
      case "call": { this.i++; const target = this.reference(); return { k: "do", target }; }
      case "if": return this.condition();
      case "for": return this.loop();
      case "do": {
        this.i++;
        const test = () => { const word = this.is("while") ? "while" : this.is("until") ? "until" : null; if (!word) return null; this.i++; return { until: word === "until", a: this.expr() }; };
        const before = test(), body = this.block("loop"); this.need("loop");
        return { k: "loop", before, body, after: test() };
      }
      case "while": { this.i++; const a = this.expr(), body = this.block("wend"); this.need("wend"); return { k: "loop", before: { until: false, a }, body, after: null, wend: true }; }
      case "select": {
        this.i++; this.need("case");
        const value = this.expr(), cases = [];
        this.ends();
        while (this.take("case")) { if (this.take("else")) { cases.push([null, this.block("case", "end select")]); continue; } const tests = []; do tests.push(this.expr()); while (this.take(",")); cases.push([tests, this.block("case", "end select")]); }
        this.finish("end select");
        return { k: "select", value, cases };
      }
      case "with": { this.i++; const a = this.expr(), body = this.block("end with"); this.finish("end with"); return { k: "with", a, body }; }
      case "on": { this.i++; this.need("error"); if (this.take("resume")) { this.need("next"); return { k: "resume", on: true }; } this.need("goto"); this.i++; return { k: "resume", on: false }; }
      case "exit": this.i++; return { k: "exit", what: this.name() };
      case "option": this.i++; this.name(); return null;
      case "erase": this.i++; return { k: "erase", name: this.name() };
      case "randomize": this.i++; return { k: "randomize", a: this.over() ? null : this.expr() };
      case "stop": this.i++; return null;
      case "public": case "private": case "sub": case "function": case "property": case "class": return this.declare();
      default: return this.simple();
    }
  }
  dims() { const items = []; do { const name = this.name(); items.push([name, this.take("(") ? this.args(")") : null]); } while (this.take(",")); return { k: "dim", items }; }
  declare() {
    let normal = false;
    if (this.is("public") || this.is("private")) { this.i++; if (this.is("default")) { this.i++; normal = true; } if (this.is("const")) return this.statement(); if (!this.is("sub") && !this.is("function") && !this.is("property") && !this.is("class")) return this.dims(); }
    const kind = this.name();
    if (kind === "class") { const title = this.now.raw, name = this.name(), body = this.block("end class"); this.finish("end class"); return { k: "class", name, title, body }; }
    let mode = kind;
    if (kind === "property") mode = this.name();
    const name = this.name(), params = [];
    if (this.take("(")) while (!this.take(")")) { const copy = this.take("byval"); if (!copy) this.take("byref"); const item = { name: this.name(), copy }; if (this.take("(")) this.need(")"); params.push(item); this.take(","); }
    const before = this.inline; this.inline = false;
    const body = this.statements(this.closes(`end ${kind}`));
    this.inline = before;
    this.finish(`end ${kind}`);
    return { k: "routine", name, params, body, mode, normal };
  }
  condition() {
    this.need("if");
    const parts = [[this.expr(), null]];
    let other = null;
    this.take("then");
    if (!this.over() || this.now.v === ":") {
      const before = this.inline;
      this.inline = true;
      const line = this.now.line, short = () => { const list = []; for (;;) { while (this.now.t === "end" && this.now.v === ":") this.i++; if (this.over() || this.is("else") || this.is("end") || this.is("elseif")) break; list.push(this.statement()); if (this.now.t === "end" && this.now.v === ":") continue; break; } return list.filter(Boolean); };
      parts[0][1] = short();
      while (this.is("elseif")) { this.i++; const test = this.expr(); this.take("then"); parts.push([test, short()]); }
      if (this.take("else")) other = short();
      if (this.is("end") && this.list[this.i + 1].v === "if" && this.now.line === line) this.i += 2;
      this.inline = before;
      return { k: "if", parts, other };
    }
    parts[0][1] = this.block("elseif", "else", "end if");
    for (;;) {
      if (this.take("elseif")) { const test = this.expr(); this.take("then"); parts.push([test, this.block("elseif", "else", "end if")]); } else if (this.take("else")) { if (this.is("if") && this.now.line === this.list[this.i - 1].line) { other = [this.statement()]; this.ends(); } else other = this.block("end if"); } else { this.finish("end if"); return { k: "if", parts, other }; }
    }
  }
  loop() {
    this.need("for");
    if (this.take("each")) { const name = this.name(); this.need("in"); const list = this.expr(), body = this.block("next"); this.need("next"); if (this.now.t === "name") this.i++; return { k: "each", name, list, body }; }
    const name = this.name(); this.need("=");
    const from = this.expr(); this.need("to");
    const to = this.expr(), step = this.take("step") ? this.expr() : null, body = this.block("next");
    this.need("next"); if (this.now.t === "name") this.i++;
    return { k: "for", name, from, to, step, body };
  }
  simple() {
    const target = this.reference(true);
    if (this.take("=")) return { k: "assign", target, value: this.expr(), set: false };
    if (this.over() || this.is("else") || (this.inline && this.is("end"))) return { k: "do", target: target.k === "call" && target.args.length === 1 && target.args[0].k === "name" ? { ...target, args: [{ k: "group", a: target.args[0] }] } : target };
    let args = [];
    if (target.k === "call" && target.args.length === 1 && !target.closed) { this.i = target.from; args = this.args(null); return { k: "do", target: { k: "call", a: target.a, args } }; }
    args = this.args(null);
    return { k: "do", target: { k: "call", a: target, args } };
  }
  args(close) {
    const list = [];
    for (;;) {
      if (close ? this.take(close) : this.over() || this.is("else")) return list;
      if (this.take(",")) { list.push({ k: "const", v: undefined, blank: true }); continue; }
      list.push(this.expr());
      if (close ? this.take(close) : this.over() || this.is("else")) return list;
      this.need(",");
    }
  }
  reference(statement = false) {
    let node;
    const t = this.now;
    if (t.t === "op" && t.v === ".") node = { k: "with-self" }; else if (this.take("new")) node = { k: "new", name: this.name() }; else node = { k: "name", name: this.name() };
    return this.tail(node, statement);
  }
  tail(start, statement) {
    let node = start;
    for (;;) {
      const t = this.now;
      if (t.t !== "op") return node;
      if (t.v === "." && statement && t.gap && !t.next && node.k !== "with-self") return node;
      if (t.v === ".") { this.i++; const m = this.now; if (m.t !== "name") this.fail("Expected a member name"); this.i++; node = { k: "member", a: node, name: m.v, raw: m.raw }; } else if (t.v === "(") {
        const from = this.i;
        if (statement && t.gap) { let depth = 0, j = this.i; do { const x = this.list[j++]; if (x.t === "op" && x.v === "(") depth++; else if (x.t === "op" && x.v === ")") depth--; else if (x.last) break; } while (depth); const after = this.list[j]; if (after.t !== "end" && !(after.t === "op" && (after.v === "=" || after.v === "." || after.v === "(")) && !(after.t === "name" && after.v === "else")) return node; }
        this.i++;
        node = { k: "call", a: node, args: this.args(")"), from };
      } else return node;
    }
  }

  expr() { if (++this.deep > 300) this.fail("The code is nested too deeply"); this.tick(); const node = this.level(0); this.deep--; return node; }
  level(n) {
    if (n >= LEVELS.length) return this.not();
    let left = this.level(n + 1);
    while (LEVELS[n].some((w) => this.is(w))) { const op = this.now.v; this.i++; left = { k: "op", op, a: left, b: this.level(n + 1) }; }
    return left;
  }
  not() { if (this.take("not")) return { k: "not", a: this.not() }; return this.compare(); }
  compare() { let left = this.concat(); while (this.now.t !== "const" && !this.now.held && COMPARE.has(this.now.v)) { const op = this.now.v; this.i++; left = { k: "op", op, a: left, b: this.is("not") ? this.not() : this.concat() }; } return left; }
  chain(next, ...ops) { let left = next.call(this); while (this.now.t !== "const" && !this.now.held && ops.includes(this.now.v)) { const op = this.now.v; this.i++; left = { k: "op", op, a: left, b: next.call(this) }; } return left; }
  concat() {
    const parts = [this.sum()];
    while (this.now.t === "op" && this.now.v === "&") { this.i++; this.tick(); parts.push(this.sum()); }
    return parts.length === 1 ? parts[0] : { k: "join", parts };
  }
  sum() { return this.chain(this.mod, "+", "-"); }
  mod() { return this.chain(this.whole, "mod"); }
  whole() { return this.chain(this.product, "\\"); }
  product() { return this.chain(this.sign, "*", "/"); }
  sign() { if (this.take("-")) return { k: "minus", a: this.sign() }; if (this.take("+")) return this.sign(); if (this.is("not")) return this.not(); return this.power(); }
  power() { const left = this.atom(); if (this.now.t === "op" && this.now.v === "^") { this.i++; return { k: "op", op: "^", a: left, b: this.sign() }; } return left; }
  atom() {
    const t = this.now;
    if (t.t === "const") { this.i++; return { k: "const", v: t.v }; }
    if (t.t === "op" && t.v === "(") { this.i++; const a = this.expr(); this.need(")"); return this.tail({ k: "group", a }); }
    if (t.t === "end") this.fail("Expected an expression");
    if (!t.held && Object.hasOwn(WORDS, t.v)) { this.i++; return { k: "const", v: WORDS[t.v] }; }
    return this.reference();
  }
}
const WORDS = { true: true, false: false, empty: undefined, null: null, nothing: NOTHING };

const pad = (n) => String(n).padStart(2, "0");
const showDate = (d) => { const time = d.getHours() || d.getMinutes() || d.getSeconds(), clock = `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getHours() < 12 ? "AM" : "PM"}`; return d.getFullYear() === 1899 ? clock : `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}${time ? ` ${clock}` : ""}`; };
const settle = (v) => (v instanceof Com && v.item ? settle(v.item.get()) : v instanceof Instance ? v.normal?.() : v);
const shownNumber = (v) => {
  if (Number.isInteger(v) && Math.abs(v) < 1e15 || !Number.isFinite(v)) return String(v);
  const [digits, power] = Number(v.toPrecision(15)).toExponential().split("e"), places = Math.max(0, digits.replace(/[-.]/g, "").length - 1 - Number(power));
  if (Math.abs(v) < 1e15 && places <= 15) return Number(v.toPrecision(15)).toFixed(places);
  return `${digits}E${power[0]}${power.slice(1).padStart(2, "0")}`;
};
export function string(given) {
  const v = settle(given);
  if (typeof v === "string") return v;
  if (v === undefined || v === NOTHING || v instanceof Blank) return "";
  if (v === null) throw new Trouble("Invalid use of Null", 94);
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return shownNumber(v);
  if (v instanceof Date) return showDate(v);
  if (v instanceof Uint8Array) return latin1(v);
  if (v instanceof Com) return "";
  throw new Trouble("Type mismatch", 13);
}
const DAY = 86400000, ZERO = new Date(1899, 11, 30).getTime();
function number(given) {
  const v = settle(given);
  if (typeof v === "number") return v;
  if (v === undefined || v === NOTHING || v instanceof Blank) return 0;
  if (typeof v === "boolean") return v ? -1 : 0;
  if (v instanceof Date) return (v.getTime() - ZERO) / DAY;
  if (typeof v === "string") { const plain = v.trim().replace(/,(?=\d{3})/g, ""); if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(plain)) return Number(plain); if (/^&h[0-9a-f]+&?$/i.test(plain)) return parseInt(plain.slice(2), 16) | 0; if (/^&o[0-7]+&?$/i.test(plain)) return parseInt(plain.slice(2), 8); if (v.includes(REPLY)) return 0; }
  if (v === null) throw new Trouble("Invalid use of Null", 94);
  if (v instanceof Com) return 0;
  throw new Trouble(`Type mismatch: '${typeof v === "string" ? `[string: "${v.slice(0, 20)}"]` : "object"}'`, 13);
}
const truth = (v) => (v === null ? false : typeof v === "boolean" ? v : typeof v === "string" && /^(?:true|false)$/i.test(v) ? /^t/i.test(v) : number(v) !== 0);
const whole = (v) => { const n = number(v), r = Math.round(n); return Math.abs(n % 1) === 0.5 && r % 2 ? r - 1 : r; };
const even = (n) => { const r = Math.round(n); return Math.abs(n % 1) === 0.5 && r % 2 ? r - 1 : r; };
function compare(a, b) {
  const x = settle(a), y = settle(b);
  if (typeof x === "string" && typeof y === "string") return x < y ? -1 : x > y ? 1 : 0;
  if ((typeof x === "string" && y === undefined) || (typeof y === "string" && x === undefined)) { const s = string(x), t = string(y); return s < t ? -1 : s > t ? 1 : 0; }
  if (typeof x === "string" && typeof y === "number") { try { return number(x) - y; } catch { return 1; } }
  if (typeof y === "string" && typeof x === "number") { try { return x - number(y); } catch { return -1; } }
  if (typeof x === "string" || typeof y === "string") { const s = string(x), t = string(y); return s < t ? -1 : s > t ? 1 : 0; }
  return number(x) - number(y);
}
const kindOf = (v) => (v === undefined ? "Empty" : v === null ? "Null" : v === NOTHING ? "Nothing" : typeof v === "string" ? "String" : typeof v === "boolean" ? "Boolean" : typeof v === "number" ? (Number.isInteger(v) && Math.abs(v) < 2147483648 ? (Math.abs(v) < 32768 ? "Integer" : "Long") : "Double") : v instanceof Date ? "Date" : v instanceof Grid ? "Variant()" : v instanceof Uint8Array ? "Byte()" : v instanceof Com ? ({ Folder: "Folder", File: "File", "WScript.Shell": "IWshShell3", RegExp: "IRegExp2", "Scripting.FileSystemObject": "FileSystemObject" }[v.name] ?? v.name) : v instanceof Instance ? v.shape.title : "Object");
const VAR = { Empty: 0, Null: 1, Integer: 2, Long: 3, Double: 5, Date: 7, String: 8, Boolean: 11, "Variant()": 8204, "Byte()": 8209 };

class Machine {
  constructor(session, proc, options) {
    this.session = session; this.pc = session.pc; this.proc = proc; this.options = options; this.out = []; this.globals = new Map(); this.routines = new Map(); this.classes = new Map(); this.random = 0x50000; this.frame = { vars: this.globals, resume: false, self: null, withs: [] }; this.calls = 0; this.main = this.frame;
    this.error = new Com("Err", { Number: 0, Description: "", Source: "", HelpFile: "", HelpContext: 0, Clear: () => this.clear(), Raise: (n, source, what) => { throw Object.assign(new Trouble(string(what ?? `Error ${n}`), number(n)), { source: source === undefined ? undefined : string(source) }); } }, { get: () => this.error.get("Number"), set: () => {} });
  }
  clear() { this.error.set("Number", 0); this.error.set("Description", ""); this.error.set("Source", ""); }
  print(value) { if (this.options.live) this.pc.print(`${value}\n`); else { this.session.spend(value.length); this.out.push(`${value}\r\n`); } }
  tick() { this.session.tick(); }
  parse(source) { return new Parser(tokens(source, () => this.session.tick()), () => this.session.tick()).program(); }

  hoist(list) { for (const node of list) if (node?.k === "routine") this.routines.set(node.name, new Routine(node)); else if (node?.k === "class") this.classes.set(node.name, this.shape(node)); }
  shape(node) {
    const shape = { title: node.title ?? node.name, fields: [], methods: new Map(), gets: new Map(), lets: new Map(), normal: null };
    for (const item of node.body) {
      if (item.k === "dim") shape.fields.push(...item.items); else if (item.k === "routine") { (item.mode === "get" ? shape.gets : item.mode === "let" || item.mode === "set" ? shape.lets : shape.methods).set(item.name, item); if (item.normal) shape.normal = item; }
    }
    return shape;
  }
  start(source) {
    const list = this.parse(source);
    this.hoist(list);
    return this.run(list);
  }
  dynamic(source, frame) {
    if (this.session.masked(source) || this.session.ran(source)) return;
    const list = this.parse(source), before = this.frame;
    this.hoist(list);
    this.frame = frame;
    try { return this.deeper(() => this.run(list)); } finally { this.frame = before; }
  }
  deeper(work) { if (++this.calls > 700) { this.calls--; throw new Trouble("Out of stack space", 28); } try { return work(); } catch (problem) { if (problem instanceof RangeError) throw new Trouble("Out of stack space", 28); throw problem; } finally { this.calls--; } }

  run(list) {
    for (const node of list) {
      this.tick();
      let signal;
      try { signal = this.step(node); } catch (problem) {
        if (problem instanceof Quit || problem instanceof Halt) throw problem;
        const known = problem instanceof Trouble ? problem : new Trouble(problem instanceof SyntaxProblem ? problem.message : problem instanceof RangeError ? "Out of memory" : `Internal: ${problem?.message ?? problem}`, problem instanceof SyntaxProblem ? 1002 : 51);
        if (!(problem instanceof Trouble) && !(problem instanceof SyntaxProblem)) this.session.problems.push(String(problem?.stack ?? problem).slice(0, 300));
        known.line ??= node.line;
        if (!this.frame.resume) throw known;
        this.error.set("Number", known.number); this.error.set("Description", known.message); this.error.set("Source", known.source ?? "Microsoft VBScript runtime error");
      }
      if (signal) return signal;
    }
    return null;
  }
  cell(name, make = true) {
    const { frame } = this;
    let found = frame.vars.get(name);
    if (found) return found;
    if (frame.self?.fields.has(name)) return frame.self.fields.get(name);
    found = this.globals.get(name);
    if (found || !make) return found;
    found = { v: undefined };
    frame.vars.set(name, found);
    return found;
  }
  grid(args) { const bounds = args.map((a) => whole(this.value(a))); const size = bounds.reduce((n, b) => n * (b + 1), 1); if (size < 0 || size > 20000000) throw new Trouble("Out of memory", 7); this.session.spend(size * 8); return new Grid(bounds); }
  step(node) {
    switch (node.k) {
      case "do": this.invoke(node.target, true); return null;
      case "assign": { const value = this.value(node.value); this.assign(node.target, node.set ? value : settle(value), node.set); return null; }
      case "dim": for (const [name, size] of node.items) { const before = this.frame.vars.get(name); if (!before || size) this.frame.vars.set(name, { v: size ? (size.length ? this.grid(size) : new Grid([-1], [])) : undefined }); } return null;
      case "redim": for (const [name, size] of node.items) { const cell = this.cell(name), next = this.grid(size); if (node.keep && cell.v instanceof Grid) { const old = cell.v; if (old.bounds.length === 1 || old.bounds.slice(0, -1).every((b, i) => b === next.bounds[i])) for (let i = 0; i < Math.min(old.data.length, next.data.length); i++) next.data[i] = old.data[i]; } cell.v = next; } return null;
      case "const": for (const [name, value] of node.items) this.frame.vars.set(name, { v: this.value(value) }); return null;
      case "if": for (const [test, body] of node.parts) if (truth(this.value(test))) return this.run(body); return node.other ? this.run(node.other) : null;
      case "for": {
        const cell = this.cell(node.name), to = number(this.value(node.to)), step = node.step ? number(this.value(node.step)) : 1;
        for (cell.v = number(this.value(node.from)); step >= 0 ? cell.v <= to : cell.v >= to; cell.v += step) { this.tick(); const signal = this.run(node.body); if (signal === "for") break; if (signal) return signal; }
        return null;
      }
      case "each": {
        const cell = this.cell(node.name), list = this.value(node.list), items = list instanceof Grid ? list.data : list instanceof Uint8Array ? Array.from(list) : list instanceof Com ? list.items ?? [] : list === undefined || list instanceof Blank ? [] : null;
        if (!items) throw new Trouble("Object not a collection", 451);
        for (const item of items) { this.tick(); cell.v = item; const signal = this.run(node.body); if (signal === "for") break; if (signal) return signal; }
        return null;
      }
      case "loop": {
        const holds = (test) => truth(this.value(test.a)) !== test.until;
        for (;;) { this.tick(); if (node.before && !holds(node.before)) return null; const signal = this.run(node.body); if (signal === "do" && !node.wend) return null; if (signal) return signal; if (node.after && !holds(node.after)) return null; }
      }
      case "select": { const value = this.value(node.value); for (const [tests, body] of node.cases) if (!tests || tests.some((t) => compare(value, this.value(t)) === 0)) return this.run(body); return null; }
      case "with": { this.frame.withs.push(this.value(node.a)); try { return this.run(node.body); } finally { this.frame.withs.pop(); } }
      case "resume": this.frame.resume = node.on; this.clear(); return null;
      case "exit": return node.what === "sub" || node.what === "function" || node.what === "property" ? "leave" : node.what;
      case "randomize": { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, node.a ? number(this.value(node.a)) : 45000.5, true); const high = view.getUint32(4, true); this.random = (this.random & 0xff0000ff) | (((high & 0xffff) ^ (high >>> 16)) << 8); return null; }
      case "erase": { const cell = this.cell(node.name); if (cell.v instanceof Grid) cell.v = new Grid([-1], []); return null; }
      case "routine": case "class": return null;
      default: throw new Trouble(`Unknown statement ${node.k}`, 1002);
    }
  }
  assign(target, value, set) {
    if (target.k === "name") {
      const routine = this.frame.self?.shape.lets.get(target.name);
      if (routine && !this.frame.vars.has(target.name)) { this.enter(routine, [{ v: value }], this.frame.self); return; }
      const cell = this.cell(target.name);
      cell.v = value instanceof Grid && !set ? new Grid(value.bounds, value.data.slice()) : value;
      return;
    }
    if (target.k === "member") { const self = this.value(target.a); this.put(self, target, [], value); return; }
    if (target.k === "call") {
      const args = target.args.map((a) => this.value(a));
      if (target.a.k === "member") { const self = this.value(target.a.a); const held = self instanceof Instance ? self.fields.get(target.a.name)?.v : null; if (held instanceof Grid) { held.data[held.at(args)] = value; return; } this.put(self, target.a, args, value); return; }
      const held = target.a.k === "name" ? this.cell(target.a.name).v : this.value(target.a);
      if (held instanceof Grid) { held.data[held.at(args)] = value; return; }
      if (held instanceof Com && held.item?.set) { held.item.set(...args, value); return; }
      if (held instanceof Com || held instanceof Blank) return;
      if (held instanceof Uint8Array) { held[whole(args[0])] = number(value); return; }
      throw new Trouble("Type mismatch", 13);
    }
    throw new Trouble("Illegal assignment", 501);
  }
  put(self, target, args, value) {
    if (self instanceof Com) { self.set(target.raw ?? target.name, value instanceof Routine ? () => this.enter(value.node, [], value.self) : value, args); return; }
    if (self instanceof Instance) { const routine = self.shape.lets.get(target.name); if (routine) this.enter(routine, [...args, value].map((v) => ({ v })), self); else if (self.fields.has(target.name)) self.fields.get(target.name).v = value; else throw new Trouble(`Object doesn't support this property or method: '${target.raw}'`, 438); return; }
    if (self instanceof Blank) return;
    throw new Trouble(`Object required: '${target.raw}'`, 424);
  }
  enter(node, cells, self = null) {
    return this.deeper(() => {
      const vars = new Map(), before = this.frame;
      node.params.forEach((p, i) => vars.set(p.name, p.copy || !cells[i] ? { v: cells[i]?.v } : cells[i]));
      const answer = { v: undefined };
      if (node.mode === "function" || node.mode === "get") vars.set(node.name, answer);
      this.frame = { vars, resume: false, self, withs: [], routine: node };
      try { const signal = this.run(node.body); if (signal && signal !== "leave") throw new Trouble("Invalid exit", 1039); } finally { this.frame = before; }
      return answer.v;
    });
  }
  cells(args) { return args.map((a) => { if (a.k === "name" && !this.routines.has(a.name) && !Object.hasOwn(BUILTINS, a.name) && !Object.hasOwn(CONSTANTS, a.name)) return this.cell(a.name); return { v: this.value(a) }; }); }
  make(name) {
    if (name === "regexp") return expression(this.session);
    const shape = this.classes.get(name);
    if (!shape) throw new Trouble(`Class not defined: '${name}'`, 506);
    const made = new Instance(shape);
    for (const [field, size] of shape.fields) made.fields.set(field, { v: size ? (size.length ? this.grid(size) : new Grid([-1], [])) : undefined });
    if (shape.normal) made.normal = () => this.enter(shape.normal, [], made);
    const init = shape.methods.get("class_initialize");
    if (init) this.enter(init, [], made);
    return made;
  }
  invoke(node, statement = false) {
    if (node.k === "name") return this.named(node.name, [], node, statement);
    if (node.k === "member") return this.member(node, []);
    if (node.k === "call") {
      if (node.a.k === "name") return this.named(node.a.name, node.args, node.a, statement);
      if (node.a.k === "member") return this.member(node.a, node.args);
      return this.index(this.value(node.a), node.args.map((a) => this.value(a)));
    }
    return this.value(node);
  }
  index(held, args) {
    if (!args.length) return held;
    if (held instanceof Grid) return held.data[held.at(args)];
    if (held instanceof Uint8Array) return held[whole(args[0])];
    if (held instanceof Com) return held.item ? held.item.get(...args) : held.loose ? held.loose("Item", args) : held.items && typeof args[0] === "number" ? held.items[args[0]] : undefined;
    if (held instanceof Instance && held.shape.normal) return this.enter(held.shape.normal, args.map((v) => ({ v })), held);
    if (held instanceof Routine) return this.enter(held.node, args.map((v) => ({ v })), held.self);
    if (held instanceof Blank) return held;
    throw new Trouble("Type mismatch", 13);
  }
  named(name, args, node, statement) {
    const { frame } = this, own = frame.vars.get(name), recursion = own && args.length && frame.routine?.name === name && frame.routine.mode === "function" && !(own.v instanceof Grid);
    if (own && !recursion) return args.length ? this.index(own.v, args.map((a) => this.value(a))) : own.v instanceof Routine && statement ? this.enter(own.v.node, []) : own.v;
    if (frame.self) {
      const { fields, shape } = frame.self;
      if (fields.has(name)) return this.index(fields.get(name).v, args.map((a) => this.value(a)));
      const method = shape.methods.get(name) ?? shape.gets.get(name);
      if (method) return this.enter(method, this.cells(args), frame.self);
      if (name === "me") return frame.self;
    }
    const routine = this.routines.get(name);
    if (routine) return this.enter(routine.node, this.cells(args));
    const held = this.globals.get(name);
    if (held) return this.index(held.v, args.map((a) => this.value(a)));
    if (Object.hasOwn(BUILTINS, name)) return BUILTINS[name].apply(this, args.map((a) => (a.blank ? undefined : this.value(a))));
    if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name];
    const object = this.object(name);
    if (object !== undefined) return this.index(object, args.map((a) => this.value(a)));
    if (statement || args.length) throw new Trouble(`Type mismatch: '${node.name}'`, 13);
    return undefined;
  }
  object(name) {
    if (name === "err") return this.error;
    if (name === "wscript" || name === "wsh") return (this.host ??= host(this));
    if (this.options.page) { const found = (this.pages ??= page(this)).get(name); if (found) return found; }
    return undefined;
  }
  member(node, args) {
    const self = this.value(node.a);
    if (self instanceof Com) {
      const out = self.name === "StdRegProv" ? this.cells(args).map((c, i) => (args[i].k === "name" && i >= 2 ? { get value() { return c.v; }, set value(v) { c.v = Array.isArray(v) ? listOf(v) : v; }, toString: () => string(c.v) } : c.v)) : args.map((a) => { const v = a.blank ? undefined : this.value(a); return v instanceof Grid ? v.data : v; });
      const given = self.name === "StdRegProv" && /^set/i.test(node.name) ? out.map((v) => (v && typeof v === "object" && "value" in v ? v.value : v)) : out;
      const found = self.get(node.raw, given);
      if (found === undefined && !self.has(node.raw)) throw new Trouble(`Object doesn't support this property or method: '${node.raw}'`, 438);
      return Array.isArray(found) ? listOf(found) : found;
    }
    if (self instanceof Instance) {
      const { shape, fields } = self;
      if (fields.has(node.name)) return this.index(fields.get(node.name).v, args.map((a) => this.value(a)));
      const method = shape.methods.get(node.name) ?? shape.gets.get(node.name);
      if (method) return this.enter(method, this.cells(args), self);
      throw new Trouble(`Object doesn't support this property or method: '${node.raw}'`, 438);
    }
    if (self instanceof Blank) return self;
    throw new Trouble(`Object required: '${node.a.name ?? node.raw}'`, 424);
  }
  value(node) {
    switch (node.k) {
      case "const": return node.v;
      case "name": case "member": case "call": return this.invoke(node);
      case "group": return this.value(node.a);
      case "with-self": return this.frame.withs.at(-1);
      case "new": return this.make(node.name);
      case "join": { let out = ""; for (const part of node.parts) { const v = settle(this.value(part)); out += v === null ? "" : string(v); } if (out.length > 65536) { this.session.spend(256); if (out.length > 100000000) throw new Halt("memory", "It used more memory than the fake PC has"); } return out; }
      case "not": { const v = settle(this.value(node.a)); return v === null ? null : typeof v === "boolean" ? !v : ~whole(v); }
      case "minus": return -number(this.value(node.a));
      case "op": return this.operate(node);
      default: throw new Trouble(`Unknown expression ${node.k}`, 1002);
    }
  }
  operate(node) {
    const { op } = node, a = this.value(node.a), b = this.value(node.b);
    if (op === "is") return a === b || (a === NOTHING && b === undefined) || (a === undefined && b === NOTHING);
    const x = settle(a), y = settle(b);
    if ((x === null || y === null) && op !== "and" && op !== "or") return null;
    switch (op) {
      case "=": this.look(y); return compare(x, y) === 0;
      case "<>": this.look(y); return compare(x, y) !== 0;
      case "<": return compare(x, y) < 0; case ">": return compare(x, y) > 0; case "<=": return compare(x, y) <= 0; case ">=": return compare(x, y) >= 0;
      case "+": if (typeof x === "string" && typeof y === "string") return x + y; if (x instanceof Date || y instanceof Date) return new Date(ZERO + (number(x) + number(y)) * DAY); return number(x) + number(y);
      case "-": return x instanceof Date && !(y instanceof Date) ? new Date(x.getTime() - number(y) * DAY) : number(x) - number(y);
      case "*": return number(x) * number(y);
      case "/": { const d = number(y); if (!d) throw new Trouble("Division by zero", 11); return number(x) / d; }
      case "\\": { const d = whole(y); if (!d) throw new Trouble("Division by zero", 11); return Math.trunc(whole(x) / d); }
      case "mod": { const d = whole(y); if (!d) throw new Trouble("Division by zero", 11); return whole(x) % d; }
      case "^": return number(x) ** number(y);
      default: {
        if (typeof x === "boolean" && typeof y === "boolean") return op === "and" ? x && y : op === "or" ? x || y : op === "xor" ? x !== y : op === "eqv" ? x === y : !x || y;
        const m = x === null ? 0 : whole(x), n = y === null ? 0 : whole(y);
        if (op === "xor") this.session.scrambled = true;
        return op === "and" ? m & n : op === "or" ? m | n : op === "xor" ? m ^ n : op === "eqv" ? ~(m ^ n) : ~m | n;
      }
    }
  }
  look(value) { if (typeof value === "string" && value.length < 200) this.pc.note(value); }
}

function expression(session) {
  const convert = (found) => { const inner = found.groups.slice(1).map((g) => g?.text ?? ""), c = new Com("Match", { Value: found.text, FirstIndex: found.index, Length: found.text.length, SubMatches: collection(inner) }, { get: () => found.text }); return c; };
  const made = new Com("RegExp", {
    Pattern: "", Global: false, IgnoreCase: false, MultiLine: false,
    Test: (value) => pattern().test(string(value)), Replace: (value, by) => pattern().replace(string(value), string(by), made.get("Global") ? Infinity : 1), Execute: (value) => collection([...pattern().all(string(value), 0, made.get("Global") ? Infinity : 1)].map(convert)),
  });
  const pattern = () => { try { return Pattern.of(string(made.get("Pattern")), { i: truth(made.get("IgnoreCase")), m: truth(made.get("MultiLine")) }, () => session.check()); } catch (error) { throw error instanceof Halt ? error : new Trouble("Syntax error in regular expression", 5017); } };
  return made;
}

function host(m) {
  const { session, proc, options } = m, file = options.file ?? session.pc.program, args = options.args ?? [], named = args.filter((a) => a.startsWith("/")), plain = args.filter((a) => !a.startsWith("/"));
  const listed = (items) => { const c = collection(items); c.members.set("exists", { name: "Exists", call: (name) => named.some((a) => a.slice(1).split(":")[0].toLowerCase() === string(name).toLowerCase()) }); return c; };
  const parameters = listed(args);
  parameters.members.set("named", { name: "Named", get: () => { const c = listed(named); c.item = { get: (name) => named.find((a) => a.slice(1).split(":")[0].toLowerCase() === string(name).toLowerCase())?.replace(/^\/[^:]*:?/, "") }; return c; } });
  parameters.members.set("unnamed", { name: "Unnamed", get: () => listed(plain) });
  const out = new Com("StdOut", { Write: (v) => session.pc.print(string(v)), WriteLine: (v) => m.print(string(v)), WriteBlankLines: () => m.print("") });
  return new Com("Windows Script Host", {
    Echo: (...values) => m.print(values.map((v) => (typeof v === "boolean" ? (v ? "-1" : "0") : string(v))).join(" ")), Sleep: (ms) => waited(session.pc, number(ms)), Quit: (code) => { throw new Quit(number(code)); }, CreateObject: (name) => m.create(name), GetObject: (name) => getObject(session, proc, string(name)), ConnectObject: () => undefined, DisconnectObject: () => undefined,
    ScriptFullName: file, ScriptName: baseName(file), FullName: `C:\\Windows\\System32\\${options.console ? "cscript" : "wscript"}.exe`, Path: "C:\\Windows\\System32", Name: "Windows Script Host", Version: "5.812", BuildVersion: 26200, Interactive: true, Timeout: 0, Arguments: parameters, StdOut: out, StdErr: out, StdIn: new Com("StdIn", { ReadLine: () => "", ReadAll: () => "", Read: () => "", Skip: () => undefined, SkipLine: () => undefined, Close: () => undefined, AtEndOfStream: true, AtEndOfLine: true }), Application: null,
  }, { get: () => "Windows Script Host" });
}
function page(m) {
  const run = (code, language) => { const value = string(code instanceof Routine ? "" : code); if (code instanceof Routine) m.enter(code.node, []); else if (/^java|^js/i.test(string(language ?? ""))) laterJavaScript(m.session, value); else if (value.trim()) m.dynamic(value.replace(/^\w+script:/i, "").replace(/\(\s*\)\s*;?\s*$/, ""), m.main); return 1; };
  const base = { resizeTo: () => undefined, moveTo: () => undefined, close: () => undefined, focus: () => undefined, blur: () => undefined, setTimeout: run, setInterval: run, clearTimeout: () => undefined, clearInterval: () => undefined, execScript: run, alert: (v) => m.print(string(v)), status: "", name: "" };
  const element = () => { const e = new Com("element", { innerHTML: "", innerText: "", value: "", style: null, focus: () => undefined }); e.loose = () => new Blank("element"); return e; };
  const named = new Map();
  for (const [tag, , id] of (m.options.markup ?? "").replace(/<script\b[\s\S]*?<\/script\s*>/gi, "").matchAll(/<\w+\b[^>]*?\b(id|name)\s*=\s*["']?([A-Za-z_]\w*)[^>]*>/gi)) if (named.size < 400 && !named.has(id.toLowerCase())) { const made = element(); made.set("value", /\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag)?.slice(1).find((v) => v !== undefined) ?? ""); named.set(id.toLowerCase(), made); }
  const document = new Com("document", { write: (html) => { const text = string(html); if (/<script/i.test(text)) m.session.markup(text); }, writeln: () => undefined, title: "", getElementById: (id) => named.get(string(id).toLowerCase()) ?? element(), body: element(), location: null, close: () => undefined, open: () => undefined, parentWindow: null });
  document.loose = () => new Blank("document");
  const window = new Com("window", { ...base, document, screen: new Com("screen", { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040 }) });
  window.loose = () => new Blank("window");
  window.members.set("location", { name: "location", value: new Com("location", { href: "about:blank", reload: () => undefined, pathname: m.options.file ?? "" }) });
  document.members.set("parentwindow", { name: "parentWindow", value: window });
  const all = new Map([...named, ["window", window], ["self", window], ["top", window], ["parent", window], ["document", document], ["location", window.get("location")], ["navigator", new Com("navigator", { userAgent: "Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 10.0)", appName: "Microsoft Internet Explorer" })]]);
  return all;
}

const nul = (v) => v === null;
const clip = (v, max) => Math.max(0, Math.min(whole(v), max ?? Infinity));
const bytesOf = (v) => (v instanceof Uint8Array ? v : v === undefined ? new Uint8Array() : Uint8Array.from({ length: string(v).length * 2 }, (_, i) => (i & 1 ? string(v).charCodeAt(i >> 1) >> 8 : string(v).charCodeAt(i >> 1))));
const PARTS = { yyyy: (d) => d.getFullYear(), q: (d) => Math.floor(d.getMonth() / 3) + 1, m: (d) => d.getMonth() + 1, y: (d) => Math.floor((d - new Date(d.getFullYear(), 0, 1)) / DAY) + 1, d: (d) => d.getDate(), w: (d) => d.getDay() + 1, ww: (d) => Math.ceil(((d - new Date(d.getFullYear(), 0, 1)) / DAY + 1) / 7), h: (d) => d.getHours(), n: (d) => d.getMinutes(), s: (d) => d.getSeconds() };
const SPAN = { d: DAY, y: DAY, w: DAY, ww: DAY * 7, h: 3600000, n: 60000, s: 1000 };
const date = (v) => { if (v instanceof Date) return v; if (typeof v === "string") { const clock = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(v); if (clock) return new Date(1899, 11, 30, Number(clock[1]) % (clock[4] ? 12 : 24) + (/pm/i.test(clock[4] ?? "") ? 12 : 0), Number(clock[2]), Number(clock[3] ?? 0)); const d = new Date(v); if (Number.isNaN(d.getTime())) throw new Trouble("Type mismatch: 'CDate'", 13); return d; } return new Date(ZERO + number(v) * DAY); };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const inRange = (v, low, high) => { const n = whole(v); if (n < low || n > high) throw new Trouble("Overflow", 6); return n; };
const say = function (v) { this.print(string(v)); return 1; };
const same = (v, mode) => (mode === 1 ? string(v).toLowerCase() : string(v));

const BUILTINS = {
  abs: (v) => Math.abs(number(v)), array: (...v) => listOf(v), asc: (v) => { const s = string(v); if (!s) throw new Trouble("Invalid procedure call or argument: 'Asc'", 5); return s.charCodeAt(0) > 255 ? (WIN.indexOf(s[0]) >= 0 ? WIN.indexOf(s[0]) + 128 : 63) : s.charCodeAt(0); }, ascw: (v) => { const s = string(v); if (!s) throw new Trouble("Invalid procedure call or argument: 'AscW'", 5); const n = s.charCodeAt(0); return n > 32767 ? n - 65536 : n; }, ascb: (v) => bytesOf(v)[0] ?? 0, atn: (v) => Math.atan(number(v)),
  cbool: (v) => truth(v), cbyte: (v) => inRange(v, 0, 255), ccur: (v) => Math.round(number(v) * 10000) / 10000, cdate: date, cdbl: number, cint: (v) => inRange(v, -32768, 32767), clng: (v) => inRange(v, -2147483648, 2147483647), csng: number, cstr: (v) => string(v),
  chr: (v) => { const n = whole(v); if (n < 0 || n > 65535) throw new Trouble("Invalid procedure call or argument: 'Chr'", 5); return n > 127 && n < 160 ? WIN[n - 128] : String.fromCharCode(n & 0xffff); }, chrw: (v) => String.fromCharCode(whole(v) & 0xffff), chrb: (v) => Uint8Array.of(whole(v)), cos: (v) => Math.cos(number(v)), exp: (v) => Math.exp(number(v)), log: (v) => Math.log(number(v)), sin: (v) => Math.sin(number(v)), tan: (v) => Math.tan(number(v)), sqr: (v) => Math.sqrt(number(v)), sgn: (v) => Math.sign(number(v)), int: (v) => Math.floor(number(v)), fix: (v) => Math.trunc(number(v)),
  createobject(name) { return this.create(name); }, getobject(path, kind) { return getObject(this.session, this.proc, string(path ?? kind)); }, getref(name) { const found = this.routines.get(string(name).toLowerCase()); if (!found) throw new Trouble("Invalid procedure call or argument: 'GetRef'", 5); return found; },
  date() { const d = this.session.now(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }, now() { return new Date(Math.floor(this.session.now().getTime() / 1000) * 1000); }, time() { const d = this.session.now(); return new Date(1899, 11, 30, d.getHours(), d.getMinutes(), d.getSeconds()); }, timer() { const d = this.session.now(); return (d - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 1000; },
  dateadd: (part, n, v) => { const d = new Date(date(v)), k = string(part).toLowerCase(), count = whole(n); if (k === "yyyy") d.setFullYear(d.getFullYear() + count); else if (k === "m") d.setMonth(d.getMonth() + count); else if (k === "q") d.setMonth(d.getMonth() + count * 3); else d.setTime(d.getTime() + count * (SPAN[k] ?? 0)); if (/^(?:yyyy|m|q)$/.test(k) && d.getDate() !== date(v).getDate()) d.setDate(0); return d; },
  datediff: (part, a, b) => { const x = date(a), y = date(b), k = string(part).toLowerCase(); return k === "yyyy" ? y.getFullYear() - x.getFullYear() : k === "m" ? (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() : Math.trunc((y - x) / (SPAN[k] ?? DAY)); }, datepart: (part, v) => PARTS[string(part).toLowerCase()]?.(date(v)) ?? 0, dateserial: (y, m, d) => new Date(whole(y), whole(m) - 1, whole(d)), datevalue: date, timevalue: (v) => new Date(`12/30/1899 ${string(v)}`), timeserial: (h, m, s) => new Date(1899, 11, 30, whole(h), whole(m), whole(s)),
  day: (v) => date(v).getDate(), month: (v) => date(v).getMonth() + 1, year: (v) => date(v).getFullYear(), hour: (v) => date(v).getHours(), minute: (v) => date(v).getMinutes(), second: (v) => date(v).getSeconds(), weekday: (v) => date(v).getDay() + 1, monthname: (n, short) => { const s = MONTHS[whole(n) - 1] ?? ""; return truth(short) ? s.slice(0, 3) : s; }, weekdayname: (n, short) => { const s = DAYS[whole(n) - 1] ?? ""; return truth(short) ? s.slice(0, 3) : s; },
  escape: (v) => escapeText(string(v)), unescape: (v) => string(v).replace(/%u([0-9a-f]{4})|%([0-9a-f]{2})/gi, (_, a, b) => String.fromCharCode(parseInt(a ?? b, 16))),
  eval(code) { const text = string(code); if (this.session.ran(text)) return undefined; const parser = new Parser(tokens(text, () => this.tick()), () => this.tick()), node = parser.expr(); if (!parser.over()) parser.fail("Unexpected text"); return this.deeper(() => this.value(node)); },
  execute(code) { this.dynamic(string(code), this.frame); }, executeglobal(code) { this.dynamic(string(code), this.main); },
  filter: (list, word, keep = true, mode = 0) => listOf(list.data.filter((s) => same(s, mode).includes(same(word, mode)) === truth(keep))), formatdatetime: (v, mode) => { const d = date(v), m = whole(mode); return m === 2 ? `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}` : m === 4 ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : m === 3 ? showDate(new Date(1899, 11, 30, d.getHours(), d.getMinutes(), d.getSeconds())) : m === 1 ? `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : showDate(d); }, formatnumber: (v, digits = 2, lead, parens, groups) => { const n = number(v), [head, tail] = Math.abs(n).toFixed(digits === undefined || whole(digits) < 0 ? 2 : clip(digits, 20)).split("."), shown = (groups !== undefined && whole(groups) === 0 ? head : head.replace(/\B(?=(\d{3})+(?!\d))/g, ",")) + (tail ? `.${tail}` : ""); return n >= 0 ? shown : parens !== undefined && whole(parens) === -1 ? `(${shown})` : `-${shown}`; }, formatpercent: (v, digits = 2) => `${(number(v) * 100).toFixed(clip(digits, 20))}%`, formatcurrency: (v) => `$${number(v).toFixed(2)}`,
  getlocale: () => 1033, setlocale: () => 1033, hex: (v) => (whole(v) >>> 0).toString(16).toUpperCase(), oct: (v) => (whole(v) >>> 0).toString(8), inputbox(_, __, normal) { return this.session.asks(string(normal)); }, msgbox: say, loadpicture: () => new Blank("picture"),
  instr(...given) { const args = given.length > 2 || (given.length === 3) ? given : [1, ...given], [from, text, word, mode] = args; if (nul(text) || nul(word)) return null; this.look(word); return same(text, mode).indexOf(same(word, mode), Math.max(0, whole(from) - 1)) + 1; }, instrb: (...given) => { const [from, text, word] = given.length > 2 ? given : [1, ...given]; return latin1(bytesOf(text)).indexOf(latin1(bytesOf(word)), Math.max(0, whole(from) - 1)) + 1; }, instrrev: (text, word, from = -1, mode = 0) => { const n = whole(from), s = same(text, mode), w = same(word, mode); return s.slice(0, n < 0 ? undefined : n).lastIndexOf(w) + 1; },
  isarray: (v) => v instanceof Grid || v instanceof Uint8Array, isdate: (v) => v instanceof Date || (typeof v === "string" && /\d/.test(v) && !Number.isNaN(new Date(v).getTime())), isempty: (v) => v === undefined, isnull: nul, isnumeric: (v) => { if (v === null || v instanceof Date) return false; try { number(v); return !(v instanceof Com) && v !== NOTHING; } catch { return false; } }, isobject: (v) => v === NOTHING || v instanceof Com || v instanceof Instance || v instanceof Blank,
  join: (list, by = " ") => { if (!(list instanceof Grid)) throw new Trouble("Type mismatch: 'Join'", 13); return list.data.length > 0 ? Array.from(list.data, string).join(string(by)) : ""; }, lbound: (list) => { if (!(list instanceof Grid) && !(list instanceof Uint8Array)) throw new Trouble("Type mismatch: 'LBound'", 13); return 0; }, ubound: (list, n = 1) => { if (list instanceof Uint8Array) return list.length - 1; if (!(list instanceof Grid)) throw new Trouble("Type mismatch: 'UBound'", 13); return list.bounds[whole(n) - 1]; },
  lcase: (v) => (nul(v) ? null : string(v).toLowerCase()), ucase: (v) => (nul(v) ? null : string(v).toUpperCase()), left: (v, n) => (nul(v) ? null : string(v).slice(0, clip(n))), right: (v, n) => { if (nul(v)) return null; const s = string(v), k = clip(n); return k ? s.slice(-k) : ""; }, mid: (v, from, n) => { if (nul(v)) return null; const start = whole(from) - 1; if (start < 0) throw new Trouble("Invalid procedure call or argument: 'Mid'", 5); return string(v).substr(start, n === undefined ? undefined : clip(n)); },
  len: (v) => (nul(v) ? null : v instanceof Uint8Array ? Math.ceil(v.length / 2) : string(v).length), lenb: (v) => bytesOf(v).length, leftb: (v, n) => bytesOf(v).slice(0, clip(n)), rightb: (v, n) => bytesOf(v).slice(-clip(n) || Infinity), midb: (v, from, n) => bytesOf(v).slice(whole(from) - 1, n === undefined ? undefined : whole(from) - 1 + clip(n)), trim: (v) => (nul(v) ? null : string(v).replace(/^ +| +$/g, "")), ltrim: (v) => string(v).replace(/^ +/, ""), rtrim: (v) => string(v).replace(/ +$/, ""),
  replace(text, old, next, from = 1, count = -1, mode = 0) { const s = string(text), w = string(old), n = string(next); if (!w) return s; this.look(w); if (whole(count) < 0 && whole(mode) !== 1) { const out = s.slice(whole(from) - 1).split(w).join(n); this.session.spend(Math.max(0, out.length - s.length)); return out; } let out = "", at = whole(from) - 1, left = whole(count) < 0 ? Infinity : whole(count); const flat = same(s, whole(mode)), key = same(w, whole(mode)); for (let i = flat.indexOf(key, at); i >= 0 && left-- > 0; i = flat.indexOf(key, at)) { this.tick(); out += s.slice(at, i) + n; at = i + w.length; } return out + s.slice(at); },
  rgb: (r, g, b) => whole(r) | (whole(g) << 8) | (whole(b) << 16), rnd(n) { const by = n === undefined ? 1 : number(n); if (by < 0) { const bits = new DataView(new Float32Array([by]).buffer).getUint32(0, true); this.random = bits + (bits >>> 24) & 0xffffff; } if (by !== 0) this.random = Math.imul(this.random, 0x43fd43fd) + 0xc39ec3 & 0xffffff; return this.random / 0x1000000; }, round: (v, digits = 0) => { const p = 10 ** whole(digits); return even(number(v) * p) / p; },
  scriptengine: () => "VBScript", scriptenginemajorversion: () => 5, scriptengineminorversion: () => 812, scriptenginebuildversion: () => 16384,
  space(n) { return " ".repeat(this.session.spend(clip(n, 100000000))); }, string(n, c) { const one = typeof c === "number" ? String.fromCharCode(c) : string(c)[0] ?? ""; return one.repeat(this.session.spend(clip(n, 100000000))); },
  split(text, by = " ", count = -1, mode = 0) { const s = string(text), d = string(by); if (!s) return new Grid([-1], []); if (!d) return listOf([s]); const all = whole(mode) === 1 ? s.split(new RegExp(d.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), "i")) : s.split(d), n = whole(count); this.session.spend(all.length * 16); if (n > 0 && all.length > n) all.splice(n - 1, all.length, all.slice(n - 1).join(d)); return listOf(all); },
  strcomp: (a, b, mode = 0) => { const x = same(a, whole(mode)), y = same(b, whole(mode)); return x < y ? -1 : x > y ? 1 : 0; }, strreverse(v) { const s = string(v); let out = ""; for (let i = s.length - 1; i >= 0; i--) out += s[i]; return out; }, typename: kindOf, vartype: (v) => VAR[kindOf(v)] ?? 9,
};
function escapeText(value) { let out = ""; for (let i = 0; i < value.length; i++) { const c = value.charCodeAt(i); out += c < 128 && /[\w@*+./-]/.test(value[i]) ? value[i] : c > 255 ? `%u${c.toString(16).toUpperCase().padStart(4, "0")}` : `%${c.toString(16).toUpperCase().padStart(2, "0")}`; } return out; }
const WIN = "\u20ac\x81\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\x8d\u017d\x8f\x90\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\x9d\u017e\u0178";
const CONSTANTS = {
  vbcrlf: "\r\n", vbcr: "\r", vblf: "\n", vbnewline: "\r\n", vbtab: "\t", vbnullstring: "", vbnullchar: "\0", vbformfeed: "\f", vbverticaltab: "\v", vbtrue: -1, vbfalse: 0, vbusedefault: -2, vbbinarycompare: 0, vbtextcompare: 1, vbdatabasecompare: 2, vbobjecterror: -2147221504,
  vbokonly: 0, vbokcancel: 1, vbabortretryignore: 2, vbyesnocancel: 3, vbyesno: 4, vbretrycancel: 5, vbcritical: 16, vbquestion: 32, vbexclamation: 48, vbinformation: 64, vbdefaultbutton1: 0, vbdefaultbutton2: 256, vbsystemmodal: 4096, vbapplicationmodal: 0, vbok: 1, vbcancel: 2, vbabort: 3, vbretry: 4, vbignore: 5, vbyes: 6, vbno: 7, vbmsgboxsetforeground: 65536,
  vbgeneraldate: 0, vblongdate: 1, vbshortdate: 2, vblongtime: 3, vbshorttime: 4, vbsunday: 1, vbmonday: 2, vbtuesday: 3, vbwednesday: 4, vbthursday: 5, vbfriday: 6, vbsaturday: 7, vbempty: 0, vbnull: 1, vbinteger: 2, vblong: 3, vbsingle: 4, vbdouble: 5, vbcurrency: 6, vbdate: 7, vbstring: 8, vbobject: 9, vberror: 10, vbboolean: 11, vbvariant: 12, vbbyte: 17, vbarray: 8192, vbblack: 0, vbred: 255, vbwhite: 16777215,
};
Machine.prototype.create = function create(name) { return createCom(this.session, this.proc, string(name)); };

export function visualBasicText(session, source, proc, options = {}) {
  connect(session);
  session.markup ??= (text) => runMarkup(session, text, session.proc(proc));
  const machine = new Machine(session, proc, options);
  let code = 0, error = null;
  try {
    machine.start(source);
    if (options.page && options.markup) for (const name of ["window_onload", "document_onload", "autoexec"]) { const found = machine.routines.get(name); if (found) machine.enter(found.node, []); }
  } catch (problem) {
    if (problem instanceof Halt) throw problem;
    if (problem instanceof Quit) code = problem.code; else { error = `${problem.line && !/^Line /.test(problem.message) ? `Line ${problem.line}: ` : ""}${problem.message}`; code = 1; if (!(problem instanceof Trouble) && !(problem instanceof SyntaxProblem)) session.problems.push(String(problem?.stack ?? problem).slice(0, 300)); }
  }
  return { out: machine.out.join(""), err: error ? `${error}\r\n` : "", code, error };
}

const shownResult = (pc, result) => { if (result.out) pc.print(result.out.trimEnd()); return result; };

export async function runVisualBasic(source, pc, options = {}) {
  const { session, text } = openScript(source, pc, options), plain = decodeEncoded(text);
  session.begin(plain);
  connect(session);
  const markup = /\.(?:hta|wsf|sct|html?)$/i.test(pc.program), proc = session.proc();
  proc.cwd = folderName(pc.program);
  return finish(session, () => (markup ? shownResult(pc, runMarkup(session, plain, proc, pc.program)) : visualBasicText(session, plain, proc, { file: pc.program, args: options.args ?? [], live: true })));
}
