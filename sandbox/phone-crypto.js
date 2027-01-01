import { digest as wideDigest } from "./js-crypto.js";

const rotl = (v, n) => (v << n) | (v >>> (32 - n));
const rotr = (v, n) => (v >>> n) | (v << (32 - n));

function padded(bytes, block, big) {
  const extra = block === 128 ? 17 : 9;
  const total = Math.ceil((bytes.length + extra) / block) * block;
  const out = new Uint8Array(total);
  out.set(bytes);
  out[bytes.length] = 0x80;
  const view = new DataView(out.buffer);
  const bits = bytes.length * 8;
  if (big) { view.setUint32(total - 8, Math.floor(bits / 2 ** 32)); view.setUint32(total - 4, bits >>> 0); }
  else { view.setUint32(total - 8, bits >>> 0, true); view.setUint32(total - 4, Math.floor(bits / 2 ** 32), true); }
  return { view, total };
}
function output(words, little = false) {
  const out = new Uint8Array(words.length * 4);
  const view = new DataView(out.buffer);
  words.forEach((w, i) => view.setUint32(i * 4, w >>> 0, little));
  return out;
}

const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
export function md5(bytes) {
  const { view, total } = padded(bytes, 64, false);
  const h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let at = 0; at < total; at += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = round === 0 ? i : round === 1 ? (5 * i + 1) % 16 : round === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const next = (a + f + MD5_K[i] + view.getInt32(at + g * 4, true)) | 0;
      a = d; d = c; c = b;
      b = (b + rotl(next, MD5_S[round * 4 + (i & 3)])) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  }
  return output(h, true);
}

const SHA1_WORDS = new Int32Array(80);
export function sha1(bytes) {
  const { view, total } = padded(bytes, 64, true);
  const w = SHA1_WORDS;
  let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
  for (let at = 0; at < total; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4);
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? ((b & c) | (~b & d)) + 0x5a827999 : i < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : i < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc : (b ^ c ^ d) + 0xca62c1d6;
      const next = (((a << 5) | (a >>> 27)) + f + e + w[i]) | 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = next;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const out = new Uint8Array(20), words = new DataView(out.buffer);
  words.setInt32(0, h0); words.setInt32(4, h1); words.setInt32(8, h2); words.setInt32(12, h3); words.setInt32(16, h4);
  return out;
}

