import { Blank, Com } from "./com-object.js";
import { Pattern } from "./pattern.js";
import { REPLY, latin1, utf8 } from "./shells.js";

export class Char { constructor(code) { this.code = code & 0xffff; } toString() { return String.fromCharCode(this.code); } }
export class Word { constructor(type, name, n = null) { this.type = type; this.name = name; this.n = n; } toString() { return this.name; } }
export class List { constructor(items = [], type = "System.Collections.ArrayList") { this.items = items; this.type = type; } }
export class Block { constructor(body, engine) { this.body = body; this.engine = engine; this.scope = null; } toString() { return this.body.text ?? ""; } }
export class TypeRef { constructor(name, made = null) { this.name = name; this.made = made; } toString() { return shortType(fullType(this.name)); } }
export class Span { constructor(ms) { this.ms = ms; } toString() { const s = Math.floor(Math.abs(this.ms) / 1000), two = (n) => String(n).padStart(2, "0"), rest = Math.abs(this.ms) % 1000; return `${this.ms < 0 ? "-" : ""}${s >= 86400 ? `${Math.floor(s / 86400)}.` : ""}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${rest ? `.${String(Math.round(rest * 10000)).padStart(7, "0")}` : ""}`; } }
export class Hash {
  constructor(ordered = false) { this.map = new Map(); this.ordered = ordered; }
  static key(key) { return key instanceof Char || typeof key === "string" || key instanceof Word ? `s${String(key).toLowerCase()}` : typeof key === "number" || typeof key === "bigint" ? `n${key}` : typeof key === "boolean" ? `b${key}` : key; }
  get(key) { return this.map.get(Hash.key(key))?.[1]; }
  has(key) { return this.map.has(Hash.key(key)); }
  set(key, value) { const at = Hash.key(key), old = this.map.get(at); if (old) old[1] = value; else this.map.set(at, [key, value]); }
  delete(key) { return this.map.delete(Hash.key(key)); }
  pairs() { return [...this.map.values()]; }
  static from(object) { const made = new Hash(true); for (const [key, value] of Object.entries(object)) made.set(key, value); return made; }
}
export class Obj {
  constructor(values = {}, type = "System.Management.Automation.PSCustomObject") { this.props = new Map(); this.type = type; this.methods = null; for (const [key, value] of Object.entries(values)) this.set(key, value); }
  has(name) { return this.props.has(String(name).toLowerCase()); }
  get(name) { return this.props.get(String(name).toLowerCase())?.value; }
  set(name, value) { const key = String(name).toLowerCase(), old = this.props.get(key); if (old) old.value = value; else this.props.set(key, { name: String(name), value }); }
}
export class Bag extends Blank { constructor(name) { super(name); this.held = new Map(); this.events = []; } }
export class PsError extends Error { constructor(message, { hard = false, value, kind = "System.Management.Automation.RuntimeException" } = {}) { super(message); this.hard = hard; this.value = value; this.kind = kind; } }

