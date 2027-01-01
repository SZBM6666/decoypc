import { JArray } from "./phone-vm.js";
import { box, decode, define, encode, format, items, list, make, methodObject, show, showAs, unsigned, writeTo } from "./phone-java.js";
import { messageText } from "./java-more.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));
const nothing = () => {};
const itself = (s) => s;
const big = (n) => make(J("math/BigInteger"), "big", n);
const math = (vm, text) => vm.error(J("lang/ArithmeticException"), text);

const MODES = ["UP", "DOWN", "CEILING", "FLOOR", "HALF_UP", "HALF_DOWN", "HALF_EVEN", "UNNECESSARY"];
const roundingMode = (name) => make(J("math/RoundingMode"), "enum", { name, ordinal: MODES.indexOf(name) });
const modeOf = (value) => (typeof value === "number" ? MODES[value] : value?.kind === "mathcontext" ? value.mode ?? "HALF_UP" : value?.n?.name ?? "UNNECESSARY");
const tens = (count) => 10n ** BigInt(Math.max(0, Math.min(count, 20000)));
const size = (n) => (n < 0n ? -n : n);
const digits = (n) => String(size(n)).length;
const decimal = (u, d) => make(J("math/BigDecimal"), "decimal", { u, d });
function cut(vm, u, by, mode) {
  if (by < 0n) { u = -u; by = -by; }
  const negative = u < 0n, whole = size(u) / by, rest = size(u) % by, twice = rest * 2n;
  if (rest && mode === "UNNECESSARY") throw math(vm, "Rounding necessary");
  const up = rest > 0n && (mode === "UP" || mode === "CEILING" && !negative || mode === "FLOOR" && negative || mode === "HALF_UP" && twice >= by || mode === "HALF_DOWN" && twice > by || mode === "HALF_EVEN" && (twice > by || twice === by && whole % 2n === 1n)), out = whole + (up ? 1n : 0n);
  return negative ? -out : out;
}
const rescale = (vm, { u, d }, wanted, mode) => (wanted >= d ? decimal(u * tens(wanted - d), wanted) : decimal(cut(vm, u, tens(d - wanted), mode), wanted));
function fit(vm, value, context) {
  const wanted = context?.kind === "mathcontext" ? context.n : 0;
  let { u, d } = value.n;
  while (wanted && digits(u) > wanted) { const drop = digits(u) - wanted; u = cut(vm, u, tens(drop), modeOf(context)); d -= drop; }
  return decimal(u, d);
}
const align = (x, y) => { const d = Math.max(x.d, y.d); return [x.u * tens(d - x.d), y.u * tens(d - y.d), d]; };
function trimmed(u, d, least) { while (d > least && u % 10n === 0n) { u /= 10n; d--; } return decimal(u, d); }
function divide(s, a, vm) {
  const x = s.n, y = a[0].n;
  vm.charge(200);
  if (y.u === 0n) throw math(vm, x.u === 0n ? "Division undefined" : "Division by zero");
  const context = a[1]?.kind === "mathcontext" && a[1].n ? a[1] : null;
  if (a.length > 1 && !context && a[1]?.kind !== "mathcontext") {
    const wanted = typeof a[1] === "number" && a.length > 2 ? a[1] : x.d, move = wanted - x.d + y.d;
    return decimal(cut(vm, move >= 0 ? x.u * tens(move) : x.u, move >= 0 ? y.u : y.u * tens(-move), modeOf(a.at(-1))), wanted);
  }
  const least = x.d - y.d;
  if (x.u === 0n) return decimal(0n, least);
  if (context) { const extra = Math.max(0, context.n + 3 + digits(y.u) - digits(x.u)), top = x.u * tens(extra), whole = top / y.u; const sticky = top % y.u ? whole * 10n + (whole < 0n || whole === 0n && (top < 0n) !== (y.u < 0n) ? -1n : 1n) : whole * 10n, out = fit(vm, decimal(sticky, least + extra + 1), context); return top % y.u ? out : trimmed(out.n.u, out.n.d, least); }
  let under = size(y.u), common = size(x.u), rest = under;
  while (rest) [common, rest] = [rest, common % rest];
  under /= common;
  let twos = 0, fives = 0;
  while (under % 2n === 0n) { under /= 2n; twos++; }
  while (under % 5n === 0n) { under /= 5n; fives++; }
  if (under !== 1n) throw math(vm, "Non-terminating decimal expansion; no exact representable decimal result.");
  const extra = Math.max(twos, fives);
  return trimmed(x.u * tens(extra) / y.u, least + extra, least);
}
function spelled({ u, d }, engineering = false) {
  const text = String(size(u)), sign = u < 0n ? "-" : "";
  let power = text.length - 1 - d;
  if (d >= 0 && power >= -6) return d ? `${sign}${text.padStart(d + 1, "0").slice(0, -d)}.${text.padStart(d + 1, "0").slice(-d)}` : sign + text;
  let first = 1;
  if (engineering) { const move = ((power % 3) + 3) % 3; power -= move; first += move; }
  const shown = text.padEnd(first, "0");
  return `${sign}${shown.slice(0, first)}${shown.length > first ? `.${shown.slice(first)}` : ""}${power ? `E${power > 0 ? "+" : ""}${power}` : ""}`;
}
const plainly = ({ u, d }) => (d > 0 ? `${u < 0n ? "-" : ""}${String(size(u)).padStart(d + 1, "0").slice(0, -d)}.${String(size(u)).padStart(d + 1, "0").slice(-d)}` : String(u * tens(-d)));
const wholeOf = (vm, n) => rescale(vm, n, 0, "DOWN").n.u;
const parts = (vm, s, other) => { const [x, y, d] = align(s.n, other.n); if (!y) throw math(vm, "Division by zero"); return { whole: x / y, rest: decimal(x % y, d) }; };
const wide = (count) => (s, a, vm) => fit(vm, decimal(...count(s.n, a[0].n)), a[1]);
const DECIMAL = {
  add: wide((x, y) => { const [p, q, d] = align(x, y); return [p + q, d]; }), subtract: wide((x, y) => { const [p, q, d] = align(x, y); return [p - q, d]; }), multiply: wide((x, y) => [x.u * y.u, x.d + y.d]), divide, remainder: (s, a, vm) => parts(vm, s, a[0]).rest, divideToIntegralValue: (s, a, vm) => { const least = s.n.d - a[0].n.d, { whole } = parts(vm, s, a[0]); return least >= 0 ? decimal(whole * tens(least), least) : trimmed(whole, 0, least); }, divideAndRemainder: (s, a, vm) => { const { whole, rest } = parts(vm, s, a[0]); return new JArray(`[${J("math/BigDecimal")}`, [decimal(whole, 0), rest]); },
  pow: (s, a, vm) => { if (a[0] < 0 && !a[1]) throw math(vm, "Invalid operation"); vm.charge(a[0]); return fit(vm, decimal(s.n.u ** BigInt(Math.max(0, Math.min(a[0], 2000))), s.n.d * a[0]), a[1]); }, negate: (s, a, vm) => fit(vm, decimal(-s.n.u, s.n.d), a[0]), plus: (s, a, vm) => fit(vm, s, a[0]), abs: (s, a, vm) => fit(vm, decimal(size(s.n.u), s.n.d), a[0]), round: (s, a, vm) => fit(vm, s, a[0]), setScale: (s, a, vm) => rescale(vm, s.n, a[0], a.length > 1 ? modeOf(a[1]) : "UNNECESSARY"),
  precision: (s) => digits(s.n.u), stripTrailingZeros: (s) => (s.n.u === 0n ? decimal(0n, 0) : trimmed(s.n.u, s.n.d, -5000)), scaleByPowerOfTen: (s, a) => decimal(s.n.u, s.n.d - a[0]), movePointLeft: (s, a) => (s.n.d + a[0] < 0 ? decimal(s.n.u * tens(-(s.n.d + a[0])), 0) : decimal(s.n.u, s.n.d + a[0])), movePointRight: (s, a) => (s.n.d - a[0] < 0 ? decimal(s.n.u * tens(a[0] - s.n.d), 0) : decimal(s.n.u, s.n.d - a[0])), ulp: (s) => decimal(1n, s.n.d),
  sqrt: (s, a, vm) => { if (s.n.u < 0n) throw math(vm, "Attempted square root of negative BigDecimal"); const wanted = a[0]?.n || 34, move = wanted * 2 + (s.n.d % 2 ? 1 : 0), top = s.n.u * tens(move); if (!top) return decimal(0n, s.n.d >> 1); let x = 1n << BigInt((top.toString(2).length + 1) >> 1); for (;;) { const y = (x + top / x) >> 1n; if (y >= x) break; x = y; } const out = fit(vm, decimal(x, (s.n.d + move) / 2), a[0]); return x * x === top ? trimmed(out.n.u, out.n.d, s.n.d >> 1) : out; },
  toString: (s) => spelled(s.n), toEngineeringString: (s) => spelled(s.n, true), toPlainString: (s) => plainly(s.n), toBigInteger: (s, a, vm) => big(wholeOf(vm, s.n)), toBigIntegerExact: (s, a, vm) => big(rescale(vm, s.n, 0, "UNNECESSARY").n.u), doubleValue: (s) => Number(spelled(s.n)), floatValue: (s) => Math.fround(Number(spelled(s.n))), intValue: (s, a, vm) => Number(BigInt.asIntN(32, wholeOf(vm, s.n))), longValue: (s, a, vm) => BigInt.asIntN(64, wholeOf(vm, s.n)), intValueExact: (s, a, vm) => { const n = rescale(vm, s.n, 0, "UNNECESSARY").n.u; if (BigInt.asIntN(32, n) !== n) throw math(vm, "Overflow"); return Number(n); }, longValueExact: (s, a, vm) => { const n = rescale(vm, s.n, 0, "UNNECESSARY").n.u; if (BigInt.asIntN(64, n) !== n) throw math(vm, "Overflow"); return n; },
  hashCode: (s) => { const top = size(s.n.u), half = Number(BigInt.asIntN(32, (top >> 32n) * 31n + (top & 0xffffffffn))); return (Math.imul(31, s.n.u < 0n ? -half : half) + s.n.d) | 0; },
};

