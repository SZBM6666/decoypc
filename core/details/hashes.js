const hexOf = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
export const sha = async (bytes, algorithm = "SHA-256") => hexOf(await globalThis.crypto.subtle.digest(algorithm, bytes));

const SINES = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
const SHIFTS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];

function md5Blocks(state, view, from, to) {
  const words = new Int32Array(16);
  let [a0, b0, c0, d0] = state;
  for (let at = from; at < to; at += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getInt32(at + i * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    let sum = 0;
    for (let i = 0; i < 16; i += 4) {
      sum = (a + (d ^ (b & (c ^ d))) + words[i] + SINES[i]) | 0; a = (b + ((sum << 7) | (sum >>> 25))) | 0;
      sum = (d + (c ^ (a & (b ^ c))) + words[i + 1] + SINES[i + 1]) | 0; d = (a + ((sum << 12) | (sum >>> 20))) | 0;
      sum = (c + (b ^ (d & (a ^ b))) + words[i + 2] + SINES[i + 2]) | 0; c = (d + ((sum << 17) | (sum >>> 15))) | 0;
      sum = (b + (a ^ (c & (d ^ a))) + words[i + 3] + SINES[i + 3]) | 0; b = (c + ((sum << 22) | (sum >>> 10))) | 0;
    }
    for (let i = 16; i < 32; i += 4) {
      const w = i * 5 + 1;
      sum = (a + (c ^ (d & (b ^ c))) + words[w & 15] + SINES[i]) | 0; a = (b + ((sum << 5) | (sum >>> 27))) | 0;
      sum = (d + (b ^ (c & (a ^ b))) + words[(w + 5) & 15] + SINES[i + 1]) | 0; d = (a + ((sum << 9) | (sum >>> 23))) | 0;
      sum = (c + (a ^ (b & (d ^ a))) + words[(w + 10) & 15] + SINES[i + 2]) | 0; c = (d + ((sum << 14) | (sum >>> 18))) | 0;
      sum = (b + (d ^ (a & (c ^ d))) + words[(w + 15) & 15] + SINES[i + 3]) | 0; b = (c + ((sum << 20) | (sum >>> 12))) | 0;
    }
    for (let i = 32; i < 48; i += 4) {
      const w = i * 3 + 5;
      sum = (a + (b ^ c ^ d) + words[w & 15] + SINES[i]) | 0; a = (b + ((sum << 4) | (sum >>> 28))) | 0;
      sum = (d + (a ^ b ^ c) + words[(w + 3) & 15] + SINES[i + 1]) | 0; d = (a + ((sum << 11) | (sum >>> 21))) | 0;
      sum = (c + (d ^ a ^ b) + words[(w + 6) & 15] + SINES[i + 2]) | 0; c = (d + ((sum << 16) | (sum >>> 16))) | 0;
      sum = (b + (c ^ d ^ a) + words[(w + 9) & 15] + SINES[i + 3]) | 0; b = (c + ((sum << 23) | (sum >>> 9))) | 0;
    }
    for (let i = 48; i < 64; i += 4) {
      const w = i * 7;
      sum = (a + (c ^ (b | ~d)) + words[w & 15] + SINES[i]) | 0; a = (b + ((sum << 6) | (sum >>> 26))) | 0;
      sum = (d + (b ^ (a | ~c)) + words[(w + 7) & 15] + SINES[i + 1]) | 0; d = (a + ((sum << 10) | (sum >>> 22))) | 0;
      sum = (c + (a ^ (d | ~b)) + words[(w + 14) & 15] + SINES[i + 2]) | 0; c = (d + ((sum << 15) | (sum >>> 17))) | 0;
      sum = (b + (d ^ (c | ~a)) + words[(w + 21) & 15] + SINES[i + 3]) | 0; b = (c + ((sum << 21) | (sum >>> 11))) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }
  state.set([a0, b0, c0, d0]);
}

export function md5(bytes) {
  const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476);
  const whole = bytes.length & ~63;
  md5Blocks(state, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 0, whole);
  const rest = bytes.length - whole;
  const tail = new Uint8Array(rest < 56 ? 64 : 128);
  tail.set(bytes.subarray(whole));
  tail[rest] = 128;
  const view = new DataView(tail.buffer);
  view.setUint32(tail.length - 8, (bytes.length * 8) >>> 0, true);
  view.setUint32(tail.length - 4, Math.floor(bytes.length / 536870912), true);
  md5Blocks(state, view, 0, tail.length);
  return hexOf(state.buffer);
}

export function countBytes(bytes) {
  const counts = new Uint32Array(1024);
  const even = bytes.length & ~3;
  for (let i = 0; i < even; i += 4) {
    counts[bytes[i]]++;
    counts[256 + bytes[i + 1]]++;
    counts[512 + bytes[i + 2]]++;
    counts[768 + bytes[i + 3]]++;
  }
  for (let i = even; i < bytes.length; i++) counts[bytes[i]]++;
  return Uint32Array.from({ length: 256 }, (_, i) => counts[i] + counts[256 + i] + counts[512 + i] + counts[768 + i]);
}

export function spread(bytes, counts = countBytes(bytes)) {
  if (!bytes.length) return { entropy: 0, chi2: null };
  const single = Math.fround;
  const expected = single(bytes.length / 256);
  let entropy = 0;
  let chi2 = 0;
  for (const count of counts) {
    if (count) entropy -= (count / bytes.length) * Math.log2(count / bytes.length);
    chi2 = single(chi2 + single(single(single(count - expected) ** 2) / expected));
  }
  return { entropy: Math.abs(entropy), chi2 };
}

const PIECE_WORK = 384 * 1024 * 1024;

export function pieceReader(limit = PIECE_WORK) {
  const buffers = new Map();
  let left = limit;
  return (bytes, task) => {
    if (!buffers.has(bytes.buffer)) buffers.set(bytes.buffer, new Map());
    const seen = buffers.get(bytes.buffer);
    const key = `${bytes.byteOffset}:${bytes.length}`;
    if (!seen.has(key)) {
      if (bytes.length > left) return null;
      left -= bytes.length;
      seen.set(key, task(bytes));
    }
    return seen.get(key);
  };
}

export const measurePiece = (bytes) => ({ ...spread(bytes), md5: md5(bytes) });
export const UNREAD_PIECE = { entropy: null, chi2: null, md5: null };

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const SIGNATURE_LENGTH = 64;
const SMALLEST_BLOCK = 3;
const FIRST_STATE = 0x27;

function findTriggers(bytes, low, high) {
  const mask = 2 ** low - 1;
  const lowest = SMALLEST_BLOCK * 2 ** low;
  const levels = Array.from({ length: high + 1 }, () => ({ ends: [], count: 0, last: 0 }));
  let sum = 0;
  let weighted = 0;
  let shifted = 0;
  let rolling = 0;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    weighted = (weighted - sum + 7 * byte) | 0;
    sum = sum + byte - (i >= 7 ? bytes[i - 7] : 0);
    shifted = (shifted << 5) ^ byte;
    rolling = (sum + weighted + shifted) | 0;
    if (((rolling + 1) & mask) !== 0) continue;
    const next = (rolling >>> 0) + 1;
    for (let level = low, block = lowest; level <= high && next % block === 0; level++, block *= 2) {
      const found = levels[level];
      if (found.count++ < SIGNATURE_LENGTH) found.ends.push(i + 1);
      found.last = i + 1;
    }
  }
  return { levels, atRest: rolling === 0 };
}

