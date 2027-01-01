const rotl = (x, n) => (x << n) | (x >>> (32 - n));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

function padded(data, big) {
  const size = ((data.length + 72) >> 6) << 6, out = new Uint8Array(size), view = new DataView(out.buffer);
  out.set(data);
  out[data.length] = 0x80;
  const low = (data.length * 8) >>> 0, high = Math.floor(data.length / 536870912);
  view.setUint32(size - 8, big ? high : low, !big);
  view.setUint32(size - 4, big ? low : high, !big);
  return view;
}
function finish(words, big) {
  const out = new Uint8Array(words.length * 4), view = new DataView(out.buffer);
  words.forEach((w, i) => view.setUint32(i * 4, w, !big));
  return out;
}

const SINES = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);
const TURNS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
export function md5(data) {
  const view = padded(data, false), state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let at = 0; at < view.byteLength; at += 64) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = [i, 5 * i + 1, 3 * i + 5, 7 * i][round] & 15;
      const sum = (a + f + SINES[i] + view.getInt32(at + g * 4, true)) | 0;
      a = d; d = c; c = b;
      b = (b + rotl(sum, TURNS[round * 4 + (i & 3)])) | 0;
    }
    [a, b, c, d].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return finish(state, false);
}

export function sha1(data) {
  const view = padded(data, true), state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0], w = new Int32Array(80);
  for (let at = 0; at < view.byteLength; at += 64) {
    for (let i = 0; i < 80; i++) w[i] = i < 16 ? view.getInt32(at + i * 4) : rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = state;
    for (let i = 0; i < 80; i++) {
      const round = Math.floor(i / 20);
      const f = round === 0 ? (b & c) | (~b & d) : round === 2 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const next = (rotl(a, 5) + f + e + [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][round] + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = next;
    }
    [a, b, c, d, e].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return finish(state, true);
}

const primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const fraction = (x) => ((x - Math.floor(x)) * 4294967296) | 0;
const ROUND = primes.map((p) => fraction(Math.cbrt(p)));
const START = primes.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
export function sha256(data) {
  const view = padded(data, true), state = [...START], w = new Int32Array(64);
  for (let at = 0; at < view.byteLength; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getInt32(at + i * 4); continue; }
      const x = w[i - 15], y = w[i - 2];
      w[i] = (w[i - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + w[i - 7] + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, h] = state;
    for (let i = 0; i < 64; i++) {
      const one = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + ROUND[i] + w[i]) | 0;
      const two = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return finish(state, true);
}

export function rc4(key, data) {
  const box = Uint8Array.from({ length: 256 }, (_, i) => i), out = new Uint8Array(data.length);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + box[i] + key[i % key.length]) & 255; [box[i], box[j]] = [box[j], box[i]]; }
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255; j = (j + box[i]) & 255;
    [box[i], box[j]] = [box[j], box[i]];
    out[n] = data[n] ^ box[(box[i] + box[j]) & 255];
  }
  return out;
}

const SUB = new Uint8Array(256), BACK = new Uint8Array(256);
for (let p = 1, q = 1, first = true; first || p !== 1; first = false) {
  p = (p ^ (p << 1) ^ (p & 128 ? 0x11b : 0)) & 255;
  q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
  if (q & 128) q ^= 9;
  SUB[p] = (q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4) ^ 0x63) & 255;
}
SUB[0] = 0x63;
SUB.forEach((v, i) => { BACK[v] = i; });
const twice = (x) => ((x << 1) ^ (x & 128 ? 0x11b : 0)) & 255;
const times = (x, n) => { let out = 0; for (; n; n >>= 1, x = twice(x)) if (n & 1) out ^= x; return out; };

