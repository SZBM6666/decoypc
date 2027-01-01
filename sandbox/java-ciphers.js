import { rc2 } from "./dotnet-crypto.js";

const join = (...parts) => { const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0)); let at = 0; for (const one of parts) { out.set(one, at); at += one.length; } return out; };
const turn = (value, by) => (value << by) | (value >>> (32 - by));

function chachaBlock(key, nonce, count) {
  const start = new Int32Array(16), keys = new DataView(key.buffer, key.byteOffset), nonces = new DataView(nonce.buffer, nonce.byteOffset);
  start.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
  for (let i = 0; i < 8; i++) start[4 + i] = keys.getInt32(i * 4, true);
  start[12] = count;
  for (let i = 0; i < 3; i++) start[13 + i] = nonces.getInt32(i * 4, true);
  const x = start.slice();
  const mix = (a, b, c, d) => { x[a] += x[b]; x[d] = turn(x[d] ^ x[a], 16); x[c] += x[d]; x[b] = turn(x[b] ^ x[c], 12); x[a] += x[b]; x[d] = turn(x[d] ^ x[a], 8); x[c] += x[d]; x[b] = turn(x[b] ^ x[c], 7); };
  for (let i = 0; i < 10; i++) { mix(0, 4, 8, 12); mix(1, 5, 9, 13); mix(2, 6, 10, 14); mix(3, 7, 11, 15); mix(0, 5, 10, 15); mix(1, 6, 11, 12); mix(2, 7, 8, 13); mix(3, 4, 9, 14); }
  const out = new Uint8Array(64), view = new DataView(out.buffer);
  for (let i = 0; i < 16; i++) view.setInt32(i * 4, (x[i] + start[i]) | 0, true);
  return out;
}
export function chacha(key, nonce, data, first) {
  const out = data.slice();
  for (let at = 0; at < out.length; at += 64) { const pad = chachaBlock(key, nonce, first + at / 64); for (let i = 0; i < 64 && at + i < out.length; i++) out[at + i] ^= pad[i]; }
  return out;
}
const little = (bytes) => { let value = 0n; for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[i]); return value; };
function poly(key, data) {
  const r = little(key.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, modulus = (1n << 130n) - 5n;
  let sum = 0n;
  for (let at = 0; at < data.length; at += 16) { const part = data.subarray(at, at + 16); sum = ((sum + little(part) + (1n << BigInt(part.length * 8))) * r) % modulus; }
  sum = (sum + little(key.subarray(16, 32))) & ((1n << 128n) - 1n);
  return Uint8Array.from({ length: 16 }, (_, i) => Number((sum >> BigInt(i * 8)) & 255n));
}
export function chachaTag(key, nonce, extra, data) {
  const fill = (bytes) => new Uint8Array((16 - (bytes.length % 16)) % 16), sizes = new Uint8Array(16), view = new DataView(sizes.buffer);
  view.setUint32(0, extra.length, true); view.setUint32(8, data.length, true);
  return poly(chachaBlock(key, nonce, 0), join(extra, fill(extra), data, fill(data), sizes));
}

let digits = null;
function piWords() {
  if (digits) return digits;
  const count = 18 + 1024, bits = BigInt(count * 32), guard = 64n, one = 1n << (bits + guard);
  const small = (n) => { const square = n * n; let term = one / n, sum = term; for (let i = 3n, sign = -1n; term; i += 2n, sign = -sign) { term /= square; sum += sign * (term / i); } return sum; };
  const part = (4n * (4n * small(5n) - small(239n)) - 3n * one) >> guard, text = part.toString(16).padStart(count * 8, "0");
  digits = Int32Array.from({ length: count }, (_, i) => Number.parseInt(text.slice(i * 8, i * 8 + 8), 16) | 0);
  return digits;
}
export function blowfish(key) {
  const words = piWords(), p = words.slice(0, 18), s = words.slice(18);
  const f = (x) => (((s[x >>> 24] + s[256 + ((x >>> 16) & 255)]) ^ s[512 + ((x >>> 8) & 255)]) + s[768 + (x & 255)]) | 0;
  const pass = (l, r, back) => {
    for (let i = 0; i < 16; i++) { l ^= p[back ? 17 - i : i]; r ^= f(l); [l, r] = [r, l]; }
    [l, r] = [r, l];
    return [l ^ p[back ? 0 : 17], r ^ p[back ? 1 : 16]];
  };
  for (let i = 0, at = 0; i < 18; i++) { let word = 0; for (let j = 0; j < 4; j++) word = (word << 8) | key[at++ % key.length]; p[i] ^= word; }
  let l = 0, r = 0;
  for (const table of [p, s]) for (let i = 0; i < table.length; i += 2) { [l, r] = pass(l, r, false); table[i] = l; table[i + 1] = r; }
  const run = (back) => (block) => { const view = new DataView(block.buffer, block.byteOffset, 8), [a, b] = pass(view.getInt32(0), view.getInt32(4), back); view.setInt32(0, a); view.setInt32(4, b); };
  return { size: 8, encrypt: run(false), decrypt: run(true) };
}
const old = (key, bits) => { const one = rc2(key, bits, true), two = rc2(key, bits, false); return { size: 8, encrypt: (block) => one.run(block, 0), decrypt: (block) => two.run(block, 0) }; };

export function blockCipher(name, encrypting, key, iv, data) {
  const [algorithm, mode = "ECB", padding = "PKCS5PADDING"] = name.toUpperCase().split("/"), engine = algorithm === "BLOWFISH" ? blowfish(key) : algorithm === "RC2" ? old(key, key.length * 8) : null;
  if (!engine || !key.length) return null;
  const { size } = engine, plain = padding === "NOPADDING", last = (iv ?? new Uint8Array(size)).slice(0, size);
  if (/^(?:CTR|OFB|CFB)/.test(mode)) {
    const out = data.slice();
    for (let at = 0; at < out.length; at += size) {
      const pad = last.slice(), before = out.slice(at, at + size);
      engine.encrypt(pad);
      for (let i = 0; i < size && at + i < out.length; i++) out[at + i] ^= pad[i];
      if (mode.startsWith("CTR")) { for (let i = size - 1; i >= 0 && ++last[i] > 255; i--) last[i] = 0; } else last.set(mode.startsWith("OFB") ? pad : encrypting ? out.subarray(at, at + size) : before);
    }
    return out;
  }
  if (data.length % size && (plain || !encrypting)) return null;
  const extra = plain || !encrypting ? 0 : size - (data.length % size), out = new Uint8Array(data.length + extra).fill(extra);
  out.set(data);
  for (let at = 0; at < out.length; at += size) {
    const block = out.subarray(at, at + size), before = block.slice();
    if (mode === "CBC" && encrypting) for (let i = 0; i < size; i++) block[i] ^= last[i];
    engine[encrypting ? "encrypt" : "decrypt"](block);
    if (mode === "CBC") { if (encrypting) last.set(block); else { for (let i = 0; i < size; i++) block[i] ^= last[i]; last.set(before); } }
  }
  if (plain || encrypting) return out;
  const fill = out.at(-1);
  if (!(fill >= 1 && fill <= size) || out.subarray(-fill).some((one) => one !== fill)) return null;
  return out.slice(0, -fill);
}
