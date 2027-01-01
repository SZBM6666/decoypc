import { JArray, JavaThrow } from "./phone-vm.js";
import { box, define, encode, formatDate, items, list, make, show, unsigned, writeTo } from "./phone-java.js";
import { typeFacts } from "./java-real.js";
import { stream } from "./java-library.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const C = (name) => U(`concurrent/${name}`);
const T = (name) => J(`time/${name}`);
const nothing = () => {};
const itself = (s) => s;
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));
const isRef = (value) => (value === 0 || value === undefined ? null : value);

const SCALE = 2 ** 24;
const seeded = (seed) => { const mixed = BigInt.asUintN(48, BigInt(seed) ^ 0x5deece66dn); return { hi: Number(mixed >> 24n), lo: Number(mixed & 0xffffffn), spare: null }; };
const state = (s) => (s.n?.hi === undefined ? (s.n = seeded(typeof s.n === "number" ? s.n : 1)) : s.n);
function bits(s, count) {
  const n = state(s), low = n.lo * 0xece66d + 11;
  n.hi = (n.hi * 0xece66d + n.lo * 0x5de + Math.floor(low / SCALE)) % SCALE;
  n.lo = low % SCALE;
  return ((n.hi * 256 + Math.floor(n.lo / 65536)) >>> 0) / 2 ** (32 - count) | 0;
}
const wide = (s) => BigInt.asIntN(64, (BigInt(bits(s, 32)) << 32n) + BigInt(bits(s, 32)));
const fraction = (s) => { const top = bits(s, 26); return (top * 2 ** 27 + bits(s, 27)) * 2 ** -53; };
function below(vm, s, bound) {
  if (!(bound > 0)) throw vm.error(J("lang/IllegalArgumentException"), "bound must be positive");
  const mask = bound - 1;
  let drawn = bits(s, 31);
  if (!(bound & mask)) return Number((BigInt(bound) * BigInt(drawn)) >> 31n);
  for (let u = drawn; u - (drawn = u % bound) + mask > 0x7fffffff; u = bits(s, 31));
  return drawn;
}
function between(vm, s, from, to) {
  if (from >= to) throw vm.error(J("lang/IllegalArgumentException"), "bound must be greater than origin");
  const count = to - from, mask = count - 1;
  let drawn = bits(s, 32);
  if (count > 0x7fffffff) { while (drawn < from || drawn >= to) drawn = bits(s, 32); return drawn; }
  if (!(count & mask)) return (drawn & mask) + from;
  for (let u = drawn >>> 1; u + mask - (drawn = u % count) > 0x7fffffff; u = bits(s, 32) >>> 1);
  return drawn + from;
}
const longBetween = (vm, s, from, to) => { if (from >= to) throw vm.error(J("lang/IllegalArgumentException"), "bound must be greater than origin"); const count = to - from, mask = count - 1n; let drawn = wide(s); if (!(count & mask)) return (drawn & mask) + from; for (let u = BigInt.asUintN(64, drawn) >> 1n; u + mask - (drawn = u % count) > 0x7fffffffffffffffn; u = BigInt.asUintN(64, wide(s)) >> 1n); return drawn + from; };
const many = (action, letter) => (s, a, vm) => { const given = [...a], count = typeof given[0] === "bigint" && given.length !== 2 ? Number(given.shift()) : 1000, out = []; vm.charge(count); for (let i = 0; i < Math.min(count, 1e5); i++) out.push(action(vm, s, given)); return stream(out, letter); };
const RANDOM = {
  nextInt: (s, a, vm) => (a.length > 1 ? between(vm, s, a[0], a[1]) : a.length ? below(vm, s, a[0]) : bits(s, 32)), nextLong: (s, a, vm) => (a.length ? longBetween(vm, s, a.length > 1 ? a[0] : 0n, a.at(-1)) : wide(s)), nextBoolean: (s) => bits(s, 1) !== 0,
  nextDouble: (s, a) => (a.length ? (a.length > 1 ? a[0] : 0) + fraction(s) * (a.at(-1) - (a.length > 1 ? a[0] : 0)) : fraction(s)), nextFloat: (s, a) => { const one = bits(s, 24) / SCALE; return a.length ? Math.fround((a.length > 1 ? a[0] : 0) + one * (a.at(-1) - (a.length > 1 ? a[0] : 0))) : one; },
  nextBytes: (s, a, vm) => { const { data } = a[0]; vm.charge(data.length); for (let i = 0; i < data.length;) for (let one = bits(s, 32), left = Math.min(4, data.length - i); left > 0; left--, one >>= 8) data[i++] = one; },
  nextGaussian: (s, a) => { const n = state(s), scaled = (value) => (a.length > 1 ? a[0] + a[1] * value : value); if (n.spare !== null) { const kept = n.spare; n.spare = null; return scaled(kept); } for (;;) { const x = 2 * fraction(s) - 1, y = 2 * fraction(s) - 1, sum = x * x + y * y; if (sum < 1 && sum !== 0) { const factor = Math.sqrt(-2 * Math.log(sum) / sum); n.spare = y * factor; return scaled(x * factor); } } },
  setSeed: (s, a) => { if (typeof a[0] === "bigint" || typeof a[0] === "number") s.n = seeded(a[0]); }, next: (s, a) => bits(s, a[0]), ints: many((vm, s, a) => (a.length ? between(vm, s, a[0], a[1]) : bits(s, 32)), "I"), longs: many((vm, s, a) => (a.length ? longBetween(vm, s, a[0], a[1]) : wide(s)), "J"), doubles: many((vm, s, a) => (a.length ? a[0] + fraction(s) * (a[1] - a[0]) : fraction(s)), "D"),
};

