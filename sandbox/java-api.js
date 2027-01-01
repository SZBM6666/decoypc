import { bitsDouble, bitsFloat, doubleBits, floatBits, JArray, JObject } from "./phone-vm.js";
import { box, decode, define, encode, format, hash, init, items, KINDS, list, make, newBuffer, readAll, same, show, showAs, unsigned, unwrap, wrapFor } from "./phone-java.js";
import { inflatePartial } from "../core/formats/inflate.js";
import { JAVA_KINDS, stream } from "./java-library.js";
import { sealed } from "./java-collections.js";
import { inverse, isPrime, power } from "./rsa.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const T = (name) => J(`time/${name}`);
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));
const nothing = () => {};
const itself = (s) => s;
const isRef = (value) => (value === 0 || value === undefined ? null : value);
const isMore = (value) => value === true || value === 1;
const run = (vm, fn, name, ...args) => { if (!fn) throw vm.error(J("lang/NullPointerException"), `Called ${name} of nothing`); return vm.invoke(fn, name, args); };
const big = (n) => make(J("math/BigInteger"), "big", n);
const math = (vm, text) => vm.error(J("lang/ArithmeticException"), text);
const size = (n) => (n < 0n ? -n : n);

const bitsIn = (n) => { let rest = n < 0n ? -n - 1n : n, count = 0; while (rest) { let word = Number(rest & 0xffffffffn); while (word) { word = (word & (word - 1)) >>> 0; count++; } rest >>= 32n; } return count; };
const lengthIn = (n) => { const rest = n < 0n ? -n - 1n : n; return rest === 0n ? 0 : rest.toString(2).length; };
const gcd = (x, y) => { [x, y] = [size(x), size(y)]; while (y) [x, y] = [y, x % y]; return x; };
const divided = (action) => (s, a, vm) => { if (a[0].n === 0n) throw math(vm, "BigInteger divide by zero"); vm.charge(50); return action(s.n, a[0].n); };
const bytesOf = (n) => { const count = (lengthIn(n) >> 3) + 1, hex = BigInt.asUintN(count * 8, n).toString(16).padStart(count * 2, "0"); return Uint8Array.from({ length: count }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)); };
const small = (vm, n, bits, name) => { if (BigInt.asIntN(bits, n) !== n) throw math(vm, `BigInteger out of ${name} range`); return bits > 32 ? n : Number(n); };
const BIG = {
  pow: (s, a, vm) => { if (a[0] < 0) throw math(vm, "Negative exponent"); if (lengthIn(s.n) * a[0] > 4e6) return big(0n); return big(s.n ** BigInt(a[0])); }, negate: (s) => big(-s.n), abs: (s) => big(size(s.n)), divide: divided((x, y) => big(x / y)), remainder: divided((x, y) => big(x % y)), divideAndRemainder: divided((x, y) => new JArray("[Ljava/math/BigInteger;", [big(x / y), big(x % y)])),
  modInverse: (s, a, vm) => { const found = a[0].n > 0n ? inverse(s.n, a[0].n) : null; if (found === null) throw math(vm, a[0].n > 0n ? "BigInteger not invertible." : "BigInteger: modulus not positive"); return big(found); }, gcd: (s, a) => big(gcd(s.n, a[0].n)), bitCount: (s) => bitsIn(s.n), bitLength: (s) => lengthIn(s.n), getLowestSetBit: (s) => (s.n === 0n ? -1 : lengthIn(s.n & -s.n) - 1),
  modPow: (s, a, vm) => { const modulus = a[1].n; if (modulus <= 0n) throw math(vm, "BigInteger: modulus not positive"); let base = s.n, exponent = a[0].n; if (exponent < 0n) { base = inverse(base, modulus); if (base === null) throw math(vm, "BigInteger not invertible."); exponent = -exponent; } if (lengthIn(modulus) > 9000) return big(0n); vm.charge(lengthIn(modulus) * lengthIn(exponent) / 20); return big(power(base, exponent, modulus)); },
  isProbablePrime: (s, a, vm) => { vm.charge(3000); return isPrime(s.n); }, nextProbablePrime: (s, a, vm) => { let next = s.n + 1n; for (let i = 0; i < 20000 && !isPrime(next); i++, next++) vm.charge(200); return big(next); }, testBit: (s, a) => ((s.n >> BigInt(a[0])) & 1n) === 1n, setBit: (s, a) => big(s.n | (1n << BigInt(a[0]))), clearBit: (s, a) => big(s.n & ~(1n << BigInt(a[0]))), flipBit: (s, a) => big(s.n ^ (1n << BigInt(a[0]))),
  and: (s, a) => big(s.n & a[0].n), or: (s, a) => big(s.n | a[0].n), xor: (s, a) => big(s.n ^ a[0].n), not: (s) => big(~s.n), andNot: (s, a) => big(s.n & ~a[0].n), shiftLeft: (s, a) => big(a[0] < 0 ? s.n >> BigInt(-a[0]) : a[0] > 4e6 ? 0n : s.n << BigInt(a[0])), shiftRight: (s, a) => big(a[0] < 0 ? s.n << BigInt(-a[0]) : s.n >> BigInt(a[0])), min: (s, a) => (s.n <= a[0].n ? s : a[0]), max: (s, a) => (s.n >= a[0].n ? s : a[0]),
  toByteArray: (s, a, vm) => vm.bytes(bytesOf(s.n)), byteValue: (s) => Number(BigInt.asIntN(8, s.n)), shortValue: (s) => Number(BigInt.asIntN(16, s.n)), doubleValue: (s) => Number(s.n), floatValue: (s) => Math.fround(Number(s.n)), hashCode: (s, a, vm) => hash(vm, s), intValueExact: (s, a, vm) => small(vm, s.n, 32, "int"), longValueExact: (s, a, vm) => small(vm, s.n, 64, "long"), shortValueExact: (s, a, vm) => small(vm, s.n, 16, "short"), byteValueExact: (s, a, vm) => small(vm, s.n, 8, "byte"),
  sqrt: (s, a, vm) => { if (s.n < 0n) throw math(vm, "Negative BigInteger"); if (s.n < 2n) return s; let x = 1n << BigInt((lengthIn(s.n) + 1) >> 1); for (;;) { const y = (x + s.n / x) >> 1n; if (y >= x) return big(x); x = y; } }, equals: (s, a) => a[0]?.kind === "big" && a[0].n === s.n,
};

const LETTER = new Map([["I", ["IntBuffer", Int32Array]], ["J", ["LongBuffer", BigInt64Array]], ["S", ["ShortBuffer", Int16Array]], ["C", ["CharBuffer", Uint16Array]], ["F", ["FloatBuffer", Float32Array]], ["D", ["DoubleBuffer", Float64Array]]]);
const under = (vm) => vm.error(J("nio/BufferUnderflowException"));
const over = (vm) => vm.error(J("nio/BufferOverflowException"));
const locked = (vm) => vm.error(J("nio/ReadOnlyBufferException"));
const cells = (letter, given) => make(J(`nio/${LETTER.get(letter)[0]}`), "cells", { letter, at: 0, limit: given.count, mark: -1, sealed: false, array: null, from: 0, ...given });
const cellsOf = (letter, array, from = 0, count = array.data.length) => cells(letter, { array, from, count, load: (i) => array.data[from + i], store: (i, value) => { array.data[from + i] = value; } });
const letters = (text) => cells("C", { count: text.length, sealed: true, load: (i) => text.charCodeAt(i), store: nothing });
const bytesView = (letter, step, read, write) => (s) => { const { data, at, limit, little } = s.n, view = new DataView(data.buffer, data.byteOffset + at, limit - at); return cells(letter, { count: Math.floor((limit - at) / step), sealed: Boolean(s.n.sealed), little, load: (i) => view[read](i * step, little), store: (i, value) => view[write](i * step, value, little) }); };
const textOf = (s, from = s.n.at, to = s.n.limit) => { let text = ""; for (let i = from; i < to; i++) text += String.fromCharCode(s.n.load(i)); return text; };
const letterArray = (text) => { const out = new Uint16Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return new JArray("[C", out); };
const moved = (s, change) => { Object.assign(s.n, change); return s; };
const SPOTS = {
  position: (s, a, vm) => { if (!a.length) return s.n.at; if (a[0] < 0 || a[0] > s.n.limit) throw vm.error(J("lang/IllegalArgumentException"), `newPosition > limit: (${a[0]} > ${s.n.limit})`); return moved(s, { at: a[0], mark: s.n.mark > a[0] ? -1 : s.n.mark ?? -1 }); }, limit: (s, a) => (a.length ? moved(s, { limit: a[0], at: Math.min(s.n.at, a[0]) }) : s.n.limit), remaining: (s) => s.n.limit - s.n.at, hasRemaining: (s) => s.n.at < s.n.limit,
  flip: (s) => moved(s, { limit: s.n.at, at: 0, mark: -1 }), rewind: (s) => moved(s, { at: 0, mark: -1 }), mark: (s) => moved(s, { mark: s.n.at }), reset: (s, a, vm) => { if (!((s.n.mark ?? -1) >= 0)) throw vm.error(J("nio/InvalidMarkException")); return moved(s, { at: s.n.mark }); }, isReadOnly: (s) => Boolean(s.n.sealed), isDirect: (s) => Boolean(s.n.direct),
};
const CELLS = {
  ...SPOTS, capacity: (s) => s.n.count, clear: (s) => moved(s, { at: 0, limit: s.n.count, mark: -1 }), hasArray: (s) => Boolean(s.n.array) && !s.n.sealed, arrayOffset: (s) => s.n.from, array: (s, a, vm) => { if (s.n.sealed) throw locked(vm); if (!s.n.array) throw vm.error(J("lang/UnsupportedOperationException")); return s.n.array; }, order: (s) => make(J("nio/ByteOrder"), "order", s.n.little === false ? "big" : "little"),
  get: (s, a, vm) => {
    const { n } = s;
    if (!a.length) { if (n.at >= n.limit) throw under(vm); return n.load(n.at++); }
    if (typeof a[0] === "number") { if (a[0] < 0 || a[0] >= n.limit) throw vm.error(J("lang/IndexOutOfBoundsException")); if (a.length === 1) return n.load(a[0]); const [from, target, start = 0, count = target.data.length] = a; for (let i = 0; i < count; i++) target.data[start + i] = n.load(from + i); return s; }
    const [target, start = 0, count = target.data.length] = a;
    if (count > n.limit - n.at) throw under(vm);
    for (let i = 0; i < count; i++) target.data[start + i] = n.load(n.at++);
    vm.charge(count);
    return s;
  },
  put: (s, a, vm) => {
    const { n } = s;
    if (n.sealed) throw locked(vm);
    const [first] = a;
    if (typeof first === "string" || first instanceof JArray || first?.kind === "cells") {
      const values = typeof first === "string" ? letterArray(first.slice(a[1] ?? 0, a[2])).data : first instanceof JArray ? first.data.subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined) : Array.from({ length: first.n.limit - first.n.at }, () => first.n.load(first.n.at++));
      if (values.length > n.limit - n.at) throw over(vm);
      for (const value of values) n.store(n.at++, value);
      vm.charge(values.length);
      return s;
    }
    if (a.length > 1) { if (first < 0 || first >= n.limit) throw vm.error(J("lang/IndexOutOfBoundsException")); n.store(first, a[1]); return s; }
    if (n.at >= n.limit) throw over(vm);
    n.store(n.at++, first);
    return s;
  },
  compact: (s, a, vm) => { const { n } = s; if (n.sealed) throw locked(vm); const rest = n.limit - n.at; for (let i = 0; i < rest; i++) n.store(i, n.load(n.at + i)); return moved(s, { at: rest, limit: n.count, mark: -1 }); }, duplicate: (s) => make(s.type, "cells", { ...s.n }), asReadOnlyBuffer: (s) => make(s.type, "cells", { ...s.n, sealed: true }),
  slice: (s, a) => { const { n } = s, from = a.length ? a[0] : n.at, count = a.length ? a[1] : n.limit - n.at; return cells(n.letter, { count, sealed: n.sealed, little: n.little, array: n.array, from: n.from + from, load: (i) => n.load(from + i), store: (i, value) => n.store(from + i, value) }); },
  length: (s) => s.n.limit - s.n.at, charAt: (s, a, vm) => { if (a[0] < 0 || a[0] >= s.n.limit - s.n.at) throw vm.error(J("lang/IndexOutOfBoundsException")); return s.n.load(s.n.at + a[0]); }, isEmpty: (s) => s.n.at >= s.n.limit, subSequence: (s, a) => make(s.type, "cells", { ...s.n, at: s.n.at + a[0], limit: s.n.at + a[1], mark: -1 }), chars: (s) => stream(Array.from(textOf(s), (one) => one.charCodeAt(0)), "I"),
  append: (s, a, vm) => CELLS.put(s, typeof a[0] === "number" ? a : [show(vm, a[0]).slice(a[1] ?? 0, a[2])], vm), read: (s, a, vm) => { const count = Math.min(s.n.limit - s.n.at, a[0].n.limit - a[0].n.at); if (s.n.at >= s.n.limit) return -1; for (let i = 0; i < count; i++) a[0].n.store(a[0].n.at++, s.n.load(s.n.at++)); return count; },
  toString: (s) => (s.n.letter === "C" ? textOf(s) : `java.nio.Heap${LETTER.get(s.n.letter)[0]}[pos=${s.n.at} lim=${s.n.limit} cap=${s.n.count}]`), equals: (s, a) => a[0]?.kind === "cells" && a[0].n.letter === s.n.letter && s.n.limit - s.n.at === a[0].n.limit - a[0].n.at && Array.from({ length: s.n.limit - s.n.at }, (_, i) => s.n.load(s.n.at + i) === a[0].n.load(a[0].n.at + i)).every(Boolean), compareTo: (s, a) => { const [x, y] = [textOf(s), textOf(a[0])]; return x < y ? -1 : x > y ? 1 : 0; }, hashCode: (s) => { let h = 1; for (let i = s.n.limit - 1; i >= s.n.at; i--) h = (Math.imul(31, h) + Number(s.n.load(i))) | 0; return h; },
};
const BYTES = {
  ...SPOTS, clear: (s) => moved(s, { at: 0, limit: s.n.data.length, mark: -1 }), compact: (s) => { const { data, at, limit } = s.n; data.copyWithin(0, at, limit); return moved(s, { at: limit - at, limit: data.length, mark: -1 }); }, toString: (s) => `java.nio.${s.n.direct ? "Direct" : "Heap"}ByteBuffer[pos=${s.n.at} lim=${s.n.limit} cap=${s.n.data.length}]`,
  equals: (s, a) => { const [x, y] = [s.n, a[0]?.n]; if (a[0]?.kind !== "buffer" || x.limit - x.at !== y.limit - y.at) return false; for (let i = 0; i < x.limit - x.at; i++) if ((x.data[x.at + i] & 255) !== (y.data[y.at + i] & 255)) return false; return true; }, hashCode: (s) => { let h = 1; for (let i = s.n.limit - 1; i >= s.n.at; i--) h = (Math.imul(31, h) + ((s.n.data[i] << 24) >> 24)) | 0; return h; }, compareTo: (s, a) => { const [x, y] = [s.n, a[0].n], count = Math.min(x.limit - x.at, y.limit - y.at); for (let i = 0; i < count; i++) { const side = ((x.data[x.at + i] << 24) >> 24) - ((y.data[y.at + i] << 24) >> 24); if (side) return side; } return x.limit - x.at - (y.limit - y.at); },
  mismatch: (s, a) => { const [x, y] = [s.n, a[0].n], count = Math.min(x.limit - x.at, y.limit - y.at); for (let i = 0; i < count; i++) if (x.data[x.at + i] !== y.data[y.at + i]) return i; return x.limit - x.at === y.limit - y.at ? -1 : count; }, asReadOnlyBuffer: (s) => make(s.type, "buffer", { ...s.n, sealed: true }), slice: (s, a) => { const from = a.length ? a[0] : s.n.at, count = a.length ? a[1] : s.n.limit - s.n.at; return make(s.type, "buffer", { ...s.n, little: false, data: s.n.data.subarray(from, from + count), at: 0, limit: count, mark: -1 }); }, duplicate: (s) => make(s.type, "buffer", { ...s.n, little: false }),
  get: (s, a, vm) => {
    const { n } = s;
    if (!a.length) { if (n.at >= n.limit) throw under(vm); return (n.data[n.at++] << 24) >> 24; }
    if (typeof a[0] === "number" && a.length === 1) { if (a[0] < 0 || a[0] >= n.limit) throw vm.error(J("lang/IndexOutOfBoundsException")); return (n.data[a[0]] << 24) >> 24; }
    const jump = typeof a[0] === "number", [target, start = 0, count = target.data.length] = jump ? a.slice(1) : a, from = jump ? a[0] : n.at;
    if (count > n.limit - from) throw under(vm);
    vm.charge(count >> 2);
    unsigned(target).set(n.data.subarray(from, from + count), start);
    if (!jump) n.at += count;
    return s;
  },
  put: (s, a, vm) => {
    const { n } = s;
    if (n.sealed) throw locked(vm);
    if (typeof a[0] === "number" && a.length === 1) { if (n.at >= n.limit) throw over(vm); n.data[n.at++] = a[0]; return s; }
    if (typeof a[0] === "number" && typeof a[1] === "number") { if (a[0] < 0 || a[0] >= n.limit) throw vm.error(J("lang/IndexOutOfBoundsException")); [, n.data[a[0]]] = a; return s; }
    const jump = typeof a[0] === "number", given = jump ? a[1] : a[0], [start, count] = jump ? a.slice(2) : a.slice(1);
    if (!given) throw vm.error(J("lang/NullPointerException"));
    const part = given instanceof JArray ? unsigned(given).subarray(start ?? 0, count === undefined ? undefined : start + count) : given.n.data.subarray(given.n.at, given.n.limit), from = jump ? a[0] : n.at;
    if (part.length > n.limit - from) throw over(vm);
    vm.charge(part.length >> 2);
    n.data.set(part, from);
    if (!jump) n.at += part.length;
    if (given.kind === "buffer") given.n.at = given.n.limit;
    return s;
  },
  asIntBuffer: bytesView("I", 4, "getInt32", "setInt32"), asLongBuffer: bytesView("J", 8, "getBigInt64", "setBigInt64"), asShortBuffer: bytesView("S", 2, "getInt16", "setInt16"), asCharBuffer: bytesView("C", 2, "getUint16", "setUint16"), asFloatBuffer: bytesView("F", 4, "getFloat32", "setFloat32"), asDoubleBuffer: bytesView("D", 8, "getFloat64", "setFloat64"),
};

