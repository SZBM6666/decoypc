import { Arr, Box, Obj, Val } from "./dotnet-types.js";
import { Dec, Guid, LIBRARY, Moment, Period, convertTo, enumOf, equal, lib, show } from "./dotnet-core.js";
import { lateGet, lateSet } from "./dotnet-reflect.js";
import { restOf } from "./dotnet-io.js";
import { fromUtf8, utf8 } from "./shells.js";

const many = (vm, v) => (v === null || v === undefined ? [] : [...vm.each(v)]);
const the = (o) => o.n.node;
const typed = (vm, name, n) => vm.native(name, n);
const listOf = (vm, items, name) => vm.list(items, vm.types.array(vm.type(name)));

const BIG = "System.Numerics.BigInteger", LARGEST = 1n << 262144n;
const wrapBig = (vm, v) => { if (v > LARGEST || v < -LARGEST) throw vm.fault("System.OutOfMemoryException", "Insufficient memory to continue the execution of the program."); const made = new Obj(vm.type(BIG), []); made.n = { v }; return made; };
const plainBig = (v) => (v instanceof Box ? plainBig(v.v) : v instanceof Obj ? v.n.v : typeof v === "bigint" ? v : v instanceof Dec ? v.n / 10n ** BigInt(v.s) : BigInt(Math.trunc(Number(v) || 0)));
const inBig = (v, t) => { const n = plainBig(v); return t?.code === 9 ? BigInt.asUintN(32, n) : t?.code === 11 ? BigInt.asUintN(64, n) : n; };
const bigBytes = (v) => { const out = []; let n = v; for (;;) { const b = Number(BigInt.asUintN(8, n)); out.push(b); n >>= 8n; if ((n === 0n && !(b & 128)) || (n === -1n && b & 128)) return Uint8Array.from(out); } };
const bigFrom = (b) => { let hex = ""; for (let i = b.length - 1; i >= 0; i--) hex += b[i].toString(16).padStart(2, "0"); const n = BigInt(`0x${hex || "0"}`); return b.length && b[b.length - 1] & 128 ? n - (1n << BigInt(b.length * 8)) : n; };
const bigText = (vm, s, style = 7) => { const t = String(s ?? "").trim(); if (style & 512) { if (!/^[0-9a-f]+$/i.test(t)) return null; const n = BigInt(`0x${t}`); return parseInt(t[0], 16) >= 8 ? n - (1n << BigInt(t.length * 4)) : n; } return /^[+-]?\d+$/.test(t) ? BigInt(t.replace(/^\+/, "")) : null; };
const pairOf = (work) => (vm, a, b) => { const { params } = vm.m.sig; vm.spend(16); return work(vm, inBig(a, params[0]), inBig(b, params[1])); };
const bigOp = (work) => pairOf((vm, a, b) => wrapBig(vm, work(vm, a, b)));
const divided = (work) => bigOp((vm, a, b) => { if (b === 0n) throw vm.fault("System.DivideByZeroException", "Attempted to divide by zero."); return work(a, b); });
const power = (vm, b, e, m) => { let r = 1n, x = b % m, n = e; while (n > 0n) { vm.spend(64); if (n & 1n) r = (r * x) % m; x = (x * x) % m; n >>= 1n; } return r % m; };
const common = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const sided = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const ADD = bigOp((vm, a, b) => a + b), SUB = bigOp((vm, a, b) => a - b), MUL = bigOp((vm, a, b) => a * b), DIV = divided((a, b) => a / b), MOD = divided((a, b) => a % b);
lib(BIG, { base: "System.ValueType", value: true, size: 16, zero: () => null, statics: (vm) => ({ Zero: wrapBig(vm, 0n), One: wrapBig(vm, 1n), MinusOne: wrapBig(vm, -1n) }), m: {
  ".new": (vm, v) => wrapBig(vm, v instanceof Arr ? bigFrom(v.a) : inBig(v, vm.m.sig.params[0])), get_Zero: (vm) => wrapBig(vm, 0n), get_One: (vm) => wrapBig(vm, 1n), get_MinusOne: (vm) => wrapBig(vm, -1n),
  op_Implicit: (vm, v) => wrapBig(vm, inBig(v, vm.m.sig.params[0])), op_Explicit: (vm, v) => { const to = vm.m.sig.returns; if (to.name === BIG) return wrapBig(vm, inBig(v, vm.m.sig.params[0])); const n = plainBig(v); if (to.name === "System.Decimal") return new Dec(n); return vm.wrap(to.code === 12 || to.code === 13 ? Number(n) : n, to); },
  op_Addition: ADD, Add: ADD, op_Subtraction: SUB, Subtract: SUB, op_Multiply: MUL, Multiply: MUL, op_Division: DIV, Divide: DIV, op_Modulus: MOD, Remainder: MOD,
  op_BitwiseAnd: bigOp((vm, a, b) => a & b), op_BitwiseOr: bigOp((vm, a, b) => a | b), op_ExclusiveOr: bigOp((vm, a, b) => a ^ b), op_LeftShift: bigOp((vm, a, b) => a << b), op_RightShift: bigOp((vm, a, b) => a >> b),
  op_UnaryNegation: (vm, a) => wrapBig(vm, -plainBig(a)), Negate: (vm, a) => wrapBig(vm, -plainBig(a)), op_OnesComplement: (vm, a) => wrapBig(vm, ~plainBig(a)), op_Increment: (vm, a) => wrapBig(vm, plainBig(a) + 1n), op_Decrement: (vm, a) => wrapBig(vm, plainBig(a) - 1n), Abs: (vm, a) => wrapBig(vm, plainBig(a) < 0n ? -plainBig(a) : plainBig(a)),
  op_Equality: pairOf((vm, a, b) => a === b), op_Inequality: pairOf((vm, a, b) => a !== b), op_LessThan: pairOf((vm, a, b) => a < b), op_GreaterThan: pairOf((vm, a, b) => a > b), op_LessThanOrEqual: pairOf((vm, a, b) => a <= b), op_GreaterThanOrEqual: pairOf((vm, a, b) => a >= b),
  CompareTo: (vm, a, b) => sided(plainBig(a), plainBig(b)), Compare: (vm, a, b) => sided(plainBig(a), plainBig(b)), Equals: (vm, a, b) => b !== null && plainBig(a) === plainBig(b), GetHashCode: (vm, a) => Number(BigInt.asIntN(32, plainBig(a))),
  Pow: (vm, a, n) => { const v = plainBig(a), size = (v < 0n ? -v : v).toString(2).length; if (n < 0) throw vm.fault("System.ArgumentOutOfRangeException", "The number must be greater than or equal to zero."); if (size > 1 && size * n > 262144) throw vm.fault("System.OutOfMemoryException", "Insufficient memory to continue the execution of the program."); return wrapBig(vm, v ** BigInt(n)); },
  ModPow: (vm, b, e, m) => { const mod = plainBig(m); if (mod === 0n) throw vm.fault("System.DivideByZeroException", "Attempted to divide by zero."); return wrapBig(vm, power(vm, plainBig(b), plainBig(e), mod)); }, GreatestCommonDivisor: (vm, a, b) => wrapBig(vm, common(plainBig(a), plainBig(b))),
  DivRem: (vm, a, b, out) => { const x = plainBig(a), y = plainBig(b); if (y === 0n) throw vm.fault("System.DivideByZeroException", "Attempted to divide by zero."); out.set(wrapBig(vm, x % y)); return wrapBig(vm, x / y); }, Max: (vm, a, b) => (plainBig(a) >= plainBig(b) ? a : b), Min: (vm, a, b) => (plainBig(a) <= plainBig(b) ? a : b),
  Log: (vm, a, base) => { const text = plainBig(a).toString(), n = Math.log(Number(text.slice(0, 15))) + Math.max(0, text.length - 15) * Math.LN10; return base === undefined ? n : n / Math.log(base); }, Log10: (vm, a) => { const text = plainBig(a).toString(); return Math.log10(Number(text.slice(0, 15))) + Math.max(0, text.length - 15); },
  Parse: (vm, s, style) => { const n = bigText(vm, s, typeof style === "number" ? style : 7); if (n === null) throw vm.fault("System.FormatException", "The value could not be parsed."); return wrapBig(vm, n); }, TryParse: (vm, s, ...r) => { const n = bigText(vm, s, typeof r[0] === "number" ? r[0] : 7); r.at(-1).set(wrapBig(vm, n ?? 0n)); return n !== null; },
  ToByteArray: (vm, a) => vm.bytes(bigBytes(plainBig(a))), get_IsZero: (vm, a) => plainBig(a) === 0n, get_IsOne: (vm, a) => plainBig(a) === 1n, get_IsEven: (vm, a) => !(plainBig(a) & 1n), get_IsPowerOfTwo: (vm, a) => { const n = plainBig(a); return n > 0n && !(n & (n - 1n)); }, get_Sign: (vm, a) => sided(plainBig(a), 0n),
  ToString: (vm, a, f) => { const n = plainBig(a), how = typeof f === "string" ? /^([xXdDrRgG])(\d*)$/.exec(f) : null; if (how && /x/i.test(how[1])) { const text = Array.from(bigBytes(n), (b) => b.toString(16).padStart(2, "0")).reverse().join("").replace(/^0(?=[0-7])/, "").padStart(Number(how[2] || 0), n < 0n ? "f" : "0"); return how[1] === "X" ? text.toUpperCase() : text; } return how?.[2] ? n.toString().padStart(Number(how[2]), "0") : n.toString(); },
} });
LIBRARY.get(BIG).zero = null;

