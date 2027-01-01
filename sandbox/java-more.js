import { define, entries, init, items, iterate, KINDS, list, make, mapPut, newMap, newSet, readAll, runTask, show, unsigned } from "./phone-java.js";
import { native, stream } from "./java-library.js";
import { JArray, JObject } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const T = (name) => J(`time/${name}`);
const kinds = (given) => new Map(Object.entries(given).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));
const same = (s) => s;
const nothing = () => {};
const run = (vm, fn, name, ...args) => { if (!fn) throw vm.error(J("lang/NullPointerException"), `Called ${name} of nothing`); return vm.invoke(fn, name, args); };

const tens = (n) => 10n ** BigInt(Math.max(0, Math.min(n, 5000)));
const decimal = (u, d) => make(J("math/BigDecimal"), "decimal", { u, d });
const parseDecimal = (vm, given) => {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(String(given));
  if (!match || !(match[2] || match[3])) throw vm.error(J("lang/NumberFormatException"), String(given));
  const u = BigInt(`${match[2]}${match[3] ?? ""}` || "0");
  return { u: match[1] === "-" ? -u : u, d: (match[3]?.length ?? 0) - Math.max(-5000, Math.min(5000, Number(match[4] ?? 0))) };
};
const decimalFrom = (vm, value, scale) => {
  if (value?.kind === "decimal") return value.n;
  if (value?.kind === "big") return { u: value.n, d: scale ?? 0 };
  if (typeof value === "bigint") return { u: value, d: scale ?? 0 };
  return parseDecimal(vm, value?.kind === "box" ? value.n : value ?? 0);
};
const align = (x, y) => { const d = Math.max(x.d, y.d); return [x.u * tens(d - x.d), y.u * tens(d - y.d), d]; };
const rounded = (u, by, mode) => {
  if (!by) return u;
  const negative = u < 0n, size = negative ? -u : u, whole = size / by, rest = size % by, twice = rest * 2n;
  const up = { UP: rest > 0n, CEILING: rest > 0n && !negative, FLOOR: rest > 0n && negative, HALF_UP: twice >= by, HALF_DOWN: twice > by, HALF_EVEN: twice > by || twice === by && whole % 2n === 1n }[mode] ?? false;
  return (negative ? -1n : 1n) * (whole + (up ? 1n : 0n));
};
const MODES = ["UP", "DOWN", "CEILING", "FLOOR", "HALF_UP", "HALF_DOWN", "HALF_EVEN", "UNNECESSARY"];
const modeOf = (vm, value) => (typeof value === "number" ? MODES[value] : value ? show(vm, value) : "HALF_UP");
const scaled = (n, d, mode) => (d >= n.d ? decimal(n.u * tens(d - n.d), d) : decimal(rounded(n.u, tens(n.d - d), mode), d));
const decimalText = ({ u, d }) => {
  if (d <= 0) return String(u * tens(-d));
  const text = String(u < 0n ? -u : u).padStart(d + 1, "0");
  return `${u < 0n ? "-" : ""}${text.slice(0, -d)}.${text.slice(-d)}`;
};
const toNumber = (n) => Number(decimalText(n));
const divide = (s, a, vm) => {
  const x = s.n, y = a[0].n;
  if (y.u === 0n) throw vm.error(J("lang/ArithmeticException"), "/ by zero");
  const wanted = typeof a[1] === "number" ? a[1] : a[1]?.kind === "mathcontext" ? a[1].n + 2 : a.length === 1 ? Math.max(x.d - y.d, 20) : x.d;
  const top = x.u * tens(wanted + y.d - x.d + 1), under = y.u * tens(x.d - wanted - y.d - 1) , sign = under < 0n ? -1n : 1n;
  return decimal(rounded(top * sign, under * sign * 10n, modeOf(vm, typeof a[1] === "number" ? a[2] : a[1]?.kind === "mathcontext" ? null : a[1])), wanted);
};
const stripped = (n) => { let { u, d } = n; if (u === 0n) return decimal(0n, 0); while (d > -5000 && u % 10n === 0n) { u /= 10n; d--; } return decimal(u, d); };