const HOLDER = J("util/concurrent/locks/AbstractQueuedSynchronizer");
const zero = (s) => s.state ?? 0;
const taking = (name, answer = nothing, limit = null) => (s, a, vm) => {
  const works = () => { const got = vm.invoke(s, name, [a[0]]); return name === "tryAcquire" ? got === true || got === 1 : got >= 0; };
  if (works()) return answer(true);
  let got = false;
  return vm.wait(() => got || (got = works()), limit ? limit(a) : 60000, () => answer(got));
};
const HOLD = {
  getState: zero, setState: (s, a) => { [s.state] = a; }, compareAndSetState: (s, a) => { if (zero(s) !== a[0]) return false; [, s.state] = a; return true; }, acquire: taking("tryAcquire"), acquireInterruptibly: taking("tryAcquire"), acquireShared: taking("tryAcquireShared"), acquireSharedInterruptibly: taking("tryAcquireShared"), tryAcquireNanos: taking("tryAcquire", (got) => got, (a) => Number(a[1]) / 1e6), tryAcquireSharedNanos: taking("tryAcquireShared", (got) => got, (a) => Number(a[1]) / 1e6),
  release: (s, a, vm) => Boolean(vm.invoke(s, "tryRelease", [a[0]])), releaseShared: (s, a, vm) => Boolean(vm.invoke(s, "tryReleaseShared", [a[0]])), hasQueuedThreads: () => false, hasQueuedPredecessors: () => false, hasContended: () => false, getFirstQueuedThread: () => null, isQueued: () => false, getQueueLength: () => 0, getQueuedThreads: () => list(), setExclusiveOwnerThread: (s, a) => { [s.owner] = a; }, getExclusiveOwnerThread: (s) => s.owner ?? null,
};

