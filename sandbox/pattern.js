const WORD = (c) => (c > 47 && c < 58) || (c > 64 && c < 91) || c === 95 || (c > 96 && c < 123) || (c > 169 && (c < 0x2b0 || (c > 0x36f && c < 0x2000)));
const SPACE = (c) => c === 32 || (c > 8 && c < 14) || c === 0x85 || c === 0xa0 || c === 0x2028 || c === 0x2029;
const DIGIT = (c) => c > 47 && c < 58;
const UPPER = (c) => { const s = String.fromCharCode(c); return s !== s.toLowerCase(); };
const LOWER = (c) => { const s = String.fromCharCode(c); return s !== s.toUpperCase(); };
const LETTER = (c) => UPPER(c) || LOWER(c) || (c > 0x5cf && WORD(c));
const CLASSES = {
  w: [WORD, "\\w\\u00aa-\\u02af\\u0370-\\u1fff"], s: [SPACE, "\\s"], d: [DIGIT, "0-9"],
};
const NAMED = { l: LETTER, lu: UPPER, ll: LOWER, n: DIGIT, nd: DIGIT, p: (c) => (c > 32 && c < 48 && c !== 36 && c !== 43) || c === 58 || c === 59 || c === 63 || c === 64 || (c > 90 && c < 97 && c !== 94 && c !== 96) || c === 123 || c === 125, s: (c) => "$+<=>^`|~".includes(String.fromCharCode(c)), z: SPACE, zs: SPACE, c: (c) => c < 32 || (c > 126 && c < 160), isbasiclatin: (c) => c < 128, iscyrillic: (c) => c > 0x3ff && c < 0x500 };
const CONTROL = { n: 10, r: 13, t: 9, f: 12, v: 11, a: 7, e: 27, 0: 0 };
const hex = (code) => `\\u${code.toString(16).padStart(4, "0")}`;
const both = (code, fold) => { if (!fold) return [code]; const c = String.fromCharCode(code), a = c.toLowerCase(), b = c.toUpperCase(); return a === b || a.length > 1 || b.length > 1 ? [code] : [a.charCodeAt(0), b.charCodeAt(0)]; };