const PRIMES = [];
for (let n = 2; PRIMES.length < 80; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const wideRoot = (prime, cube) => {
  const scaled = BigInt(prime) << (cube ? 192n : 128n);
  let low = 0n, high = 1n << 72n;
  while (low < high) { const mid = (low + high + 1n) >> 1n; if ((cube ? mid * mid * mid : mid * mid) <= scaled) low = mid; else high = mid - 1n; }
  return low & 0xffffffffffffffffn;
};
const K512 = PRIMES.map((p) => wideRoot(p, true));
const H512 = PRIMES.slice(0, 8).map((p) => wideRoot(p, false));
const K256 = K512.slice(0, 64).map((k) => Number(k >> 32n) | 0);
const H256 = H512.map((h) => Number(h >> 32n) | 0);

const SHA256_WORDS = new Int32Array(64), SHA256_ROUND = Int32Array.from(K256);
export function sha256(bytes) {
  const { view, total } = padded(bytes, 64, true);
  const h = Int32Array.from(H256), w = SHA256_WORDS, k = SHA256_ROUND;
  for (let at = 0; at < total; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], last = h[7];
    for (let i = 0; i < 64; i++) {
      const first = (last + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
      const second = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      last = g; g = f; f = e; e = (d + first) | 0; d = c; c = b; b = a; a = (first + second) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += last;
  }
  return output(h);
}

export function sha512(bytes) {
  const { view, total } = padded(bytes, 128, true);
  const mask = 0xffffffffffffffffn;
  const turn = (v, n) => ((v >> n) | (v << (64n - n))) & mask;
  const h = [...H512];
  for (let at = 0; at < total; at += 128) {
    const w = [];
    for (let i = 0; i < 80; i++) {
      if (i < 16) { w.push(view.getBigUint64(at + i * 8)); continue; }
      const a = w[i - 15], b = w[i - 2];
      w.push((w[i - 16] + (turn(a, 1n) ^ turn(a, 8n) ^ (a >> 7n)) + w[i - 7] + (turn(b, 19n) ^ turn(b, 61n) ^ (b >> 6n))) & mask);
    }
    const v = [...h];
    for (let i = 0; i < 80; i++) {
      const [a, b, c, , e, f, g] = v;
      const first = v[7] + (turn(e, 14n) ^ turn(e, 18n) ^ turn(e, 41n)) + ((e & f) ^ (~e & mask & g)) + K512[i] + w[i];
      const second = (turn(a, 28n) ^ turn(a, 34n) ^ turn(a, 39n)) + ((a & b) ^ (a & c) ^ (b & c));
      v.pop(); v.unshift((first + second) & mask); v[4] = (v[4] + first) & mask;
    }
    v.forEach((x, i) => { h[i] = (h[i] + x) & mask; });
  }
  const out = new Uint8Array(64);
  const target = new DataView(out.buffer);
  h.forEach((x, i) => target.setBigUint64(i * 8, x));
  return out;
}

const HASH_NAMES = new Map();
export function digest(name, bytes) {
  let plain = HASH_NAMES.get(name);
  if (plain === undefined) { plain = name.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(?:PBKDF2WITH)?HMAC/, ""); if (HASH_NAMES.size < 100) HASH_NAMES.set(name, plain); }
  if (plain === "MD5") return md5(bytes);
  if (plain === "SHA1" || plain === "SHA") return sha1(bytes);
  if (plain === "SHA512") return sha512(bytes);
  const wide = /^SHA(384|224|512(?:224|256)|3(?:256|512))$/.exec(plain);
  return wide ? wideDigest(wide[1].length === 6 ? `sha512-${wide[1].slice(3)}` : wide[1].length === 4 ? `sha3-${wide[1].slice(1)}` : `sha${wide[1]}`, bytes) : sha256(bytes);
}

export function hmac(name, key, bytes) {
  const block = /SHA3-?512/i.test(name) ? 72 : /SHA3-?256/i.test(name) ? 136 : /512|384/.test(name) ? 128 : 64;
  const short = key.length > block ? digest(name, key) : key;
  const wrap = (mask, content) => { const out = new Uint8Array(block + content.length).fill(mask, 0, block); short.forEach((b, i) => { out[i] ^= b; }); out.set(content, block); return digest(name, out); };
  return wrap(0x5c, wrap(0x36, bytes));
}

export function pbkdf2(name, password, salt, rounds, length) {
  const out = new Uint8Array(length);
  for (let at = 0, block = 1; at < length; block++) {
    const start = new Uint8Array(salt.length + 4);
    start.set(salt);
    new DataView(start.buffer).setUint32(salt.length, block);
    let last = hmac(name, password, start);
    const sum = last.slice();
    for (let i = 1; i < rounds; i++) { last = hmac(name, password, last); for (let j = 0; j < sum.length; j++) sum[j] ^= last[j]; }
    out.set(sum.subarray(0, length - at), at);
    at += sum.length;
  }
  return out;
}

export function rc4(key, bytes) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  const out = new Uint8Array(bytes.length);
  for (let n = 0, i = 0, j = 0; n < bytes.length; n++) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[n] = bytes[n] ^ s[(s[i] + s[j]) & 255]; }
  return out;
}

const double = (b) => ((b << 1) ^ (b & 0x80 ? 0x11b : 0)) & 255;
const times = (a, b) => { let r = 0; for (; b; b >>= 1, a = double(a)) if (b & 1) r ^= a; return r; };
const SBOX = new Uint8Array(256), INVERSE = new Uint8Array(256);
for (let i = 0, p = 1, q = 1; i < 255; i++) {
  p ^= double(p);
  q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
  if (q & 0x80) q ^= 0x09;
  const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
  SBOX[p] = (x ^ 0x63) & 255;
}
SBOX[0] = 0x63;
SBOX.forEach((v, i) => { INVERSE[v] = i; });
const TIMES = Object.freeze([2, 3, 9, 11, 13, 14].reduce((map, n) => map.set(n, Uint8Array.from({ length: 256 }, (_, i) => times(i, n))), new Map()));

