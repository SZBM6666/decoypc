import "./shell.js";
import { add, compare, signed, wideOf } from "./api.js";
import { newText, textSize } from "./shell.js";

const T = "oleaut32.dll";
const BAD_ARGUMENT = 0x80070057, BAD_INDEX = 0x8002000b, BAD_TYPE = 0x80020008, MISMATCH = 0x80020005, OVERFLOW = 0x8002000a, LOCKED = 0x8002000d, NO_MEMORY = 0x8007000e;
const EMPTY = 0, NULL = 1, I2 = 2, I4 = 3, R4 = 4, R8 = 5, CY = 6, DATE = 7, BSTR = 8, DISPATCH = 9, ERROR = 10, BOOL = 11, VARIANT = 12, UNKNOWN = 13, ARRAY = 0x2000, BYREF = 0x4000;
const FEATURE = { [BSTR]: 0x100, [UNKNOWN]: 0x200, [DISPATCH]: 0x400, [VARIANT]: 0x800 }, HAS_TYPE = 0x80, VECTOR = 0x2000, LARGEST = 0x4000000;
const sizeOf = (m, type) => ({ 16: 1, 17: 1, 2: 2, 11: 2, 18: 2, 3: 4, 4: 4, 10: 4, 19: 4, 22: 4, 23: 4, 5: 8, 6: 8, 7: 8, 20: 8, 21: 8, 8: m.word, 9: m.word, 13: m.word, 12: m.is64 ? 24 : 16, 14: 16 }[type] ?? 0);
const place = (m, at) => ({ data: at + (m.is64 ? 16 : 12), bounds: at + (m.is64 ? 24 : 16) });
const open = (m, at) => {
  const { data, bounds } = place(m, at), dimensions = m.u16(at);
  return { at, dimensions, features: m.u16(at + 2), size: m.u32(at + 4), data: m.ptr(data), type: m.u16(at + 2) & HAS_TYPE ? m.u32(at - 4) : m.u16(at + 2) & 0x100 ? BSTR : m.u16(at + 2) & 0x800 ? VARIANT : 0, bounds: Array.from({ length: Math.min(dimensions, 64) }, (_, i) => ({ count: m.u32(bounds + i * 8), low: signed(m.u32(bounds + i * 8 + 4)) })) };
};
const countOf = (array) => array.bounds.reduce((n, one) => n * one.count, 1);
const create = (c, type, wanted, features = 0) => {
  const { m } = c, size = sizeOf(m, type), total = wanted.reduce((n, one) => n * one.count, size);
  if (!size || !wanted.length || total > LARGEST) return 0;
  const start = m.alloc(16 + (m.is64 ? 24 : 16) + wanted.length * 8), at = start + 16, { data, bounds } = place(m, at), room = m.alloc(Math.max(total, 1));
  if (!start || !room) return 0;
  m.write(room, new Uint8Array(total));
  m.put32(at - 4, type); m.put16(at, wanted.length); m.put16(at + 2, HAS_TYPE | features | (FEATURE[type] ?? 0)); m.put32(at + 4, size); m.put32(at + 8, 0); m.putPtr(data, room);
  wanted.forEach((one, i) => { const slot = bounds + (wanted.length - 1 - i) * 8; m.put32(slot, one.count); m.put32(slot + 4, one.low); });
  return at;
};
const locate = (c, array, indexes) => {
  let step = array.size, at = array.data;
  for (let i = 0; i < array.dimensions; i++) {
    const { count, low } = array.bounds[array.dimensions - 1 - i], index = signed(c.m.u32(indexes + i * 4)) - low;
    if (index < 0 || index >= count) return 0;
    at += index * step; step *= count;
  }
  return at;
};
const copyText = (m, from) => (from ? newText(m, wideOf(m.read(from, m.u32(from - 4)))) : 0);
const copyElement = (m, array, from, to) => { m.write(to, m.read(from, array.size)); if (array.type === BSTR) m.putPtr(to, copyText(m, m.ptr(from))); else if (array.type === VARIANT && m.u16(from) === BSTR) m.putPtr(to + 8, copyText(m, m.ptr(from + 8))); };
const boundsAt = (c, i, count) => Array.from({ length: Math.min(count, 64) }, (_, n) => ({ count: c.m.u32(c.n(i) + n * 8), low: signed(c.m.u32(c.n(i) + n * 8 + 4)) }));

