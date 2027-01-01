import { REPLY } from "./pc.js";

const text = (value) => new TextEncoder().encode(value);
const OFFICIAL = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:python\.org|pypa\.io|pypi\.org|pythonhosted\.org|nodejs\.org|microsoft\.com|windowsupdate\.com|visualstudio\.com|7-zip\.org|ffmpeg\.org|gyan\.dev|dl\.google\.com)\//i;
const SETUP = /^(?:https?:\/\/)?(?:(?:www\.|community\.)?chocolatey\.org\/install\.ps1|(?:get\.)?scoop\.sh\b|astral\.sh\/(?:uv|ruff)\/|(?:www\.)?bun\.(?:sh|com)\/install\.ps1|deno\.land\/(?:x\/install\/)?install\.ps1|get\.pnpm\.io\/|ohmyposh\.dev\/install\.ps1)/i;
export const isSetup = (url) => SETUP.test(url);
export const isOfficial = (url) => OFFICIAL.test(url) || SETUP.test(url);

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (data) => { let c = 0xffffffff; for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const fields = (...list) => { const out = new Uint8Array(list.reduce((n, [size]) => n + size, 0)), view = new DataView(out.buffer); let at = 0; for (const [size, value] of list) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size; } return out; };

export function makeZip(entries) {
  const bodies = [], index = [];
  let at = 0;
  for (const [name, data] of entries) {
    const label = text(name), sum = crc32(data), common = [[2, 20], [2, 0], [2, 0], [2, 0x6000], [2, 0x5d99], [4, sum], [4, data.length], [4, data.length], [2, label.length], [2, 0]];
    const head = join(fields([4, 0x04034b50], ...common), label);
    index.push(join(fields([4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0x20], [4, at]), label));
    bodies.push(head, data);
    at += head.length + data.length;
  }
  const table = join(...index);
  return join(...bodies, table, fields([4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, table.length], [4, at], [2, 0]));
}
const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const BACKS = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const codeTable = (sizes) => {
  const table = new Uint16Array(32768), next = new Uint16Array(17), count = new Uint16Array(17);
  for (const n of sizes) if (n) count[n]++;
  for (let n = 1, code = 0; n < 16; n++) { code = (code + count[n - 1]) << 1; next[n] = code; }
  sizes.forEach((n, symbol) => { if (!n) return; let code = next[n]++, turned = 0; for (let i = 0; i < n; i++) { turned = (turned << 1) | (code & 1); code >>= 1; } for (let i = turned; i < 32768; i += 1 << n) table[i] = (symbol << 4) | n; });
  return table;
};
let plainTables;
export function inflateNow(data, wanted, past = new Uint8Array()) {
  const size = wanted + past.length, out = new Uint8Array(size);
  out.set(past);
  let at = 0, place = past.length, held = 0, count = 0;
  const need = (n) => { while (count < n) { held |= (data[at++] ?? 0) << count; count += 8; } };
  const bits = (n) => { need(n); const value = held & ((1 << n) - 1); held >>>= n; count -= n; return value; };
  const symbol = (table) => { need(15); const entry = table[held & 32767], n = entry & 15; if (!n) throw new Error("damaged archive"); held >>>= n; count -= n; return entry >> 4; };
  for (let last = 0; !last;) {
    last = bits(1);
    const kind = bits(2);
    if (kind === 0) { at -= count >> 3; held = count = 0; const n = data[at] | (data[at + 1] << 8); at += 4; out.set(data.subarray(at, at + n).subarray(0, size - place), place); at += n; place += n; if (at > data.length) throw new Error("damaged archive"); continue; }
    if (kind === 3) throw new Error("damaged archive");
    let tables = plainTables ??= [codeTable(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), codeTable(new Array(30).fill(5))];
    if (kind === 2) {
      const literals = bits(5) + 257, backs = bits(5) + 1, codes = bits(4) + 4, sizes = new Array(19).fill(0), all = [];
      for (let i = 0; i < codes; i++) sizes[ORDER[i]] = bits(3);
      const table = codeTable(sizes);
      while (all.length < literals + backs) { const s = symbol(table); if (s < 16) all.push(s); else { const value = s === 16 ? all.at(-1) : 0; for (let n = s === 16 ? bits(2) + 3 : s === 17 ? bits(3) + 3 : bits(7) + 11; n; n--) all.push(value); } }
      tables = [codeTable(all.slice(0, literals)), codeTable(all.slice(literals, literals + backs))];
    }
    for (;;) {
      const s = symbol(tables[0]);
      if (s < 256) { out[place++] = s; if (place > size) throw new Error("damaged archive"); continue; }
      if (s === 256) break;
      const length = LENGTHS[s - 257] + bits(LENGTH_BITS[s - 257]), b = symbol(tables[1]), back = BACKS[b] + bits(b < 4 ? 0 : (b >> 1) - 1);
      if (back > place || place + length > size || at > data.length + 8) throw new Error("damaged archive");
      for (let i = 0; i < length; i++, place++) out[place] = out[place - back];
    }
  }
  return past.length ? out.subarray(past.length, place) : out;
}
export function readZip(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), out = [];
  let end = data.length - 22, room = 512 * 1024 * 1024;
  while (end >= 0 && end > data.length - 66000 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return out;
  for (let at = view.getUint32(end + 16, true), n = view.getUint16(end + 10, true); n && at + 46 <= data.length && view.getUint32(at, true) === 0x02014b50; n--) {
    const kind = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true), length = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + length)), locked = view.getUint16(at + 8, true) & 1;
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (locked || local + 30 > data.length || size > room || name.endsWith("/")) continue;
    const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), part = data.subarray(from, from + packed);
    room -= size;
    try { if (kind === 0) out.push([name, part.slice()]); else if (kind === 8) out.push([name, inflateNow(part, size)]); } catch {}
  }
  return out;
}

const PYTHON = (n) => ["python.exe", "pythonw.exe", "python3.dll", `python3${n}.dll`, `python3${n}.zip`, `python3${n}._pth`, "vcruntime140.dll", "vcruntime140_1.dll", "libffi-8.dll", "libssl-3.dll", "libcrypto-3.dll", "sqlite3.dll", "_ssl.pyd", "_socket.pyd", "_ctypes.pyd", "_sqlite3.pyd", "_hashlib.pyd", "_bz2.pyd", "_lzma.pyd", "select.pyd", "pyexpat.pyd", "unicodedata.pyd", "LICENSE.txt"];
export function fileFrom(url) {
  const path = url.replace(/[?#].*$/, ""), last = path.split("/").pop(), official = isOfficial(url), mark = official ? "official file" : REPLY;
  const program = (name) => (/\.(?:exe|dll|pyd|scr|sys)$/i.test(name) ? join(text("MZ\x90\0"), text(mark), new Uint8Array(4096)) : /\._pth$/.test(name) ? text(`${name.replace("._pth", ".zip")}\r\n.\r\n\r\n#import site\r\n`) : text(mark));
  if (/\.(?:zip|nupkg|whl|jar)$/i.test(last)) {
    const python = last.match(/^python-3\.(\d+)[\w.]*-embed/i), node = last.match(/^(node-v[\w.-]+)\.zip$/i);
    const names = python ? PYTHON(python[1]) : node ? [`${node[1]}/node.exe`] : [`${last.replace(/\.\w+$/, "")}.exe`, "readme.txt"];
    return makeZip(names.map((name) => [name, program(name)]));
  }
  return program(last);
}