const LANGUAGES = new Map(Object.entries({ en: "English", de: "German", fr: "French", es: "Spanish", it: "Italian", hu: "Hungarian", ru: "Russian", uk: "Ukrainian", pl: "Polish", pt: "Portuguese", nl: "Dutch", tr: "Turkish", ja: "Japanese", ko: "Korean", zh: "Chinese", cs: "Czech", sv: "Swedish", ro: "Romanian", ar: "Arabic", he: "Hebrew" })), COUNTRIES = new Map(Object.entries({ US: "United States", GB: "United Kingdom", DE: "Germany", FR: "France", ES: "Spain", IT: "Italy", HU: "Hungary", RU: "Russia", UA: "Ukraine", PL: "Poland", PT: "Portugal", BR: "Brazil", NL: "Netherlands", TR: "Türkiye", JP: "Japan", KR: "South Korea", CN: "China", TW: "Taiwan", CA: "Canada", CZ: "Czechia", SE: "Sweden", RO: "Romania" }));
const locale = (language = "", country = "", variant = "") => make(U("Locale"), "locale", [language.toLowerCase(), country.toUpperCase(), variant].join("_").replace(/_+$/, ""));
const place = (s) => { const [language = "", country = "", variant = ""] = String(s.n ?? "en_US").split("_"); return { language, country, variant }; };
const LOCALES = new Map(Object.entries({ US: "en_US", ENGLISH: "en", UK: "en_GB", ROOT: "", GERMAN: "de", GERMANY: "de_DE", FRENCH: "fr", FRANCE: "fr_FR", ITALIAN: "it", ITALY: "it_IT", JAPANESE: "ja", JAPAN: "ja_JP", KOREAN: "ko", KOREA: "ko_KR", CHINESE: "zh", CHINA: "zh_CN", PRC: "zh_CN", SIMPLIFIED_CHINESE: "zh_CN", TRADITIONAL_CHINESE: "zh_TW", TAIWAN: "zh_TW", CANADA: "en_CA", CANADA_FRENCH: "fr_CA" }));
const tagged = (tag) => { const [language = "", ...rest] = String(tag).split(/[-_]/); return locale(language === "und" ? "" : language, rest.find((one) => /^(?:[A-Za-z]{2}|\d{3})$/.test(one)) ?? ""); };
const title = (s) => { const { language, country } = place(s), name = LANGUAGES.get(language) ?? language; return country ? `${name} (${COUNTRIES.get(country) ?? country})` : name; };
const LOCALE = {
  getLanguage: (s) => place(s).language, getCountry: (s) => place(s).country, getVariant: (s) => place(s).variant, getScript: () => "", toString: (s) => String(s.n ?? "en_US"), toLanguageTag: (s) => { const { language, country } = place(s); return language || country ? [language || "und", country].filter(Boolean).join("-") : "und"; }, getDisplayLanguage: (s) => LANGUAGES.get(place(s).language) ?? place(s).language, getDisplayCountry: (s) => COUNTRIES.get(place(s).country) ?? place(s).country, getDisplayName: title,
  equals: (s, a) => a[0]?.kind === "locale" && a[0].n === s.n, hashCode: (s) => { let sum = 7; for (const one of String(s.n)) sum = (Math.imul(sum, 31) + one.charCodeAt(0)) | 0; return sum; }, stripExtensions: itself, hasExtensions: () => false, clone: itself,
};

