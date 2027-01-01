import { digest, hmac, pbkdf2 } from "./phone-crypto.js";

const rotl = (x, n) => (x << n) | (x >>> (32 - n));
const F = new Int32Array(80);
function pressSha1(h, words) {
  for (let i = 0; i < 16; i++) F[i] = words[i];
  for (let i = 16; i < 80; i++) { const x = F[i - 3] ^ F[i - 8] ^ F[i - 14] ^ F[i - 16]; F[i] = (x << 1) | (x >>> 31); }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], t = 0;
  for (let i = 0; i < 20; i++) { t = (((a << 5) | (a >>> 27)) + ((b & c) | (~b & d)) + e + F[i] + 0x5a827999) | 0; e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
  for (let i = 20; i < 40; i++) { t = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) + e + F[i] + 0x6ed9eba1) | 0; e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
  for (let i = 40; i < 60; i++) { t = (((a << 5) | (a >>> 27)) + ((b & c) | (d & (b | c))) + e + F[i] - 0x70e44324) | 0; e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
  for (let i = 60; i < 80; i++) { t = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) + e + F[i] - 0x359d3e2a) | 0; e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t; }
  h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0;
}
const wordsOf = (bytes) => { const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); return Int32Array.from({ length: bytes.length / 4 }, (_, i) => v.getInt32(i * 4)); };
const FIRST = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0];
export function stretch(name, password, salt, rounds, length, tick = () => undefined) {
  if (name !== "SHA1" || rounds < 200) return pbkdf2(name, password, salt, rounds, length);
  const key = new Uint8Array(64), out = new Uint8Array(length);
  key.set(password.length > 64 ? digest("SHA1", password) : password);
  const inside = Int32Array.from(FIRST), outside = Int32Array.from(FIRST);
  pressSha1(inside, wordsOf(key.map((b) => b ^ 0x36)));
  pressSha1(outside, wordsOf(key.map((b) => b ^ 0x5c)));
  const block = new Int32Array(16), h = new Int32Array(5);
  for (let at = 0, n = 1; at < length; n++, at += 20) {
    const last = wordsOf(hmac("SHA1", password, joined(salt, n))), sum = last.slice();
    for (let i = 1; i < rounds; i++) {
      if (!(i & 1023)) tick();
      block.fill(0); block.set(last); block[5] = 0x80000000 | 0; block[15] = 672; h.set(inside); pressSha1(h, block);
      block.fill(0); block.set(h); block[5] = 0x80000000 | 0; block[15] = 672; h.set(outside); pressSha1(h, block);
      for (let j = 0; j < 5; j++) { last[j] = h[j]; sum[j] ^= h[j]; }
    }
    const piece = new Uint8Array(20), v = new DataView(piece.buffer);
    sum.forEach((x, i) => v.setInt32(i * 4, x));
    out.set(piece.subarray(0, length - at), at);
  }
  return out;
}

const PI = Uint8Array.from("d978f9c419ddb5ed28e9fd794aa0d89dc67e37832b76538e624c6488448bfba2179a59f587b34f1361456d8d09817d32bd8f40eb86b77b0bf09521225c6b4e8254d66593ce60b21c7356c014a78cf1dc1275ca1f3bbee4d1423dd430a33cb6266fbf0eda4669075727f21d9bbc944303f811c7f690ef3ee706c3d52fc8661ed708e8eade8052eef784aa72ac354d6a2a961ad2715a1549744b9fd05e0418a4ecc2e0416e0f51cbcc2491af50a1f47039997c3a8523b8b47afc02365b25559731 2d5dfa98e38a92ae05df2910676cbac9d300e6cfe19ea82c6316013f58e289a90d38341bab33ffb0bb480c5fb9b1cd2ec5f3db47e5a59c770aa62068fe7fc1ad".replace(/\s/g, "").match(/../g).map((x) => parseInt(x, 16)));
export function rc2(key, bits, encrypting) {
  const l = new Uint8Array(128), size = key.length, t8 = (bits + 7) >> 3, mask = 255 >> (8 * t8 - bits), k = new Uint16Array(64), shifts = [1, 2, 3, 5];
  l.set(key);
  for (let i = size; i < 128; i++) l[i] = PI[(l[i - 1] + l[i - size]) & 255];
  l[128 - t8] = PI[l[128 - t8] & mask];
  for (let i = 127 - t8; i >= 0; i--) l[i] = PI[l[i + 1] ^ l[i + t8]];
  for (let i = 0; i < 64; i++) k[i] = l[i * 2] | (l[i * 2 + 1] << 8);
  return { size: 8, run(b, at) {
    const r = [0, 1, 2, 3].map((i) => b[at + i * 2] | (b[at + i * 2 + 1] << 8));
    if (encrypting) {
      let j = 0;
      const mix = () => { for (let i = 0; i < 4; i++) { r[i] = (r[i] + k[j++] + (r[(i + 3) & 3] & r[(i + 2) & 3]) + (~r[(i + 3) & 3] & r[(i + 1) & 3])) & 65535; r[i] = ((r[i] << shifts[i]) | (r[i] >>> (16 - shifts[i]))) & 65535; } }, mash = () => { for (let i = 0; i < 4; i++) r[i] = (r[i] + k[r[(i + 3) & 3] & 63]) & 65535; };
      for (let i = 0; i < 5; i++) mix(); mash(); for (let i = 0; i < 6; i++) mix(); mash(); for (let i = 0; i < 5; i++) mix();
    } else {
      let j = 63;
      const mix = () => { for (let i = 3; i >= 0; i--) { r[i] = ((r[i] >>> shifts[i]) | (r[i] << (16 - shifts[i]))) & 65535; r[i] = (r[i] - k[j--] - (r[(i + 3) & 3] & r[(i + 2) & 3]) - (~r[(i + 3) & 3] & r[(i + 1) & 3])) & 65535; } }, mash = () => { for (let i = 3; i >= 0; i--) r[i] = (r[i] - k[r[(i + 3) & 3] & 63]) & 65535; };
      for (let i = 0; i < 5; i++) mix(); mash(); for (let i = 0; i < 6; i++) mix(); mash(); for (let i = 0; i < 5; i++) mix();
    }
    r.forEach((x, i) => { b[at + i * 2] = x & 255; b[at + i * 2 + 1] = x >> 8; });
  } };
}