const guidTry = (vm, s, out, format = null) => { const shapes = { N: /^[0-9a-f]{32}$/i, D: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, B: /^\{[0-9a-f-]{36}\}$/i, P: /^\([0-9a-f-]{36}\)$/i }, text = String(s ?? "").trim(), fine = format ? shapes[format.toUpperCase()]?.test(text) : Object.values(shapes).some((r) => r.test(text)); out?.set(fine ? LIBRARY.get("System.Guid").m[".new"](vm, text) : new Guid("00000000-0000-0000-0000-000000000000")); return Boolean(fine); };
const guidSided = (vm, a, b) => { const x = vm.raw(a).text, y = vm.raw(b)?.text ?? ""; return x === y ? 0 : x < y ? -1 : 1; };
lib("System.Guid", { m: { TryParseExact: (vm, s, format, out) => guidTry(vm, s, out, format), ParseExact: (vm, s, format) => { if (!guidTry(vm, s, null, format)) throw vm.fault("System.FormatException", "Guid should contain 32 digits with 4 dashes (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)."); return LIBRARY.get("System.Guid").m[".new"](vm, s); }, CompareTo: guidSided } });

const DATE = LIBRARY.get("System.DateTime").m, OFFSET = LIBRARY.get("System.DateTimeOffset").m, LOCAL = 36000000000n;
const shifted = (m, by) => { const made = new Moment(m.ticks, m.kind); made.shift = by; return made; };
const shiftOf = (m) => m.shift ?? (m.kind === 1 ? 0n : LOCAL);
const instant = (m) => m.ticks - shiftOf(m);
const movedBy = (name) => (vm, m, ...a) => shifted(DATE[name](vm, m, ...a), shiftOf(m));
const timed = (work) => (vm, a, b) => work(instant(vm.raw(a)), instant(vm.raw(b)));
lib("System.DateTimeOffset", { statics: () => ({ MinValue: shifted(new Moment(0n), 0n), MaxValue: shifted(new Moment(3155378975999999999n), 0n), UnixEpoch: shifted(new Moment(621355968000000000n, 1), 0n) }), m: {
  ".new": (vm, first, ...r) => { if (first instanceof Moment) return r[0] instanceof Period ? shifted(first, r[0].ticks) : shifted(first, shiftOf(first)); if (typeof first === "bigint") return shifted(new Moment(first), r[0]?.ticks ?? 0n); const zone = r.at(-1), before = vm.m; const made = DATE[".new"](vm, first, ...r.slice(0, -1)); vm.m = before; return shifted(made, zone?.ticks ?? 0n); },
  get_Offset: (vm, m) => new Period(shiftOf(m)), op_Subtraction: (vm, a, b) => (b instanceof Period ? shifted(new Moment(a.ticks - b.ticks, a.kind), shiftOf(a)) : new Period(instant(a) - instant(b))), op_Addition: (vm, a, b) => shifted(new Moment(a.ticks + b.ticks, a.kind), shiftOf(a)), Subtract: (vm, a, b) => OFFSET.op_Subtraction(vm, a, b), Add: (vm, a, b) => OFFSET.op_Addition(vm, a, b),
  ToOffset: (vm, m, by) => shifted(new Moment(instant(m) + by.ticks), by.ticks), ToUniversalTime: (vm, m) => shifted(new Moment(instant(m), 1), 0n), ToLocalTime: (vm, m) => shifted(new Moment(instant(m) + LOCAL, 2), LOCAL), get_UtcTicks: (vm, m) => instant(m), get_UtcDateTime: (vm, m) => new Moment(instant(m), 1), get_DateTime: (vm, m) => new Moment(m.ticks), get_LocalDateTime: (vm, m) => new Moment(instant(m) + LOCAL, 2),
  FromUnixTimeSeconds: (vm, n) => shifted(new Moment(n * 10000000n + 621355968000000000n, 1), 0n), FromUnixTimeMilliseconds: (vm, n) => shifted(new Moment(n * 10000n + 621355968000000000n, 1), 0n),
  ToUnixTimeSeconds: (vm, m) => (instant(m) - 621355968000000000n) / 10000000n, ToUnixTimeMilliseconds: (vm, m) => (instant(m) - 621355968000000000n) / 10000n,
  ...Object.fromEntries(["AddDays", "AddHours", "AddMinutes", "AddSeconds", "AddMilliseconds", "AddMonths", "AddYears", "AddTicks"].filter((n) => DATE[n]).map((n) => [n, movedBy(n)])), ...Object.fromEntries(["get_Year", "get_Month", "get_Day", "get_Hour", "get_Minute", "get_Second", "get_Millisecond", "get_DayOfWeek", "get_DayOfYear", "get_Date", "get_TimeOfDay", "get_Ticks"].filter((n) => DATE[n]).map((n) => [n, DATE[n]])),
  op_Equality: timed((a, b) => a === b), op_Inequality: timed((a, b) => a !== b), op_LessThan: timed((a, b) => a < b), op_GreaterThan: timed((a, b) => a > b), op_LessThanOrEqual: timed((a, b) => a <= b), op_GreaterThanOrEqual: timed((a, b) => a >= b), CompareTo: timed(sided), Compare: timed(sided), Equals: (vm, a, b) => vm.raw(b) instanceof Moment && instant(a) === instant(vm.raw(b)),
  Parse: (vm, s) => { const made = DATE.Parse(vm, s); return shifted(made, shiftOf(made)); }, TryParse: (vm, s, ...r) => { const out = r.at(-1); try { const made = DATE.Parse(vm, s); out.set(shifted(made, shiftOf(made))); return true; } catch (error) { if (!error.value) throw error; out.set(shifted(new Moment(0n), 0n)); return false; } }, op_Implicit: (vm, m) => shifted(m, shiftOf(m)),
} });

const T = "System.ComponentModel.";
const enumValue = (vm, t, text) => { const names = vm.enumNames(t); let sum = 0; for (const part of String(text).split(",")) { const found = names.find(([n]) => n.toLowerCase() === part.trim().toLowerCase()); if (!found && !/^-?\d+$/.test(part.trim())) throw vm.fault("System.FormatException", `${text} is not a valid value for ${t.short}.`); sum |= Number(found ? found[1] : part); } return sum; };
const turned = (vm, v, t) => { if (v === null) return null; if (t.enum && typeof v === "string") return vm.box(enumValue(vm, t, v), t); if (t.name === "System.TimeSpan" && typeof v === "string") return vm.box(LIBRARY.get(t.name).m.Parse(vm, v), t); if (t.name === "System.Guid" && typeof v === "string") return vm.box(LIBRARY.get(t.name).m[".new"](vm, v), t); if (t.name === "System.Uri" && typeof v === "string") return vm.native(t.name, null, [v]); if (t.code === 28 || vm.is(v, t)) return v; if (t.name === "System.Drawing.Color" || !(t.code || t.name === "System.Decimal" || t.name === "System.DateTime")) throw vm.fault("System.NotSupportedException", `${t.short}Converter cannot convert from ${vm.typeOf(v).name}.`); const out = convertTo(vm, v, t); return t.value ? vm.box(out, t) : out; };
const readable = (t) => t.enum || (t.code >= 2 && t.code <= 14) || /^System\.(?:Decimal|DateTime|TimeSpan|Guid|Uri|DateTimeOffset)$/.test(t.name);
const converted = (at) => (vm, c, ...a) => turned(vm, a.at(at), c.n.of);
const written = (vm, c, ...a) => { const v = a.find((x) => x !== null && !(x instanceof Obj && /^System\.(?:Globalization|ComponentModel|RuntimeType)/.test(x.t.name))); const plain = v instanceof Box ? v.v : v; if (plain instanceof Moment) { const time = plain.ticks % 864000000000n !== 0n, plainly = /Invariant/.test(vm.m.name); return show(vm, v, null, plainly ? (time ? "MM/dd/yyyy HH:mm:ss" : "yyyy-MM-dd") : time ? "g" : "d"); } return v === undefined ? "" : show(vm, v); };
lib(`${T}TypeConverter`, { m: { ".ctor": (vm, c) => { c.n = { of: vm.types.basic(28) }; }, ConvertFrom: converted(-1), ConvertFromString: converted(-1), ConvertFromInvariantString: converted(-1), ConvertToString: written, ConvertToInvariantString: written, ConvertTo: (vm, c, ...a) => { const to = a.at(-1)?.n, v = a.length > 2 ? a[2] : a[0]; return !to?.name || to.code === 14 ? written(vm, c, v) : turned(vm, v, to); }, CanConvertFrom: (vm, c, ...a) => a.at(-1)?.n?.code === 14 && readable(c.n.of), CanConvertTo: (vm, c, ...a) => a.at(-1)?.n?.code === 14, IsValid: (vm, c, ...a) => { try { return turned(vm, a.at(-1), c.n.of) !== null; } catch (error) { if (!error.value) throw error; return false; } }, GetStandardValues: (vm, c) => vm.list(c.n.of.enum ? vm.enumNames(c.n.of).map(([, v]) => vm.box(v, c.n.of)) : []), GetStandardValuesSupported: (vm, c) => Boolean(c.n.of.enum) } });
for (const n of ["EnumConverter", "StringConverter", "Int32Converter", "BooleanConverter", "DateTimeConverter", "GuidConverter", "ExpandableObjectConverter", "CollectionConverter"]) lib(T + n, { base: `${T}TypeConverter` });
const typeIn = (vm, v) => (v instanceof Obj && v.t.name === "System.RuntimeType" ? v.n : vm.typeOf(v));
const properties = (vm, v) => many(vm, vm.look(vm.type("System.Type"), "GetProperties")(vm, vm.typeObject(typeIn(vm, v)))).map((p) => typed(vm, `${T}PropertyDescriptor`, { p }));
const propCall = (vm, p, name, ...a) => vm.send(p.n.p, name, ...a);
lib(`${T}PropertyDescriptor`, { m: { get_Name: (vm, p) => p.n.p.n.name, get_DisplayName: (vm, p) => p.n.p.n.name, get_PropertyType: (vm, p) => propCall(vm, p, "get_PropertyType"), GetValue: (vm, p, o) => lateGet(vm, o, null, p.n.p.n.name), SetValue: (vm, p, o, v) => { lateSet(vm, o, null, p.n.p.n.name, [v]); }, get_IsReadOnly: (vm, p) => !p.n.p.n.set, get_Converter: (vm, p) => typed(vm, `${T}TypeConverter`, { of: propCall(vm, p, "get_PropertyType").n }), get_Attributes: (vm) => vm.list([]), ShouldSerializeValue: () => false, CanResetValue: () => false, ResetValue: () => undefined, AddValueChanged: () => undefined, RemoveValueChanged: () => undefined, get_IsBrowsable: () => true, get_Category: () => "Misc", get_Description: () => "" } });
const guessed = (vm, c, name) => { let t = c.n.of; while (t && !/^System\.Windows\./.test(t.name)) t = vm.types.base(t); return t && /^[A-Z]\w*$/.test(name) ? typed(vm, `${T}PropertyDescriptor`, { p: vm.native("System.Reflection.PropertyInfo", { name, t, get: vm.lateNative(t, `get_${name}`, 0), set: vm.lateNative(t, `set_${name}`, 1), late: true }) }) : null; };
lib(`${T}PropertyDescriptorCollection`, { faces: ["System.Collections.ICollection", "System.Collections.IEnumerable"], m: { get_Count: (vm, c) => c.n.items.length, get_Item: (vm, c, k) => (typeof k === "number" ? c.n.items[k] : c.n.items.find((p) => p.n.p.n.name === k) ?? guessed(vm, c, k)) ?? null, Find: (vm, c, name, loose) => c.n.items.find((p) => (loose ? p.n.p.n.name.toLowerCase() === name.toLowerCase() : p.n.p.n.name === name)) ?? null, GetEnumerator: (vm, c) => vm.walker(c.n.items) } });
lib(`${T}TypeDescriptor`, { m: { GetConverter: (vm, v) => typed(vm, `${T}TypeConverter`, { of: typeIn(vm, v) }), GetProperties: (vm, v) => typed(vm, `${T}PropertyDescriptorCollection`, { items: properties(vm, v), of: typeIn(vm, v) }), AddAttributes: () => null } });