const newFuture = () => make(C("FutureTask"), "future", { done: false, value: null });
export function settle(vm, future, value, error = null) {
  if (!future || future.n.done) return;
  Object.assign(future.n, { done: true, value: isRef(value), error });
  for (const next of (future.n.then ?? []).splice(0)) next();
}
const wrapped = (vm, future, error) => (error && future?.type === C("CompletableFuture") && error.type !== C("CompletionException") ? thrown(vm, C("CompletionException"), error).object : error);
function launch(vm, task, name, future) {
  if (!task) throw vm.error(J("lang/NullPointerException"));
  if (vm.threads.length > 200) return future;
  const method = name ?? (task.cls && !vm.methodNamed(task.cls, "run", 0) && vm.methodNamed(task.cls, "call", 0) ? "call" : vm.isInstance(task, C("Callable")) ? "call" : "run");
  vm.spawn("worker", task, method, [], (value, failed) => settle(vm, future, value, wrapped(vm, future, failed ?? null)), Boolean(future));
  return future;
}
const millis = (a, i = 0) => (a[i + 1]?.kind === "unit" ? Number(a[i]) * a[i + 1].n : Number(a[i] ?? 0));
const refused = (vm, s) => { if (s.shut) throw vm.error(C("RejectedExecutionException"), "rejected from java.util.concurrent.ThreadPoolExecutor[Shutting down]"); };
const start = (vm, s, task, value) => { refused(vm, s); const future = newFuture(); (s.work ??= []).push(future); if (s.work.length > 500) s.work = s.work.filter((one) => !one.n.done); if (value !== undefined) { const inner = newFuture(); (inner.n.then = []).push(() => settle(vm, future, value, inner.n.error)); return launch(vm, task, "run", inner), future; } return launch(vm, task, undefined, future); };
const idle = (s) => (s.work ?? []).every((one) => one.n.done);
const thrown = (vm, type, cause) => { const made = vm.error(type, show(vm, cause)); made.object.n.cause = cause; made.object.ours = Boolean(cause.ours); return made; };
const EXECUTOR = {
  execute: (s, a, vm) => { refused(vm, s); const future = newFuture(); (s.work ??= []).push(future); if (s.work.length > 500) s.work = s.work.filter((one) => !one.n.done); vm.spawn("worker", a[0], "run", [], () => settle(vm, future, null)); }, submit: (s, a, vm) => start(vm, s, a[0], a[1]), invokeAll: (s, a, vm) => { const all = items(vm, a[0]).map((one) => start(vm, s, one)); return vm.wait(() => all.every((one) => one.n.done), 60000, () => list(all)); }, invokeAny: (s, a, vm) => { const all = items(vm, a[0]).map((one) => start(vm, s, one)); return vm.wait(() => all.some((one) => one.n.done && !one.n.error) || all.every((one) => one.n.done), 60000, () => all.find((one) => one.n.done && !one.n.error)?.n.value ?? null); },
  shutdown: (s) => { s.shut = true; }, shutdownNow: (s) => { s.shut = true; return list(); }, close: (s, a, vm) => { s.shut = true; return vm.wait(() => idle(s), 60000, () => null); }, isShutdown: (s) => Boolean(s.shut), isTerminated: (s) => Boolean(s.shut) && idle(s), awaitTermination: (s, a, vm) => vm.wait(() => Boolean(s.shut) && idle(s), Math.min(millis(a), 60000), () => Boolean(s.shut) && idle(s)),
};
const answer = (vm, s, type) => { if (s.n.cancelled) throw vm.error(C("CancellationException")); const { error } = s.n; if (!error) return isRef(s.n.value); if (type === "CompletionException" && error.type === C(type)) throw new JavaThrow(error); throw thrown(vm, C(type), type === "ExecutionException" && error.type === C("CompletionException") && error.n?.cause ? error.n.cause : error); };
const awaiting = (type) => (s, a, vm) => (s.n.done ? answer(vm, s, type) : vm.wait(() => s.n.done, a.length ? millis(a) : 60000, () => { if (!s.n.done && a.length) throw vm.error(C("TimeoutException")); return s.n.done ? answer(vm, s, type) : null; }));
const FUTURE = { get: awaiting("ExecutionException"), join: awaiting("CompletionException"), getNow: (s, a, vm) => (s.n.done ? answer(vm, s, "CompletionException") : a[0]), isCompletedExceptionally: (s) => Boolean(s.n.error || s.n.cancelled), isCompletedNormally: (s) => s.n.done && !s.n.error && !s.n.cancelled, isCancelled: (s) => Boolean(s.n.cancelled), cancel: (s, a, vm) => { if (s.n.done) return false; s.n.cancelled = true; settle(vm, s, null, null); return true; } };

