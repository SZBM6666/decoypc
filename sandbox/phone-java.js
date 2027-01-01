import { placeName } from "./phone-place.js";
import { inflatePartial, unpackAny } from "../core/formats/inflate.js";
import { follow, PROCESS_KIND, startProcess } from "./phone-shell.js";
import { cipher, digest, hmac, pbkdf2 } from "./phone-crypto.js";
import { JArray, JavaThrow, JObject } from "./phone-vm.js";

const utf8 = new TextDecoder("utf-8"), latin1 = new TextDecoder("latin1"), utf16 = new TextDecoder("utf-16le"), encoder = new TextEncoder();
const MAX_TEXT = 16e6;
const Java = (name) => `Ljava/${name};`;

export const binary = (bytes) => { let text = ""; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return text; };
export const unsigned = (array) => (array instanceof JArray && array.data.BYTES_PER_ELEMENT === 1 ? new Uint8Array(array.data.buffer, array.data.byteOffset, array.data.length) : new Uint8Array());
export const encode = (text, charset = "utf-8") => {
  const name = String(charset).toLowerCase();
  if (/16/.test(name)) { const le = /le/.test(name), mark = /16$/.test(name) && text ? 2 : 0; const out = new Uint8Array(text.length * 2 + mark); const view = new DataView(out.buffer); if (mark) view.setUint16(0, 0xfeff); for (let i = 0; i < text.length; i++) view.setUint16(i * 2 + mark, text.charCodeAt(i), le); return out; }
  if (/8859|latin|ascii/.test(name)) { const most = /ascii/.test(name) ? 128 : 256; return Uint8Array.from(text, (c) => (c.charCodeAt(0) < most ? c.charCodeAt(0) : 63)); }
  if (/utf_?-?32/.test(name)) { const all = [...text], out = new Uint8Array(all.length * 4), view = new DataView(out.buffer); all.forEach((one, i) => view.setUint32(i * 4, one.codePointAt(0), /le/.test(name))); return out; }
  if (/125\d$/.test(name)) { const table = codePage(name); return Uint8Array.from(text, (c) => table.get(c) ?? 63); }
  return encoder.encode(text);
};
const PAGES = new Map();
const codePage = (name) => { const page = `windows-${/125\d$/.exec(name)[0]}`; if (!PAGES.has(page)) PAGES.set(page, new Map([...new TextDecoder(page).decode(Uint8Array.from({ length: 256 }, (_, i) => i))].map((c, i) => [c, i]))); return PAGES.get(page); };
export const decode = (bytes, charset = "utf-8") => {
  const name = String(charset).toLowerCase();
  if (/16/.test(name) && !/be|16$/.test(name) || /16$/.test(name) && bytes[0] === 0xff && bytes[1] === 0xfe) return utf16.decode(bytes);
  if (/16$/.test(name) && bytes[0] === 0xfe && bytes[1] === 0xff) return decode(bytes.subarray(2), "utf-16be");
  if (/16/.test(name)) { let out = ""; for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]); return out; }
  if (/utf_?-?32/.test(name)) { const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); let out = ""; for (let i = 0; i + 3 < bytes.length; i += 4) { const code = view.getUint32(i, /le/.test(name)); out += code < 0x110000 ? String.fromCodePoint(code) : "\ufffd"; } return out; }
  if (/125\d$/.test(name)) return new TextDecoder(`windows-${/125\d$/.exec(name)[0]}`).decode(bytes);
  return /8859|latin|ascii/.test(name) ? binary(bytes) : utf8.decode(bytes);
};

export const pick = (name, table) => new Map(Object.entries(table)).get(String(name));
export const KIND_OF = new Map();
export const make = (type, kind, n) => { if (kind && KIND_OF.size < 2000) KIND_OF.set(type, kind); const object = new JObject(type); object.kind = kind; object.n = n; return object; };
export const box = (letter, value) => make(BOXES.get(letter), "box", value);
const BOXES = new Map([["Z", Java("lang/Boolean")], ["I", Java("lang/Integer")], ["J", Java("lang/Long")], ["B", Java("lang/Byte")], ["S", Java("lang/Short")], ["C", Java("lang/Character")], ["F", Java("lang/Float")], ["D", Java("lang/Double")]]);
const LETTERS = new Map([...BOXES].map(([letter, type]) => [type, letter]));
export const list = (items = [], type = Java("util/ArrayList")) => make(type, "list", items);
export const texts = (items) => new JArray("[Ljava/lang/String;", items.map((t) => t ?? 0));
const raw = (value) => value ?? 0;
const isRef = (value) => value === 0 ? null : value;

function number(value, single) {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  const text = String(single ? Number(value.toPrecision(8)) : value);
  if (/e/.test(text)) return text.replace("e+", "E").replace("e", "E").replace(/^(-?\d)E/, "$1.0E");
  return /\./.test(text) ? text : `${text}.0`;
}

function lettersOf(vm, value) {
  const size = vm.findVirtual(value.cls, "length()I"), at = vm.findVirtual(value.cls, "charAt(I)C");
  if (!size?.offset || !at?.offset) return null;
  const count = Math.min(vm.call(size, value, []), 200000);
  let text = "";
  for (let i = 0; i < count; i++) text += String.fromCharCode(vm.call(at, value, [i]));
  return text;
}
export function show(vm, value) {
  if (value === null || value === undefined || value === 0) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (value instanceof JArray) return `${value.type}@${hash(vm, value).toString(16)}`;
  if (value.cls) { const own = vm.findVirtual(value.cls, "toString()Ljava/lang/String;"); if (own?.offset) return vm.call(own, value, []) ?? "null"; const letters = lettersOf(vm, value); if (letters !== null) return letters; }
  return native(vm, value);
}
const charsOf = (a) => String.fromCharCode(...a[0].data.subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : a[0].data.length));
export function showAs(vm, type, value) {
  if (type === "C") return String.fromCharCode(value);
  if (type === "Z") return value ? "true" : "false";
  if (type === "D" || type === "F") return number(Number(value), type === "F");
  if (/^[IJSB]$/.test(type ?? "")) return String(value ?? 0);
  if (type === "[C" && value) return charsOf([value]);
  return `${show(vm, value)}`;
}
const dotted = (type) => (type[0] === "[" ? type.replaceAll("/", ".") : { I: "int", J: "long", Z: "boolean", B: "byte", C: "char", S: "short", F: "float", D: "double", V: "void" }[type] ?? type.slice(1, -1).replaceAll("/", "."));
export const typeFrom = (name) => (name[0] === "[" ? name.replaceAll(".", "/") : `L${name.replaceAll(".", "/")};`);
function native(vm, value) {
  if (!value) return "null";
  const { kind, n, type } = value;
  if (kind === "box") return type === BOXES.get("Z") ? (n ? "true" : "false") : type === BOXES.get("C") ? String.fromCharCode(n) : type === BOXES.get("F") || type === BOXES.get("D") ? number(n, type === BOXES.get("F")) : String(n);
  if (kind === "text") return n.value;
  if (kind === "list" || kind === "set") return `[${items(vm, value).slice(0, 5000).map((v) => (v === value ? "(this)" : show(vm, v))).join(", ")}]`;
  if (kind === "map") return `{${entries(vm, value).slice(0, 5000).map(([k, v]) => `${show(vm, k)}=${show(vm, v)}`).join(", ")}}`;
  if (kind === "json" || kind === "jsonarray") return writeJson(vm, value);
  if (kind === "class") return vm.world.tell?.(vm, value) ?? `class ${dotted(n)}`;
  if (kind === "enum") return n.name;
  if (kind === "throwable") return `${dotted(type)}${n.message ? `: ${n.message}` : ""}`;
  if (kind === "file" || kind === "url" || kind === "uri") return n;
  if (kind === "big") return String(n);
  if (kind === "out") return n.sink ? "" : decode(taken(n));
  if (kind === "atomic") return show(vm, n.value) === "null" && typeof n.value === "number" ? "0" : show(vm, n.value);
  if (kind === "uuid" || kind === "locale" || kind === "charset") return n;
  return vm.world.tell?.(vm, value) ?? `${dotted(type)}@${hash(vm, value).toString(16)}`;
}

export function hash(vm, value) {
  if (value === null || value === 0 || value === undefined) return 0;
  if (typeof value === "string") { let h = 0; for (let i = 0; i < value.length; i++) h = (Math.imul(h, 31) + value.charCodeAt(i)) | 0; return h; }
  if (value.cls) { const own = vm.findVirtual(value.cls, "hashCode()I"); if (own?.offset) return vm.call(own, value, []); }
  const known = vm.world.contentHash?.(vm, value);
  if (known !== undefined) return known;
  if (value.kind === "box") return typeof value.n === "bigint" ? Number(BigInt.asIntN(32, value.n ^ (value.n >> 32n))) : value.type === BOXES.get("Z") ? (value.n ? 1231 : 1237) : value.n | 0;
  if (value.kind === "uuid" || value.kind === "file" || value.kind === "uri" || value.kind === "locale") return hash(vm, value.n);
  if (value.kind === "list") return value.n.reduce((h, v) => (Math.imul(h, 31) + hash(vm, v)) | 0, 1);
  let id = vm.identity.get(value);
  if (!id) { id = vm.nextIdentity = (Math.imul(vm.nextIdentity, 16807) + 11) & 0xfffffff; vm.identity.set(value, id); }
  return id;
}

export function same(vm, a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a === "string" || typeof b === "string") return false;
  if (a.cls) { const own = vm.findVirtual(a.cls, "equals(Ljava/lang/Object;)Z"); if (own?.offset) return Boolean(vm.call(own, a, [b])); }
  const known = vm.world.matches?.(vm, a, b);
  if (known !== undefined) return known;
  if (a.kind !== b.kind || !a.kind) return false;
  if (a.kind === "box") return a.type === b.type && a.n === b.n;
  if (["uuid", "file", "uri", "url", "locale", "big", "charset"].includes(a.kind)) return a.n === b.n;
  if (a.kind === "list") return a.n.length === b.n.length && a.n.every((v, i) => same(vm, isRef(v), isRef(b.n[i])));
  return false;
}

export function compare(vm, a, b, comparator = null) {
  if (comparator instanceof JObject) return Number(vm.invoke(comparator, "compare", [a, b])) || 0;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  if (a?.kind === "box" && b?.kind === "box") return a.n < b.n ? -1 : a.n > b.n ? 1 : 0;
  if (a?.kind === "enum" && b?.kind === "enum") return a.n.ordinal - b.n.ordinal;
  if (a?.cls) return Number(vm.invoke(a, "compareTo", [b])) || 0;
  return vm.world.order?.(vm, a, b) ?? 0;
}

export const keyOf = (vm, value, n) => {
  if (n?.seek) return n.seek(value);
  if (value === null || value === undefined || value === 0) return "\0null";
  if (typeof value === "string") return value;
  if (value instanceof JArray) return value;
  if (value.kind === "box") return `\0${value.type}${value.n}`;
  if (["uuid", "file", "uri", "url", "locale", "big"].includes(value.kind)) return `\0${value.type}${value.n}`;
  if (value.cls && value.kind !== "enum" && vm.findVirtual(value.cls, "hashCode()I")?.offset) return freeKey(vm, `\0h${hash(vm, value)}`, value, n);
  const known = value.cls ? undefined : vm.world.contentHash?.(vm, value);
  return known === undefined ? value : freeKey(vm, `\0h${known}`, value, n);
};
function freeKey(vm, id, value, n) {
  if (!n) return id;
  let free = null;
  for (let i = 0; i <= (n.deep ?? 0); i++) {
    const one = i ? `${id}#${i}` : id, row = n.get(one);
    if (!row) { free ??= one; continue; }
    if (row[0] === value || same(vm, value, row[0])) return one;
    if (i === (n.deep ?? 0)) n.deep = i + 1;
  }
  return free ?? id;
}

export function entries(vm, map) {
  if (!(map?.n instanceof Map)) return [];
  if (map.n.rows) return [...map.n.rows];
  const found = [...map.n.values()];
  return /Tree|Skip/.test(map.type) ? found.sort((a, b) => compare(vm, a[0], b[0], map.comparator)) : found;
}
export function items(vm, value) {
  if (!value) return [];
  if (value instanceof JArray) return [...value.data].map(isRef);
  if (value.kind === "list" && Array.isArray(value.n)) return value.n.map(isRef);
  if (value.kind === "set") return entries(vm, value).map(([k]) => k);
  if (value.kind === "iterator") return value.n.list.slice(value.n.at);
  if (value.cls || value.kind === "") {
    const iterator = value.cls ? vm.invoke(value, "iterator") : null;
    const found = [];
    while (iterator && found.length < 20000 && vm.invoke(iterator, "hasNext")) found.push(vm.invoke(iterator, "next"));
    return found;
  }
  return [];
}
export const mapGet = (vm, map, key) => map?.n instanceof Map ? map.n.get(keyOf(vm, key, map.n))?.[1] ?? null : null;
export const mapPut = (vm, map, key, value) => { vm.charge(60); if (!(map.n instanceof Map)) { map.kind ??= "map"; map.n = new Map(); } const id = keyOf(vm, key, map.n), row = map.n.get(id); if (!row) { map.n.set(id, [key, value]); return null; } const old = row[1]; row[1] = value; return old ?? null; };
export const newMap = (pairs = [], type = Java("util/HashMap")) => make(type, "map", new Map(pairs.map(([k, v]) => [k, [k, v]])));
export const newSet = (values, type = Java("util/HashSet")) => make(type, "set", new Map(values.map((v) => [v, [v, true]])));
export const iterate = (values, remove) => make(Java("util/Iterator"), "iterator", { list: values, at: 0, remove });

export function toJava(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return box("Z", value ? 1 : 0);
  if (typeof value === "number") return Number.isInteger(value) ? (Math.abs(value) < 2 ** 31 ? box("I", value) : box("J", BigInt(value))) : box("D", value);
  if (Array.isArray(value)) return make("Lorg/json/JSONArray;", "jsonarray", value.map(toJava));
  return make("Lorg/json/JSONObject;", "json", new Map(Object.entries(value).map(([k, v]) => [k, toJava(v)])));
}
function toPlain(vm, value, depth = 0) {
  if (value === null || value === undefined || value === 0 || depth > 40) return null;
  if (typeof value === "string") return value;
  if (value.kind === "json") return Object.fromEntries([...value.n].map(([k, v]) => [k === "__proto__" ? "_" : k, toPlain(vm, v, depth + 1)]));
  if (value.kind === "map") return Object.fromEntries(entries(vm, value).map(([k, v]) => [show(vm, k) === "__proto__" ? "_" : show(vm, k), toPlain(vm, v, depth + 1)]));
  if (value.kind === "jsonarray" || value.kind === "list" || value.kind === "set" || value instanceof JArray) return (value.kind === "jsonarray" ? value.n : items(vm, value)).map((v) => toPlain(vm, v, depth + 1));
  if (value.kind === "box") return value.type === BOXES.get("Z") ? Boolean(value.n) : typeof value.n === "bigint" ? Number(value.n) : value.type === BOXES.get("C") ? String.fromCharCode(value.n) : value.n;
  return show(vm, value);
}
export const writeJson = (vm, value, indent) => JSON.stringify(toPlain(vm, value), null, indent);

const MAX_STREAM = 64 * 1024 * 1024;
export function readAll(vm, stream) {
  if (!(stream instanceof JObject)) return new Uint8Array();
  const known = stream.cls ? vm.world.drain?.(vm, stream) : null;
  if (known) return known;
  if (stream.kind === "in" && !stream.custom) { const rest = stream.n.data.subarray(stream.n.at); stream.n.at = stream.n.data.length; return rest; }
  if (stream.kind === "reader") { const rest = stream.n.text.slice(stream.n.at); stream.n.at = stream.n.text.length; return encoder.encode(rest); }
  if (!stream.cls) return new Uint8Array();
  const chunks = [];
  let total = 0;
  const buffer = vm.newArray("[B", 65536);
  const own = vm.findVirtual(stream.cls, "read([BII)I") ?? vm.findVirtual(stream.cls, "read([B)I");
  if (own?.offset) {
    for (let i = 0; i < 2000 && total < MAX_STREAM; i++) {
      const size = vm.call(own, stream, [buffer, 0, buffer.data.length]);
      if (!(size > 0)) break;
      chunks.push(unsigned(buffer).slice(0, size));
      total += size;
    }
  } else {
    const single = [];
    for (let i = 0; i < 4e6; i++) { const value = vm.invoke(stream, "read", [], 0); if (typeof value !== "number" || value < 0) break; single.push(value); }
    return Uint8Array.from(single);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
export const inputStream = (data, type = Java("io/ByteArrayInputStream")) => make(type, "in", { data: data ?? new Uint8Array(), at: 0 });
const taken = (n) => { const out = new Uint8Array(n.size ?? 0); let at = 0; for (const chunk of n.chunks ?? []) { out.set(chunk, at); at += chunk.length; } return out; };
export const outputStream = (sink, type = Java("io/OutputStream")) => make(type, "out", { chunks: [], size: 0, sink });
export function writeTo(vm, stream, bytes) {
  if (!(stream instanceof JObject)) return;
  if (stream.kind === "out" && !(stream.cls && !stream.n)) {
    vm.charge(bytes.length + 16);
    if (stream.n.target) { stream.n.size += bytes.length; return writeTo(vm, stream.n.target, bytes); }
    if (stream.n.sink) return stream.n.sink(bytes.slice());
    stream.n.chunks.push(bytes.slice());
    stream.n.size += bytes.length;
  } else if (stream.cls && vm.isInstance(stream, Java("io/Writer"))) {
    const text = decode(bytes), target = vm.findVirtual(stream.cls, "write([CII)V");
    if (target?.offset) vm.call(target, stream, [new JArray("[C", Uint16Array.from({ length: text.length }, (_, i) => text.charCodeAt(i))), 0, text.length]);
  } else if (stream.cls) vm.invoke(stream, "write", [vm.bytes(bytes), 0, bytes.length]);
}
export const setInput = (self, data) => { self.kind = "in"; self.n = { data: data ?? new Uint8Array(), at: 0 }; };
const setReader = (self, text) => { self.kind = "reader"; self.n = { text: text ?? "", at: 0 }; };

const CLASSES = new Map([["\\p{Alpha}", "[A-Za-z]"], ["\\p{Digit}", "\\d"], ["\\p{Alnum}", "[A-Za-z0-9]"], ["\\p{Punct}", "[!-/:-@\\[-`{-~]"], ["\\p{Space}", "\\s"], ["\\p{Upper}", "[A-Z]"], ["\\p{Lower}", "[a-z]"], ["\\h", "[ \\t]"], ["\\A", "^"], ["\\z", "$"], ["\\Z", "$"]]);
export function regex(vm, source, flags = 0, extra = "") {
  const given = vm.world.compile?.(source, flags, extra);
  if (given) return given;
  let text = source.replace(/\\Q([\s\S]*?)(?:\\E|$)/g, (_, inner) => inner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  let mode = `${flags & 2 ? "i" : ""}${flags & 8 ? "m" : ""}${flags & 32 ? "s" : ""}`;
  text = text.replace(/^\(\?([imsux]+)\)/, (_, letters) => { for (const l of letters) if ("ims".includes(l) && !mode.includes(l)) mode += l; return ""; });
  text = text.replace(/\\(?:p\{\w+\}|[hAzZ])/g, (part) => CLASSES.get(part) ?? part).replace(/([*+?}])\+/g, "$1");
  for (const unicode of ["u", ""]) { try { return new RegExp(text, mode + unicode + extra); } catch {} }
  throw vm.error("Ljava/util/regex/PatternSyntaxException;", source);
}
const literal = (text) => text.replace(/\\(.)|\$(\d)|\$\{(\w+)\}|(\$)/g, (_, escaped, group, name, dollar) => (escaped ? (escaped === "$" ? "$$" : escaped) : group ? `$${group}` : name ? `$<${name}>` : dollar ? "$$" : ""));
const limited = (text) => (text.length > 400000 ? text.slice(0, 400000) : text);

export function format(vm, template, args) {
  let next = 0;
  return template.replace(/%(?:(\d+)\$)?([-#+ 0,(]*)(\d+)?(?:\.(\d+))?([a-zA-Z%])/g, (whole, index, flags, width, precision, type) => {
    if (type === "n") return "\n";
    if (type === "%") return "%";
    const value = args[index ? index - 1 : next++] ?? null;
    let text;
    const plain = value?.kind === "box" ? value.n : value?.kind === "big" ? value.n : null;
    if (/[dxXo]/.test(type) && plain !== null) {
      let whole = BigInt(Math.trunc(Number(plain)));
      if (typeof plain === "bigint") whole = plain;
      if (type !== "d" && whole < 0n) whole = BigInt.asUintN(value.type === BOXES.get("J") ? 64 : value.type === BOXES.get("B") ? 8 : value.type === BOXES.get("S") ? 16 : 32, whole);
      text = whole.toString(type === "d" ? 10 : type === "o" ? 8 : 16);
      if (flags.includes(",")) text = text.replace(/\B(?=(\d{3})+$)/g, ",");
      if (flags.includes("+") && whole >= 0n) text = `+${text}`;
      if (flags.includes("#") && type !== "d") text = `0x${text}`;
    } else if (/[feEgG]/.test(type) && plain !== null) text = type === "f" ? Number(plain).toFixed(Math.min(precision ?? 6, 60)) : Number(plain).toExponential(Math.min(precision ?? 6, 60)).replace(/e([+-])(\d)$/, "e$10$2");
    else if (type === "c" && plain !== null) text = String.fromCharCode(Number(plain));
    else { text = show(vm, value); if (precision !== undefined) text = text.slice(0, precision); }
    if (/[XSEG]/.test(type)) text = text.toUpperCase();
    const size = Math.min(Number(width) || 0, 10000);
    return flags.includes("-") ? text.padEnd(size) : flags.includes("0") ? (text[0] === "-" ? `-${text.slice(1).padStart(size - 1, "0")}` : text.padStart(size, "0")) : text.padStart(size);
  });
}

const parse = (vm, text, radix = 10, min = -(2n ** 31n), max = 2n ** 31n - 1n) => {
  const digits = "0123456789abcdefghijklmnopqrstuvwxyz".slice(0, radix);
  const clean = String(text ?? "").toLowerCase();
  const body = clean.replace(/^[+-]/, "");
  if (!body || body.length > 80 || [...body].some((c) => !digits.includes(c))) throw vm.error(Java("lang/NumberFormatException"), `For input string: "${text}"`);
  let value = 0n;
  for (const c of body) value = value * BigInt(radix) + BigInt(digits.indexOf(c));
  if (clean[0] === "-") value = -value;
  if (value < min || value > max) throw vm.error(Java("lang/NumberFormatException"), `For input string: "${text}"`);
  return value;
};
const parseInt32 = (vm, text, radix) => Number(parse(vm, text, radix));
const parseInt64 = (vm, text, radix) => parse(vm, text, radix, -(2n ** 63n), 2n ** 63n - 1n);
const parseReal = (vm, text) => { const clean = String(text ?? "").trim().replace(/[fFdD]$/, ""); if (!clean || Number.isNaN(Number(clean))) throw vm.error(Java("lang/NumberFormatException"), `For input string: "${text}"`); return Number(clean); };

export const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function fromBase64(text) {
  const out = [];
  let bits = 0, value = 0;
  for (const c of text) {
    const index = BASE64.indexOf(c === "-" ? "+" : c === "_" ? "/" : c);
    if (index < 0 || c === "") continue;
    value = ((value << 6) | index) & 0xffffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((value >> bits) & 255); }
  }
  return Uint8Array.from(out);
}
export function toBase64(bytes, { url = false, pad = true, wrap = 0 } = {}) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    parts.push(BASE64[v >> 18] + BASE64[(v >> 12) & 63] + (i + 1 < bytes.length ? BASE64[(v >> 6) & 63] : pad ? "=" : "") + (i + 2 < bytes.length ? BASE64[v & 63] : pad ? "=" : ""));
  }
  let text = parts.join("");
  if (url) text = text.replaceAll("+", "-").replaceAll("/", "_");
  return wrap ? text.replace(new RegExp(`.{1,${wrap}}`, "g"), "$&\n") : text;
}