const K = "System.Collections.ObjectModel.KeyedCollection`2", KEYED = { ...LIBRARY.get("System.Collections.ObjectModel.Collection`1").m };
const keyFor = (vm, c, v) => vm.raw(vm.send(c, "GetKeyForItem", v));
const spotOf = (vm, c, key) => c.n.items.findIndex((v) => { vm.tick(); return equal(vm, keyFor(vm, c, v), vm.raw(key)); });
const byKey = (vm) => { const at = vm.m.origin ?? vm.m.t, p = vm.m.sig.params[0]; return !(p?.code === 8 && at.args?.[0]?.code !== 8); };
lib(K, { faces: ["System.Collections.Generic.IList`1<!1>", "System.Collections.Generic.ICollection`1<!1>", "System.Collections.Generic.IEnumerable`1<!1>", "System.Collections.IList", "System.Collections.ICollection", "System.Collections.IEnumerable"], m: { ...KEYED,
  ".ctor": (vm, c) => { c.n = { items: [] }; }, get_Item: (vm, c, key) => { if (typeof key === "number" && !byKey(vm)) return KEYED.get_Item(vm, c, key); const i = spotOf(vm, c, key); if (i < 0) throw vm.fault("System.Collections.Generic.KeyNotFoundException", "The given key was not present in the dictionary."); return c.n.items[i]; },
  Contains: (vm, c, key) => (key instanceof Obj && c.n.items.includes(key)) || spotOf(vm, c, key) >= 0, Remove: (vm, c, key) => { const direct = c.n.items.indexOf(key), i = direct >= 0 ? direct : spotOf(vm, c, key); if (i >= 0) c.n.items.splice(i, 1); return i >= 0; }, TryGetValue: (vm, c, key, out) => { const i = spotOf(vm, c, key); out.set(i < 0 ? null : c.n.items[i]); return i >= 0; },
  Add: (vm, c, v) => { if (vm.managed(c, "InsertItem", 2)) vm.send(c, "InsertItem", c.n.items.length, v); else c.n.items.push(v); }, get_Dictionary: () => null, get_Comparer: () => null, ChangeItemKey: () => undefined,
} });
const COLLECTION = { InsertItem: (vm, c, i, v) => { c.n.items.splice(i, 0, v); }, RemoveItem: (vm, c, i) => { c.n.items.splice(i, 1); }, SetItem: (vm, c, i, v) => { c.n.items[i] = v; }, ClearItems: (vm, c) => { c.n.items.length = 0; } };
lib([K, "System.Collections.ObjectModel.Collection`1", "System.Collections.ObjectModel.ObservableCollection`1"], { m: COLLECTION });
for (const name of ["System.Collections.ObjectModel.Collection`1", "System.Collections.ObjectModel.ObservableCollection`1"]) {
  const { m } = LIBRARY.get(name), over = (what, own, how) => { const old = m[own]; m[own] = (vm, c, ...a) => (c.t.row && c.n && vm.managed(c, what, how.length) ? (vm.send(c, what, ...how(c, ...a)), undefined) : old(vm, c, ...a)); };
  over("InsertItem", "Add", (c, v) => [c.n.items.length, v]); over("InsertItem", "Insert", (c, v) => [v]); over("ClearItems", "Clear", () => []);
  m.Insert = (vm, c, i, v) => (c.t.row && vm.managed(c, "InsertItem", 2) ? vm.send(c, "InsertItem", i, v) : KEYED.Insert(vm, c, i, v)); m.Add = (vm, c, v) => (c.t.row && vm.managed(c, "InsertItem", 2) ? vm.send(c, "InsertItem", c.n.items.length, v) : KEYED.Add(vm, c, v)); m.Clear = (vm, c) => (c.t.row && vm.managed(c, "ClearItems", 0) ? vm.send(c, "ClearItems") : KEYED.Clear(vm, c));
}

const inner = (vm, c) => { if (c.n.view) return c.n.view; let t = c.t; while (t && !/^System\.Collections\.ObjectModel\./.test(t.name)) t = vm.types.base(t); const made = new Obj(vm.types.native("System.Collections.Generic.List`1", [t?.args?.at(-1) ?? vm.type("System.Object")]), []); made.n = c.n; c.n.view = made; return made; };
lib([K, "System.Collections.ObjectModel.Collection`1", "System.Collections.ObjectModel.ObservableCollection`1", "System.Collections.ObjectModel.ReadOnlyCollection`1"], { m: { get_Items: inner } });
for (const name of ["System.Collections.ObjectModel.Collection`1", "System.Collections.ObjectModel.ReadOnlyCollection`1"]) {
  const { m } = LIBRARY.get(name), copy = m[".ctor"];
  m[".ctor"] = (vm, c, from, ...a) => { if (from instanceof Obj && from.t.name === "System.Collections.Generic.List`1") { from.n.view ??= from; c.n = from.n; return undefined; } return from === undefined ? copy(vm, c) : copy(vm, c, from, ...a); };
}

