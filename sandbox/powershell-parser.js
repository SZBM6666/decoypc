export class SyntaxProblem extends Error {}

const isDash = (c) => c === "-" || c === "\u2013" || c === "\u2014" || c === "\u2015";
const isSingle = (c) => c === "'" || (c >= "\u2018" && c <= "\u201b");
const isDouble = (c) => c === '"' || (c >= "\u201c" && c <= "\u201e");
const isSpace = (c) => c === " " || c === "\t" || c === "\f" || c === "\v" || c === "\u00a0" || c === "\u0085" || (c >= "\u2000" && c <= "\u200b") || c === "\u3000" || c === "\ufeff";
const ENDS = new Set([undefined, " ", "\t", "\r", "\n", ";", "|", "&", "(", ")", "{", "}", "<", ">", ",", "\u00a0"]);
const OPERATOR = /[-\u2013\u2014\u2015](?:([ic])?(eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|replace|contains|notcontains|in|notin|split)|(isnot|is|as|join|and|or|xor|band|bor|bxor|shl|shr|f))(?![a-z_])/iy;
const LEVEL = { and: 1, or: 1, xor: 1, band: 2, bor: 2, bxor: 2, "+": 4, "-": 4, "*": 5, "/": 5, "%": 5, f: 6, "..": 7 };
const NUMBER = /(?:0x([0-9a-f]+)|((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?))(ul|us|uy|[ldusyn])?(kb|mb|gb|tb|pb)?(?![\w])/iy;
const SIZE = { kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776, pb: 1125899906842624 };
const KEYWORDS = new Set("if while do for foreach switch try trap return break continue throw exit function filter workflow class enum data using param begin process end dynamicparam clean inlinescript parallel sequence configuration".split(" "));
const ESCAPES = { n: "\n", r: "\r", t: "\t", 0: "\0", a: "\x07", b: "\b", f: "\f", v: "\v", e: "\x1b" };

const NOTHING = { t: "const", v: null };
const text = (v) => ({ t: "const", v });

const BLOCKS = new Set(["if", "while", "for", "foreach", "switch", "try", "trap", "function", "class"]);

export class Parser {
  constructor(source, tick = () => {}) { this.s = source; this.i = 0; this.tick = tick; this.deep = 0; }
  fail(message) { const line = this.s.slice(0, this.i).split("\n").length; throw new SyntaxProblem(`Line ${line}: ${message}${this.i < this.s.length ? ` near ${JSON.stringify(this.s.slice(this.i, this.i + 24))}` : ""}`); }
  deeper(work) { if (++this.deep > 400) this.fail("The code is nested too deeply"); this.tick(); try { return work(); } finally { this.deep--; } }

  skip(all = false) {
    const { s } = this;
    for (;;) {
      const c = s[this.i];
      if (c === undefined) return;
      if (isSpace(c) || c === "\r") this.i++;
      else if (c === "\n") { if (!all) return; this.i++; } else if (c === "`" && (s[this.i + 1] === "\n" || (s[this.i + 1] === "\r" && s[this.i + 2] === "\n"))) this.i += s[this.i + 1] === "\n" ? 2 : 3;
      else if (c === "#") { while (this.i < s.length && s[this.i] !== "\n") this.i++; } else if (c === "<" && s[this.i + 1] === "#") { const end = s.indexOf("#>", this.i + 2); this.i = end < 0 ? s.length : end + 2; } else return;
    }
  }
  ends() { for (;;) { this.skip(true); if (this.s[this.i] !== ";") return; this.i++; } }
  at(value) { return this.s.startsWith(value, this.i); }
  need(value) { this.skip(true); if (!this.at(value)) this.fail(`Missing ${value}`); this.i += value.length; }
  word() { const m = /[A-Za-z_][\w-]*/y; m.lastIndex = this.i; return m.exec(this.s)?.[0] ?? ""; }

  script() {
    if (this.s.startsWith("#!")) while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++;
    const body = this.body(null);
    if (this.i < this.s.length) this.fail("Unexpected text");
    return body;
  }
  body(close) {
    const from = this.i, node = { t: "body", params: null, attributes: [], begin: null, process: null, end: [], named: false };
    if (close === null) this.top = node;
    this.ends();
    const start = this.i;
    for (;;) { this.ends(); if (this.s[this.i] !== "[") break; const saved = this.i; let ok = false; try { const a = this.attribute(); this.skip(true); ok = this.s[this.i] === "[" || /^param\b/i.test(this.s.slice(this.i, this.i + 6)); if (ok) node.attributes.push(a); } catch (error) { if (!(error instanceof SyntaxProblem)) throw error; } if (!ok) { this.i = saved; break; } }
    if (/^param\s*\(/i.test(this.s.slice(this.i, this.i + 60).replace(/<#[\s\S]*?#>/g, " "))) { this.i += 5; this.skip(true); this.i++; node.params = this.parameters(); } else { this.i = start; node.attributes = []; }
    for (;;) {
      this.ends();
      const word = this.word().toLowerCase(), named = /^(?:begin|process|end|dynamicparam|clean)$/.test(word) && /^[\s\r\n]*\{/.test(this.s.slice(this.i + word.length, this.i + word.length + 200));
      if (!named) break;
      this.i += word.length;
      node.named = true;
      const list = this.block();
      if (word === "begin") node.begin = list; else if (word === "process") node.process = list; else if (word === "end") node.end = list;
    }
    if (!node.named) node.end = this.statements(close); else this.ends();
    if (close) { if (this.s[this.i] !== close) this.fail(`Missing ${close}`); node.text = this.s.slice(from, this.i); this.i++; } else node.text = this.s;
    return node;
  }
  block() { this.need("{"); const list = this.statements("}"); this.need("}"); return list; }
  statements(close) {
    return this.deeper(() => {
      const list = [];
      if (close === null) this.done = list;
      for (;;) {
        this.ends();
        const c = this.s[this.i];
        if (c === undefined || c === "}" || c === ")") { if (c && c !== close) { if (close === null && c === "}") this.fail("Unexpected }"); if (close !== c) return list; } return list; }
        const from = this.i, node = this.statement();
        if (node) { node.at = from; list.push(node); }
        this.skip();
        const next = this.s[this.i];
        if (next !== undefined && !";\n)}".includes(next) && !BLOCKS.has(node?.t)) { if (this.i === from) this.fail("Unexpected text"); if (!/[&]/.test(next)) this.fail("Unexpected text"); this.i++; }
      }
    });
  }

  statement() {
    const label = /:([\w]+)\s*(?=(?:foreach|for|while|do|switch)\b)/iy;
    label.lastIndex = this.i;
    const m = label.exec(this.s);
    if (m) { this.i += m[0].length; const node = this.statement(); node.label = m[1].toLowerCase(); return node; }
    const word = this.word(), flat = word.toLowerCase(), after = this.s[this.i + word.length];
    if (KEYWORDS.has(flat) && !(after && /[\w.\\:/=-]/.test(after) && !(isDash(after) && flat === "return"))) {
      const from = this.i;
      this.i += word.length;
      const node = this.keyword(flat);
      if (node) return node;
      this.i = from;
    }
    return this.chain();
  }
  condition() { this.need("("); this.skip(true); const node = this.chain(); this.need(")"); return node; }
  keyword(word) {
    switch (word) {
      case "if": {
        const parts = [[this.condition(), this.block()]];
        let other = null;
        for (;;) {
          const from = this.i;
          this.skip(true);
          const next = this.word().toLowerCase();
          if (next === "elseif") { this.i += 6; parts.push([this.condition(), this.block()]); } else if (next === "else") { this.i += 4; this.skip(true); if (/^if\b/i.test(this.s.slice(this.i, this.i + 3))) { this.i += 2; parts.push([this.condition(), this.block()]); continue; } other = this.block(); break; } else { this.i = from; break; }
        }
        return { t: "if", parts, other };
      }
      case "while": return { t: "while", test: this.condition(), body: this.block() };
      case "do": { const body = this.block(); this.skip(true); const kind = this.word().toLowerCase(); if (kind !== "while" && kind !== "until") this.fail("Missing while or until"); this.i += 5; return { t: "do", body, test: this.condition(), until: kind === "until" }; }
      case "for": {
        this.need("("); this.skip(true);
        const part = (close) => { this.skip(true); if (this.s[this.i] === close) return null; const list = [this.statement()]; for (;;) { this.skip(true); if (this.s[this.i] !== ",") return list; this.i++; this.skip(true); list.push(this.statement()); } };
        const first = part(";"); this.skip(true); if (this.s[this.i] === ";") this.i++;
        const test = part(";"); this.skip(true); if (this.s[this.i] === ";") this.i++;
        const step = part(")"); this.need(")");
        return { t: "for", first, test: test?.[0] ?? null, step, body: this.block() };
      }
      case "foreach": {
        this.skip();
        if (/^-parallel\b/i.test(this.s.slice(this.i, this.i + 10))) this.i += 9;
        this.skip(true);
        if (this.s[this.i] !== "(") return null;
        this.i++; this.skip(true);
        const name = this.variable(); this.skip(true);
        if (this.word().toLowerCase() !== "in") return null;
        this.i += 2; this.skip(true);
        const list = this.chain();
        this.need(")");
        if (/^\s*-ThrottleLimit\s+\d+/i.test(this.s.slice(this.i, this.i + 40))) this.i += /^\s*-ThrottleLimit\s+\d+/i.exec(this.s.slice(this.i, this.i + 40))[0].length;
        return { t: "foreach", name, list, body: this.block() };
      }
      case "switch": {
        const node = { t: "switch", mode: "", exact: false, file: null, cases: [], other: null };
        for (;;) { this.skip(true); const m = /^-(regex|wildcard|exact|casesensitive|parallel|file)\b/i.exec(this.s.slice(this.i, this.i + 16)); if (!m) break; this.i += m[0].length; const kind = m[1].toLowerCase(); if (kind === "casesensitive") node.exact = true; else if (kind === "file") { this.skip(); node.file = this.argument(); } else node.mode = kind; }
        if (!node.file) node.value = this.condition();
        this.need("{");
        for (;;) {
          this.ends();
          if (this.s[this.i] === "}") { this.i++; return node; }
          if (this.s[this.i] === undefined) this.fail("Missing }");
          const isDefault = /^default\s*\{/i.test(this.s.slice(this.i, this.i + 200));
          if (isDefault) { this.i += 7; node.other = this.block(); continue; }
          const test = this.s[this.i] === "{" ? this.unary() : this.argument();
          node.cases.push([test, this.block()]);
        }
      }
      case "try": {
        const node = { t: "try", body: this.block(), catches: [], last: null };
        for (;;) {
          const from = this.i;
          this.skip(true);
          const next = this.word().toLowerCase();
          if (next === "catch") { this.i += 5; const types = []; for (;;) { this.skip(true); if (this.s[this.i] === ",") { this.i++; continue; } if (this.s[this.i] !== "[") break; types.push(this.typeName()); } node.catches.push({ types, body: this.block() }); } else if (next === "finally") { this.i += 7; node.last = this.block(); } else { this.i = from; return node; }
        }
      }
      case "trap": { this.skip(true); let type = null; if (this.s[this.i] === "[") type = this.typeName(); return { t: "trap", type, body: this.block() }; }
      case "return": case "throw": case "exit": { this.skip(); const c = this.s[this.i]; return { t: word, value: c === undefined || ";\n})".includes(c) ? null : this.statement() }; }
      case "break": case "continue": { this.skip(); const name = this.word(); this.i += name.length; if (!name && this.s[this.i] === "$") this.unary(); return { t: word, label: name.toLowerCase() || null }; }
      case "function": case "filter": case "workflow": {
        this.skip(true);
        const m = /[^\s({;]+/y; m.lastIndex = this.i;
        const name = m.exec(this.s)?.[0];
        if (!name) this.fail("Missing a function name");
        this.i += name.length; this.skip(true);
        let params = null;
        if (this.s[this.i] === "(") { this.i++; params = this.parameters(); }
        this.need("{");
        const body = this.body("}");
        if (params) body.params = params;
        if (word === "filter" && !body.process) { body.process = body.end; body.end = []; }
        return { t: "function", name: name.replace(/^(?:global|script|local|private):/i, ""), body };
      }
      case "class": case "enum": return this.classOf(word);
      case "using": { const from = this.i; while (this.i < this.s.length && !"\n;".includes(this.s[this.i])) this.i++; const m = /^\s*namespace\s+([\w.]+)/i.exec(this.s.slice(from, this.i)); if (m) (this.spaces ??= []).push(m[1]); return NOTHING; }
      case "data": { this.skip(true); const name = this.word(); this.i += name.length; this.skip(true); if (/^-supportedcommand/i.test(this.s.slice(this.i, this.i + 20))) while (this.i < this.s.length && this.s[this.i] !== "{") this.i++; if (this.s[this.i] !== "{") return null; const body = this.block(); return name ? { t: "assign", op: "=", target: { t: "var", name: name.toLowerCase() }, value: { t: "sub", body } } : { t: "sub", body }; }
      case "param": { this.skip(true); if (this.s[this.i] !== "(") return null; this.i++; const params = this.parameters(); return { t: "late-param", params }; }
      case "inlinescript": case "parallel": case "sequence": { this.skip(true); return this.s[this.i] === "{" ? { t: "group", body: this.block() } : null; }
      case "begin": case "process": case "end": case "clean": case "dynamicparam": { this.skip(true); return this.s[this.i] === "{" ? { t: "group", body: this.block() } : null; }
      case "configuration": return null;
      default: return null;
    }
  }
  classOf(kind) {
    this.skip();
    const name = this.word();
    if (!name) return null;
    this.i += name.length;
    const node = { t: "class", kind, name, base: [], props: [], methods: [], values: [] };
    this.skip(true);
    if (this.s[this.i] === ":") { this.i++; const m = /[^{]*/y; m.lastIndex = this.i; const list = m.exec(this.s)[0]; this.i += list.length; node.base = list.split(",").map((b) => b.trim()).filter(Boolean); }
    this.need("{");
    for (;;) {
      this.ends();
      if (this.s[this.i] === "}") { this.i++; return node; }
      if (this.s[this.i] === undefined) this.fail("Missing }");
      if (kind === "enum") { const item = this.word(); if (!item) this.fail("Bad enum"); this.i += item.length; this.skip(); let value = null; if (this.s[this.i] === "=") { this.i++; this.skip(); value = this.expression(); } node.values.push([item, value]); continue; }
      let type = null, still = false;
      for (;;) { this.skip(true); if (this.s[this.i] === "[") { if (/^\[\s*[\w.]+\s*\(/.test(this.s.slice(this.i, this.i + 200))) this.attribute(); else type = this.typeName(); continue; } const m = /^(static|hidden)\b/i.exec(this.s.slice(this.i, this.i + 8)); if (!m) break; if (/static/i.test(m[1])) still = true; this.i += m[1].length; }
      if (this.s[this.i] === "$") { const v = this.variable(); this.skip(); let value = null; if (this.s[this.i] === "=") { this.i++; this.skip(true); value = this.statement(); } node.props.push({ name: v.name, type, value, still }); continue; }
      const item = this.word();
      if (!item) this.fail("Bad class member");
      this.i += item.length; this.need("(");
      const params = this.parameters();
      this.skip(true);
      let up = null;
      if (this.s[this.i] === ":") { this.i++; this.skip(true); this.i += this.word().length; this.need("("); up = this.list(")"); }
      this.need("{");
      const body = this.body("}");
      body.params = params;
      node.methods.push({ name: item, body, still, up, type });
    }
  }
  parameters() {
    const list = [];
    for (;;) {
      this.skip(true);
      const c = this.s[this.i];
      if (c === ")") { this.i++; return list; }
      if (c === ",") { this.i++; continue; }
      const item = { type: null, name: null, value: null, attributes: [] };
      while (this.s[this.i] === "[") {
        const from = this.i, a = this.attribute();
        if (a.args) item.attributes.push(a); else { this.i = from; item.type = this.typeName(); }
        this.skip(true);
      }
      if (this.s[this.i] !== "$") this.fail("Bad parameter");
      item.name = this.variable().name;
      this.skip(true);
      if (this.s[this.i] === "=") { this.i++; this.skip(true); item.value = this.expression(true); }
      list.push(item);
    }
  }
  attribute() {
    this.need("["); this.skip(true);
    const m = /[\w.]+/y; m.lastIndex = this.i;
    const name = m.exec(this.s)?.[0];
    if (!name) this.fail("Bad attribute");
    this.i += name.length; this.skip(true);
    if (this.s[this.i] !== "(") { let depth = 1; while (depth && this.i < this.s.length) { const c = this.s[this.i++]; if (c === "[") depth++; else if (c === "]") depth--; } return { name: name.toLowerCase(), args: null }; }
    this.i++;
    const args = [];
    for (;;) {
      this.skip(true);
      if (this.s[this.i] === ")") { this.i++; break; }
      if (this.s[this.i] === ",") { this.i++; continue; }
      const named = /^([A-Za-z]\w*)\s*(=)?/.exec(this.s.slice(this.i, this.i + 80));
      if (named) { this.i += named[0].length; this.skip(true); args.push({ name: named[1].toLowerCase(), value: named[2] ? this.expression(true) : null }); } else args.push({ name: null, value: this.expression(true) });
    }
    this.need("]");
    return { name: name.toLowerCase(), args };
  }

  chain() {
    let left = this.pipeline();
    for (;;) {
      this.skip();
      const op = this.at("&&") ? "&&" : this.at("||") ? "||" : null;
      if (!op) return left;
      this.i += 2; this.skip(true);
      left = { t: "chain", op, a: left, b: this.statement() };
    }
  }
  pipeline() {
    const first = this.element(true);
    if (first.t === "assign") return first;
    const stages = [first];
    for (;;) {
      this.skip();
      let next = this.i;
      if (this.s[next] === "\n") { const m = /[\s\u00a0]*(?:#[^\n]*\n[\s]*)*\|(?!\|)/y; m.lastIndex = next; const found = m.exec(this.s); if (!found) break; next += found[0].length - 1; }
      if (this.s[next] !== "|" || this.s[next + 1] === "|") break;
      this.i = next + 1; this.skip(true);
      stages.push(this.element(false));
    }
    return stages.length === 1 ? first : { t: "pipe", stages };
  }
  starts() {
    const c = this.s[this.i], d = this.s[this.i + 1];
    if (c === undefined) return false;
    if (c === "$" || c === "(" || c === "[" || c === "{" || c === "," || c === "!" || isSingle(c) || isDouble(c)) return true;
    if (c === "@") return d === "(" || d === "{" || isSingle(d ?? "") || isDouble(d ?? "");
    if (/[\d.]/.test(c)) { NUMBER.lastIndex = this.i; const m = NUMBER.exec(this.s); return Boolean(m) && (ENDS.has(this.s[this.i + m[0].length]) || /[-+*/%=.[\]]/.test(this.s[this.i + m[0].length])); }
    if (c === "+") return true;
    if (isDash(c)) return /[\d$(.\s[-]/.test(d ?? "") || /^.(?:not|bnot|join|[ic]?split)(?!\w)/i.test(this.s.slice(this.i, this.i + 8));
    return false;
  }
  element(first) {
    this.skip();
    if (!this.starts()) return this.command();
    const value = this.expression();
    this.skip();
    if (first) {
      const m = /^(=|\+=|-=|\*=|\/=|%=|\?\?=)(?!=)/.exec(this.s.slice(this.i, this.i + 4));
      if (m) { this.i += m[0].length; this.skip(true); return { t: "assign", op: m[1], target: value, value: this.statement() ?? NOTHING }; }
    }
    const redirects = [];
    while (this.redirect(redirects)) this.skip();
    return redirects.length ? { t: "command", name: text("Write-Output"), args: [{ value }], redirects } : value;
  }
  redirect(list) {
    const m = /^([1-6*])?(>>|>|<)(?:&([12]))?/.exec(this.s.slice(this.i, this.i + 5));
    if (!m) return false;
    this.i += m[0].length;
    if (m[3]) { list.push({ from: m[1] ?? "1", same: true }); return true; }
    this.skip();
    list.push({ from: m[1] ?? "1", add: m[2] === ">>", to: this.piece() });
    return true;
  }
  command() {
    const node = { t: "command", name: null, args: [], redirects: [], call: null }, c = this.s[this.i];
    if (c === "&" || (c === "." && /[\s'"$({&\u2018-\u201e]/.test(this.s[this.i + 1] ?? ""))) { node.call = c; this.i++; this.skip(); }
    if (this.s[this.i] === undefined || ";|)}\n,<>&".includes(this.s[this.i])) this.fail("Missing a command");
    const from = this.i;
    node.name = this.piece(true);
    node.raw = this.s.slice(from, this.i);
    for (;;) {
      this.skip();
      const next = this.s[this.i];
      if (next === undefined || ";|)}\n&".includes(next)) { if (next === "&" && this.s[this.i + 1] !== "&") this.i++; break; }
      if (/[<>1-6*]/.test(next) && this.redirect(node.redirects)) continue;
      if (this.at("--%")) { let end = this.i; while (end < this.s.length && !"\n|".includes(this.s[end])) end++; node.args.push({ value: text(this.s.slice(this.i + 3, end).trim()), loose: true }); this.i = end; break; }
      const m = isDash(next) ? /^.([A-Za-z_?][\w?-]*)(:)?/.exec(this.s.slice(this.i, this.i + 100)) : null;
      if (m && ENDS.has(this.s[this.i + m[0].length]) || m?.[2]) {
        this.i += m[0].length;
        const arg = { param: m[1], raw: `-${m[1]}${m[2] ?? ""}` };
        if (m[2]) { this.skip(); arg.value = this.argument(); arg.tied = true; }
        node.args.push(arg);
        continue;
      }
      if (next === "@" && /[A-Za-z_]/.test(this.s[this.i + 1] ?? "")) { this.i++; const name = /[\w:]+/y; name.lastIndex = this.i; const found = name.exec(this.s)[0]; this.i += found.length; node.args.push({ splat: found.toLowerCase() }); continue; }
      const start = this.i, value = this.argument();
      if (this.i === start) this.fail("Unexpected text");
      node.args.push({ value, raw: this.s.slice(start, this.i) });
    }
    return node;
  }
  argument() {
    const first = this.piece(), items = [first];
    for (;;) {
      const from = this.i;
      this.skip();
      if (this.s[this.i] !== ",") { this.i = from; break; }
      this.i++; this.skip(true);
      items.push(this.piece());
    }
    return items.length === 1 ? first : { t: "array", items };
  }
  piece(name = false) {
    const parts = [];
    let plain = "", bare = true;
    const push = (node) => { if (plain) { parts.push(text(plain)); plain = ""; } parts.push(node); };
    const { s } = this, from = this.i, c0 = s[this.i];
    if (c0 === ",") { this.i++; this.skip(); return { t: "comma", item: this.piece() }; }
    if (!name) { NUMBER.lastIndex = this.i; const m = NUMBER.exec(s); if (m && ENDS.has(s[this.i + m[0].length])) return Object.assign(this.number(m), { raw: m[0] }); if (isDash(c0)) { NUMBER.lastIndex = this.i + 1; const n = NUMBER.exec(s); if (n && ENDS.has(s[this.i + 1 + n[0].length])) { this.i++; const node = this.number(n); return { ...node, v: -node.v, raw: `-${n[0]}` }; } } }
    if (c0 === "[" && name) { let v = this.primary(); v = this.postfix(v); return v; }
    for (;;) {
      const c = s[this.i];
      if (c === "`") { if (s[this.i + 1] === "\n" || s[this.i + 1] === "\r") break; this.i++; plain += ESCAPES[s[this.i]] ?? s[this.i] ?? ""; this.i++; bare = false; continue; }
      if (c === "(" || c === "{" || (c === "@" && this.i === from)) {
        if (this.i !== from) break;
        if (c === "@" && !/[({'"\u2018-\u201e]/.test(s[this.i + 1] ?? "")) { plain += c; this.i++; continue; }
        push(this.postfix(this.primary())); bare = false;
        if (c === "{") break;
        continue;
      }
      if (ENDS.has(c) || (isSpace(c ?? ""))) break;
      if (c === "$") {
        if (/[\w{(?$^:]/.test(s[this.i + 1] ?? "")) { const v = this.primary(true); push(this.i !== from && parts.length === 0 && !plain ? this.postfix(v, true) : parts.length || plain ? v : this.postfix(v, true)); bare = false; continue; }
        plain += c; this.i++; continue;
      }
      if (isSingle(c) || isDouble(c)) { const v = this.string(); push(parts.length === 0 && !plain && this.i < s.length && !name ? this.postfix(v, true) : v); bare = false; continue; }
      plain += c; this.i++;
    }
    if (!parts.length) return { t: "const", v: plain, bare: bare && Boolean(plain), word: true };
    if (plain) parts.push(text(plain));
    return parts.length === 1 ? parts[0] : { t: "join", parts };
  }

  expression(single = false) { return this.deeper(() => this.ternary(single)); }
  ternary(single) {
    let left = this.binary(1, single);
    this.skip();
    while (this.at("??") && this.s[this.i + 2] !== "=") { this.i += 2; this.skip(true); left = { t: "either", a: left, b: this.binary(1, single) }; this.skip(); }
    if (this.s[this.i] === "?" && /[\s($'"]/.test(this.s[this.i + 1] ?? "")) { this.i++; this.skip(true); const yes = this.ternary(single); this.need(":"); this.skip(true); return { t: "ternary", test: left, yes, no: this.ternary(single) }; }
    return left;
  }
  operator() {
    this.skip();
    const c = this.s[this.i];
    if (c === undefined) return null;
    if (isDash(c)) {
      OPERATOR.lastIndex = this.i;
      const m = OPERATOR.exec(this.s);
      if (m) return { op: (m[2] ?? m[3]).toLowerCase(), exact: m[1]?.toLowerCase() === "c", size: m[0].length };
      return this.s[this.i + 1] === "=" || isDash(this.s[this.i + 1] ?? "") ? null : { op: "-", size: 1 };
    }
    if ("+*/%".includes(c)) return this.s[this.i + 1] === "=" || (c === "*" && this.s[this.i + 1] === ">") || (c === "+" && this.s[this.i + 1] === "+") ? null : { op: c, size: 1 };
    if (c === "." && this.s[this.i + 1] === ".") return { op: "..", size: 2 };
    return null;
  }
  binary(least, single) {
    let left = this.commas(single);
    for (;;) {
      const from = this.i, found = this.operator();
      if (!found) { this.i = from; return left; }
      const level = LEVEL[found.op] ?? 3;
      if (level < least) { this.i = from; return left; }
      this.i += found.size; this.skip(true);
      const right = this.binary(level + 1, single);
      left = { t: "op", op: found.op, exact: found.exact, a: left, b: right };
      this.tick();
    }
  }
  commas(single) {
    const first = this.unary(single);
    if (single) return first;
    const items = [first];
    for (;;) {
      const from = this.i;
      this.skip();
      if (this.s[this.i] !== ",") { this.i = from; break; }
      this.i++; this.skip(true);
      items.push(this.unary(single));
    }
    return items.length === 1 ? first : { t: "array", items };
  }
  unary(single) { return this.deeper(() => this.single(single)); }
  single(single) {
    this.skip();
    const { s } = this, c = s[this.i];
    if (c === "," && !single) { this.i++; this.skip(true); return { t: "comma", item: this.unary() }; }
    if (c === "!") { this.i++; return { t: "not", a: this.unary(single) }; }
    if (c === "+" && s[this.i + 1] === "+") { this.i += 2; return { t: "step", by: 1, before: true, a: this.unary(single) }; }
    if (c === "+") { this.i++; return { t: "plus", a: this.unary(single) }; }
    if (isDash(c ?? "")) {
      const m = /^.(not|bnot|join|([ic])?split)(?!\w)/i.exec(s.slice(this.i, this.i + 9));
      if (m) { this.i += m[0].length; this.skip(true); const name = m[1].toLowerCase(); return { t: name === "not" ? "not" : name === "bnot" ? "bnot" : name === "join" ? "joined" : "parted", a: this.unary(single) }; }
      if (isDash(s[this.i + 1] ?? "")) { this.i += 2; return { t: "step", by: -1, before: true, a: this.unary(single) }; }
      this.i++;
      const a = this.unary(single);
      return a.t === "const" && typeof a.v === "number" ? { t: "const", v: -a.v } : { t: "minus", a };
    }
    if (c === "[") {
      const from = this.i, type = this.typeName(), here = this.i;
      this.skip();
      const next = s[this.i];
      if (this.at("::") || next === undefined) { this.i = here; return this.postfix({ t: "type", name: type }); }
      if (next === "(" && /^(?:parameter|cmdletbinding|validate\w+|alias|allow\w+|diagnostics\.codeanalysis\w*)/i.test(type)) { this.i = from; this.attribute(); this.skip(true); return this.unary(single); }
      const dashed = isDash(next) && !/^.(?:[ic]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|replace|contains|notcontains|in|notin)|is|isnot|as|and|or|xor|f|band|bor|bxor)(?![a-z_])/i.test(s.slice(this.i, this.i + 14));
      if ("$([{@!+'\"".includes(next) || /[\d]/.test(next) || (next === "." && /\d/.test(s[this.i + 1] ?? "")) || isSingle(next) || isDouble(next) || dashed) return { t: "cast", type, a: this.unary(single) };
      this.i = here;
      return this.postfix({ t: "type", name: type });
    }
    return this.postfix(this.primary());
  }
  postfix(node, bare = false) {
    const { s } = this;
    let left = node;
    for (;;) {
      this.tick();
      let c = s[this.i];
      if (!bare && (c === "\n" || c === "\r")) { const m = /\s*(?:#[^\n]*\n\s*)*\.(?=[A-Za-z_]\w*\s*\()/y; m.lastIndex = this.i; const found = m.exec(s); if (!found) return left; this.i += found[0].length - 1; c = "."; }
      let soft = false;
      if (c === "?" && (s[this.i + 1] === "." || s[this.i + 1] === "[") && left.t !== "var") { soft = true; this.i++; c = s[this.i]; }
      const still = c === ":" && s[this.i + 1] === ":";
      if (still || (c === "." && s[this.i + 1] !== ".")) {
        const from = this.i;
        this.i += still ? 2 : 1;
        if (!bare) this.skip(true);
        const d = s[this.i];
        let name;
        if (d === "$" || d === "(") name = this.primary(); else if (isSingle(d ?? "") || isDouble(d ?? "")) name = this.string(); else { const m = /(?:[\p{L}\p{N}_]|`(?=\S))+/uy; m.lastIndex = this.i; const found = m.exec(s)?.[0]; if (!found) { this.i = from; return left; } this.i += found.length; name = text(found.replace(/`/g, "")); }
        if (s[this.i] === "(") { this.i++; left = { t: "call", a: left, name, args: this.list(")"), still, soft }; } else if (s[this.i] === "{" && name.v !== undefined) left = { t: "call", a: left, name, args: [this.primary()], still, soft }; else left = { t: "member", a: left, name, still, soft };
        continue;
      }
      if (c === "[") { this.i++; this.skip(true); const index = this.expression(); this.need("]"); left = { t: "index", a: left, index, soft }; continue; }
      if (!bare && c === " " && /^(?:var|member|index)$/.test(left.t)) { const m = /^ +(\+\+|--)(?=\s*(?:[;)}\r\n]|$))/.exec(s.slice(this.i, this.i + 40)); if (m) { this.i += m[0].length; left = { t: "step", by: m[1] === "++" ? 1 : -1, a: left }; continue; } }
      if (c === "+" && s[this.i + 1] === "+" && !bare) { this.i += 2; left = { t: "step", by: 1, a: left }; continue; }
      if (isDash(c ?? "") && isDash(s[this.i + 1] ?? "") && !bare && /^(?:var|member|index)$/.test(left.t)) { this.i += 2; left = { t: "step", by: -1, a: left }; continue; }
      return left;
    }
  }
  list(close) {
    const items = [];
    for (;;) {
      this.skip(true);
      const c = this.s[this.i];
      if (c === close) { this.i++; return items; }
      if (c === ",") { this.i++; continue; }
      if (c === undefined) this.fail(`Missing ${close}`);
      items.push(this.expression(true));
      this.skip(true);
      if (this.s[this.i] !== "," && this.s[this.i] !== close) this.fail(`Missing ${close}`);
    }
  }
  number(m) {
    this.i += m[0].length;
    let v = m[1] ? parseInt(m[1], 16) : Number(m[2]);
    if (m[1] && !m[3]) { if (m[1].length === 8 && v > 0x7fffffff) v |= 0; else if (m[1].length > 13) v = Number(BigInt.asIntN(64, BigInt(`0x${m[1]}`))); }
    if (m[4]) v *= SIZE[m[4].toLowerCase()];
    return { t: "const", v };
  }
  primary(bare = false) {
    const { s } = this, c = s[this.i], d = s[this.i + 1];
    if (c === "$") {
      if (d === "(") { this.i += 2; const body = this.statements(")"); this.need(")"); return { t: "sub", body }; }
      return this.variable(bare);
    }
    if (c === "(") { this.i++; this.skip(true); if (s[this.i] === ")") this.fail("An expression was expected"); const body = this.statements(")"); this.need(")"); return { t: "paren", a: body[0], more: body.length > 1 ? body : null }; }
    if (c === "@") {
      if (d === "(") { this.i += 2; const body = this.statements(")"); this.need(")"); return { t: "list", body }; }
      if (d === "{") { this.i += 2; return this.hash(); }
      if (isSingle(d ?? "") || isDouble(d ?? "")) return this.string();
      if (/[A-Za-z_]/.test(d ?? "")) { this.i++; return this.named(); }
    }
    if (c === "{") { this.i++; return { t: "block", body: this.body("}") }; }
    if (isSingle(c ?? "") || isDouble(c ?? "")) return this.string();
    if (c === "[") return { t: "type", name: this.typeName() };
    NUMBER.lastIndex = this.i;
    const m = NUMBER.exec(s);
    if (m) { if (/^\d+\.$/.test(m[2] ?? "") || /^\d+\./.test(m[2] ?? "") && s[this.i + m[2].indexOf(".") + 1] === ".") { const whole = /^\d+/.exec(m[2])[0]; this.i += whole.length; return text(Number(whole)); } return this.number(m); }
    if (/\d/.test(c ?? "")) { const whole = /^\d+/.exec(s.slice(this.i, this.i + 30))[0]; this.i += whole.length; return text(Number(whole)); }
    return this.fail(c === undefined ? "The code ends too early" : "Unexpected text");
  }
  named() { const m = /[\w]+/y; m.lastIndex = this.i; const name = m.exec(this.s)[0]; this.i += name.length; return { t: "var", name: name.toLowerCase() }; }
  variable(bare = false) {
    const { s } = this;
    if (s[this.i] === "$" || s[this.i] === "@") this.i++;
    if (s[this.i] === "{") { let end = this.i + 1, name = ""; while (end < s.length && s[end] !== "}") { if (s[end] === "`") end++; name += s[end++]; } this.i = end + 1; return { t: "var", name: name.toLowerCase() }; }
    const m = /(?:[$^](?![\w])|\?(?!\w)|(?:[\p{L}\p{N}_?]+:(?=[\p{L}\p{N}_?]))?[\p{L}\p{N}_?]+)/uy;
    m.lastIndex = this.i;
    let name = m.exec(s)?.[0];
    if (!name) { if (s[this.i] === ":" ) { this.i++; return this.variable(bare); } if (s[this.i] === "$") { this.i++; return { t: "var", name: "$" }; } this.fail("Bad variable"); }
    if (name.length > 1 && name.endsWith("?") && !bare && /[.[]/.test(s[this.i + name.length] ?? "")) name = name.slice(0, -1);
    this.i += name.length;
    return { t: "var", name: name.toLowerCase() };
  }
  hash() {
    const pairs = [];
    for (;;) {
      this.ends();
      const c = this.s[this.i];
      if (c === "}") { this.i++; return { t: "hash", pairs }; }
      if (c === undefined) this.fail("Missing }");
      if (c === ",") { this.i++; continue; }
      const word = /[\p{L}\p{N}_-]+(?=\s*=)/uy; word.lastIndex = this.i;
      const m = word.exec(this.s);
      let key;
      if (m) { this.i += m[0].length; key = text(/^\d+$/.test(m[0]) ? Number(m[0]) : m[0]); } else key = this.unary(true);
      this.need("="); this.skip(true);
      pairs.push([key, this.statement() ?? NOTHING]);
    }
  }
  typeName() {
    this.need("[");
    let depth = 1, out = "";
    while (this.i < this.s.length) {
      if (this.s.startsWith("<#", this.i)) { const end = this.s.indexOf("#>", this.i + 2); if (end < 0) this.fail("Missing #>"); this.i = end + 2; continue; }
      const c = this.s[this.i++];
      if (c === "[") depth++; else if (c === "]" && --depth === 0) { const name = out.replace(/[\s`]+/g, "").replace(/(?:,[\w.]+)?,Version=[^\[\]]*/i, "").replace(/,(?:mscorlib|system)\b.*$/i, ""); if (this.spaces && /^\w+$/.test(name)) { const whole = this.spaces.map((space) => `${space}.${name}`).find((n) => Parser.knows(n)); if (whole) return whole; } if (!name || !/^[\p{L}_]/u.test(name)) this.fail("Bad type name"); return name; }
      if (c === "\n" && depth === 1 && !out.trim()) continue;
      if (/[;{}$"'=|]/.test(c) && !(c === "=" && /,.*(?:Version|Culture|PublicKeyToken)$/is.test(out))) this.fail("Bad type name");
      out += c;
    }
    return this.fail("Missing ]");
  }

  string() {
    const { s } = this;
    if (s[this.i] === "@") {
      const quote = s[this.i + 1], line = s.indexOf("\n", this.i);
      if (line < 0) this.fail("Bad text block");
      const one = isSingle(quote), same = one ? isSingle : isDouble;
      let end = line;
      for (;;) {
        const c = s[end];
        if (c === undefined) this.fail("The text block has no end");
        if (c === "\n" && s[end + 2] === "@" && same(s[end + 1])) break;
        if (!one && c === "`") end += s[end + 1] === "\r" || s[end + 1] === "\n" ? 1 : 2; else if (!one && c === "$" && s[end + 1] === "(") end = this.across(end + 2); else end++;
      }
      const body = end === line ? "" : s.slice(line + 1, s[end - 1] === "\r" ? end - 1 : end);
      this.i = end + 3;
      return one ? text(body) : this.inside(body, true);
    }
    const quote = s[this.i], same = isSingle(quote) ? isSingle : isDouble;
    let end = this.i + 1;
    if (same === isSingle) {
      let out = "";
      for (;;) { if (end >= s.length) this.fail("The text has no end"); if (same(s[end])) { if (!same(s[end + 1] ?? "")) break; out += s[end]; end += 2; } else out += s[end++]; }
      this.i = end + 1;
      return text(out);
    }
    let depth = 0;
    const from = end;
    for (;;) {
      const c = s[end];
      if (c === undefined) this.fail("The text has no end");
      if (c === "`") { end += 2; continue; }
      if (c === "$" && s[end + 1] === "(") { end = this.across(end + 2); continue; }
      if (depth === 0 && same(c)) { if (!same(s[end + 1] ?? "")) break; end += 2; continue; }
      end++;
    }
    this.i = end + 1;
    return this.inside(s.slice(from, end), false);
  }
  across(from) {
    const inner = new Parser(this.s, this.tick);
    inner.i = from; inner.deep = this.deep + 1;
    if (inner.deep > 390) this.fail("The code is nested too deeply");
    inner.statements(")"); inner.need(")");
    return inner.i;
  }
  inside(body, block) {
    const parts = [];
    let plain = "", i = 0;
    const push = (node) => { if (plain) { parts.push(text(plain)); plain = ""; } parts.push(node); };
    while (i < body.length) {
      const c = body[i];
      if (c === "`" && i + 1 < body.length) {
        const n = body[i + 1];
        if (n === "u" && body[i + 2] === "{") { const end = body.indexOf("}", i); if (end > 0) { plain += String.fromCodePoint(Math.min(0x10ffff, parseInt(body.slice(i + 3, end), 16) || 0)); i = end + 1; continue; } }
        if (n === "\r" && body[i + 2] === "\n") { plain += "\r\n"; i += 3; continue; }
        plain += ESCAPES[n] ?? n; i += 2; continue;
      }
      if (!block && isDouble(c)) { plain += c; i += 2; continue; }
      if (c === "$" && i + 1 < body.length) {
        const inner = new Parser(body, this.tick);
        inner.deep = this.deep + 1;
        if (inner.deep > 390) this.fail("The code is nested too deeply");
        inner.i = i;
        if (body[i + 1] === "(") { push(inner.primary()); i = inner.i; continue; }
        if (/[\p{L}\p{N}_{?$^]/u.test(body[i + 1]) || (body[i + 1] === ":" && /\w/.test(body[i + 2] ?? ""))) { try { push(inner.variable(true)); i = inner.i; continue; } catch (error) { if (!(error instanceof SyntaxProblem)) throw error; } }
      }
      plain += c; i++;
    }
    if (!parts.length) return text(plain);
    if (plain) parts.push(text(plain));
    return { t: "join", parts, quoted: true };
  }
}

Parser.knows = () => false;
export const parse = (source, tick) => new Parser(source, tick).script();