add(T, "SafeArrayCreate", 3, (c) => (c.d(1) && c.n(2) ? create(c, c.d(0) & 0xffff, boundsAt(c, 2, c.d(1))) : 0));
add(T, "SafeArrayCreateEx", 4, (c) => (c.d(1) && c.n(2) ? create(c, c.d(0) & 0xffff, boundsAt(c, 2, c.d(1))) : 0));
add(T, "SafeArrayCreateVector", 3, (c) => create(c, c.d(0) & 0xffff, [{ low: signed(c.d(1)), count: c.d(2) }], VECTOR));
add(T, "SafeArrayCreateVectorEx", 4, (c) => create(c, c.d(0) & 0xffff, [{ low: signed(c.d(1)), count: c.d(2) }], VECTOR));
const describe = (c) => {
  const typed = c.name.endsWith("Ex"), count = c.d(typed ? 1 : 0), to = c.n(typed ? 2 : 1), at = c.m.alloc(40 + count * 8) + 16;
  if (!count || !to) return BAD_ARGUMENT;
  c.m.write(at - 16, new Uint8Array(40 + count * 8)); c.m.put16(at, count);
  if (typed) { c.m.put32(at - 4, c.d(0) & 0xffff); c.m.put16(at + 2, HAS_TYPE | (FEATURE[c.d(0) & 0xffff] ?? 0)); c.m.put32(at + 4, sizeOf(c.m, c.d(0) & 0xffff)); }
  c.m.putPtr(to, at);
  return 0;
};
add(T, "SafeArrayAllocDescriptor", 2, describe);
add(T, "SafeArrayAllocDescriptorEx", 3, describe);
add(T, "SafeArrayAllocData", 1, (c) => { if (!c.n(0)) return BAD_ARGUMENT; const array = open(c.m, c.n(0)), size = countOf(array) * array.size; if (size > LARGEST) return NO_MEMORY; const room = c.m.alloc(Math.max(size, 1)); c.m.write(room, new Uint8Array(size)); c.m.putPtr(place(c.m, c.n(0)).data, room); return 0; });
const destroy = (c, whole) => {
  if (!c.n(0)) return whole ? 0 : BAD_ARGUMENT;
  const array = open(c.m, c.n(0));
  if (c.m.u32(array.at + 8)) return LOCKED;
  if (array.data && !(array.features & 0x13)) c.m.free(array.data);
  if (whole) c.m.free(array.at - 16); else c.m.putPtr(place(c.m, array.at).data, 0);
  return 0;
};
add(T, "SafeArrayDestroy", 1, (c) => destroy(c, true));
add(T, "SafeArrayDestroyData", 1, (c) => destroy(c, false));
add(T, "SafeArrayDestroyDescriptor", 1, (c) => { if (c.n(0)) c.m.free(c.n(0) - 16); return 0; });
const lock = (c, by) => { if (!c.n(0)) return BAD_ARGUMENT; const at = c.n(0) + 8, held = c.m.u32(at); if (by < 0 && !held) return 0x8000ffff; c.m.put32(at, held + by); return 0; };
add(T, "SafeArrayLock", 1, (c) => lock(c, 1));
add(T, "SafeArrayUnlock SafeArrayUnaccessData", 1, (c) => lock(c, -1));
add(T, "SafeArrayAccessData", 2, (c) => { const bad = c.n(1) ? lock(c, 1) : BAD_ARGUMENT; if (!bad) c.m.putPtr(c.n(1), c.m.ptr(place(c.m, c.n(0)).data)); return bad; });
add(T, "SafeArrayGetDim", 1, (c) => (c.n(0) ? c.m.u16(c.n(0)) : 0));
add(T, "SafeArrayGetElemsize", 1, (c) => (c.n(0) ? c.m.u32(c.n(0) + 4) : 0));
add(T, "SafeArrayGetVartype", 2, (c) => { if (!c.n(0) || !c.n(1)) return BAD_ARGUMENT; const { type } = open(c.m, c.n(0)); if (!type) return BAD_ARGUMENT; c.m.put16(c.n(1), type); return 0; });
const bound = (high) => (c) => {
  if (!c.n(0) || !c.n(2)) return BAD_ARGUMENT;
  const array = open(c.m, c.n(0)), one = array.bounds[array.dimensions - c.d(1)];
  if (!one) return BAD_INDEX;
  c.m.put32(c.n(2), high ? one.low + one.count - 1 : one.low);
  return 0;
};
add(T, "SafeArrayGetLBound", 3, bound(false));
add(T, "SafeArrayGetUBound", 3, bound(true));
add(T, "SafeArrayPtrOfIndex", 3, (c) => { if (!c.n(0) || !c.n(1) || !c.n(2)) return BAD_ARGUMENT; const at = locate(c, open(c.m, c.n(0)), c.n(1)); if (!at) return BAD_INDEX; c.m.putPtr(c.n(2), at); return 0; });
add(T, "SafeArrayGetElement", 3, (c) => { if (!c.n(0) || !c.n(1) || !c.n(2)) return BAD_ARGUMENT; const array = open(c.m, c.n(0)), at = locate(c, array, c.n(1)); if (!at) return BAD_INDEX; copyElement(c.m, array, at, c.n(2)); return 0; });
add(T, "SafeArrayPutElement", 3, (c) => {
  if (!c.n(0) || !c.n(1)) return BAD_ARGUMENT;
  const array = open(c.m, c.n(0)), at = locate(c, array, c.n(1)), { m } = c;
  if (!at) return BAD_INDEX;
  if (array.type === BSTR) m.putPtr(at, copyText(m, c.n(2))); else if (array.type === UNKNOWN || array.type === DISPATCH) m.putPtr(at, c.n(2)); else copyElement(m, array, c.n(2), at);
  return 0;
});
add(T, "SafeArrayCopy", 2, (c) => {
  if (!c.n(1)) return BAD_ARGUMENT;
  c.m.putPtr(c.n(1), 0);
  if (!c.n(0)) return 0;
  const from = open(c.m, c.n(0)), at = create(c, from.type || 17, [...from.bounds].reverse());
  if (!at) return NO_MEMORY;
  const to = open(c.m, at), count = countOf(from);
  if (from.type === BSTR || from.type === VARIANT) for (let i = 0; i < count; i++) copyElement(c.m, from, from.data + i * from.size, to.data + i * from.size); else if (count) c.m.write(to.data, c.m.read(from.data, count * from.size));
  c.m.putPtr(c.n(1), at);
  return 0;
});
add(T, "SafeArrayRedim", 2, (c) => {
  if (!c.n(0) || !c.n(1)) return BAD_ARGUMENT;
  const array = open(c.m, c.n(0)), { data, bounds } = place(c.m, array.at), before = countOf(array) * array.size, count = c.m.u32(c.n(1));
  if (c.m.u32(array.at + 8)) return LOCKED;
  const after = array.bounds.slice(1).reduce((n, one) => n * one.count, count) * array.size;
  if (after > LARGEST) return NO_MEMORY;
  const room = c.m.alloc(Math.max(after, 1)), kept = c.m.read(array.data, Math.min(before, after)), fresh = new Uint8Array(after);
  fresh.set(kept);
  c.m.write(room, fresh); c.m.free(array.data); c.m.putPtr(data, room); c.m.put32(bounds, count); c.m.put32(bounds + 4, c.m.u32(c.n(1) + 4));
  return 0;
});