const D = "System.Data.";
const cellFor = (vm, v) => (v === null || v === undefined ? vm.fallback.dbNull(vm) : v);
const columnAt = (vm, table, key) => { const { columns } = table.n, i = typeof key === "number" ? key : key instanceof Obj ? columns.indexOf(key) : columns.findIndex((c) => c.n.name.toLowerCase() === String(key).toLowerCase()); if (i < 0 || i >= columns.length) throw vm.fault("System.ArgumentException", `Column '${typeof key === "string" ? key : i}' does not belong to table ${table.n.name}.`); return i; };
const makeColumn = (vm, name, t) => typed(vm, `${D}DataColumn`, { name: name ?? "", type: t?.n ?? vm.types.basic(14), value: null });
const makeTable = (name = "") => ({ name, columns: [], rows: [], set: null });
const makeRow = (vm, table) => typed(vm, `${D}DataRow`, { table, cells: [] });
const putCell = (vm, r, key, v) => { const i = columnAt(vm, r.n.table, key), c = r.n.table.n.columns[i]; r.n.cells[i] = v === null || v === vm.fallback.dbNull(vm) ? v : (() => { try { return turned(vm, v, c.n.type); } catch (error) { if (!error.value) throw error; return v; } })(); };
const ruled = (vm, table, text) => { const s = String(text ?? "").trim(); if (!s) return () => true; const tests = s.split(/\s+and\s+/i).map((part) => /^\(?\s*\[?([^\]<>=!]+?)\]?\s*(<>|>=|<=|=|>|<|like)\s*(?:'((?:[^']|'')*)'|(-?[\d.]+))\s*\)?$/i.exec(part.trim())); if (tests.some((t) => !t)) return () => true; return (row) => tests.every(([, name, op, word, digits]) => { const held = row.n.cells[columnAt(vm, table, name)] ?? null, a = digits === undefined ? show(vm, held).toLowerCase() : Number(vm.raw(held)), b = digits === undefined ? word.replace(/''/g, "'").toLowerCase() : Number(digits); switch (op.toLowerCase()) { case "=": return a === b; case "<>": return a !== b; case ">": return a > b; case "<": return a < b; case ">=": return a >= b; case "<=": return a <= b; default: return a.includes(b.replace(/[%*]/g, "")); } }); };
lib(`${D}InternalDataCollectionBase`, { faces: ["System.Collections.ICollection", "System.Collections.IEnumerable"], m: { get_Count: (vm, c) => c.n.items().length, GetEnumerator: (vm, c) => vm.walker(c.n.items().slice()), CopyTo: (vm, c, a, at) => { c.n.items().forEach((v, i) => { a.a[at + i] = v; }); }, get_IsReadOnly: () => false, get_IsSynchronized: () => false, get_SyncRoot: (vm, c) => c } });
lib(`${D}DataTable`, { base: "System.ComponentModel.MarshalByValueComponent", faces: ["System.IDisposable"], m: { ".ctor": (vm, t, name) => { t.n = makeTable(typeof name === "string" ? name : ""); }, get_TableName: (vm, t) => t.n.name, set_TableName: (vm, t, v) => { t.n.name = v ?? ""; }, get_Columns: (vm, t) => (t.n.columnView ??= typed(vm, `${D}DataColumnCollection`, { table: t, items: () => t.n.columns })), get_Rows: (vm, t) => (t.n.rowView ??= typed(vm, `${D}DataRowCollection`, { table: t, items: () => t.n.rows })), NewRow: (vm, t) => makeRow(vm, t), ImportRow: (vm, t, r) => { const made = makeRow(vm, t); made.n.cells = r.n.cells.slice(); t.n.rows.push(made); }, Clear: (vm, t) => { t.n.rows = []; }, Select: (vm, t, text) => listOf(vm, t.n.rows.filter(ruled(vm, t, text)), `${D}DataRow`), get_DataSet: (vm, t) => t.n.set, get_DefaultView: (vm, t) => typed(vm, `${D}DataView`, { table: t, items: () => t.n.rows }), Copy: (vm, t) => { const made = typed(vm, `${D}DataTable`, makeTable(t.n.name)); made.n.columns = t.n.columns.slice(); made.n.rows = t.n.rows.map((r) => { const row = makeRow(vm, made); row.n.cells = r.n.cells.slice(); return row; }); return made; }, Clone: (vm, t) => { const made = typed(vm, `${D}DataTable`, makeTable(t.n.name)); made.n.columns = t.n.columns.slice(); return made; }, Merge: (vm, t, o) => { t.n.rows.push(...o.n.rows); }, AcceptChanges: () => undefined, RejectChanges: () => undefined, BeginLoadData: () => undefined, EndLoadData: () => undefined, Dispose: () => undefined, set_Locale: () => undefined, set_CaseSensitive: () => undefined, get_PrimaryKey: (vm) => listOf(vm, [], `${D}DataColumn`), set_PrimaryKey: () => undefined } });
lib(`${D}DataColumn`, { m: { ".ctor": (vm, c, name, t) => { c.n = { name: name ?? "", type: t?.n ?? vm.types.basic(14), value: null }; }, get_ColumnName: (vm, c) => c.n.name, set_ColumnName: (vm, c, v) => { c.n.name = v; }, get_Caption: (vm, c) => c.n.name, set_Caption: () => undefined, get_DataType: (vm, c) => vm.typeObject(c.n.type), set_DataType: (vm, c, t) => { c.n.type = t.n; }, get_DefaultValue: (vm, c) => cellFor(vm, c.n.value), set_DefaultValue: (vm, c, v) => { c.n.value = v; }, get_Ordinal: (vm, c) => c.n.table?.n.columns.indexOf(c) ?? -1, get_Table: (vm, c) => c.n.table ?? null, get_AllowDBNull: () => true, set_AllowDBNull: () => undefined, set_ReadOnly: () => undefined, set_Unique: () => undefined, set_AutoIncrement: () => undefined, ToString: (vm, c) => c.n.name } });
lib(`${D}DataColumnCollection`, { base: `${D}InternalDataCollectionBase`, m: { Add: (vm, c, name, t) => { const table = c.n.table, made = name instanceof Obj ? name : makeColumn(vm, name || `Column${table.n.columns.length + 1}`, t); made.n.table = table; table.n.columns.push(made); return vm.m.sig.returns.name === `${D}DataColumn` ? made : undefined; }, AddRange: (vm, c, list) => { for (const x of list.a) { x.n.table = c.n.table; c.n.table.n.columns.push(x); } }, get_Item: (vm, c, key) => (typeof key === "number" ? c.n.items()[key] : c.n.items().find((x) => x.n.name.toLowerCase() === key.toLowerCase())) ?? null, Contains: (vm, c, name) => c.n.items().some((x) => x.n.name.toLowerCase() === name.toLowerCase()), IndexOf: (vm, c, key) => c.n.items().findIndex((x) => x === key || x.n.name === key), Remove: (vm, c, key) => { c.n.table.n.columns = c.n.items().filter((x) => x !== key && x.n.name !== key); }, Clear: (vm, c) => { c.n.table.n.columns = []; } } });
lib(`${D}DataRowCollection`, { base: `${D}InternalDataCollectionBase`, m: { Add: (vm, c, first) => { const table = c.n.table; vm.spend(32); if (first instanceof Obj && first.t.name === `${D}DataRow`) { table.n.rows.push(first); return undefined; } const row = makeRow(vm, table); first.a.forEach((v, i) => putCell(vm, row, i, vm.object(v))); table.n.rows.push(row); return row; }, get_Item: (vm, c, i) => { const row = c.n.items()[i]; if (!row) throw vm.fault("System.IndexOutOfRangeException", `There is no row at position ${i}.`); return row; }, InsertAt: (vm, c, r, i) => { c.n.table.n.rows.splice(i, 0, r); }, Remove: (vm, c, r) => { c.n.table.n.rows = c.n.items().filter((x) => x !== r); }, RemoveAt: (vm, c, i) => { c.n.table.n.rows.splice(i, 1); }, Clear: (vm, c) => { c.n.table.n.rows = []; }, IndexOf: (vm, c, r) => c.n.items().indexOf(r) } });
lib(`${D}DataRow`, { m: { get_Item: (vm, r, key) => { const i = columnAt(vm, r.n.table, key); return cellFor(vm, r.n.cells[i] ?? r.n.table.n.columns[i].n.value); }, set_Item: putCell, get_ItemArray: (vm, r) => vm.list(r.n.table.n.columns.map((c, i) => cellFor(vm, r.n.cells[i] ?? c.n.value))), set_ItemArray: (vm, r, a) => { a.a.forEach((v, i) => putCell(vm, r, i, v)); }, get_Table: (vm, r) => r.n.table, IsNull: (vm, r, key) => { const v = r.n.cells[columnAt(vm, r.n.table, key)] ?? null; return v === null || v === vm.fallback.dbNull(vm); }, Delete: (vm, r) => { r.n.table.n.rows = r.n.table.n.rows.filter((x) => x !== r); }, BeginEdit: () => undefined, EndEdit: () => undefined, AcceptChanges: () => undefined, get_RowState: () => 2, get_HasErrors: () => false, SetField: putCell } });
lib(`${D}DataRowExtensions`, { m: { Field: (vm, r, key) => { const v = r.n.cells[columnAt(vm, r.n.table, key)] ?? null, t = vm.m.margs[0]; return v === null || v === vm.fallback.dbNull(vm) ? vm.types.zero(t) : t.value ? vm.unbox(v, t) : v; }, SetField: putCell } });
lib(`${D}DataTableExtensions`, { m: { AsEnumerable: (vm, t) => vm.lazy(() => t.n.rows.slice(), vm.type(`${D}DataRow`)) } });
lib(`${D}DataView`, { faces: ["System.Collections.IEnumerable"], m: { get_Count: (vm, v) => v.n.items().length, get_Table: (vm, v) => v.n.table, ToTable: (vm, v) => v.n.table, set_RowFilter: () => undefined, set_Sort: () => undefined, GetEnumerator: (vm, v) => vm.walker(v.n.items()) } });
lib(`${D}DataSet`, { base: "System.ComponentModel.MarshalByValueComponent", faces: ["System.IDisposable"], m: { ".ctor": (vm, s, name) => { s.n = { name: typeof name === "string" ? name : "NewDataSet", tables: [] }; }, get_DataSetName: (vm, s) => s.n.name, set_DataSetName: (vm, s, v) => { s.n.name = v; }, get_Tables: (vm, s) => (s.n.view ??= typed(vm, `${D}DataTableCollection`, { set: s, items: () => s.n.tables })), Clear: (vm, s) => { for (const t of s.n.tables) t.n.rows = []; }, AcceptChanges: () => undefined, Dispose: () => undefined, set_Locale: () => undefined, set_EnforceConstraints: () => undefined, set_Prefix: () => undefined, set_Namespace: () => undefined, set_SchemaSerializationMode: () => undefined, BeginInit: () => undefined, EndInit: () => undefined, get_Relations: (vm) => typed(vm, `${D}DataRelationCollection`, { items: () => [] }) } });
lib(`${D}DataRelationCollection`, { base: `${D}InternalDataCollectionBase` });
lib(`${D}DataTableCollection`, { base: `${D}InternalDataCollectionBase`, m: { Add: (vm, c, t) => { const made = t instanceof Obj ? t : typed(vm, `${D}DataTable`, makeTable(t ?? `Table${c.n.items().length + 1}`)); made.n.set = c.n.set; c.n.set.n.tables.push(made); return vm.m.sig.returns.name === `${D}DataTable` ? made : undefined; }, get_Item: (vm, c, key) => (typeof key === "number" ? c.n.items()[key] : c.n.items().find((t) => t.n.name.toLowerCase() === key.toLowerCase())) ?? null, Contains: (vm, c, name) => c.n.items().some((t) => t.n.name.toLowerCase() === name.toLowerCase()), Remove: (vm, c, t) => { c.n.set.n.tables = c.n.items().filter((x) => x !== t && x.n.name !== t); }, Clear: (vm, c) => { c.n.set.n.tables = []; } } });
lib(`${T}MarshalByValueComponent`, { faces: ["System.IDisposable"], m: { ".ctor": (vm, o) => { o.n ??= {}; }, Dispose: () => undefined } });

