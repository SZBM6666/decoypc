const encoder = new TextEncoder();

export function murmur3(bytes, seed = 0) {
  const length = bytes.length;
  const blocks = length & ~3;
  let hash = seed;
  for (let i = 0; i < blocks; i += 4) {
    let k = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24);
    k = Math.imul(k, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    hash ^= Math.imul(k, 0x1b873593);
    hash = (hash << 13) | (hash >>> 19);
    hash = (Math.imul(hash, 5) + 0xe6546b64) | 0;
  }
  let tail = 0;
  if ((length & 3) === 3) tail ^= bytes[blocks + 2] << 16;
  if ((length & 3) >= 2) tail ^= bytes[blocks + 1] << 8;
  if (length & 3) {
    tail ^= bytes[blocks];
    tail = Math.imul(tail, 0xcc9e2d51);
    tail = (tail << 15) | (tail >>> 17);
    hash ^= Math.imul(tail, 0x1b873593);
  }
  hash ^= length;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return hash ^ (hash >>> 16);
}

export function hashInto(target, start, size, pairs, alternateSign = true) {
  const sums = new Float64Array(size);
  for (const [name, value] of pairs) {
    if (value === 0) continue;
    const hash = murmur3(encoder.encode(name));
    const slot = hash === -2147483648 ? (2147483647 - (size - 1)) % size : Math.abs(hash) % size;
    sums[slot] += alternateSign && hash < 0 ? -value : value;
  }
  target.set(sums, start);
}

export const hashNamesInto = (target, start, size, names, alternateSign = true) =>
  hashInto(target, start, size, names.map((name) => [name, 1]), alternateSign);