class Reader {
  constructor(source, options) {
    this.s = source; this.i = 0; this.groups = []; this.simple = true; this.loops = 0;
    this.tree = this.alternatives({ i: false, m: false, s: false, x: false, n: false, ...options });
    if (this.i < source.length) throw new Error(`Too many )'s in the pattern ${source}`);
    let next = 1;
    for (const group of this.groups) if (!group.name) group.number = next++;
    const names = new Map();
    for (const group of this.groups) if (group.name) { if (/^\d+$/.test(group.name)) group.number = Number(group.name); else if (!names.has(group.name)) names.set(group.name, next++); group.number ??= names.get(group.name); }
    this.names = names;
    this.count = Math.max(next, ...this.groups.map((g) => g.number + 1));
  }
  alternatives(options) {
    const items = [this.sequence(options)];
    while (this.s[this.i] === "|") { this.i++; items.push(this.sequence(options)); }
    return items.length === 1 ? items[0] : { k: "alt", items };
  }
  sequence(options) {
    const items = [];
    const o = options;
    while (this.i < this.s.length && this.s[this.i] !== "|" && this.s[this.i] !== ")") {
      if (o.x) {
        if (/\s/.test(this.s[this.i])) { this.i++; continue; }
        if (this.s[this.i] === "#") { while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++; continue; }
      }
      const atom = this.atom(o);
      if (atom) items.push(this.repeated(atom, o));
    }
    return items.length === 1 ? items[0] : { k: "seq", items };
  }
  repeated(atom, o) {
    let item = atom;
    for (;;) {
      if (o.x) while (/\s/.test(this.s[this.i] ?? "")) this.i++;
      const c = this.s[this.i];
      let min, max;
      if (c === "*") [min, max] = [0, Infinity]; else if (c === "+") [min, max] = [1, Infinity]; else if (c === "?") [min, max] = [0, 1]; else {
        const m = c === "{" && /^\{(\d{1,9})(,(\d{0,9}))?\}/.exec(this.s.slice(this.i, this.i + 24));
        if (!m) return item;
        this.i += m[0].length - 1;
        min = Number(m[1]); max = m[2] ? (m[3] ? Number(m[3]) : Infinity) : min;
      }
      this.i++;
      let lazy = false;
      if (this.s[this.i] === "?") { lazy = true; this.i++; }
      if (max > 1 && max !== min) { this.loops++; if (hasLoop(item)) this.simple = false; }
      if (max > 5000 && max !== Infinity) this.simple = false;
      item = { k: "loop", item, min, max, lazy };
    }
  }
  one(test, js, fold) { return { k: "char", test, js, fold }; }
  literal(code, o) {
    const [a, b] = both(code, o.i);
    return this.one(b === undefined ? (c) => c === a : (c) => c === a || c === b, b === undefined ? hex(a) : `[${hex(a)}${hex(b)}]`);
  }
  escape(inside) {
    const c = this.s[this.i++];
    if (c === undefined) throw new Error("Illegal \\ at the end of the pattern");
    if (c === "x") { const m = /^[0-9a-f]{2}/i.exec(this.s.slice(this.i, this.i + 2)); if (!m) throw new Error("Bad \\x in the pattern"); this.i += 2; return parseInt(m[0], 16); }
    if (c === "u") { const m = /^[0-9a-f]{4}/i.exec(this.s.slice(this.i, this.i + 4)); if (!m) throw new Error("Bad \\u in the pattern"); this.i += 4; return parseInt(m[0], 16); }
    if (c === "c") return this.s.charCodeAt(this.i++) & 31;
    if (c === "b" && inside) return 8;
    if (c in CONTROL) return CONTROL[c];
    return c.charCodeAt(0);
  }
  category(negative) {
    const m = /^\{([\w-]+)\}/.exec(this.s.slice(this.i, this.i + 40));
    if (!m) throw new Error("Bad \\p in the pattern");
    this.i += m[0].length;
    this.simple = false;
    const test = NAMED[m[1].toLowerCase()] ?? NAMED[m[1][0].toLowerCase()] ?? (() => false);
    return negative ? (c) => !test(c) : test;
  }
  set(o) {
    const negative = this.s[this.i] === "^", tests = [];
    if (negative) this.i++;
    let js = "", first = true, minus = null;
    while (first || this.s[this.i] !== "]") {
      if (this.i >= this.s.length) throw new Error("Unterminated [] set in the pattern");
      first = false;
      let c = this.s[this.i++], code;
      if (c === "-" && this.s[this.i] === "[") { this.i++; minus = this.set(o); this.simple = false; continue; }
      if (c === "[" && this.s[this.i] === ":") { const m = /^:(\w+):\]/.exec(this.s.slice(this.i, this.i + 20)); if (m) this.simple = false; }
      if (c === "\\") {
        c = this.s[this.i];
        const kind = CLASSES[c?.toLowerCase()];
        if (kind) { this.i++; const flip = c !== c.toLowerCase(); tests.push(flip ? (x) => !kind[0](x) : kind[0]); if (flip) this.simple = false; js += kind[1]; continue; }
        if (c === "p" || c === "P") { this.i++; tests.push(this.category(c === "P")); continue; }
        code = this.escape(true);
      } else code = c.charCodeAt(0);
      if (this.s[this.i] === "-" && this.s[this.i + 1] !== "]" && this.s[this.i + 1] !== "[" && this.i + 1 < this.s.length) {
        this.i++;
        let end = this.s[this.i++];
        end = end === "\\" ? this.escape(true) : end.charCodeAt(0);
        if (end < code) throw new Error("[x-y] range in reverse order in the pattern");
        const from = code, to = end;
        if (o.i) {
          tests.push((x) => { if (x >= from && x <= to) return true; const s = String.fromCharCode(x), a = s.toLowerCase().charCodeAt(0), b = s.toUpperCase().charCodeAt(0); return (a >= from && a <= to) || (b >= from && b <= to); });
          js += `${hex(from)}-${hex(to)}`;
          const low = [Math.max(from, 65), Math.min(to, 90)], high = [Math.max(from, 97), Math.min(to, 122)];
          if (low[0] <= low[1]) js += `${hex(low[0] + 32)}-${hex(low[1] + 32)}`;
          if (high[0] <= high[1]) js += `${hex(high[0] - 32)}-${hex(high[1] - 32)}`;
        } else { tests.push((x) => x >= from && x <= to); js += `${hex(from)}-${hex(to)}`; }
      } else for (const one of new Set(both(code, o.i))) { tests.push((x) => x === one); js += hex(one); }
    }
    this.i++;
    const any = tests.length === 1 ? tests[0] : (x) => { for (const test of tests) if (test(x)) return true; return false; };
    const base = negative ? (x) => !any(x) : any;
    return this.one(minus ? (x) => base(x) && !minus.test(x) : base, `[${negative ? "^" : ""}${js}]`);
  }
  atom(o) {
    const c = this.s[this.i++];
    if (c === "(") return this.group(o);
    if (c === "[") return this.set(o);
    if (c === ".") return o.s ? this.one(() => true, "[\\s\\S]") : this.one((x) => x !== 10, "[^\\n]");
    if (c === "^") return { k: o.m ? "bol" : "start" };
    if (c === "$") return { k: o.m ? "eol" : "endz" };
    if (c === "*" || c === "+" || c === "?") throw new Error(`Quantifier {x,y} following nothing in the pattern ${this.s}`);
    if (c !== "\\") return this.literal(c.charCodeAt(0), o);
    const n = this.s[this.i], kind = CLASSES[n?.toLowerCase()];
    if (kind) { this.i++; return n === n.toLowerCase() ? this.one(kind[0], `[${kind[1]}]`) : this.one((x) => !kind[0](x), `[^${kind[1]}]`); }
    if (n === "p" || n === "P") { this.i++; return this.one(this.category(n === "P"), ""); }
    if (n === "b" || n === "B") { this.i++; return { k: "word", not: n === "B" }; }
    if (n === "A") { this.i++; return { k: "start" }; }
    if (n === "z") { this.i++; return { k: "end" }; }
    if (n === "Z") { this.i++; return { k: "endz" }; }
    if (n === "G") { this.i++; this.simple = false; return { k: "from" }; }
    const back = /^(?:([1-9]\d?)|k<(\w+)>|k'(\w+)')/.exec(this.s.slice(this.i, this.i + 60));
    if (back) { this.i += back[0].length; this.simple = false; return { k: "ref", to: back[1] ?? back[2] ?? back[3], fold: o.i }; }
    return this.literal(this.escape(false), o);
  }
  group(o) {
    let node = null;
    if (this.s[this.i] === "?") {
      const rest = this.s.slice(this.i, this.i + 80);
      let m;
      if ((m = /^\?#[^)]*\)/.exec(this.s.slice(this.i)))) { this.i += m[0].length; return null; }
      if ((m = /^\?(?:<([A-Za-z_]\w*|\d+)>|'([A-Za-z_]\w*|\d+)')/.exec(rest))) { this.i += m[0].length; node = { k: "group", name: m[1] ?? m[2] }; this.groups.push(node); } else if ((m = /^\?(<?)([=!])/.exec(rest))) { this.i += m[0].length; node = { k: "look", behind: m[1] !== "", not: m[2] === "!" }; if (m[1]) this.simple = false; } else if (rest.startsWith("?>")) { this.i += 2; this.simple = false; node = { k: "atomic" }; } else if ((m = /^\?([imnsx]*)(?:-([imnsx]*))?([:)])/.exec(rest))) {
        this.i += m[0].length;
        const next = m[3] === ")" ? o : { ...o };
        for (const flag of m[1]) next[flag] = true;
        for (const flag of m[2] ?? "") next[flag] = false;
        if (m[3] === ")") return null;
        node = { k: "plain" };
        node.item = this.alternatives(next);
      } else throw new Error(`Unrecognized grouping construct in the pattern ${this.s}`);
    } else if (o.n) node = { k: "plain" }; else { node = { k: "group" }; this.groups.push(node); }
    node.item ??= this.alternatives({ ...o });
    if (this.s[this.i++] !== ")") throw new Error(`Not enough )'s in the pattern ${this.s}`);
    return node.k === "plain" ? { k: "seq", items: [node.item], grouped: true } : node;
  }
}