function aes(key) {
  const words = key.length / 4;
  const rounds = words + 6;
  const w = new Uint8Array((rounds + 1) * 16);
  w.set(key);
  for (let i = words, r = 1; i < (rounds + 1) * 4; i++) {
    let t = [...w.subarray(i * 4 - 4, i * 4)];
    if (i % words === 0) { t = [SBOX[t[1]] ^ r, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; r = double(r); }
    else if (words > 6 && i % words === 4) t = t.map((b) => SBOX[b]);
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - words) * 4 + j] ^ t[j];
  }
  const mix = new Uint8Array(16);
  const [m2, m3, m9, m11, m13, m14] = [2, 3, 9, 11, 13, 14].map((n) => TIMES.get(n));
  const add = (s, round) => { for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i]; };
  return {
    size: 16,
    encrypt(s) {
      add(s, 0);
      for (let round = 1; round <= rounds; round++) {
        for (let i = 0; i < 16; i++) mix[i] = SBOX[s[(i + (i & 3) * 4) & 15]];
        if (round === rounds) s.set(mix);
        else for (let c = 0; c < 16; c += 4) {
          const [a, b, d, e] = [mix[c], mix[c + 1], mix[c + 2], mix[c + 3]];
          s[c] = m2[a] ^ m3[b] ^ d ^ e; s[c + 1] = a ^ m2[b] ^ m3[d] ^ e; s[c + 2] = a ^ b ^ m2[d] ^ m3[e]; s[c + 3] = m3[a] ^ b ^ d ^ m2[e];
        }
        add(s, round);
      }
    },
    decrypt(s) {
      add(s, rounds);
      for (let round = rounds - 1; round >= 0; round--) {
        for (let i = 0; i < 16; i++) mix[(i + (i & 3) * 4) & 15] = INVERSE[s[i]];
        s.set(mix);
        add(s, round);
        if (round) for (let c = 0; c < 16; c += 4) {
          const [a, b, d, e] = [s[c], s[c + 1], s[c + 2], s[c + 3]];
          s[c] = m14[a] ^ m11[b] ^ m13[d] ^ m9[e]; s[c + 1] = m9[a] ^ m14[b] ^ m11[d] ^ m13[e]; s[c + 2] = m13[a] ^ m9[b] ^ m14[d] ^ m11[e]; s[c + 3] = m11[a] ^ m13[b] ^ m9[d] ^ m14[e];
        }
      }
    },
  };
}

const DES_BOXES = [
  "e4d12fb83a6c59070f74e2d1a6cb953841e8d62bfc973a50fc8249175b3ea06d",
  "f18e6b34972dc05a3d47f28ec01a69b50e7ba4d158c6932fd8a13f42b67c05e9",
  "a09e63f51dc7b428d709346a285ecbf1d6498f30b12c5ae71ad069874fe3b52c",
  "7de3069a1285bc4fd8b56f03472c1ae9a690cb7df13e52843f06a1d8945bc72e",
  "2c417ab6853fd0e9eb2c47d150fa3986421bad78f9c5630eb8c71e2d6f09a453",
  "c1af92680d34e75baf427c9561de0b389ef528c3704a1db6432c95fabe17608d",
  "4b2ef08d3c975a61d0b7491ae35c2f8614bdc37eaf6805926bd814a7950fe23c",
  "d2846fb1a93e50c71fd8a374c56b0e927b419ce206adf35821e74a8dfc90356b",
].map((box) => [...box].map((c) => parseInt(c, 16)));
const list = (text) => text.split(" ").map(Number);
const DES_PC1 = list("57 49 41 33 25 17 9 1 58 50 42 34 26 18 10 2 59 51 43 35 27 19 11 3 60 52 44 36 63 55 47 39 31 23 15 7 62 54 46 38 30 22 14 6 61 53 45 37 29 21 13 5 28 20 12 4");
const DES_PC2 = list("14 17 11 24 1 5 3 28 15 6 21 10 23 19 12 4 26 8 16 7 27 20 13 2 41 52 31 37 47 55 30 40 51 45 33 48 44 49 39 56 34 53 46 42 50 36 29 32");
const DES_IP = list("58 50 42 34 26 18 10 2 60 52 44 36 28 20 12 4 62 54 46 38 30 22 14 6 64 56 48 40 32 24 16 8 57 49 41 33 25 17 9 1 59 51 43 35 27 19 11 3 61 53 45 37 29 21 13 5 63 55 47 39 31 23 15 7");
const DES_P = list("16 7 20 21 29 12 28 17 1 15 23 26 5 18 31 10 2 8 24 14 32 27 3 9 19 13 30 6 22 11 4 25");
const DES_SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];
const toBits = (bytes) => { const bits = []; for (const b of bytes) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1); return bits; };