const calendar = (ms) => new Date(Number(ms));
export function formatDate(pattern, ms) {
  if (typeof pattern !== "string") pattern = "yyyy-MM-dd'T'HH:mm:ss";
  const date = calendar(ms);
  const pad = (v, n = 2) => String(v).padStart(n, "0");
  return pattern.replace(/'([^']*)'|y+|M+|d+|H+|h+|m+|s+|S+|E+|a|Z+|z+|X+/g, (part, quoted) => {
    if (quoted !== undefined) return quoted || "'";
    const n = part.length;
    switch (part[0]) {
      case "y": return n === 2 ? pad(date.getUTCFullYear() % 100) : pad(date.getUTCFullYear(), n);
      case "M": return n > 2 ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()] : pad(date.getUTCMonth() + 1, n);
      case "d": return pad(date.getUTCDate(), n);
      case "H": return pad(date.getUTCHours(), n);
      case "h": return pad(date.getUTCHours() % 12 || 12, n);
      case "m": return pad(date.getUTCMinutes(), n);
      case "s": return pad(date.getUTCSeconds(), n);
      case "S": return pad(date.getUTCMilliseconds(), n);
      case "E": return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()];
      case "a": return date.getUTCHours() < 12 ? "AM" : "PM";
      default: return n > 2 && part[0] !== "z" ? "+00:00" : part[0] === "z" ? "UTC" : "+0000";
    }
  });
}

const findSlot = (cls, name) => {
  if (!cls) return null;
  const known = (cls.named ??= new Map()).get(name);
  if (known !== undefined) return known;
  const found = searchSlot(cls, name);
  cls.named.set(name, found);
  return found;
};
const searchSlot = (cls, name) => { for (let c = cls; c; c = c.parent) for (const [id, slot] of c.slots) if (id.startsWith(`${name}:`)) return { slot, type: id.slice(name.length + 1), cls: c }; return null; };
export const wrapFor = (type, value) => (BOXES.has(type) ? box(type, value ?? 0) : value);
export const unwrap = (type, value) => (BOXES.has(type) && value?.kind === "box" ? value.n : value);
const parametersOf = (array) => items(null, array).map((c) => c?.n ?? "Ljava/lang/Object;");
export const methodObject = (owner, name, parameters, method, returns) => make(name === "<init>" ? Java("lang/reflect/Constructor") : Java("lang/reflect/Method"), "method", { owner, name, parameters, method, returns: method?.proto.returns ?? returns ?? "Ljava/lang/Object;" });

function reflect(vm, type, name, parameters) {
  const cls = vm.find(type);
  for (let c = cls; c; c = name === "<init>" ? null : c.parent) for (const m of c.methods.values()) if (m.name === name && m.proto.parameters.length === parameters.length && m.proto.parameters.every((p, i) => p === parameters[i])) return methodObject(type, name, parameters, m);
  if (cls && !vm.world.knows(cls.base, name)) return null;
  return methodObject(cls ? cls.base : type, name, parameters, null);
}
function nested(vm, type, sizes) {
  const array = vm.newArray(`${"[".repeat(sizes.length)}${type}`, sizes[0] ?? 0);
  if (sizes.length > 1) for (let i = 0; i < array.data.length; i++) array.data[i] = nested(vm, type, sizes.slice(1));
  return array;
}

function callMethod(vm, { owner, name, parameters, method, returns, loose }, self, args) {
  if (method && self === null && !(method.access & 8)) throw vm.error(Java("lang/NullPointerException"), `Cannot invoke "${method.name}" because the object is null`);
  const values = loose ? args.map((value) => (value?.kind === "box" ? value.n : value)) : parameters.map((type, i) => unwrap(type, args[i] ?? null));
  try {
    if (method) {
      const target = self?.cls && !(method.access & 10) ? vm.findVirtual(self.cls, method.key) ?? method : method;
      return wrapFor(returns, vm.call(target, method.access & 8 ? null : self, values));
    }
    { const answer = vm.world.call(vm, { owner, name, key: `${name}(${parameters.join("")})`, parameters, returns }, self, values, self ? 0 : 3); return answer === null && /^(?:is|has|can|should|supports)[A-Z]/.test(name) ? box("Z", 0) : answer; }
  } catch (error) {
    if (!(error instanceof JavaThrow)) throw error;
    const wrapped = vm.error(Java("lang/reflect/InvocationTargetException"));
    wrapped.object.n.cause = error.object;
    throw wrapped;
  }
}

export const STATICS = new Map([
  [`${Java("lang/System")}.out`, () => make(Java("io/PrintStream"), "printer", null)], [`${Java("lang/System")}.err`, () => make(Java("io/PrintStream"), "printer", null)],
  ...["UTF_8:UTF-8", "US_ASCII:US-ASCII", "ISO_8859_1:ISO-8859-1", "UTF_16:UTF-16", "UTF_16LE:UTF-16LE", "UTF_16BE:UTF-16BE"].map((pair) => { const [field, name] = pair.split(":"); return [`${Java("nio/charset/StandardCharsets")}.${field}`, () => make(Java("nio/charset/Charset"), "charset", name)]; }),
  ...[["Integer", 2147483647, -2147483648], ["Long", 2n ** 63n - 1n, -(2n ** 63n)], ["Double", Number.MAX_VALUE, 5e-324]].flatMap(([type, max, min]) => [[`${Java(`lang/${type}`)}.MAX_VALUE`, () => max], [`${Java(`lang/${type}`)}.MIN_VALUE`, () => min]]),
  [`${Java("nio/ByteOrder")}.LITTLE_ENDIAN`, () => make(Java("nio/ByteOrder"), "order", "little")], [`${Java("nio/ByteOrder")}.BIG_ENDIAN`, () => make(Java("nio/ByteOrder"), "order", "big")],
  [`${Java("lang/Boolean")}.TRUE`, () => box("Z", 1)], [`${Java("lang/Boolean")}.FALSE`, () => box("Z", 0)], [`${Java("io/File")}.separator`, () => "/"], [`${Java("io/File")}.separatorChar`, () => 47], [`${Java("io/File")}.pathSeparator`, () => ":"],
  ...["US", "ENGLISH", "ROOT", "UK", "GERMAN", "FRENCH"].map((name) => [`${Java("util/Locale")}.${name}`, () => make(Java("util/Locale"), "locale", "en_US")]),
  ...["NANOSECONDS:1e-6", "MICROSECONDS:1e-3", "MILLISECONDS:1", "SECONDS:1e3", "MINUTES:6e4", "HOURS:36e5", "DAYS:864e5"].map((pair) => { const [name, size] = pair.split(":"); return [`${Java("util/concurrent/TimeUnit")}.${name}`, () => make(Java("util/concurrent/TimeUnit"), "unit", Number(size))]; }),
  [`${Java("util/Collections")}.EMPTY_LIST`, () => list()], [`${Java("util/Collections")}.EMPTY_MAP`, () => newMap()], [`${Java("util/Collections")}.EMPTY_SET`, () => newSet([])],
  [`${Java("math/BigInteger")}.ZERO`, () => make(Java("math/BigInteger"), "big", 0n)], [`${Java("math/BigInteger")}.ONE`, () => make(Java("math/BigInteger"), "big", 1n)],
  ...["Integer:I", "Long:J", "Boolean:Z", "Byte:B", "Short:S", "Character:C", "Float:F", "Double:D", "Void:V"].map((pair) => { const [type, letter] = pair.split(":"); return [`${Java(`lang/${type}`)}.TYPE`, (vm) => vm.mirror(letter)]; }),
  [`${Java("net/Proxy")}.NO_PROXY`, () => new JObject(Java("net/Proxy"))],
]);

const later = (vm, thread) => { const id = vm.current?.mirror; return id ?? thread; };
export function currentThread(vm) {
  const thread = vm.current;
  if (!thread || thread.name === "main") return vm.world.mainThread;
  if (!thread.mirror) { thread.mirror = thread.object instanceof JObject && vm.isInstance(thread.object, Java("lang/Thread")) ? thread.object : make(Java("lang/Thread"), "thread", { name: thread.name }); }
  return later(vm, thread);
}
const millis = (args, i = 0) => (args[i + 1]?.kind === "unit" ? Number(args[i]) * args[i + 1].n : Number(args[i] ?? 0));
const isMain = (vm) => (vm.current?.name ?? "main") === "main";
export { isMain };

export function runTask(vm, task, future) {
  const callable = task?.cls && !vm.methodNamed(task.cls, "run", 0) && vm.methodNamed(task.cls, "call", 0) ? "call" : vm.isInstance(task, Java("util/concurrent/Callable")) ? "call" : "run";
  if (vm.threads.length > 200) return;
  vm.spawn("worker", task, callable, [], (value) => { if (future) { future.n.done = true; future.n.value = value === 0 ? null : value ?? null; } });
}
const newFuture = () => make(Java("util/concurrent/FutureTask"), "future", { done: false, value: null });

const collection = {
  size: (s, a, vm) => sizeOf(s), isEmpty: (s) => sizeOf(s) === 0,
  iterator: (s, a, vm) => iterate(items(vm, s), (v) => removeValue(vm, s, v)), listIterator: (s, a, vm) => iterate(items(vm, s)), elements: (s, a, vm) => iterate(items(vm, s)),
  toArray: (s, a, vm) => new JArray(a[0] instanceof JArray ? a[0].type : "[Ljava/lang/Object;", items(vm, s).map(raw)),
  addAll: (s, a, vm) => { const from = items(vm, a.at(-1)); if (a.length > 1 && s.kind === "list") s.n.splice(a[0], 0, ...from.slice(0, 50000)); else for (const v of from) addValue(vm, s, v); return from.length > 0; },
  containsAll: (s, a, vm) => items(vm, a[0]).every((v) => has(vm, s, v)), removeAll: (s, a, vm) => { let any = false; for (const v of items(vm, a[0])) any = removeValue(vm, s, v) || any; return any; },
  retainAll: (s, a, vm) => { for (const v of items(vm, s)) if (!has(vm, a[0], v)) removeValue(vm, s, v); return true; },
  contains: (s, a, vm) => has(vm, s, a[0]), clear: (s) => { if (s.kind === "list") s.n.length = 0; else s.n.clear(); },
  forEach: (s, a, vm) => { for (const v of items(vm, s)) vm.invoke(a[0], "accept", [v]); }, removeIf: (s, a, vm) => { let any = false; for (const v of items(vm, s)) if (vm.invoke(a[0], "test", [v])) any = removeValue(vm, s, v) || any; return any; },
  hashCode: (s, a, vm) => items(vm, s).reduce((h, v) => (Math.imul(h, 31) + hash(vm, v)) | 0, 1), equals: (s, a, vm) => s === a[0] || Boolean(a[0]) && sizeOf(s) === sizeOf(a[0]) && items(vm, s).every((v) => has(vm, a[0], v)), clone: (s, a, vm) => (s.kind === "list" ? list([...s.n], s.type) : copyMap(s)),
};
const sizeOf = (s) => (s?.kind === "list" ? s.n.length : s?.n?.size ?? 0);
const copyMap = (s) => { const c = make(s.type, s.kind, new Map([...s.n].map(([k, v]) => [k, [...v]]))); c.comparator = s.comparator; return c; };
const has = (vm, s, value) => (s?.kind === "list" ? s.n.some((v) => same(vm, isRef(v), value)) : s?.n instanceof Map && s.n.has(keyOf(vm, value, s.n)));
const addValue = (vm, s, value) => { vm.charge(24); if (s.kind === "list") { s.n.push(value); return true; } if (!(s.n instanceof Map)) return false; const id = keyOf(vm, value, s.n); if (s.n.has(id)) return false; s.n.set(id, [value, true]); return true; };
const removeValue = (vm, s, value) => { if (s.kind === "list") { const i = s.n.findIndex((v) => same(vm, isRef(v), value)); if (i < 0) return false; s.n.splice(i, 1); return true; } return s.n.delete(keyOf(vm, value, s.n)); };
const bounds = (vm, s, i) => { if (!(i >= 0 && i < s.n.length)) throw vm.error(Java("lang/IndexOutOfBoundsException"), `Index: ${i}, Size: ${s.n.length}`); };
const first = (vm, s) => { if (!sizeOf(s)) throw vm.error("Ljava/util/NoSuchElementException;"); return items(vm, s)[0]; };