const hasLoop = (node) => (node.k === "loop" ? node.max > 1 : node.k === "alt" ? true : node.items ? node.items.some(hasLoop) : node.item ? hasLoop(node.item) : false);
const SOURCE = {
  char: (n) => n.js, start: () => "^", end: () => "$", endz: () => "(?=\\n?$)", bol: () => "(?<![^\\n])", eol: () => "(?![^\\n])", word: (n) => (n.not ? "\\B" : "\\b"),
  seq: (n) => (n.grouped ? `(?:${n.items.map(emit).join("")})` : n.items.map(emit).join("")), alt: (n) => `(?:${n.items.map(emit).join("|")})`,
  group: (n) => `(${emit(n.item)})`, look: (n) => `(?${n.not ? "!" : "="}${emit(n.item)})`,
  loop: (n) => `${n.item.k === "char" || n.item.k === "group" ? emit(n.item) : `(?:${emit(n.item)})`}{${n.min},${n.max === Infinity ? "" : n.max}}${n.lazy ? "?" : ""}`,
};
const emit = (node) => SOURCE[node.k](node);

const ORDER = Array.from("xa1XA/:.-_ =\"'<>&?#%+,;()[]{}|\\~!@$^*`023456789bcdefghijklmnopqrstuvwyzBCDEFGHIJKLMNOPQRSTUVWYZ\n\t", (c) => c.charCodeAt(0));
export function sample(node, room = 40, looped = false) {
  if (room < 0) return "";
  switch (node.k) {
    case "char": { const code = !looped && node.test(47) && node.test(233) && node.test(46) ? 46 : ORDER.find((c) => node.test(c)); return code === undefined ? "" : String.fromCharCode(code); }
    case "seq": return node.items.map((n) => sample(n, room - 1)).join("");
    case "alt": return sample(node.items[0], room - 1);
    case "group": case "atomic": return sample(node.item, room - 1);
    case "look": return node.not ? "" : sample(node.item, room - 1);
    case "loop": { const one = sample(node.item, room - 1, true), wide = node.item.k === "char" && node.min <= 1 && !(node.max < 8); return one.repeat(Math.min(200, wide ? 8 : Math.max(node.min, 1))).slice(0, 2000); }
    default: return "";
  }
}

