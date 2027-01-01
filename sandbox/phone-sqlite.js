import { JArray, JObject, JavaThrow } from "./phone-vm.js";
import { define, encode, items, list, make, show, unsigned } from "./phone-java.js";

const DB = "Landroid/database/";
const MAX_ROWS = 20000, MAX_TOKENS = 20000;
const lower = (text) => String(text).toLowerCase();
const isNumber = (value) => typeof value === "number" || typeof value === "bigint";

export class SqlError extends Error {}

function split(sql) {
  const found = [];
  const pattern = /\s+|--[^\n]*|\/\*[\s\S]*?\*\/|('(?:[^']|'')*')|("(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\])|(0x[0-9a-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|(\?\d*|[:@$]\w+)|([\p{L}_][\p{L}\p{N}_$]*)|(\|\||<=|>=|<>|!=|==|<<|>>|[^\s])/giuy;
  for (let m = pattern.exec(sql); m && found.length < MAX_TOKENS; m = pattern.exec(sql)) {
    if (m[1] !== undefined) found.push({ kind: "text", value: m[1].slice(1, -1).replaceAll("''", "'") });
    else if (m[2] !== undefined) found.push({ kind: "name", quoted: true, value: m[2].slice(1, -1).replaceAll("\"\"", "\"") });
    else if (m[3] !== undefined) found.push({ kind: "number", value: Number(m[3]) });
    else if (m[4] !== undefined) found.push({ kind: "bind", value: Number(m[4].slice(1)) || 0 });
    else if (m[5] !== undefined) found.push({ kind: "name", value: m[5] });
    else if (m[6] !== undefined) found.push({ kind: "sign", value: m[6] });
  }
  return found;
}

