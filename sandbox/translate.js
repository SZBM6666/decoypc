const INTERPRETER = 790, WAY = 4, MARK = 0xfe, HOT_LIST = 1024, COUNTERS = 65536, FRAME = 2048, USES = 262144, LEVEL = 2;
const STOP_CHECK = 1841, BLOCK_HOOK = 1275, BLOCK_KIND = 3;
const HELPERS = { load0: 209, load1: 264, load2: 309, load3: 430, store0: 262, store1: 424, store2: 422, store3: 107 };
const JUMP = [0x20, 1, 0x41, 3, 0x6a, 0x41, 0x7c, 0x71, 0x22, 1, 0x20, 1, 0x28, 2, 0, 0x6a, 0x41, 4, 0x6a, 0x21, 1, 0x0c, 4];
const LEAVE = [0x20, 4, 0x41, 0xc0, 5, 0x6a, 0x24, 0, 0x20, 1, 0x41, 0x80, 0x80, 0x80, 0x80, 0x78, 0x72, 0x0f];
const NOTICE_WRITES = 432, NEW_BLOCK = 437;
const RUNNABLE_PAGE = [0x20, 5, 0x29, 3, 16, 0x42, 0x7f, 0x52, 0x0d, 0];
const PAGE_HAS_CODE = [0x20, 11, 0x04, 0x7f, 0x20, 11, 0x28, 2, 0, 0x05, 0x41, 0, 0x0b, 0x0d, 0];
const SHORT_PAGE = [0x42, 0x80, 0xe0, 0xff, 0xff, 0x0f], WHOLE_PAGE = [0x42, 0x80, 0xe0, 0xff, 0xff, 0x7f];
const BEFORE_SCAN = [0x41, 0xc8, 0x10, 0x6b, 0x21, 7, 0x03, 0x40], SCAN_SIZE = [0x28, 2, 0, 0x22, 13, 0x41, 6, 0x76, 0x22, 9, 0x04, 0x40];
const INVALID_HOOKS = [532, 544, 556, 568, 580, 592], NO_HOOK = [0x1a, 0x41, 0, 1];

const leb = (value) => { const out = []; do { const low = value & 127; value >>>= 7; out.push(value ? low | 128 : low); } while (value); return out; };
const signedLeb = (value) => { value |= 0; const out = []; for (;;) { const low = value & 127; value >>= 7; if ((value === 0 && !(low & 64)) || (value === -1 && low & 64)) { out.push(low); return out; } out.push(low | 128); } };
const readLeb = (source, at) => { let value = 0, shift = 0, byte; do { byte = source[at++]; value |= (byte & 127) << shift; shift += 7; } while (byte & 128); return [value >>> 0, at]; };
const name = (text) => [text.length, ...[...text].map((c) => c.charCodeAt(0))];
const sized = (bytes) => [...leb(bytes.length), ...bytes];
const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const find = (bytes, wanted, from = 0) => { for (let at = bytes.indexOf(wanted[0], from); at >= 0; at = bytes.indexOf(wanted[0], at + 1)) { let i = 1; while (i < wanted.length && bytes[at + i] === wanted[i]) i++; if (i === wanted.length) return at; } return -1; };

const wrapper = (original, base) => sized([
  1, 4, 0x7f,
  0x23, base, 0x22, 3, 0x04, 0x40, 0x20, 3, 0x20, 0, 0x36, 2, 12, 0x0b,
  0x03, 0x40,
  0x20, 1, 0x2d, 0, 0, 0x41, ...signedLeb(MARK), 0x46, 0x04, 0x7f,
  0x20, 0, 0x20, 1, 0x20, 1, 0x28, 0, 2, 0x11, WAY, 0,
  0x05,
  0x23, base, 0x22, 3, 0x04, 0x40,
  0x20, 3, 0x20, 1, 0x41, 4, 0x76, 0x41, ...signedLeb(COUNTERS - 1), 0x71, 0x41, 2, 0x74, 0x6a, 0x22, 5,
  0x20, 5, 0x28, 2, ...leb(FRAME + 8192), 0x41, 1, 0x6a, 0x22, 4, 0x36, 2, ...leb(FRAME + 8192),
  0x20, 4, 0x20, 3, 0x28, 2, 4, 0x4f, 0x04, 0x40,
  0x20, 3, 0x28, 2, 0, 0x22, 4, 0x41, ...signedLeb(HOT_LIST), 0x49, 0x04, 0x40,
  0x20, 3, 0x20, 4, 0x41, 1, 0x6a, 0x36, 2, 0,
  0x20, 3, 0x20, 4, 0x41, 2, 0x74, 0x6a, 0x20, 1, 0x36, 2, ...leb(FRAME),
  0x20, 5, 0x41, 0, 0x36, 2, ...leb(FRAME + 8192),
  0x0b, 0x0b, 0x0b,
  0x20, 0, 0x20, 1, 0x10, ...leb(original),
  0x0b, 0x22, 2, 0x41, 0, 0x48, 0x04, 0x40,
  0x20, 2, 0x41, ...signedLeb(0x7fffffff), 0x71, 0x21, 1, 0x0c, 1, 0x0b,
  0x0b, 0x20, 2, 0x0b,
]);