function build(node, next, m) {
  switch (node.k) {
    case "char": { const { test } = node; return (i) => (i < m.text.length && test(m.text.charCodeAt(i)) ? next(i + 1) : -1); }
    case "seq": return node.items.reduceRight((after, item) => build(item, after, m), next);
    case "alt": { const ways = node.items.map((item) => build(item, next, m)); return (i) => { for (const way of ways) { m.step(); const end = way(i); if (end >= 0) return end; } return -1; }; }
    case "group": {
      const at = node.number, inner = build(node.item, (i) => { const before = m.held[at]; m.held[at] = [m.open[at], i]; const end = next(i); if (end < 0) m.held[at] = before; return end; }, m);
      return (i) => { const before = m.open[at]; m.open[at] = i; const end = inner(i); if (end < 0) m.open[at] = before; return end; };
    }
    case "look": {
      if (!node.behind) { const inner = build(node.item, (i) => i, m); return (i) => ((inner(i) >= 0) !== node.not ? next(i) : -1); }
      let goal = 0;
      const inner = build(node.item, (i) => (i === goal ? i : -1), m);
      return (i) => { let found = false; const old = goal; goal = i; for (let from = i; from >= 0 && from > i - 4000 && !found; from--) { m.step(); found = inner(from) >= 0; } goal = old; return found !== node.not ? next(i) : -1; };
    }
    case "atomic": { const inner = build(node.item, (i) => i, m); return (i) => { const end = inner(i); return end < 0 ? -1 : next(end); }; }
    case "ref": return (i) => { const number = /^\d+$/.test(node.to) ? Number(node.to) : m.names.get(node.to), held = m.held[number]; if (!held) return -1; const want = m.text.slice(...held), got = m.text.substr(i, want.length); return got === want || (node.fold && got.toLowerCase() === want.toLowerCase()) ? next(i + want.length) : -1; };
    case "bol": return (i) => (i === 0 || m.text.charCodeAt(i - 1) === 10 ? next(i) : -1);
    case "eol": return (i) => (i === m.text.length || m.text.charCodeAt(i) === 10 ? next(i) : -1);
    case "start": return (i) => (i === 0 ? next(i) : -1);
    case "from": return (i) => (i === m.from ? next(i) : -1);
    case "end": return (i) => (i === m.text.length ? next(i) : -1);
    case "endz": return (i) => (i === m.text.length || (i === m.text.length - 1 && m.text.charCodeAt(i) === 10) ? next(i) : -1);
    case "word": return (i) => { const a = i > 0 && WORD(m.text.charCodeAt(i - 1)), b = i < m.text.length && WORD(m.text.charCodeAt(i)); return (a !== b) !== node.not ? next(i) : -1; };
    case "loop": {
      const { min, max, lazy } = node;
      if (node.item.k === "char") {
        const { test } = node.item;
        if (lazy) return (i) => { let n = 0; for (;; n++, i++) { m.step(); if (n >= min) { const end = next(i); if (end >= 0) return end; } if (n >= max || i >= m.text.length || !test(m.text.charCodeAt(i))) return -1; } };
        return (i) => { let n = 0; while (n < max && i + n < m.text.length && test(m.text.charCodeAt(i + n))) { n++; if ((n & 1023) === 0) m.step(); } for (; n >= min; n--) { m.step(); const end = next(i + n); if (end >= 0) return end; } return -1; };
      }
      const again = (n, last) => (i) => {
        m.step();
        if (i === last && n > min) return -1;
        const more = () => (n < max ? build(node.item, again(n + 1, i), m)(i) : -1);
        if (n < min) return more();
        if (lazy) { const end = next(i); return end >= 0 ? end : more(); }
        const end = more();
        return end >= 0 ? end : next(i);
      };
      return again(0, -1);
    }
  }
  throw new Error("Bad pattern");
}