const N = "System.Xml.XPath.", X = "System.Xml.";
const NODE = LIBRARY.get(`${X}XmlNode`).m;
const navigator = (vm, o) => typed(vm, `${N}XPathNavigator`, { o });
const kin = (name) => (vm, v) => { const next = name(vm, v.n.o); if (!next) return false; v.n.o = next; return true; };
const NAVIGATOR = {
  get_Value: (vm, v) => (the(v.n.o).kind === "attribute" ? the(v.n.o).value : NODE.get_InnerText(vm, v.n.o)), get_Name: (vm, v) => (the(v.n.o).kind === "document" ? "" : NODE.get_Name(vm, v.n.o)), get_LocalName: (vm, v) => (the(v.n.o).kind === "document" ? "" : NODE.get_LocalName(vm, v.n.o)), get_NamespaceURI: (vm, v) => NODE.get_NamespaceURI(vm, v.n.o), get_Prefix: (vm, v) => NODE.get_Prefix(vm, v.n.o), get_InnerXml: (vm, v) => NODE.get_InnerXml(vm, v.n.o), get_OuterXml: (vm, v) => NODE.get_OuterXml(vm, v.n.o), get_TypedValue: (vm, v) => NAVIGATOR.get_Value(vm, v), get_ValueAsInt: (vm, v) => convertTo(vm, NAVIGATOR.get_Value(vm, v), vm.types.basic(8)), get_ValueAsBoolean: (vm, v) => /^\s*(?:true|1)\s*$/i.test(NAVIGATOR.get_Value(vm, v)), get_NodeType: (vm, v) => ({ document: 0, element: 1, attribute: 2, text: 4, cdata: 4, instruction: 7, comment: 8 })[the(v.n.o).kind] ?? 9, get_HasChildren: (vm, v) => the(v.n.o).kids.length > 0, get_HasAttributes: (vm, v) => the(v.n.o).attrs.length > 0, get_IsEmptyElement: (vm, v) => !the(v.n.o).kids.length, get_UnderlyingObject: (vm, v) => v.n.o,
  GetAttribute: (vm, v, name) => the(v.n.o).attrs.find((a) => a.name === name)?.value ?? "", Select: (vm, v, path) => typed(vm, `${N}XPathNodeIterator`, { items: many(vm, NODE.SelectNodes(vm, v.n.o, pathText(path))), at: 0 }), SelectSingleNode: (vm, v, path) => { const found = NODE.SelectSingleNode(vm, v.n.o, pathText(path)); return found ? navigator(vm, found) : null; }, SelectChildren: (vm, v, name) => typed(vm, `${N}XPathNodeIterator`, { items: many(vm, NODE.SelectNodes(vm, v.n.o, typeof name === "string" && name ? name : "*")), at: 0 }), SelectDescendants: (vm, v, name) => typed(vm, `${N}XPathNodeIterator`, { items: many(vm, NODE.SelectNodes(vm, v.n.o, `//${typeof name === "string" && name ? name : "*"}`)), at: 0 }), Evaluate: (vm, v, path) => { const text = pathText(path), inner = /^\s*(string|count|boolean|number)\((.*)\)\s*$/.exec(text), found = many(vm, NODE.SelectNodes(vm, v.n.o, inner?.[2] ?? text)); if (!inner) return typed(vm, `${N}XPathNodeIterator`, { items: found, at: 0 }); const first = found[0] ? NAVIGATOR.get_Value(vm, navigator(vm, found[0])) : ""; return inner[1] === "string" ? first : inner[1] === "boolean" ? vm.box(found.length ? 1 : 0, vm.types.basic(2)) : vm.box(inner[1] === "count" ? found.length : Number(first || NaN), vm.types.basic(13)); },
  Clone: (vm, v) => navigator(vm, v.n.o), CreateNavigator: (vm, v) => navigator(vm, v.n.o), Compile: (vm, v, path) => typed(vm, `${N}XPathExpression`, { path }), Matches: (vm, v, path) => many(vm, NODE.SelectNodes(vm, NODE.get_ParentNode(vm, v.n.o) ?? v.n.o, pathText(path))).includes(v.n.o), MoveToRoot: (vm, v) => { let o = v.n.o; for (let up = NODE.get_ParentNode(vm, o); up; up = NODE.get_ParentNode(vm, o)) o = up; v.n.o = o; }, MoveToFirstChild: kin(NODE.get_FirstChild), MoveToNext: (vm, v, name) => { let next = NODE.get_NextSibling(vm, v.n.o); while (next && typeof name === "string" && NODE.get_LocalName(vm, next) !== name) next = NODE.get_NextSibling(vm, next); if (!next) return false; v.n.o = next; return true; }, MoveToPrevious: kin(NODE.get_PreviousSibling), MoveToParent: (vm, v) => { const node = the(v.n.o), up = node.kind === "attribute" ? NODE.get_ParentNode(vm, v.n.o) ?? LIBRARY.get(`${X}XmlAttribute`).m.get_OwnerElement(vm, v.n.o) : NODE.get_ParentNode(vm, v.n.o); if (!up) return false; v.n.o = up; return true; }, MoveToChild: (vm, v, name) => { const found = many(vm, NODE.SelectNodes(vm, v.n.o, typeof name === "string" ? name : "*"))[0]; if (!found) return false; v.n.o = found; return true; }, MoveToAttribute: (vm, v, name) => { const found = many(vm, NODE.SelectNodes(vm, v.n.o, `@${name}`))[0]; if (!found) return false; v.n.o = found; return true; }, MoveToFirstAttribute: (vm, v) => { const found = many(vm, NODE.SelectNodes(vm, v.n.o, "@*"))[0]; if (!found) return false; v.n.o = found; return true; }, MoveToNextAttribute: (vm, v) => { const up = the(v.n.o).up, list = up?.attrs ?? [], next = list[list.indexOf(the(v.n.o)) + 1]; if (!next) return false; const owner = LIBRARY.get(`${X}XmlAttribute`).m.get_OwnerElement(vm, v.n.o); v.n.o = many(vm, NODE.SelectNodes(vm, owner, `@${next.name}`))[0]; return true; }, MoveTo: (vm, v, o) => { v.n.o = o.n.o; return true; }, SetValue: (vm, v, s) => { NODE.set_InnerText(vm, v.n.o, s); }, ToString: (vm, v) => NAVIGATOR.get_Value(vm, v),
};
const pathText = (p) => (typeof p === "string" ? p : p?.n?.path ?? ".");
lib(`${N}XPathItem`, {}); lib(`${N}XPathNavigator`, { base: `${N}XPathItem`, m: NAVIGATOR });
lib(`${N}XPathExpression`, { m: { Compile: (vm, path) => typed(vm, `${N}XPathExpression`, { path }), get_Expression: (vm, e) => e.n.path, SetContext: () => undefined, AddSort: () => undefined } });
lib(`${N}XPathNodeIterator`, { faces: ["System.Collections.IEnumerable"], m: { MoveNext: (vm, i) => { if (i.n.at >= i.n.items.length) return false; i.n.at++; return true; }, get_Current: (vm, i) => (i.n.at ? navigator(vm, i.n.items[i.n.at - 1]) : null), get_CurrentPosition: (vm, i) => i.n.at, get_Count: (vm, i) => i.n.items.length, Clone: (vm, i) => typed(vm, `${N}XPathNodeIterator`, { items: i.n.items, at: i.n.at }), GetEnumerator: (vm, i) => vm.walker(i.n.items.map((o) => navigator(vm, o))) } });
lib(`${N}XPathDocument`, { m: { ".ctor": (vm, d, v) => { const made = vm.native(`${X}XmlDocument`, null, []); LIBRARY.get(`${X}XmlDocument`).m.Load(vm, made, v); d.n = { o: made }; }, CreateNavigator: (vm, d) => navigator(vm, d.n.o) } });
lib(`${X}XmlNode`, { m: { CreateNavigator: (vm, o) => navigator(vm, o) } });