const PROTECT_TYPE = [0x60, 3, 0x7f, 0x7e, 0x7e, 0];
const protectPages = sized([
  2, 2, 0x7f, 1, 0x7e,
  0x03, 0x40, 0x41, 0, 0x21, 3,
  0x03, 0x40,
  0x20, 0, 0x41, 40, 0x6b, 0x20, 3, 0x41, 3, 0x74, 0x6a, 0x22, 4, 0x28, 2, 4,
  0x20, 1, 0x42, 6, 0x88, 0xa7, 0x20, 4, 0x28, 2, 0, 0x71, 0x6a, 0x22, 4, 0x29, 3, 8, 0x22, 5,
  0x42, ...signedLeb(3648), 0x83, 0x50, 0x20, 5, 0x42, ...signedLeb(-4096), 0x83, 0x20, 1, 0x51, 0x71, 0x04, 0x40,
  0x20, 4, 0x20, 5, 0x42, ...signedLeb(1024), 0x84, 0x37, 3, 8, 0x0b,
  0x20, 3, 0x41, 1, 0x6a, 0x22, 3, 0x41, 3, 0x49, 0x0d, 0, 0x0b,
  0x20, 2, 0x42, ...signedLeb(4096), 0x56, 0x04, 0x40,
  0x20, 2, 0x42, ...signedLeb(4096), 0x7d, 0x21, 2, 0x20, 1, 0x42, ...signedLeb(4096), 0x7c, 0x21, 1, 0x0c, 1, 0x0b,
  0x0b, 0x0b,
]);

const TEXT_COMPARE = 180;
const SEARCH_START = [0x20, 4, 0x20, 5, 0x6b, 0x22, 7, 0x41, 0, 0x48, 0x0d, 0, 0x20, 5, 0x41, 0, 0x4c, 0x04, 0x40];
const SEARCH_PART = [
  0x41, 0, 0x21, 8, 0x20, 3, 0x41, 1, 0x71, 0x21, 17,
  0x20, 4, 0x20, 14, 0x4a, 0x04, 0x7f, 0x20, 14, 0x05, 0x20, 4, 0x20, 5, 0x6b, 0x0b, 0x21, 11,
  0x02, 0x40, 0x03, 0x40,
  0x20, 11, 0x41, 0, 0x48, 0x0d, 1, 0x41, 1, 0x21, 12,
  0x20, 4, 0x41, 1, 0x6b, 0x20, 11, 0x6b, 0x22, 13, 0x20, 5, 0x41, 1, 0x6b, 0x22, 15, 0x20, 13, 0x20, 15, 0x48, 0x1b, 0x21, 13,
  0x02, 0x40, 0x03, 0x40,
  0x20, 13, 0x41, 0, 0x48, 0x0d, 1,
  0x20, 17, 0x04, 0x7f,
  0x20, 2, 0x20, 11, 0x20, 13, 0x6a, 0x41, 1, 0x74, 0x6a, 0x2f, 1, 0, 0x20, 1, 0x20, 13, 0x41, 1, 0x74, 0x6a, 0x2f, 1, 0, 0x46, 0x05,
  0x20, 2, 0x20, 11, 0x20, 13, 0x6a, 0x6a, 0x2d, 0, 0, 0x20, 1, 0x20, 13, 0x6a, 0x2d, 0, 0, 0x46, 0x0b,
  0x45, 0x04, 0x40, 0x41, 0, 0x21, 12, 0x0c, 2, 0x0b,
  0x20, 13, 0x41, 1, 0x6b, 0x21, 13, 0x0c, 0, 0x0b, 0x0b,
  0x20, 8, 0x41, 1, 0x74, 0x20, 12, 0x72, 0x21, 8, 0x20, 11, 0x41, 1, 0x6b, 0x21, 11, 0x0c, 0, 0x0b, 0x0b, 0x0c, 0,
];

