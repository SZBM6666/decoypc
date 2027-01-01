import { Halt, baseName, decodeText, finish, folderName, openScript, quoteWord, sizeOf, splitWords, utf8, wildcard } from "./shells.js";
import { bad, connect, copyTree, exec, good, lines, locate, start, targets } from "./tools.js";

const NL = "\r\n";
class Jump { constructor(label) { this.label = label; } }
class Leave { constructor(all) { this.all = all; } }

const ENDS = /[&|<>()\n]/;
class Reader {
  constructor(shell, first) { this.shell = shell; this.s = first; this.i = 0; this.nest = 0; }
  more() {
    const next = this.shell.nextLine();
    if (next === null) return false;
    this.s += `\n${next}`;
    return true;
  }
  blank() { while (this.i < this.s.length && /[ \t,;=\u00a0]/.test(this.s[this.i])) this.i++; }
  open() {
    for (;;) {
      while (this.i < this.s.length && /[\s,;=&]/.test(this.s[this.i])) this.i++;
      if (this.i < this.s.length) { if (this.s[this.i] === ":" && this.nest) { while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++; continue; } return true; }
      if (!this.nest || !this.more()) return false;
    }
  }
  sequence() {
    const items = [];
    while (this.open()) {
      if (this.s[this.i] === ")") { if (this.nest) break; this.i++; continue; }
      const from = this.i, item = this.either();
      if (item) items.push(item);
      if (this.i === from) this.i++;
      this.shell.session.tick();
    }
    return { k: "all", items };
  }
  either() {
    let left = this.both();
    for (;;) { this.blank(); if (!this.s.startsWith("||", this.i)) return left; this.i += 2; this.open(); left = { k: "or", a: left, b: this.both() }; }
  }
  rest(first) {
    const items = first ? [first] : [];
    for (;;) {
      this.blank();
      if (this.s[this.i] !== "&") break;
      this.i++;
      const next = this.either();
      if (next) items.push(next);
    }
    return items.length > 1 ? { k: "all", items } : items[0];
  }
  both() {
    let left = this.pipe();
    for (;;) { this.blank(); if (!this.s.startsWith("&&", this.i)) return left; this.i += 2; this.open(); left = { k: "and", a: left, b: this.pipe() }; }
  }
  pipe() {
    let left = this.unit();
    for (;;) { this.blank(); if (this.s[this.i] !== "|" || this.s[this.i + 1] === "|") return left; this.i++; this.open(); left = { k: "pipe", a: left, b: this.unit() }; }
  }
  unit() {
    const early = [];
    for (;;) { this.blank(); if (this.s[this.i] === "@") this.i++; else if (!this.redirect(early)) break; }
    if (this.s[this.i] === "(") {
      this.i++; this.nest++;
      const body = this.sequence();
      this.nest--;
      if (this.s[this.i] === ")") this.i++;
      const redirects = early;
      for (;;) { this.blank(); if (!this.redirect(redirects)) break; }
      return { k: "block", body, redirects };
    }
    const word = /^(if|for|rem)(?=[\s,;=/("%!]|$)/i.exec(this.s.slice(this.i, this.i + 12))?.[1].toLowerCase();
    if (word === "rem") { while (this.i < this.s.length && this.s[this.i] !== "\n") this.i++; return null; }
    const node = word === "if" ? this.condition() : word === "for" ? this.loop() : this.command();
    if (node && early.length) return { k: "block", body: node, redirects: early };
    return node;
  }
  redirect(list) {
    const m = /^(\d?)(>>|>|<)(?:&(\d))?/.exec(this.s.slice(this.i, this.i + 5));
    if (!m) return false;
    this.i += m[0].length;
    const from = m[1] ? Number(m[1]) : m[2] === "<" ? 0 : 1;
    if (m[3]) { list.push({ from, same: Number(m[3]) }); return true; }
    this.blank();
    list.push({ from, add: m[2] === ">>", read: m[2] === "<", to: this.word() });
    return true;
  }
  word(stop = null) {
    let out = "", quoted = false;
    for (; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === '"') quoted = !quoted;
      else if (!quoted) {
        if (c === "^") { out += this.escape(); continue; }
        if (/[\s,;=]/.test(c) && !(stop === "==" && /[,;]/.test(c)) || ENDS.test(c) && !(stop === "==" && /[()]/.test(c))) break;
        if (stop && this.s.startsWith(stop, this.i)) break;
      } else if (c === "\n") break;
      out += c;
    }
    return out;
  }
  escape() {
    this.i++;
    if (this.i >= this.s.length) { if (!this.more()) return ""; this.i++; return this.s[this.i] ?? ""; }
    if (this.s[this.i] === "\n") return this.s[++this.i] ?? "";
    return this.s[this.i];
  }
  command() {
    let text = "", quoted = false;
    const redirects = [];
    for (; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === "\n") break;
      if (c === '"') quoted = !quoted;
      else if (!quoted) {
        if (c === "^") { text += this.escape(); continue; }
        if (c === "&" || c === "|" || (c === ")" && this.nest)) break;
        if (c === "<" || c === ">" || (/\d/.test(c) && /^\d[<>]/.test(this.s.slice(this.i, this.i + 2)) && (!text || /[\s"')]$/.test(text)))) { if (this.redirect(redirects)) { this.i--; continue; } }
      }
      text += c;
    }
    return { k: "run", text: redirects.length ? text.trimEnd() : text, redirects };
  }
  condition() {
    this.i += 2;
    const node = { k: "if", not: false, fold: false };
    for (;;) {
      this.blank();
      const m = /^(\/i|not)(?=[\s,;="])/i.exec(this.s.slice(this.i, this.i + 5));
      if (!m) break;
      if (/not/i.test(m[1])) node.not = !node.not; else node.fold = true;
      this.i += m[1].length;
    }
    const kind = /^(exist|defined|errorlevel|cmdextversion)(?=[\s,;="])/i.exec(this.s.slice(this.i, this.i + 16))?.[1].toLowerCase();
    if (kind) { this.i += kind.length; this.blank(); node.test = kind; node.a = this.word(); } else {
      node.a = this.word("==");
      while (/[ \t]/.test(this.s[this.i] ?? "")) this.i++;
      if (this.s.startsWith("==", this.i)) { this.i += 2; node.test = "=="; } else node.test = /^(equ|neq|lss|leq|gtr|geq)/i.exec(this.s.slice(this.i, this.i + 3))?.[1].toLowerCase() ?? "";
      if (node.test && node.test !== "==") this.i += 3;
      this.blank();
      node.b = this.word("==");
    }
    this.blank();
    node.yes = this.either();
    const here = this.i;
    while (/[ \t]/.test(this.s[this.i] ?? "")) this.i++;
    if (/^else(?=[\s(&"%!]|$)/i.test(this.s.slice(this.i, this.i + 5))) { this.i += 4; this.blank(); if (this.i >= this.s.length && this.nest) this.open(); node.no = this.rest(this.either()); } else { this.i = here; node.yes = this.rest(node.yes); }
    return node;
  }
  loop() {
    this.i += 3;
    const node = { k: "for", mode: "", options: "" };
    for (;;) {
      this.blank();
      const m = /^\/([dlfr])/i.exec(this.s.slice(this.i, this.i + 2));
      if (m) { this.i += 2; node.mode += m[1].toLowerCase(); continue; }
      if (this.s[this.i] === "%" || this.i >= this.s.length) break;
      node.options = this.word().replace(/\^/g, "") || (this.i++, node.options);
    }
    node.name = this.s[this.i + 1] ?? "a";
    this.i += 2;
    this.blank();
    if (/^in/i.test(this.s.slice(this.i, this.i + 2))) this.i += 2;
    this.blank();
    if (this.s[this.i] !== "(") return null;
    this.i++;
    let set = "", quoted = false, tick = false;
    for (;; this.i++) {
      if (this.i >= this.s.length) { if (!this.more()) break; }
      const c = this.s[this.i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && c === "^") { this.i++; set += this.s[this.i] ?? ""; continue; } else if (!quoted && node.mode.includes("f") && (c === "'" || c === "`")) tick = /^\s*$/.test(set) ? true : !/^\s*\)/.test(this.s.slice(this.i + 1)) && tick;
      else if (c === ")" && !quoted && !tick) break;
      set += c;
    }
    this.i++;
    node.set = set;
    this.open();
    if (/^do(?=[\s(@"%!]|$)/i.test(this.s.slice(this.i, this.i + 3))) this.i += 2;
    this.blank();
    if (this.i >= this.s.length && this.nest) this.open();
    node.body = this.rest(this.either());
    return node;
  }
}

class Sink {
  constructor(session, live) { this.session = session; this.live = live; this.parts = []; this.size = 0; }
  write(text) { if (!text) return; if (this.live) { this.session.pc.print(text); return; } this.session.spend(text.length * 2); this.parts.push(text); }
  get text() { return this.parts.join(""); }
}

const pad = (n, size = 2) => String(n).padStart(size, "0");

export class Shell {
  constructor(session, proc, options = {}) {
    this.session = session; this.pc = session.pc; this.env = proc.env; this.cwd = proc.cwd;
    this.typed = Boolean(options.typed); this.delayed = Boolean(options.delayed); this.code = 0; this.stack = []; this.saved = []; this.loops = {}; this.random = 12345; this.nested = 0;
  }
  get proc() { return { env: this.env, cwd: this.cwd }; }
  resolve(path) { return this.session.resolve(path.replace(/"/g, ""), this.cwd); }

  value(name) {
    const own = this.env.get(name);
    if (own !== undefined) return own;
    const now = this.session.now();
    switch (name.toLowerCase()) {
      case "cd": return this.cwd;
      case "__cd__": return `${this.cwd.replace(/\\$/, "")}\\`;
      case "date": return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][now.getDay()]} ${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;
      case "time": return `${String(now.getHours()).padStart(2)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(Math.floor(now.getMilliseconds() / 10))}`;
      case "random": this.random = (this.random * 214013 + 2531011) >>> 0; return String((this.random >>> 16) & 0x7fff);
      case "errorlevel": return String(this.code);
      case "cmdcmdline": return `C:\\Windows\\system32\\cmd.exe /c "${this.frame?.file ?? ""}"`;
      case "cmdextversion": return "2";
      default: return undefined;
    }
  }
  change(value, how) {
    const cut = /^~([-+]?\d+)?(?:,([-+]?\d+)?)?$/.exec(how.replace(/\s/g, ""));
    if (cut) {
      const from = Number(cut[1] ?? 0), begin = from < 0 ? Math.max(0, value.length + from) : from, size = cut[2] === undefined ? undefined : Number(cut[2]);
      return value.slice(begin, size === undefined ? undefined : size < 0 ? Math.max(begin, value.length + size) : begin + size);
    }
    const at = how.indexOf("=", 1);
    if (at < 0) return null;
    let old = how.slice(0, at);
    const next = how.slice(at + 1), flat = value.toLowerCase();
    if (old[0] === "*" && old.length > 1) { old = old.slice(1).toLowerCase(); const found = flat.indexOf(old); return found < 0 ? value : next + value.slice(found + old.length); }
    old = old.toLowerCase();
    let out = "", from = 0;
    for (let found = flat.indexOf(old); found >= 0; found = flat.indexOf(old, from)) { out += value.slice(from, found) + next; from = found + old.length; if (out.length > 1000000) this.session.spend(next.length); }
    return out + value.slice(from);
  }
  named(inside) {
    const colon = inside.indexOf(":", 1), whole = this.value(inside);
    if (whole !== undefined || colon < 0) return whole;
    const value = this.value(inside.slice(0, colon));
    return value === undefined ? undefined : this.change(value, inside.slice(colon + 1)) ?? undefined;
  }
  argument(n) { return n === 0 ? this.frame?.name ?? "cmd" : this.frame?.args[n - 1] ?? ""; }
  shape(value, mods) {
    const plain = value.replace(/^"|"$/g, "").replace(/"/g, "");
    if (!mods) return plain;
    if (!plain) return "";
    const full = this.session.resolve(plain, this.cwd), name = baseName(full), dot = name.lastIndexOf("."), file = this.session.file(full), set = new Set(mods.toLowerCase());
    let out = "";
    if (set.has("a")) out += this.session.isFolder(full) ? "d--------- " : file ? "--a------ " : "";
    if (set.has("t")) out += "01/02/2026 10:00 AM ";
    if (set.has("z")) out += file ? `${sizeOf(file.data)} ` : "";
    if (set.has("f") || (set.has("s") && !/[dpnx]/.test(mods))) return (out + full).trim();
    if (set.has("d")) out += full.slice(0, 2);
    if (set.has("p")) out += full.slice(2, full.length - name.length);
    if (set.has("n")) out += dot > 0 ? name.slice(0, dot) : name;
    if (set.has("x")) out += dot > 0 ? name.slice(dot) : "";
    return out.trim();
  }
  percent(line) {
    let out = "", i = 0;
    for (;;) {
      const at = line.indexOf("%", i);
      if (at < 0) return out + line.slice(i);
      out += line.slice(i, at);
      i = at + 1;
      if (!this.typed) {
        if (line[i] === "%") { out += "%"; i++; continue; }
        if (line[i] === "*") { out += this.frame?.rest ?? ""; i++; continue; }
        const m = /^~([fdpnxsatz]*)(?:\$\w+:)?(\d)/i.exec(line.slice(i, i + 20)) ?? /^()(\d)/.exec(line.slice(i, i + 1));
        if (m) { const value = this.argument(Number(m[2])); out += m[0][0] === "~" ? this.shape(value, m[2] === "0" && !m[1] ? "" : m[1]) : value; i += m[0].length; continue; }
      }
      const end = line.indexOf("%", i);
      if (end < 0) { if (this.typed) out += "%"; continue; }
      const inside = line.slice(i, end), value = this.named(inside);
      if (value !== undefined) { out += value; i = end + 1; } else if (this.typed) out += "%"; else { const colon = inside.indexOf(":", 1); i = colon > 0 ? i + colon + 1 : end + 1; }
      if (out.length > 4000000) throw new Halt("memory", "It used more memory than the fake PC has");
    }
  }
  late(text) {
    let out = text;
    if (out.includes("%")) out = out.replace(/%(?:~([a-z]*)(\$\w+:)?)?([^\s%]?)/gi, (whole, mods, path, name) => {
      if (mods === undefined) return Object.hasOwn(this.loops, name) ? this.loops[name] : whole;
      if (name && /^[fdpnxsatz]*$/i.test(mods) && Object.hasOwn(this.loops, name)) return this.shape(this.loops[name], mods);
      for (let i = mods.length - 1; i >= 0; i--) if (/^[fdpnxsatz]*$/i.test(mods.slice(0, i)) && Object.hasOwn(this.loops, mods[i])) return this.shape(this.loops[mods[i]], mods.slice(0, i)) + mods.slice(i + 1) + (path ?? "") + name;
      return whole;
    });
    if (this.delayed && out.includes("!")) out = this.bang(out);
    return out;
  }
  bang(text) {
    let out = "", i = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === "^" && i + 1 < text.length) { out += text[i + 1]; i += 2; continue; }
      if (c !== "!") { out += c; i++; continue; }
      const end = text.indexOf("!", i + 1);
      if (end < 0) { i++; continue; }
      out += this.named(text.slice(i + 1, end)) ?? "";
      i = end + 1;
    }
    return out;
  }

  nextLine() {
    const { frame } = this;
    if (!frame || frame.at >= frame.rows.length) return null;
    return this.percent(frame.rows[frame.at++]);
  }
  script(text, { file = null, args = [], rest = args.join(" "), name = file ? `"${file}"` : "" } = {}, sink, input = "") {
    const rows = text.replace(/\x1a[\s\S]*$/, "").split(/\r?\n/), labels = new Map();
    rows.forEach((row, i) => { const m = /^[\s,;=]*:([^\s:+,;=&|<>()"]+)/.exec(row); if (m && !labels.has(m[1].toLowerCase())) labels.set(m[1].toLowerCase(), i); });
    return this.play({ rows, labels, at: 0, file, args, rest, name }, sink, input);
  }
  play(frame, sink, input) {
    if (++this.nested > 60) { this.nested--; this.session.info("Stopped a script that keeps calling itself", frame.file ?? ""); return; }
    const before = this.frame, depth = this.saved.length;
    this.frame = frame;
    const io = { out: sink, input: { text: input } };
    try {
      while (frame.at < frame.rows.length) {
        this.session.tick();
        const raw = frame.rows[frame.at++];
        if (/^[\s,;=]*:/.test(raw)) continue;
        const line = this.percent(raw);
        if (!line.trim()) continue;
        try { this.run(new Reader(this, line).sequence(), io); } catch (problem) {
          if (!(problem instanceof Jump)) throw problem;
          const to = frame.labels.get(problem.label);
          if (to === undefined) { this.session.info("Could not find a label", problem.label); this.code = 1; if (problem.label === "eof") break; break; }
          frame.at = to + 1;
        }
      }
    } catch (problem) { if (!(problem instanceof Leave) || problem.all) throw problem; } finally {
      this.nested--;
      while (this.saved.length > depth) this.restore();
      this.frame = before;
    }
  }
  restore() { const old = this.saved.pop(); if (old) { this.env = old.env; this.delayed = old.delayed; this.cwd = old.cwd; } }

  run(node, io) {
    if (!node) return;
    this.session.tick();
    switch (node.k) {
      case "all": for (const item of node.items) this.run(item, io); return;
      case "and": this.run(node.a, io); if (this.code === 0) this.run(node.b, io); return;
      case "or": this.run(node.a, io); if (this.code !== 0) this.run(node.b, io); return;
      case "pipe": { const held = new Sink(this.session); this.apart(() => this.run(node.a, { out: held, input: io.input })); this.apart(() => this.run(node.b, { out: io.out, input: { text: held.text } })); return; }
      case "block": this.redirected(node.redirects, io, (inner) => this.run(node.body, inner)); return;
      case "if": this.run(this.holds(node) ? node.yes : node.no, io); return;
      case "for": this.loop(node, io); return;
      case "run": this.redirected(node.redirects, io, (inner) => this.command(this.late(node.text), inner)); return;
    }
  }
  apart(work) {
    const { env, cwd, delayed } = this;
    this.env = new env.constructor(env);
    try { work(); } catch (problem) { if (!(problem instanceof Leave)) throw problem; } finally { this.env = env; this.cwd = cwd; this.delayed = delayed; }
  }
  redirected(list, io, work) {
    if (!list?.length) return work(io);
    let out = io.out, input = io.input, err = io.err ?? null, target = null;
    for (const item of list) {
      if (item.same !== undefined) { if (item.from === 2) err = item.same === 1 ? out : null; else if (item.from === 1 && item.same === 2) out = err ?? new Sink(this.session); continue; }
      const name = this.late(item.to).replace(/"/g, "");
      if (item.read) { const data = /^(?:nul|con)$/i.test(name) ? null : this.session.read(this.resolve(name)); input = { text: data ? decodeText(data) : "" }; continue; }
      const sink = new Sink(this.session);
      if (item.from === 2) err = sink; else out = sink;
      if (!/^(?:nul|con|prn)$/i.test(name) && name) target = { path: this.resolve(name), add: item.add, sink, first: item.from !== 2 };
    }
    try { return work({ out, input, err }); } finally {
      if (target) { const data = utf8(target.sink.text); if (target.add) this.session.append(target.path, data); else if (target.first || data.length) this.session.write(target.path, data); }
    }
  }
  holds(node) {
    const a = this.late(node.a ?? ""), b = this.late(node.b ?? "");
    let yes;
    if (node.test === "exist") { const path = a.replace(/"/g, ""), full = this.resolve(path.replace(/\\nul$/i, "")); yes = /[*?]/.test(path) ? targets(this.session, path, this.cwd).length > 0 : this.session.exists(full); } else if (node.test === "defined") yes = this.value(a.replace(/"/g, "")) !== undefined;
    else if (node.test === "errorlevel") yes = this.code >= Number(a); else if (node.test === "cmdextversion") yes = 2 >= Number(a);
    else {
      const x = node.fold ? a.toLowerCase() : a, y = node.fold ? b.toLowerCase() : b;
      this.pc.note(b);
      if (node.test === "==") yes = x === y; else {
        const number = /^-?(?:0x[0-9a-f]+|\d+)$/i, both = number.test(x) && number.test(y), left = both ? Number(x) : x, right = both ? Number(y) : y;
        yes = { equ: left === right, neq: left !== right, lss: left < right, leq: left <= right, gtr: left > right, geq: left >= right }[node.test] ?? false;
      }
    }
    return yes !== node.not;
  }
  each(name, value, body, io) { this.session.tick(); this.loops[name] = value; this.run(body, io); }
  loop(node, io) {
    const outer = { ...this.loops }, set = this.late(node.set), { body, name } = node;
    try {
      if (node.mode.includes("l")) {
        const [from, step, to] = set.split(/[\s,;=]+/).filter(Boolean).map((n) => Number(n) || 0);
        for (let i = from; step >= 0 ? i <= to : i >= to; i += step) this.each(name, String(i), body, io);
        return;
      }
      if (node.mode.includes("f")) return this.parse(node, set, io);
      const items = (set.match(/(?:"[^"]*"|[^\s,;="])+/g) ?? []), folders = [];
      if (node.mode.includes("r")) { const root = this.resolve(this.late(node.options) || "."); folders.push(root); this.session.walk(root, (e) => { if (e.directory) folders.push(e.path); }); }
      for (const folder of folders.length ? folders : [this.cwd]) for (const item of items) {
        const plain = item.replace(/"/g, "");
        if (!/[*?]/.test(plain)) { this.each(name, folders.length ? `${folder.replace(/\\$/, "")}\\${plain}` : item, body, io); continue; }
        const start = plain.slice(0, Math.max(plain.lastIndexOf("\\"), plain.lastIndexOf(":")) + 1);
        for (const entry of targets(this.session, plain, folder, false)) if (entry.directory === node.mode.includes("d")) this.each(name, folders.length ? entry.path : start + entry.name, body, io);
      }
    } finally { this.loops = outer; }
  }
  parse(node, set, io) {
    const options = this.late(node.options).replace(/^"|"$/g, ""), back = /usebackq/i.test(options), text = set.trim();
    const skip = Number(/skip=(\d+)/i.exec(options)?.[1] ?? 0), eol = /eol=(.)/i.exec(options)?.[1] ?? ";";
    let delims = /delims=(.*?)(?:\s+(?:tokens|skip|eol|usebackq)\b|$)/i.exec(options)?.[1];
    delims = new Set(delims ?? " \t");
    const wanted = [];
    let star = false;
    for (const part of (/tokens=([\d,*-]+)/i.exec(options)?.[1] ?? "1").split(",")) {
      const m = /^(\d+)(?:-(\d+))?(\*)?$/.exec(part);
      if (m) for (let n = Number(m[1]); n <= Number(m[2] ?? m[1]) && wanted.length < 60; n++) wanted.push(n);
      if (part.endsWith("*")) star = true;
    }
    const mark = text[0], inner = text.length > 1 && text.at(-1) === mark ? text.slice(1, -1) : null;
    let source = [];
    if (inner !== null && mark === (back ? "`" : "'")) { const held = new Sink(this.session); this.apart(() => this.inner(inner, held)); source = lines(held.text); } else if (inner !== null && mark === (back ? "'" : '"')) source = [inner];
    else for (const word of text.match(/(?:"[^"]*"|[^\s,;="])+/g) ?? []) { const data = this.session.read(this.resolve(word)); if (data) source.push(...lines(decodeText(data))); }
    const first = node.name.charCodeAt(0);
    for (const line of source.slice(skip)) {
      this.session.tick();
      if (!line || (line[0] === eol && !delims.has(eol))) continue;
      const found = [];
      let at = 0;
      const last = Math.max(0, ...wanted);
      while (found.length < last && at < line.length) { while (delims.has(line[at])) at++; if (at >= line.length) break; const from = at; while (at < line.length && !delims.has(line[at])) at++; found.push(line.slice(from, at)); }
      if (last && !found.length) continue;
      while (delims.has(line[at])) at++;
      wanted.forEach((n, i) => { this.loops[String.fromCharCode(first + i)] = found[n - 1] ?? ""; });
      if (star) this.loops[String.fromCharCode(first + wanted.length)] = line.slice(at);
      if (wanted.length && found[wanted[0] - 1] === undefined) continue;
      this.run(node.body, io);
    }
  }
  inner(text, sink) {
    const typed = this.typed;
    this.typed = true;
    try { this.script(text, { args: this.frame?.args ?? [], name: this.frame?.name, file: this.frame?.file }, sink); } finally { this.typed = typed; }
  }

  command(text, io) {
    const line = text.replace(/^[\s,;=]+/, "");
    if (!line) return;
    const m = /^(?:"([^"]*)"|((?:[^\s,;="/&]|"[^"]*"?|\/(?=[^\s]*\.\w{2,4}))+))/.exec(line);
    if (!m) return;
    const word = (m[1] ?? m[2]).replace(/"/g, ""), flat = word.toLowerCase(), rest = line.slice(m[0].length);
    const special = /^(echo|cd|chdir|md|mkdir|rd|del|type|call|set|title|dir|copy|goto|exit|rem|start)([.:\\([\]+].*)$/i.exec(word);
    if (m[1] === undefined && Object.hasOwn(COMMANDS, flat)) return this.done(COMMANDS[flat].call(this, rest, io, line), io);
    if (m[1] === undefined && special && !locate(this.session, word, this.proc)) { const name = special[1].toLowerCase(); return this.done(name === "echo" ? COMMANDS.echo.call(this, `${/^[.:([\]+\\]/.test(special[2]) ? " " : ""}${line.slice(5)}`, io, line, true) : COMMANDS[name].call(this, line.slice(name.length), io, line), io); }
    if (!/[a-z0-9_]/i.test(word)) { this.code = 1; return; }
    this.done(exec(this.session, [word, ...splitWords(rest)], this.proc, { input: io.input.text, line }), io, true);
  }
  done(result, io, outside = false) {
    if (result === undefined) return;
    if (result.out) io.out.write(result.out);
    if (result.err && io.err) io.err.write(result.err);
    if (outside || result.code !== null) this.code = result.code ?? this.code;
  }
  sum(text) {
    const tokens = text.replace(/"/g, "").match(/0x[0-9a-f]+|\d+|[a-z_$#@.?[\]][\w$#@.?[\]]*|<<=|>>=|[-+*/%&^|]=|<<|>>|[-+*/%&|^~!=(),]/gi) ?? [];
    let at = 0, last = 0;
    const read = (name) => { const v = this.value(name) ?? "0"; return (/^-?0x/i.test(v) ? parseInt(v, 16) : /^-?0\d/.test(v) ? parseInt(v, 8) : parseInt(v, 10)) | 0; };
    const LEVELS = [["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
    const apply = (op, a, b) => { switch (op) { case "+": return (a + b) | 0; case "-": return (a - b) | 0; case "*": return Math.imul(a, b); case "/": return b ? (a / b) | 0 : 0; case "%": return b ? a % b : 0; case "&": return a & b; case "|": return a | b; case "^": return a ^ b; case "<<": return b > 31 || b < 0 ? 0 : a << b; default: return b > 31 || b < 0 ? (a < 0 ? -1 : 0) : a >> b; } };
    const single = (deep) => {
      const t = tokens[at++];
      if (deep > 200 || t === undefined) return 0;
      if (t === "(") { const v = list(deep + 1); if (tokens[at] === ")") at++; return v; }
      if (t === "-") return -single(deep + 1) | 0;
      if (t === "+") return single(deep + 1);
      if (t === "~") return ~single(deep + 1);
      if (t === "!") return single(deep + 1) ? 0 : 1;
      if (/^0x/i.test(t)) return parseInt(t, 16) | 0;
      if (/^\d/.test(t)) return (/^0\d/.test(t) ? parseInt(t, 8) : parseInt(t, 10)) | 0;
      return read(t);
    };
    const level = (n, deep) => { if (n >= LEVELS.length) return single(deep); let v = level(n + 1, deep); while (LEVELS[n].includes(tokens[at])) v = apply(tokens[at++], v, level(n + 1, deep)); return v; };
    const assign = (deep) => {
      const name = tokens[at], op = tokens[at + 1];
      if (deep < 200 && /^[a-z_$#@.?[\]]/i.test(name ?? "") && /^(?:=|<<=|>>=|[-+*/%&^|]=)$/.test(op ?? "")) { at += 2; const v = assign(deep + 1), next = op === "=" ? v : apply(op.slice(0, -1), read(name), v); this.env.set(name, String(next)); return next; }
      return level(0, deep);
    };
    const list = (deep) => { let v = assign(deep); while (tokens[at] === ",") { at++; v = assign(deep); } return v; };
    while (at < tokens.length) { const from = at; last = list(0); if (at === from) at++; }
    return last;
  }
}

const words = (rest) => (rest.match(/(?:"[^"]*"?|[^\s"])+/g) ?? []).map((w) => w.replace(/"/g, ""));
const paths = (rest) => words(rest).filter((w) => !/^\/[a-z?-]/i.test(w));
const stop = () => { throw new Leave(false); };

const COMMANDS = {
  echo(rest, io, line, bare) { const text = rest.replace(/^[\s,;=]/, ""); if (!bare && /^\s*(?:on|off)?\s*$/i.test(rest)) { if (!rest.trim()) io.out.write(`ECHO is off.${NL}`); return undefined; } io.out.write(text + NL); return undefined; },
  "echo.": (rest) => good(rest + NL),
  set(rest, io) {
    const text = rest.replace(/^\s+/, "");
    if (/^\/a/i.test(text)) { const value = this.sum(text.slice(2)); if (this.typed) io.out.write(String(value)); return good(); }
    const ask = /^\/p\s*/i.exec(text), body = ask ? text.slice(ask[0].length) : text, inside = body.startsWith('"') ? body.slice(1, body.lastIndexOf('"') > 0 ? body.lastIndexOf('"') : undefined).replace(/^[ \t]+/, "") : body, cut = inside.indexOf("=", ask ? 0 : 1);
    if (ask) {
      if (cut !== 0) this.session.asks();
      if (cut < 0) return bad();
      const all = io.input.text, end = all.search(/\r?\n/), answer = end < 0 ? all : all.slice(0, end);
      io.out.write(inside.slice(cut + 1).replace(/^"|"$/g, ""));
      io.input.text = end < 0 ? "" : all.slice(end).replace(/^\r?\n/, "");
      if (answer && cut) this.env.set(inside.slice(0, cut), answer);
      return answer ? good() : bad();
    }
    if (cut < 0) { const found = this.env.list().filter(([name]) => name.toLowerCase().startsWith(inside.trim().toLowerCase())); for (const [name, value] of found) io.out.write(`${name}=${value}${NL}`); return found.length ? good() : bad(`Environment variable ${inside} not defined${NL}`); }
    const value = inside.slice(cut + 1);
    this.session.spend(value.length);
    this.env.set(inside.slice(0, cut), value);
    return undefined;
  },
  goto(rest) { const label = /^[\s:]*([^\s:+,;=&|<>()"]+)/.exec(rest)?.[1].toLowerCase(); if (label === "eof" && /^\s*:?eof/i.test(rest)) stop(); throw new Jump(label ?? ""); },
  call(rest, io) {
    const text = this.percent(rest.trim().replace(/%%/g, "%"));
    if (text.startsWith(":")) {
      const m = /^:([^\s:+,;=&|<>()"]+)\s*([\s\S]*)$/.exec(text), at = m && this.frame?.labels.get(m[1].toLowerCase());
      if (m?.[1].toLowerCase() === "eof") return undefined;
      if (at === undefined || at === null) return bad(`The system cannot find the batch label specified${NL}`);
      this.code = 0;
      this.play({ ...this.frame, at: at + 1, name: `:${m[1]}`, args: argumentsOf(m[2]), rest: m[2] }, io.out, io.input.text);
      return undefined;
    }
    const name = words(text)[0] ?? "", path = locate(this.session, name, this.proc);
    if (path && /\.(?:bat|cmd)$/i.test(path)) {
      const body = decodeText(this.session.file(path).data), after = text.replace(/^\s*(?:"[^"]*"|\S+)\s*/, "");
      this.session.note(text);
      if (!this.session.ran(body)) this.script(body, { file: path, args: argumentsOf(after), rest: after }, io.out, io.input.text);
      return undefined;
    }
    this.command(text, io);
    return undefined;
  },
  exit(rest) { const code = /-?\d+/.exec(rest.replace(/\/b/i, "")); if (code) this.code = Number(code[0]); throw new Leave(!/\/b/i.test(rest)); },
  setlocal(rest) { this.saved.push({ env: this.env, delayed: this.delayed, cwd: this.cwd }); this.env = new this.env.constructor(this.env); if (/enabledelayedexpansion/i.test(rest)) this.delayed = true; else if (/disabledelayedexpansion/i.test(rest)) this.delayed = false; return undefined; },
  endlocal() { this.restore(); return undefined; },
  shift() { this.frame.args = this.frame.args.slice(1); return undefined; },
  cd(rest, io) {
    const path = rest.replace(/\/d\b/i, "").trim().replace(/"/g, "");
    if (!path) { io.out.write(this.cwd + NL); return undefined; }
    const full = this.resolve(path);
    if (!this.session.isFolder(full)) return bad(`The system cannot find the path specified.${NL}`);
    this.cwd = full;
    return good();
  },
  pushd(rest) { this.stack.push(this.cwd); return rest.trim() ? COMMANDS.cd.call(this, rest, { out: { write() {} } }) : good(); },
  popd() { this.cwd = this.stack.pop() ?? this.cwd; return good(); },
  md(rest) { for (const path of paths(rest)) { if (this.session.exists(this.resolve(path))) return bad(`A subdirectory or file ${path} already exists.${NL}`); this.pc.makeDirectory(this.resolve(path)); } return good(); },
  rd(rest) {
    for (const path of paths(rest)) {
      const full = this.resolve(path);
      if (!this.session.isFolder(full)) return bad(`The system cannot find the file specified.${NL}`);
      if (/\/s/i.test(rest)) this.session.walk(full, (e) => { if (!e.directory) this.session.remove(e.path); });
      for (const key of [...this.pc.directories]) if (key.toLowerCase() === full.toLowerCase() || key.toLowerCase().startsWith(`${full.toLowerCase()}\\`)) this.pc.directories.delete(key);
    }
    return good();
  },
  del(rest) {
    for (const path of paths(rest)) {
      const full = this.resolve(path);
      if (/\/s/i.test(rest)) { const mask = wildcard(baseName(full).replace(/\*\.\*$/, "*")), found = []; this.session.walk(folderName(full), (e) => { if (!e.directory && mask.test(e.name)) found.push(e.path); }); for (const item of found) this.session.remove(item); } else for (const entry of targets(this.session, path, this.cwd)) if (!entry.directory) this.session.remove(entry.path);
    }
    return good();
  },
  copy(rest) {
    const list = paths(rest.replace(/\s*\+\s*/g, "+"));
    if (!list.length) return bad();
    const from = list[0].split("+"), to = list[1] ?? ".", full = this.resolve(to), folder = this.session.isFolder(full) || to.endsWith("\\");
    if (/^nul$/i.test(from[0])) { if (from.length === 1) { this.session.write(full, new Uint8Array()); return good(); } from.shift(); }
    if (from.length > 1) { const target = list[1] ? full : this.resolve(from[0]), parts = from.flatMap((path) => targets(this.session, path, this.cwd)).map((e) => this.session.read(e.path)); this.session.write(target, new Uint8Array(0)); for (const part of parts) if (part) this.session.append(target, part); return good(`        1 file(s) copied.${NL}`); }
    let n = 0;
    for (const entry of targets(this.session, from[0], this.cwd)) if (!entry.directory && this.session.copy(entry.path, folder ? `${full.replace(/\\$/, "")}\\${entry.name}` : full)) n++;
    if (!n && this.session.copy(this.resolve(from[0]), folder ? `${full.replace(/\\$/, "")}\\${baseName(from[0])}` : full)) n++;
    return n ? good(`        ${n} file(s) copied.${NL}`) : bad(`The system cannot find the file specified.${NL}`);
  },
  move(rest) {
    const list = paths(rest), full = this.resolve(list[1] ?? "."), folder = this.session.isFolder(full);
    let n = 0;
    for (const entry of targets(this.session, list[0] ?? "", this.cwd)) if (!entry.directory && this.session.copy(entry.path, folder ? `${full}\\${entry.name}` : full)) { this.session.remove(entry.path); n++; }
    if (!n && this.session.isFolder(this.resolve(list[0] ?? "")) && list[0]) { copyTree(this.session, this.resolve(list[0]), folder ? `${full}\\${baseName(list[0])}` : full, { move: true }); n++; }
    return n ? good(`        ${n} file(s) moved.${NL}`) : bad(`The system cannot find the file specified.${NL}`);
  },
  ren(rest) { const [from, to] = paths(rest), full = this.resolve(from ?? ""), next = `${folderName(full)}\\${baseName(to ?? "")}`; if (!to) return bad(); if (this.session.copy(full, next)) { this.session.remove(full); return good(); } if (this.session.isFolder(full)) { copyTree(this.session, full, next, { move: true }); return good(); } return bad(`The system cannot find the file specified.${NL}`); },
  type(rest, io) {
    let code = 1;
    for (const path of paths(rest)) { if (/^(?:nul|con)$/i.test(path)) return good(); for (const entry of targets(this.session, path, this.cwd)) if (!entry.directory) { io.out.write(decodeText(this.session.read(entry.path))); code = 0; } }
    return code ? bad(`The system cannot find the file specified.${NL}`) : good();
  },
  dir(rest, io) {
    const list = paths(rest), only = /\/b/i.test(rest), deep = /\/s/i.test(rest), folders = /\/a:?-?[a-z]*d/i.test(rest) && !/\/a:?-d/i.test(rest), files = /\/a:?-d/i.test(rest);
    let n = 0, out = "";
    for (const path of list.length ? list : ["."]) {
      const full = this.resolve(path), whole = this.session.isFolder(full) && !/[*?]/.test(path), mask = whole ? /^/ : wildcard(baseName(full).replace(/\*\.\*$/, "*")), root = whole ? full : folderName(full);
      const show = (e) => { if (!mask.test(e.name) || (folders && !e.directory) || (files && e.directory)) return; n++; out += only ? `${deep ? e.path : e.name}${NL}` : `01/02/2026  10:00 AM    ${e.directory ? "<DIR>         " : String(e.size).padStart(14)} ${e.name}${NL}`; };
      if (!only) out += ` Volume in drive C is Windows${NL} Volume Serial Number is 5A3C-91F2${NL}${NL} Directory of ${root}${NL}${NL}`;
      if (deep) this.session.walk(root, show); else this.session.entries(root).forEach(show);
    }
    io.out.write(out);
    return n ? good() : bad(`File Not Found${NL}`);
  },
  start(rest) {
    let line = rest.trim().replace(/^"[^"]*"\s*/, (title) => (/^"[^"]*"\s+\S/.test(rest.trim()) || title.trim() === '""' ? "" : title));
    let cwd = this.cwd;
    for (let m; (m = /^\/(\w+)\s*/.exec(line)); ) { line = line.slice(m[0].length); if (/^d$/i.test(m[1])) { const p = /^(?:"([^"]*)"|(\S+))\s*/.exec(line); if (p) { cwd = this.resolve(p[1] ?? p[2]); line = line.slice(p[0].length); } } else if (/^(?:node|affinity)$/i.test(m[1])) line = line.replace(/^\S+\s*/, ""); }
    if (!line) return good();
    start(this.session, line, this.session.proc({ env: this.env, cwd }));
    return good();
  },
  title: () => undefined, cls: () => undefined, color: () => undefined, prompt: () => undefined, break: () => undefined, verify: () => undefined, rem: () => undefined, pause() { this.session.asks(); }, vol: () => good(` Volume in drive C is Windows${NL} Volume Serial Number is 5A3C-91F2${NL}`),
  ver: () => good(`${NL}Microsoft Windows [Version 10.0.26200.7462]${NL}`),
  date(rest) { return good(/\/t/i.test(rest) ? `${this.value("date")} ${NL}` : `The current date is: ${this.value("date")} ${NL}`); },
  time(rest) { return good(/\/t/i.test(rest) ? `${this.value("time").slice(0, 5)}${NL}` : `The current time is: ${this.value("time")}${NL}`); },
  path(rest, io) { if (rest.trim()) this.env.set("PATH", rest.trim().replace(/^=/, "")); else io.out.write(`PATH=${this.value("PATH")}${NL}`); return undefined; },
  assoc: () => good(), ftype: (rest) => good(rest.trim() ? `${rest.trim()}="%1" %*${NL}` : ""),
  mklink(rest) { const [to, from] = paths(rest); if (to && from) this.session.copy(this.resolve(from), this.resolve(to)); return good(); },
};
Object.assign(COMMANDS, { chdir: COMMANDS.cd, mkdir: COMMANDS.md, rmdir: COMMANDS.rd, erase: COMMANDS.del, rename: COMMANDS.ren });
const argumentsOf = (text) => text.match(/(?:"[^"]*"?|[^\s,;="])+/g) ?? [];

export function batchText(session, text, proc, { typed = false, delayed = false, file = null, args = [], rest, input = "", sink = null } = {}) {
  connect(session);
  const shell = new Shell(session, proc, { typed, delayed }), held = sink ?? new Sink(session);
  try { shell.script(text, { file, args: args.map((a) => (/\s/.test(a) ? quoteWord(a) : a)), rest }, held, input); } catch (problem) { if (!(problem instanceof Leave) && !(problem instanceof Jump)) throw problem; }
  return { out: held.text, code: shell.code };
}

export async function runBatch(source, pc, options = {}) {
  const { session, text } = openScript(source, pc, options);
  session.begin(text);
  return finish(session, () => batchText(session, text, session.proc(), { file: pc.program, args: options.args ?? [], sink: new Sink(session, true) }));
}