const nameOf = (vm, charset) => String(charset?.n ?? charset ?? "UTF-8").toLowerCase().replaceAll("_", "-");
const result = (kind, length = 0) => make(J("nio/charset/CoderResult"), "coderresult", { kind, length });
const limitOf = (name) => (/^us-ascii|^ascii/.test(name) ? 127 : /8859-1$|latin1/.test(name) ? 255 : 0x10ffff);
const encodeOne = (name, text) => (limitOf(name) < 256 ? Uint8Array.of(text.codePointAt(0) & 255) : encode(text, name));
const unitsIn = (bytes, at, name) => { if (limitOf(name) < 256) return 1; if (/^utf-16/.test(name)) return 2; const first = bytes[at]; return first < 128 ? 1 : first >= 0xc2 && first < 0xe0 ? 2 : first >= 0xe0 && first < 0xf0 ? 3 : first >= 0xf0 && first < 0xf5 ? 4 : 0; };
const isBroken = (vm, action) => action !== "REPLACE" && action !== "IGNORE";
const actionName = (value) => value?.n?.name ?? null;
const CODER = {
  onMalformedInput: (s, a) => { s.broken = actionName(a[0]); return s; }, onUnmappableCharacter: (s, a) => { s.foreign = actionName(a[0]); return s; }, reset: itself, charset: (s) => s.n, replaceWith: (s, a) => { [s.instead] = a; return s; }, flush: () => result("UNDERFLOW"), malformedInputAction: (s) => make(J("nio/charset/CodingErrorAction"), "enum", { name: s.broken ?? "REPORT", ordinal: 0 }), unmappableCharacterAction: (s) => make(J("nio/charset/CodingErrorAction"), "enum", { name: s.foreign ?? "REPORT", ordinal: 0 }), isAutoDetecting: () => false,
};
const encodeInto = (vm, s, input, output) => {
  const name = nameOf(vm, s.n), most = limitOf(name);
  while (input.n.at < input.n.limit) {
    let code = input.n.load(input.n.at), step = 1;
    if (code >= 0xd800 && code < 0xdc00 && input.n.at + 1 < input.n.limit) { const next = input.n.load(input.n.at + 1); if (next >= 0xdc00 && next < 0xe000) { code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000; step = 2; } }
    let bytes;
    if (code >= 0xd800 && code < 0xe000) { if (isBroken(vm, s.broken)) return result("MALFORMED", 1); bytes = s.broken === "IGNORE" ? new Uint8Array() : Uint8Array.of(63); }
    else if (code > most) { if (isBroken(vm, s.foreign)) return result("UNMAPPABLE", step); bytes = s.foreign === "IGNORE" ? new Uint8Array() : s.instead ? unsigned(s.instead) : Uint8Array.of(63); }
    else bytes = encodeOne(name, String.fromCodePoint(code));
    if (bytes.length > output.n.limit - output.n.at) return result("OVERFLOW");
    output.n.data.set(bytes, output.n.at);
    output.n.at += bytes.length;
    input.n.at += step;
  }
  vm.charge(output.n.at);
  return result("UNDERFLOW");
};
const decodeInto = (vm, s, input, output, ends) => {
  const name = nameOf(vm, s.n), most = limitOf(name);
  while (input.n.at < input.n.limit) {
    const { data, at } = input.n;
    let count = unitsIn(data, at, name), text;
    const short = count > input.n.limit - at, tail = !short && count > 1 && !/^utf-16/.test(name) && !data.subarray(at + 1, at + count).every((byte) => (byte & 0xc0) === 0x80);
    if (short && !ends) return result("UNDERFLOW");
    if (!count || short || tail || most === 127 && data[at] > 127) { if (isBroken(vm, s.broken)) return result("MALFORMED", 1); count = 1; text = s.broken === "IGNORE" ? "" : s.instead ?? "\ufffd"; }
    else text = decode(data.subarray(at, at + count), name);
    if (text.length > output.n.limit - output.n.at) return result("OVERFLOW");
    for (let i = 0; i < text.length; i++) output.n.store(output.n.at++, text.charCodeAt(i));
    input.n.at += count;
  }
  vm.charge(output.n.at);
  return result("UNDERFLOW");
};
const failFor = (vm, one) => { if (one.n.kind === "MALFORMED") return vm.error(J("nio/charset/MalformedInputException"), `Input length = ${one.n.length}`); if (one.n.kind === "UNMAPPABLE") return vm.error(J("nio/charset/UnmappableCharacterException"), `Input length = ${one.n.length}`); return one.n.kind === "OVERFLOW" ? over(vm) : under(vm); };
const coderResult = {
  isUnderflow: (s) => s.n.kind === "UNDERFLOW", isOverflow: (s) => s.n.kind === "OVERFLOW", isError: (s) => s.n.length > 0, isMalformed: (s) => s.n.kind === "MALFORMED", isUnmappable: (s) => s.n.kind === "UNMAPPABLE", length: (s) => s.n.length, toString: (s) => (s.n.length ? `${s.n.kind}[${s.n.length}]` : s.n.kind), throwException: (s, a, vm) => { throw failFor(vm, s); },
};
const asCells = (vm, value) => (value?.kind === "cells" ? value : letters(show(vm, value)));