export const KINDS = new Map(Object.entries({
  list: {
    ...collection,
    setSize: (s, a) => { s.n.length = Math.min(s.n.length, a[0]); while (s.n.length < Math.min(a[0], 1e6)) s.n.push(null); }, copyInto: (s, a) => { for (let i = 0; i < s.n.length && i < a[0].data.length; i++) a[0].data[i] = s.n[i] ?? 0; },
    add: (s, a, vm) => { vm.charge(24); if (a.length > 1) { s.n.splice(a[0], 0, a[1]); return undefined; } s.n.push(a[0]); return true; },
    get: (s, a, vm) => { bounds(vm, s, a[0]); return isRef(s.n[a[0]]); }, elementAt: (s, a, vm) => { bounds(vm, s, a[0]); return isRef(s.n[a[0]]); }, set: (s, a, vm) => { bounds(vm, s, a[0]); const old = s.n[a[0]]; s.n[a[0]] = a[1]; return isRef(old); },
    remove: (s, a, vm, ref) => { if (ref.parameters?.[0] === "I") { bounds(vm, s, a[0]); return isRef(s.n.splice(a[0], 1)[0]); } if (!a.length) { first(vm, s); return isRef(s.n.shift()); } return removeValue(vm, s, a[0]); },
    indexOf: (s, a, vm) => s.n.findIndex((v) => same(vm, isRef(v), a[0])), lastIndexOf: (s, a, vm) => s.n.findLastIndex((v) => same(vm, isRef(v), a[0])), subList: (s, a) => list(s.n.slice(a[0], a[1])),
    sort: (s, a, vm) => { s.n.sort((x, y) => compare(vm, isRef(x), isRef(y), a[0])); }, ensureCapacity: () => {}, trimToSize: () => {},
    addFirst: (s, a) => { s.n.unshift(a[0]); }, push: (s, a) => { if (/Stack/.test(s.type)) s.n.push(a[0]); else s.n.unshift(a[0]); return a[0]; }, addLast: (s, a) => { s.n.push(a[0]); }, offer: (s, a, vm) => { vm.charge(24); s.n.push(a[0]); return true; }, offerLast: (s, a) => { s.n.push(a[0]); return true; }, offerFirst: (s, a) => { s.n.unshift(a[0]); return true; }, put: (s, a) => { s.n.push(a[0]); }, addElement: (s, a) => { s.n.push(a[0]); },
    pop: (s, a, vm) => { first(vm, s); return isRef(/Stack/.test(s.type) ? s.n.pop() : s.n.shift()); }, peek: (s) => isRef((/Stack/.test(s.type) ? s.n.at(-1) : s.n[0]) ?? null), peekFirst: (s) => isRef(s.n[0] ?? null), peekLast: (s) => isRef(s.n.at(-1) ?? null), pollFirst: (s) => isRef(s.n.shift() ?? null), pollLast: (s) => isRef(s.n.pop() ?? null),
    poll: (s, a, vm) => (s.n.length || !a.length ? isRef(s.n.shift() ?? null) : vm.wait(() => s.n.length > 0, millis(a), () => isRef(s.n.shift() ?? null))), take: (s, a, vm) => vm.wait(() => s.n.length > 0, Infinity, () => isRef(s.n.shift() ?? null)),
    getFirst: (s, a, vm) => first(vm, s), element: (s, a, vm) => first(vm, s), firstElement: (s, a, vm) => first(vm, s), getLast: (s, a, vm) => { first(vm, s); return isRef(s.n.at(-1)); }, lastElement: (s, a, vm) => { first(vm, s); return isRef(s.n.at(-1)); }, removeFirst: (s, a, vm) => { first(vm, s); return isRef(s.n.shift()); }, removeLast: (s, a, vm) => { first(vm, s); return isRef(s.n.pop()); },
    drainTo: (s, a, vm) => { const all = s.n.splice(0); for (const v of all) addValue(vm, a[0], isRef(v)); return all.length; }, remainingCapacity: () => 1000, empty: (s) => s.n.length === 0, descendingIterator: (s) => iterate([...s.n].reverse().map(isRef)),
  },
  set: { ...collection, add: (s, a, vm) => addValue(vm, s, a[0]), remove: (s, a, vm) => removeValue(vm, s, a[0]), first: (s, a, vm) => first(vm, s), last: (s, a, vm) => items(vm, s).at(-1) ?? null, pollFirst: (s, a, vm) => { const v = items(vm, s)[0] ?? null; if (v !== null) removeValue(vm, s, v); return v; } },
  map: {
    size: (s) => s.n.size, isEmpty: (s) => s.n.size === 0, get: (s, a, vm) => mapGet(vm, s, a[0]), put: (s, a, vm) => mapPut(vm, s, a[0], a[1]), containsKey: (s, a, vm) => s.n.has(keyOf(vm, a[0], s.n)), containsValue: (s, a, vm) => entries(vm, s).some(([, v]) => same(vm, v, a[0])), contains: (s, a, vm) => entries(vm, s).some(([, v]) => same(vm, v, a[0])), remove: (s, a, vm) => { const id = keyOf(vm, a[0], s.n); const old = s.n.get(id)?.[1] ?? null; s.n.delete(id); return old; },
    clear: (s) => { s.n.clear(); }, putAll: (s, a, vm) => { for (const [k, v] of entries(vm, a[0])) mapPut(vm, s, k, v); }, getOrDefault: (s, a, vm) => (s.n.has(keyOf(vm, a[0], s.n)) ? mapGet(vm, s, a[0]) : a[1]), putIfAbsent: (s, a, vm) => { const old = mapGet(vm, s, a[0]); if (old === null) mapPut(vm, s, a[0], a[1]); return old; },
    keySet: (s, a, vm) => { const set = make(Java("util/LinkedHashSet"), "set", new Map(entries(vm, s).map(([k]) => [keyOf(vm, k), [k, true]]))); return set; }, values: (s, a, vm) => list(entries(vm, s).map(([, v]) => v)), keys: (s, a, vm) => iterate(entries(vm, s).map(([k]) => k)), elements: (s, a, vm) => iterate(entries(vm, s).map(([, v]) => v)),
    entrySet: (s, a, vm) => { const set = make(Java("util/LinkedHashSet"), "set", new Map()); for (const [k, v] of entries(vm, s)) { const e = make(Java("util/Map$Entry"), "entry", { k, v, map: s }); set.n.set(e, [e, true]); } return set; },
    computeIfAbsent: (s, a, vm) => { const old = mapGet(vm, s, a[0]); if (old !== null) return old; const value = vm.invoke(a[1], "apply", [a[0]]); if (value !== null) mapPut(vm, s, a[0], value); return value; }, forEach: (s, a, vm) => { for (const [k, v] of entries(vm, s)) vm.invoke(a[0], "accept", [k, v]); }, replace: (s, a, vm) => mapPut(vm, s, a[0], a.at(-1)),
    firstKey: (s, a, vm) => entries(vm, s)[0]?.[0] ?? null, lastKey: (s, a, vm) => entries(vm, s).at(-1)?.[0] ?? null, firstEntry: (s, a, vm) => { const e = entries(vm, s)[0]; return e ? make(Java("util/Map$Entry"), "entry", { k: e[0], v: e[1], map: s }) : null; }, clone: (s) => copyMap(s), hashCode: (s) => s.n.size, equals: (s, a, vm) => s === a[0] || a[0]?.kind === "map" && a[0].n.size === s.n.size && entries(vm, s).every(([k, v]) => same(vm, v, mapGet(vm, a[0], k))),
  },
  entry: { getKey: (s) => s.n.k, getValue: (s) => s.n.v, setValue: (s, a, vm) => { const old = s.n.v; s.n.v = a[0]; if (s.n.map) mapPut(vm, s.n.map, s.n.k, a[0]); return old; } },
  iterator: { hasNext: (s) => s.n.at < s.n.list.length, hasMoreElements: (s) => s.n.at < s.n.list.length, next: (s, a, vm) => { if (s.n.at >= s.n.list.length) throw vm.error("Ljava/util/NoSuchElementException;"); return isRef(s.n.list[s.n.at++]); }, nextElement: (s) => isRef(s.n.list[s.n.at++] ?? null), hasPrevious: (s) => s.n.at > 0, previous: (s) => isRef(s.n.list[--s.n.at] ?? null), nextIndex: (s) => s.n.at, remove: (s) => { s.n.remove?.(isRef(s.n.list[s.n.at - 1])); } },
  text: {
    append: (s, a, vm, ref) => {
      const type = ref.parameters?.[0];
      let part = type === "[C" && a.length > 1 ? charsOf(a) : showAs(vm, type, a[0]);
      if (type === "Ljava/lang/CharSequence;" && a.length > 1) part = part.slice(a[1], a[2]);
      vm.charge(part.length);
      if (s.n.value.length + part.length > MAX_TEXT) throw vm.error(Java("lang/OutOfMemoryError"));
      s.n.value += part; return s;
    },
    appendCodePoint: (s, a) => { s.n.value += String.fromCodePoint(a[0]); return s; }, toString: (s) => s.n.value, length: (s) => s.n.value.length, charAt: (s, a, vm) => at(vm, s.n.value, a[0]), setLength: (s, a) => { s.n.value = s.n.value.slice(0, a[0]).padEnd(Math.min(a[0], MAX_TEXT), "\0"); }, setCharAt: (s, a) => { s.n.value = s.n.value.slice(0, a[0]) + String.fromCharCode(a[1]) + s.n.value.slice(a[0] + 1); },
    insert: (s, a, vm, ref) => { const part = showAs(vm, ref.parameters?.[1], a[1]); vm.charge(s.n.value.length); s.n.value = s.n.value.slice(0, a[0]) + part + s.n.value.slice(a[0]); return s; }, delete: (s, a) => { s.n.value = s.n.value.slice(0, a[0]) + s.n.value.slice(a[1]); return s; }, deleteCharAt: (s, a) => { s.n.value = s.n.value.slice(0, a[0]) + s.n.value.slice(a[0] + 1); return s; },
    getChars: (s, a) => { const part = s.n.value.slice(a[0], a[1]); for (let i = 0; i < part.length && a[3] + i < a[2].data.length; i++) a[2].data[a[3] + i] = part.charCodeAt(i); }, codePointAt: (s, a) => s.n.value.codePointAt(a[0]) ?? 0,
    reverse: (s) => { s.n.value = [...s.n.value].reverse().join(""); return s; }, substring: (s, a) => s.n.value.slice(a[0], a[1]), subSequence: (s, a) => s.n.value.slice(a[0], a[1]), indexOf: (s, a) => s.n.value.indexOf(a[0], a[1]), lastIndexOf: (s, a) => s.n.value.lastIndexOf(a[0], a[1]), replace: (s, a) => { s.n.value = s.n.value.slice(0, a[0]) + a[2] + s.n.value.slice(a[1]); return s; }, capacity: (s) => s.n.value.length + 16, isEmpty: (s) => !s.n.value,
    write: (s, a, vm, ref) => { s.n.value += ref.parameters?.[0] === "I" ? String.fromCharCode(a[0]) : a[0] instanceof JArray ? String.fromCharCode(...a[0].data.subarray(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))) : a.length > 1 ? a[0].slice(a[1], a[1] + a[2]) : a[0]; }, getBuffer: (s) => s, flush: () => {}, close: () => {},
  },
  in: {
    read: (s, a, vm) => { const data = s.n?.data; if (!data) return -1; if (!a.length) return s.n.at < data.length ? data[s.n.at++] : -1; if (!a[0]?.data) throw vm.error(Java("lang/NullPointerException")); const from = a[1] ?? 0, size = Math.min(a[2] ?? a[0].data.length, data.length - s.n.at); if (size <= 0) return data.length - s.n.at <= 0 && (a[2] ?? a[0].data.length) > 0 ? -1 : 0; unsigned(a[0]).set(data.subarray(s.n.at, s.n.at + size), from); s.n.at += size; return size; },
    available: (s) => s.n.data.length - s.n.at, skip: (s, a) => { const n = Math.min(Number(a[0]), s.n.data.length - s.n.at); s.n.at += n; return BigInt(n); }, skipBytes: (s, a) => { const n = Math.min(a[0], s.n.data.length - s.n.at); s.n.at += n; return n; }, close: () => {}, mark: (s) => { s.n.mark = s.n.at; }, reset: (s) => { s.n.at = s.n.mark ?? 0; }, markSupported: () => true, readAllBytes: (s, a, vm) => vm.bytes(readAll(vm, s)),
    readFully: (s, a, vm) => { const from = a[1] ?? 0, size = a[2] ?? a[0].data.length; if (s.n.at + size > s.n.data.length) throw vm.error(Java("io/EOFException")); unsigned(a[0]).set(s.n.data.subarray(s.n.at, s.n.at + size), from); s.n.at += size; },
    readInt: (s, a, vm) => number32(vm, s, 4), readUnsignedByte: (s, a, vm) => number32(vm, s, 1), readByte: (s, a, vm) => (number32(vm, s, 1) << 24) >> 24, readBoolean: (s, a, vm) => number32(vm, s, 1), readShort: (s, a, vm) => (number32(vm, s, 2) << 16) >> 16, readUnsignedShort: (s, a, vm) => number32(vm, s, 2), readChar: (s, a, vm) => number32(vm, s, 2), readLong: (s, a, vm) => (BigInt(number32(vm, s, 4)) << 32n) | BigInt(number32(vm, s, 4) >>> 0), readUTF: (s, a, vm) => { const size = number32(vm, s, 2); const text = decode(s.n.data.subarray(s.n.at, s.n.at + size)); s.n.at += size; return text; },
    getNextEntry: (s, a, vm) => { const entry = s.n.zip?.shift(); if (!entry) return null; s.n.data = entry.read(); s.n.at = 0; return make(Java("util/zip/ZipEntry"), "zipentry", entry); }, closeEntry: () => {}, getChannel: (s) => s, size: (s) => BigInt(s.n.data.length), getFD: () => new JObject(Java("io/FileDescriptor")),
  },
  reader: { readLine: (s) => { const { text } = s.n; if (s.n.at >= text.length) return null; const end = text.indexOf("\n", s.n.at); const line = text.slice(s.n.at, end < 0 ? text.length : end); s.n.at = end < 0 ? text.length : end + 1; return line.replace(/\r$/, ""); }, read: (s, a, vm) => { if (!a.length) return s.n.at < s.n.text.length ? s.n.text.charCodeAt(s.n.at++) : -1; if (!a[0]?.data) throw vm.error(Java("lang/NullPointerException")); const from = a[1] ?? 0, size = Math.min(a[2] ?? a[0].data.length, s.n.text.length - s.n.at); if (size <= 0) return -1; for (let i = 0; i < size; i++) a[0].data[from + i] = s.n.text.charCodeAt(s.n.at + i); s.n.at += size; return size; }, ready: (s) => s.n.at < s.n.text.length, close: () => {}, lines: (s) => list(s.n.text.slice(s.n.at).split("\n")) },
  out: {
    write: (s, a, vm, ref) => { if (ref.parameters?.[0] === "I" || typeof a[0] === "number") return s.writer ? writeTo(vm, s, encoder.encode(String.fromCharCode(a[0]))) : writeTo(vm, s, Uint8Array.of(a[0] & 255)); if (typeof a[0] === "string") return writeTo(vm, s, encoder.encode(a.length > 1 ? a[0].slice(a[1], a[1] + a[2]) : a[0])); if (a[0]?.kind === "buffer") { const { data, at, limit } = a[0].n; a[0].n.at = limit; writeTo(vm, s, data.subarray(at, limit)); return limit - at; } if (a[0]?.type === "[C") return writeTo(vm, s, encoder.encode(String.fromCharCode(...a[0].data.subarray(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))))); return writeTo(vm, s, unsigned(a[0]).subarray(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0]?.data.length ?? 0))); },
    toByteArray: (s, a, vm) => vm.bytes(taken(s.n)), size: (s) => s.n.size, reset: (s) => { s.n.chunks = []; s.n.size = 0; }, writeTo: (s, a, vm) => writeTo(vm, a[0], taken(s.n)), toString: (s, a) => decode(taken(s.n), a[0]?.n ?? a[0]), flush: (s, a, vm) => { if (s.n.target) vm.invoke(s.n.target, "flush"); else s.n.flush?.(); }, close: (s, a, vm) => { if (s.n.target) vm.invoke(s.n.target, "close"); else s.n.close?.(); }, finish: () => {}, getChannel: (s) => s, getFD: () => new JObject(Java("io/FileDescriptor")),
    writeBytes: (s, a, vm) => writeTo(vm, s, encode(a[0], "latin1")), writeUTF: (s, a, vm) => { const b = encoder.encode(a[0]); writeTo(vm, s, Uint8Array.of(b.length >> 8, b.length & 255)); writeTo(vm, s, b); }, writeInt: (s, a, vm) => writeTo(vm, s, Uint8Array.of(a[0] >>> 24, a[0] >>> 16, a[0] >>> 8, a[0])), writeShort: (s, a, vm) => writeTo(vm, s, Uint8Array.of(a[0] >>> 8, a[0])), writeByte: (s, a, vm) => writeTo(vm, s, Uint8Array.of(a[0])), writeBoolean: (s, a, vm) => writeTo(vm, s, Uint8Array.of(a[0])), writeLong: (s, a, vm) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigInt64(0, BigInt(a[0])); writeTo(vm, s, b); },
    append: (s, a, vm) => { writeTo(vm, s, encoder.encode(show(vm, a[0]))); return s; }, print: (s, a, vm, ref) => writeTo(vm, s, encoder.encode(showAs(vm, ref.parameters?.[0], a[0]))), println: (s, a, vm, ref) => writeTo(vm, s, encoder.encode(`${a.length ? showAs(vm, ref.parameters?.[0], a[0]) : ""}\n`)), newLine: (s, a, vm) => writeTo(vm, s, encoder.encode("\n")), printf: (s, a, vm) => { writeTo(vm, s, encoder.encode(format(vm, a.at(-2), items(vm, a.at(-1))))); return s; }, putNextEntry: () => {}, closeEntry: () => {},
  },
  printer: { println: (s, a, vm, ref) => vm.world.phone.print(`${a.length ? showAs(vm, ref.parameters?.[0], a[0]) : ""}\n`), print: (s, a, vm, ref) => vm.world.phone.print(showAs(vm, ref.parameters?.[0], a[0])), write: () => {}, printf: () => {} },
  box: {
    intValue: (s) => Number(typeof s.n === "bigint" ? BigInt.asIntN(32, s.n) : Math.trunc(s.n)), longValue: (s) => BigInt(typeof s.n === "bigint" ? s.n : Math.trunc(s.n)), doubleValue: (s) => Number(s.n), floatValue: (s) => Number(s.n), shortValue: (s) => (Number(s.n) << 16) >> 16, byteValue: (s) => (Number(s.n) << 24) >> 24, booleanValue: (s) => s.n, charValue: (s) => s.n,
    compareTo: (s, a, vm) => compare(vm, s, a[0]), isNaN: (s) => Number.isNaN(s.n), isInfinite: (s) => !Number.isFinite(s.n) && !Number.isNaN(s.n),
  },
  class: {
    getName: (s) => dotted(s.n), getCanonicalName: (s) => dotted(s.n).replaceAll("$", "."), getTypeName: (s) => dotted(s.n), getSimpleName: (s) => dotted(s.n).split(/[.$]/).pop(), getPackage: (s) => make(Java("lang/Package"), "package", dotted(s.n).replace(/\.[^.]*$/, "")), hashCode: (s, a, vm) => hash(vm, s.n),
    getClassLoader: (s, a, vm) => (vm.find(s.n) ? vm.world.loader : null), isInstance: (s, a, vm) => vm.isInstance(a[0], s.n), isAssignableFrom: (s, a, vm) => Boolean(a[0]?.n && s.n) && vm.isType(a[0].n, s.n), isInterface: (s, a, vm) => Boolean(vm.find(s.n)?.info.access & 0x200), isArray: (s) => s.n[0] === "[", isPrimitive: (s) => s.n.length === 1, isEnum: (s, a, vm) => vm.find(s.n)?.info.parent === Java("lang/Enum"), isAnnotationPresent: () => false, getModifiers: (s, a, vm) => vm.find(s.n)?.info.access ?? 1, desiredAssertionStatus: () => false, isAnonymousClass: () => false, isSynthetic: () => false,
    getComponentType: (s, a, vm) => (s.n[0] === "[" ? vm.mirror(s.n.slice(1)) : null), getGenericSuperclass: (s, a, vm) => { const above = vm.find(s.n)?.info.parent ?? Java("lang/Object"); return above === Java("lang/Object") ? vm.mirror(above) : make(Java("lang/reflect/ParameterizedType"), "parametrized", { raw: vm.mirror(above), owner: null, args: [vm.mirror(Java("lang/Object"))] }); }, getSuperclass: (s, a, vm) => { const cls = vm.find(s.n); return s.n === Java("lang/Object") ? null : vm.mirror(cls?.info.parent ?? Java("lang/Object")); }, getInterfaces: (s, a, vm) => new JArray("[Ljava/lang/Class;", (vm.find(s.n)?.interfaces ?? []).map((i) => vm.mirror(i))), cast: (s, a, vm) => { if (vm.castFails(a[0] ?? 0, s.n)) throw vm.error(Java("lang/ClassCastException")); return a[0]; }, asSubclass: (s) => s,
    newInstance: (s, a, vm) => vm.construct(s.n), getEnumConstants: (s, a, vm) => { const m = vm.find(s.n) && vm.methodNamed(vm.find(s.n), "values", 0); return m ? vm.call(m, null, []) : null; },
    getMethod: (s, a, vm) => reflect(vm, s.n, a[0], parametersOf(a[1])) ?? miss(vm, `${dotted(s.n)}.${a[0]}(${parametersOf(a[1]).map(dotted).join(", ")})`), getDeclaredMethod: (s, a, vm) => reflect(vm, s.n, a[0], parametersOf(a[1])) ?? miss(vm, `${dotted(s.n)}.${a[0]}(${parametersOf(a[1]).map(dotted).join(", ")})`), getConstructor: (s, a, vm) => reflect(vm, s.n, "<init>", parametersOf(a[0])) ?? miss(vm, "<init>"), getDeclaredConstructor: (s, a, vm) => reflect(vm, s.n, "<init>", parametersOf(a[0])) ?? miss(vm, "<init>"),
    getDeclaredMethods: (s, a, vm) => methodsOf(vm, s.n, false), getMethods: (s, a, vm) => methodsOf(vm, s.n, true), getDeclaredConstructors: (s, a, vm) => new JArray("[Ljava/lang/reflect/Constructor;", [...(vm.find(s.n)?.methods.values() ?? [])].filter((m) => m.name === "<init>").map((m) => methodObject(s.n, m.name, m.proto.parameters, m))), getConstructors: (s, a, vm) => KINDS.get("class").get("getDeclaredConstructors")(s, a, vm),
    getField: (s, a, vm) => fieldObject(vm, s.n, a[0]), getDeclaredField: (s, a, vm) => fieldObject(vm, s.n, a[0]), getDeclaredFields: (s, a, vm) => new JArray("[Ljava/lang/reflect/Field;", (s.n === "Lsun/misc/Unsafe;" ? ["theUnsafe:"] : [...(vm.find(s.n)?.slots.keys() ?? [])]).map((id) => fieldObject(vm, s.n, id.split(":")[0]))), getFields: (s, a, vm) => KINDS.get("class").get("getDeclaredFields")(s, a, vm),
    getResourceAsStream: (s, a, vm) => { const bytes = vm.world.packageFile(String(a[0]).replace(/^\//, "")); return bytes ? inputStream(bytes) : null; }, getAnnotation: () => null, getProtectionDomain: () => null,
  },
  method: {
    invoke: (s, a, vm) => callMethod(vm, s.n, a[0], items(vm, a[1])), newInstance: (s, a, vm) => { const values = items(vm, a[0]); if (!s.n.method) { const object = vm.create(s.n.owner); vm.world.call(vm, { owner: s.n.owner, name: "<init>", key: "<init>", parameters: s.n.parameters, returns: "V" }, object, values.map((v, i) => unwrap(s.n.parameters[i], v)), 2); return object; } const object = vm.create(s.n.owner); vm.call(s.n.method, object, values.map((v, i) => unwrap(s.n.parameters[i], v))); return object; },
    setAccessible: () => {}, isAccessible: () => true, getName: (s) => s.n.name, getParameterTypes: (s, a, vm) => new JArray("[Ljava/lang/Class;", s.n.parameters.map((p) => vm.mirror(p))), getGenericReturnType: (s, a, vm) => vm.mirror(s.n.returns), getReturnType: (s, a, vm) => vm.mirror(s.n.returns), getDeclaringClass: (s, a, vm) => vm.mirror(s.n.method?.cls.name ?? s.n.owner), getModifiers: (s) => (s.n.method?.access ?? 1) & 0xffff, isAnnotationPresent: () => false, getAnnotation: () => null, isVarArgs: () => false, isDefault: () => false, getParameterCount: (s) => s.n.parameters.length, toString: (s) => `${dotted(s.n.owner)}.${s.n.name}`,
  },
  field: {
    getModifiers: (s) => (s.n.cls?.fieldAccess?.get(`${s.n.name}:${s.n.type}`) ?? 1) & 0xffff, isEnumConstant: (s) => ((s.n.cls?.fieldAccess?.get(`${s.n.name}:${s.n.type}`) ?? 0) & 0x4000) !== 0,
    get: (s, a, vm) => readReflected(vm, s.n, a[0]), getInt: (s, a, vm) => unwrap("I", readReflected(vm, s.n, a[0])), getBoolean: (s, a, vm) => unwrap("Z", readReflected(vm, s.n, a[0])), getLong: (s, a, vm) => unwrap("J", readReflected(vm, s.n, a[0])), set: (s, a, vm) => writeReflected(vm, s.n, a[0], a[1]), setInt: (s, a, vm) => writeReflected(vm, s.n, a[0], a[1]), setBoolean: (s, a, vm) => writeReflected(vm, s.n, a[0], a[1]),
    setAccessible: () => {}, getName: (s) => s.n.name, getGenericType: (s, a, vm) => vm.mirror(s.n.type), getType: (s, a, vm) => vm.mirror(s.n.type), getDeclaringClass: (s, a, vm) => vm.mirror(s.n.owner), isAnnotationPresent: () => false, getAnnotation: () => null,
  },
  throwable: { getMessage: (s) => s.n.message ?? null, getLocalizedMessage: (s) => s.n.message ?? null, getCause: (s) => s.n.cause, getTargetException: (s) => s.n.cause, initCause: (s, a) => { s.n.cause = a[0]; return s; }, printStackTrace: () => {}, fillInStackTrace: (s) => s, addSuppressed: () => {}, getSuppressed: () => new JArray("[Ljava/lang/Throwable;", []), setStackTrace: () => {}, getStackTrace: (s) => new JArray("[Ljava/lang/StackTraceElement;", (s.n.trace ?? []).map((t) => make(Java("lang/StackTraceElement"), "trace", t))) },
  package: { getName: (s) => s.n, toString: (s) => `package ${s.n}`, getImplementationVersion: () => null },
  trace: { getClassName: (s) => dotted(s.n.slice(0, s.n.lastIndexOf(";") + 1) || "Ljava/lang/Object;"), getMethodName: (s) => s.n.slice(s.n.lastIndexOf(".") + 1), getLineNumber: () => 1, getFileName: () => "Source" },
  enum: { name: (s) => s.n.name, ordinal: (s) => s.n.ordinal, compareTo: (s, a) => s.n.ordinal - (a[0]?.n?.ordinal ?? 0), getDeclaringClass: (s, a, vm) => vm.mirror(s.type) },
  json: {
    put: (s, a, vm, ref) => { if (a[1] === null) s.n.delete(a[0]); else s.n.set(String(a[0]), wrapFor(ref.parameters?.[1] ?? "Ljava/lang/Object;", a[1])); return s; }, putOpt: (s, a) => { if (a[0] !== null && a[1] !== null) s.n.set(a[0], a[1]); return s; }, accumulate: (s, a) => { s.n.set(a[0], a[1]); return s; },
    has: (s, a) => s.n.has(a[0]), isNull: (s, a) => (s.n.get(a[0]) ?? null) === null, opt: (s, a) => s.n.get(a[0]) ?? null, get: (s, a, vm) => need(vm, s.n.get(a[0]), a[0]), length: (s) => s.n.size, keys: (s) => iterate([...s.n.keys()]), keySet: (s) => newSet([...s.n.keys()]), names: (s) => make("Lorg/json/JSONArray;", "jsonarray", [...s.n.keys()]), remove: (s, a) => { const v = s.n.get(a[0]) ?? null; s.n.delete(a[0]); return v; }, toString: (s, a, vm) => writeJson(vm, s, a[0]),
    ...jsonReaders((s, a) => s.n.get(a[0])),
  },
  jsonarray: { put: (s, a, vm, ref) => { vm.charge(24); const type = ref.parameters?.at(-1) ?? "Ljava/lang/Object;"; if (a.length > 1) s.n[Math.min(a[0], s.n.length)] = wrapFor(type, a[1]); else s.n.push(wrapFor(type, a[0])); return s; }, length: (s) => s.n.length, opt: (s, a) => s.n[a[0]] ?? null, get: (s, a, vm) => need(vm, s.n[a[0]], a[0]), isNull: (s, a) => (s.n[a[0]] ?? null) === null, remove: (s, a) => s.n.splice(a[0], 1)[0] ?? null, toString: (s, a, vm) => writeJson(vm, s, a[0]), ...jsonReaders((s, a) => s.n[a[0]]) },
  atomic: {
    get: (s) => s.n.value, set: (s, a) => { s.n.value = a[0]; }, lazySet: (s, a) => { s.n.value = a[0]; }, getAndSet: (s, a) => { const old = s.n.value; s.n.value = a[0]; return old; }, compareAndSet: (s, a) => { if (s.n.value !== a[0]) return false; s.n.value = a[1]; return true; }, weakCompareAndSet: (s, a) => { if (s.n.value !== a[0]) return false; s.n.value = a[1]; return true; },
    incrementAndGet: (s) => bump(s, 1), decrementAndGet: (s) => bump(s, -1), addAndGet: (s, a) => bump(s, a[0]), getAndIncrement: (s) => { const old = s.n.value; bump(s, 1); return old; }, getAndDecrement: (s) => { const old = s.n.value; bump(s, -1); return old; }, getAndAdd: (s, a) => { const old = s.n.value; bump(s, a[0]); return old; }, intValue: (s) => Number(s.n.value), longValue: (s) => BigInt(s.n.value), updateAndGet: (s, a, vm) => (s.n.value = vm.invoke(a[0], "apply", [s.n.value])),
  },
  atomics: { get: (s, a) => isRef(s.n[a[0]] ?? null), set: (s, a) => { s.n[a[0]] = a[1]; }, lazySet: (s, a) => { s.n[a[0]] = a[1]; }, length: (s) => s.n.length, compareAndSet: (s, a) => { if (isRef(s.n[a[0]]) !== a[1]) return false; s.n[a[0]] = a[2]; return true; }, getAndSet: (s, a) => { const old = s.n[a[0]]; s.n[a[0]] = a[1]; return isRef(old); }, addAndGet: (s, a) => (s.n[a[0]] += a[1]), incrementAndGet: (s, a) => (s.n[a[0]] += 1), getAndIncrement: (s, a) => s.n[a[0]]++ },
  updater: {
    get: (s, a) => slotGet(s, a[0]), set: (s, a) => slotSet(s, a[0], a[1]), lazySet: (s, a) => slotSet(s, a[0], a[1]), compareAndSet: (s, a) => { if (slotGet(s, a[0]) !== a[1]) return false; slotSet(s, a[0], a[2]); return true; }, weakCompareAndSet: (s, a) => { if (slotGet(s, a[0]) !== a[1]) return false; slotSet(s, a[0], a[2]); return true; }, getAndSet: (s, a) => { const old = slotGet(s, a[0]); slotSet(s, a[0], a[1]); return old; },
    addAndGet: (s, a) => slotBump(s, a[0], a[1]), incrementAndGet: (s, a) => slotBump(s, a[0], 1), decrementAndGet: (s, a) => slotBump(s, a[0], -1), getAndIncrement: (s, a) => { const old = slotGet(s, a[0]); slotBump(s, a[0], 1); return old; }, getAndDecrement: (s, a) => { const old = slotGet(s, a[0]); slotBump(s, a[0], -1); return old; }, getAndAdd: (s, a) => { const old = slotGet(s, a[0]); slotBump(s, a[0], a[1]); return old; },
  },
  future: { get: (s, a, vm) => (s.n.done ? s.n.value : vm.wait(() => s.n.done, a.length ? millis(a) : 60000, () => s.n.value)), join: (s, a, vm) => (s.n.done ? s.n.value : vm.wait(() => s.n.done, 60000, () => s.n.value)), isDone: (s) => s.n.done, isCancelled: (s) => Boolean(s.n.cancelled), cancel: (s) => { s.n.done = s.n.cancelled = true; return true; }, run: (s, a, vm) => { const task = s.n.task; s.n.task = null; s.n.value = task ? vm.invoke(task, vm.isInstance(task, Java("util/concurrent/Callable")) ? "call" : "run") : null; s.n.done = true; if (s.cls) vm.invoke(s, "done"); }, complete: (s, a) => { s.n.done = true; s.n.value = a[0]; return true; } },
  executor: {
    execute: (s, a, vm) => runTask(vm, a[0], null), submit: (s, a, vm) => { const own = s.cls && vm.methodNamed(s.cls, "execute", 1); if (own?.offset) { const task = make(Java("util/concurrent/FutureTask"), "future", { done: false, value: null, task: a[0] }); vm.invoke(s, "execute", [task]); return task; } const future = newFuture(); runTask(vm, a[0], future); return future; }, invokeAll: (s, a, vm) => list(items(vm, a[0]).map((t) => { const future = newFuture(); runTask(vm, t, future); return future; })),
    schedule: (s, a, vm) => { const future = newFuture(); vm.post(() => { if (!future.n.cancelled) runTask(vm, a[0], future); }, millis(a, 1)); return future; }, scheduleAtFixedRate: (s, a, vm) => repeat(vm, a), scheduleWithFixedDelay: (s, a, vm) => repeat(vm, a), shutdown: () => {}, shutdownNow: () => list(), isShutdown: () => false, isTerminated: () => false, awaitTermination: (s, a, vm) => vm.wait(() => false, Math.min(millis(a), 1000), () => true), getActiveCount: () => 0, getQueue: () => list(), getCorePoolSize: () => 2, getPoolSize: () => 2,
  },
  latch: { countDown: (s) => { s.n = Math.max(0, s.n - 1); }, getCount: (s) => BigInt(s.n), await: (s, a, vm) => vm.wait(() => s.n <= 0, a.length ? millis(a) : 60000, () => s.n <= 0), acquire: (s, a, vm) => vm.wait(() => s.n > 0, 60000, () => { s.n--; }), tryAcquire: (s) => { if (s.n <= 0) return false; s.n--; return true; }, release: (s) => { s.n++; } },
  thread: {
    start: (s, a, vm) => { if (s.n.started || vm.threads.length > 250) return; s.n.started = true; const own = s.cls && vm.methodNamed(s.cls, "run", 0); const thread = vm.spawn(s.n.name, own ? s : s.n.task, "run", [], () => { s.n.ended = true; }); thread.mirror = s; if (!own && !s.n.task) s.n.ended = true; },
    run: (s, a, vm) => { if (s.n.task) vm.invoke(s.n.task, "run"); }, join: (s, a, vm) => vm.wait(() => s.n.ended || !s.n.started, a.length && Number(a[0]) ? Number(a[0]) : 60000), isAlive: (s) => Boolean(s.n.started && !s.n.ended), interrupt: (s) => { s.n.interrupted = true; }, isInterrupted: () => false, setName: (s, a) => { s.n.name = a[0]; }, getName: (s) => s.n.name ?? "Thread-1", setDaemon: () => {}, isDaemon: () => false, setPriority: () => {}, getPriority: () => 5, getId: (s, a, vm) => BigInt(s.n.name === "main" ? 2 : hash(vm, s)), getContextClassLoader: (s, a, vm) => vm.world.loader, setContextClassLoader: () => {}, getStackTrace: (s, a, vm) => new JArray("[Ljava/lang/StackTraceElement;", vm.trace().map((t) => make(Java("lang/StackTraceElement"), "trace", t))), setUncaughtExceptionHandler: () => {}, getUncaughtExceptionHandler: () => null, getThreadGroup: () => null, getLooper: (s, a, vm) => vm.world.looper(false), quit: () => true, quitSafely: () => true, getState: () => null,
  },
  local: { get: (s, a, vm) => { const key = vm.current; if (!s.n.has(key)) s.n.set(key, s.cls ? vm.invoke(s, "initialValue") : s.initial ? vm.invoke(s.initial, "get") : null); return s.n.get(key); }, set: (s, a, vm) => { s.n.set(vm.current, a[0]); }, remove: (s, a, vm) => { s.n.delete(vm.current); }, initialValue: () => null },
  reference: { get: (s) => s.n, clear: (s) => { s.n = null; }, enqueue: () => false, refersTo: (s, a) => s.n === a[0] },
  buffer: {
    get: (s, a, vm, ref) => { const { n } = s; if (!a.length) return n.data[n.at++]; if (ref.parameters?.[0] === "I" || typeof a[0] === "number") return n.data[a[0]]; const size = a[2] ?? a[0].data.length; if (n.at + size > n.limit) throw vm.error("Ljava/nio/BufferUnderflowException;"); unsigned(a[0]).set(n.data.subarray(n.at, n.at + size), a[1] ?? 0); n.at += size; return s; },
    put: (s, a) => { const { n } = s; if (a[0] instanceof JArray) { const part = unsigned(a[0]).subarray(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length)); n.data.set(part.subarray(0, n.data.length - n.at), n.at); n.at += part.length; } else if (a[0]?.kind === "buffer") { const part = a[0].n.data.subarray(a[0].n.at, a[0].n.limit); n.data.set(part.subarray(0, n.data.length - n.at), n.at); n.at += part.length; a[0].n.at = a[0].n.limit; } else if (a.length > 1) n.data[a[0]] = a[1]; else n.data[n.at++] = a[0]; return s; },
    array: (s, a, vm) => { const array = new JArray("[B", new Int8Array(s.n.data.buffer, s.n.data.byteOffset, s.n.data.length)); return array; }, hasArray: () => true, arrayOffset: () => 0, remaining: (s) => s.n.limit - s.n.at, hasRemaining: (s) => s.n.at < s.n.limit, position: (s, a) => { if (!a.length) return s.n.at; s.n.at = a[0]; return s; }, limit: (s, a) => { if (!a.length) return s.n.limit; s.n.limit = a[0]; return s; }, capacity: (s) => s.n.data.length, flip: (s) => { s.n.limit = s.n.at; s.n.at = 0; return s; }, rewind: (s) => { s.n.at = 0; return s; }, clear: (s) => { s.n.at = 0; s.n.limit = s.n.data.length; return s; }, order: (s, a) => { if (a.length) s.n.little = a[0]?.n === "little"; return s; }, duplicate: (s) => make(s.type, "buffer", { ...s.n }), slice: (s) => make(s.type, "buffer", { ...s.n, data: s.n.data.subarray(s.n.at, s.n.limit), at: 0, limit: s.n.limit - s.n.at }), asReadOnlyBuffer: (s) => s,
    getInt: (s, a, vm) => bufferNumber(vm, s, a, 4, "getInt32"), getShort: (s, a, vm) => bufferNumber(vm, s, a, 2, "getInt16"), getLong: (s, a, vm) => bufferNumber(vm, s, a, 8, "getBigInt64"), putInt: (s, a, vm) => bufferPut(vm, s, a, 4, "setInt32"), putShort: (s, a, vm) => bufferPut(vm, s, a, 2, "setInt16"), putLong: (s, a, vm) => bufferPut(vm, s, a, 8, "setBigInt64"),
  },
  big: { toString: (s, a) => s.n.toString(a[0] ?? 10), intValue: (s) => Number(BigInt.asIntN(32, s.n)), longValue: (s) => BigInt.asIntN(64, s.n), signum: (s) => (s.n > 0n ? 1 : s.n < 0n ? -1 : 0), add: (s, a) => big(s.n + a[0].n), subtract: (s, a) => big(s.n - a[0].n), multiply: (s, a) => big(s.n * a[0].n), mod: (s, a, vm) => { if (a[0].n <= 0n) throw vm.error(Java("lang/ArithmeticException")); return big(((s.n % a[0].n) + a[0].n) % a[0].n); }, compareTo: (s, a) => (s.n < a[0].n ? -1 : s.n > a[0].n ? 1 : 0), modPow: (s, a, vm) => { let [base, exp, mod] = [s.n, a[0].n, a[1].n]; if (mod <= 0n || exp < 0n || mod.toString(2).length > 4200) return big(0n); let out = 1n; base %= mod; for (; exp > 0n; exp >>= 1n) { if (exp & 1n) out = (out * base) % mod; base = (base * base) % mod; } return big(out); }, bitLength: (s) => s.n.toString(2).length, toByteArray: (s, a, vm) => { let text = (s.n < 0n ? -s.n : s.n).toString(16); if (text.length % 2) text = `0${text}`; if (parseInt(text.slice(0, 2), 16) > 127) text = `00${text}`; return vm.bytes(Uint8Array.from(text.match(/../g), (h) => parseInt(h, 16))); } },
  pattern: { matcher: (s, a, vm) => make(Java("util/regex/Matcher"), "matcher", { source: s, text: limited(show(vm, a[0])), at: 0, match: null }), pattern: (s) => s.n.source, toString: (s) => s.n.source, split: (s, a) => splitText(s.n.regex, limited(a[0]), a[1] ?? 0), flags: (s) => s.n.flags },
  matcher: {
    find: (s, a) => { if (a.length) s.n.at = a[0]; if (s.n.at > s.n.text.length) return false; const r = new RegExp(s.n.source.n.regex.source, `${s.n.source.n.regex.flags.replace("g", "")}g`); r.lastIndex = s.n.at; s.n.match = r.exec(s.n.text); if (s.n.match) s.n.at = s.n.match.index + (s.n.match[0].length || 1); return Boolean(s.n.match); },
    matches: (s) => { const m = s.n.source.n.regex.exec(s.n.text); const whole = new RegExp(`^(?:${s.n.source.n.regex.source})$`, s.n.source.n.regex.flags.replace("m", "")); s.n.match = m ? whole.exec(s.n.text) : null; return Boolean(s.n.match); }, lookingAt: (s) => { s.n.match = new RegExp(`^(?:${s.n.source.n.regex.source})`, s.n.source.n.regex.flags).exec(s.n.text); return Boolean(s.n.match); },
    group: (s, a, vm) => { if (!s.n.match) throw vm.error(Java("lang/IllegalStateException"), "No match found"); return typeof a[0] === "string" ? (new Map(Object.entries(s.n.match.groups ?? {})).get(a[0]) ?? null) : s.n.match[a[0] ?? 0] ?? null; }, groupCount: (s) => new RegExp(`${s.n.source.n.regex.source}|`).exec("").length - 1, start: (s) => s.n.match?.index ?? -1, end: (s) => (s.n.match ? s.n.match.index + s.n.match[0].length : -1), reset: (s, a, vm) => { s.n.at = 0; s.n.match = null; if (a.length) s.n.text = limited(show(vm, a[0])); return s; }, hitEnd: (s) => s.n.at >= s.n.text.length,
    replaceAll: (s, a) => s.n.text.replace(new RegExp(s.n.source.n.regex.source, `${s.n.source.n.regex.flags}g`), literal(a[0])), replaceFirst: (s, a) => s.n.text.replace(s.n.source.n.regex, literal(a[0])),
  },
  date: { getTime: (s) => BigInt(Math.trunc(s.n)), setTime: (s, a) => { s.n = Number(a[0]); }, before: (s, a) => s.n < a[0].n, after: (s, a) => s.n > a[0].n, compareTo: (s, a) => Math.sign(s.n - a[0].n), toString: (s) => formatDate("EEE MMM dd HH:mm:ss zzz yyyy", s.n), getTimeInMillis: (s) => BigInt(Math.trunc(s.n)), setTimeInMillis: (s, a) => { s.n = Number(a[0]); }, get: (s, a) => { const d = calendar(s.n); return { 1: d.getUTCFullYear(), 2: d.getUTCMonth(), 5: d.getUTCDate(), 7: d.getUTCDay() + 1, 9: d.getUTCHours() < 12 ? 0 : 1, 10: d.getUTCHours() % 12, 11: d.getUTCHours(), 12: d.getUTCMinutes(), 13: d.getUTCSeconds(), 14: d.getUTCMilliseconds() }[Number(a[0])] ?? 0; }, add: (s, a) => { s.n += ({ 5: 864e5, 6: 864e5, 10: 36e5, 11: 36e5, 12: 6e4, 13: 1e3, 14: 1, 1: 31536e6, 2: 2592e6 }[Number(a[0])] ?? 0) * a[1]; }, set: () => {}, getTimeZone: () => new JObject(Java("util/TimeZone")) },
  dateformat: { format: (s, a) => formatDate(s.n, a[0]?.kind === "date" ? a[0].n : Number(a[0]?.n ?? a[0] ?? 0)), parse: (s, a, vm) => { const ms = Date.parse(a[0]); return make(Java("util/Date"), "date", Number.isNaN(ms) ? vm.now : ms); }, setTimeZone: () => {} },
  random: { nextInt: (s, a, vm) => { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; const v = s.n >>> 1; return a.length > 1 ? a[0] + (v % Math.max(1, a[1] - a[0])) : a.length ? v % Math.max(1, a[0]) : s.n | 0; }, nextLong: (s) => { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; return BigInt(s.n) * 2654435761n; }, nextDouble: (s) => { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; return s.n / 2 ** 32; }, nextFloat: (s) => { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; return s.n / 2 ** 32; }, nextBoolean: (s) => { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; return s.n & 65536; }, nextBytes: (s, a) => { for (let i = 0; i < a[0].data.length; i++) { s.n = (Math.imul(s.n, 1103515245) + 12345) >>> 0; a[0].data[i] = s.n >>> 16; } }, setSeed: () => {} },
  digest: { update: (s, a) => { s.n.parts.push(typeof a[0] === "number" ? Uint8Array.of(a[0]) : a[0]?.kind === "buffer" ? a[0].n.data.slice(a[0].n.at, a[0].n.limit) : unsigned(a[0]).slice(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))); }, digest: (s, a, vm) => { if (a.length) s.n.parts.push(unsigned(a[0]).slice()); const all = concat(s.n.parts); s.n.parts = []; vm.charge(all.length); return vm.bytes(digest(s.n.name, all)); }, reset: (s) => { s.n.parts = []; }, getAlgorithm: (s) => s.n.name, getDigestLength: (s) => digest(s.n.name, new Uint8Array()).length },
  mac: { init: (s, a) => { s.n.key = a[0]?.n?.key ?? new Uint8Array(); }, update: (s, a) => { s.n.parts.push(typeof a[0] === "number" ? Uint8Array.of(a[0]) : unsigned(a[0]).slice()); }, doFinal: (s, a, vm) => { if (a.length) s.n.parts.push(unsigned(a[0]).slice()); const all = concat(s.n.parts); s.n.parts = []; return vm.bytes(hmac(s.n.name, s.n.key, all)); }, getMacLength: (s) => hmac(s.n.name, new Uint8Array(1), new Uint8Array()).length },
  cipher: { init: (s, a, vm) => { s.n.encrypting = (a[0] & 1) === 1; s.n.key = a[1]?.n?.key ?? new Uint8Array(); s.n.iv = a.find((v) => v?.kind === "iv")?.n ?? (s.n.encrypting && !/ECB/i.test(s.n.name) && s.n.name.includes("/") ? digest("MD5", s.n.key).slice(0, /GCM/i.test(s.n.name) ? 12 : 16) : null); s.n.parts = []; }, update: (s, a, vm) => { s.n.parts.push(unsigned(a[0]).slice(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))); return vm.newArray("[B", 0); }, updateAAD: () => {}, doFinal: (s, a, vm) => { if (a[0]) s.n.parts.push(unsigned(a[0]).slice(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))); return vm.bytes(runCipher(vm, s)); }, getIV: (s, a, vm) => (s.n.iv ? vm.bytes(s.n.iv) : null), getBlockSize: () => 16, getOutputSize: (s, a) => a[0] + 16, getParameters: () => null, getAlgorithm: (s) => s.n.name },
  key: { getEncoded: (s, a, vm) => vm.bytes(s.n.key), getAlgorithm: (s) => s.n.name, getFormat: () => "RAW" },
  charset: { name: (s) => s.n, displayName: (s) => s.n, encode: (s, a) => newBuffer(encode(show(null, a[0]), s.n)), decode: (s, a) => make(Java("nio/CharBuffer"), "text", { value: decode(a[0].n.data.subarray(a[0].n.at, a[0].n.limit), s.n) }) },
  locale: { getLanguage: (s) => placeName(s.n).language, getCountry: (s) => placeName(s.n).country, getDisplayLanguage: (s) => placeName(s.n).languageName, getDisplayCountry: (s) => placeName(s.n).countryName, getISO3Country: (s) => placeName(s.n).longCountry, getISO3Language: (s) => placeName(s.n).longLanguage, toLanguageTag: (s) => placeName(s.n).tag, getDisplayName: (s) => { const { languageName, countryName } = placeName(s.n); return countryName ? `${languageName} (${countryName})` : languageName; }, getVariant: () => "", getScript: (s) => placeName(s.n).script },
  unit: { toMillis: (s, a) => BigInt(Math.trunc(Number(a[0]) * s.n)), toSeconds: (s, a) => BigInt(Math.trunc((Number(a[0]) * s.n) / 1000)), toNanos: (s, a) => BigInt(Math.trunc(Number(a[0]) * s.n * 1e6)), toMicros: (s, a) => BigInt(Math.trunc(Number(a[0]) * s.n * 1e3)), toMinutes: (s, a) => BigInt(Math.trunc((Number(a[0]) * s.n) / 6e4)), sleep: (s, a, vm) => vm.wait(() => false, Number(a[0]) * s.n) },
  optional: { isPresent: (s) => s.n !== null, isEmpty: (s) => s.n === null, get: (s) => s.n, orElse: (s, a) => s.n ?? a[0], ifPresent: (s, a, vm) => { if (s.n !== null) vm.invoke(a[0], "accept", [s.n]); }, map: (s, a, vm) => make(s.type, "optional", s.n === null ? null : vm.invoke(a[0], "apply", [s.n])) },
}).map(([kind, table]) => [kind, new Map(Object.entries(table))]));