const DAY = 86400000, FIRST_DAY = Date.UTC(1899, 11, 30);
const pad = (n) => String(n).padStart(2, "0");
const dateText = (value) => { const d = new Date(FIRST_DAY + value * DAY), hour = d.getUTCHours(), clock = `${hour % 12 || 12}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} ${hour < 12 ? "AM" : "PM"}`, day = `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`; return Math.trunc(value) === 0 ? clock : value % 1 ? `${day} ${clock}` : day; };
const parseDate = (text) => {
  const clock = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(text), rest = text.replace(clock?.[0] ?? "", "").trim(), iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(rest), local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(rest);
  if (!clock && !iso && !local) return null;
  const [year, month, day] = iso ? iso.slice(1).map(Number) : local ? [Number(local[3]), Number(local[1]), Number(local[2])] : [1899, 12, 30], hour = clock ? (Number(clock[1]) % (clock[4] ? 12 : 24)) + (/pm/i.test(clock[4] ?? "") ? 12 : 0) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return (Date.UTC(year, month - 1, day, hour, Number(clock?.[2] ?? 0), Number(clock?.[3] ?? 0)) - FIRST_DAY) / DAY;
};
const parseNumber = (text) => { const plain = text.trim().replace(/(\d),(?=\d{3}\b)/g, "$1"); return /^&h[\da-f]+$/i.test(plain) ? parseInt(plain.slice(2), 16) : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(plain) ? Number(plain) : null; };
const round = (value) => { const whole = Math.floor(value), rest = value - whole; return rest > 0.5 || (rest === 0.5 && whole % 2) ? whole + 1 : whole; };
const RANGE = { 16: [-128, 127], 17: [0, 255], 2: [-32768, 32767], 18: [0, 65535], 3: [-2147483648, 2147483647], 22: [-2147483648, 2147483647], 19: [0, 4294967295], 23: [0, 4294967295], 20: [-(2 ** 63), 2 ** 63], 21: [0, 2 ** 64] };
const viewOf = (m, at, size) => { const bytes = m.read(at, size); return new DataView(bytes.buffer, bytes.byteOffset, size); };
const readAs = (m, type, at) => {
  switch (type) {
    case EMPTY: return { value: 0, text: "" };
    case BSTR: { const text = m.ptr(at) ? wideOf(m.read(m.ptr(at), m.u32(m.ptr(at) - 4))) : ""; return { text }; }
    case BOOL: { const on = m.u16(at) !== 0; return { value: on ? -1 : 0, text: on ? "True" : "False" }; }
    case R4: return { value: viewOf(m, at, 4).getFloat32(0, true) };
    case R8: return { value: viewOf(m, at, 8).getFloat64(0, true) };
    case CY: return { value: Number(viewOf(m, at, 8).getBigInt64(0, true)) / 10000 };
    case DATE: { const value = viewOf(m, at, 8).getFloat64(0, true); return { value, text: dateText(value) }; }
    case 16: return { value: (m.u8(at) << 24) >> 24 };
    case 17: return { value: m.u8(at) };
    case I2: return { value: (m.u16(at) << 16) >> 16 };
    case 18: return { value: m.u16(at) };
    case I4: case 22: case ERROR: return { value: signed(m.u32(at)) };
    case 19: case 23: return { value: m.u32(at) };
    case 20: return { value: Number(BigInt.asIntN(64, m.big(at))), exact: BigInt.asIntN(64, m.big(at)) };
    case 21: return { value: Number(BigInt.asUintN(64, m.big(at))), exact: BigInt.asUintN(64, m.big(at)) };
    default: return null;
  }
};
const spell = (value) => { const text = String(Number(value.toPrecision(15))); return text.replace(/e([-+])(\d)$/, "E$10$2").replace("e", "E"); };
const giveAs = (m, type, given, at) => {
  const text = given.text ?? String(given.exact ?? spell(given.value));
  if (type === BSTR) { m.putPtr(at, newText(m, text)); return 0; }
  const value = given.value ?? (type === DATE ? parseDate(text) ?? parseNumber(text) : type === BOOL && /^(?:true|false)$/i.test(text.trim()) ? (/true/i.test(text) ? -1 : 0) : parseNumber(text));
  if (value === null || Number.isNaN(value)) return MISMATCH;
  const bytes = new Uint8Array(8), view = new DataView(bytes.buffer);
  if (type === BOOL) { m.put16(at, value ? 0xffff : 0); return 0; }
  if (type === R4) { view.setFloat32(0, value, true); m.write(at, bytes.subarray(0, 4)); return 0; }
  if (type === R8 || type === DATE) { view.setFloat64(0, value, true); m.write(at, bytes); return 0; }
  if (type === CY) { view.setBigInt64(0, BigInt(Math.round(value * 10000)), true); m.write(at, bytes); return 0; }
  if (!RANGE[type]) return type === EMPTY || type === NULL ? 0 : BAD_TYPE;
  const whole = round(value), [low, high] = RANGE[type], size = sizeOf(m, type);
  if (whole < low || whole > high) return OVERFLOW;
  view.setBigInt64(0, given.exact ?? BigInt(whole), true); m.write(at, bytes.subarray(0, size));
  return 0;
};
const NAMES = { UI1: 17, I1: 16, I2, UI2: 18, I4, UI4: 19, I8: 20, UI8: 21, R4, R8, Bool: BOOL, Cy: CY, Date: DATE };
for (const [name, type] of Object.entries(NAMES)) add(T, `Var${name}FromStr`, 4, (c) => (c.n(3) ? giveAs(c.m, type, { text: c.s(0, true) }, c.n(3)) : BAD_ARGUMENT));
const byValue = (c, type) => { const { m } = c, at = m.alloc(16); if (type === R8 || type === DATE || type === R4) { const view = new DataView(new ArrayBuffer(8)); if (type === R4) view.setFloat32(0, c.f(0, true), true); else view.setFloat64(0, c.f(0), true); m.write(at, new Uint8Array(view.buffer)); } else m.put64(at, type === 20 || type === 21 || type === CY ? c.big(0) : BigInt(c.d(0))); const given = readAs(m, type, at); m.free(at); return given; };
for (const [name, type] of Object.entries(NAMES)) if (type !== BOOL) add(T, `VarBstrFrom${name}`, type === R4 || sizeOf({ word: 4 }, type) < 8 ? 4 : 5, (c) => { const at = c.m.is64 || type === R4 || sizeOf(c.m, type) < 8 ? 3 : 4; return c.n(at) ? giveAs(c.m, BSTR, byValue(c, type), c.n(at)) : BAD_ARGUMENT; });
const wordsOf = (c, at) => (at ? wideOf(c.data(at, textSize(c, at))) : "");
add(T, "VarBstrCat", 3, (c) => { if (!c.n(2)) return BAD_ARGUMENT; c.m.putPtr(c.n(2), newText(c.m, wordsOf(c, c.n(0)) + wordsOf(c, c.n(1)))); return 0; });
add(T, "VarBstrCmp", 4, (c) => { const [a, b] = [0, 1].map((i) => { const text = wordsOf(c, c.n(i)); return c.d(3) & 1 ? text.toLowerCase() : text; }); return compare(a, b) + 1; });