const twice = (x) => ((x << 1) ^ (x & 128 ? 0x11b : 0)) & 255;
const times = (a, b) => { let out = 0; for (; b; b >>= 1) { if (b & 1) out ^= a; a = twice(a); } return out; };
const S = new Uint8Array(256), BACK = new Uint8Array(256);
for (let p = 1, q = 1, first = true; first || p !== 1; first = false) { p = p ^ twice(p); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9; const x = (q ^ (rotl(q, 1) | (q >> 7)) ^ (rotl(q, 2) | (q >> 6)) ^ (rotl(q, 3) | (q >> 5)) ^ (rotl(q, 4) | (q >> 4))) & 255; S[p] = x ^ 0x63; }
S[0] = 0x63;
S.forEach((v, i) => { BACK[v] = i; });
const TABLES = Object.fromEntries([9, 11, 13, 14].map((n) => [n, Uint8Array.from({ length: 256 }, (_, i) => times(i, n))]));
export function rijndael(key, block, encrypting) {
  const nk = key.length / 4, nb = block / 4, rounds = Math.max(nk, nb) + 6, w = new Uint8Array((rounds + 1) * block), moves = nb === 8 ? [0, 1, 3, 4] : [0, 1, 2, 3];
  w.set(key);
  for (let i = nk, rc = 1; i < (rounds + 1) * nb; i++) {
    let t = [...w.subarray(i * 4 - 4, i * 4)];
    if (i % nk === 0) { t = [S[t[1]] ^ rc, S[t[2]], S[t[3]], S[t[0]]]; rc = twice(rc); } else if (nk > 6 && i % nk === 4) t = t.map((x) => S[x]);
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - nk) * 4 + j] ^ t[j];
  }
  const s = new Uint8Array(block), n = new Uint8Array(block), add = (r) => { for (let i = 0; i < block; i++) s[i] ^= w[r * block + i]; };
  const [T9, T11, T13, T14] = [TABLES[9], TABLES[11], TABLES[13], TABLES[14]];
  return { size: block, run(b, at) {
    s.set(b.subarray(at, at + block));
    if (encrypting) {
      add(0);
      for (let r = 1; r <= rounds; r++) {
        for (let c = 0; c < nb; c++) for (let j = 0; j < 4; j++) n[c * 4 + j] = S[s[((c + moves[j]) % nb) * 4 + j]];
        if (r < rounds) for (let c = 0; c < block; c += 4) { const x = n[c], y = n[c + 1], z = n[c + 2], q = n[c + 3], all = x ^ y ^ z ^ q; s[c] = x ^ all ^ twice(x ^ y); s[c + 1] = y ^ all ^ twice(y ^ z); s[c + 2] = z ^ all ^ twice(z ^ q); s[c + 3] = q ^ all ^ twice(q ^ x); } else s.set(n);
        add(r);
      }
    } else {
      for (let r = rounds; r > 0; r--) {
        add(r);
        if (r < rounds) for (let c = 0; c < block; c += 4) { const x = s[c], y = s[c + 1], z = s[c + 2], q = s[c + 3]; n[c] = T14[x] ^ T11[y] ^ T13[z] ^ T9[q]; n[c + 1] = T9[x] ^ T14[y] ^ T11[z] ^ T13[q]; n[c + 2] = T13[x] ^ T9[y] ^ T14[z] ^ T11[q]; n[c + 3] = T11[x] ^ T13[y] ^ T9[z] ^ T14[q]; } else n.set(s);
        for (let c = 0; c < nb; c++) for (let j = 0; j < 4; j++) s[((c + moves[j]) % nb) * 4 + j] = BACK[n[c * 4 + j]];
      }
      add(0);
    }
    b.set(s, at);
  } };
}
export function blocks(engine, mode, encrypting, iv, data) {
  const out = data.slice(), { size } = engine;
  let last = iv?.slice() ?? new Uint8Array(size);
  for (let at = 0; at < out.length; at += size) {
    if (mode === "CBC" && encrypting) for (let i = 0; i < size; i++) out[at + i] ^= last[i];
    engine.run(out, at);
    if (mode === "CBC") { if (encrypting) last = out.slice(at, at + size); else { for (let i = 0; i < size; i++) out[at + i] ^= last[i]; last = data.slice(at, at + size); } }
  }
  return out;
}
const joined = (salt, n) => { const out = new Uint8Array(salt.length + 4); out.set(salt); new DataView(out.buffer).setUint32(salt.length, n); return out; };