const char = (code) => String.fromCodePoint(Math.max(0, Math.min(code, 0x10ffff)));
const TYPES = [["Lu", 1], ["Ll", 2], ["Lt", 3], ["Lm", 4], ["Lo", 5], ["Mn", 6], ["Me", 7], ["Mc", 8], ["Nd", 9], ["Nl", 10], ["No", 11], ["Zs", 12], ["Zl", 13], ["Zp", 14], ["Cc", 15], ["Cf", 16], ["Co", 18], ["Cs", 19], ["Pd", 20], ["Ps", 21], ["Pe", 22], ["Pc", 23], ["Po", 24], ["Sm", 25], ["Sc", 26], ["Sk", 27], ["So", 28], ["Pi", 29], ["Pf", 30]].map(([name, code]) => [new RegExp(`\\p{${name}}`, "u"), code]);
const typeOf = (code) => { const one = char(code); return TYPES.find(([test]) => test.test(one))?.[1] ?? 0; };
const spanOf = (vm, a) => (a[0] instanceof JArray ? String.fromCharCode(...a[0].data.subarray(a[1], a[1] + a[2])) : show(vm, a[0]).slice(a[1], a[2]));
const CHARACTER = {
  highSurrogate: (s, a) => (a[0] >>> 10) + 0xd7c0, lowSurrogate: (s, a) => (a[0] & 0x3ff) + 0xdc00, isBmpCodePoint: (s, a) => a[0] >>> 16 === 0, isSupplementaryCodePoint: (s, a) => a[0] >= 0x10000 && a[0] < 0x110000, isValidCodePoint: (s, a) => a[0] >= 0 && a[0] < 0x110000, isSurrogatePair: (s, a) => a[0] >= 0xd800 && a[0] < 0xdc00 && a[1] >= 0xdc00 && a[1] < 0xe000, isSurrogate: (s, a) => a[0] >= 0xd800 && a[0] < 0xe000, isHighSurrogate: (s, a) => a[0] >= 0xd800 && a[0] < 0xdc00, isLowSurrogate: (s, a) => a[0] >= 0xdc00 && a[0] < 0xe000,
  toCodePoint: (s, a) => ((a[0] - 0xd800) << 10) + (a[1] - 0xdc00) + 0x10000, charCount: (s, a) => (a[0] >= 0x10000 ? 2 : 1), toTitleCase: (s, a) => { const up = char(a[0]).toUpperCase(); return up.length === 1 || a[0] > 0xffff ? up.codePointAt(0) : a[0]; }, isTitleCase: (s, a) => typeOf(a[0]) === 3, getType: (s, a) => typeOf(a[0]), codePointCount: (s, a, vm) => Array.from(spanOf(vm, a)).length,
  offsetByCodePoints: (s, a, vm) => { const text = a.length > 3 ? String.fromCharCode(...a[0].data) : show(vm, a[0]), by = a.at(-1); let at = a.at(-2); for (let i = 0; i < Math.abs(by); i++) { if (by > 0) at += text.codePointAt(at) > 0xffff ? 2 : 1; else at -= at > 1 && text.codePointAt(at - 2) > 0xffff ? 2 : 1; } if (at < 0 || at > text.length) throw vm.error(J("lang/IndexOutOfBoundsException")); return at; },
  codePointAt: (s, a, vm) => (a[0] instanceof JArray ? String.fromCharCode(...a[0].data) : show(vm, a[0])).codePointAt(a[1]) ?? 0, codePointBefore: (s, a, vm) => { const text = a[0] instanceof JArray ? String.fromCharCode(...a[0].data) : show(vm, a[0]), before = a[1] > 1 ? text.codePointAt(a[1] - 2) : 0; return before > 0xffff ? before : text.charCodeAt(a[1] - 1); },
  toChars: (s, a) => { const text = char(a[0]); if (a.length < 3) return letterArray(text); a[1].data.set(letterArray(text).data, a[2]); return text.length; }, getDirectionality: (s, a) => { const one = char(a[0]); return /[\u0590-\u05ff]/.test(one) ? 1 : /[\u0600-\u07bf]/.test(one) ? 2 : /\p{L}/u.test(one) ? 0 : /\d/.test(one) ? 3 : /[\r\n]/.test(one) ? 10 : /\s/.test(one) ? 12 : 13; }, isMirrored: (s, a) => /[()<>[\]{}«»‹›]/.test(char(a[0])), isIdentifierIgnorable: (s, a) => a[0] <= 8 || a[0] >= 14 && a[0] <= 27 || a[0] >= 127 && a[0] <= 159 || typeOf(a[0]) === 16,
  getNumericValue: (s, a) => { const one = char(a[0]); if (/[0-9]/.test(one)) return a[0] - 48; if (/[a-z]/i.test(one)) return parseInt(one, 36); return /\p{Nd}/u.test(one) ? a[0] & 15 : typeOf(a[0]) === 10 || typeOf(a[0]) === 11 ? -2 : -1; }, isISOControl: (s, a) => a[0] <= 159 && (a[0] >= 127 || a[0] <= 31), isMathematicalSymbol: (s, a) => typeOf(a[0]) === 25, isEmoji: (s, a) => /\p{Emoji}/u.test(char(a[0])), isIdeographic: (s, a) => /\p{Ideographic}/u.test(char(a[0])), compare: (s, a) => a[0] - a[1],
};

const isFloat = (ref) => ref?.parameters?.[0] === "F";
const nextTo = (value, by, float) => {
  if (Number.isNaN(value) || value === by * Infinity) return value;
  if (value === 0) return by * (float ? 1.401298464324817e-45 : 5e-324);
  if (float) return bitsFloat(floatBits(value) + (value > 0 === by > 0 ? 1 : -1));
  return bitsDouble(doubleBits(value) + (value > 0 === by > 0 ? 1n : -1n));
};
const exponentOf = (value, float) => { const size = Math.abs(value), [least, most] = float ? [-126, 127] : [-1022, 1023]; if (!Number.isFinite(value)) return most + 1; if (size < 2 ** least) return least - 1; let power = Math.min(most, Math.floor(Math.log2(size))); if (2 ** power > size) power--; else if (power < most && 2 ** (power + 1) <= size) power++; return power; };
const even = (x) => { const low = Math.floor(x), rest = x - low; return Number.isFinite(x) ? rest < 0.5 ? low : rest > 0.5 ? low + 1 : low % 2 ? low + 1 : low : x; };
const high = (x, y) => (x * y) >> 64n;
const MATH = {
  nextUp: (s, a, vm, ref) => nextTo(a[0], 1, isFloat(ref)), nextDown: (s, a, vm, ref) => nextTo(a[0], -1, isFloat(ref)), nextAfter: (s, a, vm, ref) => (a[0] === a[1] ? a[1] : nextTo(a[0], a[1] > a[0] ? 1 : -1, isFloat(ref))), ulp: (s, a, vm, ref) => { const size = Math.abs(a[0]); return Number.isFinite(size) ? isFloat(ref) ? 2 ** Math.max(exponentOf(size, true) - 23, -149) : 2 ** Math.max(exponentOf(size) - 52, -1074) : size; }, getExponent: (s, a, vm, ref) => exponentOf(a[0], isFloat(ref)), scalb: (s, a, vm, ref) => { const value = a[0] * 2 ** (a[1] / 2 | 0) * 2 ** (a[1] - (a[1] / 2 | 0)); return isFloat(ref) ? Math.fround(value) : value; },
  IEEEremainder: (s, a) => (Number.isFinite(a[1]) ? a[0] - a[1] * even(a[0] / a[1]) : a[0]), rint: (s, a) => (Object.is(a[0], -0) || a[0] < 0 && a[0] >= -0.5 ? -0 : even(a[0])), copySign: (s, a) => (a[1] < 0 || Object.is(a[1], -0) ? -Math.abs(a[0]) : Math.abs(a[0])), signum: (s, a) => Math.sign(a[0]), log1p: (s, a) => Math.log1p(a[0]), expm1: (s, a) => Math.expm1(a[0]), toRadians: (s, a) => (a[0] / 180) * Math.PI, toDegrees: (s, a) => (a[0] * 180) / Math.PI, multiplyHigh: (s, a) => high(a[0], a[1]), unsignedMultiplyHigh: (s, a) => BigInt.asIntN(64, high(BigInt.asUintN(64, a[0]), BigInt.asUintN(64, a[1]))), multiplyFull: (s, a) => BigInt(a[0]) * BigInt(a[1]),
  ceilDiv: (s, a) => { if (typeof a[0] === "bigint") { const [x, y] = [a[0], BigInt(a[1])]; return x / y + (x % y !== 0n && x < 0n === y < 0n ? 1n : 0n); } return Math.ceil(a[0] / a[1]) | 0; }, sin: (s, a) => Math.sin(a[0]), cos: (s, a) => Math.cos(a[0]), tan: (s, a) => Math.tan(a[0]), sqrt: (s, a) => Math.sqrt(a[0]), pow: (s, a) => (Math.abs(a[0]) === 1 && !Number.isFinite(a[1]) ? NaN : a[0] ** a[1]), exp: (s, a) => Math.exp(a[0]), log: (s, a) => Math.log(a[0]), log10: (s, a) => Math.log10(a[0]), atan2: (s, a) => Math.atan2(a[0], a[1]), atan: (s, a) => Math.atan(a[0]), asin: (s, a) => Math.asin(a[0]), acos: (s, a) => Math.acos(a[0]), hypot: (s, a) => Math.hypot(a[0], a[1]), cbrt: (s, a) => Math.cbrt(a[0]), sinh: (s, a) => Math.sinh(a[0]), cosh: (s, a) => Math.cosh(a[0]), tanh: (s, a) => Math.tanh(a[0]), floor: (s, a) => Math.floor(a[0]), ceil: (s, a) => Math.ceil(a[0]),
};
const u64 = (value) => BigInt.asUintN(64, value);
const LONG = {
  toOctalString: (s, a) => u64(a[0]).toString(8), highestOneBit: (s, a) => { const value = u64(a[0]); return value ? BigInt.asIntN(64, 1n << BigInt(value.toString(2).length - 1)) : 0n; }, lowestOneBit: (s, a) => a[0] & -a[0], divideUnsigned: (s, a, vm) => { if (!a[1]) throw math(vm, "/ by zero"); return BigInt.asIntN(64, u64(a[0]) / u64(a[1])); }, remainderUnsigned: (s, a, vm) => { if (!a[1]) throw math(vm, "/ by zero"); return BigInt.asIntN(64, u64(a[0]) % u64(a[1])); },
  reverse: (s, a) => BigInt.asIntN(64, BigInt(`0b${[...u64(a[0]).toString(2).padStart(64, "0")].reverse().join("")}`)), sum: (s, a) => BigInt.asIntN(64, a[0] + a[1]), max: (s, a) => (a[0] > a[1] ? a[0] : a[1]), min: (s, a) => (a[0] < a[1] ? a[0] : a[1]), signum: (s, a) => (a[0] > 0n ? 1 : a[0] < 0n ? -1 : 0), toUnsignedString: (s, a) => u64(a[0]).toString(a[1] ?? 10), compress: (s, a) => { let out = 0n, at = 0n; for (let i = 0n; i < 64n; i++) if ((u64(a[1]) >> i) & 1n) { out |= ((u64(a[0]) >> i) & 1n) << at; at++; } return BigInt.asIntN(64, out); },
};
const INTEGER = {
  toOctalString: (s, a) => (a[0] >>> 0).toString(8), highestOneBit: (s, a) => (a[0] ? (1 << (31 - Math.clz32(a[0]))) | 0 : 0), lowestOneBit: (s, a) => a[0] & -a[0], reverse: (s, a) => parseInt([...(a[0] >>> 0).toString(2).padStart(32, "0")].reverse().join(""), 2) | 0, sum: (s, a) => (a[0] + a[1]) | 0, max: (s, a) => Math.max(a[0], a[1]), min: (s, a) => Math.min(a[0], a[1]), signum: (s, a) => Math.sign(a[0]), compareUnsigned: (s, a) => ((a[0] >>> 0) < (a[1] >>> 0) ? -1 : (a[0] >>> 0) > (a[1] >>> 0) ? 1 : 0), toUnsignedLong: (s, a) => BigInt(a[0] >>> 0),
};
const REAL = { sum: (s, a, vm, ref) => (isFloat(ref) ? Math.fround(a[0] + a[1]) : a[0] + a[1]), max: (s, a) => Math.max(a[0], a[1]), min: (s, a) => Math.min(a[0], a[1]), isFinite: (s, a) => Number.isFinite(a[0]) };

