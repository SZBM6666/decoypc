const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function buildTable(lengths) {
  const counts = new Uint16Array(16);
  for (const length of lengths) counts[length]++;
  counts[0] = 0;
  const next = new Uint16Array(16);
  for (let bits = 1; bits < 16; bits++) next[bits] = next[bits - 1] + counts[bits - 1];
  const symbols = new Uint16Array(lengths.length);
  lengths.forEach((length, symbol) => { if (length) symbols[next[length]++] = symbol; });
  return { counts, symbols };
}

const FIXED_LITERALS = buildTable(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
const FIXED_DISTANCES = buildTable(new Array(30).fill(5));

export function inflatePartial(bytes, limit = 32 * 1024 * 1024) {
  let out = new Uint8Array(Math.min(limit, Math.max(1024, bytes.length * 4)));
  let size = 0;
  let at = 0;
  let buffer = 0;
  let available = 0;
  let complete = false;

  const bits = (count) => {
    while (available < count) {
      if (at >= bytes.length) throw new Error("The data ends early");
      buffer |= bytes[at++] << available;
      available += 8;
    }
    const value = buffer & ((1 << count) - 1);
    buffer >>>= count;
    available -= count;
    return value;
  };
  const decode = ({ counts, symbols }) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length < 16; length++) {
      code |= bits(1);
      const count = counts[length];
      if (code - count < first) return symbols[index + code - first];
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error("The data is damaged");
  };
  const reserve = (extra) => {
    if (size + extra > limit) throw new Error("Unpacked data is too large");
    if (size + extra <= out.length) return;
    const larger = new Uint8Array(Math.min(limit, Math.max(size + extra, out.length * 2)));
    larger.set(out.subarray(0, size));
    out = larger;
  };

  try {
    let last = 0;
    while (!last) {
      last = bits(1);
      const type = bits(2);
      if (type === 3) throw new Error("The data is damaged");
      if (type === 0) {
        buffer = 0;
        available = 0;
        if (at + 4 > bytes.length) throw new Error("The data ends early");
        const length = Math.min(bytes[at] | (bytes[at + 1] << 8), bytes.length - at - 4);
        at += 4;
        reserve(length);
        out.set(bytes.subarray(at, at + length), size);
        size += length;
        at += length;
        continue;
      }
      let literals = FIXED_LITERALS;
      let distances = FIXED_DISTANCES;
      if (type === 2) {
        const literalCount = bits(5) + 257;
        const distanceCount = bits(5) + 1;
        const lengthCount = bits(4) + 4;
        const lengths = new Array(19).fill(0);
        for (let i = 0; i < lengthCount; i++) lengths[LENGTH_ORDER[i]] = bits(3);
        const lengthTable = buildTable(lengths);
        const all = [];
        while (all.length < literalCount + distanceCount) {
          const symbol = decode(lengthTable);
          if (symbol < 16) { all.push(symbol); continue; }
          const value = symbol === 16 ? all.at(-1) ?? 0 : 0;
          const repeat = symbol === 16 ? 3 + bits(2) : symbol === 17 ? 3 + bits(3) : 11 + bits(7);
          for (let i = 0; i < repeat; i++) all.push(value);
        }
        literals = buildTable(all.slice(0, literalCount));
        distances = buildTable(all.slice(literalCount, literalCount + distanceCount));
      }
      while (true) {
        const symbol = decode(literals);
        if (symbol === 256) break;
        if (symbol < 256) { reserve(1); out[size++] = symbol; continue; }
        if (symbol > 285) throw new Error("The data is damaged");
        const length = LENGTH_BASE[symbol - 257] + bits(LENGTH_EXTRA[symbol - 257]);
        const slot = decode(distances);
        if (slot > 29) throw new Error("The data is damaged");
        const distance = DISTANCE_BASE[slot] + bits(DISTANCE_EXTRA[slot]);
        if (distance > size) throw new Error("The data is damaged");
        reserve(length);
        for (let i = 0; i < length; i++, size++) out[size] = out[size - distance];
      }
    }
    complete = true;
  } catch {}
  return { bytes: out.subarray(0, size), complete, used: at - (available >> 3) };
}

export function gzipBody(bytes) {
  if (bytes.length < 18 || bytes[0] !== 0x1f || bytes[1] !== 0x8b || bytes[2] !== 8) return null;
  const flags = bytes[3];
  let at = 10;
  let name = "";
  if (flags & 4) at += 2 + (bytes[at] | (bytes[at + 1] << 8));
  if (flags & 8) {
    const from = at;
    while (at < bytes.length && bytes[at]) at++;
    name = String.fromCharCode(...bytes.subarray(from, Math.min(at, from + 255)));
    at++;
  }
  if (flags & 16) {
    while (at < bytes.length && bytes[at]) at++;
    at++;
  }
  if (flags & 2) at += 2;
  return at < bytes.length ? { name, body: bytes.subarray(at) } : null;
}

export function unpackAny(bytes, limit) {
  const gzip = gzipBody(bytes);
  if (gzip) return inflatePartial(gzip.body, limit).bytes;
  const zlib = bytes.length > 6 && (bytes[0] & 15) === 8 && ((bytes[0] << 8) | bytes[1]) % 31 === 0;
  const result = inflatePartial(zlib ? bytes.subarray(2) : bytes, limit);
  return result.complete ? result.bytes : null;
}