const DECIMAL_FORMATS = { getCompactNumberInstance: () => make(J("text/CompactNumberFormat"), "compact", null) };
const compact = (value) => { const steps = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]], found = steps.find(([least]) => Math.abs(value) >= least); return found ? `${Math.round(value / found[0])}${found[1]}` : String(Math.round(value)); };
const amount = (value) => Number(value?.kind === "decimal" ? spelled(value.n) : value?.n ?? value ?? 0);
const isNumber = (value) => (value?.kind === "box" && typeof value.n !== "boolean" && value.type !== J("lang/Character") && value.type !== J("lang/Boolean")) || value?.kind === "big" || value?.kind === "decimal";
const grouped = (value) => { const [whole, rest = ""] = String(value).split("."), kept = rest ? String(Math.round(Number(`0.${rest}`) * 1000) / 1000).slice(1) : ""; return whole.replace(/\B(?=(\d{3})+$)/g, ",") + kept; };
const messageOf = (vm, pattern, values) => messageText(vm, pattern, values.map((one) => (isNumber(one) ? grouped(one.kind === "decimal" ? spelled(one.n) : one.n) : one)));

const printing = (vm) => ({ chunks: [], size: 0, sink: (bytes) => vm.world.phone.print(decode(bytes)) });
const PRINTER = { write: (s, a, vm) => { vm.world.phone.print(typeof a[0] === "number" ? String.fromCharCode(a[0] & 255) : typeof a[0] === "string" ? a[0].slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined) : a[0]?.type === "[C" ? String.fromCharCode(...a[0].data) : decode(unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined))); }, printf: (s, a, vm) => { vm.world.phone.print(format(vm, a.at(-2), items(vm, a.at(-1)))); return s; }, format: (s, a, vm) => { vm.world.phone.print(format(vm, a.at(-2), items(vm, a.at(-1)))); return s; }, append: (s, a, vm, ref) => { const text = showAs(vm, ref?.parameters?.[0], a[0]); vm.world.phone.print(a.length > 1 ? text.slice(a[1], a[2]) : text); return s; }, charset: () => make(J("nio/charset/Charset"), "charset", "UTF-8") };

const put = (vm, s, bytes) => vm.invoke(s, "write", [vm.bytes(bytes)]);
const numbered = (count, write) => (s, a, vm) => { const bytes = new Uint8Array(count); new DataView(bytes.buffer)[write](0, count === 8 && write === "setBigInt64" ? BigInt(a[0]) : a[0]); put(vm, s, bytes); };
const WRITES = { writeInt: numbered(4, "setInt32"), writeLong: numbered(8, "setBigInt64"), writeShort: numbered(2, "setInt16"), writeChar: numbered(2, "setInt16"), writeByte: numbered(1, "setInt8"), writeBoolean: numbered(1, "setInt8"), writeFloat: numbered(4, "setFloat32"), writeDouble: numbered(8, "setFloat64"), writeBytes: (s, a, vm) => put(vm, s, encode(a[0], "latin1")), writeUTF: (s, a, vm) => { const bytes = encode(a[0]); put(vm, s, Uint8Array.from([bytes.length >> 8, bytes.length & 255, ...bytes])); } };