const newFormat = (pattern = "#,##0.###") => {
  const plain = pattern.split(";")[0], body = plain.replace(/'[^']*'/g, "").replace(/[^#0.,%]/g, ""), [whole, part = ""] = body.split(".");
  return make(J("text/DecimalFormat"), "numberformat", { before: /^[^#0.,]*/.exec(plain)[0].replace(/'/g, ""), after: /[^#0.,]*$/.exec(plain)[0].replace(/'/g, ""), most: part.length, least: (part.match(/0/g) ?? []).length, digits: (whole.match(/0/g) ?? []).length, groups: whole.includes(","), percent: body.includes("%") });
};
const numberText = (n, value) => {
  const size = Math.abs(value) * (n.percent ? 100 : 1);
  if (!Number.isFinite(size)) return Number.isNaN(size) ? "NaN" : value < 0 ? "-∞" : "∞";
  let [whole, part = ""] = size.toFixed(Math.min(n.most, 20)).split(".");
  while (part.length > n.least && part.endsWith("0")) part = part.slice(0, -1);
  whole = whole.replace(/^0+(?=\d)/, "").padStart(n.digits, "0");
  if (n.groups) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 && /[1-9]/.test(whole + part) ? "-" : ""}${n.before}${whole}${part ? `.${part}` : ""}${n.after}`;
};
const asNumber = (value) => (value?.kind === "decimal" ? toNumber(value.n) : Number(value?.n?.value ?? value?.n ?? value ?? 0));

const DAY = 864e5;
const at = (type, ms) => make(T(type), "time", ms);
const named = (type, names, i) => make(T(type), "named", { name: names[i], i: i + 1 });
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const changed = (s, change) => { const date = new Date(s.n); change(date); return make(s.type, "time", date.getTime()); };
const TIME = {
  getMonth: (s) => named("Month", MONTHS, new Date(s.n).getUTCMonth()), getDayOfWeek: (s) => named("DayOfWeek", DAYS, (new Date(s.n).getUTCDay() + 6) % 7), getDayOfYear: (s) => Math.floor((s.n - Date.UTC(new Date(s.n).getUTCFullYear(), 0, 1)) / DAY) + 1, lengthOfMonth: (s) => new Date(Date.UTC(new Date(s.n).getUTCFullYear(), new Date(s.n).getUTCMonth() + 1, 0)).getUTCDate(), isLeapYear: (s) => new Date(Date.UTC(new Date(s.n).getUTCFullYear(), 1, 29)).getUTCMonth() === 1,
  withNano: (s) => make(s.type, "time", Math.floor(s.n / 1000) * 1000), withSecond: (s, a) => changed(s, (d) => d.setUTCSeconds(a[0])), withMinute: (s, a) => changed(s, (d) => d.setUTCMinutes(a[0])), withHour: (s, a) => changed(s, (d) => d.setUTCHours(a[0])), withDayOfMonth: (s, a) => changed(s, (d) => d.setUTCDate(a[0])), withMonth: (s, a) => changed(s, (d) => d.setUTCMonth(a[0] - 1)), withYear: (s, a) => changed(s, (d) => d.setUTCFullYear(a[0])),
  plusMonths: (s, a) => changed(s, (d) => d.setUTCMonth(d.getUTCMonth() + Number(a[0]))), minusMonths: (s, a) => changed(s, (d) => d.setUTCMonth(d.getUTCMonth() - Number(a[0]))), plusYears: (s, a) => changed(s, (d) => d.setUTCFullYear(d.getUTCFullYear() + Number(a[0]))), minusYears: (s, a) => changed(s, (d) => d.setUTCFullYear(d.getUTCFullYear() - Number(a[0]))), plusWeeks: (s, a) => make(s.type, "time", s.n + 7 * DAY * Number(a[0])), minusWeeks: (s, a) => make(s.type, "time", s.n - 7 * DAY * Number(a[0])), plusNanos: (s, a) => make(s.type, "time", s.n + Number(a[0]) / 1e6), minusNanos: (s, a) => make(s.type, "time", s.n - Number(a[0]) / 1e6),
  getZone: () => make(T("ZoneId"), "zone", "UTC"), getOffset: () => make(T("ZoneOffset"), "zone", "Z"), withZoneSameLocal: same, toOffsetDateTime: (s) => at("OffsetDateTime", s.n), toZonedDateTime: (s) => at("ZonedDateTime", s.n), getChronology: () => null,
};

const listIterator = (vm, target, values, start = 0) => make(U("ListIterator"), "listiterator", { target, values, at: start, last: -1 });
const LIST_ITERATOR = {
  hasNext: (s) => s.n.at < s.n.values.length, next: (s, a, vm) => { if (s.n.at >= s.n.values.length) throw vm.error(U("NoSuchElementException")); return s.n.values[(s.n.last = s.n.at++)] ?? null; }, hasPrevious: (s) => s.n.at > 0, previous: (s, a, vm) => { if (s.n.at <= 0) throw vm.error(U("NoSuchElementException")); return s.n.values[(s.n.last = --s.n.at)] ?? null; }, nextIndex: (s) => s.n.at, previousIndex: (s) => s.n.at - 1,
  set: (s, a) => { if (s.n.last >= 0) s.n.values[s.n.last] = a[0]; }, add: (s, a) => { s.n.values.splice(s.n.at++, 0, a[0]); s.n.last = -1; }, remove: (s, a, vm) => { if (s.n.last < 0) throw vm.error(J("lang/IllegalStateException")); s.n.values.splice(s.n.last, 1); if (s.n.last < s.n.at) s.n.at--; s.n.last = -1; }, forEachRemaining: (s, a, vm) => { while (s.n.at < s.n.values.length) run(vm, a[0], "accept", s.n.values[s.n.at++] ?? null); },
};
const big = (n) => make(J("math/BigInteger"), "big", n);
const lengthOf = (n) => (n < 0n ? -n - 1n : n).toString(2).replace(/^0$/, "").length;

const VIEWS = { "[S": [2, "getInt16", "setInt16"], "[C": [2, "getUint16", "setUint16"], "[I": [4, "getInt32", "setInt32"], "[J": [8, "getBigInt64", "setBigInt64"], "[F": [4, "getFloat32", "setFloat32"], "[D": [8, "getFloat64", "setFloat64"] };
const viewPlace = (vm, s, a) => { const data = unsigned(a[0]?.kind === "buffer" ? null : a[0]), [size, read, write] = VIEWS[s.n.type] ?? VIEWS["[I"]; if (a[1] < 0 || a[1] + size > data.length) throw vm.error(J("lang/IndexOutOfBoundsException"), `Index ${a[1]} out of bounds for length ${data.length}`); return { view: new DataView(data.buffer, data.byteOffset, data.length), read, write }; };
const newBuffer = (type, letter, values) => make(J(`nio/${type}`), "numbers", { values, at: 0, limit: values.length, letter });
const viewed = (name, letter, size, read) => (s, a, vm) => { const { data, at: from, limit, little } = s.n, view = new DataView(data.buffer, data.byteOffset, data.length); vm.charge(limit - from); return newBuffer(name, letter, Array.from({ length: Math.floor((limit - from) / size) }, (_, i) => view[read](from + i * size, little))); };
const NUMBERS = {
  get: (s, a) => { if (a[0]?.data) { for (let i = 0; i < (a[2] ?? a[0].data.length); i++) a[0].data[(a[1] ?? 0) + i] = s.n.values[s.n.at++] ?? 0; return s; } return s.n.values[a.length ? a[0] : s.n.at++] ?? 0; }, put: (s, a) => { if (a[0]?.data) for (const v of a[0].data) s.n.values[s.n.at++] = v; else if (a.length > 1) [, s.n.values[a[0]]] = a; else [s.n.values[s.n.at++]] = a; return s; },
  position: (s, a) => { if (!a.length) return s.n.at; [s.n.at] = a; return s; }, limit: (s, a) => { if (!a.length) return s.n.limit; [s.n.limit] = a; return s; }, capacity: (s) => s.n.values.length, remaining: (s) => s.n.limit - s.n.at, hasRemaining: (s) => s.n.at < s.n.limit, flip: (s) => { s.n.limit = s.n.at; s.n.at = 0; return s; }, rewind: (s) => { s.n.at = 0; return s; }, clear: (s) => { s.n.at = 0; s.n.limit = s.n.values.length; return s; }, duplicate: (s) => make(s.type, "numbers", { ...s.n }), asReadOnlyBuffer: (s) => make(s.type, "numbers", { ...s.n }), slice: (s) => newBuffer(s.type.slice(10, -1), s.n.letter, s.n.values.slice(s.n.at, s.n.limit)), isDirect: () => true, hasArray: () => false, order: () => null,
};
const LOG = { getLevel: () => null, getHandlers: () => new JArray("[Ljava/util/logging/Handler;", []), getParent: () => null, isLoggable: () => true, getUseParentHandlers: () => true, getResourceBundleName: () => null, getResourceBundle: () => null, getFilter: () => null };
for (const name of ["info", "severe", "warning", "fine", "finer", "finest", "config", "log", "logp", "entering", "exiting", "throwing", "setParent", "setLevel", "addHandler", "removeHandler", "setUseParentHandlers", "setFilter"]) LOG[name] = nothing;

const spell = (type, value) => (type === "C" ? String.fromCharCode(value) : type === "Z" ? (value ? "true" : "false") : String(value));
const TEXT_REF = { parameters: ["Ljava/lang/String;"] };
const spelled = (kind, name, ending = "") => (s, a, vm, ref) => {
  const type = ref?.parameters?.[0];
  if (a.length === 1 && /^[IJSBCZ]$/.test(type ?? "")) return KINDS.get(kind).get(name)(s, [spell(type, a[0]) + ending], vm, TEXT_REF);
  if (a.length === 1 && type === "[C") return KINDS.get(kind).get(name)(s, [String.fromCharCode(...a[0].data) + ending], vm, TEXT_REF);
  return KINDS.get(kind).get(ending ? "println" : name)(s, a, vm, ref);
};

export const MORE_KINDS = kinds({
  text: { append: (s, a, vm, ref) => KINDS.get("text").get("append")(s, a[0] === 0 && a.length === 1 && /^[ISB]$/.test(ref?.parameters?.[0] ?? "") ? ["0"] : a, vm, ref), insert: (s, a, vm, ref) => { const type = ref?.parameters?.[1] ?? ""; return KINDS.get("text").get("insert")(s, /^[IJSBCZ]$/.test(type) ? [a[0], spell(type, a[1])] : type === "[C" ? [a[0], String.fromCharCode(...a[1].data)] : a, vm, { parameters: ["I", "Ljava/lang/String;"] }); } },
  printer: { print: spelled("printer", "print"), println: spelled("printer", "print", "\n") },
  out: { print: spelled("out", "print"), println: spelled("out", "print", "\n") },
  decimal: {
    add: (s, a) => { const [x, y, d] = align(s.n, a[0].n); return decimal(x + y, d); }, subtract: (s, a) => { const [x, y, d] = align(s.n, a[0].n); return decimal(x - y, d); }, multiply: (s, a) => decimal(s.n.u * a[0].n.u, s.n.d + a[0].n.d), divide, remainder: (s, a, vm) => { const [x, y, d] = align(s.n, a[0].n); if (!y) throw vm.error(J("lang/ArithmeticException"), "Division by zero"); return decimal(x % y, d); }, pow: (s, a) => decimal(s.n.u ** BigInt(Math.max(0, Math.min(a[0], 1000))), s.n.d * a[0]), negate: (s) => decimal(-s.n.u, s.n.d), abs: (s) => decimal(s.n.u < 0n ? -s.n.u : s.n.u, s.n.d),
    compareTo: (s, a) => { const [x, y] = align(s.n, a[0].n); return x < y ? -1 : x > y ? 1 : 0; }, equals: (s, a) => a[0]?.kind === "decimal" && s.n.u === a[0].n.u && s.n.d === a[0].n.d, hashCode: (s) => Number(BigInt.asIntN(32, s.n.u * 31n + BigInt(s.n.d))), signum: (s) => (s.n.u > 0n ? 1 : s.n.u < 0n ? -1 : 0), min: (s, a) => { const [x, y] = align(s.n, a[0].n); return x <= y ? s : a[0]; }, max: (s, a) => { const [x, y] = align(s.n, a[0].n); return x >= y ? s : a[0]; },
    setScale: (s, a, vm) => scaled(s.n, a[0], modeOf(vm, a[1])), scale: (s) => s.n.d, precision: (s) => String(s.n.u < 0n ? -s.n.u : s.n.u).length, unscaledValue: (s) => big(s.n.u), round: same, stripTrailingZeros: (s) => stripped(s.n), movePointLeft: (s, a) => decimal(s.n.u, s.n.d + a[0]), movePointRight: (s, a) => decimal(s.n.u, s.n.d - a[0]), toString: (s) => decimalText(s.n), toPlainString: (s) => decimalText(s.n), toEngineeringString: (s) => decimalText(s.n), toBigInteger: (s) => big(scaled(s.n, 0, "DOWN").n.u),
    intValue: (s) => Number(BigInt.asIntN(32, scaled(s.n, 0, "DOWN").n.u)), longValue: (s) => BigInt.asIntN(64, scaled(s.n, 0, "DOWN").n.u), doubleValue: (s) => toNumber(s.n), floatValue: (s) => Math.fround(toNumber(s.n)), intValueExact: (s) => Number(BigInt.asIntN(32, scaled(s.n, 0, "DOWN").n.u)), longValueExact: (s) => BigInt.asIntN(64, scaled(s.n, 0, "DOWN").n.u),
  },
  big: { and: (s, a) => big(s.n & a[0].n), or: (s, a) => big(s.n | a[0].n), xor: (s, a) => big(s.n ^ a[0].n), not: (s) => big(~s.n), andNot: (s, a) => big(s.n & ~a[0].n), testBit: (s, a) => (s.n >> BigInt(a[0])) & 1n ? 1 : 0, setBit: (s, a) => big(s.n | (1n << BigInt(Math.min(a[0], 100000)))), bitLength: (s) => lengthOf(s.n), max: (s, a) => (s.n >= a[0].n ? s : a[0]), min: (s, a) => (s.n <= a[0].n ? s : a[0]), doubleValue: (s) => Number(s.n), floatValue: (s) => Number(s.n), intValueExact: (s) => Number(BigInt.asIntN(32, s.n)), longValueExact: (s) => BigInt.asIntN(64, s.n), hashCode: (s) => Number(BigInt.asIntN(32, s.n)), sqrt: (s) => { if (s.n < 2n) return s; let x = 1n << BigInt((lengthOf(s.n) + 1) >> 1); for (;;) { const y = (x + s.n / x) >> 1n; if (y >= x) return big(x); x = y; } } },
  numberformat: { format: (s, a, vm) => { const text = numberText(s.n, asNumber(a[0])); if (!a[1]) return text; vm.invoke(a[1], "append", [text]); return a[1]; }, parse: (s, a, vm) => { const value = Number(String(a[0]).replace(/[^\d.eE+-]/g, "")); if (Number.isNaN(value)) throw vm.error(J("text/ParseException"), `Unparseable number: "${a[0]}"`); return make(J("lang/Double"), "box", value); }, setMaximumFractionDigits: (s, a) => { [s.n.most] = a; s.n.least = Math.min(s.n.least, a[0]); }, setMinimumFractionDigits: (s, a) => { [s.n.least] = a; s.n.most = Math.max(s.n.most, a[0]); }, setMinimumIntegerDigits: (s, a) => { [s.n.digits] = a; }, setMaximumIntegerDigits: nothing, setGroupingUsed: (s, a) => { s.n.groups = Boolean(a[0]); }, setGroupingSize: nothing, setRoundingMode: nothing, setDecimalFormatSymbols: nothing, setParseBigDecimal: nothing, setNegativePrefix: nothing, setPositivePrefix: nothing, setParseIntegerOnly: nothing, applyPattern: (s, a) => { s.n = newFormat(a[0]).n; }, getDecimalFormatSymbols: () => make(J("text/DecimalFormatSymbols"), "symbols", null), setDecimalSeparatorAlwaysShown: nothing, clone: (s) => make(s.type, "numberformat", { ...s.n }) },
  symbols: { getDecimalSeparator: () => 46, getGroupingSeparator: () => 44, getMinusSign: () => 45, setDecimalSeparator: nothing, setGroupingSeparator: nothing, setMinusSign: nothing, setPercent: nothing, setInfinity: nothing, setNaN: nothing, setExponentSeparator: nothing },
  time: TIME,
  named: { getValue: (s) => s.n.i, ordinal: (s) => s.n.i - 1, name: (s) => s.n.name, toString: (s) => s.n.name, getDisplayName: (s) => s.n.name[0] + s.n.name.slice(1).toLowerCase(), equals: (s, a) => s.n.name === a[0]?.n?.name, hashCode: (s) => s.n.i, compareTo: (s, a) => s.n.i - a[0].n.i },
  duration: { minus: (s, a) => make(s.type, "duration", s.n - (a[0]?.n ?? 0)), multipliedBy: (s, a) => make(s.type, "duration", s.n * Number(a[0])), dividedBy: (s, a) => (typeof a[0] === "object" ? BigInt(Math.trunc(s.n / (a[0].n || 1))) : make(s.type, "duration", s.n / (Number(a[0]) || 1))), negated: (s) => make(s.type, "duration", -s.n), abs: (s) => make(s.type, "duration", Math.abs(s.n)), equals: (s, a) => s.n === a[0]?.n, hashCode: (s) => s.n | 0, getNano: (s) => Math.trunc((s.n % 1000) * 1e6), plusMillis: (s, a) => make(s.type, "duration", s.n + Number(a[0])), plusSeconds: (s, a) => make(s.type, "duration", s.n + 1e3 * Number(a[0])), plusMinutes: (s, a) => make(s.type, "duration", s.n + 6e4 * Number(a[0])), plusHours: (s, a) => make(s.type, "duration", s.n + 36e5 * Number(a[0])), plusDays: (s, a) => make(s.type, "duration", s.n + DAY * Number(a[0])), minusMillis: (s, a) => make(s.type, "duration", s.n - Number(a[0])), minusSeconds: (s, a) => make(s.type, "duration", s.n - 1e3 * Number(a[0])), toDaysPart: (s) => BigInt(Math.floor(s.n / DAY)), toHoursPart: (s) => Math.floor(s.n / 36e5) % 24, toMinutesPart: (s) => Math.floor(s.n / 6e4) % 60, toSecondsPart: (s) => Math.floor(s.n / 1e3) % 60, toMillisPart: (s) => Math.floor(s.n) % 1000 },
  timebuilder: { appendPattern: (s, a) => { s.n.text += a[0]; return s; }, appendLiteral: (s, a, vm) => { s.n.text += `'${typeof a[0] === "number" ? String.fromCharCode(a[0]) : show(vm, a[0])}'`; return s; }, toFormatter: (s) => make(T("format/DateTimeFormatter"), "timeformat", s.n.text || null) },
  timeformat: { parse: (s, a, vm) => { const ms = Date.parse(show(vm, a[0])); if (Number.isNaN(ms)) throw vm.error(T("format/DateTimeParseException"), show(vm, a[0])); return at("ZonedDateTime", ms); }, toString: (s) => s.n ?? "", withResolverStyle: same },
  zone: { equals: (s, a) => s.n === a[0]?.n, hashCode: (s) => s.n.length, getRules: () => make(T("zone/ZoneRules"), "zonerules", null), getTotalSeconds: () => 0, normalized: same },
  zonerules: { getOffset: () => make(T("ZoneOffset"), "zone", "Z"), isDaylightSavings: () => false, isFixedOffset: () => true },
  filetime: { equals: (s, a) => s.n === a[0]?.n, hashCode: (s) => s.n | 0, toInstant: (s) => at("Instant", s.n), to: (s, a) => BigInt(Math.trunc(s.n / (a[0]?.n || 1))) },
  listiterator: LIST_ITERATOR,
  list: { listIterator: (s, a, vm) => listIterator(vm, s, items(vm, s), a[0] ?? 0), reversed: (s, a, vm) => list([...items(vm, s)].reverse()), spliterator: (s, a, vm) => make(U("Spliterator"), "splitter", { values: [...items(vm, s)], at: 0 }) },
  set: { spliterator: (s, a, vm) => make(U("Spliterator"), "splitter", { values: [...items(vm, s)], at: 0 }) },
  splitter: { tryAdvance: (s, a, vm) => { if (s.n.at >= s.n.values.length) return false; run(vm, a[0], "accept", s.n.values[s.n.at++]); return true; }, forEachRemaining: (s, a, vm) => { while (s.n.at < s.n.values.length) run(vm, a[0], "accept", s.n.values[s.n.at++]); }, estimateSize: (s) => BigInt(s.n.values.length - s.n.at), getExactSizeIfKnown: (s) => BigInt(s.n.values.length - s.n.at), trySplit: () => null, characteristics: () => 0x40, hasCharacteristics: () => false },
  stream: { flatMapToInt: (s, a, vm) => stream(s.n.flatMap((v) => run(vm, a[0], "apply", v)?.n ?? []), "I"), flatMapToObj: (s, a, vm) => stream(s.n.flatMap((v) => run(vm, a[0], "apply", v)?.n ?? [])), mapMulti: (s, a, vm) => { const out = []; for (const v of s.n) run(vm, a[0], "accept", v, native(J("util/function/Consumer"), (name, [one]) => { out.push(one); return null; })); return stream(out); }, summaryStatistics: (s) => make(U("IntSummaryStatistics"), "summary", s.n.map(Number)), spliterator: (s) => make(U("Spliterator"), "splitter", { values: [...s.n], at: 0 }), isParallel: () => false },
  summary: { getMax: (s) => Math.max(-2147483648, ...s.n.slice(0, 50000)), getMin: (s) => Math.min(2147483647, ...s.n.slice(0, 50000)), getCount: (s) => BigInt(s.n.length), getSum: (s) => BigInt(Math.trunc(s.n.reduce((x, y) => x + y, 0))), getAverage: (s) => (s.n.length ? s.n.reduce((x, y) => x + y, 0) / s.n.length : 0) },
  owncollector: { supplier: (s) => s.n.supplier, accumulator: (s) => s.n.accumulator, combiner: (s) => s.n.combiner, finisher: (s) => s.n.finisher, characteristics: () => newSet([]) },
  latch: { availablePermits: (s) => Number(s.n) || 0, drainPermits: (s) => { const left = Number(s.n) || 0; s.n = 0; return left; }, hasQueuedThreads: () => false },
  reader: { transferTo: (s, a, vm) => { const text = s.n.text.slice(s.n.at); s.n.at = s.n.text.length; run(vm, a[0], "write", text); return BigInt(text.length); } },
  buffer: { asIntBuffer: viewed("IntBuffer", "I", 4, "getInt32"), asFloatBuffer: viewed("FloatBuffer", "F", 4, "getFloat32"), asLongBuffer: viewed("LongBuffer", "J", 8, "getBigInt64"), asShortBuffer: viewed("ShortBuffer", "S", 2, "getInt16"), asCharBuffer: viewed("CharBuffer", "C", 2, "getUint16"), asDoubleBuffer: viewed("DoubleBuffer", "D", 8, "getFloat64") },
  numbers: NUMBERS,
  byteview: { get: (s, a, vm) => { const { view, read } = viewPlace(vm, s, a); return view[read](a[1], s.n.little); }, set: (s, a, vm) => { const { view, write } = viewPlace(vm, s, a); view[write](a[1], a[2], s.n.little); } },
  factory: { generatePublic: (s, a) => make(J("security/interfaces/RSAPublicKey"), "key", { key: a[0]?.n?.key ?? new Uint8Array(), name: s.n }), generatePrivate: (s, a) => make(J("security/interfaces/RSAPrivateKey"), "key", { key: a[0]?.n?.key ?? new Uint8Array(), name: s.n }), generateCertificate: (s, a, vm) => { if (a[0]) readAll(vm, a[0]); return make(J("security/cert/X509Certificate"), "certificate", null); }, generateCertificates: () => list([]), getAlgorithm: (s) => s.n, getType: (s) => s.n },
  hasher: { reset: nothing },
});

export const messageText = (vm, pattern, values) => String(pattern).replace(/'([^']*)'|\{(\d+)[^}]*\}/g, (whole, quoted, index) => (index === undefined ? quoted || "'" : Number(index) < values.length ? show(vm, values[index]) : whole));

export function moreCalls() {
  const H = new Map();
  const D = J("math/BigDecimal");
  define(H, D, { "<init>": init("decimal", (a, vm) => decimalFrom(vm, a[0]?.data ? String.fromCharCode(...a[0].data) : a[0], a[1])), valueOf: (s, a, vm) => { const { u, d } = decimalFrom(vm, a[0], a[1]); return decimal(u, d); } });
  define(H, J("math/MathContext"), { "<init>": init("mathcontext", (a) => a[0] || 34), getPrecision: (s) => s.n });
  define(H, J("text/DecimalFormat"), { "<init>": (s, a) => { s.kind = "numberformat"; s.n = newFormat(a[0]).n; }, getInstance: () => newFormat(), getNumberInstance: () => newFormat() });
  define(H, J("text/NumberFormat"), { getInstance: () => newFormat(), getNumberInstance: () => newFormat(), getIntegerInstance: () => newFormat("#,##0"), getPercentInstance: () => newFormat("#,##0%"), getCurrencyInstance: () => newFormat("$#,##0.00"), getCompactNumberInstance: () => newFormat("0") });
  define(H, J("text/DecimalFormatSymbols"), { "<init>": init("symbols", () => null), getInstance: () => make(J("text/DecimalFormatSymbols"), "symbols", null) });
  define(H, J("text/MessageFormat"), { "<init>": init("message", (a) => a[0]), format: (s, a, vm) => (s?.kind === "message" ? messageText(vm, s.n, items(vm, a[0])) : messageText(vm, a[0], items(vm, a[1]))) });
  const offset = () => make(T("ZoneOffset"), "zone", "Z");
  define(H, T("ZoneOffset"), { of: offset, ofHours: offset, ofHoursMinutes: offset, ofTotalSeconds: offset });
  define(H, T("ZoneId"), { getAvailableZoneIds: () => newSet(["UTC", "Europe/London", "America/New_York"]) });
  for (const name of ["Instant", "LocalDateTime", "LocalDate", "LocalTime", "ZonedDateTime", "OffsetDateTime"]) define(H, T(name), { from: (s, a) => at(name, a[0].n), ofEpochDay: (s, a) => at(name, Number(a[0]) * DAY) });
  define(H, T("Duration"), { of: (s, a) => make(T("Duration"), "duration", Number(a[0]) * (Number(a[1]?.n) || 1000)), parse: (s, a, vm) => { const part = /^PT?(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/i.exec(show(vm, a[0])); if (!part) throw vm.error(T("format/DateTimeParseException"), "Text cannot be parsed to a Duration"); return make(T("Duration"), "duration", (Number(part[1]) || 0) * DAY + (Number(part[2]) || 0) * 36e5 + (Number(part[3]) || 0) * 6e4 + (Number(part[4]) || 0) * 1e3); } });
  define(H, T("format/DateTimeFormatterBuilder"), { "<init>": init("timebuilder", () => ({ text: "" })), parseCaseInsensitive: same, parseLenient: same, optionalStart: same, optionalEnd: same, appendFraction: same, appendOffsetId: same, parseDefaulting: same });
  define(H, J("nio/file/attribute/FileTime"), { from: (s, a) => make(J("nio/file/attribute/FileTime"), "filetime", typeof a[0] === "object" ? a[0].n : Number(a[0]) * (a[1]?.n ?? 1)), fromMillis: (s, a) => make(J("nio/file/attribute/FileTime"), "filetime", Number(a[0])) });
  define(H, U("Spliterators"), { spliterator: (s, a, vm) => make(U("Spliterator"), "splitter", { values: a[0]?.kind === "iterator" ? a[0].n.list.slice(a[0].n.at) : [...items(vm, a[0])], at: 0 }), spliteratorUnknownSize: (s, a, vm) => { const values = []; while (values.length < 20000 && run(vm, a[0], "hasNext")) values.push(run(vm, a[0], "next")); return make(U("Spliterator"), "splitter", { values, at: 0 }); }, iterator: (s, a) => iterate(a[0].n.values.slice(a[0].n.at)), emptySpliterator: () => make(U("Spliterator"), "splitter", { values: [], at: 0 }) });
  define(H, U("stream/StreamSupport"), { stream: (s, a, vm) => { if (a[0]?.kind === "splitter") return stream(a[0].n.values.slice(a[0].n.at)); const values = []; const take = native(U("function/Consumer"), (name, [one]) => { values.push(one); return null; }); for (let i = 0; a[0] && i < 20000 && run(vm, a[0], "tryAdvance", take); i++); return stream(values); } });
  define(H, U("stream/Collector"), { of: (s, a, vm) => {
    const finish = a[3] && !(a[3] instanceof JArray) && vm.isInstance(a[3], U("function/Function")) ? a[3] : null;
    return make(U("stream/Collector"), "collector", (_, values) => { const box = run(vm, a[0], "get"); for (const value of values) run(vm, a[1], "accept", box, value); return finish ? run(vm, finish, "apply", box) : box; });
  } });
  define(H, U("HashMap"), { newHashMap: () => newMap() });
  define(H, U("HashSet"), { newHashSet: () => newSet([]) });
  define(H, U("LinkedHashMap"), { newLinkedHashMap: () => newMap([], U("LinkedHashMap")) });
  define(H, U("Objects"), { checkFromIndexSize: (s, a, vm) => { if (a[0] < 0 || a[1] < 0 || a[0] + a[1] > a[2]) throw vm.error(J("lang/IndexOutOfBoundsException"), `Range [${a[0]}, ${a[0]} + ${a[1]}) out of bounds for length ${a[2]}`); return a[0]; }, checkFromToIndex: (s, a, vm) => { if (a[0] < 0 || a[0] > a[1] || a[1] > a[2]) throw vm.error(J("lang/IndexOutOfBoundsException"), `Range [${a[0]}, ${a[1]}) out of bounds for length ${a[2]}`); return a[0]; } });
  define(H, U("concurrent/atomic/LongAdder"), { "<init>": init("adder", () => 0n), add: (s, a) => { s.n += BigInt(a[0]); }, increment: (s) => { s.n++; }, decrement: (s) => { s.n--; }, sum: (s) => s.n, longValue: (s) => s.n, intValue: (s) => Number(BigInt.asIntN(32, s.n)), reset: (s) => { s.n = 0n; }, sumThenReset: (s) => { const { n } = s; s.n = 0n; return n; }, toString: (s) => String(s.n) });
  define(H, J("lang/invoke/MethodHandles"), { byteArrayViewVarHandle: (s, a, vm) => make(J("lang/invoke/VarHandle"), "byteview", { type: a[0].n, little: /LITTLE/.test(show(vm, a[1])) }), byteBufferViewVarHandle: (s, a, vm) => make(J("lang/invoke/VarHandle"), "byteview", { type: a[0].n, little: /LITTLE/.test(show(vm, a[1])) }) });
  define(H, J("security/KeyFactory"), { getInstance: (s, a) => make(J("security/KeyFactory"), "factory", a[0]) });
  define(H, J("security/cert/CertificateFactory"), { getInstance: (s, a) => make(J("security/cert/CertificateFactory"), "factory", a[0]) });
  define(H, U("logging/Logger"), LOG);
  define(H, J("security/DigestOutputStream"), { on: nothing, flush: nothing });
  define(H, J("io/FilterOutputStream"), { on: nothing });
  define(H, J("io/FilterWriter"), { "<init>": (s, a) => { s.kind = "wrapwriter"; [s.n] = a; }, write: (s, a, vm) => { run(vm, s.n, "write", ...a); }, append: (s, a, vm) => { run(vm, s.n, "append", ...a); return s; }, flush: (s, a, vm) => { run(vm, s.n, "flush"); }, close: (s, a, vm) => { run(vm, s.n, "close"); } });
  define(H, J("awt/Color"), { decode: (s, a, vm) => { const value = Number(String(a[0]).replace("#", "0x")); if (Number.isNaN(value)) throw vm.error(J("lang/NumberFormatException"), a[0]); return make(J("awt/Color"), "", { color: value | -16777216 }); }, getHSBColor: (s, a, vm) => { const [hue, soft, light] = a.map(Number), part = (n) => { const k = (n + hue * 6) % 6; return Math.round(255 * (light - light * soft * Math.max(0, Math.min(k, 4 - k, 1)))); }; return make(J("awt/Color"), "", { color: (part(5) << 16) | (part(3) << 8) | part(1) | -16777216 }); } });
  define(H, U("concurrent/Executor"), { execute: (s, a, vm) => { vm.post(() => runTask(vm, a[0], null)); } });
  const G = (name) => `Lcom/google/common/${name};`;
  const all = (a, vm) => (a.length === 1 && a[0] instanceof JArray ? [...a[0].data].map((v) => v || null) : a.length === 1 && a[0]?.kind === "iterator" ? a[0].n.list.slice(a[0].n.at) : a.flatMap((v, i) => (i === a.length - 1 && v instanceof JArray ? [...v.data].map((one) => one || null) : a.length === 1 && v instanceof JObject && vm.isInstance(v, J("lang/Iterable")) ? items(vm, v) : [v])));
  const mapOf = (s, a, vm) => { const map = newMap(); for (let i = 0; i + 1 < a.length; i += 2) mapPut(vm, map, a[i], a[i + 1]); return map; };
  define(H, G("collect/Lists"), { newArrayList: (s, a, vm) => list(all(a, vm)), newLinkedList: (s, a, vm) => list(all(a, vm)), newArrayListWithCapacity: () => list([]), newArrayListWithExpectedSize: () => list([]), newCopyOnWriteArrayList: (s, a, vm) => list(all(a, vm)), reverse: (s, a, vm) => list([...items(vm, a[0])].reverse()) });
  define(H, G("collect/Sets"), { newHashSet: (s, a, vm) => newSet(all(a, vm)), newLinkedHashSet: (s, a, vm) => newSet(all(a, vm)), newConcurrentHashSet: (s, a, vm) => newSet(all(a, vm)), newHashSetWithExpectedSize: () => newSet([]), newTreeSet: (s, a, vm) => newSet(all(a, vm)) });
  const copied = (s, a, vm) => { const map = newMap(); if (a[0]?.kind === "map") for (const [k, v] of entries(vm, a[0])) mapPut(vm, map, k, v); return map; };
  define(H, G("collect/Maps"), { newHashMap: copied, newLinkedHashMap: copied, newConcurrentMap: () => newMap(), newTreeMap: () => newMap(), newHashMapWithExpectedSize: () => newMap(), newIdentityHashMap: () => newMap(), newEnumMap: () => newMap() });
  define(H, G("collect/ImmutableList"), { of: (s, a, vm) => list(all(a, vm)), copyOf: (s, a, vm) => list([...all(a, vm)]) });
  define(H, G("collect/ImmutableSet"), { of: (s, a) => newSet(a.flatMap((v, i) => (i === a.length - 1 && v instanceof JArray ? [...v.data] : [v]))), copyOf: (s, a, vm) => newSet(all(a, vm)) });
  define(H, G("collect/ImmutableMap"), { of: mapOf, copyOf: copied });
  define(H, G("io/CharStreams"), { toString: (s, a) => { const text = a[0]?.n?.text?.slice(a[0].n.at) ?? ""; if (a[0]?.n?.text) a[0].n.at = a[0].n.text.length; return text; } });
  define(H, G("io/ByteStreams"), { toByteArray: (s, a, vm) => vm.bytes(readAll(vm, a[0])), copy: (s, a, vm) => { const data = readAll(vm, a[0]); run(vm, a[1], "write", vm.bytes(data), 0, data.length); return BigInt(data.length); } });
  return H;
}
