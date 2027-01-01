import { digest, pbkdf2 } from "./phone-crypto.js";

const K = Int32Array.from({ length: 64 }, ((prime) => () => { for (;; prime++) { let whole = true; for (let d = 2; d * d <= prime; d++) if (prime % d === 0) whole = false; if (whole) { const root = Math.cbrt(prime++); return Math.floor((root - Math.floor(root)) * 4294967296); } } })(2));
const START = { 5: [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], 8: [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19] };
const W = new Int32Array(80);

function mix256(state, block, out) {
  W.set(block);
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    W[i] = W[i - 16] + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3) + W[i - 7] + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10);
  }
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = 0; i < 64; i++) {
    const one = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + W[i] | 0;
    const two = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
    h = g; g = f; f = e; e = d + one | 0; d = c; c = b; b = a; a = one + two | 0;
  }
  out[0] = state[0] + a; out[1] = state[1] + b; out[2] = state[2] + c; out[3] = state[3] + d; out[4] = state[4] + e; out[5] = state[5] + f; out[6] = state[6] + g; out[7] = state[7] + h;
}

function mix160(state, block, out) {
  W.set(block);
  for (let i = 16; i < 80; i++) { const w = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = w << 1 | w >>> 31; }
  let [a, b, c, d, e] = state;
  for (let i = 0; i < 80; i++) {
    const next = (a << 5 | a >>> 27) + e + W[i] + (i < 20 ? (b & c | ~b & d) + 0x5a827999 : i < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : i < 60 ? (b & c | b & d | c & d) - 0x70e44324 : (b ^ c ^ d) - 0x359d3e2a) | 0;
    e = d; d = c; c = b << 30 | b >>> 2; b = a; a = next;
  }
  out[0] = state[0] + a; out[1] = state[1] + b; out[2] = state[2] + c; out[3] = state[3] + d; out[4] = state[4] + e;
}

export function deriveKey(name, password, salt, rounds, length) {
  const words = { sha256: 8, sha1: 5 }[name];
  if (!words) return pbkdf2(name, password, salt, rounds, length);
  const mix = words === 8 ? mix256 : mix160, key = new Uint8Array(64);
  key.set(password.length > 64 ? digest(name, password) : password);
  const view = new DataView(key.buffer), opened = [0x36363636, 0x5c5c5c5c].map((mask) => { const state = new Int32Array(words); mix(Int32Array.from(START[words]), Int32Array.from({ length: 16 }, (_, i) => view.getInt32(i * 4) ^ mask), state); return state; });
  const out = new Uint8Array(length), block = new Int32Array(16), last = new Int32Array(words), sum = new Int32Array(words), bytes = new Uint8Array(words * 4), shown = new DataView(bytes.buffer);
  const finish = (source) => { block.fill(0); block.set(source); block[words] = 0x80000000 | 0; block[15] = (64 + words * 4) * 8; };
  for (let at = 0, n = 1; at < length; n++, at += words * 4) {
    pbkdf2(name, password, salt, 1, words * 4 * n).subarray(words * 4 * (n - 1)).forEach((b, i) => { bytes[i] = b; });
    for (let i = 0; i < words; i++) sum[i] = last[i] = shown.getInt32(i * 4);
    for (let round = 1; round < rounds; round++) {
      finish(last); mix(opened[0], block, last);
      finish(last); mix(opened[1], block, last);
      for (let i = 0; i < words; i++) sum[i] ^= last[i];
    }
    for (let i = 0; i < words; i++) shown.setInt32(i * 4, sum[i]);
    out.set(bytes.subarray(0, length - at), at);
  }
  return out;
}