const valuesOf = (one) => (one?.data ? [...one.data] : null);
const compared = (vm, x, y, unsignedBytes, order) => {
  if (typeof x === "number" || typeof x === "bigint") { if (unsignedBytes) { const wide = typeof x === "bigint" ? u64 : (value) => value >>> 0; return wide(x) < wide(y) ? -1 : wide(x) > wide(y) ? 1 : 0; } return x < y ? -1 : x > y ? 1 : 0; }
  return order ? Number(run(vm, order, "compare", isRef(x), isRef(y))) : isRef(x) === null ? (isRef(y) === null ? 0 : -1) : isRef(y) === null ? 1 : typeof x === "string" && typeof y === "string" ? (x < y ? -1 : x > y ? 1 : 0) : Number(vm.invoke(isRef(x), "compareTo", [isRef(y)]) ?? vm.world.order(vm, x, y));
};
const splitPair = (a) => { const order = a.at(-1) instanceof JObject ? a.at(-1) : null, given = order ? a.slice(0, -1) : a; return given.length > 2 ? [given[0].data.slice(given[1], given[2]), given[3].data.slice(given[4], given[5]), order] : [valuesOf(given[0]), valuesOf(given[1]), order]; };
const arrayCompare = (unsignedBytes) => (s, a, vm) => { const [x, y, order] = splitPair(a); if (!x || !y) return x ? 1 : y ? -1 : 0; for (let i = 0; i < Math.min(x.length, y.length); i++) { const side = compared(vm, x[i], y[i], unsignedBytes, order); if (side) return unsignedBytes && a[0].type === "[B" ? (x[i] & 255) - (y[i] & 255) : side; } return x.length - y.length; };
const deepSame = (vm, x, y) => { if (x === y) return true; if (x instanceof JArray && y instanceof JArray) return x.data.length === y.data.length && valuesOf(x).every((one, i) => deepSame(vm, one, y.data[i])); return typeof x !== "number" && typeof x !== "bigint" && same(vm, isRef(x), isRef(y)); };
const deepHash = (vm, value) => (value instanceof JArray ? valuesOf(value).reduce((h, one) => (Math.imul(31, h) + (typeof one === "number" && !/^\[[L[]/.test(value.type) ? one : typeof one === "bigint" ? Number(BigInt.asIntN(32, one ^ (one >> 32n))) : deepHash(vm, isRef(one)))) | 0, 1) : hash(vm, value));
const ARRAYS = {
  mismatch: (s, a, vm) => { const [x, y] = splitPair(a), count = Math.min(x.length, y.length); for (let i = 0; i < count; i++) if (!(x[i] === y[i] || typeof x[i] !== "number" && same(vm, isRef(x[i]), isRef(y[i])))) return i; return x.length === y.length ? -1 : count; }, compare: arrayCompare(false), compareUnsigned: arrayCompare(true), deepEquals: (s, a, vm) => deepSame(vm, a[0] ?? null, a[1] ?? null), deepHashCode: (s, a, vm) => (a[0] ? deepHash(vm, a[0]) : 0),
  equals: (s, a, vm) => { if (a[0] === a[1]) return true; if (!a[0] || !a[1]) return false; const [x, y] = splitPair(a); return x.length === y.length && x.every((one, i) => one === y[i] || Number.isNaN(one) && Number.isNaN(y[i]) || typeof one !== "number" && typeof one !== "bigint" && same(vm, isRef(one), isRef(y[i]))); }, parallelSort: (s, a, vm, ref) => KINDS_SORT(s, a, vm, ref), parallelPrefix: (s, a, vm) => { const { data } = a[0]; for (let i = 1; i < data.length; i++) data[i] = run(vm, a[1], "applyAsInt", data[i - 1], data[i]) ?? data[i]; },
};
let sortCall = null;
const KINDS_SORT = (s, a, vm, ref) => sortCall?.(s, a, vm, ref);

const NAMED_LEVELS = [["OFF", 2147483647], ["SEVERE", 1000], ["WARNING", 900], ["INFO", 800], ["CONFIG", 700], ["FINE", 500], ["FINER", 400], ["FINEST", 300], ["ALL", -2147483648]];
const level = (name, value) => make(U("logging/Level"), "level", { name, value });
const levels = new Map(NAMED_LEVELS.map(([name, value]) => [name, level(name, value)]));
const recordMethods = {};
for (const name of ["Level", "Message", "LoggerName", "Thrown", "Parameters", "SourceClassName", "SourceMethodName", "Millis", "SequenceNumber", "LongThreadID", "ThreadID", "ResourceBundle", "ResourceBundleName", "Instant"]) {
  recordMethods[`get${name}`] = (s) => s.n[name] ?? ({ Millis: 0n, SequenceNumber: 0n, LongThreadID: 1n, ThreadID: 1 }[name] ?? null);
  recordMethods[`set${name}`] = (s, a) => { [s.n[name]] = a; };
}

const DAY = 864e5;
const addMonths = (ms, count) => { const date = new Date(ms), day = date.getUTCDate(); date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + count); date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate())); return date.getTime(); };
const time = (type, ms) => make(T(type), "time", ms);
const period = (y, m, d) => make(T("Period"), "period", { y, m, d });
const pickField = (name) => (s) => s.n[name];
const UNITS = new Map([["NANOS", 1e-6], ["MICROS", 1e-3], ["MILLIS", 1], ["SECONDS", 1e3], ["MINUTES", 6e4], ["HOURS", 36e5], ["HALF_DAYS", 432e5], ["DAYS", DAY], ["WEEKS", 7 * DAY]]), LONG_UNITS = new Map([["MONTHS", 1], ["YEARS", 12], ["DECADES", 120], ["CENTURIES", 1200], ["MILLENNIA", 12000]]);
const unitName = (vm, value) => String(value?.n?.name ?? show(vm, value)).toUpperCase();
const shifted = (sign) => (s, a, vm) => {
  const amount = a[0];
  if (amount?.kind === "period") return make(s.type, "time", addMonths(s.n, sign * (amount.n.y * 12 + amount.n.m)) + sign * amount.n.d * DAY);
  if (amount?.kind === "duration") return make(s.type, "time", s.n + sign * amount.n);
  const name = unitName(vm, a[1]), count = Number(amount) * sign;
  return make(s.type, "time", LONG_UNITS.has(name) ? addMonths(s.n, count * LONG_UNITS.get(name)) : s.n + count * (UNITS.get(name) ?? 1));
};
const monthsBetween = (x, y) => { const [a, b] = [new Date(x), new Date(y)]; let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth(); if (months > 0 && b.getUTCDate() < a.getUTCDate()) months--; else if (months < 0 && b.getUTCDate() > a.getUTCDate()) months++; return months; };
const until = (vm, x, y, unit) => { const name = unitName(vm, unit); return BigInt(LONG_UNITS.has(name) ? Math.trunc(monthsBetween(x, y) / LONG_UNITS.get(name)) : Math.trunc((y - x) / (UNITS.get(name) ?? 1))); };
const between = (x, y) => { const months = monthsBetween(x, y); return period(Math.trunc(months / 12), months % 12, Math.round((y - addMonths(x, months)) / DAY)); };
const PERIOD = {
  getYears: pickField("y"), getMonths: pickField("m"), getDays: pickField("d"), toTotalMonths: (s) => BigInt(s.n.y * 12 + s.n.m), isZero: (s) => !s.n.y && !s.n.m && !s.n.d, isNegative: (s) => s.n.y < 0 || s.n.m < 0 || s.n.d < 0, normalized: (s) => { const all = s.n.y * 12 + s.n.m; return period(Math.trunc(all / 12), all % 12, s.n.d); }, negated: (s) => period(-s.n.y, -s.n.m, -s.n.d), plus: (s, a) => period(s.n.y + a[0].n.y, s.n.m + a[0].n.m, s.n.d + a[0].n.d), minus: (s, a) => period(s.n.y - a[0].n.y, s.n.m - a[0].n.m, s.n.d - a[0].n.d), multipliedBy: (s, a) => period(s.n.y * a[0], s.n.m * a[0], s.n.d * a[0]),
  plusDays: (s, a) => period(s.n.y, s.n.m, s.n.d + Number(a[0])), plusMonths: (s, a) => period(s.n.y, s.n.m + Number(a[0]), s.n.d), plusYears: (s, a) => period(s.n.y + Number(a[0]), s.n.m, s.n.d), withDays: (s, a) => period(s.n.y, s.n.m, a[0]), withMonths: (s, a) => period(s.n.y, a[0], s.n.d), withYears: (s, a) => period(a[0], s.n.m, s.n.d), equals: (s, a) => a[0]?.kind === "period" && ["y", "m", "d"].every((name) => a[0].n[name] === s.n[name]), hashCode: (s) => (s.n.y + ((s.n.m << 8) | (s.n.m >>> 24)) + ((s.n.d << 16) | (s.n.d >>> 16))) | 0,
  toString: (s) => { const text = `${s.n.y ? `${s.n.y}Y` : ""}${s.n.m ? `${s.n.m}M` : ""}${s.n.d ? `${s.n.d}D` : ""}`; return `P${text || "0D"}`; }, addTo: (s, a, vm) => vm.invoke(a[0], "plus", [s]), subtractFrom: (s, a, vm) => vm.invoke(a[0], "minus", [s]),
};
const yearMonth = (y, m) => { const all = y * 12 + m - 1; return make(T("YearMonth"), "yearmonth", { y: Math.floor(all / 12), m: ((all % 12) + 12) % 12 + 1 }); };
const lastDay = (s) => new Date(Date.UTC(s.n.y, s.n.m, 0)).getUTCDate();
const YEARMONTH = {
  getYear: pickField("y"), getMonthValue: pickField("m"), getMonth: (s, a, vm) => vm.invoke(time("LocalDate", Date.UTC(s.n.y, s.n.m - 1, 1)), "getMonth", []), lengthOfMonth: lastDay, lengthOfYear: (s) => (new Date(Date.UTC(s.n.y, 1, 29)).getUTCMonth() === 1 ? 366 : 365), isLeapYear: (s) => new Date(Date.UTC(s.n.y, 1, 29)).getUTCMonth() === 1, atDay: (s, a) => time("LocalDate", Date.UTC(s.n.y, s.n.m - 1, a[0])), atEndOfMonth: (s) => time("LocalDate", Date.UTC(s.n.y, s.n.m - 1, lastDay(s))), plusMonths: (s, a) => yearMonth(s.n.y, s.n.m + Number(a[0])), minusMonths: (s, a) => yearMonth(s.n.y, s.n.m - Number(a[0])), plusYears: (s, a) => yearMonth(s.n.y + Number(a[0]), s.n.m), minusYears: (s, a) => yearMonth(s.n.y - Number(a[0]), s.n.m),
  isAfter: (s, a) => YEARMONTH.compareTo(s, a) > 0, isBefore: (s, a) => YEARMONTH.compareTo(s, a) < 0, compareTo: (s, a) => s.n.y - a[0].n.y || s.n.m - a[0].n.m, equals: (s, a) => a[0]?.kind === "yearmonth" && a[0].n.y === s.n.y && a[0].n.m === s.n.m, hashCode: (s) => s.n.y ^ (s.n.m << 27), toString: (s) => `${String(s.n.y).padStart(4, "0")}-${String(s.n.m).padStart(2, "0")}`,
};

