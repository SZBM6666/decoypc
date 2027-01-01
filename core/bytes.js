import { inflatePartial } from "./formats/inflate.js";

const latin1 = new TextDecoder("latin1");
const utf8 = new TextDecoder("utf-8");

export const toLatin1 = (bytes) => latin1.decode(bytes);
export const toUtf8 = (bytes) => utf8.decode(bytes);

export async function sha256(bytes) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function entropy(bytes) {
  if (!bytes.length) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i++) counts[bytes[i]]++;
  let sum = 0;
  for (const count of counts) {
    if (count) sum -= (count / bytes.length) * Math.log2(count / bytes.length);
  }
  return sum;
}

export async function inflate(bytes, format, limit) {
  if (format === "deflate-raw" && bytes.length <= 1500) {
    const small = inflatePartial(bytes, limit + 1);
    if (small.complete && small.used === bytes.length && small.bytes.length <= limit) return small.bytes.slice();
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error("Unpacked data is too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const isText = (b) => (b >= 32 && b < 127) || b === 9;

export function extractStrings(bytes, min = 5) {
  const out = [];
  let start = -1;
  for (let i = 0; i <= bytes.length; i++) {
    if (i < bytes.length && isText(bytes[i])) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= min) out.push(toLatin1(bytes.subarray(start, i)));
      start = -1;
    }
  }
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (!isText(bytes[i]) || bytes[i + 1] !== 0) continue;
    let end = i;
    let text = "";
    while (end + 1 < bytes.length && isText(bytes[end]) && bytes[end + 1] === 0) {
      text += String.fromCharCode(bytes[end]);
      end += 2;
    }
    if (text.length >= min) out.push(text);
    i = end;
  }
  return out;
}

export function indexOf(bytes, needle, from = 0) {
  outer: for (let i = bytes.indexOf(needle[0], from); i >= 0; i = bytes.indexOf(needle[0], i + 1)) {
    if (i + needle.length > bytes.length) return -1;
    for (let j = 1; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
