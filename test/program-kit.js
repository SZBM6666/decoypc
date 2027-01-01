const le = (value, size) => Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** i) & 255);

export function buildProgram({ imports = { "kernel32.dll": ["ExitProcess"] }, texts = {}, code, sections = [] }) {
  const BASE = 0x400000, DATA = 0x2000, CODE = 0x1000;
  const data = [], places = {}, slots = {};
  const put = (bytes) => { const at = data.length; data.push(...bytes); while (data.length % 4) data.push(0); return DATA + at; };
  const ascii = (text) => [...new TextEncoder().encode(text), 0];
  for (const [name, text] of Object.entries(texts)) places[name] = BASE + put(ascii(text));
  const tables = Object.entries(imports).map(([dll, names]) => ({ dll: put(ascii(dll)), names, hints: names.map((name) => put([0, 0, ...ascii(name)])) }));
  for (const table of tables) {
    table.lookup = put([...table.hints, 0].flatMap((rva) => le(rva, 4)));
    table.slots = put([...table.hints, 0].flatMap((rva) => le(rva, 4)));
    table.names.forEach((name, i) => { slots[name] = BASE + table.slots + i * 4; });
  }
  const directory = put([...tables.flatMap((t) => [...le(t.lookup, 4), ...le(0, 8), ...le(t.dll, 4), ...le(t.slots, 4)]), ...le(0, 20)]);
  const body = [];
  const push = (value) => (typeof value === "number" ? [0x68, ...le(value, 4)] : value === "eax" ? [0x50] : [0x68, ...le(places[value], 4)]);
  const call = (name, ...args) => body.push(...args.reverse().flatMap(push), 0xff, 0x15, ...le(slots[name], 4));
  const stopIfZero = () => body.push(0x85, 0xc0, 0x75, 0x08, 0x6a, 0x00, 0xff, 0x15, ...le(slots.ExitProcess, 4));
  code({ call, stopIfZero, raw: (...bytes) => body.push(...bytes) });
  const parts = [{ name: ".text", rva: CODE, bytes: body, flags: 0x60000020 }, { name: ".data", rva: DATA, bytes: data, flags: 0xc0000040 }, ...sections];
  const pad = (n, size) => Math.ceil(n / size) * size;
  let raw = 0x400, next = 0;
  const heads = [], bodies = [];
  for (const part of parts) {
    const rva = part.rva ?? next, size = pad(part.bytes.length, 0x200);
    heads.push(...[...part.name.padEnd(8, "\0")].map((c) => c.charCodeAt(0)), ...le(Math.max(part.bytes.length, 1), 4), ...le(rva, 4), ...le(size, 4), ...le(raw, 4), ...le(0, 12), ...le(part.flags ?? 0x40000040, 4));
    bodies.push([raw, part.bytes]);
    raw += size;
    next = pad(rva + part.bytes.length, 0x1000);
  }
  const out = new Uint8Array(raw);
  const optional = [0x0b, 1, 6, 0, ...le(0x200, 4), ...le(0x200, 4), ...le(0, 4), ...le(CODE, 4), ...le(CODE, 4), ...le(DATA, 4), ...le(BASE, 4), ...le(0x1000, 4), ...le(0x200, 4), 4, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, ...le(0, 4), ...le(next, 4), ...le(0x400, 4), ...le(0, 4), 2, 0, 0, 0, ...le(0x100000, 4), ...le(0x1000, 4), ...le(0x100000, 4), ...le(0x1000, 4), ...le(0, 4), ...le(16, 4)];
  const folders = new Array(128).fill(0);
  folders.splice(8, 8, ...le(directory, 4), ...le(tables.length * 20 + 20, 4));
  out.set([0x4d, 0x5a], 0); out.set(le(0x80, 4), 60);
  out.set([0x50, 0x45, 0, 0, 0x4c, 1, ...le(parts.length, 2), ...le(0x5f000000, 4), ...le(0, 8), ...le(224, 2), ...le(0x102, 2), ...optional, ...folders, ...heads], 0x80);
  for (const [at, bytes] of bodies) out.set(bytes, at);
  return out;
}