const zoneOf = (id) => { const match = /^(?:GMT|UTC|UT)?([+-])(\d{1,2})(?::?(\d\d))?$/.exec(id); const known = { UTC: 0, GMT: 0, Z: 0, "Europe/London": 0, "Europe/Berlin": 36e5, "Europe/Paris": 36e5, "Europe/Budapest": 36e5, "Europe/Moscow": 108e5, "Asia/Tokyo": 324e5, "Asia/Shanghai": 288e5, "America/New_York": -18e6, "America/Chicago": -216e5, "America/Los_Angeles": -288e5 }; const offset = match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 36e5 + Number(match[3] ?? 0) * 6e4) : new Map(Object.entries(known)).get(id); return { id: match ? `GMT${match[1]}${match[2].padStart(2, "0")}:${match[3] ?? "00"}` : offset === undefined ? "GMT" : id, offset: offset ?? 0 }; };
const timezone = (id) => make(U("TimeZone"), "timezone", zoneOf(id));
const HOME = "America/New_York";
const ZONE = {
  getID: (s) => s.n.id, setID: (s, a) => { [s.n.id] = a; }, getRawOffset: (s) => s.n.offset, setRawOffset: (s, a) => { [s.n.offset] = a; }, getOffset: (s) => s.n.offset, getDSTSavings: () => 0, useDaylightTime: () => false, inDaylightTime: () => false, observesDaylightTime: () => false, getDisplayName: (s) => (s.n.id === HOME ? "EST" : s.n.id), toZoneId: (s) => make(T("ZoneId"), "zone", s.n.id), hasSameRules: (s, a) => s.n.offset === a[0]?.n?.offset, clone: (s) => make(s.type, "timezone", { ...s.n }), equals: (s, a) => a[0]?.kind === "timezone" && a[0].n.id === s.n.id, hashCode: (s) => s.n.offset | 0, toString: (s) => `sun.util.calendar.ZoneInfo[id="${s.n.id}",offset=${s.n.offset}]`,
};
const FIELD = new Map([[1, "FullYear"], [2, "Month"], [5, "Date"], [11, "Hours"], [12, "Minutes"], [13, "Seconds"], [14, "Milliseconds"]]);
const calendarGet = (s, field) => { const date = new Date(s.n), year = date.getUTCFullYear(), day = Math.floor((s.n - Date.UTC(year, 0, 1)) / DAY); if (FIELD.has(field)) return date[`getUTC${FIELD.get(field)}`](); return { 0: 1, 3: Math.floor((day + new Date(Date.UTC(year, 0, 1)).getUTCDay()) / 7) + 1, 4: Math.floor((date.getUTCDate() - 1 + new Date(Date.UTC(year, date.getUTCMonth(), 1)).getUTCDay()) / 7) + 1, 6: day + 1, 7: date.getUTCDay() + 1, 8: Math.floor((date.getUTCDate() - 1) / 7) + 1, 9: date.getUTCHours() < 12 ? 0 : 1, 10: date.getUTCHours() % 12 }[field] ?? 0; };
const calendarSet = (s, field, value) => { const date = new Date(s.n); if (FIELD.has(field)) date[`setUTC${FIELD.get(field)}`](value); else if (field === 6) date.setTime(s.n + (value - calendarGet(s, 6)) * DAY); else if (field === 7) date.setTime(s.n + (value - date.getUTCDay() - 1) * DAY); else if (field === 3 || field === 4 || field === 8) date.setTime(s.n + (value - calendarGet(s, field)) * 7 * DAY); else if (field === 9) date.setUTCHours(date.getUTCHours() % 12 + (value ? 12 : 0)); else if (field === 10) date.setUTCHours((date.getUTCHours() < 12 ? 0 : 12) + value); s.n = date.getTime(); };
const most = (s, field, actual) => { const date = new Date(s.n); return { 1: 292278994, 2: 11, 3: 53, 4: 6, 5: actual ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate() : 31, 6: actual ? (new Date(Date.UTC(date.getUTCFullYear(), 1, 29)).getUTCMonth() === 1 ? 366 : 365) : 366, 7: 7, 8: 5, 9: 1, 10: 11, 11: 23, 12: 59, 13: 59, 14: 999 }[field] ?? 0; };
const CALENDAR = {
  get: (s, a) => calendarGet(s, a[0]), set: (s, a) => { if (a.length === 2) return calendarSet(s, a[0], a[1]); const date = new Date(s.n); date.setUTCFullYear(a[0], a[1], a[2]); if (a.length > 3) date.setUTCHours(a[3], a[4], a[5] ?? date.getUTCSeconds()); s.n = date.getTime(); return undefined; }, add: (s, a) => { const [field, by] = a; s.n = field === 1 ? addMonths(s.n, by * 12) : field === 2 ? addMonths(s.n, by) : s.n + by * ({ 3: 7 * DAY, 4: 7 * DAY, 5: DAY, 6: DAY, 7: DAY, 8: 7 * DAY, 9: DAY / 2, 10: 36e5, 11: 36e5, 12: 6e4, 13: 1e3, 14: 1 }[field] ?? 0); }, roll: (s, a) => CALENDAR.add(s, [a[0], a[1] === true ? 1 : a[1] === false ? -1 : a[1]]), clear: (s, a) => { if (a.length) calendarSet(s, a[0], a[0] === 5 ? 1 : 0); else s.n = 0; },
  getTime: (s) => make(U("Date"), "date", s.n), setTime: (s, a) => { s.n = a[0].n; }, getTimeInMillis: (s) => BigInt(Math.trunc(s.n)), setTimeInMillis: (s, a) => { s.n = Number(a[0]); }, getActualMaximum: (s, a) => most(s, a[0], true), getMaximum: (s, a) => most(s, a[0], false), getActualMinimum: (s, a) => ([1, 3, 4, 5, 6, 7, 8].includes(a[0]) ? 1 : 0), getMinimum: (s, a) => ([1, 3, 4, 5, 6, 7, 8].includes(a[0]) ? 1 : 0), getFirstDayOfWeek: () => 1, setFirstDayOfWeek: nothing, getMinimalDaysInFirstWeek: () => 1, setMinimalDaysInFirstWeek: nothing, setLenient: nothing, isLenient: () => true, isSet: () => true, getWeekYear: (s) => new Date(s.n).getUTCFullYear(), isWeekDateSupported: () => true,
  getTimeZone: (s) => (s.zone ??= timezone(HOME)), setTimeZone: (s, a) => { [s.zone] = a; }, before: (s, a) => s.n < a[0].n, after: (s, a) => s.n > a[0].n, compareTo: (s, a) => Math.sign(s.n - a[0].n), equals: (s, a) => a[0]?.kind === "calendar" && a[0].n === s.n, hashCode: (s) => s.n | 0, clone: (s) => Object.assign(make(s.type, "calendar", s.n), { zone: s.zone }), toInstant: (s) => time("Instant", s.n), toZonedDateTime: (s) => time("ZonedDateTime", s.n), isLeapYear: (s, a) => new Date(Date.UTC(a[0], 1, 29)).getUTCMonth() === 1, getCalendarType: () => "gregory", toString: (s) => `java.util.GregorianCalendar[time=${s.n}]`,
};
const DATE = { getYear: (s) => new Date(s.n).getUTCFullYear() - 1900, getMonth: (s) => new Date(s.n).getUTCMonth(), getDate: (s) => new Date(s.n).getUTCDate(), getDay: (s) => new Date(s.n).getUTCDay(), getHours: (s) => new Date(s.n).getUTCHours(), getMinutes: (s) => new Date(s.n).getUTCMinutes(), getSeconds: (s) => new Date(s.n).getUTCSeconds(), getTimezoneOffset: () => 300, toInstant: (s) => time("Instant", s.n), equals: (s, a) => a[0]?.kind === "date" && a[0].n === s.n, hashCode: (s) => { const ms = BigInt(Math.trunc(s.n)); return Number(BigInt.asIntN(32, ms ^ (ms >> 32n))); }, clone: (s) => make(s.type, "date", s.n) };

const digits = (vm, s, pattern, name, change) => {
  const { n } = s, rest = n.text.slice(n.at), skipped = skip(s, rest), word = wordAt(s, rest.slice(skipped));
  if (word === null) { if (n.console && n.answers++ < 50) return change("0"); throw vm.error(U("NoSuchElementException")); }
  if (!pattern.test(word)) throw vm.error(U("InputMismatchException"), `For input string: "${word}"`);
  n.at += skipped + word.length;
  return change(word);
};
const skip = (s, rest) => { const found = new RegExp(`^(?:${s.n.gap.source})`, s.n.gap.flags).exec(rest); return found ? found[0].length : 0; };
const wordAt = (s, rest) => { if (!rest) return null; const end = new RegExp(s.n.gap.source, s.n.gap.flags).exec(rest); return end && end.index > 0 ? rest.slice(0, end.index) : end && end.index === 0 && end[0].length ? "" : rest; };
const peekWord = (s) => { const rest = s.n.text.slice(s.n.at); return wordAt(s, rest.slice(skip(s, rest))); };
const WHOLE = /^[+-]?\d+$/, FLOATING = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/, YES = /^(?:true|false)$/i;
const SCANNER = {
  hasNext: (s, a, vm) => { const word = peekWord(s); return word !== null && (!a.length || new RegExp(`^(?:${a[0]?.n?.regex?.source ?? a[0]})$`).test(word)); }, next: (s, a, vm) => digits(vm, s, /^[\s\S]*$/, "", (word) => word), hasNextLine: (s) => s.n.at < s.n.text.length,
  nextLine: (s, a, vm) => { const { n } = s; if (n.at >= n.text.length) { if (n.console && n.answers++ < 50) return ""; throw vm.error(U("NoSuchElementException"), "No line found"); } const found = /\r\n|[\n\r\u2028\u2029\u0085]/.exec(n.text.slice(n.at)), line = found ? n.text.slice(n.at, n.at + found.index) : n.text.slice(n.at); n.at += line.length + (found ? found[0].length : 0); return line; },
  ...Object.fromEntries([["Int", WHOLE, (word) => Number(word) | 0], ["Short", WHOLE, Number], ["Byte", WHOLE, Number], ["Long", WHOLE, (word) => BigInt.asIntN(64, BigInt(word))], ["BigInteger", WHOLE, (word) => big(BigInt(word))], ["Double", FLOATING, Number], ["Float", FLOATING, (word) => Math.fround(Number(word))], ["Boolean", YES, (word) => /^true$/i.test(word)]].flatMap(([name, test, change]) => [[`next${name}`, (s, a, vm) => digits(vm, s, test, name, change)], [`hasNext${name}`, (s) => { const word = peekWord(s); return word !== null && test.test(word); }]])),
  useDelimiter: (s, a, vm) => { s.n.gap = a[0]?.n?.regex ?? vm.world.regex(vm, String(a[0])); return s; }, delimiter: (s) => make(U("regex/Pattern"), "pattern", { source: s.n.gap.source, regex: s.n.gap, flags: 0 }), close: nothing, useLocale: itself, useRadix: itself, reset: itself, tokens: (s, a, vm) => { const all = []; while (peekWord(s) !== null && all.length < 1e5) all.push(SCANNER.next(s, [], vm)); return stream(all); }, findInLine: (s, a) => { const found = new RegExp(a[0]?.n?.regex?.source ?? a[0]).exec(s.n.text.slice(s.n.at).split("\n")[0]); if (!found) return null; s.n.at += found.index + found[0].length; return found[0]; },
};
const startScanner = (s, a, vm) => {
  const [from] = a, charset = a[1]?.n ?? (typeof a[1] === "string" ? a[1] : "utf-8");
  s.kind = "scanner";
  const text = typeof from === "string" ? from : from?.kind === "file" ? decode(vm.world.phone.readFile(vm, from.n), charset) : from?.kind === "cells" ? textOf(from) : decode(readAll(vm, from), from?.kind === "reader" ? "utf-8" : charset);
  s.n = { text, at: 0, gap: /[\s\u2028\u2029]+/, console: from instanceof JObject && from.kind !== "file" && !text.length, answers: 0 };
};

const INFLATER = {
  setInput: (s, a) => { const given = a[0]?.kind === "buffer" ? a[0].n.data.subarray(a[0].n.at, a[0].n.limit) : unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined); s.n.input = s.n.at && s.n.out ? given : s.n.input?.length ? joined(s.n.input, given) : given; s.n.out = null; s.n.used = 0; },
  inflate: (s, a, vm) => { const { n } = s; if (!n.input?.length) return 0; if (!n.out) { const zlib = !n.bare && n.input.length > 1 && (n.input[0] & 15) === 8 && ((n.input[0] << 8) | n.input[1]) % 31 === 0, body = n.bare || !zlib ? n.input : n.input.subarray(2); let found; try { found = inflatePartial(body, 64e6); } catch { found = null; } if (!n.bare && !zlib || !found) throw vm.error(U("zip/DataFormatException"), "incorrect header check"); n.out = found.bytes; n.used = Math.min(n.input.length, found.used + (n.bare ? 0 : 6)); n.whole = found.complete; vm.charge(n.out.length); } const target = a[0]?.kind === "buffer" ? a[0].n.data.subarray(a[0].n.at, a[0].n.limit) : unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined), count = Math.min(target.length, n.out.length - n.at); target.set(n.out.subarray(n.at, n.at + count)); n.at += count; if (a[0]?.kind === "buffer") a[0].n.at += count; return count; },
  finished: (s) => Boolean(s.n.out) && s.n.at >= s.n.out.length, needsInput: (s) => !s.n.input?.length, needsDictionary: () => false, setDictionary: nothing, getTotalOut: (s) => s.n.at, getTotalIn: (s) => (s.n.out ? s.n.used : 0), getBytesRead: (s) => BigInt(s.n.out ? s.n.used : 0), getBytesWritten: (s) => BigInt(s.n.at), getRemaining: (s) => (s.n.out ? s.n.input.length - s.n.used : s.n.input.length), reset: (s) => { s.n = { input: new Uint8Array(), out: null, at: 0, bare: s.n.bare }; }, end: nothing, getAdler: () => 1,
};
const joined = (x, y) => { const out = new Uint8Array(x.length + y.length); out.set(x); out.set(y, x.length); return out; };

const stampOf = (ms) => BigInt(Math.trunc(ms));
const ENTRY = {
  setLastModifiedTime: (s, a) => { s.n.time = a[0].n; return s; }, setLastAccessTime: itself, setCreationTime: itself, getLastModifiedTime: (s, a, vm) => make(J("nio/file/attribute/FileTime"), "filetime", s.n.time ?? vm.world.startTime), getLastAccessTime: () => null, getCreationTime: () => null, setCrc: (s, a) => { s.n.crc = Number(a[0]); }, getCrc: (s) => BigInt(s.n.crc ?? 0), setTime: (s, a) => { s.n.time = Number(a[0]); }, getTime: (s, a, vm) => stampOf(s.n.time ?? vm.world.startTime), setTimeLocal: nothing, getTimeLocal: (s, a, vm) => time("LocalDateTime", s.n.time ?? vm.world.startTime), setExtra: (s, a) => { s.n.extra = a[0] && unsigned(a[0]).slice(); }, getExtra: (s, a, vm) => (s.n.extra ? vm.bytes(s.n.extra) : null), setComment: (s, a) => { [s.n.comment] = a; }, getComment: (s) => s.n.comment ?? null,
  setSize: (s, a) => { s.n.size = Number(a[0]); }, setCompressedSize: (s, a) => { s.n.packed = Number(a[0]); }, setMethod: (s, a) => { [s.n.method] = a; }, getMethod: (s) => s.n.method ?? 8, toString: (s) => s.n.name, hashCode: (s, a, vm) => hash(vm, s.n.name), equals: (s, a) => a[0]?.kind === "zipentry" && a[0].n.name === s.n.name, clone: (s) => make(s.type, "zipentry", { ...s.n }), getRealName: (s) => s.n.name,
};

