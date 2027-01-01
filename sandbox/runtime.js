import { INVALID, add, bytesOf, compare, joined, latin, random, signed, untilZero } from "./api.js";
import { answerOf, characterTypes, closeFile, dateOf, environment, newPipe, openFile, putBytes, readPipe, saveOpenFiles, seek, setVariable, startThread, takeBytes, writePipe } from "./kernel.js";
import { Context, cSpecificHandler, callerContext, cxxHandler32, cxxHandler64, exceptHandler, resume, throwObject } from "./exceptions.js";

const M = "msvcrt.dll";
const crt = (names, handler) => add(M, names, 0, handler, "c");
const step = (c) => (c.wide ? 2 : 1);

const doubleOf = (bits) => { const v = new DataView(new ArrayBuffer(8)); v.setBigUint64(0, BigInt.asUintN(64, bits), true); return v.getFloat64(0, true); };
const values = (c, from) => ({ n: (i) => c.n(from + i), big: (i) => c.big(from + i) });
const stored = (c, at) => ({ n: (i) => c.m.ptr(at + i * c.m.word), big: (i) => c.m.big(at + i * c.m.word) });
const digits = (value, places) => (Math.abs(value) < 1e21 ? value.toFixed(Math.min(places, 100)) : BigInt(Math.trunc(value)).toString() + (places ? "." + "0".repeat(places) : ""));
const power = (text) => text.replace(/e([+-])(\d)$/, "e$10$2");
export function spell(value, kind, places = 6, keep = false) {
  const low = kind.toLowerCase();
  if (!Number.isFinite(value)) return Number.isNaN(value) ? "nan" : value < 0 ? "-inf" : "inf";
  const sign = Object.is(value, -0) ? "-" : "";
  if (low === "f") return sign + digits(value, places);
  if (low === "e") return sign + power(value.toExponential(Math.min(places, 100)));
  if (low === "a") return value.toString(16);
  const count = Math.max(1, Math.min(places, 100)), exponent = value === 0 ? 0 : Number(value.toExponential(count - 1).split("e")[1]);
  let out = exponent < -4 || exponent >= count ? power(value.toExponential(count - 1)) : digits(value, Math.max(0, count - 1 - exponent));
  if (!keep && out.includes(".")) out = out.replace(/\.?0+(?=e|$)/, "");
  return sign + out;
}
export function format(c, template, source, wide) {
  let index = 0;
  const { m } = c, next = () => source.n(index++), next64 = () => { const value = source.big(index); index += m.is64 ? 1 : 2; return value; };
  return template.replace(/%([-+ #0]*)(\*|\d+)?(?:\.(\*|\d*))?(hh|h|ll|l|I64|I32|I|L|z|j|t|w)?([diouxXcCsSpfFeEgGaAnZ%])/g, (_, flags, width, precision, size, kind) => {
    if (kind === "%") return "%";
    if (width === "*") { width = signed(next()); if (width < 0) { flags += "-"; width = -width; } }
    if (precision === "*") precision = signed(next()); else if (precision !== undefined) precision = Number(precision || 0);
    if (precision < 0) precision = undefined;
    const left = flags.includes("-"), long = size === "ll" || size === "I64" || size === "j" || (m.is64 && ["z", "t", "I"].includes(size));
    let out, sign = "";
    if (kind === "s" || kind === "S") {
      const value = next(), isWide = size === "l" || size === "w" ? true : size === "h" ? false : kind === "S" ? !wide : wide;
      out = value ? m.string(value, isWide, precision ?? 32768) : "(null)";
      if (precision !== undefined) out = out.slice(0, precision);
      if (value) m.noteText(out);
    } else if (kind === "c" || kind === "C") out = String.fromCharCode(Number(BigInt.asUintN(16, BigInt(next()))));
    else if (kind === "n") { next(); return ""; } else if (/[fega]/i.test(kind)) {
      out = spell(doubleOf(next64()), kind, precision, flags.includes("#"));
      if (/[FEGA]/.test(kind)) out = out.toUpperCase();
      if (out.startsWith("-")) { sign = "-"; out = out.slice(1); }
    } else if (kind === "p") out = BigInt.asUintN(m.word * 8, BigInt(next())).toString(16).toUpperCase().padStart(m.word * 2, "0");
    else {
      const bits = size === "h" ? 16 : size === "hh" ? 8 : long ? 64 : 32, raw = long ? next64() : BigInt(next());
      const value = /[di]/.test(kind) ? BigInt.asIntN(bits, raw) : BigInt.asUintN(bits, raw), size0 = value < 0n ? -value : value;
      if (value < 0n) sign = "-";
      out = size0.toString({ x: 16, X: 16, o: 8 }[kind] ?? 10);
      if (kind === "X") out = out.toUpperCase();
      if (precision !== undefined) out = precision === 0 && !size0 ? "" : out.padStart(precision, "0");
      if (flags.includes("#") && size0 && /x/i.test(kind)) sign += `0${kind}`;
    }
    if (!sign && /[difega]/i.test(kind) && kind !== "x") sign = flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
    if (width) out = left ? (sign + out).padEnd(width) : flags.includes("0") && !(/[scSC]/.test(kind) && !/^(?:_?v?s|_?v?f|_?v?printf|_)/.test(c.name)) && !(precision !== undefined && /[diuxXo]/.test(kind)) ? sign + out.padStart(width - sign.length, "0") : (sign + out).padStart(width);
    else out = sign + out;
    return out;
  });
}

crt("malloc _malloc_base", (c) => c.m.alloc(c.n(0)));
crt("calloc _calloc_base", (c) => c.m.alloc(c.n(0) * c.n(1)));
const resize = (c, old, size) => {
  if (!old) return c.m.alloc(size);
  if (!size) { c.m.free(old); return 0; }
  const had = c.m.allocations.get(old) ?? 0;
  if (size <= had && size * 2 > had) return old;
  const at = c.m.alloc(size);
  if (at) { c.m.write(at, c.m.read(old, Math.min(had, size))); c.m.free(old); }
  return at;
};
crt("realloc _realloc_base", (c) => resize(c, c.n(0), c.n(1)));
crt("_recalloc", (c) => resize(c, c.n(0), c.n(1) * c.n(2)));
crt("free _free_base", (c) => { c.m.free(c.n(0)); return 0; });
crt("_msize _msize_base", (c) => c.m.allocations.get(c.n(0)) ?? 0);
crt("_aligned_malloc", (c) => { const align = Math.max(16, c.n(1)), at = c.m.alloc(c.n(0) + align); return at ? Math.ceil(at / align) * align : 0; });
crt("_aligned_free", (c) => { c.m.free(c.n(0)); return 0; });
crt("_expand", () => 0);
crt("memcpy memmove", (c) => { if (c.n(2)) c.m.write(c.n(0), c.m.read(c.n(1), c.n(2))); return c.n(0); });
crt("memcpy_s memmove_s wmemcpy_s", (c) => { const size = c.n(3) * step(c); if (size) c.m.write(c.n(0), c.m.read(c.n(2), size)); return 0; });
crt("wmemcpy wmemmove", (c) => { if (c.n(2)) c.m.write(c.n(0), c.m.read(c.n(1), c.n(2) * 2)); return c.n(0); });
crt("memset", (c) => { if (c.n(2)) c.m.write(c.n(0), new Uint8Array(c.n(2)).fill(c.d(1) & 255)); return c.n(0); });
crt("memcmp", (c) => { const a = c.data(c.n(0), c.n(2)), b = c.data(c.n(1), c.n(2)); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; });
crt("memchr", (c) => { const i = c.n(2) ? c.m.tryRead(c.n(0), c.n(2)).indexOf(c.d(1) & 255) : -1; return i < 0 ? 0 : c.n(0) + i; });

const raw = (c, i, limit = 1 << 24) => { const at = c.n(i); if (!at) throw c.m.badMemory("read", 0); return c.wide ? c.m.string(at, true, limit) : latin(untilZero(c.m, at, limit)); };
const store = (c, at, value, end = "\0") => c.m.write(at, c.wide ? c.m.encode(value + end, true, false) : bytesOf(value + end));
crt("strlen wcslen", (c) => (c.wide || !c.n(0) ? raw(c, 0).length : untilZero(c.m, c.n(0)).length));
crt("strnlen wcsnlen", (c) => raw(c, 0, c.n(1)).length);
crt("strcpy wcscpy _mbscpy", (c) => { store(c, c.n(0), raw(c, 1)); return c.n(0); });
crt("strcat wcscat", (c) => { store(c, c.n(0), raw(c, 0) + raw(c, 1)); return c.n(0); });
crt("strncpy wcsncpy", (c) => { store(c, c.n(0), raw(c, 1, c.n(2)).padEnd(c.n(2), "\0"), ""); return c.n(0); });
crt("strncat wcsncat", (c) => { store(c, c.n(0), raw(c, 0) + raw(c, 1, c.n(2))); return c.n(0); });
crt("strcpy_s wcscpy_s", (c) => { store(c, c.n(0), raw(c, 2)); return 0; });
crt("strcat_s wcscat_s", (c) => { store(c, c.n(0), raw(c, 0) + raw(c, 2)); return 0; });
crt("strncpy_s wcsncpy_s", (c) => { store(c, c.n(0), raw(c, 2, Math.min(c.n(3) < 0 ? 1 << 24 : c.n(3), c.n(1) - 1))); return 0; });
crt("strncat_s wcsncat_s", (c) => { store(c, c.n(0), raw(c, 0) + raw(c, 2, c.n(3) < 0 ? 1 << 24 : c.n(3))); return 0; });
crt("strcmp wcscmp strcoll wcscoll", (c) => compare(raw(c, 0), raw(c, 1)));
crt("strncmp wcsncmp", (c) => compare(raw(c, 0, c.n(2)), raw(c, 1, c.n(2))));
crt("_stricmp _wcsicmp _strcmpi stricmp strcasecmp _stricoll _wcsicoll", (c) => compare(raw(c, 0).toLowerCase(), raw(c, 1).toLowerCase()));
crt("_strnicmp _wcsnicmp strnicmp", (c) => compare(raw(c, 0, c.n(2)).toLowerCase(), raw(c, 1, c.n(2)).toLowerCase()));
crt("strxfrm wcsxfrm", (c) => { const text = raw(c, 1); if (c.n(2) > text.length) store(c, c.n(0), text); return text.length; });
const found = (c, i) => (i < 0 ? 0 : c.n(0) + i * step(c));
crt("strstr wcsstr", (c) => found(c, raw(c, 0).indexOf(raw(c, 1))));
const unit = (c, i) => String.fromCharCode(c.d(i) & (c.wide ? 65535 : 255));
const findLetter = (c) => {
  const wanted = c.d(1) & 255;
  for (let from = c.n(0), size = 256; ; from += size, size = 1 << 24) {
    const part = untilZero(c.m, from, size), i = part.indexOf(wanted);
    if (i >= 0) return from + i;
    if (part.length < size) return wanted ? 0 : from + part.length;
  }
};
crt("strchr wcschr", (c) => (c.wide || !c.n(0) ? found(c, (raw(c, 0) + "\0").indexOf(unit(c, 1))) : findLetter(c)));
crt("strrchr wcsrchr", (c) => found(c, (raw(c, 0) + "\0").lastIndexOf(unit(c, 1))));
crt("strpbrk wcspbrk", (c) => { const cut = raw(c, 1); return found(c, [...raw(c, 0).split("")].findIndex((ch) => cut.includes(ch))); });
crt("strspn wcsspn", (c) => { const text = raw(c, 0), set = raw(c, 1); let i = 0; while (i < text.length && set.includes(text[i])) i++; return i; });
crt("strcspn wcscspn", (c) => { const text = raw(c, 0), set = raw(c, 1); let i = 0; while (i < text.length && !set.includes(text[i])) i++; return i; });
const token = (c, from, keep) => {
  if (!from) { keep(0); return 0; }
  const text = c.wide ? c.m.string(from, true, 1 << 24) : latin(untilZero(c.m, from)), cut = raw(c, 1);
  let a = 0; while (a < text.length && cut.includes(text[a])) a++;
  if (a >= text.length) { keep(0); return 0; }
  let b = a; while (b < text.length && !cut.includes(text[b])) b++;
  if (b < text.length) { c.m.write(from + b * step(c), new Uint8Array(step(c))); keep(from + (b + 1) * step(c)); } else keep(0);
  return from + a * step(c);
};
crt("strtok", (c) => token(c, c.n(0) || c.m.state.token || 0, (at) => { c.m.state.token = at; }));
crt("wcstok", (c) => { const at = c.m.oldRuntime.has("wcstok") ? 0 : c.n(2), from = c.n(0) || (at ? c.m.ptr(at) : c.m.state.wideToken || 0); return token(c, from, (next) => { if (at) c.m.putPtr(at, next); else c.m.state.wideToken = next; }); });
crt("strtok_s wcstok_s", (c) => { const at = c.n(2); return token(c, c.n(0) || c.m.ptr(at), (next) => c.m.putPtr(at, next)); });
crt("_strdup strdup _wcsdup", (c) => { if (!c.n(0)) return 0; const v = raw(c, 0), at = c.m.alloc((v.length + 1) * step(c)); store(c, at, v); return at; });
crt("_strrev _wcsrev", (c) => { store(c, c.n(0), raw(c, 0).split("").reverse().join("")); return c.n(0); });
crt("_strlwr _wcslwr _strlwr_s _wcslwr_s", (c) => { store(c, c.n(0), raw(c, 0).toLowerCase()); return c.name.endsWith("_s") ? 0 : c.n(0); });
crt("_strupr _wcsupr _strupr_s _wcsupr_s", (c) => { store(c, c.n(0), raw(c, 0).toUpperCase()); return c.name.endsWith("_s") ? 0 : c.n(0); });
crt("_memicmp", (c) => compare(latin(c.data(c.n(0), c.n(2))).toLowerCase(), latin(c.data(c.n(1), c.n(2))).toLowerCase()));

const integer = (c, bits, unsigned) => {
  const text = raw(c, 0, 4096), m = text.match(/^\s*([-+]?)(0x(?=[0-9a-f]))?([0-9a-z]*)/i);
  let base = c.d(2) || (m[2] ? 16 : m[3].startsWith("0") && m[3].length > 1 ? 8 : 10), value = 0n, used = 0;
  const body = m[2] && base !== 16 ? "0" : m[3], start = m[0].length - m[3].length;
  for (const ch of body.toLowerCase()) { const digit = ch >= "a" ? ch.charCodeAt(0) - 87 : ch.charCodeAt(0) - 48; if (digit >= base) break; value = value * BigInt(base) + BigInt(digit); used++; }
  if (c.n(1)) c.m.putPtr(c.n(1), c.n(0) + (used ? start + used : 0) * step(c));
  if (m[1] === "-") value = -value;
  const most = unsigned ? (1n << BigInt(bits)) - 1n : (1n << BigInt(bits - 1)) - 1n;
  if (value > most) { value = most; setErrno(c, 34); } else if (!unsigned && value < -most - 1n) { value = -most - 1n; setErrno(c, 34); }
  return value;
};
crt("strtol wcstol", (c) => Number(integer(c, 32, false)));
crt("strtoul wcstoul", (c) => Number(BigInt.asUintN(32, integer(c, 32, true))));
crt("strtoll wcstoll _strtoi64 _wcstoi64", (c) => c.long(integer(c, 64, false)));
crt("strtoull wcstoull _strtoui64 _wcstoui64", (c) => c.long(integer(c, 64, true)));
crt("atoi atol _wtoi _wtol", (c) => { if (c.name.startsWith("_w")) c.wide = true; return parseInt(raw(c, 0), 10) || 0; });
crt("_atoi64 atoll _wtoi64", (c) => { if (c.name.startsWith("_w")) c.wide = true; return c.long(BigInt(raw(c, 0).match(/^\s*([-+]?\d+)/)?.[1] ?? 0)); });
const real = (c) => { const text = raw(c, 0, 4096), m = text.match(/^\s*[-+]?(?:inf(?:inity)?|nan|(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i); const body = m?.[0].trim().toLowerCase() ?? ""; return { size: m?.[0].length ?? 0, value: /inf/.test(body) ? (body.startsWith("-") ? -Infinity : Infinity) : /nan/.test(body) ? NaN : Number(body) || 0 }; };
crt("strtod wcstod", (c) => { const { size, value } = real(c); if (c.n(1)) c.m.putPtr(c.n(1), c.n(0) + size * step(c)); return c.real(value); });
crt("atof _wtof", (c) => { if (c.name.startsWith("_w")) c.wide = true; return c.real(real(c).value); });
const written = (c, value, base, at) => { store(c, at, value.toString(base)); return at; };
crt("_itoa _ltoa itoa", (c) => written(c, c.d(2) === 10 ? signed(c.d(0)) : c.d(0), c.d(2), c.n(1)));
crt("_itow _ltow", (c) => { c.wide = true; return written(c, c.d(2) === 10 ? signed(c.d(0)) : c.d(0), c.d(2), c.n(1)); });
crt("_itoa_s _itow_s _ltoa_s _ltow_s", (c) => { c.wide = /ow/.test(c.name); written(c, c.d(3) === 10 ? signed(c.d(0)) : c.d(0), c.d(3), c.n(1)); return 0; });
crt("_ultoa _ultow", (c) => { c.wide = c.name.endsWith("w"); return written(c, c.d(0), c.d(2), c.n(1)); });

const turned = (c, change) => { const n = c.d(0); if (n > 65535) return signed(c.d(0)); const text = String.fromCharCode(n), out = change(text); return out.length === 1 && (/^tow/.test(c.name) || n < 128) ? out.charCodeAt(0) : n; };
crt("tolower towlower _tolower_l _towlower_l", (c) => turned(c, (t) => t.toLowerCase()));
crt("toupper towupper _toupper_l _towupper_l", (c) => turned(c, (t) => t.toUpperCase()));
const CLASSES = { alpha: 0x103, digit: 4, alnum: 0x107, space: 8, upper: 1, lower: 2, xdigit: 128, punct: 16, print: 0x157, graph: 0x117, cntrl: 32, blank: 64 };
const typeOf = (code) => { const t = characterTypes(String.fromCharCode(code)); return t[0] | (t[1] << 8); };
for (const [name, mask] of Object.entries(CLASSES)) crt(`is${name} isw${name} _is${name}_l _isw${name}_l`, (c) => { const code = c.d(0); if (code > 65535 || (!/isw/.test(c.name) && code > 127)) return 0; return typeOf(code) & mask; });
crt("isleadbyte _ismbblead", () => 0);
crt("iswctype", (c) => typeOf(c.d(0) & 65535) & c.d(1));

crt("rand", (c) => ((c.m.state.random = (Math.imul(c.m.state.random, 214013) + 2531011) >>> 0) >>> 16) & 0x7fff);
crt("srand", (c) => { c.m.state.random = c.d(0); return 0; });
crt("rand_s", (c) => { c.m.write(c.n(0), random(c.m, 4)); return 0; });
const seconds = (m) => Math.floor(dateOf(m).getTime() / 1000);
crt("time _time64", (c) => { const t = seconds(c.m); if (c.n(0)) c.m.put64(c.n(0), t); return c.long(BigInt(t)); });
crt("_time32", (c) => { const t = seconds(c.m); if (c.n(0)) c.m.put32(c.n(0), t); return t; });
crt("clock", (c) => Math.floor(c.m.askTime() - 5400000));
crt("_ftime64 _ftime64_s _ftime32", (c) => { c.m.put64(c.n(0), seconds(c.m)); c.m.put32(c.n(0) + 8, 0); c.m.put32(c.n(0) + 12, 0); return 0; });
const parts = (d) => [d.getUTCSeconds(), d.getUTCMinutes(), d.getUTCHours(), d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear() - 1900, d.getUTCDay(), Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000), 0];
const giveTime = (c, to, at, small) => { const t = small ? c.m.u32(at) : Number(BigInt.asIntN(64, c.m.big(at))); parts(new Date(t * 1000)).forEach((v, i) => c.m.put32(to + i * 4, v)); return to; };
crt("gmtime localtime _gmtime64 _localtime64", (c) => giveTime(c, (c.m.state.timeParts ??= c.m.alloc(64)), c.n(0)));
crt("_gmtime32 _localtime32", (c) => giveTime(c, (c.m.state.timeParts ??= c.m.alloc(64)), c.n(0), true));
crt("_gmtime64_s _localtime64_s gmtime_s localtime_s", (c) => { giveTime(c, c.n(0), c.n(1)); return 0; });
crt("mktime _mktime64 _mkgmtime64 _mkgmtime", (c) => { const f = Array.from({ length: 6 }, (_, i) => signed(c.m.u32(c.n(0) + i * 4))), d = new Date(Date.UTC(f[5] + 1900, f[4], f[3], f[2], f[1], f[0])); parts(d).forEach((v, i) => c.m.put32(c.n(0) + i * 4, v)); return c.long(BigInt(d.getTime() / 1000)); });
const NAMES = { a: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], b: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
export const timeText = (m, at, pattern) => {
  const f = Array.from({ length: 9 }, (_, i) => signed(m.u32(at + i * 4))), two = (n) => String(n).padStart(2, "0"), year = f[5] + 1900;
  const table = { Y: () => year, y: () => two(year % 100), m: () => two(f[4] + 1), d: () => two(f[3]), H: () => two(f[2]), I: () => two(f[2] % 12 || 12), M: () => two(f[1]), S: () => two(f[0]), p: () => (f[2] < 12 ? "AM" : "PM"), a: () => NAMES.a[f[6]].slice(0, 3), A: () => NAMES.a[f[6]], b: () => NAMES.b[f[4]].slice(0, 3), B: () => NAMES.b[f[4]], j: () => String(f[7] + 1).padStart(3, "0"), "%": () => "%", X: () => `${two(f[2])}:${two(f[1])}:${two(f[0])}`, x: () => `${two(f[4] + 1)}/${two(f[3])}/${two(year % 100)}`, w: () => f[6], z: () => "+0000", Z: () => "UTC" };
  return pattern.replace(/%#?([A-Za-z%])/g, (_, k) => String(table[k]?.() ?? ""));
};
crt("strftime wcsftime", (c) => {
  const text = timeText(c.m, c.n(3), raw(c, 2));
  if (text.length >= c.n(1)) return 0;
  store(c, c.n(0), text);
  return text.length;
});
crt("_tzset tzset", () => 0);

crt("getenv _wgetenv", (c) => { c.wide = c.name === "_wgetenv"; const v = environment(c, c.s(0)); return v === undefined || v === null ? 0 : c.m.newString(v, c.wide); });
crt("_dupenv_s _wdupenv_s", (c) => { c.wide = c.name === "_wdupenv_s"; const v = environment(c, c.s(2)); c.m.putPtr(c.n(0), v ? c.m.newString(v, c.wide) : 0); if (c.n(1)) c.m.putPtr(c.n(1), v ? v.length + 1 : 0); return 0; });
crt("getenv_s _wgetenv_s", (c) => { c.wide = c.name === "_wgetenv_s"; const v = environment(c, c.s(3)); if (c.n(0)) c.m.putPtr(c.n(0), v ? v.length + 1 : 0); if (v && c.n(1) && c.n(2) > v.length) c.m.putString(c.n(1), v, c.wide); return 0; });
crt("_putenv_s _wputenv_s", (c) => { c.wide = c.name === "_wputenv_s"; setVariable(c.m, c.s(0), c.s(1) || null); return 0; });
crt("_putenv _wputenv putenv", (c) => { c.wide = c.name === "_wputenv"; const [name, ...rest] = c.s(0).split("="); setVariable(c.m, name, rest.join("=") || null); return 0; });
crt("system _wsystem", (c) => { if (!c.n(0)) return 1; c.pc.answer = null; c.pc.run(c.s(0, c.name === "_wsystem")); return answerOf(c, (text, i) => print(c, text, i)); });
crt("_popen popen _wpopen", (c) => {
  let said = "";
  c.pc.answer = null;
  c.pc.run(c.s(0, c.name === "_wpopen"));
  const code = answerOf(c, (text, i) => { if (i === 1) said = text.replace(/\r\n/g, "\n"); });
  return c.m.open({ kind: "file", path: "pipe", data: bytesOf(said), at: 0, quiet: true, code });
});
crt("_pclose pclose", (c) => { const code = c.m.handles.get(c.n(0))?.code ?? 0; c.m.handles.delete(c.n(0)); return code; });
const spawned = (c) => { const wide = c.name.startsWith("_w"); c.pc.run(c.s(/spawn/.test(c.name) ? 1 : 0, wide)); return 0x2222; };
crt("_spawnl _spawnlp _spawnv _spawnvp _spawnve _wspawnl _wspawnv _wspawnvp _wspawnve _execl _execv _execvp _wexecl _wexecv _wexecvp", spawned);

const standardOf = (c, i) => c.m.standard && c.m.handles.get(c.m.standard[i]);
const give = (file, data) => { if (file.kind === "pipe") writePipe(file, data); else putBytes(file, data); };
export const print = (c, text, i = 1) => { const out = standardOf(c, i); if (out?.pipe || out?.data) give(out, bytesOf(text)); else c.pc.print?.(text); return text.length; };
const streams = (m) => (m.state.iob ??= m.alloc(512));
export const stdStream = (m, i) => streams(m) + i * (m.is64 ? 48 : 32);
const STANDARD = [0x10, 0x14, 0x18];
const streamOf = (c, h) => { const { iob } = c.m.state; if (iob && h >= iob && h < iob + 512) return { standard: Math.floor((h - iob) / (c.m.is64 ? 48 : 32)) }; const file = c.m.handles.get(h) ?? { standard: 1 }; if (file.shared) takeBack(c.m, file); return file; };
const SHARED_SIZE = 4096;
const takeBack = (m, file) => { const left = signed(m.u32(file.shared + m.word * 2)); if (left > 0) { file.at -= left; file.end = false; } m.putPtr(file.shared + m.word, m.ptr(file.shared)); m.put32(file.shared + m.word * 2, 0); };
crt("_get_stream_buffer_pointers", (c) => {
  const { m } = c, file = streamOf(c, c.n(0)), at = (file.shared ??= m.alloc(m.word * 4));
  if (!m.ptr(at)) { const room = m.alloc(SHARED_SIZE); m.putPtr(at, room); m.putPtr(at + m.word, room); }
  [0, m.word, m.word * 2].forEach((offset, i) => c.n(i + 1) && m.putPtr(c.n(i + 1), at + offset));
  return 0;
});
const intoFile = (c, h, text) => { const f = streamOf(c, h); if (f.kind === "file" || f.kind === "pipe") give(f, bytesOf(text)); else print(c, text, f.standard === 2 ? 2 : 1); return text.length; };
crt("printf printf_s", (c) => print(c, format(c, raw(c, 0), values(c, 1), false)));
crt("wprintf wprintf_s", (c) => print(c, format(c, c.s(0, true), values(c, 1), true)));
crt("puts", (c) => print(c, raw(c, 0) + "\n"));
crt("_putws", (c) => print(c, c.s(0, true) + "\n"));
crt("putchar putwchar", (c) => { print(c, String.fromCharCode(c.d(0) & 65535)); return c.d(0); });
crt("fprintf fprintf_s", (c) => intoFile(c, c.n(0), format(c, raw(c, 1), values(c, 2), false)));
crt("fwprintf fwprintf_s", (c) => intoFile(c, c.n(0), format(c, c.s(1, true), values(c, 2), true)));
crt("vfprintf", (c) => intoFile(c, c.n(0), format(c, raw(c, 1), stored(c, c.n(2)), false)));
crt("vfwprintf", (c) => intoFile(c, c.n(0), format(c, c.s(1, true), stored(c, c.n(2)), true)));
crt("vprintf", (c) => print(c, format(c, raw(c, 0), stored(c, c.n(1)), false)));
crt("vwprintf", (c) => print(c, format(c, c.s(0, true), stored(c, c.n(1)), true)));
const bounded = (c, text, at, size) => { if (at && size > 0) store(c, at, text.slice(0, size - 1)); return text.length; };
crt("sprintf", (c) => bounded(c, format(c, raw(c, 1), values(c, 2), false), c.n(0), Infinity));
crt("vsprintf", (c) => bounded(c, format(c, raw(c, 1), stored(c, c.n(2)), false), c.n(0), Infinity));
const oldBounded = (c, text, at, size) => { if (at && size) store(c, at, text.slice(0, size), text.length < size ? "\0" : ""); return at && text.length > size ? INVALID : text.length; };
const safeBounded = (c, text, at, size) => { if (at && size) store(c, at, text.length < size ? text : ""); return text.length < size ? text.length : INVALID; };
const countBounded = (c, text, at, size, count) => { const limit = count < 0 || count >= 0xffffffff ? size - 1 : count; if (Math.min(limit, text.length) >= size) { if (at && size) store(c, at, ""); return INVALID; } if (at) store(c, at, text.slice(0, limit)); return text.length > limit ? INVALID : text.length; };
crt("snprintf", (c) => bounded(c, format(c, raw(c, 2), values(c, 3), false), c.n(0), c.n(1)));
crt("vsnprintf", (c) => bounded(c, format(c, raw(c, 2), stored(c, c.n(3)), false), c.n(0), c.n(1)));
for (const wide of [false, true]) {
  const widen = (c) => { c.wide = wide; return c; }, shape = wide ? "wprintf" : "printf";
  crt(`_sn${shape}`, (c) => oldBounded(widen(c), format(c, raw(c, 2), values(c, 3), wide), c.n(0), c.n(1)));
  crt(`_vsn${shape}`, (c) => oldBounded(widen(c), format(c, raw(c, 2), stored(c, c.n(3)), wide), c.n(0), c.n(1)));
  crt(`s${shape}_s`, (c) => safeBounded(widen(c), format(c, raw(c, 2), values(c, 3), wide), c.n(0), c.n(1)));
  crt(`vs${shape}_s`, (c) => safeBounded(widen(c), format(c, raw(c, 2), stored(c, c.n(3)), wide), c.n(0), c.n(1)));
  crt(`_sn${shape}_s`, (c) => countBounded(widen(c), format(c, raw(c, 3), values(c, 4), wide), c.n(0), c.n(1), c.n(2)));
  crt(`_vsn${shape}_s`, (c) => countBounded(widen(c), format(c, raw(c, 3), stored(c, c.n(4)), wide), c.n(0), c.n(1), c.n(2)));
}
crt("swprintf _swprintf", (c) => { c.wide = true; return bounded(c, format(c, raw(c, 1), values(c, 2), true), c.n(0), Infinity); });
crt("vswprintf _vswprintf", (c) => { c.wide = true; return bounded(c, format(c, raw(c, 1), stored(c, c.n(2)), true), c.n(0), Infinity); });
crt("_scprintf", (c) => format(c, raw(c, 0), values(c, 1), false).length);
crt("_vscprintf", (c) => format(c, raw(c, 0), stored(c, c.n(1)), false).length);
crt("_vscwprintf", (c) => format(c, c.s(0, true), stored(c, c.n(1)), true).length);
const ucrt = (c) => {
  const shift = c.m.is64 ? 0 : 1, extra = c.name.includes("snprintf_s") || c.name.includes("snwprintf_s") ? 1 : 0;
  c.wide = /vsw|vsnw/.test(c.name);
  const template = raw(c, 3 + shift + extra), text = format(c, template, stored(c, c.n(5 + shift + extra)), c.wide), at = c.n(1 + shift), size = c.n(2 + shift);
  const options = c.d(0), room = size < 0 ? Infinity : size;
  if (at && room > 0) store(c, at, text.slice(0, room - 1));
  return text.length >= room && at && !(options & 2) ? INVALID : text.length;
};
crt("__stdio_common_vsprintf __stdio_common_vsprintf_s __stdio_common_vsprintf_p __stdio_common_vswprintf __stdio_common_vswprintf_s __stdio_common_vsnprintf_s __stdio_common_vsnwprintf_s", ucrt);
crt("__stdio_common_vfprintf __stdio_common_vfwprintf __stdio_common_vfprintf_s __stdio_common_vfwprintf_s", (c) => { const s = c.m.is64 ? 0 : 1; c.wide = c.name.includes("vfw"); return intoFile(c, c.n(1 + s), format(c, raw(c, 2 + s), stored(c, c.n(4 + s)), c.wide)); });
const wholeNumber = (text, kind) => {
  const [, sign, digits] = /^([-+]?)(.*)$/.exec(text.toLowerCase()), bare = digits.replace(/^0x/, "");
  const value = kind === "x" || (kind === "i" && digits.startsWith("0x")) ? BigInt(`0x${bare || 0}`) : kind === "o" || (kind === "i" && /^0\d/.test(digits)) ? BigInt(`0o${digits}`) : BigInt(digits);
  return sign === "-" ? -value : value;
};
function scan(c, text, template, source, safe = false) {
  let at = 0, count = 0, index = 0;
  for (const m of template.matchAll(/%(\*)?(\d+)?(hh|h|ll|l|I64|z|w)?(\[\^?\]?[^\]]*\]|[diouxXcCsSnp%fgeEG])|\s+|[^%\s]/g)) {
    const [whole, skip, width, size, shape] = m, foreign = /^[CS]$/.test(shape ?? ""), kind = shape && shape[0] !== "[" ? (shape === "p" ? "x" : shape.toLowerCase()) : shape;
    if (!kind) { if (/\s/.test(whole)) while (/\s/.test(text[at] ?? "")) at++; else if (text[at++] !== whole) break; continue; }
    if (kind === "%") { if (text[at++] !== "%") break; continue; }
    if (kind === "n") { c.m.put32(source.n(index++), at); continue; }
    if (!/^[c[]/.test(kind)) while (/\s/.test(text[at] ?? "")) at++;
    const rest = text.slice(at, width ? at + Number(width) : undefined);
    const pattern = kind === "s" ? /^\S+/ : kind === "c" ? new RegExp(`^[\\s\\S]{${width ?? 1}}`) : kind[0] === "[" ? new RegExp(`^${kind.replace(/\\/g, "\\\\")}+`) : kind === "x" ? /^[-+]?(?:0x(?=[0-9a-f]))?[0-9a-f]+/i : kind === "o" ? /^[-+]?[0-7]+/ : kind === "i" ? /^[-+]?(?:0x[0-9a-f]+|0[0-7]*|[1-9]\d*)/i : /[fge]/.test(kind) ? /^[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i : /^[-+]?\d+/;
    const hit = rest.match(pattern)?.[0];
    if (hit === undefined) break;
    at += hit.length;
    if (skip) continue;
    const to = source.n(index++), isText = kind === "c" || kind === "s" || kind[0] === "[", wide = size === "l" || size === "w" ? true : size === "h" ? false : foreign ? !c.wide : c.wide;
    if (isText && safe) { const room = Number(source.n(index++)) >>> 0; if (hit.length + (kind === "c" ? 0 : 1) > room) { if (room) c.m.write(to, new Uint8Array(wide ? 2 : 1)); break; } }
    count++;
    if (isText) c.m.write(to, wide ? c.m.encode(hit, true, kind !== "c") : bytesOf(kind === "c" ? hit : `${hit}\0`));
    else if (/[fge]/.test(kind)) { if (size === "l") c.m.write(to, new Uint8Array(new Float64Array([Number(hit)]).buffer)); else c.m.write(to, new Uint8Array(new Float32Array([Number(hit)]).buffer)); } else {
      const value = wholeNumber(hit, kind);
      if (size === "ll" || size === "I64" || ((size === "z" || shape === "p") && c.m.is64)) c.m.put64(to, BigInt.asUintN(64, value)); else if (size === "h") c.m.put16(to, Number(value & 65535n)); else if (size === "hh") c.m.write(to, Uint8Array.of(Number(value & 255n))); else c.m.put32(to, Number(BigInt.asUintN(32, value)));
    }
  }
  return count || (text.trim().length ? 0 : INVALID);
}
crt("sscanf sscanf_s", (c) => scan(c, raw(c, 0), raw(c, 1), values(c, 2), c.name.endsWith("_s")));
crt("swscanf swscanf_s", (c) => { c.wide = true; return scan(c, raw(c, 0), raw(c, 1), values(c, 2), c.name.endsWith("_s")); });
crt("__stdio_common_vsscanf __stdio_common_vswscanf", (c) => { const s = c.m.is64 ? 0 : 1; c.wide = c.name.endsWith("vswscanf"); return scan(c, raw(c, 1 + s), raw(c, 3 + s), stored(c, c.n(5 + s)), Boolean(c.d(0) & 1)); });
crt("scanf wscanf fscanf __stdio_common_vfscanf", () => INVALID);

const setErrno = (c, code) => c.m.put32(errno(c), code);
export const fileOpen = (c, path, mode) => {
  const h = openFile(c, path, mode.includes("r") && !mode.includes("+") ? 0x80000000 : 0x40000000, mode.includes("r") ? 3 : mode.includes("a") ? 4 : 2);
  const file = c.m.handles.get(h);
  if (h === INVALID || file?.kind !== "file") { setErrno(c, 2); return 0; }
  file.stream = h; file.readOnly = mode.includes("r") && !mode.includes("+");
  if (mode.includes("a")) file.at = file.data.length;
  return h;
};
crt("fopen _fsopen", (c) => fileOpen(c, c.s(0, false), c.s(1, false)));
crt("_wfopen _wfsopen", (c) => fileOpen(c, c.s(0, true), c.s(1, true)));
crt("fopen_s", (c) => { const h = fileOpen(c, c.s(1, false), c.s(2, false)); c.m.putPtr(c.n(0), h); return h ? 0 : 2; });
crt("_wfopen_s", (c) => { const h = fileOpen(c, c.s(1, true), c.s(2, true)); c.m.putPtr(c.n(0), h); return h ? 0 : 2; });
crt("fclose _fclose_nolock", (c) => { const f = streamOf(c, c.n(0)); if (f.kind === "file") closeFile(c, f); c.m.handles.delete(c.n(0)); return 0; });
crt("_fcloseall", () => 0);
crt("fread _fread_nolock", (c) => { const f = streamOf(c, c.n(3)), size = c.n(1) * c.n(2); if (!f.data || !size) return 0; const part = takeBytes(c, f, size); c.m.write(c.n(0), part); if (part.length < size) f.end = true; return Math.floor(part.length / c.n(1)); });
crt("fread_s", (c) => { const f = streamOf(c, c.n(4)), size = c.n(2) * c.n(3); if (!f.data || !size) return 0; const part = takeBytes(c, f, size); c.m.write(c.n(0), part); if (part.length < size) f.end = true; return Math.floor(part.length / c.n(2)); });
crt("fwrite _fwrite_nolock", (c) => { const f = streamOf(c, c.n(3)), data = c.data(c.n(0), c.n(1) * c.n(2)); if (f.kind === "file") putBytes(f, data); else print(c, latin(data.subarray(0, 4096))); return c.n(2); });
crt("fputs", (c) => intoFile(c, c.n(1), raw(c, 0)));
crt("fputws", (c) => intoFile(c, c.n(1), c.s(0, true)));
crt("fputc putc", (c) => { intoFile(c, c.n(1), String.fromCharCode(c.d(0) & 255)); return c.d(0) & 255; });
crt("fputwc putwc", (c) => { intoFile(c, c.n(1), String.fromCharCode(c.d(0) & 65535)); return c.d(0) & 65535; });
crt("fgets", (c) => { const f = streamOf(c, c.n(2)); if (!f.data) return 0; const rest = f.data.subarray(f.at, f.at + signed(c.d(1)) - 1), nl = rest.indexOf(10), part = takeBytes(c, f, nl < 0 ? rest.length : nl + 1); if (!part.length) { f.end = true; return 0; } c.m.write(c.n(0), joined(part, new Uint8Array(1))); return c.n(0); });
crt("fgetc getc _getc_nolock", (c) => { const f = streamOf(c, c.n(0)), ahead = f.shared && f.readOnly, part = f.data ? takeBytes(c, f, ahead ? SHARED_SIZE : 1) : []; if (ahead && part.length) { const room = c.m.ptr(f.shared); c.m.write(room, part); c.m.putPtr(f.shared + c.m.word, room + 1); c.m.put32(f.shared + c.m.word * 2, part.length - 1); } if (!part.length) { f.end = true; return INVALID; } return part[0]; });
crt("getchar _getch _getche getwchar _getwch", (c) => { if (c.m.state.inputs > 20) return INVALID; c.m.state.inputs = (c.m.state.inputs ?? 0) + 1; return 13; });
crt("_kbhit", () => 0);
crt("ungetc", (c) => { const f = streamOf(c, c.n(1)); if (f.at > 0) f.at--; f.end = false; return c.d(0); });
crt("feof", (c) => (streamOf(c, c.n(0)).end ? 16 : 0));
crt("clearerr", (c) => { streamOf(c, c.n(0)).end = false; return 0; });
crt("fseek", (c) => { const f = streamOf(c, c.n(0)); if (!f.data) return INVALID; f.end = false; seek(f, signed(c.d(1)), c.d(2)); return 0; });
crt("_fseeki64", (c) => { const f = streamOf(c, c.n(0)), s = c.m.is64 ? 0 : 1; if (!f.data) return INVALID; f.end = false; seek(f, Number(BigInt.asIntN(64, c.big(1))), c.d(2 + s)); return 0; });
crt("ftell", (c) => streamOf(c, c.n(0)).at ?? INVALID);
crt("_ftelli64", (c) => c.long(BigInt(streamOf(c, c.n(0)).at ?? -1)));
crt("fgetpos", (c) => { c.m.put64(c.n(1), streamOf(c, c.n(0)).at ?? 0); return 0; });
crt("fsetpos", (c) => { const f = streamOf(c, c.n(0)); if (f.data) f.at = Number(c.m.big(c.n(1))); return 0; });
crt("rewind", (c) => { const f = streamOf(c, c.n(0)); if (f.data) f.at = 0; return 0; });
crt("remove _unlink unlink _wremove _wunlink", (c) => { if (c.pc.remove(c.s(0, c.name.startsWith("_w")))) return 0; setErrno(c, 2); return INVALID; });
crt("rename _wrename", (c) => { const wide = c.name === "_wrename"; if (!c.pc.copy(c.s(0, wide), c.s(1, wide))) return INVALID; c.pc.remove(c.s(0, wide)); return 0; });
crt("_access _waccess _access_s _waccess_s", (c) => { const path = c.s(0, c.name.startsWith("_w")); if (c.pc.lookup(path) || c.pc.isDirectory(path)) return 0; setErrno(c, 2); return c.name.endsWith("_s") ? 2 : INVALID; });
crt("_mkdir _wmkdir mkdir", (c) => { const path = c.s(0, c.name === "_wmkdir"); if (c.pc.isDirectory(path)) { setErrno(c, 17); return INVALID; } c.pc.makeDirectory(path); return 0; });
crt("_rmdir _wrmdir", () => 0);
crt("_getcwd _wgetcwd", (c) => { const wide = c.name === "_wgetcwd", path = c.m.state.folder ?? c.m.program.replace(/\\[^\\]+$/, ""); if (!c.n(0)) return c.m.newString(path, wide); c.m.putString(c.n(0), path, wide); return c.n(0); });
crt("_chdir _wchdir", (c) => { c.m.state.folder = c.pc.normalize(c.s(0, c.name === "_wchdir")); return 0; });
crt("_fullpath _wfullpath", (c) => { const wide = c.name === "_wfullpath", path = c.pc.normalize(c.s(1, wide)); if (!c.n(0)) return c.m.newString(path, wide); c.m.putString(c.n(0), path, wide); return c.n(0); });
crt("tmpfile", (c) => c.m.open({ kind: "file", path: "tmpfile", data: new Uint8Array(), at: 0, quiet: true }));

const table = (m) => (m.state.fds ??= new Map(STANDARD.map((h, i) => [i, { handle: m.standard?.[i] ?? h, standard: true }])));
const newFd = (m, entry) => { const fds = table(m); let i = 3; while (fds.has(i)) i++; fds.set(i, entry); return i; };
const fileOf = (c, i = 0) => { const entry = table(c.m).get(signed(c.d(i))); return entry ? c.m.handles.get(entry.handle) ?? entry : null; };
const lowOpen = (c, path, flags) => {
  const h = openFile(c, path, flags & 3 ? 0x40000000 : 0x80000000, flags & 0x100 ? (flags & 0x400 ? 1 : flags & 0x200 ? 2 : 4) : flags & 0x200 ? 5 : 3);
  if (h === INVALID) { setErrno(c, 2); return INVALID; }
  if (flags & 8) { const f = c.m.handles.get(h); f.at = f.data?.length ?? 0; }
  return newFd(c.m, { handle: h });
};
crt("_open _wopen open", (c) => lowOpen(c, c.s(0, c.name === "_wopen"), c.d(1)));
crt("_sopen_s _wsopen_s", (c) => { const fd = lowOpen(c, c.s(1, c.name.startsWith("_w")), c.d(2)); c.m.put32(c.n(0), fd); return fd < 0 ? 2 : 0; });
crt("_sopen _wsopen", (c) => lowOpen(c, c.s(0, c.name.startsWith("_w")), c.d(1)));
crt("_close close", (c) => { const fd = signed(c.d(0)), entry = table(c.m).get(fd), f = entry && c.m.handles.get(entry.handle); if (!entry) { setErrno(c, 9); return INVALID; } if (f?.kind === "file") closeFile(c, f); if (!entry.standard) { c.m.handles.delete(entry.handle); table(c.m).delete(fd); } return 0; });
crt("_read read", (c) => { const f = fileOf(c); if (f?.kind === "pipe") return readPipe(c, f, c.d(2), (part) => { c.m.write(c.n(1), part); return part.length; }); if (!f?.data) return 0; const part = takeBytes(c, f, c.d(2)); c.m.write(c.n(1), part); return part.length; });
crt("_write write", (c) => { const f = fileOf(c), data = c.data(c.n(1), c.d(2)); if (f?.kind === "file" || f?.kind === "pipe") give(f, data); else print(c, latin(data.subarray(0, 4096)), signed(c.d(0)) === 2 ? 2 : 1); return data.length; });
crt("_lseek lseek", (c) => { const f = fileOf(c); if (!f?.data) { setErrno(c, 29); return INVALID; } return seek(f, signed(c.d(1)), c.d(2)); });
crt("_lseeki64", (c) => { const f = fileOf(c), s = c.m.is64 ? 0 : 1; if (!f?.data) { setErrno(c, 29); return c.long(-1n); } return c.long(BigInt(seek(f, Number(BigInt.asIntN(64, c.big(1))), c.d(2 + s)))); });
crt("_tell", (c) => fileOf(c)?.at ?? INVALID);
crt("_filelength _filelengthi64", (c) => c.long(BigInt(fileOf(c)?.data?.length ?? 0)));
crt("_commit", () => 0);
crt("_eof", (c) => { const f = fileOf(c); return f?.data && f.at < f.data.length ? 0 : 1; });
crt("_dup dup", (c) => { const entry = table(c.m).get(signed(c.d(0))); if (!entry) { setErrno(c, 9); return INVALID; } return newFd(c.m, { ...entry, standard: false }); });
crt("_dup2 dup2", (c) => { const entry = table(c.m).get(signed(c.d(0))); if (!entry) return INVALID; table(c.m).set(signed(c.d(1)), { ...entry }); return 0; });
crt("_get_osfhandle", (c) => table(c.m).get(signed(c.d(0)))?.handle ?? INVALID);
crt("_open_osfhandle", (c) => newFd(c.m, { handle: c.n(0) }));
crt("_fdopen _wfdopen fdopen", (c) => { const fd = signed(c.d(0)), entry = table(c.m).get(fd); return !entry ? 0 : fd < 3 ? stdStream(c.m, fd) : entry.handle; });
crt("_fileno fileno", (c) => { const f = streamOf(c, c.n(0)); if (f.standard !== undefined) return Math.min(f.standard, 2); for (const [fd, entry] of table(c.m)) if (entry.handle === c.n(0)) return fd; return newFd(c.m, { handle: c.n(0) }); });
crt("_isatty isatty", (c) => (signed(c.d(0)) < 3 ? 64 : 0));
crt("_setmode setmode", () => 0x4000);
crt("_pipe", (c) => { newPipe(c.m).forEach((handle, i) => c.m.put32(c.n(0) + i * 4, newFd(c.m, { handle }))); return 0; });
const giveStat = (c, to, file, folder, name) => {
  const small = /i32$|^_?w?f?stat$/.test(name), time = 1734000000, size = file?.length ?? 0;
  c.m.write(to, new Uint8Array(small ? 48 : 56));
  c.m.put32(to, 2); c.m.put16(to + 6, folder ? 0x41ff : 0x81ff); c.m.put16(to + 8, 1); c.m.put32(to + 16, 2);
  if (small) c.m.put32(to + 20, size); else c.m.put64(to + 24, size);
  for (let i = 0; i < 3; i++) c.m.put64(to + (small ? 24 : 32) + i * 8, time);
  return 0;
};
crt("_stat64 _wstat64 _stat64i32 _wstat64i32 _stat _wstat stat", (c) => { const path = c.s(0, c.name.startsWith("_w")), file = c.pc.lookup(path), own = c.pc.normalize(path).toLowerCase() === c.m.program.toLowerCase(); if (!file && !own && !c.pc.isDirectory(path)) { setErrno(c, 2); return INVALID; } return giveStat(c, c.n(1), file?.data ?? (own ? c.m.bytes : null), !file && !own, c.name); });
crt("_fstat64 _fstat64i32 _fstat fstat", (c) => { const f = fileOf(c); if (!f) { setErrno(c, 9); return INVALID; } if (f.standard) { giveStat(c, c.n(1), null, false, c.name); c.m.put16(c.n(1) + 6, 0x2000); return 0; } return giveStat(c, c.n(1), f.data, f.kind === "folder", c.name); });
const entryInfo = (c, to, entry) => { c.m.write(to, new Uint8Array(560)); c.m.put32(to, entry.directory ? 16 : 32); const at = c.name.includes("i32") || !c.name.includes("64") ? 32 : 40; if (at === 32) c.m.put32(to + 32, entry.size); else c.m.put64(to + 32, entry.size); c.m.putString(to + (at === 32 ? 36 : 40), entry.name, c.wide); return 0; };
crt("_findfirst64 _findfirst64i32 _findfirst _wfindfirst64 _wfindfirst64i32", (c) => { c.wide = c.name.startsWith("_w"); const list = c.pc.list(c.s(0)); if (!list.length) { setErrno(c, 2); return INVALID; } entryInfo(c, c.n(1), list[0]); return c.m.open({ kind: "search", list, at: 1 }); });
crt("_findnext64 _findnext64i32 _findnext _wfindnext64 _wfindnext64i32", (c) => { c.wide = c.name.startsWith("_w"); const h = c.m.handles.get(c.n(0)), entry = h?.list?.[h.at++]; if (!entry) { setErrno(c, 2); return INVALID; } return entryInfo(c, c.n(1), entry); });
crt("_findclose", () => 0);
const splitPath = (path) => { const m = path.match(/^([a-z]:)?(.*[\\/])?([^\\/]*?)(\.[^.\\/]*)?$/i) ?? []; return [m[1] ?? "", m[2] ?? "", m[3] ?? "", m[4] ?? ""]; };
crt("_splitpath _wsplitpath", (c) => { c.wide = c.name === "_wsplitpath"; splitPath(c.s(0)).forEach((part, i) => c.n(i + 1) && c.m.putString(c.n(i + 1), part, c.wide)); return 0; });
crt("_splitpath_s _wsplitpath_s", (c) => { c.wide = c.name === "_wsplitpath_s"; splitPath(c.s(0)).forEach((part, i) => c.n(1 + i * 2) && c.m.putString(c.n(1 + i * 2), part, c.wide)); return 0; });
const makePath = (c, first) => { const [drive, folder, name, end] = [0, 1, 2, 3].map((i) => (c.n(first + i) ? c.s(first + i) : "")); c.m.putString(c.n(0), `${drive ? drive[0] + ":" : ""}${folder && !/[\\/]$/.test(folder) ? folder + "\\" : folder}${name}${end && !end.startsWith(".") ? "." : ""}${end}`, c.wide); return 0; };
crt("_makepath _wmakepath", (c) => { c.wide = c.name === "_wmakepath"; return makePath(c, 1); });
crt("_makepath_s _wmakepath_s", (c) => { c.wide = c.name === "_wmakepath_s"; return makePath(c, 2); });

crt("__acrt_iob_func", (c) => stdStream(c.m, c.d(0)));
crt("__iob_func _iob_func", (c) => streams(c.m));
crt("fflush _fflush_nolock setvbuf setbuf ferror _lock_file _unlock_file _lock _unlock signal _set_app_type __set_app_type _configthreadlocale _set_new_mode __setusermatherr _set_fmode _configure_narrow_argv _configure_wide_argv _initialize_narrow_environment _initialize_wide_environment _controlfp _control87 _clearfp _statusfp _fpreset _set_invalid_parameter_handler _set_thread_local_invalid_parameter_handler _get_invalid_parameter_handler _set_error_mode _set_abort_behavior _matherr _query_new_mode _callnewh _set_purecall_handler set_terminate _set_se_translator set_unexpected __crtSetUnhandledExceptionFilter _heapchk _invalid_parameter_noinfo _set_new_handler _set_output_format _register_thread_local_exe_atexit_callback __crt_debugger_hook __std_type_info_destroy_list _umask _wperror perror _create_locale _free_locale __vcrt_InitializeCriticalSectionEx _CrtSetReportMode _CrtSetDbgFlag _CrtDbgReport __telemetry_main_invoke_trigger __telemetry_main_return_trigger fegetround fesetround fegetenv feclearexcept", () => 0);
crt("raise", (c) => { if (c.d(0) === 22) c.m.stop("crash"); return 0; });
crt("_controlfp_s", (c) => { if (c.n(0)) c.m.put32(c.n(0), 0x9001f); return 0; });
const errno = (c) => c.thread.teb + 0x1f80;
crt("_errno", errno);
crt("__doserrno", (c) => errno(c) + 16);
crt("_get_errno", (c) => { c.m.put32(c.n(0), c.m.u32(errno(c))); return 0; });
crt("_set_errno", (c) => { setErrno(c, c.d(0)); return 0; });
crt("_get_doserrno _set_doserrno", () => 0);
const MESSAGES = { 0: "No error", 2: "No such file or directory", 9: "Bad file descriptor", 13: "Permission denied", 17: "File exists", 22: "Invalid argument", 34: "Result too large" };
crt("strerror _wcserror", (c) => c.m.newString(MESSAGES[c.d(0)] ?? "Unknown error", c.name === "_wcserror"));
crt("strerror_s _wcserror_s", (c) => { c.wide = c.name === "_wcserror_s"; c.m.putString(c.n(0), (MESSAGES[c.d(2)] ?? "Unknown error").slice(0, c.n(1) - 1), c.wide); return 0; });
const localeName = (c, wide) => (c.m.state["locale" + wide] ??= c.m.newString("C", wide));
crt("setlocale _wsetlocale", (c) => { const wide = c.name === "_wsetlocale", key = "chosen" + wide; if (c.n(1)) { const text = c.s(1, wide); c.m.state[key] = c.m.newString(text || "English_United States.1252", wide); } return c.m.state[key] ?? localeName(c, wide); });
crt("localeconv", (c) => {
  if (c.m.state.conventions) return c.m.state.conventions;
  const at = (c.m.state.conventions = c.m.alloc(160)), { word } = c.m, empty = c.m.newString("", false), wide = c.m.newString("", true);
  for (let i = 0; i < 10; i++) c.m.putPtr(at + i * word, i === 0 ? c.m.newString(".", false) : empty);
  c.m.write(at + word * 10, new Uint8Array(8).fill(127));
  for (let i = 0; i < 8; i++) c.m.putPtr(at + word * 10 + 8 + i * word, i === 0 ? c.m.newString(".", true) : wide);
  return at;
});
crt("___lc_codepage_func", () => 1252);
crt("___mb_cur_max_func", () => 1);
crt("__pctype_func _pctype", (c) => { if (!c.m.state.types) { const text = Array.from({ length: 256 }, (_, i) => String.fromCharCode(i)).join(""), at = c.m.alloc(516); c.m.write(at + 2, characterTypes(text)); c.m.state.types = at + 2; } return c.m.state.types; });
const cell = (key, value = 0) => (c) => { if (!c.m.state[key]) { c.m.state[key] = c.m.alloc(16); c.m.putPtr(c.m.state[key], typeof value === "function" ? value(c) : value); } return c.m.state[key]; };
crt("__p__fmode", cell("fmode"));
crt("__p__commode", cell("commode"));
crt("_get_fmode", (c) => { c.m.put32(c.n(0), 0x4000); return 0; });
crt("__timezone", cell("zone"));
crt("__daylight", cell("daylight"));
crt("__dstbias", cell("dstbias"));
crt("__tzname", cell("zones", (c) => c.m.newString("UTC", false)));
crt("_get_timezone _get_daylight _get_dstbias", (c) => { c.m.put32(c.n(0), 0); return 0; });
crt("_get_tzname", (c) => { if (c.n(1)) c.m.putString(c.n(1), "UTC", false); c.m.putPtr(c.n(0), 4); return 0; });
crt("__p__acmdln", cell("acmdln", (c) => c.m.newString(c.m.commandLine(), false)));
crt("__p__wcmdln", cell("wcmdln", (c) => c.m.newString(c.m.commandLine(), true)));
export function fillData(m, name, at) {
  const c = { m, pc: m.pc };
  if (name === "_iob") return streams(m);
  if (name === "__pioinfo") { const files = m.alloc(0x800); for (let i = 0; i < 32; i++) m.write(files + i * 64 + m.word, Uint8Array.of(1)); for (let i = 0; i < 64; i++) m.putPtr(at + i * m.word, files); }
  if (/^_pw?ctype$/.test(name)) { const text = Array.from({ length: 256 }, (_, i) => String.fromCharCode(i)).join(""); m.write(at + 18, characterTypes(text)); m.putPtr(at, at + 18); }
  if (/^_(?:acmdln|wcmdln)$/.test(name)) m.putPtr(at, m.newString(m.commandLine(), name === "_wcmdln"));
  if (/environ|initenv/.test(name)) m.putPtr(at, environmentList(c, /^_w|winit/.test(name)));
  if (name === "__argc") m.put32(at, commandItems(c).length);
  if (/^__w?argv$/.test(name)) m.putPtr(at, argumentList(c, name === "__wargv"));
  if (/pgmptr$/.test(name)) m.putPtr(at, m.newString(m.pc.program, name.startsWith("_w")));
  const [major, minor, build] = m.world.windows ?? [10, 0, 26200];
  if (name === "_osver") m.put32(at, build);
  if (name === "_winmajor") m.put32(at, major);
  if (name === "_winver") m.put32(at, (major << 8) | minor);
  if (name === "__mb_cur_max") m.put32(at, 1);
  if (name === "_HUGE") m.write(at, new Uint8Array(new Float64Array([Infinity]).buffer));
  return at;
}
const afterProgram = (c, wide) => c.m.newString(c.m.commandLine().replace(/^\s*(?:"[^"]*"|\S+)\s*/, ""), wide);
crt("_get_narrow_winmain_command_line", (c) => afterProgram(c, false));
crt("_get_wide_winmain_command_line", (c) => afterProgram(c, true));
const commandItems = (c) => [...c.m.commandLine().matchAll(/"([^"]*)"|[^\s"]+/g)].map((m) => m[1] ?? m[0]);
export const argumentList = (c, wide) => (c.m.state["argv" + wide] ??= pointerList(c, commandItems(c), wide));
const pointerList = (c, items, wide) => { const at = c.m.alloc(c.m.word * (items.length + 1)); items.forEach((text, i) => c.m.putPtr(at + i * c.m.word, c.m.newString(text, wide))); return at; };
export const environmentList = (c, wide) => (c.m.state["environ" + wide] ??= pointerList(c, c.m.variableList(), wide));
crt("__p___argc", cell("argc", (c) => commandItems(c).length));
crt("__p___argv", cell("argv", (c) => argumentList(c, false)));
crt("__p___wargv", cell("wargv", (c) => argumentList(c, true)));
crt("__p__environ __p___initenv", cell("environ", (c) => environmentList(c, false)));
crt("__p__wenviron __p___winitenv", cell("wenviron", (c) => environmentList(c, true)));
crt("_get_initial_narrow_environment", (c) => environmentList(c, false));
crt("_get_initial_wide_environment", (c) => environmentList(c, true));
crt("__p__pgmptr __p__wpgmptr", cell("pgmptr", (c) => c.m.newString(c.m.program, true)));
crt("_get_pgmptr _get_wpgmptr", (c) => { c.m.putPtr(c.n(0), c.m.newString(c.m.program, c.name === "_get_wpgmptr")); return 0; });
const mainArguments = (wide) => (c) => { c.m.put32(c.n(0), commandItems(c).length); c.m.putPtr(c.n(1), argumentList(c, wide)); c.m.putPtr(c.n(2), environmentList(c, wide)); return 0; };
crt("__getmainargs __GetMainArgs", mainArguments(false));
crt("__wgetmainargs", mainArguments(true));
crt("_initterm", function* (c) { const [from, end] = [c.n(0), c.n(1)]; for (let at = from; at < end; at += c.m.word) { const target = c.m.ptr(at); if (target) yield { target, args: [] }; } return 0; });
crt("_initterm_e", function* (c) { const [from, end] = [c.n(0), c.n(1)]; for (let at = from; at < end; at += c.m.word) { const target = c.m.ptr(at), failed = target ? signed(yield { target, args: [] }) : 0; if (failed) return failed; } return 0; });
const endings = (m) => (m.state.endings ??= []);
crt("atexit _crt_atexit _onexit __dllonexit _crt_at_quick_exit", (c) => { endings(c.m).push(c.n(0)); return c.name === "_onexit" || c.name === "__dllonexit" ? c.n(0) : 0; });
crt("_initialize_onexit_table", (c) => { c.m.write(c.n(0), new Uint8Array(c.m.word * 3)); return 0; });
crt("_register_onexit_function", (c) => { const lists = (c.m.state.exitTables ??= new Map()); if (!lists.has(c.n(0))) lists.set(c.n(0), []); lists.get(c.n(0)).push(c.n(1)); return 0; });
crt("_execute_onexit_table", function* (c) { const list = c.m.state.exitTables?.get(c.n(0)) ?? []; while (list.length) yield { target: list.pop(), args: [] }; return 0; });
const runEndings = function* (c) { const list = endings(c.m); for (let n = 0; list.length && n < 2000; n++) { const target = list.pop(); if (target) yield { target, args: [] }; } };
crt("exit", function* (c) { const code = c.d(0); yield* runEndings(c); saveOpenFiles(c.m); c.m.exitCode = code; c.m.stop("finished"); });
crt("_exit quick_exit _Exit", (c) => { saveOpenFiles(c.m); c.m.exitCode = c.d(0); c.m.stop("finished"); });
crt("_cexit _c_exit", function* (c) { yield* runEndings(c); return 0; });
crt("abort _amsg_exit", (c) => { c.m.lastException = { code: "abort", output: c.pc.output?.slice(-300) }; c.m.stop("crash"); });
crt("terminate _invalid_parameter_noinfo_noreturn _purecall __std_terminate _invoke_watson __fastfail ?terminate@@YAXXZ", (c) => { c.m.lastException = { code: c.name }; c.m.stop("exception"); });
crt("_CxxThrowException", (c) => throwObject(c.m, c.n(0), c.n(1)));
crt("__C_specific_handler __C_specific_handler_noexcept", (c) => cSpecificHandler(c.m, c.n(0), c.n(1), c.n(2), c.n(3)));
crt("__CxxFrameHandler __CxxFrameHandler2 __CxxFrameHandler3 __CxxFrameHandler4", (c) => (c.m.is64 ? cxxHandler64(c.m, c.n(0), c.n(1), c.n(2), c.n(3), c.name.endsWith("4") ? 4 : 3) : cxxHandler32(c.m, c.n(0), c.n(1), c.n(2), c.m.reg("EAX"))));
crt("_except_handler3 _except_handler2", (c) => exceptHandler(c.m, c.n(0), c.n(1), c.n(2)));
crt("_except_handler4_common", (c) => exceptHandler(c.m, c.n(2), c.n(3), c.n(4), c.n(0)));
crt("_XcptFilter _seh_filter_exe _seh_filter_dll", () => 0);
crt("__uncaught_exception", () => 0);
crt("__uncaught_exceptions", () => 0);
crt("__current_exception __current_exception_context", cell("caught"));
crt("__processing_throw", cell("throwing"));
crt("__std_exception_copy", (c) => { const from = c.n(0), to = c.n(1), text = c.m.ptr(from); if (text && c.m.u8(from + c.m.word)) { const data = untilZero(c.m, text), at = c.m.alloc(data.length + 1); c.m.write(at, data); c.m.putPtr(to, at); c.m.write(to + c.m.word, Uint8Array.of(1)); } else { c.m.putPtr(to, text); c.m.write(to + c.m.word, Uint8Array.of(0)); } return 0; });
crt("__std_exception_destroy", (c) => { c.m.putPtr(c.n(0), 0); return 0; });
crt("__std_type_info_compare", (c) => compare(latin(untilZero(c.m, c.n(0) + c.m.word)), latin(untilZero(c.m, c.n(1) + c.m.word))));
crt("__std_type_info_name", (c) => c.n(0) + c.m.word);
crt("__RTDynamicCast", (c) => { if (!c.n(0)) return 0; return castObject(c); });
function castObject(c) {
  const { m } = c, object = c.n(0), locator = m.ptr(m.ptr(object) - m.word), base = m.is64 ? locator - m.u32(locator + 20) : 0;
  const full = object - m.u32(locator + 4), tree = base + m.u32(locator + 16), count = Math.min(m.u32(tree + 8), 256), list = base + m.u32(tree + 12), wanted = latin(m.bytesUntil(c.n(3) + m.word * 2));
  for (let i = 0; i < count; i++) {
    const entry = base + m.u32(list + i * 4), type = base + m.u32(entry);
    if (latin(m.bytesUntil(type + m.word * 2)) !== wanted) continue;
    const [member, table, index] = [8, 12, 16].map((o) => signed(m.u32(entry + o)));
    return table < 0 ? full + member : full + member + table + signed(m.u32(m.ptr(full + table) + index));
  }
  return 0;
}
const jumps = (c) => (c.m.state.jumps ??= new Map());
crt("_setjmp _setjmpex __intrinsic_setjmp __intrinsic_setjmpex setjmp _setjmp3", (c) => { jumps(c).set(c.n(0), { context: callerContext(c.m), callbacks: [...c.thread.callbacks] }); return 0; });
crt("longjmp", (c) => { const kept = jumps(c).get(c.n(0)); if (!kept) { c.m.stop("crash"); return undefined; } const context = new Context(c.m.is64, kept.context.bytes.slice()); context.set(context.ax, c.d(1) || 1); c.thread.callbacks = [...kept.callbacks]; resume(c.m, context); return undefined; });
crt("_beginthreadex", (c) => startThread(c, c.n(2), c.n(3), c.n(5), c.d(4)));
crt("_beginthread", (c) => startThread(c, c.n(0), c.n(2), 0));
crt("_endthreadex _endthread", (c) => { c.thread.exitCode = c.d(0); c.thread.done = true; c.later(0); });
crt("_getpid", (c) => c.m.id);
crt("_sleep _wsleep", (c) => { c.m.passTime(c.d(0)); return 0; });

const sorted = function* (c, items, test) {
  if (items.length < 2) return items;
  const middle = items.length >> 1, a = yield* sorted(c, items.slice(0, middle), test), b = yield* sorted(c, items.slice(middle), test), out = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) out.push((yield* test(a[i], b[j])) <= 0 ? a[i++] : b[j++]);
  return [...out, ...a.slice(i), ...b.slice(j)];
};
crt("qsort qsort_s", function* (c) {
  const [base, count, size, target, extra] = [0, 1, 2, 3, 4].map((i) => c.n(i)), hands = c.m.alloc(size), other = c.m.alloc(size), context = c.name === "qsort_s";
  if (count > 200000) return 0;
  const items = Array.from({ length: count }, (_, i) => c.m.read(base + i * size, size));
  const out = yield* sorted(c, items, function* (x, y) { c.m.write(hands, x); c.m.write(other, y); return signed(yield { target, args: context ? [extra, hands, other] : [hands, other] }); });
  out.forEach((item, i) => c.m.write(base + i * size, item));
  c.m.free(hands); c.m.free(other);
  return 0;
});
crt("bsearch", function* (c) { const [key, base, count, size, target] = [0, 1, 2, 3, 4].map((i) => c.n(i)); let low = 0, high = count - 1; while (low <= high) { const middle = (low + high) >> 1, at = base + middle * size, verdict = signed(yield { target, args: [key, at] }); if (!verdict) return at; if (verdict < 0) high = middle - 1; else low = middle + 1; } return 0; });

const toWide = (c, bytes) => new TextDecoder("windows-1252").decode(bytes);
crt("mbstowcs", (c) => { const v = toWide(c, untilZero(c.m, c.n(1))); if (!c.n(0)) return v.length; c.m.write(c.n(0), c.m.encode((v + "\0").slice(0, c.n(2)), true, false)); return Math.min(v.length, c.n(2)); });
crt("wcstombs", (c) => { const v = c.s(1, true); if (!c.n(0)) return v.length; c.m.write(c.n(0), bytesOf((v + "\0").slice(0, c.n(2)))); return Math.min(v.length, c.n(2)); });
crt("mbstowcs_s", (c) => { const v = toWide(c, untilZero(c.m, c.n(3))); if (c.n(0)) c.m.putPtr(c.n(0), v.length + 1); if (c.n(1)) c.m.putString(c.n(1), v.slice(0, c.n(2) - 1), true); return 0; });
crt("wcstombs_s", (c) => { const v = c.s(3, true); if (c.n(0)) c.m.putPtr(c.n(0), v.length + 1); if (c.n(1)) c.m.putString(c.n(1), v.slice(0, c.n(2) - 1), false); return 0; });
crt("mbtowc", (c) => { const code = c.n(1) ? c.m.u8(c.n(1)) : 0; if (c.n(0)) c.m.put16(c.n(0), code); return code ? 1 : 0; });
crt("btowc", (c) => c.d(0) & 255);
crt("wctomb", (c) => { if (c.n(0)) c.m.write(c.n(0), Uint8Array.of(c.d(1) & 255)); return 1; });
crt("wctomb_s", (c) => { if (c.n(0)) c.m.put32(c.n(0), 1); if (c.n(1)) c.m.write(c.n(1), Uint8Array.of(c.d(3) & 255)); return 0; });
crt("mbrtowc", (c) => { if (!c.n(1)) return 0; const code = c.m.u8(c.n(1)); if (c.n(0)) c.m.put16(c.n(0), code); return code ? 1 : 0; });
crt("wcrtomb", (c) => { if (c.n(0)) c.m.write(c.n(0), Uint8Array.of(c.d(1) & 255)); return 1; });
crt("_byteswap_ulong", (c) => { const n = c.d(0); return ((n << 24) | ((n & 0xff00) << 8) | ((n >>> 8) & 0xff00) | (n >>> 24)) >>> 0; });
crt("_byteswap_ushort", (c) => ((c.d(0) & 255) << 8) | ((c.d(0) >> 8) & 255));
crt("abs labs", (c) => Math.abs(signed(c.d(0))));
crt("_abs64 llabs", (c) => { const v = BigInt.asIntN(64, c.big(0)); return c.long(v < 0n ? -v : v); });
crt("_rotl", (c) => ((c.d(0) << (c.d(1) & 31)) | (c.d(0) >>> (32 - (c.d(1) & 31)))) >>> 0);

const even = (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };
const gamma = (x) => { if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x)); const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7], y = x - 1, t = y + 7.5; return Math.sqrt(2 * Math.PI) * t ** (y + 0.5) * Math.exp(-t) * g.reduce((sum, v, i) => (i ? sum + v / (y + i) : v), 0); };
const ONE = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh, exp: Math.exp, exp2: (x) => 2 ** x, expm1: Math.expm1, log: Math.log, log2: Math.log2, log10: Math.log10, log1p: Math.log1p, sqrt: Math.sqrt, cbrt: Math.cbrt, ceil: Math.ceil, floor: Math.floor, fabs: Math.abs, trunc: Math.trunc, round: (x) => Math.sign(x) * Math.round(Math.abs(x)), rint: even, nearbyint: even, tgamma: gamma, lgamma: (x) => Math.log(Math.abs(gamma(x))) };
const TWO = { pow: Math.pow, fmod: (a, b) => a % b, atan2: Math.atan2, hypot: Math.hypot, _hypot: Math.hypot, fmax: Math.max, fmin: Math.min, copysign: (a, b) => (Object.is(Math.sign(b), -0) || b < 0 ? -Math.abs(a) : Math.abs(a)), _copysign: (a, b) => (Object.is(Math.sign(b), -0) || b < 0 ? -Math.abs(a) : Math.abs(a)), remainder: (a, b) => a - b * even(a / b), fdim: (a, b) => Math.max(a - b, 0) };
for (const [name, work] of Object.entries(ONE)) { crt(name, (c) => c.real(work(c.f(0)))); crt(`${name}f`, (c) => c.real(work(c.f(0, true)), true)); }
for (const [name, work] of Object.entries(TWO)) { crt(name, (c) => c.real(work(c.f(0), c.f(1)))); crt(`${name}f`, (c) => c.real(work(c.f(0, true), c.f(1, true)), true)); }
crt("ldexp scalbn", (c) => c.real(c.f(0) * 2 ** signed(c.n(c.m.is64 ? 1 : 2))));
crt("frexp", (c) => { const value = c.f(0), to = c.n(c.m.is64 ? 1 : 2); if (!value || !Number.isFinite(value)) { c.m.put32(to, 0); return c.real(value); } let e = Math.max(-1073, Math.floor(Math.log2(Math.abs(value))) + 1), x = value * 2 ** -e; while (Math.abs(x) < 0.5) { x *= 2; e--; } while (Math.abs(x) >= 1) { x /= 2; e++; } c.m.put32(to, e); return c.real(x); });
crt("modf", (c) => { const value = c.f(0), whole = Math.trunc(value); c.m.write(c.n(c.m.is64 ? 1 : 2), new Uint8Array(new Float64Array([whole]).buffer)); return c.real(Number.isFinite(value) ? value - whole : 0); });
crt("_finite", (c) => (Number.isFinite(c.f(0)) ? 1 : 0));
crt("_isnan", (c) => (Number.isNaN(c.f(0)) ? 1 : 0));
crt("_dclass", (c) => { const v = c.f(0); return Number.isNaN(v) ? 2 : !Number.isFinite(v) ? 1 : v === 0 ? 0 : -1; });
crt("_fdclass", (c) => { const v = c.f(0, true); return Number.isNaN(v) ? 2 : !Number.isFinite(v) ? 1 : v === 0 ? 0 : -1; });
crt("_dsign", (c) => (c.f(0) < 0 || Object.is(c.f(0), -0) ? 0x8000 : 0));
crt("_fpclass", (c) => { const v = c.f(0); return Number.isNaN(v) ? 2 : v === Infinity ? 0x200 : v === -Infinity ? 4 : v === 0 ? 0x40 : v > 0 ? 0x100 : 8; });
crt("lround llround", (c) => c.long(BigInt(Math.sign(c.f(0)) * Math.round(Math.abs(c.f(0))) || 0)));
crt("lrint llrint", (c) => c.long(BigInt(even(c.f(0)) || 0)));
crt("??2@YAPEAX_K@Z ??2@YAPAXI@Z ??_U@YAPEAX_K@Z ??_U@YAPAXI@Z", (c) => c.m.alloc(c.n(0)));
crt("??3@YAXPEAX@Z ??3@YAXPAX@Z ??_V@YAXPEAX@Z ??_V@YAXPAX@Z ??3@YAXPEAX_K@Z", (c) => { c.m.free(c.n(0)); return 0; });
for (const name of ["_wassert", "_assert"]) crt(name, (c) => { c.m.lastException = { code: "assert" }; c.m.stop("exception"); });
add("user32.dll", "wsprintf*", 2, (c) => { const out = format(c, c.s(1), values(c, 2), c.wide); c.m.putString(c.n(0), out, c.wide); return out.length; }, "c");
add("user32.dll", "wvsprintf*", 3, (c) => { const out = format(c, c.s(1), stored(c, c.n(2)), c.wide); c.m.putString(c.n(0), out, c.wide); return out.length; });
const printShort = (c, out) => { const room = signed(c.d(1)); if (room <= 0) return INVALID; c.m.putString(c.n(0), out.slice(0, room - 1), c.wide); return out.length < room ? out.length : INVALID; };
add("shlwapi.dll", "wvnsprintf*", 4, (c) => printShort(c, format(c, c.s(2), stored(c, c.n(3)), c.wide)));
add("shlwapi.dll", "wnsprintf*", 3, (c) => printShort(c, format(c, c.s(2), values(c, 3), c.wide)), "c");