function compare(a, b) {
  const rank = (v) => (v === null ? 0 : isNumber(v) ? 1 : typeof v === "string" ? 2 : 3);
  if (rank(a) !== rank(b)) {
    if (isNumber(a) && typeof b === "string" && b.trim() && !Number.isNaN(Number(b))) return compare(a, Number(b));
    if (isNumber(b) && typeof a === "string" && a.trim() && !Number.isNaN(Number(a))) return compare(Number(a), b);
    return rank(a) - rank(b);
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
const truth = (value) => (typeof value === "string" ? Boolean(Number.parseFloat(value)) : value !== null && value !== 0 && value !== 0n && value !== false);
const numeric = (value) => (value === null ? 0 : isNumber(value) ? Number(value) : Number.parseFloat(value) || 0);
function like(value, pattern) {
  const text = lower(value).slice(0, 20000), wanted = lower(pattern);
  let at = 0, p = 0, star = -1, back = 0;
  while (at < text.length) {
    if (wanted[p] === "%") { star = p++; back = at; }
    else if (p < wanted.length && (wanted[p] === "_" || wanted[p] === text[at])) { p++; at++; }
    else if (star >= 0) { p = star + 1; at = ++back; }
    else return false;
  }
  while (wanted[p] === "%") p++;
  return p === wanted.length;
}
const kindOf = (v) => (v === null ? "null" : typeof v === "string" ? "text" : isNumber(v) ? (Number.isInteger(Number(v)) ? "integer" : "real") : "blob");
const cut = (side) => (a, marks = " ") => { if (a === null) return null; let text = String(a); while (side !== "end" && text && marks.includes(text[0])) text = text.slice(1); while (side !== "start" && text && marks.includes(text.at(-1))) text = text.slice(0, -1); return text; };
function printed(pattern, ...values) {
  return String(pattern ?? "").replace(/%([-0+ ]*)(\d*)(?:\.(\d+))?(?:ll|l)?([a-z%])/gi, (all, flags, width, exact, kind) => {
    if (kind === "%") return "%";
    const value = values.shift() ?? null;
    let text = /[dui]/.test(kind) ? String(Math.trunc(numeric(value))) : /[xX]/.test(kind) ? BigInt.asUintN(64, BigInt(Math.trunc(numeric(value)))).toString(16) : /[feg]/i.test(kind) ? numeric(value).toFixed(exact === undefined ? 6 : Math.min(20, Number(exact))) : String(value ?? "");
    if (kind === "X") text = text.toUpperCase();
    const size = Math.min(1000, Number(width) || 0);
    return flags.includes("-") ? text.padEnd(size) : text.padStart(size, flags.includes("0") ? "0" : " ");
  });
}
const FUNCTIONS = new Map(Object.entries({
  nullif: (a, b) => (a !== null && b !== null && compare(a, b) === 0 ? null : a), iif: (a, b, c = null) => (truth(a) ? b : c), instr: (a, b) => (a === null || b === null ? null : String(a).indexOf(String(b)) + 1), typeof: kindOf, printf: printed, format: printed, likely: (a) => a, unlikely: (a) => a,
  hex: (a) => [...(a?.data ?? encode(String(a ?? "")))].map((b) => (b & 255).toString(16).padStart(2, "0")).join("").toUpperCase(), char: (...a) => a.map((v) => String.fromCodePoint(Math.min(0x10ffff, Math.max(0, numeric(v))))).join(""), unicode: (a) => String(a ?? "").codePointAt(0) ?? null, time: () => "00:00:00", julianday: () => 2461034.5, sqlite_version: () => "3.44.3",
  lower: (a) => (a === null ? null : lower(a)), upper: (a) => (a === null ? null : String(a).toUpperCase()), length: (a) => (a === null ? null : a.length ?? String(a).length), abs: (a) => Math.abs(numeric(a)), trim: cut(""), ltrim: cut("start"), rtrim: cut("end"),
  coalesce: (...a) => a.find((v) => v !== null) ?? null, ifnull: (a, b) => a ?? b, substr: (a, from, size) => { const text = String(a ?? ""); const at = from < 0 ? Math.max(0, text.length + from) : Math.max(0, from - 1); return text.slice(at, size === undefined ? undefined : at + size); },
  replace: (a, b, c) => String(a ?? "").replaceAll(String(b), String(c)), round: (a) => Math.round(numeric(a)), random: () => 4, datetime: () => "2025-12-25 00:00:00", date: () => "2025-12-25", strftime: () => "1766620800",
}));
const TOTALS = new Map(Object.entries({
  count: (v) => v.filter((x) => x !== null).length, max: (v) => v.filter((x) => x !== null).reduce((a, b) => (a === null || compare(b, a) > 0 ? b : a), null), min: (v) => v.filter((x) => x !== null).reduce((a, b) => (a === null || compare(b, a) < 0 ? b : a), null),
  sum: (v) => (v.length ? v.reduce((a, b) => a + numeric(b), 0) : null), total: (v) => v.reduce((a, b) => a + numeric(b), 0), avg: (v) => (v.length ? v.reduce((a, b) => a + numeric(b), 0) / v.length : null), group_concat: (v) => (v.length ? v.join(",") : null),
}));
const STOPS = new Set(["from", "where", "group", "having", "order", "limit", "offset", "on", "using", "join", "left", "inner", "outer", "cross", "natural", "union", "except", "intersect", "as", "set", "values", "collate", "asc", "desc", "and", "or", "not"]);

class Parser {
  constructor(database, sql, binds) { Object.assign(this, { database, tokens: split(sql), at: 0, binds, used: 0, totals: false }); }
  peek(step = 0) { return this.tokens[this.at + step]; }
  is(word, step = 0) { const t = this.peek(step); return Boolean(t) && !t.quoted && t.kind !== "text" && lower(t.value) === word; }
  take(...words) { if (!words.every((word, i) => this.is(word, i))) return false; this.at += words.length; return true; }
  need(word) { if (!this.take(word)) throw new SqlError(`near "${this.peek()?.value ?? ""}": syntax error`); }
  name() { const t = this.tokens[this.at++]; if (t?.kind !== "name" && t?.kind !== "text") throw new SqlError(`near "${t?.value ?? ""}": syntax error`); let { value } = t; this.schema = ""; if (this.take(".")) { const schema = lower(value); value = this.name(); this.schema = schema === "main" ? "" : schema; } return value; }
  skipGroup() { let depth = 0; do { if (this.is("(")) depth++; else if (this.is(")")) depth--; this.at++; } while (depth > 0 && this.at < this.tokens.length); }

  either() { let left = this.both(); while (this.take("or")) { const a = left, b = this.both(); left = (r) => (truth(a(r)) || truth(b(r)) ? 1 : 0); } return left; }
  both() { let left = this.negated(); while (this.take("and")) { const a = left, b = this.negated(); left = (r) => (truth(a(r)) && truth(b(r)) ? 1 : 0); } return left; }
  negated() { if (!this.take("not")) return this.compared(); const a = this.negated(); return (r) => (truth(a(r)) ? 0 : 1); }

  compared() {
    let left = this.added();
    for (;;) {
      const a = left;
      if (this.take("is")) { const not = this.take("not"), b = this.added(); left = (r) => ((compare(a(r), b(r)) === 0) !== not ? 1 : 0); continue; }
      if (this.take("isnull")) { left = (r) => (a(r) === null ? 1 : 0); continue; }
      if (this.take("notnull")) { left = (r) => (a(r) === null ? 0 : 1); continue; }
      const not = this.is("not") && ["in", "like", "between", "glob"].some((word) => this.is(word, 1)) && this.take("not");
      if (this.take("in")) {
        this.need("(");
        const inner = this.is("select") ? this.select() : null, values = [];
        while (!inner && !this.is(")") && this.peek()) { values.push(this.either()); if (!this.take(",")) break; }
        this.need(")");
        left = (r) => ((inner ? inner().rows.map((row) => row[0]) : values.map((v) => v(r))).some((v) => compare(a(r), v) === 0) !== not ? 1 : 0);
        continue;
      }
      if (this.take("like") || this.take("glob")) { const b = this.added(); if (this.take("escape")) this.added(); left = (r) => (a(r) !== null && like(a(r), b(r)) !== not ? 1 : 0); continue; }
      if (this.take("between")) { const b = this.added(); this.need("and"); const c = this.added(); left = (r) => ((compare(a(r), b(r)) >= 0 && compare(a(r), c(r)) <= 0) !== not ? 1 : 0); continue; }
      const sign = ["=", "==", "!=", "<>", "<=", ">=", "<", ">"].find((s) => this.is(s));
      if (!sign) return left;
      this.at++;
      const b = this.added();
      left = (r) => {
        const x = a(r), y = b(r);
        if (x === null || y === null) return null;
        const order = compare(x, y);
        return (sign === "=" || sign === "==" ? order === 0 : sign === "!=" || sign === "<>" ? order !== 0 : sign === "<" ? order < 0 : sign === ">" ? order > 0 : sign === "<=" ? order <= 0 : order >= 0) ? 1 : 0;
      };
    }
  }

  added() {
    let left = this.single();
    for (;;) {
      const a = left, sign = ["||", "+", "-", "*", "/", "%", "&", "|"].find((s) => this.is(s));
      if (!sign) { if (this.take("collate")) { this.at++; continue; } return left; }
      this.at++;
      const b = this.single();
      left = (r) => { const x = a(r), y = b(r); if (x === null || y === null) return null; if (sign === "||") return `${x}${y}`; const [n, m] = [numeric(x), numeric(y)]; return sign === "+" ? n + m : sign === "-" ? n - m : sign === "*" ? n * m : sign === "&" ? n & m : sign === "|" ? n | m : m === 0 ? null : sign === "/" ? (Number.isInteger(n) && Number.isInteger(m) ? Math.trunc(n / m) : n / m) : n % m; };
    }
  }

  single() {
    const token = this.tokens[this.at++];
    if (!token) throw new SqlError("incomplete input");
    if (token.kind === "text" || token.kind === "number") return () => token.value;
    if (token.kind === "bind") { const index = token.value ? token.value - 1 : this.used; this.used = Math.max(this.used, index + 1); return () => this.binds[index] ?? null; }
    if (token.kind === "sign") {
      if (token.value === "-") { const a = this.single(); return (r) => -numeric(a(r)); }
      if (token.value === "+") return this.single();
      if (token.value === "*") return () => 1;
      if (token.value !== "(") throw new SqlError(`near "${token.value}": syntax error`);
      const inner = this.is("select") ? this.select() : null;
      const value = inner ? () => inner().rows[0]?.[0] ?? null : this.either();
      this.need(")");
      return value;
    }
    const word = lower(token.value);
    if (!token.quoted) {
      if (word === "null") return () => null;
      if (word === "exists" && this.is("(")) { this.at++; const inner = this.select(); this.need(")"); return () => (inner().rows.length ? 1 : 0); }
      if (/^current_(?:timestamp|date|time)$/.test(word)) return () => "2025-12-25 00:00:00";
      if (word === "case") return this.choice();
      if (word === "cast" && this.take("(")) { const a = this.either(); this.need("as"); const type = lower(this.name()); while (!this.is(")") && this.peek()) this.at++; this.need(")"); return (r) => { const v = a(r); return v === null ? null : /int|real|num/.test(type) ? numeric(v) : String(v); }; }
    }
    if (this.is("(")) {
      this.at++;
      this.take("distinct");
      const given = [];
      while (!this.is(")") && this.peek()) { given.push(this.either()); if (!this.take(",")) break; }
      this.need(")");
      const total = TOTALS.get(word);
      if (total && !(given.length > 1 && word !== "group_concat")) { this.totals = true; return (r) => (r?.group ? total(r.group.map((row) => (given[0] ? given[0](row) : 1))) : null); }
      if (total) return (r) => total(given.map((g) => g(r)));
      if (word === "changes" || word === "total_changes") return () => this.database.changed;
      if (word === "last_insert_rowid") return () => this.database.last;
      const run = FUNCTIONS.get(word);
      if (!run) throw new SqlError(`no such function: ${token.value}`);
      return (r) => run(...given.map((g) => g(r)));
    }
    let name = word;
    if (this.take(".")) name = this.take("*") ? "*" : `${word}.${lower(this.name())}`;
    return (r) => { const row = r?.group ? r.group[0] : r; if (!row) return null; const value = row.get(name); if (value === undefined && !token.quoted && !name.includes(".")) throw new SqlError(`no such column: ${token.value}`); return value ?? (token.quoted && value === undefined ? token.value : null); };
  }

  choice() {
    const base = this.is("when") ? null : this.either(), parts = [];
    while (this.take("when")) { const when = this.either(); this.need("then"); parts.push([when, this.either()]); }
    const other = this.take("else") ? this.either() : () => null;
    this.need("end");
    return (r) => { for (const [when, then] of parts) if (base ? compare(base(r), when(r)) === 0 : truth(when(r))) return then(r); return other(r); };
  }

  select() {
    this.need("select");
    const distinct = this.take("distinct");
    this.take("all");
    const wanted = [], before = this.totals;
    this.totals = false;
    do {
      if (this.take("*")) { wanted.push({ all: true }); continue; }
      if (this.is(".", 1) && this.is("*", 2)) { wanted.push({ all: true, of: lower(this.peek().value) }); this.at += 3; continue; }
      const start = this.at, value = this.either(), words = this.tokens.slice(start, this.at);
      const alias = this.take("as") || this.peek()?.kind === "name" && !STOPS.has(lower(this.peek().value)) ? this.name() : words.length === 3 && words[1].value === "." ? words[2].value : words.map((t) => t.value).join("");
      wanted.push({ value, alias });
    } while (this.take(","));
    const sources = [];
    if (this.take("from")) sources.push(...this.sources());
    const where = this.take("where") ? this.either() : null, groups = [];
    if (this.take("group", "by")) do groups.push(this.either()); while (this.take(","));
    const having = this.take("having") ? this.either() : null, totals = this.totals;
    const next = this.is("union") ? (this.at++, this.take("all"), this.select()) : null;
    const orders = [];
    if (this.take("order", "by")) do { const value = this.either(); orders.push({ value, down: this.take("desc") || !this.take("asc") && false }); if (this.take("nulls")) this.at++; } while (this.take(","));
    let limit = this.take("limit") ? this.either() : null, offset = this.take("offset") ? this.either() : null;
    if (limit && this.take(",")) { offset = limit; limit = this.either(); }
    this.totals = before;
    return () => this.collect({ distinct, wanted, sources, where, groups, having, totals, next, orders, limit, offset });
  }

  sources() {
    const found = [];
    let test = null, outer = false;
    for (;;) {
      let read, name = "";
      if (this.take("(")) { const inner = this.select(); this.need(")"); read = () => { const { columns, rows } = inner(); return { columns, rows: rows.map((row) => new Map(columns.map((c, i) => [lower(c), row[i]]))) }; }; }
      else { const table = name = this.name(), { schema } = this; read = () => this.database.table(table, schema); }
      if (this.take("as") || this.peek()?.kind === "name" && !STOPS.has(lower(this.peek().value))) name = this.name();
      test = this.take("on") ? this.either() : null;
      if (this.take("using")) { this.need("("); const same = []; do same.push(lower(this.name())); while (this.take(",")); this.need(")"); const own = lower(name); test = (r) => (same.every((c) => compare(r.get(`${own}.${c}`) ?? null, r.get(c) ?? null) === 0) ? 1 : 0); }
      found.push({ name: lower(name), read, test, outer });
      if (this.take(",")) { outer = false; continue; }
      outer = this.is("left");
      let joined = false;
      while (["natural", "left", "inner", "outer", "cross", "join"].some((word) => this.is(word))) { joined ||= this.is("join"); this.at++; if (joined) break; }
      if (!joined) return found;
    }
  }

  collect({ distinct, wanted, sources, where, groups, having, totals, next, orders, limit, offset }) {
    let rows = [new Map()];
    const shapes = [];
    for (const { name, read, test, outer } of sources) {
      const { columns, rows: inner } = read(), joined = [];
      shapes.push({ name, columns });
      for (const row of rows) {
        let hit = false;
        for (const other of inner) {
          const both = new Map(row);
          for (const c of columns) { const key = lower(c), value = other.get(key) ?? null; if (!both.has(key)) both.set(key, value); both.set(`${name}.${key}`, value); }
          if (!both.has("rowid")) both.set("rowid", other.get("rowid") ?? null);
          if (test && !truth(test(both))) continue;
          hit = true;
          joined.push(both);
          if (joined.length > MAX_ROWS) throw new SqlError("too many rows");
        }
        if (!hit && outer) { const both = new Map(row); for (const c of columns) { if (!both.has(lower(c))) both.set(lower(c), null); both.set(`${name}.${lower(c)}`, null); } joined.push(both); }
      }
      rows = joined;
    }
    if (where) rows = rows.filter((row) => truth(where(row)));
    let units = rows;
    if (groups.length) { const parts = new Map(); for (const row of rows) { const key = JSON.stringify(groups.map((g) => String(g(row)))); if (!parts.has(key)) parts.set(key, []); parts.get(key).push(row); } units = [...parts.values()].map((group) => ({ group })); }
    else if (totals) units = [{ group: rows }];
    if (having) units = units.filter((unit) => truth(having(unit)));
    const columns = wanted.flatMap((w) => (w.all ? shapes.filter((s) => !w.of || s.name === w.of).flatMap((s) => s.columns) : [w.alias]));
    const spread = (unit) => wanted.flatMap((w) => (w.all ? shapes.filter((s) => !w.of || s.name === w.of).flatMap((s) => s.columns.map((c) => (unit.group ? unit.group[0] : unit)?.get(`${s.name}.${lower(c)}`) ?? null)) : [w.value(unit)]));
    let found = units.map((unit) => ({ unit, row: spread(unit) }));
    if (next) found.push(...next().rows.map((row) => ({ unit: new Map(), row })));
    if (orders.length) {
      const keyed = found.map((f) => { const named = f.unit.group ? f.unit : new Map([...columns.map((c, i) => [lower(c), f.row[i]]), ...f.unit]); return { ...f, keys: orders.map((o) => { const key = o.value(named); return key; }) }; });
      found = keyed.sort((a, b) => { for (let i = 0; i < orders.length; i++) { const order = compare(a.keys[i], b.keys[i]); if (order) return orders[i].down ? -order : order; } return 0; });
    }
    let out = found.map((f) => f.row);
    if (distinct) { const seen = new Set(); out = out.filter((row) => { const key = JSON.stringify(row.map(String)); return !seen.has(key) && seen.add(key); }); }
    const from = offset ? numeric(offset(new Map())) : 0, most = limit ? numeric(limit(new Map())) : -1;
    if (from || most >= 0) out = out.slice(from, most >= 0 ? from + most : undefined);
    return { columns, rows: out };
  }

  tableBody() {
    const columns = [];
    this.need("(");
    while (this.peek() && !this.is(")")) {
      if (["primary", "unique", "foreign", "check", "constraint", "key"].some((word) => this.is(word)) && !(this.is("key") && this.peek(1)?.kind === "name")) { while (this.peek() && !this.is(",") && !this.is(")")) { if (this.is("(")) this.skipGroup(); else this.at++; } }
      else {
        const column = { name: this.name(), type: "", key: false, unique: false, preset: null };
        while (this.peek() && !this.is(",") && !this.is(")")) {
          if (this.take("primary")) { column.key = true; continue; }
          if (this.take("unique")) { column.unique = true; continue; }
          if (this.take("default")) { const value = this.is("(") ? (this.at++, this.either()) : this.single(); if (this.is(")") && this.peek(-1)) { const depth = this.tokens.slice(0, this.at).reduce((n, t) => n + (t.value === "(" ? 1 : t.value === ")" ? -1 : 0), 0); if (depth > 1) this.at++; } try { column.preset = value(new Map()); } catch { column.preset = null; } continue; }
          if (this.is("(")) this.skipGroup(); else { column.type ||= lower(this.peek().value); this.at++; }
        }
        columns.push(column);
      }
      if (!this.take(",")) break;
    }
    return columns;
  }
}

export class Database {
  constructor(path = "") { Object.assign(this, { path, tables: new Map(), version: 0, last: 0, changed: 0 }); }
  has(name) { return this.tables.has(lower(name)); }
  table(name, schema = "") {
    if (!this.has(name) && name.includes(".")) { const parts = name.split("."); name = parts.pop(); schema = lower(parts[0]) === "main" ? "" : lower(parts[0]); }
    if (/^sqlite_(?:temp_)?master$/i.test(name)) return { columns: ["type", "name", "tbl_name", "rootpage", "sql"], rows: [...this.tables.values()].filter((t) => (t.schema ?? "") === schema).map((t) => new Map([["type", "table"], ["name", t.name], ["tbl_name", t.name], ["rootpage", 1], ["sql", `CREATE TABLE ${t.name}`]])) };
    const table = this.tables.get(lower(name));
    if (!table) throw new SqlError(`no such table: ${name}`);
    return table;
  }

  create(name, columns, schema = "") { this.tables.set(lower(name), { name, schema, columns: columns.map((c) => c.name), parts: columns, rows: [], next: 1 }); }

  add(table, values, conflict = "") {
    const row = new Map();
    const key = table.parts.find((c) => c.key && /^int/.test(c.type));
    for (const part of table.parts) { const name = lower(part.name), value = values.get(name); row.set(name, value === undefined ? part.preset ?? null : value); }
    for (const name of values.keys()) if (!row.has(name) && name !== "rowid") throw new SqlError(`table ${table.name} has no column named ${name}`);
    if (key && row.get(lower(key.name)) === null) row.set(lower(key.name), table.next);
    const id = key ? Number(row.get(lower(key.name))) || table.next : table.next;
    const same = table.rows.findIndex((r) => table.parts.some((c) => (c.key || c.unique) && row.get(lower(c.name)) !== null && compare(r.get(lower(c.name)) ?? null, row.get(lower(c.name))) === 0));
    if (same >= 0) { if (conflict === "ignore") return -1; if (conflict !== "replace") throw new SqlError(`UNIQUE constraint failed: ${table.name}`); table.rows.splice(same, 1); }
    row.set("rowid", id);
    table.next = Math.max(table.next, id) + 1;
    if (table.rows.length < MAX_ROWS) table.rows.push(row);
    this.changed = 1;
    return (this.last = id);
  }

  run(sql, binds = []) {
    const p = new Parser(this, sql, binds);
    const none = { columns: [], rows: [] };
    if (!p.peek()) return none;
    if (p.is("select")) return p.select()();
    if (p.is("with") || p.is("explain")) return none;
    if (p.take("pragma")) { const name = lower(p.name()); if (name === "user_version") { if (p.take("=")) { this.version = numeric(p.single()(new Map())); return none; } return { columns: [name], rows: [[this.version]] }; } if (name === "table_info" && p.take("(")) { const table = this.tables.get(lower(p.name())); return { columns: ["cid", "name", "type", "notnull", "dflt_value", "pk"], rows: (table?.parts ?? []).map((c, i) => [i, c.name, c.type.toUpperCase(), 0, c.preset, c.key ? 1 : 0]) }; } return none; }
    if (p.take("create")) {
      p.take("temp"); p.take("temporary");
      const virtual = p.take("virtual");
      if (!p.take("table")) return none;
      const quiet = p.take("if", "not", "exists"), name = p.name(), { schema } = p;
      if (this.has(name)) { if (quiet) return none; throw new SqlError(`table ${name} already exists`); }
      if (virtual) { p.take("using"); p.at++; }
      if (p.take("as")) { const made = p.select()(); this.create(name, made.columns.map((c) => ({ name: c, type: "", key: false, unique: false, preset: null })), schema); for (const row of made.rows) this.add(this.table(name), new Map(made.columns.map((c, i) => [lower(c), row[i]]))); return none; }
      this.create(name, p.tableBody(), schema);
      return none;
    }
    if (p.take("drop")) { if (!p.take("table")) return none; const quiet = p.take("if", "exists"), name = p.name(); if (!quiet) this.table(name); this.tables.delete(lower(name)); return none; }
    if (p.take("alter", "table")) {
      const table = this.table(p.name());
      if (p.take("rename", "to")) { const name = p.name(); this.tables.delete(lower(table.name)); table.name = name; this.tables.set(lower(name), table); return none; }
      if (p.take("add")) { p.take("column"); const name = p.name(), type = lower(p.peek()?.value ?? ""); let preset = null; while (p.peek()) { if (p.take("default")) preset = p.single()(new Map()); else p.at++; } if (table.columns.some((c) => lower(c) === lower(name))) throw new SqlError(`duplicate column name: ${name}`); table.columns.push(name); table.parts.push({ name, type, key: false, unique: false, preset }); for (const row of table.rows) row.set(lower(name), preset); }
      return none;
    }
    if (p.is("insert") || p.is("replace")) {
      let conflict = p.take("replace") ? "replace" : "";
      if (!conflict) { p.need("insert"); if (p.take("or")) conflict = lower(p.name()); }
      p.need("into");
      const table = this.table(p.name());
      let columns = table.columns;
      if (p.take("(")) { columns = []; do columns.push(p.name()); while (p.take(",")); p.need(")"); }
      const add = (row) => this.add(table, new Map(columns.map((c, i) => [lower(c), row[i] ?? null])), conflict);
      if (p.is("select")) { for (const row of p.select()().rows) add(row); return none; }
      if (p.take("default", "values")) { this.add(table, new Map(), conflict); return none; }
      p.need("values");
      do { p.need("("); const row = []; do row.push(p.either()(new Map())); while (p.take(",")); p.need(")"); add(row); } while (p.take(","));
      return none;
    }
    if (p.take("update")) {
      if (p.take("or")) p.at++;
      const table = this.table(p.name()), changes = [];
      p.need("set");
      do { const name = lower(p.name()); p.need("="); changes.push([name, p.either()]); } while (p.take(","));
      const where = p.take("where") ? p.either() : null, hit = table.rows.filter((row) => !where || truth(where(row)));
      for (const row of hit) for (const [name, value] of changes.map(([n, v]) => [n, v(row)])) row.set(name, value);
      this.changed = hit.length;
      return none;
    }
    if (p.take("delete")) {
      p.need("from");
      const table = this.table(p.name()), where = p.take("where") ? p.either() : null, before = table.rows.length;
      table.rows = where ? table.rows.filter((row) => !truth(where(row))) : [];
      this.changed = before - table.rows.length;
      return none;
    }
    return none;
  }
}

const quoted = (name) => `"${String(name).replaceAll("\"", "\"\"")}"`;
const plain = (value) => (value === null || value === undefined ? null : value instanceof JArray ? unsigned(value).slice() : value.kind === "box" ? value.n : typeof value === "object" ? null : value);
const stored = (vm, value) => { const flat = plain(value); return flat === null && value instanceof JObject ? show(vm, value) : flat; };
const given = (vm, value) => (value instanceof JArray ? items(vm, value).map((v) => stored(vm, v)) : []);
const sorted = (order) => (order ? ` ORDER BY ${order}` : "");

function attempt(vm, action) {
  try { return action(); } catch (error) {
    if (error instanceof SqlError) throw vm.error(`${DB}sqlite/SQLiteException;`, error.message);
    if (error instanceof RangeError || error instanceof SyntaxError) throw vm.error(`${DB}sqlite/SQLiteException;`, "The query is too big");
    throw error;
  }
}
const engine = (s) => s.n;
export const tableCursor = ({ columns, rows }, type = `${DB}sqlite/SQLiteCursor;`) => make(type, "cursor", { columns, rows: rows.map((row) => new Map(columns.map((c, i) => [c, row[i] ?? null]))), at: -1 });
const work = (vm, s, sql, binds = []) => { vm.steps += 200 + sql.length; return attempt(vm, () => engine(s).run(sql, binds)); };
const openDatabase = (vm, name) => {
  const { world } = vm;
  world.databases ??= new Map();
  const key = String(name ?? `memory ${world.databases.size}`).split("/").pop();
  if (!world.databases.has(key)) world.databases.set(key, make(`${DB}sqlite/SQLiteDatabase;`, "database", new Database(`${world.phone.home}/databases/${key}`)));
  return world.databases.get(key);
};
const valuesOf = (vm, bag) => [...(bag?.n ?? [])].map(([k, v]) => [String(k), stored(vm, v)]);
const CONFLICTS = ["", "rollback", "abort", "fail", "ignore", "replace"];

function insertRow(vm, s, name, bag, conflict = "") {
  const values = valuesOf(vm, bag);
  return BigInt(attempt(vm, () => engine(s).add(engine(s).table(String(name).replace(/^["`[]|["`\]]$/g, "")), new Map(values.map(([k, v]) => [lower(k.replace(/^["`[]|["`\]]$/g, "")), v])), conflict)));
}
const softly = (run) => { try { return run(); } catch (error) { if (error instanceof JavaThrow) return -1n; throw error; } };
function updateRows(vm, s, a) {
  const values = valuesOf(vm, a[1]);
  if (!values.length) return 0;
  work(vm, s, `UPDATE ${quoted(a[0])} SET ${values.map(([k]) => `${quoted(k)} = ?`).join(", ")}${a[2] ? ` WHERE ${a[2]}` : ""}`, [...values.map(([, v]) => v), ...given(vm, a[3])]);
  return engine(s).changed;
}
function readRows(vm, s, a) {
  const [distinct, rest] = typeof a[0] === "string" ? [false, a] : [Boolean(a[0]), a.slice(1)];
  const [table, columns, where, args, group, having, order, limit] = rest;
  const wanted = columns instanceof JArray && columns.data.length ? items(vm, columns).join(", ") : "*";
  return tableCursor(work(vm, s, `SELECT ${distinct ? "DISTINCT " : ""}${wanted} FROM ${table}${where ? ` WHERE ${where}` : ""}${group ? ` GROUP BY ${group}` : ""}${having ? ` HAVING ${having}` : ""}${sorted(order)}${typeof limit === "string" && limit ? ` LIMIT ${limit}` : ""}`, given(vm, args)));
}
const bind = (s, a) => { s.n.binds[a[0] - 1] = plain(a[1]); };
const statement = (type, s, sql, binds = []) => make(`${DB}sqlite/${type};`, "statement", { database: s, sql, binds });
const first = (vm, s) => work(vm, s.n.database, s.n.sql, s.n.binds).rows[0]?.[0] ?? null;

export const DATABASE_KINDS = {
  database: {
    execSQL: (s, a, vm) => { work(vm, s, a[0], given(vm, a[1])); }, rawQuery: (s, a, vm) => tableCursor(work(vm, s, a[0], given(vm, a[1]))), query: (s, a, vm) => readRows(vm, s, a),
    insert: (s, a, vm) => softly(() => insertRow(vm, s, a[0], a[2])), insertOrThrow: (s, a, vm) => insertRow(vm, s, a[0], a[2]), insertWithOnConflict: (s, a, vm) => insertRow(vm, s, a[0], a[2], CONFLICTS[a[3]] ?? ""), replace: (s, a, vm) => softly(() => insertRow(vm, s, a[0], a[2], "replace")), replaceOrThrow: (s, a, vm) => insertRow(vm, s, a[0], a[2], "replace"),
    update: (s, a, vm) => updateRows(vm, s, a), updateWithOnConflict: (s, a, vm) => updateRows(vm, s, a), delete: (s, a, vm) => { work(vm, s, `DELETE FROM ${quoted(a[0])}${a[1] ? ` WHERE ${a[1]}` : ""}`, given(vm, a[2])); return engine(s).changed; },
    rawQueryWithFactory: (s, a, vm) => { const query = statement("SQLiteQuery", s, a[1], given(vm, a[2])); return a[0]?.cls || a[0]?.kind === "proxy" ? vm.invoke(a[0], "newCursor", [s, new JObject(`${DB}sqlite/SQLiteDirectCursorDriver;`), a[3], query]) : tableCursor(work(vm, s, a[1], query.n.binds)); },
    compileStatement: (s, a) => statement("SQLiteStatement", s, a[0]), getVersion: (s) => engine(s).version, setVersion: (s, a) => { engine(s).version = a[0]; }, getPath: (s) => engine(s).path, isOpen: () => true, isReadOnly: () => false, inTransaction: () => false, isDatabaseIntegrityOk: () => true, isDbLockedByCurrentThread: () => false, needUpgrade: (s, a) => a[0] > engine(s).version, getPageSize: () => 4096n, getMaximumSize: () => 1000000000n, enableWriteAheadLogging: () => true, isWriteAheadLoggingEnabled: () => false, getAttachedDbs: () => list(), yieldIfContendedSafely: () => false,
    ...Object.fromEntries(["beginTransaction", "beginTransactionNonExclusive", "beginTransactionWithListener", "beginTransactionReadOnly", "setTransactionSuccessful", "endTransaction", "close", "setLocale", "setMaxSqlCacheSize", "setForeignKeyConstraintsEnabled", "disableWriteAheadLogging", "setLockingEnabled", "acquireReference", "releaseReference", "setPageSize", "validateSql"].map((n) => [n, () => {}])),
  },
  statement: {
    bindString: bind, bindLong: bind, bindDouble: bind, bindBlob: bind, bindNull: (s, a) => { s.n.binds[a[0] - 1] = null; }, clearBindings: (s) => { s.n.binds = []; }, bindAllArgsAsStrings: (s, a, vm) => { s.n.binds = given(vm, a[0]); }, close: () => {}, toString: (s) => s.n.sql,
    execute: (s, a, vm) => { work(vm, s.n.database, s.n.sql, s.n.binds); }, executeInsert: (s, a, vm) => { work(vm, s.n.database, s.n.sql, s.n.binds); return BigInt(engine(s.n.database).last); }, executeUpdateDelete: (s, a, vm) => { work(vm, s.n.database, s.n.sql, s.n.binds); return engine(s.n.database).changed; }, simpleQueryForLong: (s, a, vm) => BigInt(Math.trunc(numeric(first(vm, s)))), simpleQueryForString: (s, a, vm) => { const value = first(vm, s); return value === null ? null : String(value); },
  },
};

export function databaseCalls(H) {
  const helper = `${DB}sqlite/SQLiteOpenHelper;`, database = `${DB}sqlite/SQLiteDatabase;`;
  const open = (s, a, vm) => {
    if (s.database) return s.database;
    const { name, version } = s.helper ?? { name: null, version: 1 };
    const db = openDatabase(vm, name), before = engine(db).version;
    s.database = db;
    const tell = (method, args) => { if (s.cls && vm.methodNamed(s.cls, method, args.length)?.offset) vm.invoke(s, method, args); };
    tell("onConfigure", [db]);
    if (before !== version) { if (!before) tell("onCreate", [db]); else tell(before < version ? "onUpgrade" : "onDowngrade", [db, before, version]); engine(db).version = version; }
    tell("onOpen", [db]);
    return db;
  };
  define(H, helper, { "<init>": (s, a) => { s.helper = { name: a[1] ?? null, version: a.find((v) => typeof v === "number") ?? 1 }; }, getWritableDatabase: open, getReadableDatabase: open, close: (s) => { s.database = null; }, getDatabaseName: (s) => s.helper?.name ?? null, setWriteAheadLoggingEnabled: () => {}, onConfigure: () => {}, onOpen: () => {}, onCreate: () => {}, onUpgrade: () => {}, onDowngrade: () => {} });
  const start = (s, a, vm) => openDatabase(vm, a[0]?.n ?? a[0]);
  define(H, database, { openOrCreateDatabase: start, openDatabase: start, create: (s, a, vm) => openDatabase(vm, null), createInMemory: (s, a, vm) => openDatabase(vm, null), deleteDatabase: (s, a, vm) => vm.world.databases?.delete(String(a[0]?.n ?? "").split("/").pop()) ?? false, releaseMemory: () => 0, findEditTable: (s, a) => String(a[0]).split(/[ ,]/)[0] });
  define(H, "Landroid/content/Context;", { openOrCreateDatabase: start, deleteDatabase: (s, a, vm) => vm.world.databases?.delete(a[0]) ?? false, databaseList: (s, a, vm) => new JArray("[Ljava/lang/String;", [...(vm.world.databases?.keys() ?? [])]), getDatabasePath: (s, a, vm) => make("Ljava/io/File;", "file", `${vm.world.phone.home}/databases/${a[0]}`) });
  define(H, `${DB}sqlite/SQLiteCursor;`, { "<init>": (s, a, vm) => { const query = a.find((v) => v?.kind === "statement"); s.kind = "cursor"; s.n = tableCursor(query ? work(vm, query.n.database, query.n.sql, query.n.binds) : { columns: [], rows: [] }).n; } });
  define(H, [`${DB}MatrixCursor;`], { "<init>": (s, a, vm) => { s.kind = "cursor"; s.n = { columns: items(vm, a[0]).map(String), rows: [], at: -1 }; }, addRow: (s, a, vm) => { const values = items(vm, a[0]); s.n.rows.push(new Map(s.n.columns.map((c, i) => [c, stored(vm, values[i])]))); } });
  define(H, `${DB}DatabaseUtils;`, {
    queryNumEntries: (s, a, vm) => BigInt(numeric(work(vm, a[0], `SELECT count(*) FROM ${a[1]}${a[2] ? ` WHERE ${a[2]}` : ""}`, given(vm, a[3])).rows[0]?.[0] ?? 0)), longForQuery: (s, a, vm) => BigInt(Math.trunc(numeric(work(vm, a[0], a[1], given(vm, a[2])).rows[0]?.[0] ?? 0))), stringForQuery: (s, a, vm) => { const value = work(vm, a[0], a[1], given(vm, a[2])).rows[0]?.[0] ?? null; return value === null ? null : String(value); },
    sqlEscapeString: (s, a) => `'${String(a[0]).replaceAll("'", "''")}'`,
  });
  const builder = `${DB}sqlite/SQLiteQueryBuilder;`;
  define(H, builder, { "<init>": (s) => { s.kind = "querybuilder"; s.n = { tables: "", where: "" }; }, setTables: (s, a) => { s.n.tables = a[0]; }, getTables: (s) => s.n.tables, appendWhere: (s, a, vm) => { s.n.where += show(vm, a[0]); }, setProjectionMap: () => {}, setDistinct: () => {}, query: (s, a, vm) => readRows(vm, a[0], [s.n.tables, a[1], [s.n.where, a[2]].filter(Boolean).map((w) => `(${w})`).join(" AND "), ...a.slice(3)]) });
}
export const blobOf = (value) => (value instanceof Uint8Array ? value : encode(value === null ? "" : String(value)));