function schedule(key) {
  const words = key.length / 4, rounds = words + 6, out = new Uint8Array(16 * (rounds + 1));
  out.set(key);
  for (let i = words, power = 1; i < 4 * (rounds + 1); i++) {
    let part = [...out.subarray(i * 4 - 4, i * 4)];
    if (i % words === 0) { part = [SUB[part[1]] ^ power, SUB[part[2]], SUB[part[3]], SUB[part[0]]]; power = twice(power); } else if (words > 6 && i % words === 4) part = part.map((b) => SUB[b]);
    part.forEach((b, n) => { out[i * 4 + n] = out[(i - words) * 4 + n] ^ b; });
  }
  return { rounds, keys: out };
}
function seal({ rounds, keys }, block) {
  let s = block.map((b, i) => b ^ keys[i]);
  for (let r = 1; r <= rounds; r++) {
    const t = new Uint8Array(16);
    for (let i = 0; i < 16; i++) t[i] = SUB[s[(i + (i % 4) * 4) % 16]];
    if (r < rounds) for (let i = 0; i < 16; i += 4) { const [a, b, c, d] = t.subarray(i, i + 4), all = a ^ b ^ c ^ d; t[i] ^= all ^ twice(a ^ b); t[i + 1] ^= all ^ twice(b ^ c); t[i + 2] ^= all ^ twice(c ^ d); t[i + 3] ^= all ^ twice(d ^ a); }
    s = t.map((b, i) => b ^ keys[r * 16 + i]);
  }
  return s;
}
const TIMES = Object.fromEntries([9, 11, 13, 14].map((n) => [n, Uint8Array.from({ length: 256 }, (_, x) => times(x, n))]));
function unseal({ rounds, keys }, block) {
  let s = block.map((b, i) => b ^ keys[rounds * 16 + i]);
  for (let r = rounds - 1; r >= 0; r--) {
    const t = new Uint8Array(16);
    for (let i = 0; i < 16; i++) t[(i + (i % 4) * 4) % 16] = BACK[s[i]];
    s = t.map((b, i) => b ^ keys[r * 16 + i]);
    if (r) for (let i = 0; i < 16; i += 4) { const [a, b, c, d] = s.slice(i, i + 4); for (let n = 0; n < 4; n++) { const [w, x, y, z] = [a, b, c, d, a, b, c].slice(n); s[i + n] = TIMES[14][w] ^ TIMES[11][x] ^ TIMES[13][y] ^ TIMES[9][z ?? [a, b, c, d][(n + 3) % 4]]; } }
  }
  return s;
}

export function aesDecrypt(key, data, mode = "cbc", start = new Uint8Array(16)) {
  const plan = schedule(key), out = new Uint8Array(data.length);
  if (mode === "block") return seal(plan, data);
  if (mode === "gcm-first") { const counter = new Uint8Array(16); counter.set(start.subarray(0, 12)); counter[15] = 1; return seal(plan, counter); }
  if (mode === "gcm") {
    const counter = new Uint8Array(16), view = new DataView(counter.buffer);
    counter.set(start.subarray(0, 12));
    for (let at = 0; at < data.length; at += 16) { view.setUint32(12, 2 + at / 16); const pad = seal(plan, counter); for (let i = at; i < Math.min(at + 16, data.length); i++) out[i] = data[i] ^ pad[i - at]; }
    return out;
  }
  let last = start;
  for (let at = 0; at + 16 <= data.length; at += 16) {
    const block = data.slice(at, at + 16), plain = unseal(plan, block);
    if (mode === "cbc") for (let i = 0; i < 16; i++) plain[i] ^= last[i] ?? 0;
    out.set(plain, at);
    last = block;
  }
  return out;
}
export function aesEncrypt(key, data, mode = "cbc", start = new Uint8Array(16)) {
  const plan = schedule(key), out = new Uint8Array(data.length);
  let last = start;
  for (let at = 0; at + 16 <= data.length; at += 16) {
    const block = data.slice(at, at + 16);
    if (mode === "cbc") for (let i = 0; i < 16; i++) block[i] ^= last[i] ?? 0;
    last = seal(plan, block);
    out.set(last, at);
  }
  return out;
}

const bigFrom = (bytes) => BigInt(`0x${[...bytes].map((value) => value.toString(16).padStart(2, "0")).join("") || "0"}`);
const HASH_NAMES = { 16: "3020300c06082a864886f70d020505000410", 20: "3021300906052b0e03021a05000414", 32: "3031300d060960864801650304020105000420" };
export function rsaSigned(modulus, exponent, signature, digest) {
  const n = bigFrom(modulus);
  let base = bigFrom(signature), result = 1n;
  if (!n || base >= n) return false;
  for (let left = exponent; left; left = Math.floor(left / 2)) { if (left % 2) result = (result * base) % n; base = (base * base) % n; }
  const shown = result.toString(16).padStart(modulus.length * 2, "0"), hash = [...digest].map((value) => value.toString(16).padStart(2, "0")).join("");
  return [HASH_NAMES[digest.length] ?? "", ""].some((name) => shown === `0001${"ff".repeat(Math.max(0, modulus.length - 3 - (name.length + hash.length) / 2))}00${name}${hash}`);
}