const partsOf = (text) => { const match = /^(?:([a-z][\w+.-]*):)?([^#]*)(?:#([\s\S]*))?$/i.exec(text) ?? [text, undefined, text]; const [, scheme = null, middle, fragment = null] = match, opaque = scheme !== null && middle[0] !== "/"; const inner = opaque ? null : /^(?:\/\/([^/?]*))?([^?]*)(?:\?([\s\S]*))?$/.exec(middle), authority = inner?.[1] ?? null, host = authority && /^(?:([^@]*)@)?(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(authority); return { scheme, fragment, opaque, special: opaque ? middle : middle, authority: authority || null, path: opaque ? null : inner[2], query: inner?.[3] ?? null, user: host?.[1] ?? null, host: host?.[2] || null, port: host?.[3] ? Number(host[3]) : -1 }; };
const plainText = (text) => { if (text === null) return null; try { return decodeURIComponent(text); } catch { return text; } };
const uri = (text) => make(J("net/URI"), "uri", text);
const tidy = (path) => { const parts = path.split("/"), out = []; for (const part of parts) { if (part === ".") continue; if (part === ".." && out.length && out.at(-1) !== ".." && out.at(-1) !== "") { out.pop(); continue; } out.push(part); } if (/\/\.{1,2}$/.test(path)) out.push(""); return out.join("/"); };
const joinUri = (n) => `${n.scheme === null ? "" : `${n.scheme}:`}${n.opaque ? n.special : `${n.authority === null ? "" : `//${n.authority}`}${n.path}${n.query === null ? "" : `?${n.query}`}`}${n.fragment === null ? "" : `#${n.fragment}`}`;
const isHidden = (s) => /^file:/i.test(s.n);
const URIS = {
  getScheme: (s) => partsOf(s.n).scheme, getRawSchemeSpecificPart: (s) => { const n = partsOf(s.n); return joinUri({ ...n, scheme: null, fragment: null }); }, getSchemeSpecificPart: (s) => plainText(joinUri({ ...partsOf(s.n), scheme: null, fragment: null })), isOpaque: (s) => partsOf(s.n).opaque, isAbsolute: (s) => partsOf(s.n).scheme !== null, getHost: (s) => partsOf(s.n).host, getPort: (s) => partsOf(s.n).port, getUserInfo: (s) => plainText(partsOf(s.n).user), getRawUserInfo: (s) => partsOf(s.n).user, getAuthority: (s) => plainText(partsOf(s.n).authority), getRawAuthority: (s) => partsOf(s.n).authority, getFragment: (s) => plainText(partsOf(s.n).fragment), getRawFragment: (s) => partsOf(s.n).fragment, getQuery: (s) => plainText(partsOf(s.n).query), getRawQuery: (s) => partsOf(s.n).query, getRawPath: (s) => partsOf(s.n).path, getPath: (s) => plainText(partsOf(s.n).path),
  normalize: (s) => { const n = partsOf(s.n); return n.opaque ? s : uri(joinUri({ ...n, path: tidy(n.path) })); }, relativize: (s, a) => { const [x, y] = [partsOf(s.n), partsOf(a[0].n)]; if (x.opaque || y.opaque || x.scheme !== y.scheme || x.authority !== y.authority) return a[0]; const base = x.path.endsWith("/") ? x.path : `${x.path}/`; return y.path === x.path ? uri(joinUri({ ...y, scheme: null, authority: null, path: "" })) : y.path.startsWith(base) ? uri(joinUri({ ...y, scheme: null, authority: null, path: y.path.slice(base.length) })) : a[0]; }, parseServerAuthority: itself,
  resolve: (s, a) => { const given = a[0]?.n ?? String(a[0]), x = partsOf(s.n), y = partsOf(given); if (y.scheme !== null || x.opaque) return uri(given); if (y.authority !== null) return uri(joinUri({ ...y, scheme: x.scheme })); if (!y.path && y.query === null && y.fragment !== null) return uri(joinUri({ ...x, fragment: y.fragment })); return uri(joinUri({ ...x, path: tidy(y.path[0] === "/" ? y.path : `${x.path.slice(0, x.path.lastIndexOf("/") + 1)}${y.path}`), query: y.query, fragment: y.fragment })); }, compareTo: (s, a) => (s.n < a[0].n ? -1 : s.n > a[0].n ? 1 : 0), toASCIIString: (s) => s.n, toString: (s) => s.n, equals: (s, a) => a[0]?.kind === "uri" && a[0].n === s.n,
};

const shapes = new WeakMap();
const shapeFor = (regex, name) => { let known = shapes.get(regex); if (!known) shapes.set(regex, (known = {})); return (known[name] ??= new RegExp(name === "find" ? regex.source : name === "whole" ? `(?:${regex.source})(?![\\s\\S])` : regex.source, `${regex.flags.replace(/[gyd]/g, "")}${name === "find" ? "g" : "y"}`)); };
const search = (vm, s, name, from) => { const { n } = s, regex = shapeFor(n.source.n.regex, name), text = n.to === undefined || n.to === n.text.length ? n.text : n.text.slice(0, n.to); vm.charge(20 + (text.length >> 6)); regex.lastIndex = from; n.match = regex.exec(text); if (n.match) n.at = n.match.index + n.match[0].length + (n.match[0] ? 0 : 1); return n.match !== null; };
const PATTERNS = {
  find: (s, a, vm) => { const { n } = s; if (a.length) { if (a[0] < 0 || a[0] > n.text.length) throw vm.error(J("lang/IndexOutOfBoundsException"), "Illegal start index"); Object.assign(n, { at: a[0], to: undefined, from: 0, copied: 0 }); } if (n.at > (n.to ?? n.text.length)) { n.match = null; return false; } return search(vm, s, "find", n.at); }, matches: (s, a, vm) => search(vm, s, "whole", s.n.from ?? 0), lookingAt: (s, a, vm) => search(vm, s, "start", s.n.from ?? 0),
  region: (s, a) => { Object.assign(s.n, { from: a[0], at: a[0], to: a[1], match: null }); return s; }, regionStart: (s) => s.n.from ?? 0, regionEnd: (s) => s.n.to ?? s.n.text.length, hitEnd: (s) => !s.n.match || s.n.at >= (s.n.to ?? s.n.text.length), groupCount: (s) => (s.n.source.groups ??= new RegExp(`${s.n.source.n.regex.source}|`, s.n.source.n.regex.flags).exec("").length - 1),
  reset: (s, a, vm) => { Object.assign(s.n, { at: 0, from: 0, to: undefined, match: null, copied: 0 }); if (a.length) s.n.text = show(vm, a[0]); return s; },
};
const summaryText = (s) => { const all = s.n.map(Number), whole = !/Double/.test(s.type), sum = all.reduce((x, y) => x + y, 0), show6 = (v) => v.toFixed(6), name = s.type.slice(1, -1).split("/").pop(); return `${name}{count=${all.length}, sum=${whole ? sum : show6(sum)}, min=${whole ? all.length ? Math.min(...all) : 2147483647 : show6(all.length ? Math.min(...all) : Infinity)}, average=${show6(all.length ? sum / all.length : 0)}, max=${whole ? all.length ? Math.max(...all) : -2147483648 : show6(all.length ? Math.max(...all) : -Infinity)}}`; };

const lockTo = (by) => (s) => { s.held = Math.max(0, (s.held ?? 0) + by); };
const LOCK = { lock: lockTo(1), lockInterruptibly: lockTo(1), unlock: (s, a, vm) => { if (!s.held && s.counted) throw vm.error(J("lang/IllegalMonitorStateException")); lockTo(-1)(s); }, tryLock: (s) => { lockTo(1)(s); return true; }, isLocked: (s) => Boolean(s.held), getHoldCount: (s) => s.held ?? 0, isHeldByCurrentThread: (s) => Boolean(s.held), hasQueuedThreads: () => false, hasQueuedThread: () => false, getQueueLength: () => 0, isFair: () => false, newCondition: () => new JObject(U("concurrent/locks/Condition")), hasWaiters: () => false, getWaitQueueLength: () => 0 };

export const API_KINDS = table({
  big: BIG, cells: CELLS,
  text: { print: (s, a, vm, ref) => { s.n.value += showAs(vm, ref.parameters?.[0], a[0]); }, println: (s, a, vm, ref) => { s.n.value += `${a.length ? showAs(vm, ref.parameters?.[0], a[0]) : ""}\n`; }, printf: (s, a, vm) => { s.n.value += format(vm, a.at(-2), items(vm, a.at(-1))); return s; }, format: (s, a, vm) => { s.n.value += format(vm, a.at(-2), items(vm, a.at(-1))); return s; }, newLine: (s) => { s.n.value += "\n"; }, checkError: () => false }, buffer: BYTES, coderresult: coderResult, level: { getName: (s) => s.n.name, getLocalizedName: (s) => s.n.name, intValue: (s) => s.n.value, toString: (s) => s.n.name, equals: (s, a) => a[0]?.kind === "level" && a[0].n.value === s.n.value, hashCode: (s) => s.n.value, getResourceBundleName: () => null },
  encoder: { ...CODER, encode: (s, a, vm) => { const input = asCells(vm, a[0]); if (a.length > 1) return encodeInto(vm, s, input, a[1]); const out = newBuffer(new Uint8Array((input.n.limit - input.n.at) * 4 + 4)), end = encodeInto(vm, s, input, out); if (end.n.length) throw failFor(vm, end); return BYTES.flip(out); }, canEncode: (s, a, vm) => { const top = limitOf(nameOf(vm, s.n)); return Array.from(typeof a[0] === "number" ? String.fromCharCode(a[0]) : show(vm, a[0])).every((one) => one.codePointAt(0) <= top); }, maxBytesPerChar: (s, a, vm) => (limitOf(nameOf(vm, s.n)) < 256 ? 1 : 3), averageBytesPerChar: (s, a, vm) => (limitOf(nameOf(vm, s.n)) < 256 ? 1 : 1.1), replacement: (s, a, vm) => vm.bytes(Uint8Array.of(63)), isLegalReplacement: () => true },
  decoder: { ...CODER, decode: (s, a, vm) => { if (a.length > 1) return decodeInto(vm, s, a[0], a[1], isMore(a[2])); const input = a[0], count = input.n.limit - input.n.at, out = cellsOf("C", new JArray("[C", new Uint16Array(count + 1))), end = decodeInto(vm, s, input, out, true); if (end.n.length) throw failFor(vm, end); return CELLS.flip(out); }, maxCharsPerByte: () => 1, averageCharsPerByte: () => 1, replacement: () => "\ufffd" },
  charset: { encode: (s, a, vm) => { const bytes = encode(a[0]?.kind === "cells" ? textOf(a[0]) : show(vm, a[0]), s.n); return newBuffer(bytes.slice()); }, decode: (s, a, vm) => { const { n } = a[0], text = decode(n.data.subarray(n.at, n.limit), s.n); n.at = n.limit; return cellsOf("C", letterArray(text)); }, name: (s) => s.n, displayName: (s) => s.n, toString: (s) => s.n, canEncode: () => true, isRegistered: () => true, compareTo: (s, a) => (s.n < a[0].n ? -1 : s.n > a[0].n ? 1 : 0), hashCode: (s, a, vm) => hash(vm, s.n) },
  matcher: PATTERNS, logrecord: recordMethods, period: PERIOD, yearmonth: YEARMONTH, timezone: ZONE, calendar: CALENDAR, date: DATE, scanner: SCANNER, inflater: INFLATER, zipentry: ENTRY, uri: URIS, lock: LOCK,
  time: { plus: shifted(1), minus: shifted(-1), plusMonths: (s, a) => make(s.type, "time", addMonths(s.n, Number(a[0]))), minusMonths: (s, a) => make(s.type, "time", addMonths(s.n, -Number(a[0]))), plusYears: (s, a) => make(s.type, "time", addMonths(s.n, 12 * Number(a[0]))), minusYears: (s, a) => make(s.type, "time", addMonths(s.n, -12 * Number(a[0]))), until: (s, a, vm) => (a.length > 1 ? until(vm, s.n, a[0].n, a[1]) : between(s.n, a[0].n)), hashCode: (s) => (s.n / 1000) | 0 },
  chronounit: { between: (s, a, vm) => until(vm, a[0].n, a[1].n, s), getDuration: (s) => make(T("Duration"), "duration", UNITS.get(s.n.name) ?? (LONG_UNITS.get(s.n.name) ?? 0) * 30.436875 * DAY), isTimeBased: (s) => (UNITS.get(s.n.name) ?? DAY) < DAY, isDateBased: (s) => !((UNITS.get(s.n.name) ?? DAY) < DAY), toString: (s) => s.n.name[0] + s.n.name.slice(1).toLowerCase(), name: (s) => s.n.name },
  dateformat: { toPattern: (s) => s.n, applyPattern: (s, a) => { [s.n] = a; }, toLocalizedPattern: (s) => s.n, setCalendar: nothing, getCalendar: (s, a, vm) => make(U("GregorianCalendar"), "calendar", vm.world.startTime), set2DigitYearStart: nothing, getTimeZone: (s) => (s.zone ??= timezone(HOME)), setLenient: nothing, isLenient: () => true, setDateFormatSymbols: nothing, clone: (s) => make(s.type, "dateformat", s.n) },
  position: { getIndex: (s) => s.n.at, setIndex: (s, a) => { [s.n.at] = a; }, getErrorIndex: (s) => s.n.wrong, setErrorIndex: (s, a) => { [s.n.wrong] = a; }, toString: (s) => `java.text.ParsePosition[index=${s.n.at},errorIndex=${s.n.wrong}]` },
  choice: { format: (s, a) => { const value = Number(a[0]?.n ?? a[0]); let found = s.n[0]; for (const one of s.n) if (one.open ? value > one.from : value >= one.from) found = one; return found?.text ?? ""; }, getFormats: (s) => new JArray("[Ljava/lang/Object;", s.n.map((one) => one.text)) },
  summary: { toString: summaryText, accept: (s, a) => { s.n.push(Number(a[0])); }, combine: (s, a) => { s.n.push(...a[0].n); } },
  uuid: { version: (s) => parseInt(s.n[14], 16), variant: (s) => { const top = parseInt(s.n[19], 16); return top < 8 ? 0 : top < 12 ? 2 : top < 14 ? 6 : 7; }, hashCode: (s, a, vm) => vm.world.contentHash(vm, s), compareTo: (s, a) => { const half = (text, i) => BigInt.asIntN(64, BigInt(`0x${text.replaceAll("-", "").slice(i, i + 16)}`)); for (const i of [0, 16]) { const [x, y] = [half(s.n, i), half(a[0].n, i)]; if (x !== y) return x < y ? -1 : 1; } return 0; } },
  bits: { toString: (s) => `{${[...s.n].sort((x, y) => x - y).join(", ")}}`, nextClearBit: (s, a) => { let at = a[0]; while (s.n.has(at)) at++; return at; }, previousSetBit: (s, a) => { let at = a[0]; while (at >= 0 && !s.n.has(at)) at--; return at; }, previousClearBit: (s, a) => { let at = a[0]; while (at >= 0 && s.n.has(at)) at--; return at; }, size: (s) => Math.max(64, Math.ceil((Math.max(-1, ...s.n) + 1) / 64) * 64), equals: (s, a) => a[0]?.kind === "bits" && a[0].n.size === s.n.size && [...s.n].every((one) => a[0].n.has(one)), intersects: (s, a) => [...s.n].some((one) => a[0].n.has(one)) },
  in: { skipNBytes: (s, a, vm) => { const next = s.n.at + Number(a[0]); if (next > s.n.data.length) throw vm.error(J("io/EOFException")); s.n.at = Math.max(s.n.at, next); }, readDouble: (s, a, vm) => bitsDouble(vm.invoke(s, "readLong", [])), readFloat: (s, a, vm) => bitsFloat(vm.invoke(s, "readInt", [])) },
  out: { writeChar: (s, a, vm) => { vm.invoke(s, "write", [vm.bytes(Uint8Array.of(a[0] >> 8, a[0])), 0, 2]); }, writeChars: (s, a, vm) => { const text = show(vm, a[0]), bytes = new Uint8Array(text.length * 2); for (let i = 0; i < text.length; i++) { bytes[i * 2] = text.charCodeAt(i) >> 8; bytes[i * 2 + 1] = text.charCodeAt(i); } vm.invoke(s, "write", [vm.bytes(bytes), 0, bytes.length]); }, writeFloat: (s, a, vm) => { vm.invoke(s, "writeInt", [floatBits(a[0]) | 0]); } },
  reader: { read: (s, a, vm, ref) => { if (a[0]?.kind !== "cells") return KINDS.get("reader").get("read")(s, a, vm, ref); const { n } = a[0], count = Math.min(n.limit - n.at, s.n.text.length - s.n.at); if (count <= 0) return n.limit === n.at ? 0 : -1; for (let i = 0; i < count; i++) n.store(n.at++, s.n.text.charCodeAt(s.n.at++)); return count; }, markSupported: () => true, skip: (s, a) => { const count = Math.min(Number(a[0]), s.n.text.length - s.n.at); s.n.at += count; return BigInt(count); } },
  throwable: { getMessage: (s) => s.n.message || null, getLocalizedMessage: (s) => s.n.message || null },
  stream: { toList: (s) => sealed(list(s.n.map((one) => one ?? 0))), flatMap: (s, a, vm) => stream(s.n.flatMap((one) => { const part = run(vm, a[0], "apply", one); return part?.kind === "stream" ? part.n : part ? items(vm, part) : []; }), s.letter), collect: (s, a, vm, ref) => { if (a.length > 1) { const out = run(vm, a[0], "get"); for (const one of s.n) run(vm, a[1], "accept", out, one); return out; } return COLLECT(s, a, vm, ref); }, asLongStream: (s) => stream(s.n.map((one) => BigInt(one)), "J") },
  method: { getDefaultValue: (s, a, vm) => vm.world.defaultOf?.(vm, s) ?? null },
});
const COLLECT = (s, a, vm, ref) => JAVA_KINDS.get("stream").get("collect")(s, a, vm, ref);

const levelNamed = (vm, name) => { const known = levels.get(name) ?? [...levels.values()].find((one) => String(one.n.value) === name); if (known) return known; if (/^-?\d+$/.test(name)) return level(name, Number(name)); throw vm.error(J("lang/IllegalArgumentException"), `Bad level "${name}"`); };
const element = (letter) => ({ [`get${letter[0]}`]: (s, a, vm) => { inside(vm, a); return vm.fromRaw(letter[1], a[0].data[a[1]]); }, [`set${letter[0]}`]: (s, a, vm) => { inside(vm, a); a[0].data[a[1]] = vm.toRaw(a[0].type.slice(1), /[JFD]/.test(a[0].type[1]) && letter[1] !== a[0].type[1] ? (a[0].type[1] === "J" ? BigInt(a[2]) : Number(a[2])) : a[2]); } });
const inside = (vm, a) => { if (!(a[0] instanceof JArray)) throw vm.error(J("lang/IllegalArgumentException"), "Argument is not an array"); if (a[1] < 0 || a[1] >= a[0].data.length) throw vm.error(J("lang/ArrayIndexOutOfBoundsException"), `Index ${a[1]} out of bounds for length ${a[0].data.length}`); };
const FLAGS = [["Public", 1], ["Protected", 4], ["Private", 2], ["Abstract", 0x400], ["Static", 8], ["Final", 16], ["Transient", 0x80], ["Volatile", 0x40], ["Synchronized", 0x20], ["Native", 0x100], ["Strict", 0x800], ["Interface", 0x200]];
const collector = (action) => make(U("stream/Collector"), "collector", action);
const inner = (vm, one, values) => (one?.kind === "collector" ? one.n(vm, values) : COLLECT({ n: values, kind: "stream", letter: "" }, [one], vm, {}));
const average = (name) => (s, a) => collector((vm, values) => box("D", values.length ? values.reduce((sum, one) => sum + Number(run(vm, a[0], name, one)), 0) / values.length : 0));
const summing = (type, name) => (s, a) => collector((vm, values) => make(U(`${type}SummaryStatistics`), "summary", values.map((one) => Number(run(vm, a[0], name, one)))));

export function apiCalls(calls) {
  const H = new Map();
  sortCall = calls.get(`${U("Arrays")}.sort`);
  const B = J("math/BigInteger");
  const start = calls.get(`${B}.<init>`);
  define(H, B, { "<init>": (s, a, vm, ref) => { if (typeof a[0] === "string") { const base = a[1] ?? 10, text = a[0].replace(/^\+/, ""), digitsOf = text.replace(/^-/, ""); if (!digitsOf || !new RegExp(`^[${"0123456789abcdefghijklmnopqrstuvwxyz".slice(0, base)}]+$`, "i").test(digitsOf)) throw vm.error(J("lang/NumberFormatException"), digitsOf ? `For input string: "${a[0]}"` : "Zero length BigInteger"); let value = 0n; if (base === 10) value = BigInt(digitsOf); else if (base === 16) value = BigInt(`0x${digitsOf}`); else for (const one of digitsOf) value = value * BigInt(base) + BigInt(parseInt(one, base)); s.kind = "big"; s.n = text[0] === "-" ? -value : value; return; } if (typeof a[0] === "number" && a[1]?.type !== "[B") { s.kind = "big"; let value = 0n; for (let i = 0; i < a[0]; i += 32) value = (value << 32n) | BigInt((a[1] ? vm.invoke(a[1], "nextInt", []) : 7) >>> 0); s.n = a[0] > 0 ? BigInt.asUintN(a[0], value) : 0n; if (a.length > 2 && a[0] > 1) { s.n |= (1n << BigInt(a[0] - 1)) | 1n; while (!isPrime(s.n)) { s.n += 2n; vm.charge(500); } } return; } start(s, a, vm, ref); }, probablePrime: (s, a, vm) => { const out = new JObject(B); H.get(`${B}.<init>`)(out, [a[0], 1, a[1]], vm, {}); return out; }, valueOf: (s, a) => big(BigInt(a[0])) });
  define(H, J("lang/Character"), CHARACTER);
  define(H, [J("lang/Math"), J("lang/StrictMath")], MATH);
  define(H, J("lang/Long"), LONG);
  define(H, J("lang/Integer"), INTEGER);
  define(H, [J("lang/Double"), J("lang/Float")], REAL);
  define(H, U("Arrays"), ARRAYS);
  define(H, J("nio/CharBuffer"), { wrap: (s, a, vm) => { if (!(a[0] instanceof JArray)) return letters(show(vm, a[0]).slice(a[1] ?? 0, a[2])); const out = cellsOf("C", a[0]); if (a.length > 1) Object.assign(out.n, { at: a[1], limit: a[1] + a[2] }); return out; } });
  for (const [letter, [name, Store]] of LETTER) define(H, J(`nio/${name}`), { allocate: (s, a) => cellsOf(letter, new JArray(`[${letter}`, new Store(a[0]))), ...(letter === "C" ? {} : { wrap: (s, a) => { const out = cellsOf(letter, a[0]); if (a.length > 1) Object.assign(out.n, { at: a[1], limit: a[1] + a[2] }); return out; } }) });
  define(H, J("nio/ByteBuffer"), { allocateDirect: (s, a, vm) => { const out = newBuffer(unsigned(vm.newArray("[B", a[0]))); out.n.direct = true; return out; } });
  define(H, J("nio/charset/CoderResult"), { malformedForLength: (s, a) => result("MALFORMED", a[0]), unmappableForLength: (s, a) => result("UNMAPPABLE", a[0]) });
  define(H, U("regex/Matcher"), { quoteReplacement: (s, a, vm) => show(vm, a[0]).replace(/[\\$]/g, "\\$&") });
  define(H, U("logging/Level"), { parse: (s, a, vm) => levelNamed(vm, show(vm, a[0])), "<init>": init("level", (a) => ({ name: a[0], value: a[1] })) });
  define(H, U("logging/LogRecord"), { "<init>": init("logrecord", (a, vm) => ({ Level: a[0], Message: a[1], Millis: BigInt(Math.trunc(vm.world.startTime + vm.now)) })) });
  define(H, U("logging/Formatter"), { formatMessage: (s, a, vm) => { const record = a[0], text = vm.invoke(record, "getMessage", []) ?? "null", values = vm.invoke(record, "getParameters", []); return values && /\{[0-9]/.test(text) ? vm.world.fill(vm, text, items(vm, values)) : text; }, getHead: () => "", getTail: () => "", "<init>": nothing });
  define(H, U("concurrent/locks/ReentrantReadWriteLock"), { isWriteLocked: (s) => Boolean(s.writing?.held), isWriteLockedByCurrentThread: (s) => Boolean(s.writing?.held), getReadLockCount: (s) => s.reading?.held ?? 0, getReadHoldCount: (s) => s.reading?.held ?? 0, getWriteHoldCount: (s) => s.writing?.held ?? 0 });
  define(H, T("Period"), { of: (s, a) => period(a[0], a[1], a[2]), ofDays: (s, a) => period(0, 0, a[0]), ofWeeks: (s, a) => period(0, 0, a[0] * 7), ofMonths: (s, a) => period(0, a[0], 0), ofYears: (s, a) => period(a[0], 0, 0), between: (s, a) => between(a[0].n, a[1].n), from: (s, a) => a[0], parse: (s, a, vm) => { const match = /^([+-]?)P(?:([+-]?\d+)Y)?(?:([+-]?\d+)M)?(?:([+-]?\d+)W)?(?:([+-]?\d+)D)?$/i.exec(show(vm, a[0])); if (!match) throw vm.error(T("format/DateTimeParseException"), "Text cannot be parsed to a Period"); const sign = match[1] === "-" ? -1 : 1; return period(sign * Number(match[2] ?? 0), sign * Number(match[3] ?? 0), sign * (Number(match[4] ?? 0) * 7 + Number(match[5] ?? 0))); } });
  define(H, T("YearMonth"), { of: (s, a) => yearMonth(a[0], typeof a[1] === "number" ? a[1] : a[1]?.n?.i ?? 1), now: (s, a, vm) => { const date = new Date(vm.world.startTime + vm.now); return yearMonth(date.getUTCFullYear(), date.getUTCMonth() + 1); }, from: (s, a) => { if (a[0]?.kind === "yearmonth") return a[0]; const date = new Date(a[0].n); return yearMonth(date.getUTCFullYear(), date.getUTCMonth() + 1); }, parse: (s, a, vm) => { const match = /^(\d{4})-(\d\d)$/.exec(show(vm, a[0])); if (!match) throw vm.error(T("format/DateTimeParseException"), show(vm, a[0])); return yearMonth(Number(match[1]), Number(match[2])); } });
  define(H, U("TimeZone"), { getDefault: () => timezone(HOME), getTimeZone: (s, a, vm) => timezone(typeof a[0] === "string" ? a[0] : a[0]?.n ?? "GMT"), getAvailableIDs: () => new JArray("[Ljava/lang/String;", ["UTC", "GMT", "Europe/London", "Europe/Berlin", "Europe/Budapest", "America/New_York", "America/Los_Angeles", "Asia/Tokyo"]) });
  define(H, U("SimpleTimeZone"), { "<init>": init("timezone", (a) => ({ id: a[1], offset: a[0] })) });
  define(H, U("Calendar"), { getInstance: (s, a, vm) => make(U("GregorianCalendar"), "calendar", vm.world.startTime + vm.now), "<init>": init("calendar", (a, vm) => vm.world.startTime + vm.now) });
  define(H, U("GregorianCalendar"), { "<init>": init("calendar", (a, vm) => (typeof a[0] === "number" ? Date.UTC(a[0], a[1], a[2], a[3] ?? 0, a[4] ?? 0, a[5] ?? 0) : vm.world.startTime + vm.now)), from: (s, a) => make(U("GregorianCalendar"), "calendar", a[0].n) });
  const TASKS = ["ForkJoinTask", "RecursiveTask", "RecursiveAction"].map((name) => U(`concurrent/${name}`));
  const work = (vm, task) => { if (!task.task) { task.task = { value: null }; task.task.value = vm.invoke(task, vm.methodNamed(task.cls, "compute", 0) ? "compute" : "run", []); } return task.task.value; };
  define(H, TASKS, { "<init>": nothing, fork: itself, join: (s, a, vm) => work(vm, s), get: (s, a, vm) => work(vm, s), invoke: (s, a, vm) => work(vm, s), isDone: (s) => Boolean(s.task), isCompletedNormally: (s) => Boolean(s.task), isCompletedAbnormally: () => false, isCancelled: () => false, cancel: () => false, getRawResult: (s) => s.task?.value ?? null, invokeAll: (s, a, vm) => { const all = a.length === 1 && a[0]?.kind === "list" || a[0] instanceof JArray ? items(vm, a[0]) : a; for (const one of all) work(vm, one); return a[0]; }, getQueuedTaskCount: () => 0, getSurplusQueuedTaskCount: () => 0, inForkJoinPool: () => true, getPool: () => null });
  define(H, U("concurrent/ForkJoinPool"), { invoke: (s, a, vm) => work(vm, a[0]), getParallelism: () => 7, getCommonPoolParallelism: () => 7, awaitQuiescence: () => true });
  define(H, [U("Collection"), U("List"), U("Set"), U("Queue"), U("Deque")], { stream: (s, a, vm) => stream(items(vm, s)), parallelStream: (s, a, vm) => stream(items(vm, s)), spliterator: (s, a, vm) => make(U("Spliterator"), "splitter", { values: items(vm, s), at: 0 }) });
  const named = calls.get(`${U("UUID")}.nameUUIDFromBytes`), halves = (high, low) => { const all = [high, low].map((one) => BigInt.asUintN(64, one).toString(16).padStart(16, "0")).join(""); return `${all.slice(0, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}-${all.slice(16, 20)}-${all.slice(20)}`; };
  define(H, U("UUID"), { fromString: (s, a, vm) => { const found = /^([0-9a-f]{1,8})-([0-9a-f]{1,4})-([0-9a-f]{1,4})-([0-9a-f]{1,4})-([0-9a-f]{1,12})$/i.exec(a[0] ?? ""); if (!found) throw vm.error(J("lang/IllegalArgumentException"), `Invalid UUID string: ${a[0]}`); return make(U("UUID"), "uuid", found.slice(1).map((one, i) => one.toLowerCase().padStart([8, 4, 4, 4, 12][i], "0")).join("-")); }, "<init>": init("uuid", (a) => halves(a[0], a[1])), nameUUIDFromBytes: (s, a, vm, ref) => { const made = named(s, a, vm, ref), all = made.n.replaceAll("-", ""), top = ((parseInt(all.slice(16, 18), 16) & 0x3f) | 0x80).toString(16); return make(U("UUID"), "uuid", `${all.slice(0, 8)}-${all.slice(8, 12)}-3${all.slice(13, 16)}-${top}${all.slice(18, 20)}-${all.slice(20)}`); } });
  define(H, J("lang/String"), { compareTo: (s, a) => { const x = String(s), y = String(a[0]), count = Math.min(x.length, y.length); for (let i = 0; i < count; i++) if (x.charCodeAt(i) !== y.charCodeAt(i)) return x.charCodeAt(i) - y.charCodeAt(i); return x.length - y.length; }, translateEscapes: (s) => s.replace(/\\(?:([0-3]?[0-7]{1,2})|\r?\n|([\s\S]))/g, (whole, octal, one) => (octal ? String.fromCharCode(parseInt(octal, 8)) : one ? new Map([["n", "\n"], ["t", "\t"], ["r", "\r"], ["b", "\b"], ["f", "\f"], ["s", " "]]).get(one) ?? one : "")) });
  define(H, U("Scanner"), { "<init>": startScanner });
  define(H, U("zip/Inflater"), { "<init>": init("inflater", (a) => ({ input: new Uint8Array(), out: null, at: 0, bare: isMore(a[0]) })) });
  define(H, J("text/ParsePosition"), { "<init>": init("position", (a) => ({ at: a[0], wrong: -1 })) });
  define(H, J("text/ChoiceFormat"), { "<init>": init("choice", (a) => (typeof a[0] === "string" ? a[0].split("|").map((one) => { const match = /^\s*([^#<≤]+)([#<≤])([\s\S]*)$/.exec(one); return match ? { from: match[1].trim() === "∞" ? Infinity : Number(match[1]), open: match[2] === "<", text: match[3] } : { from: 0, open: false, text: one }; }) : [...a[0].data].map((from, i) => ({ from, open: false, text: a[1].data[i] })))) });
  define(H, J("lang/reflect/Array"), Object.assign({}, ...[["Int", "I"], ["Long", "J"], ["Byte", "B"], ["Short", "S"], ["Char", "C"], ["Float", "F"], ["Double", "D"], ["Boolean", "Z"]].map(element), { get: (s, a, vm) => { inside(vm, a); return wrapFor(a[0].type.slice(1), vm.fromRaw(a[0].type.slice(1), a[0].data[a[1]])); }, set: (s, a, vm) => { inside(vm, a); a[0].data[a[1]] = vm.toRaw(a[0].type.slice(1), unwrap(a[0].type.slice(1), a[2])) ?? 0; }, getLength: (s, a, vm) => { if (!(a[0] instanceof JArray)) throw vm.error(J("lang/IllegalArgumentException"), "Argument is not an array"); return a[0].data.length; } }));
  define(H, J("lang/reflect/Modifier"), { ...Object.fromEntries(FLAGS.map(([name, bit]) => [`is${name}`, (s, a) => (a[0] & bit) !== 0])), toString: (s, a) => FLAGS.filter(([, bit]) => a[0] & bit).map(([name]) => (name === "Strict" ? "strictfp" : name.toLowerCase())).join(" ") });
  define(H, U("stream/Collectors"), { averagingInt: average("applyAsInt"), averagingLong: average("applyAsLong"), averagingDouble: average("applyAsDouble"), summarizingInt: summing("Int", "applyAsInt"), summarizingLong: summing("Long", "applyAsLong"), summarizingDouble: summing("Double", "applyAsDouble"), teeing: (s, a) => collector((vm, values) => run(vm, a[2], "apply", inner(vm, a[0], values), inner(vm, a[1], values))), flatMapping: (s, a) => collector((vm, values) => inner(vm, a[1], values.flatMap((one) => run(vm, a[0], "apply", one)?.n ?? []))), filtering: (s, a) => collector((vm, values) => inner(vm, a[1], values.filter((one) => run(vm, a[0], "test", one)))) });
  define(H, [U("IntSummaryStatistics"), U("LongSummaryStatistics"), U("DoubleSummaryStatistics")], { "<init>": init("summary", () => []) });
  define(H, T("temporal/ChronoUnit"), { valueOf: (s, a) => unitOf(a[0]), values: () => new JArray(`[${T("temporal/ChronoUnit")}`, UNIT_NAMES.map(unitOf)) });
  return H;
}
const UNIT_NAMES = ["NANOS", "MICROS", "MILLIS", "SECONDS", "MINUTES", "HOURS", "HALF_DAYS", "DAYS", "WEEKS", "MONTHS", "YEARS", "DECADES", "CENTURIES", "MILLENNIA", "ERAS", "FOREVER"];
const units = new Map();
const unitOf = (name) => { if (!units.has(name)) units.set(name, make(T("temporal/ChronoUnit"), "chronounit", { name, ordinal: UNIT_NAMES.indexOf(name) })); return units.get(name); };
const ACTIONS = ["IGNORE", "REPLACE", "REPORT"];
const noCase = () => make(J("lang/String$CaseInsensitiveComparator"), "fn", (name, [x, y]) => (name === "compare" ? (([one, two]) => (one < two ? -1 : one > two ? 1 : 0))([String(x).toUpperCase().toLowerCase(), String(y).toUpperCase().toLowerCase()]) : null));

export const API_STATICS = new Map([
  [`${J("math/BigInteger")}.TWO`, () => big(2n)], [`${J("math/BigInteger")}.TEN`, () => big(10n)], [`${J("math/BigInteger")}.ONE`, () => big(1n)], [`${J("math/BigInteger")}.ZERO`, () => big(0n)], [`${J("lang/String")}.CASE_INSENSITIVE_ORDER`, noCase], [`${T("Period")}.ZERO`, () => period(0, 0, 0)],
  [`${J("nio/charset/CoderResult")}.UNDERFLOW`, () => result("UNDERFLOW")], [`${J("nio/charset/CoderResult")}.OVERFLOW`, () => result("OVERFLOW")], ...ACTIONS.map((name, i) => [`${J("nio/charset/CodingErrorAction")}.${name}`, () => make(J("nio/charset/CodingErrorAction"), "enum", { name, ordinal: i })]),
  ...NAMED_LEVELS.map(([name]) => [`${U("logging/Level")}.${name}`, () => levels.get(name)]), ...UNIT_NAMES.map((name) => [`${T("temporal/ChronoUnit")}.${name}`, () => unitOf(name)]),
]);
