import { indexOf, toLatin1, toUtf8 } from "./bytes.js";

const MOST_FILES = 4000, MOST_TEXT = 64 * 1024 * 1024, FAR_FROM_END = 0x20000;
const bytesOf = (text) => new TextEncoder().encode(text);
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function* places(bytes, needle, from = 0) {
  for (let at = indexOf(bytes, needle, from); at >= 0; at = indexOf(bytes, needle, at + 1)) yield at;
}
const lastPlace = (bytes, needle, reach = FAR_FROM_END) => {
  const from = Math.max(0, bytes.length - reach), found = toLatin1(bytes.subarray(from)).lastIndexOf(toLatin1(needle));
  return found < 0 ? -1 : from + found;
};

async function expand(bytes, format) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const SNAPSHOT = bytesOf("REQUIRE_COMMON, "), WRAPPER = "(function(process, require, console, EXECPATH_FD, PAYLOAD_POSITION, PAYLOAD_SIZE) {", SEPARATOR = "\n,\n";
const COMPILED = "0", CONTENT = "1", GZIP = 1;
async function readSnapshot(bytes, from) {
  for (const at of places(bytes, SNAPSHOT, from)) {
    if (bytes.length - at > MOST_TEXT) continue;
    const start = lastPlace(bytes.subarray(0, at), bytesOf(WRAPPER), 0x10000), parts = toUtf8(bytes.subarray(at)).split(SEPARATOR);
    const place = parts.findIndex((part, i) => i > 0 && /^"(?:[^"\\\n]|\\.)*"$/.test(part));
    if (start < 0 || place < 1) continue;
    const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
    const table = parse(parts[place - 1].slice(parts[place - 1].lastIndexOf("\n") + 1)), names = parse(parts[place + 2] ?? "") ?? {}, how = parseInt(parts[place + 3], 10) || 0;
    if (!table) continue;
    const words = new Map(Object.entries(names).map(([word, short]) => [short, word])), entries = Object.entries(table);
    const plain = (path) => (how ? path.split("/").map((word) => words.get(word) ?? word).join("/") : path).replace(/^(?:[A-Z]:)?[\\/]snapshot[\\/]/i, "").replace(/\\/g, "/");
    const size = entries.reduce((most, [, stores]) => Math.max(most, ...[COMPILED, CONTENT].map((store) => (stores[store] ? stores[store][0] + stores[store][1] : 0))), 0), base = start - size;
    if (base < 0) continue;
    const main = parse(parts[place]), files = [];
    let skipped = 0;
    for (const [path, stores] of entries.slice(0, MOST_FILES)) {
      const store = stores[CONTENT] ?? stores[COMPILED];
      if (!store) continue;
      let data = bytes.subarray(base + store[0], base + store[0] + store[1]);
      if (how === GZIP) { try { data = await expand(data, "gzip"); } catch { skipped++; continue; } } else if (how) { skipped++; continue; }
      const file = { name: plain(path) + (stores[CONTENT] ? "" : "c"), bytes: data };
      if (path === main) files.unshift(file); else files.push(file);
    }
    return { label: "Node.js program made with pkg", files, skipped };
  }
  return null;
}

