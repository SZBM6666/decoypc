export const KEY_BITS = 40;
export const KEY_SPACE = 2 ** KEY_BITS;

const riceBitsFor = (count) => Math.max(1, Math.floor(Math.log2(KEY_SPACE / Math.max(1, count))));

export function packKeys(sorted) {
  const rice = riceBitsFor(sorted.length);
  const unit = 2 ** rice;
  const out = [];
  let current = 0;
  let used = 0;
  const push = (bit) => {
    current = (current << 1) | bit;
    if (++used === 8) { out.push(current); current = 0; used = 0; }
  };
  let previous = 0;
  for (const key of sorted) {
    const gap = key - previous;
    previous = key;
    for (let i = Math.floor(gap / unit); i > 0; i--) push(1);
    push(0);
    const rest = gap % unit;
    for (let bit = rice - 1; bit >= 0; bit--) push(Math.floor(rest / 2 ** bit) % 2);
  }
  while (used) push(0);
  return Uint8Array.from(out);
}

export function unpackKeys(bytes, count) {
  const rice = riceBitsFor(count);
  const unit = 2 ** rice;
  const keys = new Float64Array(count);
  let at = 0;
  let previous = 0;
  const next = () => { const bit = (bytes[at >> 3] >> (7 - (at & 7))) & 1; at++; return bit; };
  for (let i = 0; i < count; i++) {
    let whole = 0;
    while (next()) whole++;
    let rest = 0;
    for (let bit = 0; bit < rice; bit++) rest = rest * 2 + next();
    previous += whole * unit + rest;
    keys[i] = previous;
  }
  return keys;
}

export function findKey(keys, key) {
  let low = 0;
  let high = keys.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (keys[middle] === key) return middle;
    if (keys[middle] < key) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

export const keyOfHex = (hex) => parseInt(hex.slice(0, KEY_BITS / 4), 16);
export const shortKey = (key53) => key53 % KEY_SPACE;