const pad = (value, count = 2) => String(value).padStart(count, "0");
const kindOf = (type) => type.slice(11, -1);
const DAY = 864e5;
function clock(date, whole) {
  const ms = date.getTime() % 1000, part = ms ? `.${pad(Math.floor((ms + 1000) % 1000), 3)}` : "";
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}${whole || date.getUTCSeconds() || part ? `:${pad(date.getUTCSeconds())}` : ""}${part}`;
}
function written(s) {
  const date = new Date(s.n), kind = kindOf(s.type);
  if (Number.isNaN(date.getTime())) return "+1000000000-12-31T23:59:59.999999999Z";
  const year = date.getUTCFullYear(), day = `${year > 9999 ? "+" : ""}${pad(year, 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  if (kind === "LocalDate") return day;
  if (kind === "LocalTime") return clock(date);
  const text = `${day}T${clock(date, kind === "Instant")}`;
  return kind === "LocalDateTime" ? text : kind === "ZonedDateTime" ? `${text}Z[UTC]` : `${text}Z`;
}
const at = (type, ms) => make(T(type), "time", ms);
const unread = (vm, text) => { throw vm.error(T("format/DateTimeParseException"), `Text '${text}' could not be parsed at index 0`); };
const SHAPES = new Map(Object.entries({ LocalDate: /^([+-]?\d{4,9})-(\d\d)-(\d\d)$/, LocalTime: /^(\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?$/, LocalDateTime: /^([+-]?\d{4,9})-(\d\d)-(\d\d)[Tt](\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?$/, Instant: /^([+-]?\d{4,9})-(\d\d)-(\d\d)[Tt](\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?(Z|z|[+-]\d\d:?\d\d)$/ }));
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function parsed(vm, kind, text) {
  const found = (SHAPES.get(kind) ?? /^([+-]?\d{4,9})-(\d\d)-(\d\d)[Tt](\d\d):(\d\d)(?::(\d\d)(\.\d{1,9})?)?(Z|z|[+-]\d\d:?\d\d)?(?:\[[\w/+-]+\])?$/).exec(text);
  if (!found) unread(vm, text);
  const n = found.slice(1).map((one) => Number(one));
  if (kind === "LocalTime") { if (n[0] > 23 || n[1] > 59 || n[2] > 59) unread(vm, text); return ((n[0] * 60 + n[1]) * 60 + (n[2] || 0)) * 1000 + (n[3] || 0) * 1000; }
  const ms = Date.UTC(n[0], n[1] - 1, n[2], n[3] || 0, n[4] || 0, n[5] || 0) + (kind === "LocalDate" ? 0 : (n[6] || 0) * 1000);
  if (new Date(ms).getUTCDate() !== n[2] || n[3] > 23 || n[4] > 59) unread(vm, text);
  const shift = /^([+-])(\d\d):?(\d\d)$/.exec(found[8] ?? "");
  return kind === "Instant" && shift ? ms - (shift[1] === "-" ? -1 : 1) * (Number(shift[2]) * 60 + Number(shift[3])) * 6e4 : ms;
}
const PARTS = { y: "(\\d{4,9})", M: "(\\d{1,2})", d: "(\\d{1,2})", H: "(\\d{1,2})", h: "(\\d{1,2})", m: "(\\d{1,2})", s: "(\\d{1,2})", S: "(\\d{1,9})", a: "(AM|PM|am|pm)", E: "([A-Za-z]+)", z: "([A-Za-z/_]+)", Z: "([+-]\\d{4}|Z)", X: "([+-]\\d\\d(?::?\\d\\d)?|Z)" };
export function readDate(pattern, text) {
  const order = [];
  const shape = String(pattern).replace(/'([^']*)'|([a-zA-Z])\2*|[^a-zA-Z']/g, (part, quoted, letter) => {
    if (quoted !== undefined) return (quoted || "'").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!letter) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const key = letter === "u" ? "y" : letter === "x" ? "X" : letter === "K" ? "h" : letter, known = new Map(Object.entries(PARTS)).get(key);
    if (!known) return "\\S+";
    order.push(key === "M" && part.length > 2 ? "L" : key);
    return key === "M" && part.length > 2 ? "([A-Za-z]+)" : key === "y" && part.length === 2 ? "(\\d{2})" : "ydMHms".includes(key) && part.length > 1 ? `(\\d{${part.length}})` : known;
  });
  const found = new RegExp(`^${shape}`).exec(text);
  if (!found) return NaN;
  const n = { y: 1970, M: 1, d: 1, H: 0, m: 0, s: 0, S: 0, shift: 0 };
  order.forEach((key, i) => {
    const one = found[i + 1];
    if (key === "L") n.M = FULL.findIndex((name) => name.slice(0, 3).toLowerCase() === one.slice(0, 3).toLowerCase()) + 1; else if (key === "h") n.H = Number(one) % 12; else if (key === "a") n.late = /p/i.test(one); else if (key === "S") n.S = Number(one.padEnd(3, "0").slice(0, 3));
    else if (key === "Z" || key === "X") { const part = /^([+-])(\d\d):?(\d\d)?$/.exec(one); if (part) n.shift = (part[1] === "-" ? -1 : 1) * (Number(part[2]) * 60 + Number(part[3] ?? 0)); } else if (key !== "E" && key !== "z") n[key] = key === "y" && one.length === 2 ? 2000 + Number(one) : Number(one);
  });
  if (n.M < 1) return NaN;
  return Date.UTC(n.y, n.M - 1, n.d, n.H + (n.late ? 12 : 0), n.m, n.s, n.S) - n.shift * 6e4;
}
export const writeDate = (pattern, ms) => formatDate(String(pattern).replace(/'[^']*'|M{4,}|E{4,}|u+|D+|G+/g, (part) => { const date = new Date(ms); return part[0] === "'" ? part : part[0] === "M" ? `'${FULL[date.getUTCMonth()]}'` : part[0] === "E" ? `'${DAYS[date.getUTCDay()]}'` : part[0] === "u" ? "y".repeat(part.length) : part[0] === "D" ? `'${pad(Math.floor((ms - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY) + 1, part.length)}'` : "'AD'"; }), ms);
const ZONED = new Map(["ISO_INSTANT", "ISO_DATE_TIME", "ISO_ZONED_DATE_TIME", "ISO_OFFSET_DATE_TIME"].map((name) => [name, "yyyy-MM-dd'T'HH:mm:ss'Z'"]));
const FORMATS = new Map([...ZONED, ["ISO_LOCAL_DATE", "yyyy-MM-dd"], ["ISO_DATE", "yyyy-MM-dd"], ["ISO_LOCAL_TIME", "HH:mm:ss"], ["ISO_TIME", "HH:mm:ss"], ["ISO_LOCAL_DATE_TIME", "yyyy-MM-dd'T'HH:mm:ss"], ["BASIC_ISO_DATE", "yyyyMMdd"], ["RFC_1123_DATE_TIME", "EEE, d MMM yyyy HH:mm:ss 'GMT'"]]);
const change = (action) => (s, a) => { const date = new Date(s.n); action(date, Number(a[0]?.n?.i ?? a[0])); return make(s.type, "time", date.getTime()); };
const clamped = (date, year, month) => { const day = date.getUTCDate(); date.setUTCFullYear(year, month, 1); date.setUTCDate(Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())); };
const named = (type, names, i) => make(T(type), "named", { name: names[i].toUpperCase(), i: i + 1 });
const WEEK = [...DAYS.slice(1), DAYS[0]];
const STEPS = new Map([["NANOS", 1e-6], ["MICROS", 1e-3], ["MILLIS", 1], ["SECONDS", 1e3], ["MINUTES", 6e4], ["HOURS", 36e5], ["HALF_DAYS", 432e5], ["DAYS", DAY]]);
const TIME = {
  toString: written, withDayOfMonth: change((date, value) => date.setUTCDate(value)), withMonth: change((date, value) => clamped(date, date.getUTCFullYear(), value - 1)), withYear: change((date, value) => clamped(date, value, date.getUTCMonth())), withDayOfYear: change((date, value) => date.setUTCMonth(0, value)), withHour: change((date, value) => date.setUTCHours(value)), withMinute: change((date, value) => date.setUTCMinutes(value)), withSecond: change((date, value) => date.setUTCSeconds(value)), withNano: change((date, value) => date.setUTCMilliseconds(value / 1e6)),
  format: (s, a) => (typeof a[0]?.n === "string" ? writeDate(a[0].n, s.n) : written(s)), truncatedTo: (s, a) => { const size = STEPS.get(a[0]?.n?.name ?? "") ?? (Number(a[0]?.n) || 1); return make(s.type, "time", Math.floor(s.n / size) * size); }, toLocalTime: (s) => at("LocalTime", ((s.n % DAY) + DAY) % DAY), toLocalDate: (s) => at("LocalDate", Math.floor(s.n / DAY) * DAY), atStartOfDay: (s, a) => at(a.length ? "ZonedDateTime" : "LocalDateTime", Math.floor(s.n / DAY) * DAY), atTime: (s, a) => at("LocalDateTime", Math.floor(s.n / DAY) * DAY + (typeof a[0] === "object" ? a[0].n : ((a[0] * 60 + a[1]) * 60 + (a[2] ?? 0)) * 1000)), atDate: (s, a) => at("LocalDateTime", a[0].n + s.n), toSecondOfDay: (s) => Math.floor((((s.n % DAY) + DAY) % DAY) / 1000), toNanoOfDay: (s) => BigInt(Math.floor(((s.n % DAY) + DAY) % DAY)) * 1000000n, getNano: (s) => Math.round((((s.n % 1000) + 1000) % 1000) * 1e6),
  getZone: () => make(T("ZoneId"), "zone", "UTC"), getOffset: () => make(T("ZoneOffset"), "zone", "Z"), withZoneSameLocal: itself, toOffsetDateTime: (s) => at("OffsetDateTime", s.n), toZonedDateTime: (s) => at("ZonedDateTime", s.n), compareTo: (s, a) => { if (kindOf(s.type) !== "LocalDate") return Math.sign(s.n - a[0].n); const x = new Date(s.n), y = new Date(a[0].n); return x.getUTCFullYear() - y.getUTCFullYear() || x.getUTCMonth() - y.getUTCMonth() || x.getUTCDate() - y.getUTCDate(); }, equals: (s, a) => s.type === a[0]?.type && s.n === a[0].n,
  getMonth: (s) => named("Month", FULL, new Date(s.n).getUTCMonth()), getDayOfWeek: (s) => named("DayOfWeek", WEEK, (new Date(s.n).getUTCDay() + 6) % 7),
};
const around = (s, count) => { const names = /DayOfWeek/.test(s.type) ? WEEK : FULL; return named(kindOf(s.type), names, (((s.n.i - 1 + count) % names.length) + names.length) % names.length); };
const NAMED = { plus: (s, a) => around(s, Number(a[0])), minus: (s, a) => around(s, -Number(a[0])), getDisplayName: (s, a) => { const text = s.n.name[0] + s.n.name.slice(1).toLowerCase(); return /SHORT/.test(a[0]?.n?.name ?? "") ? text.slice(0, 3) : /NARROW/.test(a[0]?.n?.name ?? "") ? text[0] : text; }, maxLength: (s) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][s.n.i - 1], length: (s, a) => (s.n.i === 2 ? (a[0] ? 29 : 28) : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][s.n.i - 1]) };