const globShape = (glob) => { let out = "", depth = 0; for (let i = 0; i < glob.length; i++) { const one = glob[i]; if (one === "*") { if (glob[i + 1] === "*") { out += ".*"; i++; } else out += "[^\\\\/]*"; } else if (one === "?") out += "[^\\\\/]"; else if (one === "{") { out += "(?:"; depth++; } else if (one === "}" && depth) { out += ")"; depth--; } else if (one === "," && depth) out += "|"; else if (one === "[") { const end = glob.indexOf("]", i); if (end < 0) return null; out += `[${glob.slice(i + 1, end).replace(/^!/, "^").replace(/\\/g, "\\\\")}]`; i = end; } else if (one === "/") out += "[\\\\/]"; else out += one.replace(/[.\\+^$()|]/g, "\\$&"); } return new RegExp(`^${out}$`, "i"); };

function properties(vm, type) {
  const found = new Map();
  for (let cls = vm.find(type); cls; cls = cls.parent) for (const method of cls.methods.values()) {
    if (!(method.access & 1) || method.access & 8) continue;
    const match = /^(get|is|set)(.+)$/.exec(method.name), { parameters, returns } = method.proto;
    if (!match || match[1] === "set" ? !match || parameters.length !== 1 || returns !== "V" : parameters.length || returns === "V" || match[1] === "is" && returns !== "Z") continue;
    const name = /^[A-Z]{2}/.test(match[2]) ? match[2] : match[2][0].toLowerCase() + match[2].slice(1), one = found.get(name) ?? { name, type: match[1] === "set" ? parameters[0] : returns };
    one[match[1] === "set" ? "write" : "read"] ??= { method, cls };
    found.set(name, one);
  }
  found.set("class", { name: "class", type: J("lang/Class") });
  return [...found.values()].sort((x, y) => (x.name < y.name ? -1 : 1));
}
const reflected = (one) => (one ? methodObject(one.cls.name, one.method.name, one.method.proto.parameters, one.method, one.method.proto.returns) : null);
const PROPERTY = { getName: (s) => s.n.name, getDisplayName: (s) => s.n.name, getPropertyType: (s, a, vm) => vm.mirror(s.n.type), getReadMethod: (s) => reflected(s.n.read), getWriteMethod: (s) => reflected(s.n.write) };

const storeText = (s, a, vm) => { const clean = (text, isKey) => [...String(text)].map((one, i) => (one === " " && (isKey || i === 0) ? "\\ " : "=:#!".includes(one) ? `\\${one}` : one === "\\" ? "\\\\" : one === "\n" ? "\\n" : one === "\r" ? "\\r" : one === "\t" ? "\\t" : (one < " " || one > "~") && a[0]?.kind === "out" ? `\\u${one.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}` : one)).join(""); let text = ""; if (a[1]) text += `#${a[1]}\r\n`; text += `#${new Date(vm.world.startTime).toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) (\S+) GMT$/, "$1 $3 $2 $5 UTC $4")}\r\n`; for (const entry of items(vm, vm.invoke(s, "entrySet", []))) text += `${clean(show(vm, vm.invoke(entry, "getKey", [])), true)}=${clean(show(vm, vm.invoke(entry, "getValue", [])), false)}\r\n`; if (a[0]?.kind === "out") writeTo(vm, a[0], encode(text)); else vm.invoke(a[0], "write", [text]); };
const CHARSETS = new Map(Object.entries({ utf8: "UTF-8", utf16: "UTF-16", utf16le: "UTF-16LE", utf16be: "UTF-16BE", utf32: "UTF-32", ascii: "US-ASCII", usascii: "US-ASCII", latin1: "ISO-8859-1", iso88591: "ISO-8859-1", iso885915: "ISO-8859-15", iso88592: "ISO-8859-2", cp1252: "windows-1252", windows1252: "windows-1252", cp1250: "windows-1250", windows1250: "windows-1250", cp1251: "windows-1251", windows1251: "windows-1251", cp437: "IBM437", ibm437: "IBM437", ibm850: "IBM850", cp850: "IBM850", gbk: "GBK", gb2312: "GB2312", gb18030: "GB18030", big5: "Big5", shiftjis: "Shift_JIS", eucjp: "EUC-JP", euckr: "EUC-KR", koi8r: "KOI8-R" }));
const charsetName = (name) => CHARSETS.get(String(name).toLowerCase().replace(/[^a-z0-9]/g, "")) ?? null;
const inside = (vm, path) => { const start = `${String(path).toLowerCase().replace(/\\+$/, "")}\\`; for (const file of vm.world.pc.files.values()) if (file.path.toLowerCase().startsWith(start)) return true; return false; };
const exactly = (value) => { const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); const all = view.getBigUint64(0), power = Number((all >> 52n) & 2047n), rest = all & 0xfffffffffffffn; let top = power ? rest | 0x10000000000000n : rest, down = 1075 - (power || 1); while (top && !(top & 1n) && down > 0) { top >>= 1n; down--; } const u = down > 0 ? top * 5n ** BigInt(down) : top << BigInt(-down); return decimal(all >> 63n ? -u : u, Math.max(0, down)); };