function at(vm, text, index) { if (!(index >= 0 && index < text.length)) throw vm.error(Java("lang/StringIndexOutOfBoundsException"), `index=${index} length=${text.length}`); return text.charCodeAt(index); }
function number32(vm, s, size) { if (s.n.at + size > s.n.data.length) throw vm.error(Java("io/EOFException")); let v = 0; for (let i = 0; i < size; i++) v = (v << 8) | s.n.data[s.n.at++]; return v; }
function miss(vm, name) { throw vm.error(Java("lang/NoSuchMethodException"), name); }
function need(vm, value, name) { if (value === undefined || value === null) throw vm.error("Lorg/json/JSONException;", `No value for ${name}`); return value; }
function methodsOf(vm, type, up) {
  const found = [], names = new Set();
  let base = vm.find(type) ? null : type;
  for (let c = vm.find(type); c; c = up ? c.parent : null) { for (const m of c.methods.values()) if (!m.name.startsWith("<")) { names.add(m.name); found.push(methodObject(type, m.name, m.proto.parameters, m)); } if (up) base = c.base; }
  if (base) for (const name of vm.world.knownMethods?.(base) ?? []) if (!names.has(name)) { for (let count = 0; count < 5; count++) { const known = methodObject(base, name, Array(count).fill("Ljava/lang/Object;")); known.n.loose = true; found.push(known); } }
  return new JArray("[Ljava/lang/reflect/Method;", found); }