export function prepareEngine(source) {
  const sections = [];
  for (let at = 8; at < source.length;) { const id = source[at], [size, from] = readLeb(source, at + 1); sections.push({ id, body: source.subarray(from, from + size) }); at = from + size; }
  const section = (id) => sections.find((s) => s.id === id), count = (id) => readLeb(section(id).body, 0);
  if (![1, 2, 3, 6, 7, 10].every(section)) return null;
  let imported = 0;
  {
    let [n, at] = count(2);
    for (; n; n--) { for (let i = 0; i < 2; i++) { const [size, next] = readLeb(section(2).body, at); at = next + size; } if (section(2).body[at] !== 0) return null; imported++; [, at] = readLeb(section(2).body, at + 1); }
  }
  const [types, typesAt] = count(1), [functions, functionsAt] = count(3), [globals, globalsAt] = count(6), [exported, exportedAt] = count(7), code = section(10).body, [bodies, bodiesAt] = readLeb(code, 0);
  const original = imported + functions, parts = [];
  for (let at = bodiesAt, i = 0; i < bodies; i++) { const [size, from] = readLeb(code, at); parts.push(code.subarray(from, from + size)); at = from + size; }
  const swap = (index, from, to, most = 1) => {
    const body = parts[index - imported], pieces = [];
    let done = 0;
    for (let at = find(body, from); at >= 0; at = find(body, from, done)) { pieces.push(body.subarray(done, at), to); done = at + from.length; }
    if (!pieces.length || pieces.length / 2 > most) return false;
    parts[index - imported] = join([...pieces, body.subarray(done)]);
    return true;
  };
  if (!swap(INTERPRETER, JUMP, [...JUMP.slice(0, -2), ...LEAVE]) || !swap(NOTICE_WRITES, RUNNABLE_PAGE, PAGE_HAS_CODE) || !swap(NEW_BLOCK, SHORT_PAGE, WHOLE_PAGE, 64) || !swap(NEW_BLOCK, SCAN_SIZE, [...SCAN_SIZE.slice(0, 8), 0x1a, 0x41, 0, ...SCAN_SIZE.slice(8)]) || !swap(NEW_BLOCK, BEFORE_SCAN, [...BEFORE_SCAN.slice(0, 6), 0x20, 4, 0x20, 43, 0x20, 1, 0x10, ...leb(original + 1), 0x03, 0x40])) return null;
  for (const index of [NOTICE_WRITES, NEW_BLOCK]) for (const list of INVALID_HOOKS) if (!swap(index, [0x28, 2, ...leb(list)], NO_HOOK)) return null;
  swap(TEXT_COMPARE, SEARCH_START, [...SEARCH_PART, ...SEARCH_START]);
  parts.push(parts[INTERPRETER - imported]);
  parts[INTERPRETER - imported] = null;
  section(3).body = join([leb(functions + 2), section(3).body.subarray(functionsAt), [WAY], leb(types)]);
  section(1).body = join([leb(types + 1), section(1).body.subarray(typesAt), PROTECT_TYPE]);
  section(6).body = join([leb(globals + 1), section(6).body.subarray(globalsAt), [0x7f, 1, 0x41, 0, 0x0b]]);
  const extra = [...Object.entries(HELPERS), ["stopCheck", STOP_CHECK], ["blockHook", BLOCK_HOOK]].map(([label, index]) => [...name(label), 0, ...leb(index)]);
  section(7).body = join([leb(exported + extra.length + 1), section(7).body.subarray(exportedAt), ...extra, [...name("hot"), 3, ...leb(globals)]]);
  section(10).body = join([leb(bodies + 2), ...parts.flatMap((body) => (body ? [leb(body.length), body] : [wrapper(original, globals)])), protectPages]);
  return join([source.subarray(0, 8), ...sections.flatMap(({ id, body }) => [[id], leb(body.length), body])]);
}