const cache = new Map();
export class Pattern {
  static of(source, options = {}, check = () => {}) {
    const key = `${options.i ? "i" : ""}${options.m ? "m" : ""}${options.s ? "s" : ""}${options.x ? "x" : ""}${options.n ? "n" : ""}:${source}`;
    let found = cache.get(key);
    if (!found) { found = new Pattern(source, options); if (cache.size > 500) cache.clear(); cache.set(key, found); }
    found.check = check;
    return found;
  }
  constructor(source, options = {}) {
    this.source = source; this.options = options; this.check = () => {};
    const read = new Reader(source, options);
    this.names = read.names; this.count = read.count; this.tree = read.tree; this.loops = read.loops;
    this.order = read.groups.map((g) => g.number);
    if (read.simple) try { this.native = new RegExp(emit(read.tree), "dg"); this.quick = new RegExp(emit(read.tree), "g"); } catch {}
  }
  exec(text, from = 0) {
    const found = this.search(text, from);
    if (found || from || !Pattern.missed) return found;
    const other = Pattern.missed(this, text);
    return other === null ? null : this.search(other);
  }
  search(text, from = 0) {
    if (from > text.length) return null;
    if (this.native && (this.loops <= 1 ? text.length < 200000 || this.loops === 0 : Math.max(1, text.length) ** Math.min(this.loops, 4) < 5e7)) {
      const engine = this.order.length ? this.native : this.quick;
      engine.lastIndex = from;
      const found = engine.exec(text);
      if (!found) return null;
      const groups = new Array(this.count).fill(null);
      groups[0] = { index: found.index, text: found[0] };
      this.order.forEach((number, i) => { if (found[i + 1] !== undefined) groups[number] = { index: found.indices[i + 1][0], text: found[i + 1] }; });
      return { index: found.index, text: found[0], groups };
    }
    let steps = 0;
    const m = { text, from, names: this.names, held: [], open: [], step: () => { if ((++steps & 4095) === 0) this.check(); } };
    const start = build(this.tree, (i) => i, m);
    for (let i = from; i <= text.length; i++) {
      m.held = []; m.open = [];
      m.step();
      let end;
      try { end = start(i); } catch (error) { if (error instanceof RangeError) { end = -1; this.check(); } else throw error; }
      if (end >= 0) {
        const groups = Array.from({ length: this.count }, (_, n) => (n === 0 ? { index: i, text: text.slice(i, end) } : m.held[n] ? { index: m.held[n][0], text: text.slice(...m.held[n]) } : null));
        return { index: i, text: text.slice(i, end), groups };
      }
    }
    return null;
  }
  test(text) { return this.exec(text) !== null; }
  *all(text, from = 0, limit = Infinity) {
    for (let n = 0; n < limit; n++) {
      if ((n & 255) === 255) this.check();
      const found = this.exec(text, from);
      if (!found) return;
      yield found;
      from = found.index + (found.text.length || 1);
    }
  }
  fill(shape, found, text) {
    return shape.replace(/\$(?:\$|&|`|'|\+|_|(\d{1,2})|\{(\w+)\})/g, (whole, number, name) => {
      if (whole === "$$") return "$";
      if (whole === "$&") return found.text;
      if (whole === "$`") return text.slice(0, found.index);
      if (whole === "$'") return text.slice(found.index + found.text.length);
      if (whole === "$_") return text;
      if (whole === "$+") return found.groups.at(-1)?.text ?? "";
      const key = number ?? name, at = /^\d+$/.test(key) ? Number(key) : this.names.get(key);
      if (at === undefined || at >= this.count) { if (number?.length === 2 && Number(number[0]) < this.count) return (found.groups[Number(number[0])]?.text ?? "") + number[1]; return whole; }
      return found.groups[at]?.text ?? "";
    });
  }
  replace(text, change, limit = Infinity) {
    let out = "", at = 0;
    const plain = typeof change === "string" && !change.includes("$");
    for (const found of this.all(text, 0, limit)) { out += text.slice(at, found.index) + (plain ? change : typeof change === "string" ? this.fill(change, found, text) : change(found)); at = found.index + found.text.length; }
    return at === 0 && out === "" ? text : out + text.slice(at);
  }
  split(text, limit = Infinity) {
    const out = [];
    let at = 0;
    for (const found of this.all(text, 0, limit - 1)) {
      if (!found.text && (found.index === 0 && text.length === 0)) continue;
      out.push(text.slice(at, found.index));
      for (const group of found.groups.slice(1)) if (group) out.push(group.text);
      at = found.index + found.text.length;
    }
    out.push(text.slice(at));
    return out;
  }
}

export const escapePattern = (text) => text.replace(/[\\*+?|{[()^$.# ]/g, "\\$&").replace(/\t/g, "\\t").replace(/\r/g, "\\r").replace(/\n/g, "\\n");