const BLOB = [0x20, 0xda, 0x43, 0x01], LONGEST_PATH = 4096, WITH_SNAPSHOT = 2, WITH_CACHE = 4, WITH_ASSETS = 8;
function readBlob(bytes, from) {
  const view = viewOf(bytes), readable = (at, size) => size > 0 && size < LONGEST_PATH && /^[^\0-\x1f]+$/.test(toUtf8(bytes.subarray(at, at + size)));
  const sizeAt = (at) => (at + 8 <= bytes.length ? Number(view.getBigUint64(at, true)) : Infinity);
  for (const at of places(bytes, BLOB, from)) {
    if (at + 32 > bytes.length || view.getUint32(at + 4, true) > 0xff) continue;
    const flags = view.getUint32(at + 4, true), start = [8, 9, 10].map((skip) => at + skip).find((place) => readable(place + 8, sizeAt(place)) && place + 16 + sizeAt(place) + sizeAt(place + 8 + sizeAt(place)) <= bytes.length);
    if (start === undefined) continue;
    let place = start;
    const next = () => { const size = sizeAt(place); if (!(place + 8 + size <= bytes.length)) return null; const data = bytes.subarray(place + 8, place + 8 + size); place += 8 + size; return data; };
    const path = toUtf8(next()), files = [{ name: (path.split(/[\\/]/).pop() || "main.js") + (flags & WITH_SNAPSHOT ? "c" : ""), bytes: next() }];
    if (flags & WITH_CACHE && !(flags & WITH_SNAPSHOT)) next();
    if (flags & WITH_ASSETS) {
      const count = Math.min(sizeAt(place), MOST_FILES);
      place += 8;
      for (let i = 0; i < count; i++) { const name = next(), data = name && next(); if (!data) break; files.push({ name: toUtf8(name), bytes: data }); }
    }
    return { label: "Node.js program in a single file", files, skipped: 0 };
  }
  return null;
}

const NEXE = bytesOf("<nexe~~sentinel>");
function readNexe(bytes) {
  const at = lastPlace(bytes, NEXE);
  if (at < 0 || at + 32 > bytes.length) return null;
  const view = viewOf(bytes), code = view.getFloat64(at + 16, true), more = view.getFloat64(at + 24, true);
  if (!(code > 0) || !(more >= 0) || code + more > at) return null;
  const rest = bytes.subarray(at - more, at), files = [{ name: "main.js", bytes: bytes.subarray(at - more - code, at - more) }];
  if (rest.length) files.push({ name: rest[0] === 0x50 && rest[1] === 0x4b ? "files.zip" : "files.js", bytes: rest });
  return { label: "Node.js program made with nexe", files, skipped: 0 };
}

const BUN = bytesOf("\n---- Bun! ----\n"), BUN_ROOT = /^(?:B:[\\/]~BUN|\/\$bunfs)[\\/](?:root[\\/])?/, TAIL = 32, RECORDS = [52, 36, 32, 28, 60, 44];
function readBun(bytes) {
  const end = [...places(bytes, BUN)].at(-1);
  if (end === undefined || end < TAIL) return null;
  const view = viewOf(bytes);
  for (const tail of [TAIL, 40, 48, 24]) {
    const size = Number(view.getBigUint64(end - tail, true)), base = end - tail - size, table = view.getUint32(end - tail + 8, true), room = view.getUint32(end - tail + 12, true);
    if (!(base >= 0) || !room || table + room > size) continue;
    const slice = (at) => { const from = view.getUint32(at, true), length = view.getUint32(at + 4, true); return from + length <= size ? bytes.subarray(base + from, base + from + length) : null; };
    for (const step of RECORDS) {
      if (room % step) continue;
      const files = [];
      for (let at = base + table; at < base + table + room && files.length < MOST_FILES; at += step) {
        const name = slice(at), data = slice(at + 8), path = name && name.length < LONGEST_PATH ? toUtf8(name) : "";
        if (!data || !BUN_ROOT.test(path)) { files.length = 0; break; }
        files.push({ name: path.replace(BUN_ROOT, "").replace(/\\/g, "/"), bytes: data });
      }
      const full = files.filter((file) => file.bytes.length);
      if (full.length) return { label: "JavaScript program made with Bun", files: full, skipped: files.length - full.length };
    }
  }
  return null;
}

const MARKS = [["NODE_SEA_FUSE_", readBlob], ["PAYLOAD_POSITION", readSnapshot]].map(([mark, read]) => [bytesOf(mark), read]);
export async function unpackNodeProgram(bytes) {
  for (const read of [readNexe, readBun]) { const found = read(bytes); if (found) return found; }
  for (const [mark, read] of MARKS) { const at = indexOf(bytes, mark); const found = at >= 0 && await read(bytes, 0); if (found) return found; }
  return null;
}