const [ENV, , REGISTERS, ENTRY, ADDRESS, WIDE, CHOICE, CHANGED, SPARE] = [0, 1, 2, 18, 19, 20, 21, 22, 23];
const REGION = 12;
const COMPARE32 = { 8: 0x46, 9: 0x47, 2: 0x48, 3: 0x4e, 10: 0x4c, 11: 0x4a, 4: 0x49, 5: 0x4f, 12: 0x4d, 13: 0x4b };
const COMPARE64 = { 8: 0x51, 9: 0x52, 2: 0x53, 3: 0x59, 10: 0x57, 11: 0x55, 4: 0x54, 5: 0x5a, 12: 0x58, 13: 0x56 };
const SIMPLE = { 17: 0x6a, 18: 0x6b, 19: 0x6c, 26: 0x71, 27: 0x72, 28: 0x73, 29: 0x74, 30: 0x76, 31: 0x75, 32: 0x77, 33: 0x78 };
const LOADS = { 9: 0x2d, 10: 0x2c, 11: 0x2f, 12: 0x2e, 13: 0x28 }, STORES = { 14: 0x3a, 15: 0x3b, 16: 0x36 };
const OP = { call: 2, br: 3, mb: 4, mov: 5, movi: 6, setcond: 7, deposit: 34, brcond: 38, add2: 39, sub2: 40, mulu2: 41, brcond2: 45, setcond2: 46, ext8s: 47, ext16s: 48, ext8u: 49, ext16u: 50, bswap16: 51, bswap32: 52, not: 53, neg: 54 };
const LAST = { exit: 130, jump: 131, load32: 133, store32: 134, load64: 135, store64: 136 };

