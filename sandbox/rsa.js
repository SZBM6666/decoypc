import { digest } from "./phone-crypto.js";
import { utf8 } from "./shells.js";

export const inverse = (value, modulus) => { let [r0, r1, s0, s1] = [((value % modulus) + modulus) % modulus, modulus, 1n, 0n]; while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; } return r0 === 1n ? ((s0 % modulus) + modulus) % modulus : null; };
export const power = (value, exponent, modulus) => { let base = ((value % modulus) + modulus) % modulus, out = 1n % modulus; for (; exponent > 0n; exponent >>= 1n) { if (exponent & 1n) out = (out * base) % modulus; base = (base * base) % modulus; } return out; };
const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
export const isPrime = (n) => {
  if (n < 0n) n = -n;
  if (n < 2n) return false;
  for (const one of SMALL) if (n % one === 0n) return n === one;
  let odd = n - 1n, twos = 0;
  while (!(odd & 1n)) { odd >>= 1n; twos++; }
  search: for (const one of SMALL) {
    let x = power(one, odd, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < twos; i++) { x = (x * x) % n; if (x === n - 1n) continue search; }
    return false;
  }
  return true;
};
export const EMPTY = new Uint8Array();
export const joined = (parts) => { const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0)); let at = 0; for (const one of parts) { out.set(one, at); at += one.length; } return out; };
export const numberOf = (bytes) => { let text = "0x0"; for (const one of bytes) text += one.toString(16).padStart(2, "0"); return BigInt(text); };
export const bytesOf = (n, size = 0) => { let hex = n.toString(16); if (hex.length % 2) hex = `0${hex}`; const out = Uint8Array.from(hex.match(/../g), (one) => parseInt(one, 16)); if (out.length >= size) return out; const wide = new Uint8Array(size); wide.set(out, size - out.length); return wide; };

export const der = (tag, ...parts) => { const body = joined(parts), size = body.length; return joined([size < 128 ? Uint8Array.of(tag, size) : size < 256 ? Uint8Array.of(tag, 0x81, size) : Uint8Array.of(tag, 0x82, size >> 8, size & 255), body]); };
export const whole = (n) => { const bytes = bytesOf(n); return der(2, bytes[0] > 127 ? joined([Uint8Array.of(0), bytes]) : bytes); };
const RSA_ID = Uint8Array.of(0x30, 13, 6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 13, 1, 1, 1, 5, 0);
export function readDer(bytes, at = 0) {
  const tag = bytes[at++];
  let size = bytes[at++];
  if (size > 127) { let count = size & 127; if (count > 4) throw new RangeError("size"); size = 0; while (count--) size = size * 256 + bytes[at++]; }
  if (!(size >= 0) || at + size > bytes.length) throw new RangeError("size");
  return { tag, from: at, end: at + size, body: bytes.subarray(at, at + size) };
}
export const children = (bytes) => { const out = []; for (let at = 0; at < bytes.length && out.length < 40;) { const one = readDer(bytes, at); out.push(one); at = one.end; } return out; };
const isRsa = (one) => one?.tag === 0x30 && one.body.subarray(2, 11).every((value, i) => value === RSA_ID[4 + i]);
export function publicFrom(bytes) {
  const [id, bits] = children(readDer(bytes).body);
  if (!isRsa(id)) return null;
  const [n, e] = children(readDer(bits.body, 1).body);
  return { n: numberOf(n.body), e: numberOf(e.body) };
}
export function privateFrom(bytes) {
  const parts = children(readDer(bytes).body);
  const inside = parts[1]?.tag === 0x30 ? (isRsa(parts[1]) ? children(readDer(parts[2].body).body) : null) : parts;
  if (!inside || inside.length < 9) return null;
  const all = inside.slice(1, 9).map((one) => numberOf(one.body));
  return { n: all[0], e: all[1], d: all[2], p: all[3], q: all[4] };
}
export function certificateKey(bytes, deep = 0) {
  if (!bytes.length || deep > 3) return null;
  try { for (const one of children(bytes)) { if (one.tag !== 0x30) continue; const inside = children(one.body); if (isRsa(inside[0]) && inside[1]?.tag === 3) { const [n, e] = children(readDer(inside[1].body, 1).body); return { n: numberOf(n.body), e: numberOf(e.body) }; } const found = certificateKey(one.body, deep + 1); if (found) return found; } } catch (error) { if (!(error instanceof RangeError) && !(error instanceof TypeError)) throw error; }
  return null;
}
export const publicBytes = ({ n, e }) => der(0x30, RSA_ID, der(3, Uint8Array.of(0), der(0x30, whole(n), whole(e))));
export const privateBytes = ({ n, e, d, p, q }) => (p ? der(0x30, whole(0n), RSA_ID, der(4, der(0x30, whole(0n), whole(n), whole(e), whole(d), whole(p), whole(q), whole(d % (p - 1n)), whole(d % (q - 1n)), whole(inverse(q, p))))) : EMPTY);

const SIEVE = (() => { const found = [], hidden = new Uint8Array(4000); for (let i = 2; i < 4000; i++) if (!hidden[i]) { found.push(i); for (let k = i * i; k < 4000; k += i) hidden[k] = 1; } return found; })();
function primeNear(size, seed) {
  const parts = [];
  for (let i = 0; i * 32 < size; i++) parts.push(digest("SHA256", utf8(`${seed}/${size}/${i}`)));
  const bytes = joined(parts).slice(0, size);
  bytes[0] |= 0xc0;
  bytes[size - 1] |= 1;
  const start = numberOf(bytes), rests = SIEVE.map((one) => Number(start % BigInt(one)));
  for (let step = 0; ; step += 2) { if (rests.some((rest, i) => (rest + step) % SIEVE[i] === 0)) continue; const one = start + BigInt(step); if (power(2n, one - 1n, one) === 1n && isPrime(one)) return one; }
}
const made = new Map();
export function rsaPair(size) {
  const bits = Math.max(512, Math.min(4096, size)) >> 4 << 4;
  if (!made.has(bits)) { const p = primeNear(bits >> 4, "first"), q = primeNear(bits >> 4, "second"), e = 65537n, d = inverse(e, (p - 1n) * (q - 1n)); made.set(bits, { n: p * q, e, d, p, q }); }
  return made.get(bits);
}
export const DIGESTS = new Map([["MD5", "3020300c06082a864886f70d020505000410"], ["SHA1", "3021300906052b0e03021a05000414"], ["SHA256", "3031300d060960864801650304020105000420"], ["SHA384", "3041300d060960864801650304020205000430"], ["SHA512", "3051300d060960864801650304020305000440"]].map(([name, hex]) => [name, Uint8Array.from(hex.match(/../g), (one) => parseInt(one, 16))]));
export function signedText(name, data, size) {
  const wanted = (/^([\w-]+?)with/i.exec(name)?.[1] ?? "SHA256").toUpperCase().replace("-", ""), kind = DIGESTS.has(wanted) ? wanted : "SHA256", body = joined([DIGESTS.get(kind), digest(kind, data)]);
  return joined([Uint8Array.of(0, 1), new Uint8Array(Math.max(0, size - 3 - body.length)).fill(0xff), Uint8Array.of(0), body]);
}