const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let one = i; for (let k = 0; k < 8; k++) one = one & 1 ? (one >>> 1) ^ 0xedb88320 : one >>> 1; return one; });
const checksum = (bytes) => { let sum = -1; for (const one of bytes) sum = CRC[(sum ^ one) & 255] ^ (sum >>> 8); return (sum ^ -1) >>> 0; };
const little = (values) => { const out = []; for (const [size, value] of values) for (let i = 0; i < size; i++) out.push((value / 256 ** i) & 255); return out; };
const emit = (vm, s, bytes) => { s.n.zip.at += bytes.length; writeTo(vm, s.n.zip.target, bytes); };
function endEntry(vm, s) {
  const { zip } = s.n, { open } = zip;
  if (!open) return;
  zip.open = null;
  const total = open.parts.reduce((sum, one) => sum + one.length, 0), data = new Uint8Array(total), name = encode(open.name);
  let place = 0;
  for (const part of open.parts) { data.set(part, place); place += part.length; }
  const facts = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5821], [4, checksum(data)], [4, total], [4, total], [2, name.length]], from = zip.at;
  if (open.entry?.n && typeof open.entry.n === "object") Object.assign(open.entry.n, { size: total, compressed: total });
  zip.entries.push([[...little([[4, 0x02014b50], [2, 20], ...facts, [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, from]])], name]);
  emit(vm, s, Uint8Array.from(little([[4, 0x04034b50], ...facts, [2, 0]])));
  emit(vm, s, name);
  if (total) emit(vm, s, data);
}
function endZip(vm, s) {
  const { zip } = s.n;
  if (zip.ended) return;
  endEntry(vm, s);
  zip.ended = true;
  const from = zip.at;
  for (const [head, name] of zip.entries) emit(vm, s, Uint8Array.from([...head, ...name]));
  emit(vm, s, Uint8Array.from(little([[4, 0x06054b50], [2, 0], [2, 0], [2, zip.entries.length], [2, zip.entries.length], [4, zip.at - from], [4, from], [2, 0]])));
}
const openEntry = (vm, s, name, entry) => { endEntry(vm, s); const { zip } = s.n; if (zip.names.has(name)) throw vm.error(U("zip/ZipException"), `duplicate entry: ${name}`); zip.names.add(name); zip.open = { name, entry, parts: [] }; };