function emitBlock(out, memory, view, start, end, { frame, stopCheck, blockHook, counts }, place, total, known, slots) {
  const labels = new Set(), ops = [];
  for (let at = start; at < end;) {
    const op = memory[at], size = memory[at + 1];
    if (size < 2) return null;
    ops.push([at, op, size]);
    if (op === OP.br) labels.add(view.getUint32(at + 2, true));
    if (op === OP.brcond || op === OP.brcond2) labels.add(view.getUint32(at + size - 4, true));
    at += size;
  }
  const targets = [...labels].sort((a, b) => a - b), starts = new Set(ops.map((o) => o[0]));
  if (targets.some((t) => !starts.has(t)) || targets.length > 200) return null;
  let closed = 0, at = 0;
  const put = (...bytes) => { for (const byte of bytes) out.push(byte); };
  const number = (value) => { out.push(0x41); for (const byte of signedLeb(value)) out.push(byte); };
  const get = (r) => { if (r === 14) put(0x20, ENV); else if (r === 15) { if (slots) throw new RangeError("frame"); number(frame); } else if (r < 14) put(0x20, REGISTERS + r); else throw new RangeError("register"); };
  const set = (r) => { if (r > 13) throw new RangeError("register"); put(0x21, REGISTERS + r); };
  const byte = () => memory[at++], word = () => { const value = view.getInt32(at, true); at += 4; return value; };
  const either = () => { const r = byte(); if (r === 255) number(word()); else get(r); };
  const pair = (read) => { read(); put(0xad); read(); put(0xad, 0x42, 32, 0x86, 0x84); };
  const register = () => get(byte());
  const split = (low, high) => { put(0x22, WIDE, 0xa7); set(low); put(0x20, WIDE, 0x42, 32, 0x88, 0xa7); set(high); };
  const branch = (from) => { const target = word() >>> 0; if (target <= from) throw new RangeError("backwards"); return leb(targets.indexOf(target) - closed); };
  const point = (code, offset) => { if (offset >= 0) put(code, 0, ...leb(offset)); else put(code, 0, 0); };
  const slot = (offset) => { if (offset & 3) throw new RangeError("frame"); if (!slots.has(offset)) slots.set(offset, SPARE + slots.size); return slots.get(offset); };
  const changed = () => { put(0x41, 1, 0x21, CHANGED); };
  const base = (offset, r) => { get(r); if (offset < 0) { number(offset); put(0x6a); } };
  const entry = (user, kind, bits) => {
    put(0x20, ENV); number(40 - user * 8); put(0x6b, 0x22, ENTRY, 0x28, 2, 4, 0x20, ADDRESS, 0x42, 6, 0x88, 0xa7, 0x20, ENTRY, 0x28, 2, 0, 0x71, 0x6a, 0x22, ENTRY, 0x29, 3, kind);
    put(0x20, ADDRESS); if (bits) put(0x42, (1 << bits) - 1, 0x7c); put(0x42, 0x80, 0x60, 0x83, 0x51);
  };
  const host = () => put(0x20, ADDRESS, 0xa7, 0x20, ENTRY, 0x28, 2, 32, 0x6a);
  const access = (info) => { const kind = info >> 4; if (kind & ~7 || (info & 15) > 4) throw new RangeError("access"); return [kind & 3, Boolean(kind & 4), info & 15]; };
  try {
    for (const target of targets) put(0x02, 0x40);
    for (const [from, op, size] of ops) {
      while (targets[closed] === from) { put(0x0b); closed++; }
      at = from + 2;
      if (SIMPLE[op]) { const to = byte(); either(); either(); put(SIMPLE[op]); set(to); } else if (slots && op === 13 && memory[at + 1] === 15) { const to = byte(); byte(); put(0x20, ...leb(slot(word()))); set(to); } else if (slots && op === 16 && memory[at + 1] === 15) { get(byte()); byte(); put(0x21, ...leb(slot(word()))); } else if (LOADS[op]) { const to = byte(), r = byte(), offset = word(); base(offset, r); point(LOADS[op], offset); set(to); } else if (STORES[op]) { const value = byte(), r = byte(), offset = word(); base(offset, r); get(value); point(STORES[op], offset); } else switch (op) {
        case OP.call: {
          const r = byte(), target = r === 255 ? word() : null;
          const call = () => { for (const i of [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12]) get(i); if (target === null) get(r); else number(target); put(0x11, 0, 0); };
          const nothing = () => { number(0); set(0); number(0); set(1); };
          if (target !== null && target === stopCheck) {
            put(0x20, CHANGED, 0x04, 0x40); get(2); put(0x45, 0x04, 0x40); get(0); put(0x28, 2, ...leb(224), 0x28, 2, ...leb(18800)); number(0); put(0x48, 0x04, 0x40); call(); put(0x1a, 0x05); number(0); put(0x21, CHANGED, 0x0b, 0x0b, 0x0b);
            nothing();
          } else if (target !== null && target === blockHook && counts) {
            get(2); number(BLOCK_KIND); put(0x46, 0x23, 0); number(1); put(0x4a, 0x71); get(5); put(0x2d, 0, ...leb(801), 0x45, 0x71, 0x04, 0x40);
            put(0x23, 0); number(1); put(0x6b, 0x24, 0, 0x23, 1); get(0); put(0x6a, 0x24, 1, 0x05); call(); put(0x1a); changed(); put(0x0b); nothing();
          } else { call(); split(0, 1); changed(); }
          break;
        }
        case OP.br: put(0x0c, ...branch(from)); break;
        case OP.mb: at = from + size; break;
        case OP.mov: { const to = byte(); register(); set(to); break; }
        case OP.movi: { const to = byte(); number(word()); set(to); break; }
        case OP.setcond: { const to = byte(); register(); either(); const code = COMPARE32[byte()]; if (!code) return null; put(code); set(to); break; }
        case OP.setcond2: { const to = byte(); pair(register); pair(either); const code = COMPARE64[byte()]; if (!code) return null; put(code); set(to); break; }
        case OP.brcond: { register(); either(); const code = COMPARE32[byte()]; if (!code) return null; put(code, 0x0d, ...branch(from)); break; }
        case OP.brcond2: { pair(register); pair(either); const code = COMPARE64[byte()]; if (!code) return null; put(code, 0x0d, ...branch(from)); break; }
        case OP.deposit: {
          const to = byte(), first = byte(), second = byte(), shift = byte(), length = byte(), mask = (length >= 32 ? -1 : (1 << length) - 1) << shift;
          get(first); number(~mask); put(0x71); get(second); number(shift); put(0x74); number(mask); put(0x71, 0x72); set(to);
          break;
        }
        case OP.add2: case OP.sub2: { const low = byte(), high = byte(); pair(register); pair(register); put(op === OP.add2 ? 0x7c : 0x7d); split(low, high); break; }
        case OP.mulu2: { const low = byte(), high = byte(); register(); put(0xad); register(); put(0xad, 0x7e); split(low, high); break; }
        case OP.ext8s: { const to = byte(); register(); put(0xc0); set(to); break; }
        case OP.ext16s: { const to = byte(); register(); put(0xc1); set(to); break; }
        case OP.ext8u: { const to = byte(); register(); number(255); put(0x71); set(to); break; }
        case OP.ext16u: { const to = byte(); register(); number(65535); put(0x71); set(to); break; }
        case OP.bswap16: { const to = byte(), r = byte(); get(r); number(8); put(0x74); number(0xff00); put(0x71); get(r); number(8); put(0x76); number(255); put(0x71, 0x72); set(to); break; }
        case OP.bswap32: { const to = byte(), r = byte(); get(r); number(8); put(0x77); number(0x00ff00ff); put(0x71); get(r); number(8); put(0x78); number(0xff00ff00 | 0); put(0x71, 0x72); set(to); break; }
        case OP.not: { const to = byte(); register(); number(-1); put(0x73); set(to); break; }
        case OP.neg: { const to = byte(); number(0); register(); put(0x6b); set(to); break; }
        case LAST.exit: number(word()); at += 4; put(0x0f); break;
        case LAST.jump: {
          at = (at + 3) & ~3;
          const next = at + 4 + view.getInt32(at, true), to = known.get(next), inside = targets.length - closed;
          number(at + 4); number(at); put(0x28, 2, 0, 0x6a);
          if (to !== undefined) {
            put(0x22, ENTRY); number(next); put(0x46, 0x04, 0x40);
            if (to > place) put(0x0c, ...leb(inside + to - place)); else { number(to); put(0x21, CHOICE, 0x0c, ...leb(inside + total - place)); }
            put(0x0b, 0x20, ENTRY);
          }
          number(-2147483648); put(0x72, 0x0f); at += 4;
          break;
        }
        case LAST.load32: case LAST.load64: {
          const both = op === LAST.load64, low = byte(), high = both ? byte() : 0;
          pair(register); put(0x21, ADDRESS);
          const [bits, sign, user] = access(word()), wide = bits === 3;
          if (wide && !both) return null;
          entry(user, 0, bits);
          put(0x04, wide ? 0x7e : 0x7f); host(); put([0x2d, 0x2f, 0x28, 0x29][bits], 0, 0);
          put(0x05, 0x20, ENV, 0x20, ADDRESS); number(view.getInt32(at - 4, true)); number(at); put(0x10, bits); changed(); put(0x0b);
          if (sign && bits < 2) put(bits ? 0xc1 : 0xc0);
          if (!both) set(low); else if (wide) split(low, high); else { put(sign ? 0xac : 0xad); split(low, high); }
          break;
        }
        case LAST.store32: case LAST.store64: {
          const both = op === LAST.store64, low = byte(), high = both ? byte() : 0;
          pair(register); put(0x21, ADDRESS);
          const [bits, sign, user] = access(word()), wide = bits === 3, value = () => { get(low); if (wide) { put(0xad); get(high); put(0xad, 0x42, 32, 0x86, 0x84); } };
          if (sign || (wide && !both)) return null;
          entry(user, 8, bits);
          put(0x04, 0x40); host(); value(); put([0x3a, 0x3b, 0x36, 0x37][bits], 0, 0);
          put(0x05, 0x20, ENV, 0x20, ADDRESS); value(); if (bits < 2) { number(bits ? 65535 : 255); put(0x71); }
          number(view.getInt32(at - 4, true)); number(at); if (wide) number(3);
          put(0x10, 4 + bits); changed(); put(0x0b);
          break;
        }
        default: translate.refused?.set(op, (translate.refused.get(op) ?? 0) + 1); return null;
      }
      if (at !== from + size) return null;
    }
  } catch (error) { if (error instanceof RangeError) return null; throw error; }
  if (closed !== targets.length) return null;
  put(0x00);
  return out;
}
function linksOf(memory, view, start, end) {
  const links = [];
  for (let at = start; at < end && memory[at + 1] > 1; at += memory[at + 1]) if (memory[at] === LAST.jump) { const from = (at + 5) & ~3; links.push(from + 4 + view.getInt32(from, true)); }
  return links;
}
function translate(memory, view, members, context, counter) {
  const out = [], known = new Map(members.map(([start], i) => [start, i])), total = members.length, slots = new Map();
  if (counter) out.push(0x41, ...signedLeb(counter), 0x41, ...signedLeb(counter), 0x28, 2, 0, 0x41, 1, 0x6a, 0x36, 2, 0);
  out.push(0x41, 1, 0x21, CHANGED, 0x03, 0x40);
  for (let i = 0; i < total; i++) out.push(0x02, 0x40);
  if (total > 1) out.push(0x20, CHOICE, 0x0e, ...leb(total - 1), ...members.flatMap((_, i) => leb(i)));
  for (let i = 0; i < total; i++) { out.push(0x0b); 
    const from = out.length;
    if (emitBlock(out, memory, view, ...members[i], context, i, total, known, slots)) continue;
    out.length = from;
    if (!emitBlock(out, memory, view, ...members[i], context, i, total, known, null)) return null;
  }
  out.push(0x0b, 0x00, 0x0b);
  return sized([4, 16, 0x7f, 1, 0x7f, 2, 0x7e, ...leb(2 + slots.size), 0x7f, ...out]);
}

