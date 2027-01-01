import { md5, sha1 } from "./crypto.js";
import { cipher, rc4 } from "./phone-crypto.js";
import { inflatePartial } from "../core/formats/inflate.js";

export const latin1 = (bytes) => { let text = ""; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return text; };
export const fromLatin1 = (text) => { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out; };

const primes = (() => { const out = []; for (let n = 2; out.length < 80; n++) if (out.every((p) => n % p)) out.push(n); return out; })();
const root = (n, k, bits) => { let low = 0n, high = 1n << BigInt(bits + 8); const want = BigInt(n) << BigInt(bits * k); while (low < high) { const mid = (low + high + 1n) >> 1n; if (mid ** BigInt(k) <= want) low = mid; else high = mid - 1n; } return low & ((1n << BigInt(bits)) - 1n); };
const K64 = primes.map((p) => root(p, 3, 64));
const KH = Int32Array.from(K64, (k) => Number(k >> 32n) | 0), KL = Int32Array.from(K64, (k) => Number(k & 0xffffffffn) | 0), K32 = Int32Array.from(primes.slice(0, 64), (p) => Number(root(p, 3, 32)) | 0);
const pair = (list) => Int32Array.from(list.flatMap((v) => [Number(v >> 32n) | 0, Number(v & 0xffffffffn) | 0]));
const START = {
  sha256: Int32Array.from(primes.slice(0, 8), (p) => Number(root(p, 2, 32)) | 0),
  sha224: Int32Array.from(primes.slice(8, 16), (p) => Number(root(p, 2, 64) & 0xffffffffn) | 0),
  sha512: pair(primes.slice(0, 8).map((p) => root(p, 2, 64))),
  sha384: pair(primes.slice(8, 16).map((p) => root(p, 2, 64))),
};
const LENGTH = { sha256: 32, sha224: 28, sha512: 64, sha384: 48, "sha512-256": 32, "sha512-224": 28 };
const W = new Int32Array(160);
function short(h, view, at) {
  for (let i = 0; i < 16; i++) W[i] = view.getInt32(at + i * 4);
  for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + W[i - 7] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) | 0; }
  let [a, b, c, d, e, f, g, k] = h;
  for (let i = 0; i < 64; i++) {
    const x = (k + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K32[i] + W[i]) | 0;
    const y = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    k = g; g = f; f = e; e = (d + x) | 0; d = c; c = b; b = a; a = (x + y) | 0;
  }
  h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
}
function long(h, view, at) {
  for (let i = 0; i < 32; i++) W[i] = view.getInt32(at + i * 4);
  for (let i = 32; i < 160; i += 2) {
    const ah = W[i - 30], al = W[i - 29], bh = W[i - 4], bl = W[i - 3];
    const xl = ((al >>> 1) | (ah << 31)) ^ ((al >>> 8) | (ah << 24)) ^ ((al >>> 7) | (ah << 25)), xh = ((ah >>> 1) | (al << 31)) ^ ((ah >>> 8) | (al << 24)) ^ (ah >>> 7);
    const yl = ((bl >>> 19) | (bh << 13)) ^ ((bh >>> 29) | (bl << 3)) ^ ((bl >>> 6) | (bh << 26)), yh = ((bh >>> 19) | (bl << 13)) ^ ((bl >>> 29) | (bh << 3)) ^ (bh >>> 6);
    const low = (W[i - 31] >>> 0) + (xl >>> 0) + (W[i - 13] >>> 0) + (yl >>> 0);
    W[i] = (W[i - 32] + xh + W[i - 14] + yh + Math.floor(low / 4294967296)) | 0; W[i + 1] = low | 0;
  }
  let [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, kh, kl] = h;
  for (let i = 0; i < 80; i++) {
    const sl = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23)), sh = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
    const one = (kl >>> 0) + (sl >>> 0) + (((el & fl) ^ (~el & gl)) >>> 0) + (KL[i] >>> 0) + (W[i * 2 + 1] >>> 0), oneH = (kh + sh + ((eh & fh) ^ (~eh & gh)) + KH[i] + W[i * 2] + Math.floor(one / 4294967296)) | 0, oneL = one | 0;
    const tl = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25)), th = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
    const two = (tl >>> 0) + (((al & bl) ^ (al & cl) ^ (bl & cl)) >>> 0), twoH = (th + ((ah & bh) ^ (ah & ch) ^ (bh & ch)) + Math.floor(two / 4294967296)) | 0, twoL = two | 0;
    kh = gh; kl = gl; gh = fh; gl = fl; fh = eh; fl = el;
    const e = (dl >>> 0) + (oneL >>> 0); eh = (dh + oneH + (e > 4294967295 ? 1 : 0)) | 0; el = e | 0;
    dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
    const a = (oneL >>> 0) + (twoL >>> 0); ah = (oneH + twoH + (a > 4294967295 ? 1 : 0)) | 0; al = a | 0;
  }
  const end = [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, kh, kl];
  for (let i = 0; i < 16; i += 2) { const low = (h[i + 1] >>> 0) + (end[i + 1] >>> 0); h[i] = (h[i] + end[i] + (low > 4294967295 ? 1 : 0)) | 0; h[i + 1] = low | 0; }
}
const family = (name) => (name === "sha256" || name === "sha224" ? { block: 64, step: short, words: 8 } : START[name] ? { block: 128, step: long, words: 16 } : null);
function finish(state, kind, name, data, before) {
  const { block, step } = kind, tail = block === 64 ? 9 : 17, total = Math.ceil((data.length + tail) / block) * block, all = new Uint8Array(total), view = new DataView(all.buffer);
  all.set(data); all[data.length] = 128;
  const bits = (before + data.length) * 8;
  view.setUint32(total - 8, Math.floor(bits / 4294967296)); view.setUint32(total - 4, bits >>> 0);
  for (let at = 0; at < total; at += block) step(state, view, at);
  const out = new Uint8Array(state.length * 4), words = new DataView(out.buffer);
  state.forEach((v, i) => words.setInt32(i * 4, v));
  return out.subarray(0, LENGTH[name]);
}
function keccak(bytes, size) {
  const rate = 200 - size * 2, total = Math.ceil((bytes.length + 1) / rate) * rate, all = new Uint8Array(total), view = new DataView(all.buffer), s = new Array(25).fill(0n), mask = 0xffffffffffffffffn;
  all.set(bytes); all[bytes.length] ^= 6; all[total - 1] ^= 128;
  const turn = (v, n) => (n ? ((v << n) | (v >> (64n - n))) & mask : v);
  for (let at = 0; at < total; at += rate) {
    for (let i = 0; i < rate / 8; i++) s[i] ^= view.getBigUint64(at + i * 8, true);
    let shift = 1;
    for (let round = 0; round < 24; round++) {
      const c = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
      for (let x = 0; x < 5; x++) { const d = c[(x + 4) % 5] ^ turn(c[(x + 1) % 5], 1n); for (let y = 0; y < 25; y += 5) s[x + y] ^= d; }
      let x = 1, y = 0, held = s[1];
      for (let t = 0; t < 24; t++) { const next = (2 * x + 3 * y) % 5; x = y; y = next; const old = s[x + 5 * y]; s[x + 5 * y] = turn(held, BigInt(((t + 1) * (t + 2) / 2) % 64)); held = old; }
      for (let y5 = 0; y5 < 25; y5 += 5) { const r = s.slice(y5, y5 + 5); for (let i = 0; i < 5; i++) s[y5 + i] = r[i] ^ (~r[(i + 1) % 5] & mask & r[(i + 2) % 5]); }
      let constant = 0n;
      for (let j = 0; j < 7; j++) { if (shift & 1) constant ^= 1n << BigInt((1 << j) - 1); shift = shift & 128 ? ((shift << 1) ^ 0x171) & 255 : shift << 1; }
      s[0] ^= constant;
    }
  }
  const out = new Uint8Array(200), words = new DataView(out.buffer);
  s.forEach((v, i) => words.setBigUint64(i * 8, v, true));
  return out.slice(0, size);
}
for (const size of [224, 256]) { const state = START.sha512.map((v) => v ^ 0xa5a5a5a5), words = finish(state, family("sha512"), "sha512", fromLatin1(`SHA-512/${size}`), 0); START[`sha512-${size}`] = Int32Array.from({ length: 16 }, (_, i) => new DataView(words.buffer).getInt32(i * 4)); }
const RIPE = { a: [[11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8], [7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12], [11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5], [11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12], [9, 15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6]], b: [[8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6], [9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11], [9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5], [15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8], [8, 5, 12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11]], mix: [7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11, 8], k: [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e], l: [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0] };
function ripemd160(bytes) {
  const total = Math.ceil((bytes.length + 9) / 64) * 64, all = new Uint8Array(total), view = new DataView(all.buffer), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0];
  all.set(bytes); all[bytes.length] = 128; view.setUint32(total - 8, (bytes.length * 8) >>> 0, true); view.setUint32(total - 4, Math.floor(bytes.length / 536870912), true);
  const f = (n, x, y, z) => (n === 0 ? x ^ y ^ z : n === 1 ? (x & y) | (~x & z) : n === 2 ? (x | ~y) ^ z : n === 3 ? (x & z) | (y & ~z) : x ^ (y | ~z)), turn = (v, n) => (v << n) | (v >>> (32 - n));
  for (let at = 0; at < total; at += 64) {
    const line = (first, shifts, keys, back) => { let [a, b, c, d, e] = h, order = first; for (let r = 0; r < 5; r++) { for (let i = 0; i < 16; i++) { const t = (turn((a + f(back ? 4 - r : r, b, c, d) + view.getInt32(at + order[i] * 4, true) + keys[r]) | 0, shifts[r][i]) + e) | 0; a = e; e = d; d = turn(c, 10); c = b; b = t; } order = order.map((i) => RIPE.mix[i]); } return [a, b, c, d, e]; };
    const same = Array.from({ length: 16 }, (_, i) => i), x = line(same, RIPE.a, RIPE.k, false), y = line(same.map((i) => (9 * i + 5) % 16), RIPE.b, RIPE.l, true), [a, b, c, d, e] = h;
    h[0] = (b + x[2] + y[3]) | 0; h[1] = (c + x[3] + y[4]) | 0; h[2] = (d + x[4] + y[0]) | 0; h[3] = (e + x[0] + y[1]) | 0; h[4] = (a + x[1] + y[2]) | 0;
  }
  const out = new Uint8Array(20), words = new DataView(out.buffer);
  h.forEach((v, i) => words.setInt32(i * 4, v, true));
  return out;
}
export function digest(name, bytes) {
  if (name === "md5") return md5(bytes);
  if (name === "sha1") return sha1(bytes);
  if (name === "ripemd160" || name === "rmd160") return ripemd160(bytes);
  if (name === "sha3-256") return keccak(bytes, 32);
  if (name === "sha3-512") return keccak(bytes, 64);
  const kind = family(name);
  return kind ? finish(START[name].slice(), kind, name, bytes, 0) : null;
}
const joined = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
function keyed(name, key) {
  const kind = family(name), block = kind?.block ?? ({ "sha3-256": 136, "sha3-512": 72 }[name] ?? 64), fit = new Uint8Array(block);
  fit.set(key.length > block ? digest(name, key) : key);
  const inside = fit.map((b) => b ^ 0x36), outside = fit.map((b) => b ^ 0x5c);
  if (!kind) return (data) => digest(name, joined(outside, digest(name, joined(inside, data))));
  const begin = (pad) => { const state = START[name].slice(); kind.step(state, new DataView(pad.buffer), 0); return state; }, one = begin(inside), two = begin(outside);
  return (data) => finish(two.slice(), kind, name, finish(one.slice(), kind, name, data, block), block);
}
export const hmac = (name, key, data) => keyed(name, key)(data);
export function pbkdf2(name, password, salt, rounds, length, tired = () => false) {
  const sign = keyed(name, password), out = new Uint8Array(length);
  for (let at = 0, block = 1; at < length; block++) {
    let last = sign(joined(salt, Uint8Array.of(block >>> 24, block >>> 16, block >>> 8, block)));
    const sum = last.slice();
    for (let i = 1; i < rounds; i++) { if (!(i & 1023) && tired()) return null; last = sign(last); for (let j = 0; j < sum.length; j++) sum[j] ^= last[j]; }
    out.set(sum.subarray(0, length - at), at);
    at += sum.length;
  }
  return out;
}
export function scrypt(password, salt, N, r, p, length, tired = () => false) {
  if (!(N > 1) || N & (N - 1) || 128 * N * r > 64 * 1024 * 1024) return null;
  const words = 32 * r, whole = pbkdf2("sha256", password, salt, 1, p * 128 * r), view = new DataView(whole.buffer), kept = new Int32Array(N * words), x = new Int32Array(words), y = new Int32Array(words), s = new Int32Array(16), t = new Int32Array(16);
  const turn = (i, a, b, n) => { const v = (t[a] + t[b]) | 0; t[i] ^= (v << n) | (v >>> (32 - n)); };
  const mix = () => {
    for (let i = 0; i < 16; i++) s[i] = x[words - 16 + i];
    for (let b = 0; b < 2 * r; b++) {
      for (let i = 0; i < 16; i++) t[i] = s[i] ^= x[b * 16 + i];
      for (let i = 0; i < 4; i++) {
        turn(4, 0, 12, 7); turn(8, 4, 0, 9); turn(12, 8, 4, 13); turn(0, 12, 8, 18); turn(9, 5, 1, 7); turn(13, 9, 5, 9); turn(1, 13, 9, 13); turn(5, 1, 13, 18); turn(14, 10, 6, 7); turn(2, 14, 10, 9); turn(6, 2, 14, 13); turn(10, 6, 2, 18); turn(3, 15, 11, 7); turn(7, 3, 15, 9); turn(11, 7, 3, 13); turn(15, 11, 7, 18);
        turn(1, 0, 3, 7); turn(2, 1, 0, 9); turn(3, 2, 1, 13); turn(0, 3, 2, 18); turn(6, 5, 4, 7); turn(7, 6, 5, 9); turn(4, 7, 6, 13); turn(5, 4, 7, 18); turn(11, 10, 9, 7); turn(8, 11, 10, 9); turn(9, 8, 11, 13); turn(10, 9, 8, 18); turn(12, 15, 14, 7); turn(13, 12, 15, 9); turn(14, 13, 12, 13); turn(15, 14, 13, 18);
      }
      const to = ((b >> 1) + (b & 1 ? r : 0)) * 16;
      for (let i = 0; i < 16; i++) y[to + i] = s[i] = (s[i] + t[i]) | 0;
    }
    x.set(y);
  };
  for (let part = 0; part < p; part++) {
    const at = part * 128 * r;
    for (let i = 0; i < words; i++) x[i] = view.getInt32(at + i * 4, true);
    for (let i = 0; i < N; i++) { if (!(i & 255) && tired()) return null; kept.set(x, i * words); mix(); }
    for (let i = 0; i < N; i++) { if (!(i & 255) && tired()) return null; const j = (x[words - 16] & (N - 1)) * words; for (let k = 0; k < words; k++) x[k] ^= kept[j + k]; mix(); }
    for (let i = 0; i < words; i++) view.setInt32(at + i * 4, x[i], true);
  }
  return pbkdf2("sha256", password, whole, 1, length);
}