function pieceLetter(bytes, from, to) {
  let state = FIRST_STATE;
  for (let i = from; i < to; i++) state = ((state * 19) ^ bytes[i]) & 63;
  return LETTERS[state];
}

function signaturePart(bytes, { ends, count, last }, limit, atRest) {
  let text = "";
  let from = 0;
  for (const end of ends.slice(0, limit)) {
    text += pieceLetter(bytes, from, end);
    from = end;
  }
  if (!atRest) return text + pieceLetter(bytes, from, bytes.length);
  return count > limit ? text + pieceLetter(bytes, from, last) : text;
}

export function ssdeep(bytes) {
  let power = 0;
  while (SMALLEST_BLOCK * 2 ** power * SIGNATURE_LENGTH < bytes.length) power++;
  let low = Math.max(0, power - 3);
  let { levels, atRest } = findTriggers(bytes, low, power + 1);
  while (power > 0 && levels[power].count < SIGNATURE_LENGTH / 2) {
    power--;
    if (power < low) {
      low = 0;
      ({ levels, atRest } = findTriggers(bytes, low, power + 1));
    }
  }
  const first = signaturePart(bytes, levels[power], SIGNATURE_LENGTH - 1, atRest);
  const second = signaturePart(bytes, levels[power + 1], SIGNATURE_LENGTH / 2 - 1, atRest);
  return `${SMALLEST_BLOCK * 2 ** power}:${first}:${second}`;
}