const TYPES = [[0x60, 12, ...new Array(12).fill(0x7f), 1, 0x7e], [0x60, 2, 0x7f, 0x7f, 1, 0x7f], [0x60, 4, 0x7f, 0x7e, 0x7f, 0x7f, 1, 0x7f], [0x60, 4, 0x7f, 0x7e, 0x7f, 0x7f, 1, 0x7e], [0x60, 5, 0x7f, 0x7e, 0x7f, 0x7f, 0x7f, 0], [0x60, 6, 0x7f, 0x7e, 0x7e, 0x7f, 0x7f, 0x7f, 0]];
const HELPER_TYPES = [2, 2, 2, 3, 4, 4, 4, 5];

export class Translator {
  constructor(exports, malloc, { threshold = 1500, busy = 3000, most = 40000 } = {}) {
    this.exports = exports;
    this.memory = Object.values(exports).find((item) => item instanceof WebAssembly.Memory);
    this.table = Object.values(exports).find((item) => item instanceof WebAssembly.Table);
    this.most = most;
    this.busy = busy;
    this.base = (malloc(FRAME + 8192 + COUNTERS * 4 + USES + 64) + 63) & ~63;
    this.uses = this.base + FRAME + 8192 + COUNTERS * 4;
    this.frame = this.base + 8192;
    this.refresh();
    this.bytes.fill(0, this.base, this.uses + USES);
    this.view.setUint32(this.base + 4, threshold, true);
    this.slots = new Map();
    this.hopeless = new Set();
    this.free = [];
    this.starts = new Map();
    this.made = this.refused = this.size = this.rounds = this.regions = 0;
    exports.hot.value = this.base;
    this.counts = null;
    const { table } = this, plainGet = table.get, plainSet = table.set, known = [];
    table.get = (at) => (known[at] ??= plainGet.call(table, at));
    table.set = (at, value) => { known[at] = undefined; plainSet.call(table, at, value); };
    const slots = new Map([[exports.stopCheck, "stopCheck"], [exports.blockHook, "blockHook"]]);
    for (let i = 0; i < this.table.length; i++) { const label = slots.get(this.table.get(i)); if (label) this[label] = i; }
  }
  refresh() { if (this.bytes?.buffer !== this.memory.buffer) { this.bytes = new Uint8Array(this.memory.buffer); this.view = new DataView(this.memory.buffer); } }
  get waiting() { this.refresh(); return this.view.getUint32(this.base, true); }
  write(address, data) {
    this.refresh();
    const env = this.view.getUint32(this.base + 12, true);
    if (!env) return false;
    const { store0, store3 } = this.exports, words = new DataView(data.buffer, data.byteOffset, data.length);
    let at = 0;
    for (; at + 8 <= data.length; at += 8) store3(env, address + BigInt(at), words.getBigInt64(at, true), 48 | LEVEL, 0, 3);
    for (; at < data.length; at++) store0(env, address + BigInt(at), data[at], LEVEL, 0);
    return true;
  }
  blockEnd(start) {
    const { view } = this;
    if (this.back === undefined) for (let back = 4; back <= 320; back += 4) if (view.getUint32(start - back, true) === start) { this.back = back; break; }
    if (this.back === undefined || view.getUint32(start - this.back, true) !== start) return 0;
    const size = view.getUint32(start - this.back + 4, true);
    return size > 8 && size < 60000 ? start + size : 0;
  }
  sweep() {
    this.hopeless.clear();
    for (const [slot, block] of this.slots) if (!this.isMarked(block, slot)) this.release(slot, block);
  }
  release(slot, block) { this.slots.delete(slot); if (this.starts.get(block.start) === slot) this.starts.delete(block.start); this.table.set(slot, null); this.free.push(slot); }
  isMarked(block, slot) { return this.bytes[block.start] === MARK && this.view.getUint32(block.start + 2, true) === slot; }
  mark(start, slot) { this.view.setUint32(start + 2, slot, true); this.bytes[start] = MARK; }
  region(root) {
    const members = [root], seen = new Set([root.start]);
    for (let i = 0; i < members.length; i++) {
      for (const next of linksOf(this.bytes, this.view, members[i].start, members[i].end)) {
        const slot = this.starts.get(next), block = slot !== undefined && this.slots.get(slot);
        if (!block || seen.has(next) || members.length >= REGION || !this.isMarked(block, slot)) continue;
        seen.add(next);
        members.push(block);
      }
    }
    return members;
  }
  improve() {
    const busy = [];
    for (const [slot, block] of this.slots) if (!block.improved && this.view.getUint32(this.uses + slot * 4 % USES, true) >= this.busy && this.isMarked(block, slot)) busy.push([slot, block]);
    if (!busy.length) return;
    const ready = [];
    for (const [slot, block] of busy.slice(0, 200)) {
      block.improved = true;
      const members = this.region(block), body = this.unmarked(members, () => translate(this.bytes, this.view, members.map((m) => [m.start, m.end]), this, 0));
      if (body) ready.push([slot, body]);
    }
    const made = this.build(ready.map(([, body]) => body));
    ready.forEach(([slot], i) => this.table.set(slot, made[i]));
    this.regions += ready.length;
  }
  unmarked(members, action) {
    const slots = members.map((m) => this.view.getUint32(m.start + 2, true));
    for (const m of members) this.bytes.set(m.head, m.start);
    try { return action(); } finally { members.forEach((m, i) => this.mark(m.start, slots[i])); }
  }
  build(list) {
    if (!list.length) return [];
    const labels = Object.keys(HELPERS), { counts } = this, item = (label, ...kind) => [...name("e"), ...name(label), ...kind];
    const imports = [item("m", 2, 0, 1), item("t", 1, 0x70, 0, 0), ...labels.map((label, i) => item(label, 0, HELPER_TYPES[i])), ...(counts ? [item("c", 3, 0x7f, 1), item("b", 3, 0x7f, 1)] : [])];
    const block = (id, items) => { const body = [...leb(items.length), ...items.flat()]; return [id, ...leb(body.length), ...body]; };
    const bodies = join([leb(list.length), ...list]);
    const source = join([[0, 97, 115, 109, 1, 0, 0, 0], block(1, TYPES), block(2, imports), block(3, list.map(() => [1])), block(7, list.map((_, i) => [...name(`f${i}`), 0, ...leb(labels.length + i)])), [10, ...leb(bodies.length)], bodies]);
    const made = new WebAssembly.Instance(new WebAssembly.Module(source), { e: { ...counts, m: this.memory, t: this.table, ...Object.fromEntries(labels.map((label) => [label, this.exports[label]])) } }).exports;
    this.size += source.length;
    return list.map((_, i) => made[`f${i}`]);
  }
  slot() {
    if (!this.free.length) { const from = this.table.grow(256); for (let i = from + 255; i >= from; i--) this.free.push(i); }
    return this.free.pop();
  }
  work() {
    const count = this.waiting;
    if ((this.rounds = (this.rounds + 1) & 15) === 0) this.improve();
    if (!count) return;
    if (this.slots.size + count > this.most) this.sweep();
    const ready = [], taken = new Set();
    for (let i = 0; i < count && this.slots.size + ready.length < this.most; i++) {
      const start = this.view.getUint32(this.base + FRAME + i * 4, true);
      if (taken.has(start) || this.bytes[start] === MARK || this.hopeless.has(start)) continue;
      taken.add(start);
      const end = this.bytes[start + 1] >= 6 ? this.blockEnd(start) : 0, slot = end && this.slot();
      if (slot) this.view.setUint32(this.uses + slot * 4 % USES, 0, true);
      const body = end && translate(this.bytes, this.view, [[start, end]], this, this.uses + slot * 4 % USES);
      if (body) ready.push([slot, { start, end, head: this.bytes.slice(start, start + 6) }, body]);
      else { this.refused++; this.hopeless.add(start); if (slot) this.free.push(slot); }
    }
    this.view.setUint32(this.base, 0, true);
    const made = this.build(ready.map(([, , body]) => body));
    ready.forEach(([slot, block], i) => { this.table.set(slot, made[i]); this.slots.set(slot, block); this.starts.set(block.start, slot); this.mark(block.start, slot); });
    this.made += ready.length;
  }
}
export const watchRefused = (map) => { translate.refused = map; };