const lockBlocks = (key, blocks) => cipher("AES/ECB/NoPadding", true, key, null, blocks);
const times = (x, y) => { let z = 0n, v = y; for (let i = 127n; i >= 0n; i--) { if ((x >> i) & 1n) z ^= v; v = v & 1n ? (v >> 1n) ^ (0xe1n << 120n) : v >> 1n; } return z; };
const big = (bytes) => { let v = 0n; for (const b of bytes) v = (v << 8n) | BigInt(b); return v; };
const small = (v, n) => { const out = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { out[i] = Number(v & 255n); v >>= 8n; } return out; };
function hashed(h, extra, data) {
  const table = []; for (let n = 0; n < 16; n++) table.push(times(BigInt(n) << 124n, h));
  const back = []; for (let n = 0; n < 16; n++) { let v = BigInt(n); for (let i = 0; i < 4; i++) v = v & 1n ? (v >> 1n) ^ (0xe1n << 120n) : v >> 1n; back.push(v); }
  const step = (x) => { let z = 0n; for (let i = 0; i < 32; i++) { if (i) z = (z >> 4n) ^ back[Number(z & 15n)]; z ^= table[Number((x >> BigInt(i * 4)) & 15n)]; } return z; };
  let y = 0n;
  const eat = (bytes) => { for (let at = 0; at < bytes.length; at += 16) { const b = new Uint8Array(16); b.set(bytes.subarray(at, at + 16)); y = step(y ^ big(b)); } };
  eat(extra); eat(data);
  return step(y ^ ((BigInt(extra.length * 8) << 64n) | BigInt(data.length * 8)));
}
function gcm(encrypting, key, iv, data, extra) {
  const h = big(lockBlocks(key, new Uint8Array(16))), first = new Uint8Array(16);
  if (iv.length === 12) { first.set(iv); first[15] = 1; } else first.set(small(hashed(h, new Uint8Array(0), iv), 16));
  const count = Math.ceil(data.length / 16) + 1, blocks = new Uint8Array(count * 16), view = new DataView(first.buffer), start = view.getUint32(12);
  for (let i = 0; i < count; i++) { view.setUint32(12, (start + i) >>> 0); blocks.set(first, i * 16); }
  const pads = lockBlocks(key, blocks), out = new Uint8Array(data.length + 16);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ pads[16 + i];
  out.set(small(hashed(h, extra, encrypting ? out.subarray(0, data.length) : data), 16).map((b, i) => b ^ pads[i]), data.length);
  return out;
}
function streamed(mode, encrypting, key, iv, data) {
  const out = new Uint8Array(data.length);
  let held = iv.slice(0, 16);
  if (mode === "cfb8") { for (let i = 0; i < data.length; i++) { out[i] = data[i] ^ lockBlocks(key, held)[0]; held = joined(held.subarray(1), Uint8Array.of(encrypting ? out[i] : data[i])); } return out; }
  for (let at = 0; at < data.length; at += 16) {
    const pad = lockBlocks(key, held);
    for (let i = 0; i < 16 && at + i < data.length; i++) out[at + i] = data[at + i] ^ pad[i];
    held = mode === "ofb" ? pad : (encrypting ? out : data).slice(at, at + 16);
  }
  return out;
}
export function crypt(mode, encrypting, key, iv, data, { pad = true, whole = true, extra = new Uint8Array(0) } = {}) {
  if (mode === "gcm") { const out = gcm(encrypting, key, iv, data, extra); return whole ? out : out.subarray(0, data.length); }
  if (/^(?:ofb|cfb|cfb8)$/.test(mode)) return streamed(mode, encrypting, key, iv, data);
  if (mode === "ctr") return cipher("AES/CTR/NoPadding", encrypting, key, iv, data);
  if (mode === "rc4") return rc4(key, data);
  const des = /^des(?:-(?:ede3?|cbc|ecb))?/.test(mode), size = des ? 8 : 16, kind = des ? "DES" : "AES", way = des ? (/ecb|^des-ede3?$/.test(mode) ? "ECB" : "CBC") : mode.toUpperCase();
  if (des && key.length > 8) return null;
  if (!des && mode !== "cbc" && mode !== "ecb") return null;
  if (!whole) { let ready = Math.floor(data.length / size) * size; if (!encrypting && pad && ready === data.length) ready -= size; return ready > 0 ? cipher(`${kind}/${way}/NoPadding`, encrypting, key, iv, data.subarray(0, ready)) : new Uint8Array(0); }
  if (data.length % size && (!encrypting || !pad) || !encrypting && !data.length) return null;
  if (!pad) return cipher(`${kind}/${way}/NoPadding`, encrypting, key, iv, data);
  if (encrypting) return cipher(`${kind}/${way}/PKCS5Padding`, true, key, iv, data);
  const out = cipher(`${kind}/${way}/NoPadding`, false, key, iv, data), extra1 = out?.at(-1);
  if (!(extra1 >= 1 && extra1 <= size)) return null;
  for (let i = 1; i <= extra1; i++) if (out[out.length - i] !== extra1) return null;
  return out.subarray(0, out.length - extra1);
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export const crc32 = (bytes, start = 0) => { let c = ~start; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const adler = (bytes) => { let a = 1, b = 0; for (const x of bytes) { a = (a + x) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; };
const OWN = { brotli: "\u000b\u0002\u0080PACKED-B", zstd: "\u0028\u00b5\u002f\u00fdPACKED-Z" };
export function deflate(kind, bytes) {
  if (OWN[kind]) return joined(fromLatin1(OWN[kind]), bytes);
  const parts = [];
  for (let at = 0; at < bytes.length || !at; at += 65535) { const piece = bytes.subarray(at, at + 65535), n = piece.length; parts.push(Uint8Array.of(at + 65535 >= bytes.length ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255), piece); }
  const four = (v, little) => { const out = new Uint8Array(4); new DataView(out.buffer).setUint32(0, v, little); return out; };
  if (kind === "gzip") return joined(Uint8Array.of(0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 10), ...parts, four(crc32(bytes), true), four(bytes.length, true));
  return kind === "zlib" ? joined(Uint8Array.of(0x78, 0x9c), ...parts, four(adler(bytes), false)) : joined(...parts);
}
export function inflate(bytes, kind) {
  const start = latin1(bytes.subarray(0, 12));
  for (const own of Object.values(OWN)) if (start.startsWith(own)) return bytes.subarray(own.length);
  if (kind === "brotli" || kind === "zstd") return null;
  let body = null;
  if (kind !== "raw" && kind !== "zlib" && bytes[0] === 0x1f && bytes[1] === 0x8b) { let at = 10; if (bytes[3] & 4) at += 2 + bytes[10] + (bytes[11] << 8); for (const flag of [8, 16]) if (bytes[3] & flag) { while (bytes[at]) at++; at++; } if (bytes[3] & 2) at += 2; body = bytes.subarray(at); }
  else if (kind !== "raw" && kind !== "gzip" && (bytes[0] & 15) === 8 && ((bytes[0] << 8) | bytes[1]) % 31 === 0) body = bytes.subarray(2);
  else if (kind === "raw") body = bytes;
  if (!body) return null;
  const out = inflatePartial(body);
  return out.complete || out.bytes.length ? out.bytes : null;
}