export const WIDE_KINDS = table({
  map: { store: storeText }, properties: { store: storeText }, charset: { name: (s) => charsetName(s.n) ?? s.n, displayName: (s) => charsetName(s.n) ?? s.n, toString: (s) => charsetName(s.n) ?? s.n, equals: (s, a) => a[0]?.kind === "charset" && (charsetName(s.n) ?? s.n) === (charsetName(a[0].n) ?? a[0].n), compareTo: (s, a) => (s.n < a[0].n ? -1 : s.n > a[0].n ? 1 : 0) },
  decimal: DECIMAL, locale: LOCALE, printer: PRINTER, mathcontext: { getPrecision: (s) => s.n, getRoundingMode: (s) => roundingMode(s.mode ?? "HALF_UP"), toString: (s) => `precision=${s.n} roundingMode=${s.mode ?? "HALF_UP"}` }, compact: { format: (s, a) => compact(amount(a[0])), setMaximumFractionDigits: nothing, setMinimumFractionDigits: nothing },
  message: { format: (s, a, vm) => { const text = messageOf(vm, s.n, a[0] instanceof JArray ? items(vm, a[0]) : a); if (a.length < 2 || !a[1]) return text; vm.invoke(a[1], "append", [text]); return a[1]; }, toPattern: (s) => s.n, applyPattern: (s, a) => { [s.n] = a; }, setLocale: nothing, getLocale: () => locale("en", "US") },
  matching: { matches: (s, a) => Boolean(s.n?.test(String(a[0]?.n ?? ""))) }, beaninfo: { getPropertyDescriptors: (s, a, vm) => new JArray(`[${J("beans/PropertyDescriptor")}`, properties(vm, s.n).map((one) => make(J("beans/PropertyDescriptor"), "property", one))), getMethodDescriptors: () => new JArray(`[${J("beans/MethodDescriptor")}`, []) }, property: PROPERTY,
  group: { getName: (s) => s.n, getParent: () => null, activeCount: () => 1, enumerate: () => 0, getMaxPriority: () => 10, toString: (s) => `java.lang.ThreadGroup[name=${s.n},maxpri=10]` },
});