const pad = (n, size = 2) => String(n).padStart(size, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STANDARD = { d: "M/d/yyyy", D: "dddd, MMMM d, yyyy", t: "h:mm tt", T: "h:mm:ss tt", g: "M/d/yyyy h:mm tt", G: "M/d/yyyy h:mm:ss tt", f: "dddd, MMMM d, yyyy h:mm tt", F: "dddd, MMMM d, yyyy h:mm:ss tt", s: "yyyy-MM-ddTHH:mm:ss", o: "yyyy-MM-ddTHH:mm:ss.fffffffzzz", O: "yyyy-MM-ddTHH:mm:ss.fffffffzzz", u: "yyyy-MM-dd HH:mm:ssZ", M: "MMMM d", Y: "MMMM yyyy", R: "ddd, dd MMM yyyy HH:mm:ss GMT" };
export function dateText(d, format = "G") {
  const shape = format.length === 1 ? STANDARD[format] ?? format : format, h = d.getHours();
  return shape.replace(/'([^']*)'|"([^"]*)"|\\(.)|yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|tt|f{1,7}|F{1,7}|zzz|zz|K/g, (part, a, b, c) => {
    if (a !== undefined || b !== undefined || c !== undefined) return a ?? b ?? c;
    switch (part) {
      case "yyyy": return pad(d.getFullYear(), 4); case "yy": return pad(d.getFullYear() % 100); case "MMMM": return MONTHS[d.getMonth()]; case "MMM": return MONTHS[d.getMonth()].slice(0, 3); case "MM": return pad(d.getMonth() + 1); case "M": return d.getMonth() + 1;
      case "dddd": return DAYS[d.getDay()]; case "ddd": return DAYS[d.getDay()].slice(0, 3); case "dd": return pad(d.getDate()); case "d": return d.getDate(); case "HH": return pad(h); case "H": return h; case "hh": return pad(h % 12 || 12); case "h": return h % 12 || 12; case "mm": return pad(d.getMinutes()); case "m": return d.getMinutes(); case "ss": return pad(d.getSeconds()); case "s": return d.getSeconds(); case "tt": return h < 12 ? "AM" : "PM";
      case "zzz": case "K": return "+01:00"; case "zz": return "+01";
      default: return pad(d.getMilliseconds(), 3).padEnd(7, "0").slice(0, part.length);
    }
  });
}
const doubleText = (n) => { if (Number.isNaN(n)) return "NaN"; if (!Number.isFinite(n)) return n > 0 ? "∞" : "-∞"; if (Number.isInteger(n) && Math.abs(n) < 1e19) return String(BigInt(n)); return String(Number(n.toPrecision(15))).replace(/e([+-])(\d)$/, "E$10$2").replace("e", "E"); };
const grouped = (value) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export function numberText(value, format = "") {
  const n = typeof value === "bigint" ? value : num(value), m = /^([a-z])(\d{0,2})$/i.exec(format);
  if (!format) return typeof n === "bigint" ? String(n) : doubleText(n);
  if (!m) {
    if (!/[0#]/.test(format)) return format;
    const [whole, part = ""] = format.replace(/[^0#.,%]/g, "").split("."), least = (whole.match(/0/g) ?? []).length, digits = part.replace(/%/g, "").length, always = (part.match(/0/g) ?? []).length;
    let [a, b = ""] = Math.abs(Number(n) * (format.includes("%") ? 100 : 1)).toFixed(digits).split(".");
    while (b.length > always && b.endsWith("0")) b = b.slice(0, -1);
    a = a.padStart(least, "0"); if (!least && a === "0") a = ""; if (whole.includes(",")) a = grouped(a);
    return format.replace(/[0#][0#.,]*/, `${n < 0 ? "-" : ""}${a}${b ? `.${b}` : ""}`);
  }
  const size = m[2] ? Number(m[2]) : null, sign = n < 0 ? "-" : "", flat = Math.abs(Number(n));
  switch (m[1].toLowerCase()) {
    case "x": { const big = BigInt(n), text = (big < 0n ? BigInt.asUintN(big >= -2147483648n ? 32 : 64, big) : big).toString(16).padStart(size ?? 0, "0"); return m[1] === "X" ? text.toUpperCase() : text; }
    case "d": return sign + String(BigInt(Math.trunc(flat))).padStart(size ?? 0, "0"); case "b": return (Number(n) >>> 0).toString(2).padStart(size ?? 0, "0");
    case "n": { const [a, b] = flat.toFixed(size ?? 2).split("."); return sign + grouped(a) + (b ? `.${b}` : ""); }
    case "f": return sign + flat.toFixed(size ?? 2); case "p": return `${sign}${grouped((flat * 100).toFixed(size ?? 2))}%`; case "c": return `${sign}$${grouped(flat.toFixed(size ?? 2))}`; case "e": return sign + flat.toExponential(size ?? 6);
    default: return doubleText(Number(n));
  }
}

const NAMES = { int: "Int32", string: "String", bool: "Boolean", boolean: "Boolean", byte: "Byte", char: "Char", long: "Int64", double: "Double", float: "Single", single: "Single", decimal: "Decimal", object: "Object", array: "Array", hashtable: "Collections.Hashtable", datetime: "DateTime", scriptblock: "Management.Automation.ScriptBlock", regex: "Text.RegularExpressions.Regex", xml: "Xml.XmlDocument", psobject: "Management.Automation.PSObject", pscustomobject: "Management.Automation.PSObject", int32: "Int32", int64: "Int64", int16: "Int16", uint32: "UInt32", uint16: "UInt16", uint64: "UInt64", timespan: "TimeSpan", guid: "Guid", uri: "Uri", version: "Version", type: "Type", intptr: "IntPtr", void: "Void" };
export const fullType = (name) => { const m = /^(.*?)((?:\[,*\])*)$/.exec(name), key = m[1].toLowerCase().replace(/^system\./, ""); return NAMES[key] ? `System.${NAMES[key]}${m[2]}` : SPACES.test(name.replace(/^system\./i, "")) ? `System.${properCase(name.replace(/^system\./i, ""))}` : name; };
const properCase = (name) => (name === name.toLowerCase() ? name.replace(/(^|\.)([a-z])/g, (_, dot, c) => dot + c.toUpperCase()).replace(/^Io\./, "IO.") : name);
const SPACES = /^(?:(?:IO|Net|Text|Reflection|Diagnostics|Security|Threading|Collections|Runtime|Management|Windows\.Forms|Drawing|Data|Xml|Linq|Globalization|Resources|Media|ServiceProcess|Configuration|Web|Timers|Numerics|ComponentModel|DirectoryServices)\.\w|(?:Convert|Math|Environment|Activator|Console|BitConverter|Buffer|GC|AppDomain|Random|Exception|DateTimeOffset|Delegate|Enum|Tuple|Nullable)$)/i;
const SHORT = { "System.String": "string", "System.Int32": "int", "System.Boolean": "bool", "System.Byte": "byte", "System.Char": "char", "System.Int64": "long", "System.Double": "double", "System.Single": "float", "System.Decimal": "decimal", "System.Array": "array", "System.Collections.Hashtable": "hashtable", "System.DateTime": "datetime", "System.Management.Automation.ScriptBlock": "scriptblock", "System.Text.RegularExpressions.Regex": "regex", "System.Xml.XmlDocument": "xml", "System.Management.Automation.PSObject": "psobject", "System.Int16": "int16", "System.UInt32": "uint32", "System.UInt16": "uint16", "System.UInt64": "uint64", "System.TimeSpan": "timespan", "System.Guid": "guid", "System.Uri": "uri", "System.Version": "version", "System.Type": "type", "System.Void": "void", "System.Management.Automation.PSCredential": "pscredential", "System.Net.IPAddress": "ipaddress", "System.Net.Mail.MailAddress": "mailaddress", "System.Security.SecureString": "securestring" };
const shortType = (name) => { const m = /^(.*?)((?:\[,*\])*)$/.exec(name); return SHORT[m[1]] ? SHORT[m[1]] + m[2] : name; };
export function typeOf(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return "System.String";
  if (typeof v === "boolean") return "System.Boolean";
  if (typeof v === "bigint") return "System.Int64";
  if (typeof v === "number") return Number.isInteger(v) ? (Math.abs(v) <= 2147483648 ? "System.Int32" : Number.isSafeInteger(v) ? "System.Int64" : "System.Double") : "System.Double";
  if (v instanceof Char) return "System.Char";
  if (v instanceof Uint8Array) return "System.Byte[]";
  if (Array.isArray(v)) return v.kind ?? "System.Object[]";
  if (v instanceof Hash) return v.ordered ? "System.Collections.Specialized.OrderedDictionary" : "System.Collections.Hashtable";
  if (v instanceof List || v instanceof Obj || v instanceof Word) return v.type;
  if (v instanceof Block) return "System.Management.Automation.ScriptBlock";
  if (v instanceof Date) return "System.DateTime";
  if (v instanceof Span) return "System.TimeSpan";
  if (v instanceof TypeRef) return "System.RuntimeType";
  return v.name ?? "System.Object";
}

export function str(v) {
  if (typeof v === "string") return v;
  if (v === null || v === undefined || v instanceof Blank) return "";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return doubleText(v);
  if (typeof v === "bigint" || v instanceof Char || v instanceof Word || v instanceof Span || v instanceof TypeRef || v instanceof Block) return String(v);
  if (v instanceof Date) return dateText(v, "MM/dd/yyyy HH:mm:ss");
  if (Array.isArray(v)) { if (v.length > 100000) { const out = []; for (const item of v) out.push(str(item)); return out.join(" "); } return v.map((item) => (Array.isArray(item) ? "System.Object[]" : str(item))).join(" "); }
  if (v instanceof Uint8Array) return Array.prototype.join.call(v, " ");
  if (v instanceof List) return v.items.map(str).join(" ");
  if (v instanceof Hash) return typeOf(v);
  if (v instanceof Obj) return v.show ? v.show() : v.type.endsWith("PSCustomObject") ? `@{${[...v.props.values()].map((p) => `${p.name}=${p.get ? "" : Array.isArray(p.value) ? "System.Object[]" : str(p.value)}`).join("; ")}}` : v.type;
  if (v instanceof Com) { const held = v.item?.get(); return held === undefined || held === null || held === v ? v.name : str(held); }
  return String(v);
}
export function num(v, soft = false) {
  if (typeof v === "number") return v;
  if (v === null || v === undefined) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Char) return v.code;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string") {
    const plain = v.trim();
    if (plain === "") return 0;
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(plain)) return Number(plain);
    if (/^-?0x[0-9a-f]+$/i.test(plain)) return plain[0] === "-" ? -parseInt(plain.slice(3), 16) : plain.length === 10 ? parseInt(plain, 16) | 0 : parseInt(plain, 16);
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(kb|mb|gb|tb)$/i.exec(plain) ?? (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(plain) ? [0, plain.replace(/,/g, "")] : null);
    if (m) return Number(m[1]) * ({ kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 }[m[2]?.toLowerCase()] ?? 1);
    if (soft) return NaN;
    if (v.includes(REPLY)) return 0;
    throw new PsError(`Cannot convert value "${v.slice(0, 60)}" to type "System.Int32". Error: "Input string was not in a correct format."`, { kind: "System.Management.Automation.PSInvalidCastException" });
  }
  if (v instanceof Word) return v.n ?? 0;
  if (v instanceof Span) return v.ms * 10000;
  if (v instanceof Date) return v.getTime() * 10000 + 621355968000000000;
  if (v instanceof Blank) return 0;
  if ((Array.isArray(v) || v instanceof Uint8Array) && v.length === 1) return num(v[0], soft);
  if (v instanceof Com && v.item) return num(v.item.get(), soft);
  if (soft) return NaN;
  throw new PsError(`Cannot convert the "${str(v).slice(0, 60)}" value of type "${typeOf(v)}" to type "System.Int32".`);
}
export const half = (n) => { const r = Math.round(n); return Math.abs(n % 1) === 0.5 && r % 2 ? r - 1 : r; };
export const whole = (v) => { const n = num(v); return Number.isInteger(n) ? n : half(n); };
export function truth(v) {
  if (typeof v === "boolean") return v;
  if (v === null || v === undefined || v === "" || v === 0 || v === 0n) return false;
  if (typeof v === "string") return true;
  if (Array.isArray(v)) return v.length === 0 ? false : v.length === 1 ? truth(v[0]) : true;
  if (v instanceof Uint8Array) return v.length === 0 ? false : v.length === 1 ? v[0] !== 0 : true;
  if (v instanceof List) return v.items.length === 0 ? false : v.items.length === 1 ? truth(v.items[0]) : true;
  if (v instanceof Char) return v.code !== 0;
  if (v instanceof Word) return v.n !== 0;
  if (v instanceof Bag) return true;
  if (v instanceof Blank) return false;
  if (typeof v === "number") return !Number.isNaN(v);
  return true;
}
export const isList = (v) => Array.isArray(v) || v instanceof Uint8Array || v instanceof List;
export function items(v) {
  if (v === null || v === undefined) return [];
  if (Array.isArray(v)) return v;
  if (v instanceof Uint8Array) return Array.from(v);
  if (v instanceof List) return v.items;
  if (v instanceof Com && v.items && !v.whole) return v.items;
  if (v instanceof Blank && !(v instanceof Bag)) return [];
  return [v];
}
export const listed = (v) => (v === null || v === undefined ? [] : items(v));
export const collapse = (out) => (out.length === 0 ? null : out.length === 1 ? out[0] : flat(out));
export function flat(out) {
  if (!out.some((v) => v instanceof Uint8Array)) return out;
  const made = [];
  for (const v of out) if (v instanceof Uint8Array) for (const b of v) made.push(b); else made.push(v);
  return made;
}
export function bytesOf(v) {
  if (v instanceof Uint8Array) return v;
  if (typeof v === "string") return utf8(v);
  if (v === null || v === undefined || v instanceof Blank) return new Uint8Array();
  if (Array.isArray(v) || v instanceof List) { const list = items(v); if (list.length === 1 && list[0] instanceof Uint8Array) return list[0]; const out = new Uint8Array(list.length); for (let i = 0; i < list.length; i++) out[i] = num(list[i]); return out; }
  if (v instanceof Com) { const held = v.bytes?.(); if (held) return held; return utf8(str(v)); }
  if (typeof v === "number") return Uint8Array.of(v);
  return utf8(str(v));
}
export const isReply = (bytes) => bytes.length < 4096 && latin1(bytes).includes(REPLY);

const masks = new Map();
export function like(mask, exact = false) {
  const key = (exact ? "c" : "i") + mask;
  let found = masks.get(key);
  if (!found) {
    let out = "";
    for (let i = 0; i < mask.length; i++) {
      const c = mask[i];
      if (c === "`" && i + 1 < mask.length) out += mask[++i].replace(/[\\^$.*+?()[\]{}|]/, "\\$&"); else if (c === "*") { if (!out.endsWith("[\\s\\S]*")) out += "[\\s\\S]*"; } else if (c === "?") out += "[\\s\\S]"; else if (c === "[" && mask.indexOf("]", i + 1) > i + 1) { const end = mask.indexOf("]", i + 1); out += `[${mask.slice(i + 1, end).replace(/[\\^[]/g, "\\$&")}]`; i = end; } else out += c.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&");
    }
    try { found = Pattern.of(`^${out}$`, { i: !exact }); } catch { found = { test: (v) => v === mask }; }
    if (masks.size > 500) masks.clear();
    masks.set(key, found);
  }
  return found;
}
export function same(a, b, exact = false) {
  if (typeof a === "string") { const other = b === null || b === undefined ? null : str(b); return other !== null && (a === other || (!exact && a.length === other.length && a.toLowerCase() === other.toLowerCase())); }
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return a instanceof Blank && !(a instanceof Bag);
  if (typeof a === "number" || typeof a === "bigint") { if (typeof b === "string" || b instanceof Word || b instanceof Char || typeof b === "boolean" || typeof b === "bigint" || typeof b === "number") return Number(a) === num(b, true); return false; }
  if (typeof a === "boolean") return a === truth(b);
  if (a instanceof Char) return typeof b === "number" ? a.code === b : exact ? String(a) === str(b) : String(a).toLowerCase() === str(b).toLowerCase();
  if (a instanceof Word) return typeof b === "number" ? num(a) === b : a.name.toLowerCase() === str(b).toLowerCase();
  if (a instanceof Date) return b instanceof Date ? a.getTime() === b.getTime() : a.getTime() === new Date(str(b)).getTime();
  if (a instanceof Span) return b instanceof Span && a.ms === b.ms;
  if (a instanceof TypeRef) return b instanceof TypeRef ? fullType(a.name).toLowerCase() === fullType(b.name).toLowerCase() : typeof b !== "string" && fullType(a.name).toLowerCase() === fullType(str(b)).toLowerCase();
  if (a === b) return true;
  if (typeof b === "string" && a instanceof Com) return str(a).toLowerCase() === b.toLowerCase();
  return false;
}
const version = (v) => (v instanceof Com && v.version ? v.version : /^\d+(?:\.\d+){1,3}$/.test(str(v)) ? str(v).split(".").map(Number) : null);
export function order(a, b, exact = false) {
  if (a instanceof Com && a.version) { const x = a.version, y = version(b) ?? [num(b, true) || 0]; for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; }
  if (typeof a === "string" || (a instanceof Char && !(typeof b === "number"))) { let x = str(a), y = str(b); if (!exact) { x = x.toLowerCase(); y = y.toLowerCase(); } return x < y ? -1 : x > y ? 1 : 0; }
  if (a instanceof Date) return a.getTime() - (b instanceof Date ? b : new Date(str(b))).getTime();
  if (a instanceof Span) return a.ms - (b instanceof Span ? b.ms : num(b));
  return num(a) - num(b);
}
export const dictionary = (object, name) => { const made = new Com(name, object); return made; };