const whole = (m) => (m.is64 ? 24 : 16);
const copyVariant = (m, from, to) => {
  const type = m.u16(from), data = m.read(from, whole(m));
  if (type & BYREF) { const plain = type & ~BYREF, at = m.ptr(from + 8); if (plain === VARIANT) return copyVariant(m, at, to); const size = plain & ARRAY ? m.word : sizeOf(m, plain); if (!size) return BAD_TYPE; m.write(to, new Uint8Array(whole(m))); m.put16(to, plain); m.write(to + 8, m.read(at, size)); } else m.write(to, data);
  if (m.u16(to) === BSTR) m.putPtr(to + 8, copyText(m, m.ptr(to + 8)));
  return 0;
};
const clear = (m, at) => { if (m.u16(at) === BSTR && m.ptr(at + 8)) m.free(m.ptr(at + 8) - 8); m.put16(at, 0); return 0; };
add(T, "VariantClear", 1, (c) => (c.n(0) ? clear(c.m, c.n(0)) : BAD_ARGUMENT));
add(T, "VariantCopy", 2, (c) => { const { m } = c, type = m.u16(c.n(1)), data = m.read(c.n(1), whole(m)); if (c.n(0) === c.n(1)) return 0; m.write(c.n(0), data); if (type === BSTR) m.putPtr(c.n(0) + 8, copyText(m, m.ptr(c.n(1) + 8))); return 0; });
add(T, "VariantCopyInd", 2, (c) => copyVariant(c.m, c.n(1), c.n(0)));
const change = (c, to, from, wanted) => {
  const { m } = c, type = m.u16(from), indirect = type & BYREF, plain = type & ~BYREF;
  if (plain === wanted) return to === from && !indirect ? 0 : copyVariant(m, from, to);
  if (plain === NULL || plain & ARRAY || wanted & (ARRAY | BYREF)) return MISMATCH;
  const given = readAs(m, plain, indirect ? m.ptr(from + 8) : from + 8);
  if (!given) return MISMATCH;
  const room = m.alloc(16), result = giveAs(m, wanted, given, room);
  if (!result) { const data = m.read(room, 8); if (to === from) clear(m, from); m.write(to, new Uint8Array(whole(m))); m.put16(to, wanted); m.write(to + 8, wanted === EMPTY ? new Uint8Array(8) : data); }
  m.free(room);
  return result;
};
add(T, "VariantChangeType", 4, (c) => change(c, c.n(0), c.n(1), c.d(3) & 0xffff));
add(T, "VariantChangeTypeEx", 5, (c) => change(c, c.n(0), c.n(1), c.d(4) & 0xffff));
add(T, "CreateErrorInfo", 1, (c) => { c.m.putPtr(c.n(0), 0); return 0x80004001; });
add(T, "RegisterTypeLib RegisterTypeLibForUser", 3, () => 0x8002801c);
add(T, "UnRegisterTypeLib UnRegisterTypeLibForUser", 5, () => 0x8002801c);