const MIXER = Uint8Array.from((
  "0157310cb0b266a679c10654f9e62ca30ec5d5b5a155da5040ef18e2ec8e26c86eb168678dfdff324d6551122d601fde196bbe4656edf02248f214d6f4e395eb61ea39163cfa" +
  "52afd0057fc76f3e87f8aea9d33a429a6ac3f5ab11bbb6b300f38438944b80859e64827e5b0d99f6d8db7744df4e5358c9637a0b5c208872340a8a1e30b79c233d1a8f4afb5e" +
  "81a23f98aa0773a7f1ce0396373b97dc5a3517837dad0fee4f5f59106989e1e0d9a0257b7649029d2e74099186e4cfd4cad745e51bbc437ca8fc2a041d6c15f713cd27cbe928" +
  "ba93c6c09b21a4bf62cca5b4754c8c24d2ac29369f08b9e871c4e72f927833411c90fedd5dbdc28b702b476db8d1"
).match(/../g), (pair) => parseInt(pair, 16));
const LENGTH_STEPS = (
  "1 2 3 5 7 11 17 25 38 57 86 129 194 291 437 656 854 1110 1443 1876 2439 3171 3475 3823 4205 4626 5088 5597 6157 6772 7450 8195 9014 9916 109" +
  "07 11998 13198 14518 15970 17567 19323 21256 23382 25720 28292 31121 34233 37656 41422 45564 50121 55133 60646 66711 73382 80721 88793 97672" +
  " 107439 118183 130002 143002 157302 173032 190335 209369 230306 253337 278670 306538 337191 370911 408002 448802 493682 543050 597356 657091" +
  " 722800 795081 874589 962048 1058252 1164078 1280486 1408534 1549388 1704327 1874759 2062236 2268459 2495305 2744836 3019320 3321252 3653374" +
  " 4018711 4420582 4862641 5348905 5883796 6472176 7119394 7831333 8614467 9475909 10423501 11465851 12612437 13873681 15261050 16787154 18465" +
  "870 20312458 22343706 24578077 27035886 29739474 32713425 35984770 39583245 43541573 47895730 52685306 57953837 63749221 70124148 77136564 8" +
  "4850228 93335252 102668779 112935659 124229227 136652151 150317384 165349128 181884040 200072456 220079703 242087671 266296456 292926096 322" +
  "218735 354440623 389884688 428873168 471760495 518936559 570830240 627913311 690704607 759775136 835752671 919327967 1011260767 1112386880 1" +
  "223623232 1345985727 1480584256 1628642751 1791507135 1970657856 2167723648 2384496256 2622945920 2885240448 3173764736 3491141248 384025561" +
  "6 4224281216"
).split(" ").map(Number);
const FIRST_MIX = [1, 49, 12, 178, 166, 84, 230].map((salt) => Uint8Array.from({ length: 256 }, (_, i) => MIXER[salt ^ i]));
const BLOCK = 8192;
const swapped = (byte) => ((byte & 15) << 4) | (byte >> 4);

function countBlock(bytes, from, to, start, queue, [first, second, third], mixer, forSum, near, wide, middle, spaced, far, outer) {
  let checksum = start;
  let a = bytes[from - 4];
  let b = bytes[from - 3];
  let c = bytes[from - 2];
  let d = bytes[from - 1];
  let queued = 0;
  for (let i = from; i < to; i++) {
    const e = bytes[i];
    checksum = mixer[mixer[forSum[e] ^ d] ^ checksum];
    queue[queued] = mixer[mixer[near[e] ^ d] ^ c] | (mixer[mixer[wide[e] ^ d] ^ b] << 8) | (mixer[mixer[middle[e] ^ c] ^ b] << 16);
    queue[queued + 1] = mixer[mixer[spaced[e] ^ c] ^ a] | (mixer[mixer[far[e] ^ d] ^ a] << 8) | (mixer[mixer[outer[e] ^ b] ^ a] << 16);
    queued += 2;
    a = b;
    b = c;
    c = d;
    d = e;
  }
  for (let i = 0; i < queued; i++) {
    const three = queue[i];
    first[three & 255]++;
    second[(three >>> 8) & 255]++;
    third[three >>> 16]++;
  }
  return checksum;
}