function fieldObject(vm, type, name) { const found = findSlot(vm.find(type), name); if (!found && vm.find(type)) throw vm.error(Java("lang/NoSuchFieldException"), name); return make(Java("lang/reflect/Field"), "field", { owner: type, name, slot: found?.slot ?? name, type: found?.type ?? "Ljava/lang/Object;", cls: found?.cls ?? null }); }
function readReflected(vm, { owner, name, slot, type, cls }, object) {
  if (!cls) return object instanceof JObject ? object.get(name) ?? vm.world.instanceField(vm, object, { owner, name, type }) : vm.world.staticField(vm, { owner, name, type });
  vm.initialize(cls);
  const value = cls.statics.has(slot) ? cls.statics.get(slot) : object?.fields?.get(slot);
  return wrapFor(type, vm.fromRaw(type, value ?? (type === "J" || type === "D" ? 0n : 0)));
}
function writeReflected(vm, { name, slot, type, cls }, object, value) { const next = vm.toRaw(type, unwrap(type, value)); if (!cls) object?.set?.(name, value); else if (cls.statics.has(slot)) cls.statics.set(slot, next); else object?.set?.(slot, next); }
function jsonReaders(read) {
  const text = (v, vm) => (v === null || v === undefined ? null : show(vm, v));
  const real = (v) => { const n = v?.kind === "box" ? Number(v.n) : typeof v === "string" ? Number(v) : NaN; return Number.isNaN(n) ? null : n; };
  const truth = (v) => (v?.kind === "box" ? Boolean(v.n) : v === "true" ? true : v === "false" ? false : null);
  const strict = (convert) => (s, a, vm) => need(vm, convert(read(s, a), vm), a[0]);
  const loose = (convert, other) => (s, a, vm) => convert(read(s, a), vm) ?? a[1] ?? other;
  const nested = (kind) => (v) => (v?.kind === kind ? v : null);
  return { getString: strict(text), optString: loose(text, ""), getInt: strict(real), optInt: loose(real, 0), getLong: strict(real), optLong: loose(real, 0), getDouble: strict(real), optDouble: loose(real, NaN), getBoolean: strict(truth), optBoolean: loose(truth, false), getJSONObject: strict(nested("json")), optJSONObject: loose(nested("json"), null), getJSONArray: strict(nested("jsonarray")), optJSONArray: loose(nested("jsonarray"), null) };
}
function bump(s, by) { s.n.value = typeof s.n.value === "bigint" ? BigInt.asIntN(64, s.n.value + BigInt(by)) : (s.n.value + by) | 0; return s.n.value; }
const slotOf = (s, object) => { const found = findSlot(object.cls, s.n.name); return found ?? { slot: s.n.name, type: "Ljava/lang/Object;" }; };
const slotGet = (s, object) => { const { slot, type } = slotOf(s, object); const value = object.fields?.get(slot); return type === "J" ? value ?? 0n : type === "I" ? value ?? 0 : isRef(value ?? null); };
const slotSet = (s, object, value) => { object.set(slotOf(s, object).slot, value ?? 0); };
const slotBump = (s, object, by) => { const old = slotGet(s, object); const next = typeof old === "bigint" ? BigInt.asIntN(64, old + BigInt(by)) : (old + by) | 0; slotSet(s, object, next); return next; };
const big = (n) => make(Java("math/BigInteger"), "big", n);
export const newBuffer = (data) => make(Java("nio/ByteBuffer"), "buffer", { data, at: 0, limit: data.length, little: false });
function room(vm, s, from, size, name) { if (!(from >= 0 && from + size <= s.n.data.length)) throw vm.error(Java(`nio/${name}Exception`)); }
function bufferNumber(vm, s, a, size, method) { const { data, little } = s.n; const from = a.length ? a[0] : s.n.at; room(vm, s, from, size, "BufferUnderflow"); if (!a.length) s.n.at += size; return new DataView(data.buffer, data.byteOffset, data.length)[method](from, little); }
function bufferPut(vm, s, a, size, method) { const { data, little } = s.n; const from = a.length > 1 ? a[0] : s.n.at; room(vm, s, from, size, "BufferOverflow"); if (a.length < 2) s.n.at += size; new DataView(data.buffer, data.byteOffset, data.length)[method](from, a.at(-1), little); return s; }
const concat = (parts) => { if (parts.length === 1) return parts[0]; const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
export { concat };
function repeat(vm, a) { const future = newFuture(); const unit = a[3]?.n ?? 1; vm.post(() => { if (!future.n.cancelled) runTask(vm, a[0], null); }, Number(a[1]) * unit, Math.max(1, Number(a[2]) * unit)); return future; }
export function splitText(pattern, text, limit) {
  const parts = [];
  const r = new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`);
  let from = 0;
  for (let m; (limit <= 0 || parts.length < limit - 1) && (m = r.exec(text));) {
    if (!m[0].length) { r.lastIndex++; if (m.index === 0 || m.index >= text.length) continue; }
    else if (m.index + m[0].length === 0) continue;
    parts.push(text.slice(from, m.index));
    from = m.index + m[0].length;
  }
  parts.push(text.slice(from));
  if (limit === 0) while (parts.length > 1 && parts.at(-1) === "") parts.pop();
  return texts(parts);
}
const unescaped = (text) => text.replace(/\\(?:u([0-9a-fA-F]{4})|([\s\S]))/g, (_, code, letter) => (code ? String.fromCharCode(parseInt(code, 16)) : { n: "\n", t: "\t", r: "\r", f: "\f" }[letter] ?? letter));
function propertyLines(text) {
  const lines = text.replace(/(?<!\\)((?:\\\\)*)\\(?:\r\n|\r|\n)[ \t]*/g, "$1").split(/\r\n|\r|\n/);
  return lines.map((line) => line.match(/^[ \t\f]*((?:\\[\s\S]|[^\\=:\s#!])(?:\\[\s\S]|[^\\=:\s])*)[ \t\f]*[=:]?[ \t\f]*([\s\S]*)$/)).filter(Boolean).map((m) => [unescaped(m[1]), unescaped(m[2])]);
}
function runCipher(vm, s) {
  const input = concat(s.n.parts);
  s.n.parts = [];
  vm.charge(input.length);
  if (input.length > 24 * 1024 * 1024) throw vm.error(Java("lang/OutOfMemoryError"));
  const output = cipher(s.n.name, s.n.encrypting, s.n.key, s.n.iv, input);
  if (!output) throw vm.error("Ljavax/crypto/BadPaddingException;", "pad block corrupted");
  vm.world.transformed(input, output, s.n.encrypting);
  return output;
}

const text = (method) => (s, a) => method(s, a);
export const define = (table, types, methods) => { for (const type of [types].flat()) for (const [name, run] of Object.entries(methods)) table.set(`${type}.${name}`, run); };
export const init = (kind, value) => (s, a, vm, ref) => { s.kind = kind; s.n = value(a, vm, ref, s); };
const U = (name) => Java(`util/${name}`);

export function javaCalls() {
  const H = new Map();
  define(H, Java("lang/Object"), {
    "<init>": () => {}, hashCode: (s, a, vm) => hash(vm, s), equals: (s, a, vm) => same(vm, s, a[0]), toString: (s, a, vm) => (typeof s === "string" ? s : s instanceof JArray ? show(vm, s) : native(vm, s)), getClass: (s, a, vm) => vm.mirror(typeof s === "string" ? Java("lang/String") : s?.type ?? Java("lang/Object")),
    wait: (s, a, vm) => { const ticket = { woken: false }; (s.waiters ??= []).push(ticket); return vm.wait(() => ticket.woken, Number(a[0]) || 60000); }, notify: (s) => { const t = s.waiters?.shift(); if (t) t.woken = true; }, notifyAll: (s) => { for (const t of s.waiters ?? []) t.woken = true; s.waiters = []; },
    clone: (s, a, vm) => { if (s instanceof JArray) { vm.charge(s.data.length * 8); return new JArray(s.type, s.data.slice()); } const c = new JObject(s.type, s.cls); c.kind = s.kind; c.n = s.n; c.fields = s.fields && new Map(s.fields); return c; }, finalize: () => {},
  });
  define(H, Java("lang/String"), {
    "<init>": () => {}, length: (s) => s.length, charAt: (s, a, vm) => at(vm, s, a[0]), codePointAt: (s, a) => s.codePointAt(a[0]) ?? 0, isEmpty: (s) => !s.length, isBlank: (s) => !s.trim(), equals: (s, a) => s === a[0], hashCode: (s, a, vm) => hash(vm, s), toString: (s) => s, contentEquals: (s, a, vm) => s === show(vm, a[0]), equalsIgnoreCase: (s, a) => typeof a[0] === "string" && s.toLowerCase() === a[0].toLowerCase(), compareTo: (s, a) => (s < a[0] ? -1 : s > a[0] ? 1 : 0), compareToIgnoreCase: (s, a) => { const [x, y] = [s.toLowerCase(), a[0].toLowerCase()]; return x < y ? -1 : x > y ? 1 : 0; },
    indexOf: (s, a) => s.indexOf(typeof a[0] === "number" ? String.fromCodePoint(a[0]) : a[0], a[1]), lastIndexOf: (s, a) => s.lastIndexOf(typeof a[0] === "number" ? String.fromCodePoint(a[0]) : a[0], a[1]), contains: (s, a, vm) => s.includes(show(vm, a[0])), startsWith: (s, a) => s.startsWith(a[0], a[1]), endsWith: (s, a) => s.endsWith(a[0]),
    substring: (s, a, vm) => { const end = a[1] ?? s.length; if (a[0] < 0 || end > s.length || a[0] > end) throw vm.error(Java("lang/StringIndexOutOfBoundsException"), `begin ${a[0]}, end ${end}, length ${s.length}`); return s.slice(a[0], end); }, subSequence: (s, a) => s.slice(a[0], a[1]), trim: (s) => s.trim(), strip: (s) => s.trim(), toLowerCase: (s) => s.toLowerCase(), toUpperCase: (s) => s.toUpperCase(), concat: (s, a) => s + a[0], intern: (s) => s, repeat: (s, a, vm) => { if (s.length * a[0] > MAX_TEXT) throw vm.error(Java("lang/OutOfMemoryError")); return s.repeat(a[0]); },
    replace: (s, a, vm, ref) => { const [from, to] = ref.parameters?.[0] === "C" ? a.map((c) => String.fromCharCode(c)) : a.map((v) => show(vm, v)); const out = s.split(from).join(to); vm.charge(out.length); return out; }, replaceAll: (s, a, vm) => { vm.charge(s.length); return limited(s).replace(regex(vm, a[0], 0, "g"), literal(a[1])); }, replaceFirst: (s, a, vm) => limited(s).replace(regex(vm, a[0]), literal(a[1])), matches: (s, a, vm) => new RegExp(`^(?:${regex(vm, a[0]).source})$`, regex(vm, a[0]).flags).test(limited(s)), split: (s, a, vm) => splitText(regex(vm, a[0]), limited(s), a[1] ?? 0),
    toCharArray: (s, a, vm) => { const array = vm.newArray("[C", s.length); for (let i = 0; i < s.length; i++) array.data[i] = s.charCodeAt(i); return array; }, regionMatches: (s, a) => { const fold = a.length > 4; const [from, other, start, size] = fold ? a.slice(1) : a; if (from < 0 || start < 0 || from + size > s.length || start + size > other.length) return false; const [x, y] = [s.slice(from, from + size), other.slice(start, start + size)]; return x === y || fold && x.toLowerCase() === y.toLowerCase(); }, codePointCount: (s, a) => [...s.slice(a[0], a[1])].length, offsetByCodePoints: (s, a) => a[0] + a[1], stripLeading: (s) => s.trimStart(), stripTrailing: (s) => s.trimEnd(), lines: (s) => stream(s.split(/\r?\n/)), codePointBefore: (s, a) => s.charCodeAt(a[0] - 1) || 0, getChars: (s, a) => { for (let i = a[0]; i < a[1]; i++) a[2].data[a[3] + i - a[0]] = s.charCodeAt(i); }, getBytes: (s, a, vm) => vm.bytes(encode(s, a[0]?.n ?? a[0] ?? "utf-8")), chars: (s) => list([...s].map((c) => box("I", c.charCodeAt(0)))),
    valueOf: (s, a, vm, ref) => { const type = ref.parameters?.[0]; return type === "[C" ? charsToText(a) : showAs(vm, type, a[0]); }, copyValueOf: (s, a) => charsToText(a), format: (s, a, vm) => format(vm, a[0]?.kind === "locale" || a[0] === null ? a[1] : a[0], items(vm, a.at(-1))), join: (s, a, vm) => items(vm, a[1]).map((v) => show(vm, v)).join(show(vm, a[0])),
  });
  define(H, Java("lang/CharSequence"), { length: (s, a, vm) => show(vm, s).length, charAt: (s, a, vm) => at(vm, show(vm, s), a[0]), toString: (s, a, vm) => show(vm, s), subSequence: (s, a, vm) => show(vm, s).slice(a[0], a[1]) });
  define(H, [Java("lang/StringBuilder"), Java("lang/StringBuffer"), Java("io/StringWriter"), "Landroid/text/SpannableStringBuilder;", "Landroid/text/SpannableString;"], { "<init>": init("text", (a, vm) => ({ value: typeof a[0] === "string" || a[0] instanceof JObject ? show(vm, a[0]) : "" })) });
  define(H, [U("ArrayList"), U("LinkedList"), U("Vector"), U("Stack"), U("ArrayDeque"), U("concurrent/CopyOnWriteArrayList"), U("concurrent/ConcurrentLinkedQueue"), U("concurrent/ConcurrentLinkedDeque"), U("concurrent/LinkedBlockingQueue"), U("concurrent/ArrayBlockingQueue"), U("concurrent/LinkedBlockingDeque"), U("concurrent/PriorityBlockingQueue"), U("concurrent/SynchronousQueue"), U("concurrent/DelayQueue"), U("PriorityQueue"), U("AbstractList")], { "<init>": init("list", (a, vm) => (a[0] instanceof JObject ? items(vm, a[0]) : [])) });
  define(H, [U("HashMap"), U("LinkedHashMap"), U("TreeMap"), U("Hashtable"), U("WeakHashMap"), U("IdentityHashMap"), U("EnumMap"), U("Properties"), U("concurrent/ConcurrentHashMap"), U("concurrent/ConcurrentSkipListMap"), "Landroid/util/ArrayMap;", "Landroidx/collection/ArrayMap;"], { "<init>": (s, a, vm) => { s.kind = "map"; s.n = new Map(); if (a[0]?.kind === "map") for (const [k, v] of entries(vm, a[0])) mapPut(vm, s, k, v); else if (a[0] instanceof JObject && a[0].kind !== "class") s.comparator = a[0]; } });
  define(H, U("Properties"), { getProperty: (s, a, vm) => mapGet(vm, s, a[0]) ?? a[1] ?? null, setProperty: (s, a, vm) => mapPut(vm, s, a[0], a[1]), load: (s, a, vm) => { for (const [key, value] of propertyLines(decode(readAll(vm, a[0]), "latin1"))) mapPut(vm, s, key, value); } });
  define(H, [U("HashSet"), U("LinkedHashSet"), U("TreeSet"), U("concurrent/CopyOnWriteArraySet"), U("concurrent/ConcurrentSkipListSet"), "Landroid/util/ArraySet;", "Landroidx/collection/ArraySet;"], { "<init>": (s, a, vm) => { s.kind = "set"; s.n = new Map(); if (a[0] instanceof JObject) for (const v of items(vm, a[0])) addValue(vm, s, v); } });
  define(H, U("concurrent/ConcurrentHashMap"), { newKeySet: () => newSet([]) });
  define(H, [U("AbstractMap$SimpleEntry"), U("AbstractMap$SimpleImmutableEntry")], { "<init>": init("entry", (a) => ({ k: a[0], v: a[1] })) });
  define(H, [U("List"), U("Set")], { of: (s, a, vm, ref) => { const values = a.length === 1 && a[0] instanceof JArray ? items(vm, a[0]) : a; const out = ref.owner === U("Set") ? make(U("HashSet"), "set", new Map()) : list(); for (const v of values) addValue(vm, out, v); return out; }, copyOf: (s, a, vm, ref) => { const out = ref.owner === U("Set") ? make(U("HashSet"), "set", new Map()) : list(); for (const v of items(vm, a[0])) addValue(vm, out, v); return out; } });
  define(H, "Ljava/security/AccessController;", { doPrivileged: (s, a, vm) => vm.invoke(a[0], "run", []), getContext: () => new JObject("Ljava/security/AccessControlContext;"), checkPermission: () => {} });
  define(H, ["Landroid/util/Pair;", "Landroidx/core/util/Pair;"], { "<init>": (s, a) => { s.kind = "pair"; s.n = a; s.set("first", a[0]); s.set("second", a[1]); }, create: (s, a, vm, ref) => { const pair = make(ref.owner, "pair", a); pair.set("first", a[0]); pair.set("second", a[1]); return pair; } });
  KINDS.set("pair", new Map(Object.entries({ equals: (s, a, vm) => a[0]?.kind === "pair" && show(vm, s.n[0]) === show(vm, a[0].n[0]) && show(vm, s.n[1]) === show(vm, a[0].n[1]), toString: (s, a, vm) => `Pair{${show(vm, s.n[0])} ${show(vm, s.n[1])}}` })));
  define(H, U("Collections"), { emptyList: () => list(), emptyMap: () => newMap(), emptySet: () => newSet([]), emptyIterator: () => iterate([]), singletonList: (s, a) => list([a[0]]), singleton: (s, a, vm) => { const out = make(U("HashSet"), "set", new Map()); addValue(vm, out, a[0]); return out; }, singletonMap: (s, a, vm) => { const m = newMap(); mapPut(vm, m, a[0], a[1]); return m; }, sort: (s, a, vm) => { if (a[0]?.kind === "list") a[0].n.sort((x, y) => compare(vm, isRef(x), isRef(y), a[1])); }, reverse: (s, a) => { a[0]?.n?.reverse?.(); }, shuffle: () => {}, addAll: (s, a, vm) => { for (const v of items(vm, a[1])) vm.invoke(a[0], "add", [v]); return true; }, enumeration: (s, a, vm) => iterate(items(vm, a[0])), list: (s, a, vm) => list(items(vm, a[0])), max: (s, a, vm) => items(vm, a[0]).reduce((x, y) => (compare(vm, x, y, a[1]) >= 0 ? x : y)), min: (s, a, vm) => items(vm, a[0]).reduce((x, y) => (compare(vm, x, y, a[1]) <= 0 ? x : y)), swap: (s, a) => { const l = a[0].n; [l[a[1]], l[a[2]]] = [l[a[2]], l[a[1]]]; }, reverseOrder: () => null, newSetFromMap: () => newSet([]), nCopies: (s, a) => list(new Array(Math.min(a[0], 1e6)).fill(a[1])),
    ...Object.fromEntries(["List", "Map", "Set", "Collection", "SortedMap", "SortedSet"].flatMap((n) => [`unmodifiable${n}`, `synchronized${n}`]).map((n) => [n, (s, a) => a[0]])) });
  define(H, U("Arrays"), {
    asList: (s, a, vm) => list(items(vm, a[0])), copyOf: (s, a, vm) => copyRange(vm, a[0], 0, a[1]), copyOfRange: (s, a, vm) => copyRange(vm, a[0], a[1], a[2]), fill: (s, a, vm, ref) => { if (!a[0]) throw vm.error(Java("lang/NullPointerException")); const value = vm.toRaw(ref.parameters.at(-1), a.at(-1)); if (a.length > 2) a[0].data.fill(value, a[1], a[2]); else a[0].data.fill(value); }, equals: (s, a, vm) => a[0] === a[1] || Boolean(a[0] && a[1]) && a[0].data.length === a[1].data.length && a[0].data.every((v, i) => v === a[1].data[i] || same(vm, isRef(v), isRef(a[1].data[i]))),
    hashCode: (s, a, vm) => (a[0] ? [...a[0].data].reduce((h, v) => (Math.imul(h, 31) + (typeof v === "number" ? v : typeof v === "bigint" ? Number(BigInt.asIntN(32, v ^ (v >> 32n))) : hash(vm, v))) | 0, 1) : 0), deepHashCode: (s, a, vm) => items(vm, a[0]).reduce((h, v) => (Math.imul(h, 31) + hash(vm, v)) | 0, 1), toString: (s, a, vm) => (a[0] ? `[${[...a[0].data].slice(0, 100000).map((v) => (typeof v === "number" ? String(v) : show(vm, v))).join(", ")}]` : "null"), deepToString: (s, a, vm) => `[${items(vm, a[0]).map((v) => show(vm, v)).join(", ")}]`,
    sort: (s, a, vm) => { if (!a[0]) return; if (a[0].data.BYTES_PER_ELEMENT) { if (a.length > 2) a[0].data.subarray(a[1], a[2]).sort(); else a[0].data.sort(); } else { const { data } = a[0], [from, to] = typeof a[1] === "number" ? [a[1], a[2]] : [0, data.length], by = a.at(-1) instanceof JObject && a.length !== 3 ? a.at(-1) : null; data.slice(from, to).sort((x, y) => compare(vm, isRef(x), isRef(y), by)).forEach((value, i) => { data[from + i] = value; }); } }, binarySearch: (s, a) => { const { data } = a[0]; const want = a.at(-1); let low = 0, high = data.length - 1; while (low <= high) { const mid = (low + high) >> 1; if (data[mid] < want) low = mid + 1; else if (data[mid] > want) high = mid - 1; else return mid; } return -low - 1; }, stream: (s, a, vm) => stream(items(vm, a[0])),
  });
  define(H, U("Objects"), { equals: (s, a, vm) => same(vm, a[0], a[1]) || a[0] === a[1], hashCode: (s, a, vm) => hash(vm, a[0]), hash: (s, a, vm) => items(vm, a[0]).reduce((h, v) => (Math.imul(h, 31) + hash(vm, v)) | 0, 1), requireNonNull: (s, a, vm) => { if (a[0] === null) throw vm.error(Java("lang/NullPointerException"), typeof a[1] === "string" ? a[1] : ""); return a[0]; }, toString: (s, a, vm) => (a[0] === null && a.length > 1 ? a[1] : show(vm, a[0])), isNull: (s, a) => a[0] === null, nonNull: (s, a) => a[0] !== null });
  define(H, Java("lang/System"), { currentTimeMillis: (s, a, vm) => BigInt(Math.trunc(vm.world.startTime + vm.tick())), nanoTime: (s, a, vm) => BigInt(Math.trunc((vm.tick() + 9e6) * 1e6)), arraycopy: (s, a, vm) => { if (!a[0] || !a[2]) throw vm.error(Java("lang/NullPointerException")); const [from, at0, to, at1, size] = a; if (at0 < 0 || at1 < 0 || size < 0 || at0 + size > from.data.length || at1 + size > to.data.length) throw vm.error(Java("lang/ArrayIndexOutOfBoundsException"), `length=${from.data.length}; ${at0}+${size}`); if (to.data.BYTES_PER_ELEMENT && from.data.BYTES_PER_ELEMENT) to.data.set(from.data.subarray(at0, at0 + size), at1); else { const part = from.data.slice(at0, at0 + size); for (let i = 0; i < size; i++) to.data[at1 + i] = part[i]; } }, getProperty: (s, a) => pick(a[0], { "os.arch": "aarch64", "java.vm.version": "2.1.0", "java.version": "0", "java.vm.name": "Dalvik", "os.name": "Linux", "line.separator": "\n", "file.separator": "/", "java.io.tmpdir": "/data/user/0/app/cache", "http.agent": "Dalvik/2.1.0 (Linux; U; Android 14; Pixel 7 Build/UQ1A.240205.002)", "user.dir": "/" }) ?? a[1] ?? null, setProperty: () => null, getenv: (s, a) => (a.length ? null : newMap()), identityHashCode: (s, a, vm) => hash(vm, a[0]), lineSeparator: () => "\n", exit: () => {}, gc: () => {}, loadLibrary: (s, a, vm) => vm.world.loadLibrary(a[0]), load: (s, a, vm) => vm.world.loadLibrary(a[0]), getSecurityManager: () => null });
  define(H, Java("lang/Runtime"), { getRuntime: () => make(Java("lang/Runtime"), "runtime", null), availableProcessors: () => 8, maxMemory: () => 536870912n, totalMemory: () => 268435456n, freeMemory: () => 134217728n, exec: (s, a, vm) => startProcess(vm, a[0] instanceof JArray ? items(vm, a[0]).join(" ") : a[0]), gc: () => {}, loadLibrary: (s, a, vm) => vm.world.loadLibrary(a[0]), exit: () => {}, addShutdownHook: () => {} });
  define(H, Java("lang/ProcessBuilder"), { "<init>": init("command", (a, vm) => items(vm, a[0]).join(" ")), command: (s, a, vm) => { if (a.length) { s.n = items(vm, a[0]).join(" "); return s; } return list(s.n.split(" ")); }, start: (s, a, vm) => startProcess(vm, s.n) });
  define(H, Java("lang/Math"), { ...Object.fromEntries(["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "cbrt", "exp", "log", "log10", "pow", "ceil", "floor", "hypot", "tanh", "sinh", "cosh"].map((name) => [name, (s, a) => Math[name](...a)])), abs: (s, a) => (a[0] < 0 ? -a[0] : a[0]), max: (s, a) => (a[0] > a[1] ? a[0] : a[1]), min: (s, a) => (a[0] < a[1] ? a[0] : a[1]), random: (s, a, vm) => ((vm.now * 7919 + vm.steps) % 1000) / 1000, round: (s, a, vm, ref) => (ref.returns === "J" ? BigInt(Math.floor((Number.isFinite(a[0]) ? a[0] : 0) + 0.5)) : Math.floor(a[0] + 0.5)), rint: (s, a) => Math.round(a[0]), signum: (s, a) => Math.sign(a[0]), toRadians: (s, a) => (a[0] * Math.PI) / 180, toDegrees: (s, a) => (a[0] * 180) / Math.PI, floorMod: (s, a) => (a[1] ? ((a[0] % a[1]) + a[1]) % a[1] : a[1]), floorDiv: (s, a) => (typeof a[0] === "bigint" ? a[0] / (a[1] || 1n) : Math.floor(a[0] / (a[1] || 1))), addExact: (s, a) => a[0] + a[1], multiplyExact: (s, a) => a[0] * a[1], subtractExact: (s, a) => a[0] - a[1], toIntExact: (s, a) => Number(a[0]) });
  for (const [type, letter] of LETTERS) define(H, type, { "<init>": init("box", (a) => a[0]), valueOf: (s, a, vm) => box(letter, typeof a[0] === "string" ? parseBox(vm, letter, a) : a[0] ?? 0), hashCode: (s, a, vm) => hash(vm, a.length ? box(letter, a[0]) : s), toString: (s, a, vm) => { if (!a.length) return native(vm, s); const v = box(letter, a[0]); return a.length > 1 ? (typeof a[0] === "bigint" ? a[0] : BigInt(a[0])).toString(Math.max(2, Math.min(36, a[1]))) : native(vm, v); }, compare: (s, a) => (a[0] < a[1] ? -1 : a[0] > a[1] ? 1 : 0), equals: (s, a, vm) => same(vm, s, a[0]) });
  define(H, Java("lang/Integer"), { parseInt: (s, a, vm) => parseInt32(vm, a[0], a[1]), toHexString: (s, a) => (a[0] >>> 0).toString(16), toBinaryString: (s, a) => (a[0] >>> 0).toString(2), toOctalString: (s, a) => (a[0] >>> 0).toString(8), decode: (s, a) => box("I", Number(a[0]) | 0), bitCount: (s, a) => { let n = 0; for (let v = a[0] >>> 0; v; v >>>= 1) n += v & 1; return n; }, max: (s, a) => Math.max(...a), min: (s, a) => Math.min(...a), sum: (s, a) => a[0] + a[1], signum: (s, a) => Math.sign(a[0]), rotateLeft: (s, a) => (a[0] << a[1]) | (a[0] >>> (32 - (a[1] & 31))), rotateRight: (s, a) => (a[0] >>> a[1]) | (a[0] << (32 - (a[1] & 31))), numberOfLeadingZeros: (s, a) => Math.clz32(a[0]), numberOfTrailingZeros: (s, a) => (a[0] ? 31 - Math.clz32(a[0] & -a[0]) : 32), reverseBytes: (s, a) => ((a[0] & 255) << 24) | ((a[0] & 0xff00) << 8) | ((a[0] >>> 8) & 0xff00) | (a[0] >>> 24), highestOneBit: (s, a) => (a[0] ? 1 << (31 - Math.clz32(a[0])) : 0), parseUnsignedInt: (s, a) => parseInt(a[0], a[1] ?? 10) | 0, toUnsignedLong: (s, a) => BigInt(a[0] >>> 0), compareUnsigned: (s, a) => Math.sign((a[0] >>> 0) - (a[1] >>> 0)) });
  define(H, Java("lang/Long"), { parseLong: (s, a, vm) => parseInt64(vm, a[0], a[1]), toHexString: (s, a) => BigInt.asUintN(64, a[0]).toString(16), toBinaryString: (s, a) => BigInt.asUintN(64, a[0]).toString(2), max: (s, a) => (a[0] > a[1] ? a[0] : a[1]), min: (s, a) => (a[0] < a[1] ? a[0] : a[1]), signum: (s, a) => (a[0] > 0n ? 1 : a[0] < 0n ? -1 : 0), sum: (s, a) => a[0] + a[1], bitCount: (s, a) => BigInt.asUintN(64, a[0]).toString(2).replaceAll("0", "").length, numberOfTrailingZeros: (s, a) => (a[0] === 0n ? 64 : BigInt.asUintN(64, a[0]).toString(2).match(/0*$/)[0].length), numberOfLeadingZeros: (s, a) => (a[0] === 0n ? 64 : 64 - BigInt.asUintN(64, a[0]).toString(2).length) });
  define(H, Java("lang/Boolean"), { parseBoolean: (s, a) => String(a[0]).toLowerCase() === "true" });
  define(H, Java("lang/Byte"), { parseByte: (s, a, vm) => parseInt32(vm, a[0], a[1]), toUnsignedInt: (s, a) => a[0] & 255 });
  define(H, Java("lang/Short"), { parseShort: (s, a, vm) => parseInt32(vm, a[0], a[1]) });
  define(H, Java("lang/Double"), { parseDouble: (s, a, vm) => parseReal(vm, a[0]), isNaN: (s, a) => Number.isNaN(a.length ? a[0] : s.n), isInfinite: (s, a) => Math.abs(a.length ? a[0] : s.n) === Infinity, doubleToLongBits: (s, a) => { const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, a[0]); return v.getBigInt64(0); }, doubleToRawLongBits: (s, a) => { const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, a[0]); return v.getBigInt64(0); }, longBitsToDouble: (s, a) => { const v = new DataView(new ArrayBuffer(8)); v.setBigInt64(0, a[0]); return v.getFloat64(0); } });
  define(H, Java("lang/Float"), { parseFloat: (s, a, vm) => parseReal(vm, a[0]), isNaN: (s, a) => Number.isNaN(a.length ? a[0] : s.n), floatToIntBits: (s, a) => { const v = new DataView(new ArrayBuffer(4)); v.setFloat32(0, a[0]); return v.getInt32(0); }, floatToRawIntBits: (s, a) => { const v = new DataView(new ArrayBuffer(4)); v.setFloat32(0, a[0]); return v.getInt32(0); }, intBitsToFloat: (s, a) => { const v = new DataView(new ArrayBuffer(4)); v.setInt32(0, a[0]); return v.getFloat32(0); } });
  const letter = (test) => (s, a) => test.test(String.fromCodePoint(Math.max(0, a[0])));
  define(H, Java("lang/Character"), { isJavaIdentifierStart: letter(/[\p{L}\p{Nl}\p{Sc}\p{Pc}]/u), isJavaIdentifierPart: letter(/[\p{L}\p{Nl}\p{Sc}\p{Pc}\p{Nd}\p{Mn}\p{Mc}]/u), isUnicodeIdentifierStart: letter(/[\p{L}\p{Nl}]/u), isUnicodeIdentifierPart: letter(/[\p{L}\p{Nl}\p{Pc}\p{Nd}\p{Mn}\p{Mc}]/u), isDefined: letter(/\P{Cn}/u), isAlphabetic: letter(/\p{Alphabetic}/u), isIdeographic: letter(/\p{Ideographic}/u), isTitleCase: letter(/\p{Lt}/u), isValidCodePoint: (s, a) => a[0] >= 0 && a[0] <= 0x10ffff, isSupplementaryCodePoint: (s, a) => a[0] > 0xffff, toCodePoint: (s, a) => (a[0] - 0xd800) * 0x400 + a[1] - 0xdc00 + 0x10000, compare: (s, a) => a[0] - a[1], isDigit: letter(/\p{Nd}/u), isLetter: letter(/\p{L}/u), isLetterOrDigit: letter(/[\p{L}\p{Nd}]/u), isWhitespace: letter(/\s/), isSpaceChar: letter(/\s/), isUpperCase: letter(/\p{Lu}/u), isLowerCase: letter(/\p{Ll}/u), isISOControl: letter(/[\0-\x1f\x7f-\x9f]/), isSurrogate: (s, a) => a[0] >= 0xd800 && a[0] <= 0xdfff, isHighSurrogate: (s, a) => a[0] >= 0xd800 && a[0] <= 0xdbff, isLowSurrogate: (s, a) => a[0] >= 0xdc00 && a[0] <= 0xdfff, toUpperCase: (s, a) => String.fromCodePoint(a[0]).toUpperCase().codePointAt(0), toLowerCase: (s, a) => String.fromCodePoint(a[0]).toLowerCase().codePointAt(0), digit: (s, a) => { const v = "0123456789abcdefghijklmnopqrstuvwxyz".indexOf(String.fromCodePoint(a[0]).toLowerCase()); return v < a[1] ? v : -1; }, forDigit: (s, a) => "0123456789abcdefghijklmnopqrstuvwxyz".charCodeAt(a[0]), getNumericValue: (s, a) => "0123456789abcdefghijklmnopqrstuvwxyz".indexOf(String.fromCodePoint(a[0]).toLowerCase()), charCount: (s, a) => (a[0] > 0xffff ? 2 : 1), toChars: (s, a) => new JArray("[C", Uint16Array.from(String.fromCodePoint(a[0]), (c) => c.charCodeAt(0))), codePointAt: (s, a, vm) => show(vm, a[0]).codePointAt(a[1]) });
  define(H, Java("lang/Throwable"), { "<init>": init("throwable", (a, vm) => ({ message: typeof a[0] === "string" ? a[0] : a[0]?.kind === "throwable" ? native(vm, a[0]) : null, cause: a.find((v) => v?.kind === "throwable") ?? null, trace: vm.trace() })) });
  define(H, Java("lang/Enum"), { "<init>": init("enum", (a) => ({ name: a[0], ordinal: a[1] })), valueOf: (s, a, vm) => { const values = vm.find(a[0].n) && vm.methodNamed(vm.find(a[0].n), "values", 0); const found = values ? items(vm, vm.call(values, null, [])).find((v) => v?.n?.name === a[1]) : null; if (!found) throw vm.error(Java("lang/IllegalArgumentException"), `No enum constant ${a[1]}`); return found; } });
  define(H, Java("lang/Class"), { forName: (s, a, vm) => { const type = typeFrom(a[0]); if (!vm.find(type) && !vm.world.knowsType(type)) throw vm.error(Java("lang/ClassNotFoundException"), a[0]); const cls = vm.find(type); if (cls && a[1] !== 0) vm.initialize(cls); return vm.mirror(type); } });
  define(H, Java("lang/ClassLoader"), { "<init>": init("loader", () => null), loadClass: (s, a, vm) => { const type = typeFrom(a[0]); if (!vm.find(type) && !vm.world.knowsType(type)) throw vm.error(Java("lang/ClassNotFoundException"), a[0]); return vm.mirror(type); }, findClass: (s, a, vm) => vm.mirror(typeFrom(a[0])), getParent: (s, a, vm) => new JObject(Java("lang/ClassLoader")), getSystemClassLoader: (s, a, vm) => vm.world.loader, getResourceAsStream: (s, a, vm) => { const bytes = vm.world.packageFile(a[0]); return bytes ? inputStream(bytes) : null; }, getResource: () => null, toString: () => "dalvik.system.PathClassLoader" });
  define(H, Java("lang/reflect/Proxy"), { newProxyInstance: (s, a, vm) => make(items(vm, a[1])[0]?.n ?? Java("lang/Object"), "proxy", { interfaces: items(vm, a[1]).map((c) => c.n), handler: a[2] }), isProxyClass: () => false });
  define(H, Java("lang/reflect/Array"), { newInstance: (s, a, vm) => nested(vm, a[0].n, a[1] instanceof JArray ? [...a[1].data].slice(0, 8) : [a[1]]), getLength: (s, a) => a[0].data.length, get: (s, a) => wrapFor(a[0].type.slice(1), isRef(a[0].data[a[1]])), set: (s, a) => { a[0].data[a[1]] = unwrap(a[0].type.slice(1), a[2]) ?? 0; } });
  define(H, Java("lang/reflect/Modifier"), { isStatic: (s, a) => a[0] & 8, isPublic: (s, a) => a[0] & 1, isPrivate: (s, a) => a[0] & 2, isAbstract: (s, a) => a[0] & 0x400, isFinal: (s, a) => a[0] & 16, isInterface: (s, a) => a[0] & 0x200, isTransient: (s, a) => a[0] & 0x80, isVolatile: (s, a) => a[0] & 0x40 });
  define(H, [Java("lang/Thread"), "Landroid/os/HandlerThread;"], { "<init>": (s, a) => { s.kind = "thread"; s.n = { task: a.find((v) => v instanceof JObject && v.type !== Java("lang/ThreadGroup")) ?? null, name: a.find((v) => typeof v === "string") ?? "Thread-1" }; } });
  define(H, [Java("text/NumberFormat"), Java("text/DecimalFormat")], { format: (s, a, vm) => show(vm, a[0]), parse: (s, a) => box("D", Number(a[0]) || 0) });
  define(H, Java("lang/Thread"), { getDefaultUncaughtExceptionHandler: () => make(Java("lang/Thread$UncaughtExceptionHandler"), "", null), getUncaughtExceptionHandler: () => make(Java("lang/Thread$UncaughtExceptionHandler"), "", null), currentThread: (s, a, vm) => currentThread(vm), sleep: (s, a, vm) => vm.wait(() => false, Number(a[0])), yield: () => {}, interrupted: () => false, setDefaultUncaughtExceptionHandler: () => {}, holdsLock: () => true });
  define(H, Java("lang/ThreadLocal"), { "<init>": init("local", () => new Map()), withInitial: (s, a) => { const local = make(Java("lang/ThreadLocal"), "local", new Map()); local.initial = a[0]; return local; } });
  define(H, [Java("lang/ref/WeakReference"), Java("lang/ref/SoftReference"), Java("lang/ref/PhantomReference"), Java("lang/ref/Reference")], { "<init>": init("reference", (a) => a[0]) });
  define(H, U("concurrent/Executors"), Object.fromEntries(["newSingleThreadExecutor", "newFixedThreadPool", "newCachedThreadPool", "newScheduledThreadPool", "newSingleThreadScheduledExecutor", "newWorkStealingPool"].map((n) => [n, () => make(U("concurrent/ThreadPoolExecutor"), "executor", null)]).concat([["defaultThreadFactory", () => make(U("concurrent/ThreadFactory"), "factory", null)]])));
  define(H, [U("concurrent/ThreadPoolExecutor"), U("concurrent/ScheduledThreadPoolExecutor"), U("concurrent/ForkJoinPool"), U("concurrent/AbstractExecutorService")], { "<init>": init("executor", () => null), commonPool: () => make(U("concurrent/ForkJoinPool"), "executor", null) });
  define(H, U("concurrent/FutureTask"), { "<init>": init("future", (a) => ({ done: false, value: null, task: a[0] })) });
  define(H, U("concurrent/CompletableFuture"), { "<init>": init("future", () => ({ done: false, value: null })), completedFuture: (s, a) => make(U("concurrent/CompletableFuture"), "future", { done: true, value: a[0] }), runAsync: (s, a, vm) => { const f = newFuture(); runTask(vm, a[0], f); return f; }, supplyAsync: (s, a, vm) => { const f = newFuture(); vm.spawn("worker", a[0], "get", [], (value) => { f.n.done = true; f.n.value = isRef(value ?? null); }); return f; } });
  define(H, U("concurrent/CountDownLatch"), { "<init>": init("latch", (a) => a[0]) });
  define(H, U("concurrent/Semaphore"), { "<init>": init("latch", (a) => a[0]) });
  define(H, [U("concurrent/atomic/AtomicInteger"), U("concurrent/atomic/AtomicBoolean")], { "<init>": init("atomic", (a) => ({ value: a[0] ?? 0 })) });
  define(H, [U("concurrent/atomic/AtomicLong"), U("concurrent/atomic/LongAdder")], { "<init>": init("atomic", (a) => ({ value: a[0] ?? 0n })) });
  define(H, U("concurrent/atomic/AtomicReference"), { "<init>": init("atomic", (a) => ({ value: a[0] ?? null })) });
  define(H, U("concurrent/atomic/AtomicReferenceArray"), { "<init>": init("atomics", (a, vm) => (a[0] instanceof JArray ? [...a[0].data] : new Array(Math.min(a[0], 1e6)).fill(null))) });
  define(H, U("concurrent/atomic/AtomicIntegerArray"), { "<init>": init("atomics", (a) => (a[0] instanceof JArray ? [...a[0].data] : new Array(Math.min(a[0], 1e6)).fill(0))) });
  define(H, U("concurrent/atomic/AtomicLongArray"), { "<init>": init("atomics", (a) => (a[0] instanceof JArray ? [...a[0].data] : new Array(Math.min(a[0], 1e6)).fill(0n))) });
  define(H, ["AtomicReferenceFieldUpdater", "AtomicIntegerFieldUpdater", "AtomicLongFieldUpdater"].map((n) => U(`concurrent/atomic/${n}`)), { newUpdater: (s, a, vm, ref) => make(ref.owner, "updater", { name: a.at(-1) }) });
  define(H, U("concurrent/locks/LockSupport"), { park: (s, a, vm) => park(vm, 60000), parkNanos: (s, a, vm) => park(vm, Number(a.at(-1)) / 1e6), unpark: (s, a) => { if (a[0]) a[0].permit = true; } });
  define(H, U("concurrent/locks/ReentrantLock"), { "<init>": init("lock", () => null), tryLock: () => true, isLocked: () => false, isHeldByCurrentThread: () => true, newCondition: () => new JObject(U("concurrent/locks/Condition")) });
  define(H, U("concurrent/locks/Condition"), { await: (s, a, vm) => { const ticket = { woken: false }; (s.waiters ??= []).push(ticket); return vm.wait(() => ticket.woken, a.length ? millis(a) : 60000, () => ticket.woken); }, awaitNanos: (s, a, vm) => { const ticket = { woken: false }; (s.waiters ??= []).push(ticket); return vm.wait(() => ticket.woken, Number(a[0]) / 1e6, () => 0n); }, signal: (s) => { const t = s.waiters?.shift(); if (t) t.woken = true; }, signalAll: (s) => { for (const t of s.waiters ?? []) t.woken = true; s.waiters = []; } });
  define(H, U("concurrent/TimeUnit"), { valueOf: () => make(U("concurrent/TimeUnit"), "unit", 1) });
  define(H, U("concurrent/ThreadLocalRandom"), { current: (s, a, vm) => (vm.world.random ??= make(U("Random"), "random", 77)) });
  define(H, U("Timer"), { "<init>": init("timer", () => null), schedule: (s, a, vm) => { vm.post(() => vm.spawn("timer", a[0], "run"), a[1]?.kind === "date" ? 1 : Number(a[1]), a.length > 2 ? Number(a[2]) : null); }, scheduleAtFixedRate: (s, a, vm) => { vm.post(() => vm.spawn("timer", a[0], "run"), Number(a[1]), Number(a[2])); }, cancel: () => {}, purge: () => 0 });
  define(H, "Ljava/security/SecureRandom;", { getInstance: (s, a, vm) => make("Ljava/security/SecureRandom;", "random", (vm.seed = Math.imul(vm.seed ?? 12345, 69069) >>> 0)), getInstanceStrong: (s, a, vm) => make("Ljava/security/SecureRandom;", "random", (vm.seed = Math.imul(vm.seed ?? 12345, 69069) >>> 0)) });
  define(H, [U("Random"), "Ljava/security/SecureRandom;"], { "<init>": init("random", (a, vm) => (a.length && typeof a[0] === "bigint" ? Number(BigInt.asUintN(32, a[0])) : (vm.seed = Math.imul(vm.seed ?? 12345, 69069) >>> 0))) });
  define(H, U("UUID"), { randomUUID: (s, a, vm) => { vm.uuids = (vm.uuids ?? 0) + 1; return make(U("UUID"), "uuid", `7c9e6679-7425-40de-944b-${String(vm.uuids).padStart(12, "0")}`); }, fromString: (s, a) => make(U("UUID"), "uuid", a[0]), nameUUIDFromBytes: (s, a) => { const h = [...digest("MD5", unsigned(a[0]))].map((b) => b.toString(16).padStart(2, "0")).join(""); return make(U("UUID"), "uuid", h.replace(/^(.{8})(.{4})(.{4})(.{4})(.*)$/, "$1-$2-$3-$4-$5")); }, "<init>": init("uuid", (a) => `${a[0]}-${a[1]}`), getMostSignificantBits: () => 1n, getLeastSignificantBits: () => 2n });
  define(H, U("Locale"), { getDefault: (s, a, vm) => make(U("Locale"), "locale", vm.world.place?.locale ?? "en_US"), "<init>": init("locale", (a) => a.filter(Boolean).join("_")), forLanguageTag: (s, a) => make(U("Locale"), "locale", String(a[0]).replace("-", "_")), setDefault: () => {}, getISOCountries: () => texts(["US"]) });
  define(H, U("Date"), { "<init>": init("date", (a, vm) => (a.length === 1 && typeof a[0] === "bigint" ? Number(a[0]) : vm.world.startTime + vm.now)) });
  define(H, [U("Calendar"), U("GregorianCalendar")], { getInstance: (s, a, vm) => make(U("GregorianCalendar"), "date", vm.world.startTime + vm.now), "<init>": init("date", (a, vm) => vm.world.startTime + vm.now) });
  H.set(`${U("GregorianCalendar")}.getTime`, (s) => make(U("Date"), "date", s.n)); H.set(`${U("Calendar")}.getTime`, (s) => make(U("Date"), "date", s.n)); H.set(`${U("Calendar")}.setTime`, (s, a) => { s.n = a[0].n; });
  define(H, [Java("text/SimpleDateFormat"), "Landroid/icu/text/SimpleDateFormat;"], { "<init>": init("dateformat", (a) => a[0] ?? "yyyy-MM-dd HH:mm") });
  define(H, Java("text/DateFormat"), Object.fromEntries(["getDateInstance", "getTimeInstance", "getDateTimeInstance", "getInstance"].map((n) => [n, () => make(Java("text/SimpleDateFormat"), "dateformat", "yyyy-MM-dd HH:mm")])));
  define(H, U("TimeZone"), { getDefault: () => new JObject(U("TimeZone")), getTimeZone: () => new JObject(U("TimeZone")), getID: () => "America/New_York", getRawOffset: () => -18000000, getOffset: () => -18000000, getDisplayName: () => "EST" });
  define(H, U("regex/Pattern"), { compile: (s, a, vm) => make(U("regex/Pattern"), "pattern", { source: a[0], flags: a[1] ?? 0, regex: regex(vm, a[0], a[1] ?? 0) }), matches: (s, a, vm) => new RegExp(`^(?:${regex(vm, a[0]).source})$`).test(limited(show(vm, a[1]))), quote: (s, a) => `\\Q${a[0]}\\E` });
  define(H, U("Base64"), Object.fromEntries([["getDecoder", {}], ["getUrlDecoder", {}], ["getMimeDecoder", {}], ["getEncoder", {}], ["getUrlEncoder", { url: true }], ["getMimeEncoder", { wrap: 76 }]].map(([n, options]) => [n, () => make(U(`Base64$${/Dec/.test(n) ? "Decoder" : "Encoder"}`), "base64", options)])));
  define(H, U("Base64$Decoder"), { decode: (s, a, vm) => vm.bytes(noted(vm, fromBase64(typeof a[0] === "string" ? a[0] : binary(unsigned(a[0]))))) });
  define(H, U("Base64$Encoder"), { encodeToString: (s, a) => toBase64(unsigned(a[0]), s.n), encode: (s, a, vm) => vm.bytes(encode(toBase64(unsigned(a[0]), s.n))), withoutPadding: (s) => make(s.type, "base64", { ...s.n, pad: false }) });
  define(H, "Landroid/util/Base64;", { decode: (s, a, vm) => vm.bytes(noted(vm, fromBase64(typeof a[0] === "string" ? a[0] : binary(unsigned(a[0]))))), encodeToString: (s, a) => toBase64(unsigned(a[0]).subarray(a.length > 2 ? a[1] : 0, a.length > 2 ? a[1] + a[2] : undefined), base64Flags(a.at(-1))), encode: (s, a, vm) => vm.bytes(encode(toBase64(unsigned(a[0]), base64Flags(a.at(-1))))) });
  define(H, U("StringTokenizer"), { "<init>": init("iterator", (a) => ({ list: a[0].split(new RegExp(`[${(a[1] ?? " \t\n\r").replace(/[\]\\^-]/g, "\\$&")}]`)).filter(Boolean), at: 0 })), hasMoreTokens: (s) => s.n.at < s.n.list.length, nextToken: (s) => s.n.list[s.n.at++] ?? "", countTokens: (s) => s.n.list.length - s.n.at });
  const cellOf = (vm, object, offset) => {
    if (object instanceof JArray) { const index = (Number(offset) - 16) / (object.data.BYTES_PER_ELEMENT ?? 4); return { read: () => object.data[index] ?? 0, write: (v) => { if (index >= 0 && index < object.data.length) object.data[index] = v; } }; }
    const slot = vm.offsets?.[Number(offset) - 4096];
    return slot?.statics ? { read: () => slot.statics.get(slot.slot), write: (v) => slot.statics.set(slot.slot, v) } : { read: () => object?.fields?.get(slot?.slot), write: (v) => object?.set?.(slot?.slot ?? "?", v) };
  };
  const unsafe = {};
  for (const [name, type, zero] of [["Object", "L", null], ["Reference", "L", null], ["Int", "I", 0], ["Long", "J", 0n], ["Boolean", "Z", 0], ["Byte", "B", 0]]) {
    const read = (s, a, vm) => { const v = cellOf(vm, a[0], a[1]).read(); return type === "L" ? isRef(v ?? null) : v ?? zero; };
    const write = (s, a, vm) => { cellOf(vm, a[0], a[1]).write(a[2] ?? (type === "L" ? 0 : zero)); };
    const swap = (s, a, vm) => { const cell = cellOf(vm, a[0], a[1]); const now = type === "L" ? isRef(cell.read() ?? null) : cell.read() ?? zero; if (now !== a[2]) return false; cell.write(a[3] ?? (type === "L" ? 0 : zero)); return true; };
    for (const suffix of ["", "Volatile", "Acquire", "Opaque"]) { unsafe[`get${name}${suffix}`] = read; }
    for (const suffix of ["", "Volatile", "Release", "Opaque"]) unsafe[`put${name}${suffix}`] = write;
    unsafe[`putOrdered${name}`] = write;
    unsafe[`compareAndSwap${name}`] = swap;
    unsafe[`compareAndSet${name}`] = swap;
    unsafe[`getAndSet${name}`] = (s, a, vm) => { const old = read(s, a, vm); write(s, a, vm); return old; };
    unsafe[`getAndAdd${name}`] = (s, a, vm) => { const old = read(s, a, vm); cellOf(vm, a[0], a[1]).write(typeof old === "bigint" ? BigInt.asIntN(64, old + a[2]) : (old + a[2]) | 0); return old; };
  }
  const offsetOf = (s, a, vm) => { const field = a[0]?.n ?? { slot: a[1] }; vm.offsets ??= []; const statics = field.cls?.statics.has(field.slot) ? field.cls.statics : null; let at = vm.offsets.findIndex((o) => o.slot === field.slot); if (at < 0) at = vm.offsets.push({ slot: field.slot, statics }) - 1; return BigInt(at + 4096); };
  define(H, "Lsun/misc/Unsafe;", { ...unsafe, getUnsafe: () => new JObject("Lsun/misc/Unsafe;"), objectFieldOffset: offsetOf, staticFieldOffset: offsetOf, staticFieldBase: (s, a) => a[0], arrayBaseOffset: () => 16, arrayIndexScale: (s, a, vm) => ({ B: 1, Z: 1, C: 2, S: 2, J: 8, D: 8 }[a[0]?.n?.[1]] ?? 4), allocateInstance: (s, a, vm) => vm.create(a[0].n), park: (s, a, vm) => park(vm, 60000), unpark: (s, a) => { if (a[0]) a[0].permit = true; }, ensureClassInitialized: () => {}, addressSize: () => 8, pageSize: () => 4096 });
  define(H, U("Optional"), { of: (s, a) => make(U("Optional"), "optional", a[0]), ofNullable: (s, a) => make(U("Optional"), "optional", a[0]), empty: () => make(U("Optional"), "optional", null) });
  define(H, "Ljava/math/BigInteger;", { "<init>": init("big", (a, vm) => { if (typeof a[0] === "string") return parse(vm, a[0].slice(0, 5000), a[1] ?? 10, -(10n ** 80n), 10n ** 80n); const bytes = unsigned(a.at(-1)); let v = 0n; for (const b of bytes.subarray(0, 4096)) v = (v << 8n) | BigInt(b); return a.length === 1 && bytes[0] > 127 ? v - (1n << BigInt(bytes.length * 8)) : a[0] === -1 ? -v : v; }), valueOf: (s, a) => big(a[0]) });
  define(H, Java("nio/charset/Charset"), { forName: (s, a) => make(Java("nio/charset/Charset"), "charset", a[0]), defaultCharset: () => make(Java("nio/charset/Charset"), "charset", "UTF-8"), isSupported: () => true });
  define(H, Java("nio/ByteBuffer"), { wrap: (s, a) => { const b = newBuffer(unsigned(a[0])); if (a.length > 1) { b.n.at = a[1]; b.n.limit = a[1] + a[2]; } return b; }, allocate: (s, a, vm) => newBuffer(unsigned(vm.newArray("[B", a[0]))), allocateDirect: (s, a, vm) => newBuffer(unsigned(vm.newArray("[B", a[0]))) });
  define(H, Java("nio/ByteOrder"), { nativeOrder: () => make(Java("nio/ByteOrder"), "order", "little") });
  define(H, "Ljava/security/MessageDigest;", { getInstance: (s, a) => make("Ljava/security/MessageDigest;", "digest", { name: a[0], parts: [] }), isEqual: (s, a) => Boolean(a[0] && a[1]) && a[0].data.length === a[1].data.length && a[0].data.every((v, i) => v === a[1].data[i]) });
  define(H, "Ljavax/crypto/Mac;", { getInstance: (s, a) => make("Ljavax/crypto/Mac;", "mac", { name: a[0], parts: [], key: new Uint8Array() }) });
  define(H, "Ljavax/crypto/Cipher;", { getInstance: (s, a) => make("Ljavax/crypto/Cipher;", "cipher", { name: a[0], parts: [], key: new Uint8Array(), iv: null, encrypting: true }), getMaxAllowedKeyLength: () => 256 });
  define(H, "Ljavax/crypto/spec/SecretKeySpec;", { "<init>": init("key", (a) => ({ key: unsigned(a[0]).slice(a.length > 2 ? a[1] : 0, a.length > 2 ? a[1] + a[2] : undefined), name: a.at(-1) })) });
  define(H, ["Ljavax/crypto/spec/DESKeySpec;", "Ljavax/crypto/spec/DESedeKeySpec;"], { "<init>": init("key", (a) => ({ key: unsigned(a[0]).slice(), name: "DES" })) });
  define(H, "Ljavax/crypto/spec/IvParameterSpec;", { "<init>": init("iv", (a) => unsigned(a[0]).slice()), getIV: (s, a, vm) => vm.bytes(s.n) });
  define(H, "Ljavax/crypto/spec/GCMParameterSpec;", { "<init>": init("iv", (a) => unsigned(a[1]).slice()), getIV: (s, a, vm) => vm.bytes(s.n) });
  define(H, "Ljavax/crypto/spec/PBEKeySpec;", { "<init>": init("pbe", (a) => ({ password: encode(String.fromCharCode(...(a[0]?.data ?? []))), salt: unsigned(a[1]), rounds: a[2] ?? 1, bits: a[3] ?? 128 })) });
  define(H, "Ljavax/crypto/SecretKeyFactory;", { getInstance: (s, a) => make("Ljavax/crypto/SecretKeyFactory;", "keys", a[0]), generateSecret: (s, a, vm) => { if (a[0]?.kind !== "pbe") return a[0]; const { password, salt, rounds, bits } = a[0].n; vm.charge(rounds * 200); return make("Ljavax/crypto/spec/SecretKeySpec;", "key", { key: pbkdf2(s.n, password, salt, Math.min(rounds, 20000), Math.min(bits >> 3, 64)), name: "AES" }); } });
  define(H, "Ljavax/crypto/KeyGenerator;", { getInstance: (s, a) => make("Ljavax/crypto/KeyGenerator;", "keys", a[0]), init: () => {}, generateKey: (s) => make("Ljavax/crypto/spec/SecretKeySpec;", "key", { key: digest("SHA256", encode("a random key")).slice(0, 16), name: s.n }) });
  const wrapInput = (change = (d) => d) => (s, a, vm) => setInput(s, change(readAll(vm, a[0]), a, vm));
  KINDS.set("process", PROCESS_KIND);
  define(H, [Java("io/BufferedInputStream"), Java("io/DataInputStream"), Java("io/PushbackInputStream"), Java("io/FilterInputStream")], { "<init>": (s, a, vm) => { if (a[0]?.feeder) { s.kind = "in"; s.n = a[0].n; follow(s, a[0]); } else wrapInput()(s, a, vm); } });
  define(H, Java("io/InputStream"), { "<init>": (s) => { s.kind = "in"; s.n = { data: new Uint8Array(), at: 0 }; s.custom = true; }, read: (s, a, vm) => { if (!s.custom || !a.length) return KINDS.get("in").get("read")(s, a, vm); if (!a[0]?.data) throw vm.error(Java("lang/NullPointerException")); const from = a[1] ?? 0, size = a[2] ?? a[0].data.length; for (let i = 0; i < size; i++) { const v = vm.invoke(s, "read", [], 0); if (typeof v !== "number" || v < 0) return i || -1; a[0].data[from + i] = v; } return size; } });
  define(H, Java("io/ByteArrayInputStream"), { "<init>": (s, a) => setInput(s, unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)) });
  define(H, Java("io/SequenceInputStream"), { "<init>": (s, a, vm) => setInput(s, concat(a.map((v) => readAll(vm, v)))) });
  define(H, [U("zip/GZIPInputStream"), U("zip/InflaterInputStream")], { "<init>": wrapInput((data, a, vm) => unpackAny(data, MAX_STREAM) ?? data) });
  define(H, "Ljavax/crypto/CipherInputStream;", { "<init>": wrapInput((data, a, vm) => { a[1].n.parts.push(data); return runCipher(vm, a[1]); }) });
  define(H, U("zip/ZipInputStream"), { "<init>": (s, a, vm) => { s.kind = "in"; s.n = { data: new Uint8Array(), at: 0, zip: vm.world.zipEntries(readAll(vm, a[0])) }; } });
  define(H, U("zip/ZipFile"), { "<init>": (s, a, vm) => { s.kind = "zip"; s.n = vm.world.zipEntries(vm.world.phone.readFile(vm, a[0]?.n ?? a[0])); }, getEntry: (s, a) => { const e = s.n.find((x) => x.name === a[0]); return e ? make(U("zip/ZipEntry"), "zipentry", e) : null; }, entries: (s) => iterate(s.n.map((e) => make(U("zip/ZipEntry"), "zipentry", e))), getInputStream: (s, a) => inputStream(a[0]?.n?.read?.() ?? new Uint8Array()), close: () => {}, size: (s) => s.n.length });
  define(H, U("zip/ZipEntry"), { "<init>": init("zipentry", (a) => ({ name: a[0], size: 0 })), getName: (s) => s.n.name, getSize: (s) => BigInt(s.n.size), getCrc: () => 0n, isDirectory: (s) => s.n.name.endsWith("/"), getCompressedSize: (s) => BigInt(s.n.size), getTime: () => 0n });
  define(H, U("zip/Inflater"), { "<init>": init("inflater", () => ({ input: new Uint8Array(), out: null, at: 0 })), setInput: (s, a) => { s.n.input = unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined); s.n.out = null; }, inflate: (s, a) => { s.n.out ??= unpackAny(s.n.input, MAX_STREAM) ?? inflatePartial(s.n.input, MAX_STREAM).bytes; const from = a[1] ?? 0, size = Math.min(a[2] ?? a[0].data.length, s.n.out.length - s.n.at); unsigned(a[0]).set(s.n.out.subarray(s.n.at, s.n.at + size), from); s.n.at += size; return size; }, finished: (s) => s.n.out !== null && s.n.at >= s.n.out.length, needsInput: () => false, end: () => {}, getRemaining: () => 0 });
  define(H, U("zip/CRC32"), { "<init>": init("crc", () => 0xffffffff), update: (s, a) => { for (const b of typeof a[0] === "number" ? [a[0] & 255] : unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)) { s.n ^= b; for (let k = 0; k < 8; k++) s.n = s.n & 1 ? (s.n >>> 1) ^ 0xedb88320 : s.n >>> 1; } }, getValue: (s) => BigInt((s.n ^ 0xffffffff) >>> 0) });
  define(H, [Java("io/InputStreamReader"), Java("io/BufferedReader"), Java("io/FileReader"), Java("io/LineNumberReader")], { "<init>": (s, a, vm) => { setReader(s, a[0]?.kind === "file" || typeof a[0] === "string" ? decode(vm.world.phone.readFile(vm, a[0]?.n ?? a[0])) : decode(readAll(vm, a[0]), a[0]?.kind === "reader" ? "utf-8" : a[1]?.n ?? (typeof a[1] === "string" ? a[1] : "utf-8"))); follow(s, a[0]); } });
  define(H, Java("io/StringReader"), { "<init>": (s, a) => setReader(s, a[0]) });
  define(H, U("Scanner"), { "<init>": (s, a, vm) => setReader(s, typeof a[0] === "string" ? a[0] : decode(a[0]?.kind === "file" ? vm.world.phone.readFile(vm, a[0].n) : readAll(vm, a[0]))), useDelimiter: (s) => { s.whole = true; return s; }, hasNext: (s) => s.n.at < s.n.text.length, hasNextLine: (s) => s.n.at < s.n.text.length, next: (s) => { if (s.whole) { const t = s.n.text.slice(s.n.at); s.n.at = s.n.text.length; return t; } const m = s.n.text.slice(s.n.at).match(/\s*(\S*)/); s.n.at += m[0].length; return m[1]; }, nextLine: (s, a, vm) => KINDS.get("reader").get("readLine")(s, a, vm) ?? "" });
  const toLetters = (vm, value) => { const text = show(vm, value); return new JArray("[C", Uint16Array.from({ length: text.length }, (_, i) => text.charCodeAt(i))); };
  const writeLetters = (name) => (s, a, vm, ref) => {
    const known = KINDS.get(s.kind)?.get(name);
    if (known) return known(s, a, vm, ref);
    if (a[0] instanceof JArray && a.length > 1 || !s.cls) return name === "append" ? s : undefined;
    const whole = typeof a[0] === "string" && a.length === 1 ? vm.findVirtual(s.cls, "write(Ljava/lang/String;II)V") : null;
    if (whole?.offset) { vm.call(whole, s, [a[0], 0, a[0].length]); return name === "append" ? s : undefined; }
    const letters = typeof a[0] === "number" ? new JArray("[C", Uint16Array.of(a[0])) : a[0] instanceof JArray ? a[0] : toLetters(vm, a.length > 2 ? show(vm, a[0]).substr(a[1], name === "append" ? a[2] - a[1] : a[2]) : a[0]);
    const target = vm.findVirtual(s.cls, "write([CII)V");
    if (target?.offset) vm.call(target, s, [letters, 0, letters.data.length]);
    return name === "append" ? s : undefined;
  };
  define(H, Java("io/Writer"), { "<init>": () => {}, write: writeLetters("write"), append: writeLetters("append") });
  const everyValue = (vm, type) => { const cls = vm.find(type); const values = cls && vm.methodNamed(cls, "values", 0); return values ? items(vm, vm.call(values, null, [])) : []; };
  const enumSet = (vm, values) => { const set = make(U("LinkedHashSet"), "set", new Map()); for (const value of values) addValue(vm, set, value); return set; };
  define(H, U("EnumSet"), { allOf: (s, a, vm) => enumSet(vm, everyValue(vm, a[0]?.n)), noneOf: (s, a, vm) => enumSet(vm, []), of: (s, a, vm) => enumSet(vm, a.flatMap((value) => (value instanceof JArray ? items(vm, value) : [value]))), copyOf: (s, a, vm) => enumSet(vm, items(vm, a[0])), complementOf: (s, a, vm) => { const held = items(vm, a[0]); return enumSet(vm, everyValue(vm, held[0]?.type).filter((value) => !held.includes(value))); }, range: (s, a, vm) => { const all = everyValue(vm, a[0]?.type); return enumSet(vm, all.slice(all.indexOf(a[0]), all.indexOf(a[1]) + 1)); } });
  const plainOut = init("out", () => ({ chunks: [], size: 0 }));
  define(H, Java("io/ByteArrayOutputStream"), { "<init>": plainOut });
  define(H, Java("io/OutputStream"), { "<init>": () => {} });
  define(H, [Java("io/BufferedOutputStream"), Java("io/DataOutputStream"), Java("io/FilterOutputStream"), U("zip/GZIPOutputStream"), U("zip/DeflaterOutputStream"), U("zip/ZipOutputStream"), "Ljavax/crypto/CipherOutputStream;"], { "<init>": init("out", (a) => ({ target: a[0], chunks: [], size: 0 })) });
  define(H, [Java("io/OutputStreamWriter"), Java("io/BufferedWriter"), Java("io/PrintWriter"), Java("io/PrintStream"), Java("io/FileWriter")], { "<init>": (s, a, vm) => { s.writer = true; const to = a[0]; if (to?.kind === "text") { s.kind = "text"; s.n = to.n; return; } s.kind = "out"; s.n = to?.kind === "file" || typeof to === "string" ? { chunks: [], size: 0, sink: vm.world.phone.fileSink(vm, to?.n ?? to, Boolean(a[1])) } : { target: to, chunks: [], size: 0 }; } });
  define(H, "Lorg/json/JSONObject;", { "<init>": (s, a, vm) => { s.kind = "json"; s.n = new Map(); if (typeof a[0] === "string") { const value = parseJson(vm, a[0]); if (value?.kind !== "json") throw vm.error("Lorg/json/JSONException;", "Not an object"); s.n = value.n; } else if (a[0]?.kind === "map") for (const [k, v] of entries(vm, a[0])) s.n.set(show(vm, k), v); }, quote: (s, a) => JSON.stringify(a[0] ?? ""), wrap: (s, a) => a[0] });
  define(H, "Lorg/json/JSONArray;", { "<init>": (s, a, vm) => { s.kind = "jsonarray"; s.n = []; if (typeof a[0] === "string") { const value = parseJson(vm, a[0]); if (value?.kind !== "jsonarray") throw vm.error("Lorg/json/JSONException;", "Not a list"); s.n = value.n; } else if (a[0]) s.n = items(vm, a[0]); } });
  define(H, "Lorg/json/JSONTokener;", { "<init>": init("tokener", (a) => a[0]), nextValue: (s, a, vm) => parseJson(vm, s.n) });
  define(H, [U("Collection"), U("ArrayList")], { stream: (s, a, vm) => stream(items(vm, s)) });
  return H;
}

const STREAM = {
  filter: (s, a, vm) => stream(s.n.filter((v) => vm.invoke(a[0], "test", [v]))), map: (s, a, vm) => stream(s.n.map((v) => vm.invoke(a[0], "apply", [v]))), forEach: (s, a, vm) => { for (const v of s.n) vm.invoke(a[0], "accept", [v]); }, collect: (s) => list(s.n), toArray: (s) => new JArray("[Ljava/lang/Object;", s.n.map(raw)), count: (s) => BigInt(s.n.length), findFirst: (s) => make(U("Optional"), "optional", s.n[0] ?? null), findAny: (s) => make(U("Optional"), "optional", s.n[0] ?? null), anyMatch: (s, a, vm) => s.n.some((v) => vm.invoke(a[0], "test", [v])), allMatch: (s, a, vm) => s.n.every((v) => vm.invoke(a[0], "test", [v])), noneMatch: (s, a, vm) => !s.n.some((v) => vm.invoke(a[0], "test", [v])), distinct: (s) => stream([...new Set(s.n)]), sorted: (s, a, vm) => stream([...s.n].sort((x, y) => compare(vm, x, y, a[0]))), limit: (s, a) => stream(s.n.slice(0, Number(a[0]))), iterator: (s) => iterate(s.n), toList: (s) => list(s.n), skip: (s, a) => stream(s.n.slice(Number(a[0]))),
};
KINDS.set("stream", new Map(Object.entries(STREAM)));
const stream = (values) => make(U("stream/Stream"), "stream", values);

const charsToText = (a) => { let out = ""; const data = a.length > 1 ? a[0].data.subarray(a[1], a[1] + a[2]) : a[0].data; for (let i = 0; i < data.length; i += 8192) out += String.fromCharCode.apply(null, data.subarray(i, i + 8192)); return out; };
export function newText(vm, args) {
  if (args[0] instanceof JArray) {
    if (args[0].type === "[C") return charsToText(args);
    if (args[0].type === "[I") return String.fromCodePoint(...[...args[0].data.subarray(args[1], args[1] + args[2])]);
    const plain = args.length > 2 ? unsigned(args[0]).subarray(args[1], args[1] + args[2]) : unsigned(args[0]);
    const charset = args.length === 2 || args.length === 4 ? args.at(-1) : "utf-8";
    vm.charge(plain.length * 2);
    return decode(plain, charset?.n ?? charset);
  }
  return args.length ? show(vm, args[0]) : "";
}
function copyRange(vm, array, from, to) {
  if (!array) throw vm.error(Java("lang/NullPointerException"));
  const copy = vm.newArray(array.type, to - from);
  const part = array.data.slice(from, Math.min(to, array.data.length));
  if (copy.data.set) copy.data.set(part); else part.forEach((v, i) => { copy.data[i] = v; });
  return copy;
}
function parseBox(vm, letter, a) { return letter === "Z" ? (a[0].toLowerCase() === "true" ? 1 : 0) : letter === "J" ? parseInt64(vm, a[0], a[1]) : letter === "D" || letter === "F" ? parseReal(vm, a[0]) : parseInt32(vm, a[0], a[1]); }
function parseJson(vm, source) { try { return toJava(JSON.parse(source)); } catch (error) { if (error instanceof JavaThrow) throw error; throw vm.error("Lorg/json/JSONException;", "Not valid JSON"); } }
function park(vm, milliseconds) { const thread = currentThread(vm); if (thread.permit) { thread.permit = false; return null; } return vm.wait(() => thread.permit, milliseconds, () => { thread.permit = false; return null; }); }
const base64Flags = (flags) => ({ url: Boolean(flags & 8), pad: !(flags & 1), wrap: flags & 2 ? 0 : 76 });
function noted(vm, bytes) { vm.world.transformed(null, bytes, false); return bytes; }