const operand = (m, at) => {
  const type = m.u16(at), plain = type & ~BYREF, from = type & BYREF ? m.ptr(at + 8) : at + 8;
  if (plain === VARIANT) return operand(m, from);
  if (plain === NULL) return { type: NULL };
  const given = plain & ARRAY ? null : readAs(m, plain, from);
  if (!given) return null;
  const value = given.value ?? parseNumber(given.text);
  return { type: plain, text: given.text, value: value ?? NaN };
};
const FLOATS = [R4, R8, CY, DATE, BSTR], WHOLE = [EMPTY, BOOL, 16, 17, I2];
const store = (m, to, type, value) => { const room = m.alloc(16), bad = giveAs(m, type, typeof value === "string" ? { text: value } : { value }, room); if (!bad) { m.write(to, new Uint8Array(whole(m))); m.put16(to, type); m.write(to + 8, m.read(room, 8)); } m.free(room); return bad; };
const LIMITS = [[17, 0, 255], [I2, -32768, 32767], [I4, -(2 ** 31), 2 ** 31 - 1]];
const storeWhole = (m, to, value, first) => store(m, to, (LIMITS.slice(LIMITS.findIndex(([type]) => type === first)).find(([, low, high]) => value >= low && value <= high) ?? [R8])[0], value);
const isByte = (one) => one.type === 17 || one.type === EMPTY;
const wholeKind = (a, b) => (isByte(a) && isByte(b) && a.type + b.type ? 17 : WHOLE.includes(a.type) && WHOLE.includes(b.type) ? I2 : I4);
const realKind = (a, b) => ([a, b].some((one) => one.type === R4) && [a, b].every((one) => one.type === R4 || WHOLE.includes(one.type)) ? R4 : R8);
const isEven = (value) => value % 2 === 0;
const nearest = (value) => (Math.abs(value % 1) === 0.5 ? (isEven(Math.floor(value)) ? Math.floor(value) : Math.ceil(value)) : Math.round(value));
const DIVIDED_BY_ZERO = 0x80020012;
const bits = (work) => (m, to, a, b) => store(m, to, a.type === BOOL && b.type === BOOL ? BOOL : wholeKind(a, b), work(nearest(a.value), nearest(b.value)));
const sums = (work, onlySums = true) => (m, to, a, b) => {
  const value = work(a.value, b.value), has = (type) => a.type === type || b.type === type, floats = FLOATS.includes(a.type) || FLOATS.includes(b.type);
  if (has(DATE)) return store(m, to, onlySums && !(work(1, 1) === 0 && a.type === b.type) && value > -657435 && value < 2958466 ? DATE : R8, value);
  if (has(CY)) return store(m, to, onlySums || !(has(R8) || has(R4) || has(BSTR)) ? CY : R8, value);
  return floats ? store(m, to, realKind(a, b), value) : storeWhole(m, to, value, wholeKind(a, b));
};
const PAIRS = {
  Add: (m, to, a, b) => ([a, b].some((one) => one.type === BSTR) && [a, b].every((one) => one.type === BSTR || one.type === EMPTY) ? store(m, to, BSTR, (a.text ?? "") + (b.text ?? "")) : sums((x, y) => x + y)(m, to, a, b)),
  Sub: sums((x, y) => x - y), Mul: sums((x, y) => x * y, false), Pow: (m, to, a, b) => store(m, to, R8, a.value ** b.value),
  Div: (m, to, a, b) => (b.value ? store(m, to, realKind(a, b), a.value / b.value) : a.value ? DIVIDED_BY_ZERO : OVERFLOW),
  Idiv: (m, to, a, b) => (nearest(b.value) ? storeWhole(m, to, Math.trunc(nearest(a.value) / nearest(b.value)), wholeKind(a, b)) : DIVIDED_BY_ZERO),
  Mod: (m, to, a, b) => (nearest(b.value) ? storeWhole(m, to, nearest(a.value) % nearest(b.value), wholeKind(a, b)) : DIVIDED_BY_ZERO),
  And: bits((x, y) => x & y), Or: bits((x, y) => x | y), Xor: bits((x, y) => x ^ y),
};
const textOf = (one) => one.text ?? spell(one.value);
const pair = (name, count, work) => add(T, `Var${name}`, count, (c) => {
  const { m } = c, [a, b] = [operand(m, c.n(0)), operand(m, c.n(1))], to = c.n(2);
  if (!a || !b) return BAD_TYPE;
  const text = [a, b].some((one) => one.type === BSTR && Number.isNaN(one.value)), joins = name === "Add" && [a, b].every((one) => one.type === BSTR || one.type === EMPTY || one.type === NULL);
  if (text && !joins) return MISMATCH;
  if (a.type === NULL || b.type === NULL) {
    const other = a.type === NULL ? b : a, value = nearest(other.value);
    if (other.type !== NULL && ((name === "Or" && value) || (name === "And" && !value))) return store(m, to, other.type === BOOL ? BOOL : wholeKind(other, other), value);
    m.write(to, new Uint8Array(whole(m))); m.put16(to, NULL);
    return 0;
  }
  return work(m, to, a, b);
});
for (const [name, work] of Object.entries(PAIRS)) pair(name, 3, work);
add(T, "VarCat", 3, (c) => { const [a, b] = [0, 1].map((i) => operand(c.m, c.n(i))); if (a?.type === NULL && b?.type === NULL) { c.m.write(c.n(2), new Uint8Array(whole(c.m))); c.m.put16(c.n(2), NULL); return 0; } return a && b ? store(c.m, c.n(2), BSTR, (a.type === NULL ? "" : textOf(a)) + (b.type === NULL ? "" : textOf(b))) : BAD_TYPE; });
add(T, "VarCmp", 4, (c) => {
  const [a, b] = [0, 1].map((i) => operand(c.m, c.n(i)));
  if (!a || !b) return BAD_TYPE;
  if (a.type === NULL || b.type === NULL) return 3;
  if (a.type === BSTR && b.type === BSTR) { const [x, y] = [a.text, b.text].map((text) => (c.d(3) & 1 ? text.toLowerCase() : text)); return compare(x, y) + 1; }
  if (Number.isNaN(a.value)) return 2;
  if (Number.isNaN(b.value)) return 0;
  return a.value < b.value ? 0 : a.value > b.value ? 2 : 1;
});
const single = { Neg: (x) => -x, Abs: Math.abs, Fix: Math.trunc, Int: Math.floor };
for (const [name, work] of Object.entries(single)) add(T, `Var${name}`, 2, (c) => { const { m } = c, a = operand(m, c.n(0)); if (!a) return BAD_TYPE; if (a.type === NULL) { m.put16(c.n(1), NULL); return 0; } if (Number.isNaN(a.value)) return MISMATCH; return FLOATS.includes(a.type) ? store(m, c.n(1), a.type === BSTR ? R8 : a.type, work(a.value)) : storeWhole(m, c.n(1), work(a.value), WHOLE.includes(a.type) ? I2 : I4); });
add(T, "VarNot", 2, (c) => { const { m } = c, a = operand(m, c.n(0)); if (!a) return BAD_TYPE; if (a.type === NULL) { m.put16(c.n(1), NULL); return 0; } if (Number.isNaN(a.value)) return MISMATCH; return store(m, c.n(1), a.type === BOOL ? BOOL : WHOLE.includes(a.type) ? I2 : I4, ~nearest(a.value)); });
add(T, "VarRound", 3, (c) => { const { m } = c, a = operand(m, c.n(0)), scale = 10 ** c.d(1); if (!a) return BAD_TYPE; if (Number.isNaN(a.value)) return MISMATCH; return FLOATS.includes(a.type) ? store(m, c.n(2), a.type === BSTR ? R8 : a.type, nearest(a.value * scale) / scale) : storeWhole(m, c.n(2), a.value, WHOLE.includes(a.type) ? I2 : I4); });