const S = `${X}Serialization.`, WEB = "http://www.w3.org/2001/XMLSchema";
const XMLTYPE = { 2: "boolean", 3: "char", 4: "byte", 5: "unsignedByte", 6: "short", 7: "unsignedShort", 8: "int", 9: "unsignedInt", 10: "long", 11: "unsignedLong", 12: "float", 13: "double", 14: "string" };
const isMany = (vm, t) => t.shape === "array" || (t.code !== 14 && /^System\.Collections\.(?:Generic\.|ObjectModel\.)?(?:List`1|Collection`1|ObservableCollection`1|ArrayList|HashSet`1)$/.test(baseLib(vm, t).name));
const baseLib = (vm, t) => { let at = t; while (at?.row) at = vm.types.base(at); return at ?? t; };
const elemType = (vm, t) => { if (t.elem) return t.elem; for (let at = t; at; at = vm.types.base(at)) if (at.args?.length === 1) return at.args[0]; return vm.types.basic(28); };
const markOf = (vm, holder, name) => vm.fallback.attributes(vm, holder, { name: S + name })[0] ?? null;
const markName = (vm, mark, ...keys) => { for (const k of keys) { const v = mark?.n?.[k]; if (typeof v === "string") return v; } return typeof mark?.n?.first === "string" ? mark.n.first : null; };
const membersOf = (vm, t) => (t.xmlMembers ??= (() => { const out = [], type = vm.type("System.Type"), o = vm.typeObject(t); for (const f of many(vm, vm.look(type, "GetFields")(vm, o, 20))) out.push({ holder: f, name: f.n.f.name, type: f.n.f.type }); for (const p of many(vm, vm.look(type, "GetProperties")(vm, o))) if (p.n.get && (p.n.set || isMany(vm, p.n.get.sig.returns)) && (p.n.get.flags & 7) === 6 && !p.n.get.still) out.push({ holder: p, name: p.n.name, type: p.n.get.sig.returns }); return out.filter((x) => !markOf(vm, x.holder, "XmlIgnoreAttribute")).map((x) => ({ ...x, attribute: markOf(vm, x.holder, "XmlAttributeAttribute"), flat: markOf(vm, x.holder, "XmlElementAttribute"), list: markOf(vm, x.holder, "XmlArrayAttribute"), item: markOf(vm, x.holder, "XmlArrayItemAttribute"), text: markOf(vm, x.holder, "XmlTextAttribute") })); })());
const typeLabel = (vm, t) => (t.code && XMLTYPE[t.code] ? XMLTYPE[t.code] : isMany(vm, t) ? `ArrayOf${typeLabel(vm, elemType(vm, t)).replace(/^./, (c) => c.toUpperCase())}` : t.short.replace(/`\d+$/, ""));
const rootName = (vm, t) => { const mark = markOf(vm, vm.typeObject(t), "XmlRootAttribute"); return markName(vm, mark, "ElementName") ?? typeLabel(vm, t); };
const simple = (t) => t.enum || t.value && !t.row || t.code === 14;
const simpleText = (vm, v, t) => { const raw = v instanceof Box ? v.v : v; if (t.code === 2 || typeof raw === "boolean") return raw ? "true" : "false"; if (raw instanceof Moment) return show(vm, raw, null, "yyyy-MM-ddTHH:mm:ss"); return show(vm, v instanceof Box ? v : t.value ? vm.box(v, t) : v); };
const element = (vm, doc, name) => LIBRARY.get(`${X}XmlDocument`).m.CreateElement(vm, doc, name);
const attributeSet = (vm, o, name, v) => LIBRARY.get(`${X}XmlElement`).m.SetAttribute(vm, o, name, v);
function writeXml(vm, doc, into, v, t, deep = 0) {
  if (deep > 60) throw vm.fault("System.InvalidOperationException", "A circular reference was detected while serializing an object.");
  vm.spend(64);
  if (v === null || v === undefined) return;
  const real = v instanceof Obj && v.t.row ? v.t : t;
  if (simple(real) || v instanceof Box) { NODE.set_InnerText(vm, into, simpleText(vm, v, v instanceof Box ? v.t : real)); return; }
  if (isMany(vm, real)) { const e = elemType(vm, real); for (const x of many(vm, v)) { const k = element(vm, doc, typeLabel(vm, e)); writeXml(vm, doc, k, x, e, deep + 1); NODE.AppendChild(vm, into, k); } return; }
  for (const x of membersOf(vm, real)) {
    const held = lateGet(vm, v, null, x.name);
    if (held === null) continue;
    if (x.attribute) { attributeSet(vm, into, markName(vm, x.attribute, "AttributeName") ?? x.name, simpleText(vm, held, x.type)); continue; }
    if (x.text) { NODE.set_InnerText(vm, into, simpleText(vm, held, x.type)); continue; }
    const name = markName(vm, x.flat ?? x.list, "ElementName") ?? x.name;
    if (x.flat && isMany(vm, x.type)) { const e = elemType(vm, x.type); for (const one of many(vm, held)) { const k = element(vm, doc, name); writeXml(vm, doc, k, one, e, deep + 1); NODE.AppendChild(vm, into, k); } continue; }
    const k = element(vm, doc, name);
    if (x.item && isMany(vm, x.type)) { const e = elemType(vm, x.type); for (const one of many(vm, held)) { const i = element(vm, doc, markName(vm, x.item, "ElementName") ?? typeLabel(vm, e)); writeXml(vm, doc, i, one, e, deep + 1); NODE.AppendChild(vm, k, i); } } else writeXml(vm, doc, k, held, x.type, deep + 1);
    NODE.AppendChild(vm, into, k);
  }
}
const plainName = (n) => n.name.replace(/^[^:]*:/, "");
const innerText = (n) => (n.kind === "element" ? n.kids.map(innerText).join("") : n.kind === "comment" ? "" : n.value);
function readXml(vm, node, t, deep = 0) {
  if (deep > 60) return null;
  vm.spend(64);
  if (node.attrs.some((a) => plainName(a) === "nil" && a.value === "true")) return null;
  if (t.name === "System.Nullable`1") return readXml(vm, node, t.args[0], deep);
  if (simple(t)) return turned(vm, t.code === 2 ? String(/^\s*(?:true|1)\s*$/.test(innerText(node))) : innerText(node), t);
  if (t.code === 28) return innerText(node);
  const kids = node.kids.filter((k) => k.kind === "element");
  if (isMany(vm, t)) return gathered(vm, kids, t, null, deep);
  const made = vm.object(vm.activate(t, [])) ?? vm.box(vm.types.zero(t), t);
  for (const x of membersOf(vm, t)) {
    if (x.attribute) { const name = markName(vm, x.attribute, "AttributeName") ?? x.name, a = node.attrs.find((y) => plainName(y) === name); if (a) lateSet(vm, made, null, x.name, [turned(vm, x.type.code === 2 ? String(/true|1/.test(a.value)) : a.value, x.type)]); continue; }
    if (x.text) { lateSet(vm, made, null, x.name, [turned(vm, innerText(node), x.type)]); continue; }
    const name = markName(vm, x.flat ?? x.list, "ElementName") ?? x.name, found = kids.filter((k) => plainName(k) === name);
    if (!found.length) continue;
    const listed = isMany(vm, x.type), held = listed && !x.holder.n.f ? lateGet(vm, made, null, x.name) : null, value = listed ? gathered(vm, x.flat ? found : found[0].kids.filter((k) => k.kind === "element"), x.type, held, deep) : readXml(vm, found[0], x.type, deep + 1);
    if (value !== null && value !== held) lateSet(vm, made, null, x.name, [value]);
  }
  return made;
}
function gathered(vm, kids, t, into, deep) {
  const e = elemType(vm, t), items = kids.map((k) => { const v = readXml(vm, k, e, deep + 1); return e.value && v !== null ? vm.unbox(v, e) : v; });
  if (t.shape === "array") return vm.list(items, t);
  const made = into ?? vm.object(vm.activate(t, []));
  for (const v of items) vm.send(made, "Add", v);
  return made;
}
const textTo = (vm, to, text) => { if (to?.n?.stream || vm.is(to, vm.type("System.IO.Stream"))) { const data = utf8(text); vm.send(to, "Write", vm.bytes(data), 0, data.length); return; } const doc = vm.native(`${X}XmlDocument`, null, []); if (to?.n?.writing) { LIBRARY.get(`${X}XmlDocument`).m.LoadXml(vm, doc, text); LIBRARY.get(`${X}XmlDocument`).m.Save(vm, doc, to); return; } vm.send(to, "Write", text); };
const headed = (vm, to) => (to?.n?.stream ? "<?xml version=\"1.0\"?>" : "<?xml version=\"1.0\" encoding=\"utf-16\"?>");
const documentOf = (vm, from) => { const doc = vm.native(`${X}XmlDocument`, null, []); LIBRARY.get(`${X}XmlDocument`).m.Load(vm, doc, from); return doc; };
lib(`${S}XmlSerializer`, { m: {
  ".ctor": (vm, s, t, root) => { s.n = { type: t?.n ?? vm.types.basic(28), root: typeof root?.n?.first === "string" ? root.n.first : null }; },
  Serialize: (vm, s, to, v) => { const doc = vm.native(`${X}XmlDocument`, null, []), top = element(vm, doc, s.n.root ?? rootName(vm, s.n.type)); attributeSet(vm, top, "xmlns:xsi", `${WEB}-instance`); attributeSet(vm, top, "xmlns:xsd", WEB); writeXml(vm, doc, top, v, s.n.type); NODE.AppendChild(vm, doc, top); const keep = typed(vm, "System.IO.StringWriter", null); LIBRARY.get("System.IO.StringWriter").m[".ctor"]?.(vm, keep); LIBRARY.get(`${X}XmlDocument`).m.Save(vm, doc, keep); textTo(vm, to, `${headed(vm, to)}\r\n${vm.text(keep).replace(/^<\?xml[^>]*\?>\s*/, "")}`); },
  Deserialize: (vm, s, from) => { let doc; try { doc = documentOf(vm, from); } catch (error) { if (!error.value) throw error; throw vm.fault("System.InvalidOperationException", "There is an error in XML document (0, 0).", error.value); } return readXml(vm, the(LIBRARY.get(`${X}XmlDocument`).m.get_DocumentElement(vm, doc)), s.n.type); },
  CanDeserialize: () => true, FromTypes: (vm, list) => listOf(vm, Array.from(list.a, (t) => typed(vm, `${S}XmlSerializer`, { type: t.n, root: null })), `${S}XmlSerializer`),
} });
lib(`${S}XmlSerializerFactory`, { m: { CreateSerializer: (vm, f, t) => typed(vm, `${S}XmlSerializer`, { type: t.n, root: null }) } });
lib(`${S}XmlSerializerNamespaces`, { m: { ".ctor": (vm, o) => { o.n = {}; }, Add: () => undefined, get_Count: () => 0 } });

const MARK = "\0\x01\0\0\0\xff\xff\xff\xff\x01\0\0\0\0\0\0\0";
class Broken extends Error {}
class Packed {
  constructor(vm, b) { this.vm = vm; this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.at = 0; this.held = new Map(); this.libs = new Map(); this.kinds = new Map(); this.later = []; }
  byte() { if (this.at >= this.b.length) throw new Broken(); return this.b[this.at++]; }
  int() { const n = this.v.getInt32(this.at, true); this.at += 4; return n; }
  text() { let n = 0, shift = 0, b; do { b = this.byte(); n |= (b & 127) << shift; shift += 7; } while (b & 128); if (n < 0 || this.at + n > this.b.length) throw new Broken(); const out = fromUtf8(this.b.subarray(this.at, this.at + n)); this.at += n; return out; }
  primitive(kind) { const { vm, v } = this, at = this.at, move = (n, value) => { this.at += n; return value; }; switch (kind) { case 1: return this.byte(); case 2: return this.byte(); case 3: return move(1, this.b[at]); case 5: return LIBRARY.get("System.Decimal").m.Parse(vm, this.text()); case 6: return move(8, v.getFloat64(at, true)); case 7: return move(2, v.getInt16(at, true)); case 8: return this.int(); case 9: return move(8, v.getBigInt64(at, true)); case 10: return move(1, v.getInt8(at)); case 11: return move(4, v.getFloat32(at, true)); case 12: return move(8, new Period(v.getBigInt64(at, true))); case 13: return move(8, new Moment(v.getBigInt64(at, true) & 0x3fffffffffffffffn, Number(v.getBigUint64(at, true) >> 62n))); case 14: return move(2, v.getUint16(at, true)); case 15: return this.int(); case 16: return move(8, v.getBigInt64(at, true)); case 17: return null; case 18: return this.text(); default: throw new Broken(); } }
  kindType(kind) { const code = { 1: 2, 2: 5, 3: 3, 6: 13, 7: 6, 8: 8, 9: 10, 10: 4, 11: 12, 14: 7, 15: 9, 16: 11, 18: 14 }[kind]; return code ? this.vm.types.basic(code) : this.vm.type({ 5: "System.Decimal", 12: "System.TimeSpan", 13: "System.DateTime" }[kind] ?? "System.Object"); }
  shape() { const count = this.int(); if (count < 0 || count > 10000) throw new Broken(); return Array.from({ length: count }, () => this.text()); }
  kindsOf(count) { const kinds = Array.from({ length: count }, () => this.byte()); return kinds.map((k) => { switch (k) { case 0: case 7: return [k, this.byte()]; case 3: return [k, this.text()]; case 4: { const name = this.text(); this.int(); return [k, name]; } default: return [k, null]; } }); }
  members(id, kind) { const out = new Map(), { names, kinds } = kind; names.forEach((name, i) => { const k = kinds?.[i]; out.set(name, k?.[0] === 0 ? { v: this.primitive(k[1]), t: this.kindType(k[1]) } : { v: this.record() }); }); const held = { kind: kind.name, out }; this.held.set(id, held); return held; }
  many(count, one) { if (count < 0 || count > 5000000) throw new Broken(); this.vm.spend(count * 8); const out = []; while (out.length < count) { const v = one(); if (v?.skip) for (let i = 0; i < v.skip && out.length < count; i++) out.push(null); else out.push(v); } return out; }
  record() {
    const op = this.byte();
    switch (op) {
      case 0: this.at += 16; return this.record();
      case 12: { const id = this.int(); this.libs.set(id, this.text()); return this.record(); }
      case 1: { const id = this.int(), like = this.int(), kind = this.kinds.get(like); if (!kind) throw new Broken(); return this.members(id, kind); }
      case 2: case 3: case 4: case 5: { const id = this.int(), name = this.text(), names = this.shape(), kinds = op > 3 ? this.kindsOf(names.length) : null; if (op === 5 || op === 3) this.int(); const kind = { name, names, kinds }; this.kinds.set(id, kind); return this.members(id, kind); }
      case 6: { const id = this.int(), s = this.text(); this.held.set(id, s); return s; }
      case 7: { const id = this.int(), form = this.byte(), rank = this.int(), sizes = Array.from({ length: rank }, () => this.int()); if (form > 2) for (let i = 0; i < rank; i++) this.int(); const [[k, more]] = this.kindsOf(1), count = sizes.reduce((a, b) => a * b, 1), items = this.many(count, () => (k === 0 ? this.primitive(more) : this.record())), list = { items, elem: k === 0 ? this.kindType(more) : k === 1 ? this.vm.types.basic(14) : null, name: k === 3 || k === 4 ? more : null }; this.held.set(id, list); return list; }
      case 8: { const kind = this.byte(); return { v: this.primitive(kind), t: this.kindType(kind) }; }
      case 9: return { ref: this.int() };
      case 10: return null;
      case 11: return { end: true };
      case 13: return { skip: this.byte() };
      case 14: return { skip: this.int() };
      case 15: { const id = this.int(), count = this.int(), kind = this.byte(); if (kind === 2) { if (count < 0 || this.at + count > this.b.length) throw new Broken(); const data = this.vm.bytes(this.b.slice(this.at, this.at + count)); this.at += count; this.held.set(id, data); return data; } const list = { items: this.many(count, () => this.primitive(kind)), elem: this.kindType(kind) }; this.held.set(id, list); return list; }
      case 16: case 17: { const id = this.int(), count = this.int(), list = { items: this.many(count, () => this.record()), elem: this.vm.types.basic(op === 17 ? 14 : 28) }; this.held.set(id, list); return list; }
      default: throw new Broken();
    }
  }
  whole() { if (this.byte() !== 0) throw new Broken(); const top = this.int(); this.at += 12; for (;;) { const r = this.record(); if (r?.end) break; if (this.at >= this.b.length) break; } return this.built({ ref: top }); }
  built(x) {
    const { vm } = this;
    if (x === null || x === undefined || typeof x === "string" || x instanceof Arr || x instanceof Obj || x instanceof Box) return x ?? null;
    if (x.ref !== undefined) { const held = this.held.get(x.ref); return held === undefined ? null : this.built(held); }
    if (x.t) return x.t.value ? vm.box(x.v, x.t) : x.v;
    if (x.made !== undefined) return x.made;
    if (x.items) { const elem = x.elem ?? this.typed(x.name) ?? vm.types.basic(28), list = vm.types.makeArray(elem, x.items.length, vm.types.array(elem)); x.made = list; x.items.forEach((v, i) => { const one = v !== null && typeof v === "object" && !(v instanceof Moment) && !(v instanceof Period) && !(v instanceof Dec) ? this.built(v) : v; list.a[i] = elem.value && one instanceof Box ? one.v : one; }); return list; }
    const t = this.typed(x.kind), get = (name) => { const v = x.out.get(name); return v?.t ? v : v?.v; };
    if (!t) { x.made = null; return null; }
    if (/^System\.Collections\.(?:Generic\.List`1|ArrayList)$/.test(t.name)) { const made = new Obj(t, []); x.made = made; const items = this.built(get("_items")), size = Number(x.out.get("_size")?.v ?? items?.a.length ?? 0); made.n = { items: items ? Array.from(items.a).slice(0, size) : [] }; return made; }
    if (/^System\.Collections\.(?:Generic\.Dictionary`2|Hashtable)$/.test(t.name)) { const made = vm.native(t.name, null, [], t.args); x.made = made; const pairs = this.built(get("KeyValuePairs")), keys = this.built(get("Keys")), values = this.built(get("Values")); if (keys && values) keys.a.forEach((k, i) => { if (k !== null) vm.send(made, "set_Item", k, values.a[i]); }); else for (const p of pairs?.a ?? []) if (p?.key !== undefined) vm.send(made, "set_Item", p.key, p.value); return made; }
    if (t.enum) return (x.made = vm.box(Number(x.out.get("value__")?.v ?? 0), t));
    if (!t.row) { const made = new Obj(t, []); made.n = {}; x.made = made; return made; }
    const made = t.value ? vm.box(vm.types.zero(t), t) : vm.types.make(t); x.made = made;
    const into = made instanceof Box ? made.v : made;
    for (let at = t; at?.row; at = vm.types.base(at)) { vm.types.layout(at); for (const f of at.own) { if (f.still) continue; const held = x.out.get(f.name) ?? x.out.get(`${at.short}+${f.name}`); if (!held) continue; const v = held.t ? vm.box(held.v, held.t) : this.built(held.v); into.f[f.slot] = f.type.value ? (v instanceof Box ? v.v : vm.types.zero(f.type)) : v; } }
    const done = vm.managed(made, "OnDeserialization", 1); if (done) vm.invoke(done, [made, null]);
    return made;
  }
  typed(name) { if (!name) return null; if (/\[\]$/.test(name)) { const e = this.typed(name.slice(0, -2)); return e && this.vm.types.array(e); } const found = vm_find(this.vm, name.replace(/, (?:mscorlib|System[\w.]*), Version=[^\]]*/g, "")); return found; }
}
const vm_find = (vm, name) => { try { return vm.look(vm.type("System.Type"), "GetType")(vm, name, 0)?.n ?? null; } catch (error) { if (!error.value) throw error; return null; } };
const kept = (vm) => (vm.packed ??= []);
const packedBytes = (vm, v) => { const list = kept(vm); list.push(v); const mark = `${MARK}\x0c\x02\0\0\0`, tail = `#kept:${list.length - 1}#`; return Uint8Array.from(`${mark}${tail}\x0b`, (c) => c.charCodeAt(0)); };
const twinOf = (vm, v, seen = new Map()) => {
  if (v === null || typeof v !== "object" || seen.has(v)) return seen.get(v) ?? v;
  vm.spend(32);
  if (v instanceof Box) { const made = new Box(v.t, v.v instanceof Val ? v.v.clone() : v.v); seen.set(v, made); return made; }
  if (v instanceof Arr) { const made = new Arr(v.t, v.a.slice(), v.sizes); seen.set(v, made); if (!v.a.BYTES_PER_ELEMENT) made.a.forEach((x, i) => { made.a[i] = twinOf(vm, x, seen); }); return made; }
  if (v instanceof Obj && v.t.row) { const made = new Obj(v.t, []); seen.set(v, made); made.n = v.n?.items ? { ...v.n, items: v.n.items.map((x) => twinOf(vm, x, seen)) } : v.n; made.f = v.f.map((x, i) => { const f = v.t.layout?.[i]; return f?.flags & 128 ? vm.types.zero(f.type) : twinOf(vm, x, seen); }); return made; }
  if (v instanceof Obj && v.n?.items) { const made = new Obj(v.t, []); seen.set(v, made); made.n = { ...v.n, items: v.n.items.map((x) => twinOf(vm, x, seen)) }; return made; }
  if (v instanceof Obj && v.n?.map) { const made = new Obj(v.t, []); seen.set(v, made); made.n = { ...v.n, map: new Map([...v.n.map].map(([k, p]) => [k, p.map((x) => twinOf(vm, x, seen))])) }; return made; }
  return v;
};
const FORMATTER = {
  ".ctor": (vm, f) => { f.n = {}; }, Serialize: (vm, f, to, v) => { if (v === null) throw vm.fault("System.ArgumentNullException", "Object cannot be null.\r\nParameter name: graph"); const data = packedBytes(vm, twinOf(vm, v)); vm.send(to, "Write", vm.bytes(data), 0, data.length); },
  Deserialize: (vm, f, from) => { const data = restOf(vm, from), text = String.fromCharCode(...data.subarray(0, 64)), held = /#kept:(\d+)#/.exec(text); if (held && text.startsWith(MARK)) return twinOf(vm, kept(vm)[Number(held[1])] ?? null); if (!data.length) throw vm.fault("System.Runtime.Serialization.SerializationException", "Attempting to deserialize an empty stream."); try { return new Packed(vm, data).whole(); } catch (error) { if (!(error instanceof Broken) && !(error instanceof RangeError)) throw error; throw vm.fault("System.Runtime.Serialization.SerializationException", "The input stream is not a valid binary format."); } },
  set_Binder: () => undefined, get_Binder: () => null, set_AssemblyFormat: () => undefined, set_TypeFormat: () => undefined, set_FilterLevel: () => undefined, set_Context: () => undefined, set_SurrogateSelector: () => undefined,
};
lib("System.Runtime.Serialization.Formatters.Binary.BinaryFormatter", { faces: ["System.Runtime.Serialization.IFormatter"], m: FORMATTER });
lib("System.Runtime.Serialization.SerializationException", { base: "System.SystemException" });
export const unpackObject = (vm, data) => { try { return new Packed(vm, data).whole(); } catch (error) { if (!(error instanceof Broken) && !(error instanceof RangeError)) throw error; return null; } };

const Q = "System.Security.Cryptography.";
const RSA = LIBRARY.get(`${Q}RSA`).m, rsaKeep = { Encrypt: RSA.Encrypt, Decrypt: RSA.Decrypt };
lib(`${Q}RSA`, { m: { Encrypt: (vm, r, a, ...more) => { const out = rsaKeep.Encrypt(vm, r, a, ...more), bytes = out instanceof Arr ? out.a : out; if (!r.n.d) (vm.locked ??= new Map()).set(String.fromCharCode(...bytes.subarray(0, 24)), a.a.slice()); return out; }, Decrypt: (vm, r, a, ...more) => { const own = r.n.mod === null || r.n.mod === undefined ? vm.locked?.get(String.fromCharCode(...a.a.subarray(0, 24))) : null; return own ? vm.bytes(own.slice()) : rsaKeep.Decrypt(vm, r, a, ...more); } } });

const O = "System.Reflection.";
const marksOn = (vm, o, t = null) => vm.fallback.attributes(vm, o, t);
const defined = (vm, o, t) => marksOn(vm, o, t?.n ?? null).length > 0;
const dataOf = (vm, o) => { const { mod, token } = whereMarked(o); return mod ? mod.md.find(12, "parent", token).map((row) => { const owner = vm.attributeOwner(mod, row); return owner ? typed(vm, `${O}CustomAttributeData`, { t: owner, on: o }) : null; }).filter(Boolean) : []; };
const whereMarked = ({ n }) => { if (n?.mod !== undefined && !n.row) return { mod: n.mod, token: 0x20000001 }; if (n?.row) return { mod: n.mod, token: n.row.id | 0x2000000 }; if (n?.m?.row) return { mod: n.m.mod, token: n.m.row.id | 0x6000000 }; if (n?.f?.row) return { mod: n.f.t.mod, token: n.f.row.id | 0x4000000 }; if (n?.propRow) return { mod: n.propMod, token: n.propRow | 0x17000000 }; return {}; };
const argument = (vm, v) => { const made = typed(vm, `${O}CustomAttributeTypedArgument`, { v }); return made; };
const DATA = { get_AttributeType: (vm, d) => vm.typeObject(d.n.t), get_Constructor: (vm, d) => vm.native(`${O}ConstructorInfo`, { t: d.n.t, name: ".ctor", params: [] }), get_ConstructorArguments: (vm, d) => { const first = d.n.t.row ? null : marksOn(vm, d.n.on, d.n.t)[0]?.n?.first ?? null; return vm.collection("System.Collections.ObjectModel.ReadOnlyCollection`1", [vm.type(`${O}CustomAttributeTypedArgument`)], first === null ? [] : [argument(vm, first)]); }, get_NamedArguments: (vm) => vm.collection("System.Collections.ObjectModel.ReadOnlyCollection`1", [vm.type(`${O}CustomAttributeNamedArgument`)], []), ToString: (vm, d) => `[${d.n.t.name}()]` };
const dataList = (vm, o) => vm.collection("System.Collections.Generic.List`1", [vm.type(`${O}CustomAttributeData`)], dataOf(vm, o));
lib(`${O}CustomAttributeData`, { m: { ...DATA, GetCustomAttributes: dataList } });
lib(`${O}CustomAttributeTypedArgument`, { m: { get_Value: (vm, a) => a.n.v, get_ArgumentType: (vm, a) => vm.typeObject(vm.typeOf(a.n.v) ?? vm.types.basic(28)) } });
const marked = { IsDefined: (vm, o, t) => defined(vm, o, t), GetCustomAttributesData: dataList, get_CustomAttributes: dataList, get_DeclaringType: (vm, o) => { const t = o.n.m?.t ?? o.n.f?.t ?? (o.n.row ? null : o.n.t); return t ? vm.typeObject(t) : null; }, get_ReflectedType: (vm, o) => marked.get_DeclaringType(vm, o), get_MemberType: (vm, o) => ({ ConstructorInfo: 1, FieldInfo: 4, MethodInfo: 8, PropertyInfo: 16, RuntimeType: 32 })[o.t.short] ?? 8, get_Module: (vm, o) => { const mod = o.n.m?.mod ?? o.n.f?.t.mod ?? o.n.t?.mod ?? null; return vm.look(vm.type("System.Type"), "get_Module")(vm, vm.typeObject(o.n.m?.t ?? o.n.f?.t ?? o.n.t ?? (mod ? mod.def(1) : vm.types.basic(28)))); }, get_MetadataToken: (vm, o) => (o.n.m?.row ? o.n.m.row.id | 0x6000000 : o.n.f?.row ? o.n.f.row.id | 0x4000000 : 0), GetCustomAttributes: (vm, o, ...a) => vm.list(marksOn(vm, o, a[0]?.n ?? null)) };
const member = LIBRARY.get(`${O}MemberInfo`).m;
for (const [name, work] of Object.entries(marked)) member[name] ??= work;
lib("System.Type", { m: { get_DeclaringType: (vm, o) => { const at = o.n.name.lastIndexOf("+"); if (at < 0 || !o.n.row) return null; const outer = o.n.mod.md.find(41, "inner", o.n.row.id)[0]?.outer; return outer ? vm.typeObject(o.n.mod.def(outer)) : null; }, get_MemberType: (vm, o) => (/\+/.test(o.n.name) ? 128 : 32), IsDefined: marked.IsDefined, GetCustomAttributesData: dataList } });
lib(`${O}PropertyInfo`, { m: { op_Inequality: (vm, a, b) => a !== b, op_Equality: (vm, a, b) => a === b } }); lib(`${O}FieldInfo`, { m: { op_Inequality: (vm, a, b) => a !== b, op_Equality: (vm, a, b) => a === b } });
enumOf(`${O}MemberTypes`, { Constructor: 1, Event: 2, Field: 4, Method: 8, Property: 16, TypeInfo: 32, Custom: 64, NestedType: 128, All: 191 }, { flags: true });

const Y = "System.Dynamic.ExpandoObject", FREE = LIBRARY.get("System.Collections.Generic.Dictionary`2").m;
const pairs = (vm) => ["System.String", "System.Object"].map((n) => vm.type(n));
lib(Y, { faces: ["System.Collections.Generic.IDictionary`2<System.String,System.Object>", "System.Collections.Generic.ICollection`1<System.Collections.Generic.KeyValuePair`2<System.String,System.Object>>", "System.Collections.Generic.IEnumerable`1<System.Collections.Generic.KeyValuePair`2<System.String,System.Object>>", "System.Collections.IEnumerable"], m: { ...FREE, ".ctor": (vm, o) => { const inner = vm.native("System.Collections.Generic.Dictionary`2", null, [], pairs(vm)); o.n = inner.n; o.n.free = true; } } });