function des(key) {
  const single = (part) => {
    let cd = DES_PC1.map((i) => toBits(part)[i - 1]);
    const keys = DES_SHIFTS.map((shift) => {
      const [c, d] = [cd.slice(0, 28), cd.slice(28)];
      cd = [...c.slice(shift), ...c.slice(0, shift), ...d.slice(shift), ...d.slice(0, shift)];
      return DES_PC2.map((i) => cd[i - 1]);
    });
    return (block, reverse) => {
      const bits = toBits(block);
      const start = DES_IP.map((i) => bits[i - 1]);
      let [left, right] = [start.slice(0, 32), start.slice(32)];
      for (let round = 0; round < 16; round++) {
        const k = keys[reverse ? 15 - round : round];
        const mixed = [];
        for (let box = 0; box < 8; box++) {
          const six = [];
          for (let i = 0; i < 6; i++) six.push(right[(box * 4 + i + 31) % 32] ^ k[box * 6 + i]);
          const value = DES_BOXES[box][((six[0] << 1) | six[5]) * 16 + ((six[1] << 3) | (six[2] << 2) | (six[3] << 1) | six[4])];
          for (let i = 3; i >= 0; i--) mixed.push((value >> i) & 1);
        }
        [left, right] = [right, DES_P.map((i, n) => mixed[i - 1] ^ left[n])];
      }
      const joined = [...right, ...left];
      const out = new Array(64);
      DES_IP.forEach((from, to) => { out[from - 1] = joined[to]; });
      for (let i = 0; i < 8; i++) block[i] = parseInt(out.slice(i * 8, i * 8 + 8).join(""), 2);
    };
  };
  const parts = key.length >= 24 ? [0, 8, 16] : key.length >= 16 ? [0, 8, 0] : [0];
  const steps = parts.map((at) => single(key.subarray(at, at + 8)));
  return {
    size: 8,
    encrypt(block) { steps.forEach((step, i) => step(block, i === 1)); },
    decrypt(block) { [...steps].reverse().forEach((step, i) => step(block, i !== 1)); },
  };
}

function countUp(counter, from) { for (let i = 15; i >= from && ++counter[i] > 255; i--) counter[i] = 0; }

function unpad(out, size) {
  const extra = out.at(-1);
  if (!(extra >= 1 && extra <= size)) return null;
  for (let i = 1; i <= extra; i++) if (out[out.length - i] !== extra) return null;
  return out.subarray(0, out.length - extra);
}

export function cipher(transformation, encrypting, key, iv, bytes) {
  const [algorithm, mode = "ECB", padding = "PKCS5Padding"] = transformation.toUpperCase().split("/");
  if (/^(?:RC4|ARC4|ARCFOUR)$/.test(algorithm)) return rc4(key, bytes);
  const isAes = algorithm.startsWith("AES");
  if (!isAes && !algorithm.startsWith("DES")) return null;
  if (isAes ? ![16, 24, 32].includes(key.length) : key.length < 8) return null;
  const engine = isAes ? aes(key) : des(key);
  const { size } = engine;
  if (mode === "CTR" || mode === "GCM") {
    const counter = new Uint8Array(16);
    counter.set((iv ?? new Uint8Array(12)).subarray(0, mode === "GCM" ? 12 : 16));
    if (mode === "GCM") counter[15] = 2;
    const end = mode === "GCM" && !encrypting ? Math.max(0, bytes.length - 16) : bytes.length;
    const out = new Uint8Array(end + (mode === "GCM" && encrypting ? 16 : 0));
    for (let at = 0; at < end; at += 16) {
      const pad = counter.slice();
      engine.encrypt(pad);
      for (let i = 0; i < 16 && at + i < end; i++) out[at + i] = bytes[at + i] ^ pad[i];
      countUp(counter, mode === "GCM" ? 12 : 0);
    }
    return out;
  }
  let input = bytes;
  const pads = padding !== "NOPADDING";
  if (encrypting && pads) { const extra = size - (bytes.length % size); input = new Uint8Array(bytes.length + extra).fill(extra); input.set(bytes); }
  if (mode === "CFB8") {
    const out = input.slice(), register = (iv ?? new Uint8Array(size)).slice(0, size);
    for (let at = 0; at < out.length; at++) {
      const pad = register.slice(), before = out[at];
      engine.encrypt(pad);
      out[at] ^= pad[0];
      register.copyWithin(0, 1);
      register[size - 1] = encrypting ? out[at] : before;
    }
    return encrypting || !pads ? out : unpad(out, size);
  }
  if (input.length % size && !(mode === "CFB" || mode === "OFB")) return null;
  const out = input.slice();
  let last = mode === "ECB" ? null : (iv ?? new Uint8Array(size)).slice(0, size);
  for (let at = 0; at < out.length; at += size) {
    const block = out.subarray(at, at + size);
    if (mode === "ECB") { if (encrypting) engine.encrypt(block); else engine.decrypt(block); continue; }
    const before = block.slice();
    if (mode === "CFB" || mode === "OFB") {
      const pad = last.slice();
      engine.encrypt(pad);
      for (let i = 0; i < block.length; i++) block[i] ^= pad[i];
      last = mode === "OFB" ? pad : encrypting ? block.slice() : before;
      continue;
    }
    if (encrypting) { for (let i = 0; i < size; i++) block[i] ^= last[i]; engine.encrypt(block); last = block.slice(); }
    else { engine.decrypt(block); for (let i = 0; i < size; i++) block[i] ^= last[i]; last = before; }
  }
  return encrypting || !pads ? out : unpad(out, size);
}