const stateOf = (name) => make(J("lang/Thread$State"), "enum", { name, ordinal: ["NEW", "RUNNABLE", "BLOCKED", "WAITING", "TIMED_WAITING", "TERMINATED"].indexOf(name) });
const deep = (vm, value, letter, nest = 0) => (value instanceof JArray && nest < 20 ? `[${Array.from(value.data, (one) => (value.type.length === 2 ? show(vm, box(value.type[1], one)) : deep(vm, isRef(one), "", nest + 1))).join(", ")}]` : value === null ? "null" : show(vm, value));

const PRIMITIVE = new Map([["I", "int"], ["J", "long"], ["Z", "boolean"], ["B", "byte"], ["S", "short"], ["C", "char"], ["F", "float"], ["D", "double"], ["V", "void"]]);
export const classText = (vm, value) => CLASS.toString(value, [], vm);
const CLASS = {
  getSimpleName: (s) => { const type = s.n.replace(/^\[+/, ""), name = PRIMITIVE.get(type) ?? type.slice(1, -1).split(/[/$]/).pop().replace(/^\d+/, ""); return name + "[]".repeat(s.n.length - type.length); },
  toString: (s, a, vm) => PRIMITIVE.get(s.n) ?? `${s.n[0] !== "[" && ((vm.find(s.n)?.info.access ?? 0) & 0x200 || typeFacts(s.n)?.access & 0x200) ? "interface" : "class"} ${(s.n[0] === "[" ? s.n : s.n.slice(1, -1)).replaceAll("/", ".")}`,
};

export const CORE_KINDS = table({
  class: CLASS, enum: { getDeclaringClass: (s, a, vm) => { let cls = s.cls; while (cls?.parent && cls.parent.name !== J("lang/Enum")) cls = cls.parent; return vm.mirror(cls?.name ?? s.type); } },
  file: { normalize: (s) => { const text = String(s.n), root = /^(?:[a-z]:)?\\?/i.exec(text)[0], out = []; for (const part of text.slice(root.length).split("\\")) if (part === ".." && out.length && out.at(-1) !== "..") out.pop(); else if (part === ".." && root) continue; else if (part && part !== ".") out.push(part); return make(s.type, "file", root + out.join("\\")); } },
  duration: { toString: (s) => spell(s.n) }, random: RANDOM, executor: EXECUTOR, future: FUTURE, time: TIME, named: NAMED,
  timeformat: { format: (s, a) => (typeof s.n === "string" ? writeDate(s.n, a[0].n) : written(a[0])), parse: (s, a, vm) => { const text = show(vm, a[0]), ms = typeof s.n === "string" ? readDate(s.n, text) : parsed(vm, "ZonedDateTime", text); if (Number.isNaN(ms)) unread(vm, text); return at("ZonedDateTime", ms); }, withResolverStyle: itself, withDecimalStyle: itself, getZone: () => null, getLocale: () => null },
  dateformat: { format: (s, a, vm) => { const text = writeDate(s.n, typeof a[0]?.n === "number" ? a[0].n : Number(a[0]?.n ?? 0)); if (a.length < 2) return text; vm.invoke(a[1], "append", [text]); return a[1]; }, parse: (s, a, vm) => { const ms = readDate(s.n, a[0]); if (Number.isNaN(ms)) { if (a[1]) return null; throw vm.error(J("text/ParseException"), `Unparseable date: "${a[0]}"`); } return make(U("Date"), "date", ms); } },
  throwable: { addSuppressed: (s, a) => { (s.n.others ??= []).push(a[0]); }, getSuppressed: (s) => new JArray("[Ljava/lang/Throwable;", [...(s.n.others ?? [])]), setStackTrace: (s, a, vm) => { s.n.trace = items(vm, a[0]).map((one) => one?.n).filter((one) => typeof one === "string"); } },
  reader: { lines: (s) => { const { n } = s, rest = n.text.slice(n.at); n.at = n.text.length; const all = rest.split(/\r\n|\r|\n/); if (all.at(-1) === "") all.pop(); return stream(all); } },
});

const over = (vm, text) => { throw vm.error(J("lang/ArithmeticException"), text); };
const exact = (action) => (s, a, vm) => { const value = action(...a.map((one) => BigInt(one))); if (a.some((one) => typeof one === "bigint")) return BigInt.asIntN(64, value) === value ? value : over(vm, "long overflow"); return BigInt.asIntN(32, value) === value ? Number(value) : over(vm, "integer overflow"); };
const within = (vm, value, from, to) => { if (!Number.isFinite(value) || value < from || value > to) throw vm.error(T("DateTimeException"), `Invalid value: ${value}`); return value; };
const dateFrom = (vm, a) => { const month = Number(a[1]?.n?.i ?? a[1]), ms = Date.UTC(a[0], within(vm, month, 1, 12) - 1, within(vm, a[2], 1, 31)); if (new Date(ms).getUTCDate() !== a[2]) throw vm.error(T("DateTimeException"), `Invalid date '${FULL[month - 1].toUpperCase()} ${a[2]}'`); return ms; };
const timeFrom = (vm, a) => ((within(vm, a[0], 0, 23) * 60 + within(vm, a[1], 0, 59)) * 60 + within(vm, a[2] ?? 0, 0, 59)) * 1000 + Math.floor((a[3] ?? 0) / 1e6);
const read = (kind) => (s, a, vm) => { const text = show(vm, a[0]); if (typeof a[1]?.n !== "string") return at(kind, parsed(vm, kind, text)); const ms = readDate(a[1].n, text); if (Number.isNaN(ms)) unread(vm, text); return at(kind, kind === "LocalDate" ? Math.floor(ms / DAY) * DAY : kind === "LocalTime" ? ms % DAY : ms); };

export function coreCalls(calls) {
  const H = new Map();
  define(H, U("Random"), { "<init>": (s, a, vm) => { s.kind = "random"; s.n = seeded(typeof a[0] === "bigint" ? a[0] : BigInt(Math.trunc(vm.now ?? 0)) * 7919n + BigInt((vm.drawn = (vm.drawn ?? 0) + 1) * 104729)); } });
  define(H, [J("lang/Math"), J("lang/StrictMath")], { addExact: exact((x, y) => x + y), subtractExact: exact((x, y) => x - y), multiplyExact: exact((x, y) => x * y), incrementExact: exact((x) => x + 1n), decrementExact: exact((x) => x - 1n), negateExact: exact((x) => -x), toIntExact: (s, a, vm) => (BigInt.asIntN(32, a[0]) === a[0] ? Number(a[0]) : over(vm, "integer overflow")) });
  define(H, U("Arrays"), { deepToString: (s, a, vm) => deep(vm, a[0] ?? null) });
  define(H, J("lang/Double"), { toHexString: (s, a) => { const value = a[0]; if (Number.isNaN(value)) return "NaN"; if (!Number.isFinite(value)) return value < 0 ? "-Infinity" : "Infinity"; const view = new DataView(new ArrayBuffer(8)); view.setFloat64(0, value); const all = view.getBigUint64(0), power = Number((all >> 52n) & 2047n), rest = (all & 0xfffffffffffffn).toString(16).padStart(13, "0").replace(/0+$/, "") || "0"; return `${all >> 63n ? "-" : ""}0x${power ? 1 : 0}.${rest}p${power ? power - 1023 : value ? -1022 : 0}`; } });
  define(H, C("CompletableFuture"), { supplyAsync: (s, a, vm) => launch(vm, a[0], "get", fresh()), runAsync: (s, a, vm) => launch(vm, a[0], "run", fresh()) });
  define(H, C("FutureTask"), { run: (s, a, vm) => { if (s.n.done) return; const { task } = s.n; s.n.task = null; let value = null, error = null; try { value = task ? vm.invoke(task, vm.isInstance(task, C("Callable")) ? "call" : "run") : null; } catch (caught) { if (!(caught instanceof JavaThrow)) throw caught; error = caught.object; } settle(vm, s, value, error); if (s.cls) vm.invoke(s, "done"); } });
  for (const kind of ["LocalDate", "LocalTime", "LocalDateTime", "Instant", "ZonedDateTime", "OffsetDateTime"]) define(H, T(kind), { parse: read(kind) });
  define(H, T("LocalDate"), { of: (s, a, vm) => at("LocalDate", dateFrom(vm, a)), ofYearDay: (s, a) => at("LocalDate", Date.UTC(a[0], 0, a[1])), now: (s, a, vm) => at("LocalDate", Math.floor((vm.world.startTime + (vm.now ?? 0)) / DAY) * DAY), from: (s, a) => at("LocalDate", Math.floor(a[0].n / DAY) * DAY), ofInstant: (s, a) => at("LocalDate", Math.floor(a[0].n / DAY) * DAY) });
  define(H, T("LocalTime"), { of: (s, a, vm) => at("LocalTime", timeFrom(vm, a)), now: (s, a, vm) => at("LocalTime", Math.trunc(vm.world.startTime + (vm.now ?? 0)) % DAY), ofSecondOfDay: (s, a) => at("LocalTime", Number(a[0]) * 1000), ofNanoOfDay: (s, a) => at("LocalTime", Math.floor(Number(a[0]) / 1e6)), from: (s, a) => at("LocalTime", ((a[0].n % DAY) + DAY) % DAY) });
  const joined = (kind) => (s, a, vm) => at(kind, a[0]?.kind === "time" ? (a[1]?.kind === "time" ? a[0].n + a[1].n : a[0].n) : dateFrom(vm, a) + timeFrom(vm, a.slice(3).filter((one) => typeof one === "number")));
  for (const kind of ["LocalDateTime", "ZonedDateTime", "OffsetDateTime"]) define(H, T(kind), { of: joined(kind) });
  define(H, T("Instant"), { ofEpochSecond: (s, a) => at("Instant", Number(a[0]) * 1000 + Number(a[1] ?? 0) / 1e6) });
  for (const [type, names] of [["DayOfWeek", WEEK], ["Month", FULL]]) define(H, T(type), { of: (s, a, vm) => named(type, names, within(vm, a[0], 1, names.length) - 1), valueOf: (s, a, vm) => { const i = names.findIndex((one) => one.toUpperCase() === a.at(-1)); if (i < 0) throw vm.error(J("lang/IllegalArgumentException"), `No enum constant java.time.${type}.${a.at(-1)}`); return named(type, names, i); }, values: () => new JArray(`[${T(type)}`, names.map((_, i) => named(type, names, i))), from: (s, a, vm) => vm.invoke(a[0], type === "Month" ? "getMonth" : "getDayOfWeek", []) });
  define(H, [U("zip/ZipOutputStream"), U("jar/JarOutputStream")], {
    "<init>": (s, a, vm) => { s.kind = "out"; const zip = { target: a[0], at: 0, entries: [], names: new Set(), open: null }; s.n = { chunks: [], size: 0, zip, sink: (bytes) => { if (!zip.open) throw vm.error(U("zip/ZipException"), "no current ZIP entry"); zip.open.parts.push(bytes); } }; if (a[1]?.kind && a[1].kind !== "charset") { const text = calls.get(`${U("jar/Manifest")}.write`); openEntry(vm, s, "META-INF/MANIFEST.MF", null); if (text) try { text(a[1], [s], vm, {}); } catch (error) { if (!(error instanceof JavaThrow)) throw error; } endEntry(vm, s); } },
    putNextEntry: (s, a, vm) => openEntry(vm, s, vm.invoke(a[0], "getName", []), a[0]), closeEntry: (s, a, vm) => endEntry(vm, s), finish: (s, a, vm) => endZip(vm, s), close: (s, a, vm) => { endZip(vm, s); if (s.n.zip.target) vm.invoke(s.n.zip.target, "close", []); }, flush: (s, a, vm) => { if (s.n.zip.target) vm.invoke(s.n.zip.target, "flush", []); }, setLevel: nothing, setMethod: nothing, setComment: nothing,
  });
  define(H, J("lang/Thread"), { getState: (s) => stateOf(s.n?.ended ? "TERMINATED" : s.n?.started ? "RUNNABLE" : "NEW") });
  return H;
}
const fresh = () => make(C("CompletableFuture"), "future", { done: false, value: null, then: [] });
const spell = (ms) => { if (!ms) return "PT0S"; const total = Math.trunc(ms / 1000), hours = Math.trunc(total / 3600), minutes = Math.trunc((total % 3600) / 60), seconds = total % 60, rest = Math.round((ms - total * 1000) * 1e6); let text = "PT"; if (hours) text += `${hours}H`; if (minutes) text += `${minutes}M`; if (seconds || rest) text += `${ms < 0 && !seconds ? "-" : ""}${seconds}${rest ? `.${pad(Math.abs(rest), 9).replace(/0+$/, "")}` : ""}S`; return text; };
const FIXED = new Map([["LocalDate.EPOCH", 0], ["Instant.EPOCH", 0], ["LocalTime.MIDNIGHT", 0], ["LocalTime.MIN", 0], ["LocalTime.NOON", DAY / 2], ["LocalTime.MAX", DAY - 1]]);
const TITLES = new Map([["EXTENSION_LIST", "Extension-List"], ["IMPLEMENTATION_VENDOR_ID", "Implementation-Vendor-Id"], ["MULTI_RELEASE", "Multi-Release"]]);
export const CORE_STATICS = (id) => { const state = /^Ljava\/lang\/Thread\$State;\.([A-Z_]+)$/.exec(id)?.[1]; if (state) return () => stateOf(state); const title = /^Ljava\/util\/jar\/Attributes\$Name;\.([A-Z_]+)$/.exec(id)?.[1]; if (title) return () => TITLES.get(title) ?? title.split("_").map((word) => word[0] + word.slice(1).toLowerCase()).join("-"); const plain = /^Ljava\/time\/(\w+);\.(\w+)$/.exec(id), ms = plain && FIXED.get(`${plain[1]}.${plain[2]}`); if (typeof ms === "number") return () => at(plain[1], ms); const found = /^Ljava\/time\/(DayOfWeek|Month|format\/DateTimeFormatter);\.(\w+)$/.exec(id); if (!found) return undefined; if (found[1] === "DayOfWeek" || found[1] === "Month") { const names = found[1] === "Month" ? FULL : WEEK, i = names.findIndex((one) => one.toUpperCase() === found[2]); return i < 0 ? undefined : () => named(found[1], names, i); } return FORMATS.has(found[2]) ? () => make(T("format/DateTimeFormatter"), "timeformat", ZONED.has(found[2]) ? null : FORMATS.get(found[2])) : undefined; };