export function tlsh(bytes) {
  if (bytes.length < 50) return null;
  const queue = new Int32Array(BLOCK * 2);
  const counters = [new Int32Array(256), new Int32Array(256), new Int32Array(256)];
  let checksum = 0;
  for (let from = 4; from < bytes.length; from += BLOCK) checksum = countBlock(bytes, from, Math.min(bytes.length, from + BLOCK), checksum, queue, counters, MIXER, ...FIRST_MIX);
  const buckets = counters[0].map((count, i) => count + counters[1][i] + counters[2][i]);
  const used = buckets.subarray(0, 128);
  const sorted = Uint32Array.from(used).sort();
  const [low, half, top] = [sorted[31], sorted[63], sorted[95]];
  if (!top || used.filter(Boolean).length <= 64) return null;
  const code = [];
  for (let i = 0; i < 32; i++) {
    let value = 0;
    for (let j = 0; j < 4; j++) {
      const count = used[i * 4 + j];
      value |= (count > top ? 3 : count > half ? 2 : count > low ? 1 : 0) << (j * 2);
    }
    code.unshift(value);
  }
  const step = LENGTH_STEPS.findIndex((limit) => bytes.length <= limit);
  const ratios = ((Math.floor((low * 100) / top) % 16) << 4) | (Math.floor((half * 100) / top) % 16);
  return hexOf(Uint8Array.of(swapped(checksum), swapped(step), ratios, ...code)).toUpperCase();
}

const circular = (a, b, size) => Math.min(Math.abs(a - b), size - Math.abs(a - b));

export function tlshDistance(first, second) {
  const [x, y] = [first, second].map((digest) => digest.replace(/^T1/i, "").match(/../g).map((pair) => parseInt(pair, 16)));
  const lengths = circular(swapped(x[1]), swapped(y[1]), 256);
  let distance = lengths > 1 ? lengths * 12 : lengths;
  for (const shift of [0, 4]) {
    const ratio = circular((x[2] >> shift) & 15, (y[2] >> shift) & 15, 16);
    distance += ratio > 1 ? (ratio - 1) * 12 : ratio;
  }
  if (x[0] !== y[0]) distance++;
  for (let i = 3; i < 35; i++) {
    for (let shift = 0; shift < 8; shift += 2) {
      const gap = Math.abs(((x[i] >> shift) & 3) - ((y[i] >> shift) & 3));
      distance += gap === 3 ? 6 : gap;
    }
  }
  return distance;
}

const ALGORITHMS = { MD5: null, SHA1: "SHA-1", SHA256: "SHA-256", SHA384: "SHA-384", SHA512: "SHA-512" };

export function signedParts(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 64 || view.getUint16(0, true) !== 0x5a4d) return null;
  const optional = view.getUint32(60, true) + 24;
  if (optional + 68 > bytes.length || view.getUint32(optional - 24, true) !== 0x4550) return null;
  const count = optional + (view.getUint16(optional, true) === 0x20b ? 108 : 92);
  const parts = [bytes.subarray(0, optional + 64)];
  if (count + 40 > bytes.length || view.getUint32(count, true) < 5) return [...parts, bytes.subarray(optional + 68)];
  const entry = count + 36;
  const [start, size] = [view.getUint32(entry, true), view.getUint32(entry + 4, true)];
  parts.push(bytes.subarray(optional + 68, entry));
  if (!start || !size || start < entry + 8 || start > bytes.length) return [...parts, bytes.subarray(entry + 8)];
  return [...parts, bytes.subarray(entry + 8, start), bytes.subarray(start + size)];
}

export async function authentihash(bytes, algorithm = "SHA256") {
  const name = algorithm.toUpperCase().replace("-", "");
  const parts = signedParts(bytes);
  if (!parts || !Object.hasOwn(ALGORITHMS, name)) return null;
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return name === "MD5" ? md5(joined) : sha(joined, ALGORITHMS[name]);
}

export function imphash(imports) {
  const names = imports.flatMap(({ library, symbols }) => {
    const base = library.toLowerCase().replace(/\.(?:ocx|sys|dll)$/, "");
    return symbols.map(({ name, ordinal }) => `${base}.${(name || `ord${ordinal}`).toLowerCase()}`);
  });
  return names.length ? md5(new TextEncoder().encode(names.join())) : null;
}