const SMALL = new Map(Object.entries({ Integer: "I", Long: "J", Short: "S", Byte: "B", Character: "C", Boolean: "Z" }));
const boxed = (vm, letter, value) => { const all = (vm.boxes ??= new Map()), id = letter + value; if (!all.has(id)) all.set(id, box(letter, value)); return all.get(id); };
export function wideCalls(calls) {
  const H = new Map();
  for (const [name, letter] of SMALL) { const type = J(`lang/${name}`), before = calls.get(`${type}.valueOf`); define(H, type, { valueOf: (s, a, vm, ref) => { const one = a[0]; if (a.length === 1 && (letter === "Z" ? typeof one !== "string" && one !== null : typeof one === "bigint" ? one >= -128n && one < 128n : typeof one === "number" && one >= -128 && one < 128)) return boxed(vm, letter, letter === "Z" ? Number(Boolean(one)) : one); const made = before(s, a, vm, ref); return letter === "Z" && made?.kind === "box" ? boxed(vm, "Z", Number(Boolean(made.n))) : made; } }); }
  define(H, HOLDER, HOLD);
  define(H, [J("util/concurrent/locks/AbstractOwnableSynchronizer"), J("util/concurrent/locks/AbstractQueuedLongSynchronizer")], HOLD);
  define(H, J("math/MathContext"), { "<init>": (s, a) => { s.kind = "mathcontext"; s.n = typeof a[0] === "number" ? a[0] : 34; s.mode = a[1] ? modeOf(a[1]) : "HALF_UP"; } });
  define(H, J("math/RoundingMode"), { values: () => new JArray(`[${J("math/RoundingMode")}`, MODES.map(roundingMode)), valueOf: (s, a, vm) => { const name = typeof a.at(-1) === "number" ? MODES[a.at(-1)] : a.at(-1); if (!MODES.includes(name)) throw vm.error(J("lang/IllegalArgumentException"), `No enum constant java.math.RoundingMode.${name}`); return roundingMode(name); } });
  define(H, U("Locale"), { "<init>": (s, a) => { s.kind = "locale"; s.n = locale(...a.map(String)).n; }, of: (s, a) => locale(...a.map(String)), getDefault: () => locale("en", "US"), setDefault: nothing, forLanguageTag: (s, a) => tagged(a[0]), getAvailableLocales: () => new JArray(`[${U("Locale")}`, [...LOCALES.values()].filter(Boolean).map((one) => locale(...one.split("_")))), getISOCountries: () => new JArray("[Ljava/lang/String;", [...COUNTRIES.keys()]), getISOLanguages: () => new JArray("[Ljava/lang/String;", [...LANGUAGES.keys()]) });
  define(H, J("text/NumberFormat"), DECIMAL_FORMATS);
  define(H, J("text/MessageFormat"), { format: (s, a, vm) => (s?.kind === "message" ? WIDE_KINDS.get("message").get("format")(s, a, vm) : messageOf(vm, a[0], items(vm, a[1]))) });
  for (const type of ["PrintWriter", "PrintStream", "OutputStreamWriter", "BufferedWriter", "BufferedOutputStream", "FilterOutputStream", "DataOutputStream"].map((name) => J(`io/${name}`))) { const before = calls.get(`${type}.<init>`); if (before) define(H, type, { "<init>": (s, a, vm, ref) => { if (a[0]?.kind !== "printer") return before(s, a, vm, ref); s.kind = "out"; s.n = printing(vm); return undefined; } }); }
  define(H, J("io/RandomAccessFile"), WRITES);
  define(H, J("nio/file/FileSystem"), { getPathMatcher: (s, a, vm) => { const at = String(a[0]).indexOf(":"), kind = a[0].slice(0, at), rest = a[0].slice(at + 1); if (at < 1) throw vm.error(J("lang/IllegalArgumentException")); return make(J("nio/file/PathMatcher"), "matching", kind === "glob" ? globShape(rest) : vm.world.compile(`(?:${rest})\\z`, 2, "") ?? null); } });
  define(H, J("beans/Introspector"), { getBeanInfo: (s, a) => make(J("beans/BeanInfo"), "beaninfo", a[0].n), decapitalize: (s, a) => (/^[A-Z]{2}/.test(a[0]) || !a[0] ? a[0] : a[0][0].toLowerCase() + a[0].slice(1)), flushCaches: nothing });
  define(H, J("beans/PropertyDescriptor"), { "<init>": (s, a, vm) => { s.kind = "property"; s.n = properties(vm, a[1]?.n).find((one) => one.name === a[0]) ?? { name: a[0], type: J("lang/Object") }; } });
  define(H, J("lang/ThreadGroup"), { "<init>": (s, a) => { s.kind = "group"; s.n = a.find((one) => typeof one === "string") ?? "main"; } });
  define(H, J("lang/Thread"), {
    getThreadGroup: () => make(J("lang/ThreadGroup"), "group", "main"), interrupt: (s, a, vm) => { const thread = vm.threads.find((one) => one.block && (one.mirror === s || one.object === s)); if (thread) { thread.raised = vm.error(J("lang/InterruptedException"), "sleep interrupted"); Object.assign(thread.block, { ready: () => true, value: () => null }); } else if (s.n && typeof s.n === "object") s.n.interrupted = true; },
    isInterrupted: (s) => Boolean(s.n?.interrupted),
  });
  define(H, U("StringJoiner"), { setEmptyValue: (s, a, vm) => { s.empty = show(vm, a[0]); return s; }, toString: (s) => (!s.n.parts.length && s.empty !== undefined ? s.empty : s.n.start + s.n.parts.join(s.n.between) + s.n.end) });
  define(H, J("nio/charset/Charset"), { forName: (s, a, vm) => { const name = charsetName(a[0]); if (!name) throw vm.error(J(`nio/charset/${/^[\w.:+-]+$/.test(a[0] ?? "") ? "UnsupportedCharset" : "IllegalCharsetName"}Exception`), String(a[0])); return make(J("nio/charset/Charset"), "charset", name); }, isSupported: (s, a) => charsetName(a[0]) !== null });
  define(H, U("HexFormat"), { formatHex: (s, a, vm) => { const bytes = [...unsigned(a.find((one) => one?.data))], [from = 0, to = bytes.length] = a.filter((one) => typeof one === "number"), style = s.n ?? {}, text = bytes.slice(from, to).map((one) => { const two = one.toString(16).padStart(2, "0"); return `${style.before ?? ""}${style.large ? two.toUpperCase() : two}${style.after ?? ""}`; }).join(style.between ?? ""); if (a[0]?.data) return text; vm.invoke(a[0], "append", [text]); return a[0]; }, ofDelimiter: (s, a) => make(U("HexFormat"), "hexformat", { between: a[0] }), withUpperCase: (s) => make(s.type, "hexformat", { ...s.n, large: true }), withLowerCase: (s) => make(s.type, "hexformat", { ...s.n, large: false }), withDelimiter: (s, a) => make(s.type, "hexformat", { ...s.n, between: a[0] }), withPrefix: (s, a) => make(s.type, "hexformat", { ...s.n, before: a[0] }), withSuffix: (s, a) => make(s.type, "hexformat", { ...s.n, after: a[0] }), parseHex: (s, a, vm) => { const text = show(vm, a[0]), style = s.n ?? {}, clean = [style.between, style.before, style.after].filter(Boolean).reduce((left, one) => left.replaceAll(one, ""), text); if (!/^(?:[0-9a-f]{2})*$/i.test(clean)) throw vm.error(J("lang/IllegalArgumentException"), `string is incorrect length: ${text.length}`); return vm.bytes(Uint8Array.from(clean.match(/../g) ?? [], (one) => parseInt(one, 16))); } });
  const remove = calls.get(`${J("nio/file/Files")}.delete`), removeAny = calls.get(`${J("nio/file/Files")}.deleteIfExists`), attributes = calls.get(`${J("nio/file/Files")}.readAttributes`), full = (vm, path) => vm.world.phone.path(path);
  const busy = (vm, path) => { if (vm.world.phone.isFolder(path) && inside(vm, full(vm, path))) throw vm.error(J("nio/file/DirectoryNotEmptyException"), String(path)); };
  define(H, J("nio/file/Files"), { delete: (s, a, vm, ref) => { busy(vm, a[0].n); return remove(s, a, vm, ref); }, deleteIfExists: (s, a, vm, ref) => { busy(vm, a[0].n); return removeAny(s, a, vm, ref); }, createDirectory: (s, a, vm) => { if (vm.world.phone.exists(a[0].n)) throw vm.error(J("nio/file/FileAlreadyExistsException"), String(a[0].n)); vm.world.phone.folders.add(a[0].n); return a[0]; }, getAttribute: (s, a, vm, ref) => { const name = String(a[1]).replace(/^\w+:/, ""), found = attributes?.(s, [a[0], { n: J("nio/file/attribute/BasicFileAttributes") }], vm, ref); const value = found && /^(?:size|isDirectory|isRegularFile|lastModifiedTime|creationTime|lastAccessTime|isSymbolicLink|isOther)$/.test(name) ? vm.invoke(found, name, []) : /^(?:hidden|readonly|system|archive)$/.test(name) ? false : null; return typeof value === "bigint" ? box("J", value) : typeof value === "boolean" ? boxed(vm, "Z", Number(value)) : value; } });
  const started = calls.get(`${J("math/BigDecimal")}.<init>`);
  define(H, J("math/BigDecimal"), { "<init>": (s, a, vm, ref) => { if (ref?.parameters?.[0] === "D") { if (!Number.isFinite(a[0])) throw vm.error(J("lang/NumberFormatException"), "Infinite or NaN"); s.kind = "decimal"; s.n = exactly(a[0]).n; } else started(s, a, vm, ref); if (a.at(-1)?.kind === "mathcontext") s.n = fit(vm, s, a.at(-1)).n; } });
  return H;
}
export const WIDE_STATICS = (id) => {
  const found = /^Ljava\/(?:util\/(Locale)|math\/(RoundingMode)|math\/(MathContext|BigDecimal)|lang\/(Boolean));\.(\w+)$/.exec(id);
  if (!found) return undefined;
  const name = found[5];
  if (found[1]) return LOCALES.has(name) ? () => locale(...LOCALES.get(name).split("_")) : undefined;
  if (found[2]) return MODES.includes(name) ? () => roundingMode(name) : undefined;
  if (found[3] === "BigDecimal") { const n = new Map([["ZERO", 0n], ["ONE", 1n], ["TWO", 2n], ["TEN", 10n]]).get(name); return n === undefined ? undefined : () => decimal(n, 0); }
  if (found[3]) { const size_ = new Map([["DECIMAL32", 7], ["DECIMAL64", 16], ["DECIMAL128", 34], ["UNLIMITED", 0]]).get(name); return size_ === undefined ? undefined : () => Object.assign(make(J("math/MathContext"), "mathcontext", size_), { mode: name === "UNLIMITED" ? "HALF_UP" : "HALF_EVEN" }); }
  return name === "TRUE" || name === "FALSE" ? (vm_) => boxed(vm_, "Z", name === "TRUE" ? 1 : 0) : undefined;
};
