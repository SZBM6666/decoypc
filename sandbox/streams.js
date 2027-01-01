import { APIS, add, signed } from "./api.js";
import { characterTypes } from "./kernel.js";
import { throwObject } from "./exceptions.js";
import { readMangled, slotsOf } from "./mangled.js";
import { fileOpen, print, spell, timeText } from "./runtime.js";

const EOF_BIT = 1, FAIL = 2, BAD = 4;
const SKIP_SPACES = 1, FLUSH_ALWAYS = 2, CAPITALS = 4, SHOW_BASE = 8, SHOW_POINT = 16, SHOW_PLUS = 32, LEFT = 64, INSIDE = 256, OCTAL = 0x400, HEX = 0x800, SCIENTIFIC = 0x1000, FIXED = 0x2000, BOOLEAN_WORDS = 0x4000;
const OVERFLOW = 3, PUT_BACK_FAIL = 4, AVAILABLE = 5, UNDERFLOW = 6, TAKE = 7, GET_MANY = 8, PUT_MANY = 9, SEEK_BY = 10, SEEK_TO = 11, SET_BUFFER = 12, SYNC = 13, IMBUE = 14;
const BUFFER_TABLE = ["dtor()", "_Lock()", "_Unlock()", "overflow(H)", "pbackfail(H)", "showmanyc()", "underflow()", "uflow()", "xsgetn(pc,_J)", "xsputn(pc,_J)", "seekoff(_J,H,H)H", "seekpos(fpos,H)H", "setbuf(pc,_J)", "sync()", "imbue(plocale)"];
const FACET_START = ["dtor()", "_Incref()", "_Decref()"];
const BY_RANGE = ["do_tolower(pc,pc)", "do_tolower(c)", "do_toupper(pc,pc)", "do_toupper(c)", "do_widen(pD,pD,pc)", "do_widen(D)", "do_narrow(pc,pc,D,pD)", "do_narrow(c,D)"];
const FACET_TABLES = {
  ctype: (char) => (char === "D" ? BY_RANGE : ["do_is(pc,pc,pF)", "do_is(F,c)", "do_scan_is(F,pc,pc)", "do_scan_not(F,pc,pc)", ...BY_RANGE]),
  codecvt: () => ["do_always_noconv()", "do_max_length()", "do_encoding()", "do_in(p_Mbstatet,pD,pD,ppD,pc,pc,ppc)", "do_out(p_Mbstatet,pc,pc,ppc,pD,pD,ppD)", "do_unshift(p_Mbstatet,pD,pD,ppD)", "do_length(p_Mbstatet,pD,pD,_K)"],
  numpunct: () => ["do_decimal_point()", "do_thousands_sep()", "do_grouping()H", "do_falsename()H", "do_truename()H"],
  collate: () => ["do_compare(pc,pc,pc,pc)", "do_transform(pc,pc)H", "do_hash(pc,pc)"],
  num_put: () => ["pX", "O", "N", "_K", "_J", "K", "J", "_N"].map((type) => `do_put(ostreambuf_iterator,pios_base,c,${type})H`),
  num_get: () => ["ppX", "pO", "pN", "pM", "p_K", "p_J", "pK", "pJ", "pI", "pG", "p_N"].map((type) => `do_get(istreambuf_iterator,istreambuf_iterator,pios_base,pH,${type})H`),
  time_put: () => ["do_put(ostreambuf_iterator,pios_base,c,ptm,D,D)H"],
};
const FIRST_FREE_ID = 60, FACET_ROOM = 96;
const classes = {};
const define = (owner, table) => Object.assign((classes[owner] ??= {}), table);
const charSize = (char) => (char === "D" ? 1 : char === "_U" ? 4 : 2);

class Member {
  constructor(c, info) {
    const { m } = c;
    this.c = c; this.m = m; this.char = info.char; this.size = charSize(info.char); this.info = info;
    this.end = this.size === 1 ? 0xffffffff : 0xffff;
    this.at = !info.member ? 0 : m.is64 ? c.n(0) : m.reg("ECX");
    let slot = info.member && m.is64 ? 1 : 0;
    if (info.hidden) this.out = c.n(slot++);
    this.slots = info.args.map((type) => { const at = slot; slot += slotsOf(type, m.is64); return at; });
    if (info.whole) this.whole = c.d(slot);
    this.floats = info.args.map((type, i) => ("MNO".includes(type) ? this.float(this.slots[i], type === "M") : 0));
  }
  float(slot, single) {
    const { m } = this, data = m.is64 ? m.readRegister(m.vectors[slot], 16) : m.read(m.reg("ESP") + 4 + slot * 4, 8), view = new DataView(data.buffer, data.byteOffset);
    return single ? view.getFloat32(0, true) : view.getFloat64(0, true);
  }
  n(i) { return this.c.n(this.slots[i]); }
  d(i) { return this.c.d(this.slots[i]); }
  i(i) { return signed(this.d(i)); }
  count(i) { return Number(BigInt.asIntN(64, this.c.big(this.slots[i]))); }
  big(i) { return this.c.big(this.slots[i]); }
  flag(i) { return Boolean(this.d(i) & 255); }
  letter(i) { return this.d(i) & (this.size === 1 ? 255 : 0xffff); }
  long(value) { return this.c.long(BigInt.asUintN(64, BigInt(value))); }
}

const load = (m, at, size) => (size === 1 ? m.u8(at) : size === 2 ? m.u16(at) : m.u32(at));
const store = (m, at, size, value) => { if (size === 1) m.write(at, Uint8Array.of(value)); else if (size === 2) m.put16(at, value & 0xffff); else m.put32(at, value >>> 0); };
const encode = (text, size) => { const out = new Uint8Array(text.length * size); for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); out[i * size] = code; if (size > 1) out[i * size + 1] = code >> 8; } return out; };
const scratch = (m, bytes) => { const pool = (m.state.scratch ??= { next: 0, places: [] }); let place = pool.places[pool.next]; if (!place || place.size < bytes) place = pool.places[pool.next] = { size: Math.max(bytes, 256), at: m.alloc(Math.max(bytes, 256)) }; pool.next = (pool.next + 1) % 64; return place.at; };
const wideArgument = (m, value) => (m.is64 ? [value] : [value >>> 0, value < 0 ? 0xffffffff : Math.floor(value / 4294967296)]);
const callSlot = (m, object, slot, args = []) => { const target = m.ptr(m.ptr(object) + slot * m.word); return m.is64 ? { target, args: [object, ...args] } : { target, args, registers: { ECX: object } }; };

const nameOf = (owner, char, key) => `std:${char}:${owner}.${key}`;
const readKey = (key) => { const open = key.indexOf("("), close = key.lastIndexOf(")"); return { method: key.slice(0, open), args: key.slice(open + 1, close).split(",").filter(Boolean), hidden: key.endsWith("H") && key.length > close + 1 }; };
const shape = (type, char) => (char !== "D" || type.length < 4 ? type.replace(new RegExp(`^(p*)${char}$`), "$1c") : type);
const lookupHandler = (owner, { method, args }, char) => {
  const table = classes[owner];
  return table && (table[`${method}(${args.map((type) => shape(type, char)).join()})`] ?? table[`${method}/${args.length}`] ?? table[method]);
};
function* answer(work, member) { const value = yield* work; return value === undefined ? undefined : member.info.hidden ? member.out : value; }
function register(name, info, handler) {
  const run = (c) => {
    const member = new Member(c, info), value = handler(member);
    if (value && typeof value.next === "function") return answer(value, member);
    return info.hidden ? member.out : value;
  };
  const count = (info.hidden ? 1 : 0) + (info.whole ? 1 : 0) + info.args.reduce((sum, type) => sum + slotsOf(type, false), 0);
  add("msvcp140.dll", name, count, run, info.convention === "A" ? "c" : "exact");
}

export function learnMember(name) {
  if (APIS[name]) return true;
  let info, owner, char;
  if (name.startsWith("std:")) {
    const [, letter, rest] = name.match(/^std:(\w*):(.*)$/), dot = rest.indexOf(".");
    owner = rest.slice(0, dot); char = letter;
    info = { ...readKey(rest.slice(dot + 1)), member: true, convention: "E" };
  } else {
    const found = readMangled(name);
    if (!found || found.data || found.args.open || !["std", "", "Concurrency"].includes(found.scope.at(-1) ?? "")) return false;
    owner = found.owner; char = typeof found.given[0] === "string" ? found.given[0] : "D";
    info = { ...found, whole: found.method === "ctor" && /^basic_[io]+stream$/.test(owner) };
  }
  info.char = char;
  const handler = lookupHandler(owner, info, char);
  if (!handler) return false;
  register(name, info, handler);
  return true;
}
const tableOf = (m, owner, char, keys) => {
  const tables = (m.state.tables ??= new Map()), id = `${owner}:${char}`;
  if (!tables.has(id)) {
    const at = m.alloc((keys.length + 1) * m.word) + m.word;
    keys.forEach((key, i) => { const name = nameOf(owner, char, key); learnMember(name); m.putPtr(at + i * m.word, m.address(name)); });
    tables.set(id, at);
  }
  return tables.get(id);
};

const makeLocale = (m, from) => {
  const at = m.alloc(64), room = m.alloc(FACET_ROOM * m.word), { word } = m;
  m.putPtr(at, tableOf(m, "_Locimp", "", FACET_START)); m.put32(at + word, 1);
  if (from) m.write(room, m.read(m.ptr(from + word * 2), Math.min(m.ptr(from + word * 3), FACET_ROOM) * word));
  m.putPtr(at + word * 2, room); m.putPtr(at + word * 3, FACET_ROOM);
  m.put32(at + word * 4, 0x3f);
  m.putPtr(at + word * 4 + 8, m.newString("C", false));
  return at;
};
const mainLocale = (m) => (m.state.locale ??= makeLocale(m));
const giveLocale = (m, to, value) => { m.putPtr(to, 0); m.putPtr(to + m.word, value); return to; };
const localeCell = (m, value) => giveLocale(m, m.alloc(16), value);
const charTable = (m) => (m.state.charTypes ??= (() => { const at = m.alloc(516); m.write(at, characterTypes(Array.from({ length: 256 }, (_, i) => String.fromCharCode(i)).join(""))); return at; })());
const facetOf = (m, place, owner, char) => {
  const all = (m.state.facets ??= new Map());
  if (!all.has(place)) {
    const at = m.alloc(128), { word } = m, id = all.size + 1;
    m.putPtr(at, tableOf(m, owner, char, [...FACET_START, ...(FACET_TABLES[owner]?.(char) ?? ["unknown()"])]));
    m.put32(at + word, 1);
    if (owner === "ctype") { m.putPtr(at + word * 3, charTable(m)); if (char !== "D") { m.put32(at + word * 6 + 4, 1); m.put32(at + word * 6 + 8, 1); } }
    if (owner === "codecvt" && /^(?:_W|G)$/.test(char)) { m.put32(at + word * 2 + 4, 1); m.put32(at + word * 2 + 8, 1); }
    if (owner === "numpunct") {
      const size = charSize(char), put = (text) => { const to = m.alloc(32); m.write(to, encode(text, size)); return to; };
      m.putPtr(at + word * 2, m.alloc(16)); store(m, at + word * 3, size, 46); store(m, at + word * 3 + size, size, 44);
      m.putPtr(at + word * 4, put("false")); m.putPtr(at + word * 5, put("true"));
    }
    const cell = m.alloc(16);
    m.putPtr(cell, id);
    all.set(place, { at, id, cell });
    m.putPtr(m.ptr(mainLocale(m) + word * 2) + id * word, at);
  }
  return all.get(place);
};

const iosOf = (m, at) => at + signed(m.u32(m.ptr(at) + 4));
const stateField = (m, ios) => ios + 8 + m.word;
const fields = (m) => (m.is64 ? { except: 20, flags: 24, precision: 32, width: 40, words: 48, calls: 56, locale: 64, buffer: 72, tie: 80, fill: 88 } : { except: 16, flags: 20, precision: 24, width: 32, words: 40, calls: 44, locale: 48, buffer: 56, tie: 60, fill: 64 });
const stateOf = (m, ios) => m.u32(stateField(m, ios));
const flagsOf = (m, ios) => m.u32(ios + fields(m).flags);
const bufferOf = (m, ios) => m.ptr(ios + fields(m).buffer);
const swapValue = (m, at, value) => { const before = m.u32(at); m.put32(at, value); return before; };
function* setState(x, ios, value) {
  const { m } = x;
  m.put32(stateField(m, ios), value & 0x17);
  const wrong = value & m.u32(ios + fields(m).except) & 7;
  if (wrong) yield* throwError(m, "ios_base::failure", `ios_base::${wrong & BAD ? "badbit" : wrong & FAIL ? "failbit" : "eofbit"} set: iostream stream error`, { code: 1 });
  return 0;
}
const addState = (x, ios, bits) => setState(x, ios, stateOf(x.m, ios) | bits);
const startBase = (m, ios) => {
  const f = fields(m);
  m.putPtr(ios + 8, 0); m.put32(stateField(m, ios), 0); m.put32(ios + f.except, 0); m.put32(ios + f.flags, 0x201);
  m.put64(ios + f.precision, 6n); m.put64(ios + f.width, 0n); m.putPtr(ios + f.words, 0); m.putPtr(ios + f.calls, 0);
  m.putPtr(ios + f.locale, localeCell(m, mainLocale(m)));
};
const startIos = (x, ios, buffer) => {
  const { m } = x, f = fields(m);
  startBase(m, ios);
  m.putPtr(ios + f.buffer, buffer); m.putPtr(ios + f.tie, 0); store(m, ios + f.fill, x.size, 32);
  if (!buffer) m.put32(stateField(m, ios), BAD);
};

const ERRORS = {
  length_error: ["length_error", "logic_error"], out_of_range: ["out_of_range", "logic_error"], invalid_argument: ["invalid_argument", "logic_error"], domain_error: ["domain_error", "logic_error"],
  overflow_error: ["overflow_error", "runtime_error"], range_error: ["range_error", "runtime_error"], runtime_error: ["runtime_error"], bad_alloc: ["bad_alloc"], bad_cast: ["bad_cast"], bad_function_call: ["bad_function_call"], regex_error: ["regex_error", "runtime_error"],
  system_error: ["system_error", "_System_error", "runtime_error"], "ios_base::failure": ["failure@ios_base", "system_error", "_System_error", "runtime_error"], future_error: ["future_error", "logic_error"],
};
const throwInfo = (m, kind) => {
  const all = (m.state.throwInfos ??= new Map());
  if (all.has(kind)) return all.get(kind);
  const base = m.alloc(1024), { word } = m, names = [...ERRORS[kind], "exception"], size = kind === "future_error" || kind === "system_error" || kind === "ios_base::failure" ? word * 5 : kind === "regex_error" ? word * 4 : word * 3;
  const place = (at) => (m.is64 ? at - base : at), list = base + 32;
  m.put32(base + 12, place(list)); m.put32(list, names.length);
  names.forEach((name, i) => {
    const type = base + 128 + i * 128, descriptor = type + 48;
    m.put32(list + 4 + i * 4, place(type));
    m.put32(type + 4, place(descriptor)); m.put32(type + 12, 0xffffffff); m.put32(type + 20, size);
    m.write(descriptor + word * 2, encode(`.?AV${name}@std@@`, 1));
  });
  all.set(kind, base);
  return base;
};
function* throwError(m, kind, message, { code = 0 } = {}) {
  const at = m.alloc(64), { word } = m;
  m.putPtr(at, tableOf(m, "exception", "D", ["dtor()", "what()"]));
  m.putPtr(at + word, m.newString(message, false));
  if (code) { m.put32(at + word * 3, code); if (/failure|system/.test(kind)) m.putPtr(at + word * 4, categoryOf(m)); }
  const info = throwInfo(m, kind);
  yield* throwObject(m, at, info, info);
}
const categoryOf = (m) => (m.state.category ??= (() => { const at = m.alloc(32); m.putPtr(at, tableOf(m, "error_category", "D", ["dtor()", "name()", "message(H)H", "default_error_condition(H)H", "equivalent(perror_code,H)", "equivalent(H,perror_condition)"])); return at; })());

class Buffer {
  constructor(x, at) { this.x = x; this.m = x.m; this.at = at; this.size = x.size; this.end = x.end; }
  place(index) { const { word } = this.m; return this.at + (index < 9 ? index * word : index < 11 ? word * 9 + (index - 9) * 4 : word * 9 + 8 + (index - 11) * word); }
  link(index) { return this.m.ptr(this.place(index)); }
  get readAt() { return this.m.ptr(this.link(7)); }
  get writeAt() { return this.m.ptr(this.link(8)); }
  get readLeft() { return this.readAt ? Math.max(0, signed(this.m.u32(this.link(11)))) : 0; }
  get writeLeft() { return this.writeAt ? Math.max(0, signed(this.m.u32(this.link(12)))) : 0; }
  moveRead(count) { const { m } = this, at = this.readAt; m.putPtr(this.link(7), at + count * this.size); m.put32(this.link(11), signed(m.u32(this.link(11))) - count); return at; }
  moveWrite(count) { const { m } = this, at = this.writeAt; m.putPtr(this.link(8), at + count * this.size); m.put32(this.link(12), signed(m.u32(this.link(12))) - count); return at; }
  setRead(first, next, last) { const { m } = this; m.putPtr(this.link(3), first); m.putPtr(this.link(7), next); m.put32(this.link(11), Math.trunc((last - next) / this.size)); }
  setWrite(first, next, last) { const { m } = this; m.putPtr(this.link(4), first); m.putPtr(this.link(8), next); m.put32(this.link(12), Math.trunc((last - next) / this.size)); }
  connect() {
    const { m } = this;
    m.putPtr(this.place(3), this.place(1)); m.putPtr(this.place(4), this.place(2)); m.putPtr(this.place(7), this.place(5)); m.putPtr(this.place(8), this.place(6));
    m.putPtr(this.place(11), this.place(9)); m.putPtr(this.place(12), this.place(10));
    this.setRead(0, 0, 0); this.setWrite(0, 0, 0);
  }
  result(value) { return this.size === 1 ? value >>> 0 : value & 0xffff; }
  *call(slot, args) { return yield callSlot(this.m, this.at, slot, args); }
  *peek() { return this.readLeft ? load(this.m, this.readAt, this.size) : this.result(yield* this.call(UNDERFLOW)); }
  *next() { return this.readLeft ? load(this.m, this.moveRead(1), this.size) : this.result(yield* this.call(TAKE)); }
  *advance() { return (yield* this.next()) === this.end ? this.end : yield* this.peek(); }
  *put(letter) { if (this.writeLeft) { store(this.m, this.moveWrite(1), this.size, letter); return letter; } return this.result(yield* this.call(OVERFLOW, [letter])); }
  *putAll(from, count) {
    let done = 0;
    while (done < count) {
      const room = Math.min(this.writeLeft, count - done);
      if (room) { this.m.write(this.moveWrite(room), this.m.read(from + done * this.size, room * this.size)); done += room; continue; }
      if (this.result(yield* this.call(OVERFLOW, [load(this.m, from + done * this.size, this.size)])) === this.end) break;
      done++;
    }
    return done;
  }
  *getAll(to, count) {
    let done = 0;
    while (done < count) {
      const ready = Math.min(this.readLeft, count - done);
      if (ready) { this.m.write(to + done * this.size, this.m.read(this.moveRead(ready), ready * this.size)); done += ready; continue; }
      const letter = this.result(yield* this.call(TAKE));
      if (letter === this.end) break;
      store(this.m, to + done * this.size, this.size, letter); done++;
    }
    return done;
  }
  *send(from, count) { return count ? signed(yield* this.call(PUT_MANY, [from, ...wideArgument(this.m, count)])) : 0; }
  *sendText(text) { if (!text) return true; const { m } = this, data = encode(text, this.size), at = scratch(m, data.length); m.write(at, data); return (yield* this.send(at, text.length)) === text.length; }
  *sync() { return signed(yield* this.call(SYNC)); }
}
const buffer = (x, at = x.at) => new Buffer(x, at);
const nothing = () => 0;
const giveSpot = (x, value) => { x.m.put64(x.out, BigInt(value)); x.m.put64(x.out + 8, 0n); x.m.put64(x.out + 16, 0n); return x.out; };
const spotAt = (m, at) => BigInt.asIntN(64, m.big(at)) + BigInt.asIntN(64, m.big(at + 8));
const spotArgument = (x, i) => (x.m.is64 ? spotAt(x.m, x.n(i)) : BigInt.asIntN(64, BigInt(x.c.n(x.slots[i]) >>> 0) + (BigInt(x.c.n(x.slots[i] + 1) >>> 0) << 32n)) + BigInt.asIntN(64, BigInt(x.c.n(x.slots[i] + 2) >>> 0) + (BigInt(x.c.n(x.slots[i] + 3) >>> 0) << 32n)));

define("basic_streambuf", {
  ctor: (x) => { x.m.putPtr(x.at, tableOf(x.m, "basic_streambuf", x.char, BUFFER_TABLE)); buffer(x).connect(); x.m.putPtr(buffer(x).place(13), localeCell(x.m, mainLocale(x.m))); return x.at; },
  dtor: nothing, _Lock: nothing, _Unlock: nothing, showmanyc: (x) => x.long(0), sync: nothing, imbue: nothing, setbuf: (x) => x.at,
  overflow: (x) => x.end, pbackfail: (x) => x.end, underflow: (x) => x.end,
  uflow: function* (x) { const b = buffer(x), letter = b.result(yield* b.call(UNDERFLOW)); return letter === x.end || !b.readLeft ? letter : load(x.m, b.moveRead(1), x.size); },
  seekoff: (x) => giveSpot(x, -1), seekpos: (x) => giveSpot(x, -1),
  xsputn: function* (x) { const done = yield* buffer(x).putAll(x.n(0), x.count(1)); return x.long(done); },
  xsgetn: function* (x) { const done = yield* buffer(x).getAll(x.n(0), x.count(1)); return x.long(done); },
  sputn: function* (x) { const done = yield* buffer(x).send(x.n(0), x.count(1)); return x.long(done); },
  sgetn: function* (x) { const done = signed(yield* buffer(x).call(GET_MANY, [x.n(0), ...wideArgument(x.m, x.count(1))])); return x.long(done); },
  sputc: (x) => { const b = buffer(x), letter = x.letter(0); if (!b.writeLeft) return b.put(letter); store(x.m, b.moveWrite(1), x.size, letter); return letter; },
  sgetc: (x) => { const b = buffer(x); return b.readLeft ? load(x.m, b.readAt, x.size) : b.peek(); },
  sbumpc: (x) => { const b = buffer(x); return b.readLeft ? load(x.m, b.moveRead(1), x.size) : b.next(); },
  snextc: (x) => { const b = buffer(x); if (b.readLeft < 2) return b.advance(); b.moveRead(1); return load(x.m, b.readAt, x.size); },
  stossc: function* (x) { yield* buffer(x).next(); return 0; },
  sungetc: function* (x) { const b = buffer(x), first = x.m.ptr(b.link(3)); if (b.readAt && b.readAt > first) { b.moveRead(-1); return load(x.m, b.readAt, x.size); } return b.result(yield* b.call(PUT_BACK_FAIL, [x.end])); },
  sputbackc: function* (x) { return yield* putBack(x, buffer(x), x.letter(0)); },
  in_avail: function* (x) { const b = buffer(x); return x.long(b.readLeft || signed(yield* b.call(AVAILABLE))); },
  pubsync: function* (x) { return yield* buffer(x).sync(); },
  pubsetbuf: function* (x) { return yield callSlot(x.m, x.at, SET_BUFFER, [x.n(0), ...wideArgument(x.m, x.count(1))]); },
  pubseekoff: function* (x) { return yield callSlot(x.m, x.at, SEEK_BY, [x.out, ...wideArgument(x.m, x.count(0)), x.d(1), x.d(2)]); },
  pubseekpos: function* (x) { return yield* seekTo(x, x.at, spotArgument(x, 0), x.d(1), x.out); },
  pubimbue: function* (x) { const cell = x.m.ptr(buffer(x).place(13)), before = x.m.ptr(cell + x.m.word); yield callSlot(x.m, x.at, IMBUE, [x.n(0)]); giveLocale(x.m, cell, x.m.ptr(x.n(0) + x.m.word)); return giveLocale(x.m, x.out, before); },
  getloc: (x) => giveLocale(x.m, x.out, x.m.ptr(x.m.ptr(buffer(x).place(13)) + x.m.word)),
  "_Init/0": (x) => { buffer(x).connect(); return 0; },
  "_Init/6": (x) => { const b = buffer(x), at = [3, 7, 11, 4, 8, 12]; at.forEach((index, i) => x.m.putPtr(b.place(index), x.n(i))); return 0; },
  eback: (x) => x.m.ptr(buffer(x).link(3)), gptr: (x) => buffer(x).readAt, pbase: (x) => x.m.ptr(buffer(x).link(4)), pptr: (x) => buffer(x).writeAt,
  egptr: (x) => { const b = buffer(x); return b.readAt + signed(x.m.u32(b.link(11))) * x.size; },
  epptr: (x) => { const b = buffer(x); return b.writeAt + signed(x.m.u32(b.link(12))) * x.size; },
  gbump: (x) => { buffer(x).moveRead(x.i(0)); return 0; }, pbump: (x) => { buffer(x).moveWrite(x.i(0)); return 0; },
  setg: (x) => { buffer(x).setRead(x.n(0), x.n(1), x.n(2)); return 0; },
  "setp/2": (x) => { buffer(x).setWrite(x.n(0), x.n(0), x.n(1)); return 0; }, "setp/3": (x) => { buffer(x).setWrite(x.n(0), x.n(1), x.n(2)); return 0; },
  _Gninc: (x) => buffer(x).moveRead(1), _Pninc: (x) => buffer(x).moveWrite(1),
  _Gndec: (x) => { const b = buffer(x); b.moveRead(-1); return b.readAt; }, _Gnpreinc: (x) => { const b = buffer(x); b.moveRead(1); return b.readAt; },
  _Gnavail: (x) => x.long(buffer(x).readLeft), _Pnavail: (x) => x.long(buffer(x).writeLeft),
  swap: (x) => {
    const a = buffer(x), b = buffer(x, x.n(0)), values = (one) => [x.m.ptr(one.link(3)), one.readAt, one.readAt + one.readLeft * x.size, x.m.ptr(one.link(4)), one.writeAt, one.writeAt + one.writeLeft * x.size], [first, second] = [values(a), values(b)];
    a.setRead(...second.slice(0, 3)); a.setWrite(...second.slice(3)); b.setRead(...first.slice(0, 3)); b.setWrite(...first.slice(3));
    return 0;
  },
  "=": (x) => x.at,
});
function* putBack(x, b, letter) {
  if (b.readAt && b.readAt > x.m.ptr(b.link(3)) && load(x.m, b.readAt - x.size, x.size) === letter) { b.moveRead(-1); return letter; }
  return b.result(yield* b.call(PUT_BACK_FAIL, [letter]));
}
function* seekTo(x, at, spot, mode, out) {
  const { m } = x, value = scratch(m, 24);
  m.put64(value, spot); m.put64(value + 8, 0n); m.put64(value + 16, 0n);
  return yield callSlot(m, at, SEEK_TO, m.is64 ? [out, value, mode] : [out, ...Array.from({ length: 6 }, (_, i) => m.u32(value + i * 4)), mode]);
}

const baseMembers = {
  good: (x) => stateOf(x.m, x.at) === 0, eof: (x) => (stateOf(x.m, x.at) & EOF_BIT) !== 0, fail: (x) => (stateOf(x.m, x.at) & (FAIL | BAD)) !== 0, bad: (x) => (stateOf(x.m, x.at) & BAD) !== 0,
  bool: (x) => (stateOf(x.m, x.at) & (FAIL | BAD)) === 0, "!": (x) => (stateOf(x.m, x.at) & (FAIL | BAD)) !== 0,
  rdstate: (x) => stateOf(x.m, x.at),
  clear: (x) => setState(x, x.at, x.info.args.length ? x.d(0) : 0), setstate: (x) => addState(x, x.at, x.d(0)),
  "exceptions/0": (x) => x.m.u32(x.at + fields(x.m).except), "exceptions/1": (x) => { x.m.put32(x.at + fields(x.m).except, x.d(0) & 0x17); return setState(x, x.at, stateOf(x.m, x.at)); },
  "flags/0": (x) => flagsOf(x.m, x.at), "flags/1": (x) => swapValue(x.m, x.at + fields(x.m).flags, x.d(0) & 0xffff),
  "setf/1": (x) => swapValue(x.m, x.at + fields(x.m).flags, flagsOf(x.m, x.at) | (x.d(0) & 0xffff)),
  "setf/2": (x) => swapValue(x.m, x.at + fields(x.m).flags, (flagsOf(x.m, x.at) & ~x.d(1)) | (x.d(0) & x.d(1) & 0xffff)),
  unsetf: (x) => { swapValue(x.m, x.at + fields(x.m).flags, flagsOf(x.m, x.at) & ~x.d(0)); return 0; },
  "getloc/0": (x) => giveLocale(x.m, x.out, x.m.ptr(x.m.ptr(x.at + fields(x.m).locale) + x.m.word)),
  imbue: (x) => { const cell = x.m.ptr(x.at + fields(x.m).locale), before = x.m.ptr(cell + x.m.word); giveLocale(x.m, cell, x.m.ptr(x.n(0) + x.m.word)); return giveLocale(x.m, x.out, before); },
  xalloc: (x) => (x.m.state.words = (x.m.state.words ?? -1) + 1),
  iword: (x) => wordCell(x), pword: (x) => wordCell(x) + 8,
  register_callback: nothing, _Init: (x) => { startBase(x.m, x.at); return 0; }, ctor: (x) => { x.m.putPtr(x.at, tableOf(x.m, "ios_base", "D", ["dtor()"])); return x.at; },
  dtor: nothing, _Addstd: nothing, _Ios_base_dtor: nothing, sync_with_stdio: () => 1,
  swap: (x) => { const from = x.at + 8, to = x.n(0) + 8, size = fields(x.m).buffer - 8, a = x.m.read(from, size), b = x.m.read(to, size); x.m.write(from, b); x.m.write(to, a); return 0; },
  copyfmt: (x) => { const f = fields(x.m), from = x.n(0); for (const place of ["flags", "precision", "width"]) x.m.write(x.at + f[place], x.m.read(from + f[place], place === "flags" ? 4 : 8)); if (x.info.owner === "basic_ios") { x.m.putPtr(x.at + f.tie, x.m.ptr(from + f.tie)); store(x.m, x.at + f.fill, x.size, load(x.m, from + f.fill, x.size)); } return x.at; },
};
const wordCell = (x) => { const cells = (x.m.state.wordCells ??= new Map()), key = `${x.at}:${x.d(0)}`; if (!cells.has(key)) cells.set(key, x.m.alloc(16)); return cells.get(key); };
for (const field of ["precision", "width"]) {
  baseMembers[`${field}/0`] = (x) => x.long(BigInt.asIntN(64, x.m.big(x.at + fields(x.m)[field])));
  baseMembers[`${field}/1`] = (x) => { const at = x.at + fields(x.m)[field], before = x.m.big(at); x.m.put64(at, x.big(0)); return x.long(before); };
}
define("ios_base", baseMembers);
define("basic_ios", {
  ...baseMembers,
  "ctor/0": (x) => { x.m.putPtr(x.at, tableOf(x.m, "basic_ios", x.char, ["dtor()"])); return x.at; },
  "ctor/1": (x) => { x.m.putPtr(x.at, tableOf(x.m, "basic_ios", x.char, ["dtor()"])); startIos(x, x.at, x.n(0)); return x.at; },
  init: (x) => { startIos(x, x.at, x.n(0)); return 0; },
  clear: (x) => setState(x, x.at, (x.info.args.length ? x.d(0) : 0) | (bufferOf(x.m, x.at) ? 0 : BAD)),
  setstate: (x) => addState(x, x.at, x.d(0) | (bufferOf(x.m, x.at) ? 0 : BAD)),
  "rdbuf/0": (x) => bufferOf(x.m, x.at), "rdbuf/1": (x) => { const before = bufferOf(x.m, x.at); x.m.putPtr(x.at + fields(x.m).buffer, x.n(0)); x.m.put32(stateField(x.m, x.at), x.n(0) ? 0 : BAD); return before; },
  set_rdbuf: (x) => { x.m.putPtr(x.at + fields(x.m).buffer, x.n(0)); return 0; },
  "tie/0": (x) => x.m.ptr(x.at + fields(x.m).tie), "tie/1": (x) => { const at = x.at + fields(x.m).tie, before = x.m.ptr(at); x.m.putPtr(at, x.n(0)); return before; },
  "fill/0": (x) => load(x.m, x.at + fields(x.m).fill, x.size), "fill/1": (x) => { const at = x.at + fields(x.m).fill, before = load(x.m, at, x.size); store(x.m, at, x.size, x.letter(0)); return before; },
  widen: (x) => x.d(0) & 255, narrow: (x) => { const letter = x.letter(0); return letter < 256 ? letter : x.d(1) & 255; },
  move: (x) => { const f = fields(x.m), from = x.n(0); x.m.write(x.at + 8, x.m.read(from + 8, f.buffer - 8)); x.m.putPtr(from + f.locale, localeCell(x.m, mainLocale(x.m))); x.m.putPtr(x.at + f.buffer, 0); x.m.putPtr(x.at + f.tie, x.m.ptr(from + f.tie)); store(x.m, x.at + f.fill, x.size, load(x.m, from + f.fill, x.size)); return 0; },
});

const startStream = (x, owner, spot) => {
  const { m } = x;
  if (x.whole) {
    const table = m.alloc(16), second = m.alloc(16);
    m.put32(table + 4, spot); m.putPtr(x.at, table);
    if (owner === "basic_iostream") { m.put32(second + 4, spot - 16); m.putPtr(x.at + 16, second); }
  }
  const ios = iosOf(m, x.at);
  m.putPtr(ios, tableOf(m, "basic_ios", x.char, ["dtor()"]));
  m.put32(ios - 4, ios - x.at - spot);
  return ios;
};
const spots = (m) => ({ basic_ostream: m.is64 ? 16 : 8, basic_istream: 24, basic_iostream: 32 });
const streamStart = (owner) => (x) => {
  const ios = startStream(x, owner, spots(x.m)[owner]);
  if (owner !== "basic_ostream") x.m.put64(x.at + 8, 0n);
  if (x.info.args[0]?.startsWith("pbasic_streambuf")) startIos(x, ios, x.n(0));
  return x.at;
};
function* before(x, at) {
  const { m } = x, ios = iosOf(m, at), tie = m.ptr(ios + fields(m).tie);
  if (stateOf(m, ios) === 0 && tie && tie !== at) yield* flushStream(x, tie);
  return stateOf(m, ios) === 0;
}
function* flushStream(x, at) {
  const { m } = x, ios = iosOf(m, at), sb = bufferOf(m, ios);
  if (sb && stateOf(m, ios) === 0 && (yield* buffer(x, sb).sync()) === -1) yield* addState(x, ios, BAD);
  return at;
}
function* after(x, at) {
  const { m } = x, ios = iosOf(m, at);
  if (stateOf(m, ios) === 0 && flagsOf(m, ios) & FLUSH_ALWAYS) { const sb = bufferOf(m, ios); if (sb && (yield* buffer(x, sb).sync()) === -1) yield* addState(x, ios, BAD); }
}
const padded = (m, ios, text, size, prefix = 0) => {
  const f = fields(m), width = Number(m.big(ios + f.width)), flags = flagsOf(m, ios), letter = String.fromCharCode(load(m, ios + f.fill, size));
  m.put64(ios + f.width, 0n);
  if (width <= text.length || width > 65536) return text;
  const fill = letter.repeat(width - text.length);
  if (flags & LEFT) return text + fill;
  return flags & INSIDE ? text.slice(0, prefix) + fill + text.slice(prefix) : fill + text;
};
const wholeText = (flags, value, bits, isSigned) => {
  const raw = BigInt.asUintN(bits, value), base = flags & 0xe00;
  let out, prefix = "";
  if (base === HEX) { out = raw.toString(16); if (flags & SHOW_BASE && raw) prefix = "0x"; } else if (base === OCTAL) { out = raw.toString(8); if (flags & SHOW_BASE && raw) prefix = "0"; } else {
    const shown = isSigned ? BigInt.asIntN(bits, value) : raw;
    out = (shown < 0n ? -shown : shown).toString(); prefix = shown < 0n ? "-" : isSigned && flags & SHOW_PLUS ? "+" : "";
  }
  return [flags & CAPITALS ? (prefix + out).toUpperCase() : prefix + out, prefix.length];
};
const realText = (flags, value, precision) => {
  const style = flags & 0x3000, kind = style === FIXED ? "f" : style === SCIENTIFIC ? "e" : style === 0x3000 ? "a" : "g", places = precision < 0 ? 6 : precision;
  let out = spell(Math.abs(value), kind, places, Boolean(flags & SHOW_POINT));
  const negative = value < 0 || Object.is(value, -0), prefix = negative ? "-" : flags & SHOW_PLUS ? "+" : "";
  if (flags & CAPITALS) out = out.toUpperCase();
  return [prefix + out, prefix.length];
};
const WHOLE = { F: [16, true], G: [16, false], H: [32, true], I: [32, false], J: [32, true], K: [32, false], _J: [64, true], _K: [64, false] };
const describeNumber = (x, i, flags, precision) => {
  const type = x.info.args[i];
  if (type === "_N") return flags & BOOLEAN_WORDS ? [x.flag(i) ? "true" : "false", 0] : wholeText(flags, x.flag(i) ? 1n : 0n, 32, true);
  if (type === "pX") return [x.n(i).toString(16).toUpperCase().padStart(x.m.word * 2, "0"), 0];
  if ("MNO".includes(type)) return realText(flags, x.floats[i], precision);
  const [bits, isSigned] = WHOLE[type];
  return wholeText(flags, bits === 64 ? x.big(i) : BigInt(x.d(i)), bits, isSigned);
};
function* writeNumber(x) {
  const { m } = x;
  if (yield* before(x, x.at)) {
    const ios = iosOf(m, x.at), [text, prefix] = describeNumber(x, 0, flagsOf(m, ios), Number(BigInt.asIntN(64, m.big(ios + fields(m).precision))));
    if (!(yield* buffer(x, bufferOf(m, ios)).sendText(padded(m, ios, text, x.size, prefix)))) yield* addState(x, ios, BAD);
  }
  yield* after(x, x.at);
  return x.at;
}
function* applyFunction(x) {
  const { m } = x, own = /P6\w*V01@/.test(x.info.text);
  yield { target: x.n(0), args: [own ? x.at : iosOf(m, x.at)], cdecl: true };
  return x.at;
}
function* insertBuffer(x) {
  const { m } = x, ios = iosOf(m, x.at);
  let copied = 0;
  if (yield* before(x, x.at)) {
    if (x.n(0)) {
      const from = buffer(x, x.n(0)), to = buffer(x, bufferOf(m, ios));
      for (let letter = yield* from.peek(); letter !== x.end;) {
        const ready = from.readLeft;
        if (ready > 1) { const at = from.readAt, sent = yield* to.send(at, ready); from.moveRead(sent); copied += sent; if (sent !== ready) break; letter = yield* from.peek(); continue; }
        if ((yield* to.put(letter)) === x.end) break;
        copied++; letter = yield* from.advance();
      }
    }
    m.put64(ios + fields(m).width, 0n);
    if (!copied) yield* addState(x, ios, x.n(0) ? FAIL : BAD);
  }
  yield* after(x, x.at);
  return x.at;
}
function* seekStream(x, reading) {
  const { m } = x, ios = iosOf(m, x.at), out = scratch(m, 24), byOffset = x.info.args.length === 2, mode = reading ? 1 : 2;
  if (reading) m.put32(stateField(m, ios), stateOf(m, ios) & ~EOF_BIT);
  if (stateOf(m, ios) & (FAIL | BAD)) return x.at;
  const sb = bufferOf(m, ios);
  if (byOffset) yield callSlot(m, sb, SEEK_BY, [out, ...wideArgument(m, x.count(0)), x.d(1), mode]); else yield* seekTo(x, sb, spotArgument(x, 0), mode, out);
  if (spotAt(m, out) === -1n) yield* addState(x, ios, FAIL);
  return x.at;
}
function* tellStream(x, reading) {
  const { m } = x, ios = iosOf(m, x.at);
  if (stateOf(m, ios) & (FAIL | BAD)) return giveSpot(x, -1);
  yield callSlot(m, bufferOf(m, ios), SEEK_BY, [x.out, ...wideArgument(m, 0), 1, reading ? 1 : 2]);
  return x.out;
}
const shared = { dtor: nothing, vdtor: nothing, swap: (x) => { baseMembers.swap({ m: x.m, at: iosOf(x.m, x.at), n: () => iosOf(x.m, x.n(0)) }); return 0; }, "=": (x) => { shared.swap(x); return x.at; } };
const outMembers = {
  ...shared, ctor: streamStart("basic_ostream"),
  "<<": writeNumber, "<<(f)": applyFunction, "<<(pbasic_streambuf)": insertBuffer,
  flush: (x) => flushStream(x, x.at),
  put: function* (x) { const { m } = x, ios = iosOf(m, x.at); if (!(yield* before(x, x.at)) || (yield* buffer(x, bufferOf(m, ios)).put(x.letter(0))) === x.end) yield* addState(x, ios, BAD); yield* after(x, x.at); return x.at; },
  write: function* (x) { const { m } = x, ios = iosOf(m, x.at), count = x.count(1); if (yield* before(x, x.at)) if ((yield* buffer(x, bufferOf(m, ios)).send(x.n(0), count)) !== count) yield* addState(x, ios, BAD); yield* after(x, x.at); return x.at; },
  _Osfx: function* (x) { yield* after(x, x.at); return 0; }, osfx: function* (x) { yield* after(x, x.at); return 0; }, opfx: (x) => before(x, x.at),
  seekp: (x) => seekStream(x, false), tellp: (x) => tellStream(x, false),
};
define("basic_ostream", outMembers);

const isSpace = (letter) => letter === 32 || (letter >= 9 && letter <= 13);
function* begin(x, noSkip) {
  const { m } = x, ios = iosOf(m, x.at);
  if (!(yield* before(x, x.at))) { yield* addState(x, ios, FAIL); return false; }
  if (noSkip || !(flagsOf(m, ios) & SKIP_SPACES)) return true;
  const sb = buffer(x, bufferOf(m, ios));
  for (let letter = yield* sb.peek(); ; letter = yield* sb.advance()) {
    if (letter === x.end) { yield* addState(x, ios, EOF_BIT | FAIL); return false; }
    if (!isSpace(letter)) return true;
  }
}
const setCount = (x, value) => x.m.put64(x.at + 8, BigInt(value));
function* readDigits(x, b, flags, kind) {
  let text = "", letter = yield* b.peek();
  const base = flags & 0xe00, allowed = kind === "real" ? /[0-9.eE+-]/ : kind === "word" ? /[a-z]/ : base === HEX || kind === "pointer" ? /[0-9a-fA-FxX+-]/ : base === OCTAL ? /[0-7+-]/ : base === 0 ? /[0-9a-fA-FxX+-]/ : /[0-9+-]/;
  while (letter !== x.end && allowed.test(String.fromCharCode(letter)) && text.length < 400) {
    const next = String.fromCharCode(letter);
    if (/[+-]/.test(next) && text && !(kind === "real" && /[eE]$/.test(text))) break;
    if (base === 0 && kind === "whole" && /[a-fxA-FX]/.test(next) && !/^[+-]?0/.test(text)) break;
    text += next;
    letter = yield* b.advance();
  }
  return { text, ended: letter === x.end };
}
const parseWhole = (text, flags, pointer) => {
  const sign = text[0] === "-" ? -1n : 1n, rest = text.replace(/^[+-]/, ""), base = flags & 0xe00, hex = pointer || base === HEX || (base === 0 && /^0x/i.test(rest)), octal = base === OCTAL || (base === 0 && /^0\d/.test(rest));
  const digits = hex ? rest.replace(/^0x/i, "") : rest;
  if (!digits || !(hex ? /^[0-9a-f]+$/i : /^\d+$/).test(digits)) return null;
  return sign * BigInt(hex ? `0x${digits}` : octal ? `0o${digits.replace(/^0+(?=\d)/, "")}` : digits);
};
const TARGETS = { pF: [16, true], pG: [16, false], pH: [32, true], pI: [32, false], pJ: [32, true], pK: [32, false], p_J: [64, true], p_K: [64, false] };
function* readNumber(x, b, flags, type, to) {
  const { m } = x;
  if (/^p[MNO]$/.test(type)) {
    const { text, ended } = yield* readDigits(x, b, flags, "real"), value = Number(text), good = text !== "" && !Number.isNaN(value);
    m.write(to, new Uint8Array((type === "pM" ? new Float32Array([good ? value : 0]) : new Float64Array([good ? value : 0])).buffer));
    return (good ? 0 : FAIL) | (ended ? EOF_BIT : 0);
  }
  if (type === "p_N" && flags & BOOLEAN_WORDS) { const { text, ended } = yield* readDigits(x, b, flags, "word"); m.write(to, Uint8Array.of(text === "true" ? 1 : 0)); return (/^(?:true|false)$/.test(text) ? 0 : FAIL) | (ended ? EOF_BIT : 0); }
  const pointer = type === "ppX", { text, ended } = yield* readDigits(x, b, flags, pointer ? "pointer" : "whole"), value = parseWhole(text, flags, pointer), end = ended ? EOF_BIT : 0;
  if (type === "p_N") { m.write(to, Uint8Array.of(value ? 1 : 0)); return (value === 0n || value === 1n ? 0 : FAIL) | end; }
  if (pointer) { m.putPtr(to, Number(value ?? 0n)); return (value === null ? FAIL : 0) | end; }
  const [bits, isSigned] = TARGETS[type], most = isSigned ? (1n << BigInt(bits - 1)) - 1n : (1n << BigInt(bits)) - 1n, least = isSigned ? -most - 1n : -most, fits = value !== null && value <= most && value >= least;
  const given = value === null ? 0n : value > most ? most : value < least ? (isSigned ? least : most) : value;
  if (bits === 16) m.put16(to, Number(BigInt.asUintN(16, given))); else if (bits === 32) m.put32(to, Number(BigInt.asUintN(32, given))); else m.put64(to, BigInt.asUintN(64, given));
  return (fits ? 0 : FAIL) | end;
}
function* extractNumber(x) {
  const { m } = x, ios = iosOf(m, x.at);
  if (yield* begin(x, false)) { const wrong = yield* readNumber(x, buffer(x, bufferOf(m, ios)), flagsOf(m, ios), x.info.args[0], x.n(0)); if (wrong) yield* addState(x, ios, wrong); }
  return x.at;
}
function* extractBuffer(x) {
  const { m } = x, ios = iosOf(m, x.at);
  let copied = 0, bits = 0;
  if (yield* begin(x, false)) {
    const from = buffer(x, bufferOf(m, ios)), to = buffer(x, x.n(0));
    for (let letter = yield* from.peek(); ; letter = yield* from.advance()) { if (letter === x.end) { bits |= EOF_BIT; break; } if ((yield* to.put(letter)) === x.end) break; copied++; }
    if (bits || !copied) yield* addState(x, ios, bits | (copied ? 0 : FAIL));
  }
  return x.at;
}
function* takeLine(x, eat) {
  const { m } = x, ios = iosOf(m, x.at), to = x.n(0), room = x.count(1), stop = x.info.args.length > 2 ? x.letter(2) : 10;
  let written = 0, count = 0, bits = 0;
  if ((yield* begin(x, true)) && room > 0) {
    const b = buffer(x, bufferOf(m, ios));
    for (let letter = yield* b.peek(); ; letter = yield* b.advance()) {
      if (letter === x.end) { bits |= EOF_BIT; break; }
      if (letter === stop) { if (eat) { count++; yield* b.next(); } break; }
      if (written >= room - 1) { if (eat) bits |= FAIL; break; }
      store(m, to + written * x.size, x.size, letter); written++; count++;
    }
  }
  if (room > 0) store(m, to + written * x.size, x.size, 0);
  setCount(x, count);
  if (bits || !count) yield* addState(x, ios, bits | (count ? 0 : FAIL));
  return x.at;
}
function* takeOne(x) {
  const ios = iosOf(x.m, x.at);
  let letter = x.end;
  setCount(x, 0);
  if (yield* begin(x, true)) { letter = yield* buffer(x, bufferOf(x.m, ios)).next(); if (letter === x.end) yield* addState(x, ios, EOF_BIT | FAIL); else setCount(x, 1); }
  return letter;
}
function* stepBack(x, act) {
  const ios = iosOf(x.m, x.at);
  setCount(x, 0);
  x.m.put32(stateField(x.m, ios), stateOf(x.m, ios) & ~EOF_BIT);
  if (yield* begin(x, true)) if ((yield* act(buffer(x, bufferOf(x.m, ios)))) === x.end) yield* addState(x, ios, BAD);
  return x.at;
}
const inMembers = {
  ...shared, ctor: streamStart("basic_istream"),
  ">>": extractNumber, ">>(f)": applyFunction, ">>(pbasic_streambuf)": extractBuffer,
  _Ipfx: (x) => begin(x, x.info.args.length ? x.flag(0) : false), ipfx: (x) => begin(x, x.info.args.length ? x.flag(0) : false), isfx: nothing,
  "get/0": takeOne, "get/1": function* (x) { const letter = yield* takeOne(x); if (letter !== x.end) store(x.m, x.n(0), x.size, letter); return x.at; },
  "get/2": (x) => takeLine(x, false), "get/3": (x) => takeLine(x, false), getline: (x) => takeLine(x, true),
  read: function* (x) { const ios = iosOf(x.m, x.at), count = x.count(1); setCount(x, 0); if (yield* begin(x, true)) { const got = signed(yield* buffer(x, bufferOf(x.m, ios)).call(GET_MANY, [x.n(0), ...wideArgument(x.m, count)])); setCount(x, got); if (got !== count) yield* addState(x, ios, EOF_BIT | FAIL); } return x.at; },
  readsome: function* (x) { const ios = iosOf(x.m, x.at), b = buffer(x, bufferOf(x.m, ios)), count = Math.min(x.count(1), b.readLeft || signed(yield* b.call(AVAILABLE))), got = count > 0 ? yield* b.getAll(x.n(0), count) : 0; setCount(x, got); return x.long(got); },
  ignore: function* (x) {
    const ios = iosOf(x.m, x.at), most = x.count(0), stop = x.size === 1 ? x.d(1) : x.d(1) & 0xffff;
    let count = 0;
    if (yield* begin(x, true)) { const b = buffer(x, bufferOf(x.m, ios)); while (count < most) { const letter = yield* b.next(); if (letter === x.end) { yield* addState(x, ios, EOF_BIT); break; } count++; if (letter === stop) break; } }
    setCount(x, count);
    return x.at;
  },
  peek: function* (x) { const ios = iosOf(x.m, x.at); let letter = x.end; setCount(x, 0); if (yield* begin(x, true)) { letter = yield* buffer(x, bufferOf(x.m, ios)).peek(); if (letter === x.end) yield* addState(x, ios, EOF_BIT); } return letter; },
  putback: (x) => stepBack(x, (b) => putBack(x, b, x.letter(0))), unget: (x) => stepBack(x, (b) => classes.basic_streambuf.sungetc({ m: x.m, at: b.at, size: x.size, end: x.end })),
  gcount: (x) => x.long(x.m.big(x.at + 8)), sync: function* (x) { const sb = bufferOf(x.m, iosOf(x.m, x.at)); return sb ? yield* buffer(x, sb).sync() : 0xffffffff; },
  seekg: (x) => seekStream(x, true), tellg: (x) => tellStream(x, true),
};
define("basic_istream", inMembers);
define("basic_iostream", { ...shared, ctor: streamStart("basic_iostream") });

const caseOf = (letter, up) => (up ? (letter >= 97 && letter <= 122 ? letter - 32 : letter) : letter >= 65 && letter <= 90 ? letter + 32 : letter);
const typeBits = (m, letter) => (letter < 256 ? m.u16(charTable(m) + letter * 2) : 0x100);
const each = (x, from, end, work) => { for (let at = from, i = 0; at < end; at += x.size, i++) work(load(x.m, at, x.size), at, i); };
const changeCase = (up) => ({ one: (x) => caseOf(x.letter(0), up), many: (x) => { each(x, x.n(0), x.n(1), (letter, at) => store(x.m, at, x.size, caseOf(letter, up))); return x.n(1); } });
const scanTypes = (wanted) => (x) => { let at = x.n(1); while (at < x.n(2) && Boolean(typeBits(x.m, load(x.m, at, x.size)) & x.d(0)) !== wanted) at += x.size; return at; };
const lettered = {
  "is/2": (x) => (typeBits(x.m, x.letter(1)) & x.d(0) & 0xffff) !== 0, "is/3": (x) => { each(x, x.n(0), x.n(1), (letter, _, i) => x.m.put16(x.n(2) + i * 2, typeBits(x.m, letter))); return x.n(1); },
  scan_is: scanTypes(true), scan_not: scanTypes(false),
  "tolower/1": changeCase(false).one, "tolower/2": changeCase(false).many, "toupper/1": changeCase(true).one, "toupper/2": changeCase(true).many,
  "widen/1": (x) => x.d(0) & 255, "widen/3": (x) => { const text = x.m.read(x.n(0), Math.max(0, x.n(1) - x.n(0))); text.forEach((letter, i) => store(x.m, x.n(2) + i * x.size, x.size, letter)); return x.n(1); },
  "narrow/2": (x) => (x.letter(0) < 256 ? x.letter(0) : x.d(1) & 255), "narrow/4": (x) => { each(x, x.n(0), x.n(1), (letter, _, i) => x.m.write(x.n(3) + i, Uint8Array.of(letter < 256 ? letter : x.d(2)))); return x.n(1); },
};
const placeFacet = (x) => { const { m, info } = x; m.putPtr(x.at, tableOf(m, info.owner, x.char, [...FACET_START, ...(FACET_TABLES[info.owner]?.(x.char) ?? ["unknown()"])])); m.put32(x.at + m.word, 0); if (info.owner === "ctype") { m.write(x.at + m.word * 2, new Uint8Array(m.word * 4)); m.putPtr(x.at + m.word * 3, charTable(m)); } return x.at; };
const getCategory = (x) => { const { m, info } = x; if (x.n(0) && !m.ptr(x.n(0))) m.putPtr(x.n(0), facetOf(m, info.place, info.owner, x.char).at); return { ctype: 2, codecvt: 2, collate: 1, numpunct: 8, num_get: 8, num_put: 8, time_get: 16, time_put: 16 }[info.owner] ?? 4; };
const facetMembers = { ctor: placeFacet, dtor: nothing, _Getcat: getCategory, _Incref: nothing, _Decref: nothing, _Init: nothing };
const withVirtual = (table) => Object.assign({}, table, Object.fromEntries(Object.entries(table).map(([key, handler]) => [`do_${key}`, handler])));
define("ctype", { ...facetMembers, ...withVirtual(lettered) });
define("ctype_base", { ctor: (x) => { x.m.putPtr(x.at, tableOf(x.m, "facet", "D", FACET_START)); x.m.put32(x.at + x.m.word, x.d(0)); return x.at; }, dtor: nothing });

const DONE = 0, PARTIAL = 1, WRONG = 2, NOT_NEEDED = 3;
const finishConversion = (x, from, to, result) => { x.m.putPtr(x.n(3), from); x.m.putPtr(x.n(6), to); return result; };
const decodeAt = (m, at, end) => {
  const first = m.u8(at);
  if (first < 0x80) return [first, 1];
  const size = first >= 0xf0 && first < 0xf8 ? 4 : first >= 0xe0 && first < 0xf0 ? 3 : first >= 0xc2 && first < 0xe0 ? 2 : 0;
  if (!size) return [-1, 0];
  if (at + size > end) return [-2, 0];
  let code = first & (0x7f >> size);
  for (let i = 1; i < size; i++) { const next = m.u8(at + i); if ((next & 0xc0) !== 0x80) return [-1, 0]; code = (code << 6) | (next & 63); }
  return [code, size];
};
const isUnicode = (char) => char === "_S" || char === "_U";
const convertIn = (x) => {
  if (x.char === "D") return finishConversion(x, x.n(1), x.n(4), NOT_NEEDED);
  const { m } = x, end = x.n(2), last = x.n(5);
  let from = x.n(1), to = x.n(4);
  while (from < end) {
    if (to >= last) return finishConversion(x, from, to, PARTIAL);
    const [code, size] = isUnicode(x.char) ? decodeAt(m, from, end) : [m.u8(from), 1];
    if (code < 0) return finishConversion(x, from, to, code === -2 ? PARTIAL : WRONG);
    if (code > 0xffff && x.size === 2) { if (to + 4 > last) return finishConversion(x, from, to, PARTIAL); m.put16(to, 0xd800 + ((code - 0x10000) >> 10)); m.put16(to + 2, 0xdc00 + ((code - 0x10000) & 0x3ff)); to += 4; } else { store(m, to, x.size, code); to += x.size; }
    from += size;
  }
  return finishConversion(x, from, to, DONE);
};
const convertOut = (x) => {
  if (x.char === "D") return finishConversion(x, x.n(1), x.n(4), NOT_NEEDED);
  const { m } = x, end = x.n(2), last = x.n(5);
  let from = x.n(1), to = x.n(4);
  while (from < end) {
    let code = load(m, from, x.size), used = x.size;
    if (isUnicode(x.char) && x.size === 2 && code >= 0xd800 && code < 0xdc00) { if (from + 4 > end) return finishConversion(x, from, to, PARTIAL); code = 0x10000 + ((code & 0x3ff) << 10) + (m.u16(from + 2) & 0x3ff); used = 4; }
    if (!isUnicode(x.char) && code > 255) return finishConversion(x, from, to, WRONG);
    const data = isUnicode(x.char) ? new TextEncoder().encode(String.fromCodePoint(Math.min(code, 0x10ffff))) : Uint8Array.of(code);
    if (to + data.length > last) return finishConversion(x, from, to, PARTIAL);
    m.write(to, data); to += data.length; from += used;
  }
  return finishConversion(x, from, to, DONE);
};
const converting = {
  in: convertIn, out: convertOut, unshift: (x) => { x.m.putPtr(x.n(3), x.n(1)); return x.char === "D" ? NOT_NEEDED : DONE; }, length: (x) => Math.min(x.n(2) - x.n(1), x.n(3)),
  always_noconv: (x) => { if (!x.info.method.startsWith("do_")) return askNoConversion(x); return x.char === "D" && x.info.owner !== "codecvt_base" ? 1 : 0; }, max_length: (x) => (isUnicode(x.char) ? 4 : 1), encoding: (x) => (isUnicode(x.char) ? 0 : 1),
};
function* askNoConversion(x) { return (yield callSlot(x.m, x.at, 3)) & 255; }
define("codecvt", { ...facetMembers, ...withVirtual(converting) });
define("codecvt_base", { ...facetMembers, ...withVirtual(converting), do_always_noconv: () => 0 });

const giveText = (x, text) => {
  const { m, size } = x, small = 16 / size, out = x.out, room = Math.max(text.length, small - 1);
  m.write(out, new Uint8Array(16 + m.word * 2));
  if (text.length < small) m.write(out, encode(text, size)); else { const at = m.alloc((text.length + 1) * size); m.write(at, encode(text, size)); m.putPtr(out, at); }
  m.putPtr(out + 16, text.length); m.putPtr(out + 16 + m.word, room);
  return out;
};
const textFrom = (x, from, end) => { let out = ""; each(x, from, end, (letter) => { out += String.fromCharCode(letter); }); return out; };
define("numpunct", { ...facetMembers, ...withVirtual({ decimal_point: () => 46, thousands_sep: () => 44, grouping: (x) => giveText({ ...x, m: x.m, out: x.out, size: 1 }, ""), falsename: (x) => giveText(x, "false"), truename: (x) => giveText(x, "true") }) });
define("collate", { ...facetMembers, ...withVirtual({ compare: (x) => { const a = textFrom(x, x.n(0), x.n(1)), b = textFrom(x, x.n(2), x.n(3)); return a === b ? 0 : a < b ? 0xffffffff : 1; }, transform: (x) => giveText(x, textFrom(x, x.n(0), x.n(1))), hash: (x) => [...textFrom(x, x.n(0), x.n(1))].reduce((sum, letter) => (Math.imul(sum, 16777619) ^ letter.charCodeAt(0)) >>> 0, 2166136261) }) });

const iteratorAt = (x, i) => { const { m } = x; return m.is64 ? { first: m.ptr(x.n(i)), second: m.ptr(x.n(i) + 8) } : { first: x.c.n(x.slots[i]), second: x.c.n(x.slots[i] + 1) }; };
function* putThrough(x, text, prefix = 0) {
  const { m } = x, { first, second } = iteratorAt(x, 0), ios = x.n(1);
  const good = second ? yield* buffer(x, second).sendText(prefix === null ? text : padded(m, ios, text, x.size, prefix)) : false;
  m.putPtr(x.out, first & 255 || !good ? 1 : 0); m.putPtr(x.out + m.word, second);
  return x.out;
}
define("num_put", { ...facetMembers, ...withVirtual({ put: (x) => { const [text, prefix] = describeNumber(x, 3, flagsOf(x.m, x.n(1)), Number(BigInt.asIntN(64, x.m.big(x.n(1) + fields(x.m).precision)))); return putThrough(x, text, prefix); } }) });
define("num_get", { ...facetMembers, ...withVirtual({
  get: function* (x) {
    const { m } = x, { first } = iteratorAt(x, 0), stateAt = x.n(3), wrong = first ? yield* readNumber(x, buffer(x, first), flagsOf(m, x.n(2)), x.info.args[4], x.n(4)) : EOF_BIT | FAIL;
    m.put32(stateAt, m.u32(stateAt) | wrong);
    m.putPtr(x.out, wrong & EOF_BIT ? 0 : first); m.putPtr(x.out + m.word, 0);
    return x.out;
  },
}) });
define("time_put", { ...facetMembers, ...withVirtual({
  "put(ostreambuf_iterator,pios_base,c,ptm,pc,pc)": (x) => putThrough(x, timeText(x.m, x.n(3), textFrom(x, x.n(4), x.n(5))), null),
  put: (x) => putThrough(x, timeText(x.m, x.n(3), `%${String.fromCharCode(x.d(4) & 255)}`), null),
}) });
for (const owner of ["time_get", "messages", "money_get", "money_put", "moneypunct"]) define(owner, facetMembers);
define("facet", { ctor: (x) => { x.m.putPtr(x.at, tableOf(x.m, "facet", "D", FACET_START)); x.m.put32(x.at + x.m.word, x.d(0)); return x.at; }, dtor: nothing, _Incref: nothing, _Decref: nothing });
define("_Facet_base", { ctor: (x) => x.at, dtor: nothing });
define("_Locimp", {
  dtor: nothing, _Incref: nothing, _Decref: nothing,
  "_New_Locimp(p_Locimp)": (x) => makeLocale(x.m, x.n(0)), "_New_Locimp(_N)": (x) => makeLocale(x.m), _Makeloc: (x) => x.n(2) || mainLocale(x.m),
  _Locimp_Addfac: (x) => addFacet(x.m, x.n(0), x.n(1), x.n(2)), _Addfac: (x) => addFacet(x.m, x.at, x.n(0), x.n(1)),
});
const addFacet = (m, locale, facet, id) => {
  const { word } = m, count = m.ptr(locale + word * 3);
  if (id >= count) { const room = m.alloc((id + 32) * word); m.write(room, m.read(m.ptr(locale + word * 2), count * word)); m.putPtr(locale + word * 2, room); m.putPtr(locale + word * 3, id + 32); }
  m.putPtr(m.ptr(locale + word * 2) + id * word, facet);
  return 0;
};
define("locale", {
  _Getgloballocale: (x) => mainLocale(x.m), _Init: (x) => mainLocale(x.m), classic: (x) => (x.m.state.classicLocale ??= localeCell(x.m, mainLocale(x.m))),
  empty: (x) => giveLocale(x.m, x.out, makeLocale(x.m)), global: (x) => { const before = mainLocale(x.m); x.m.state.locale = x.m.ptr(x.n(0) + x.m.word) || before; return giveLocale(x.m, x.out, before); },
});
const idCounter = (m) => (m.state.idCounter ??= (() => { const at = m.alloc(16); m.put32(at, FIRST_FREE_ID); return at; })());
define("id", { ctor: (x) => { x.m.putPtr(x.at, x.n(0)); return x.at; }, bool: (x) => { if (!x.m.ptr(x.at)) { const counter = idCounter(x.m), next = x.m.u32(counter) + 1; x.m.put32(counter, next); x.m.putPtr(x.at, next); } return x.m.ptr(x.at); } });
define("_Lockit", { ctor: (x) => x.at, dtor: nothing });
define("_Init_locks", { ctor: (x) => x.at, dtor: nothing });
define("Init", { ctor: (x) => x.at, dtor: nothing, _Init_ctor: nothing, _Init_dtor: nothing });
const sameText = (m, key, text, wide = false) => ((m.state.fixedTexts ??= {})[key] ??= m.newString(text, wide));
const DAYS = ":Sun:Sunday:Mon:Monday:Tue:Tuesday:Wed:Wednesday:Thu:Thursday:Fri:Friday:Sat:Saturday", MONTHS = ":Jan:January:Feb:February:Mar:March:Apr:April:May:May:Jun:June:Jul:July:Aug:August:Sep:September:Oct:October:Nov:November:Dec:December";
define("_Locinfo", {
  ctor: (x) => { x.m.write(x.at, new Uint8Array(x.m.word * 13)); return x.at; }, dtor: nothing, _Addcats: (x) => x.at,
  _Getcvt: (x) => { x.m.write(x.out, new Uint8Array(44)); x.m.put32(x.out + 4, 1); x.m.put32(x.out + 8, 1); return x.out; },
  _Getcoll: (x) => { x.m.write(x.out, new Uint8Array(x.m.word * 2)); return x.out; },
  _Getctype: (x) => { x.m.write(x.out, new Uint8Array(x.m.word * 4)); x.m.putPtr(x.out + x.m.word, charTable(x.m)); return x.out; },
  _Getfalse: (x) => sameText(x.m, "false", "false"), _Gettrue: (x) => sameText(x.m, "true", "true"), _Getname: (x) => sameText(x.m, "C", "C"),
  _Getdays: (x) => sameText(x.m, "days", DAYS), _Getmonths: (x) => sameText(x.m, "months", MONTHS), _W_Getdays: (x) => sameText(x.m, "wide days", DAYS, true), _W_Getmonths: (x) => sameText(x.m, "wide months", MONTHS, true),
  _Getlconv: (x) => (x.m.state.moneyRules ??= (() => { const { m } = x, at = m.alloc(192), empty = m.newString("", false); for (let i = 0; i < 10; i++) m.putPtr(at + i * m.word, empty); m.putPtr(at, m.newString(".", false)); m.write(at + m.word * 10, new Uint8Array(8).fill(127)); const wide = m.newString("", true); for (let i = 0; i < 8; i++) m.putPtr(at + m.word * 11 + (m.is64 ? 0 : 4) + i * m.word, wide); return at; })()),
});
define("_Yarn", { c_str: (x) => x.m.ptr(x.at) || x.at + x.m.word, "=": (x) => { x.m.putPtr(x.at, x.n(0) ? x.m.newString(x.m.string(x.n(0), x.size > 1), x.size > 1) : 0); return x.at; }, dtor: nothing });
define("exception", { dtor: nothing, what: (x) => x.m.ptr(x.at + x.m.word) || sameText(x.m, "unknown exception", "Unknown exception") });
define("error_category", { dtor: nothing, name: (x) => sameText(x.m, "generic", "generic"), message: (x) => giveText(x, "unknown error"), default_error_condition: (x) => { x.m.put32(x.out, x.d(0)); x.m.putPtr(x.out + x.m.word, x.at); return x.out; }, equivalent: nothing });
define("_Crt_new_delete", { new: (x) => x.m.alloc(x.n(0)), delete: (x) => { x.m.free?.(x.n(0)); return 0; } });

const thrower = (kind, text) => (x) => throwError(x.m, kind, text ?? (x.n(0) ? x.m.string(x.n(0), false) : ""));
const manipulator = (work) => (x) => { const { m } = x; m.putPtr(x.out, m.address(work)); if (m.is64 || x.info.args[0] === "_J") m.put64(x.out + 8, x.big(0)); else m.put32(x.out + 4, x.d(0)); return x.out; };
const manipulate = (name, act) => add("msvcp140.dll", name, 0, (c) => { act(c.m, c.n(0), c.d(1)); return c.n(0); }, "c");
manipulate("std.setw", (m, ios, value) => m.put64(ios + fields(m).width, BigInt(signed(value))));
manipulate("std.setprecision", (m, ios, value) => m.put64(ios + fields(m).precision, BigInt(signed(value))));
const changeFlags = (m, ios, off, on) => m.put32(ios + fields(m).flags, (flagsOf(m, ios) & ~off) | on);
manipulate("std.setbase", (m, ios, value) => changeFlags(m, ios, 0xe00, value === 8 ? OCTAL : value === 16 ? HEX : value === 10 ? 0x200 : 0));
manipulate("std.setiosflags", (m, ios, value) => changeFlags(m, ios, 0, value & 0xffff));
manipulate("std.resetiosflags", (m, ios, value) => changeFlags(m, ios, value, 0));
const ERROR_NAMES = { 1: "operation not permitted", 2: "no such file or directory", 5: "io error", 13: "permission denied", 17: "file exists", 22: "invalid argument", 0x23: "resource deadlock would occur" };
const openMode = (mode) => { const app = mode & 8, input = mode & 1, output = mode & 2 || app; return app ? (input ? "a+" : "a") : input && output ? (mode & 16 ? "w+" : "r+") : output ? "w" : "r"; };
define("std", {
  _Xlength_error: thrower("length_error"), _Xout_of_range: thrower("out_of_range"), _Xinvalid_argument: thrower("invalid_argument"), _Xoverflow_error: thrower("overflow_error"), _Xrange_error: thrower("range_error"), _Xruntime_error: thrower("runtime_error"),
  _Xbad_alloc: thrower("bad_alloc", "bad allocation"), _Xbad_function_call: thrower("bad_function_call", "bad function call"), _Xregex_error: (x) => throwError(x.m, "regex_error", "regex_error", { code: x.d(0) }),
  _Throw_Cpp_error: (x) => throwError(x.m, "system_error", "thread error", { code: x.d(0) || 22 }), _Throw_C_error: (x) => throwError(x.m, "system_error", ERROR_NAMES[x.d(0)] ?? "system error", { code: x.d(0) || 22 }), _Throw_future_error: (x) => throwError(x.m, "future_error", "future error", { code: x.m.u32(x.n(0)) || 1 }), _XGetLastError: (x) => throwError(x.m, "system_error", "system error", { code: x.m.lastError?.() || 1 }),
  uncaught_exception: nothing, uncaught_exceptions: nothing, _Syserror_map: (x) => sameText(x.m, `error${x.d(0)}`, ERROR_NAMES[x.d(0)] ?? "unknown error"), _Winerror_map: (x) => ({ 2: 2, 3: 2, 5: 13, 32: 13, 80: 17, 87: 22, 183: 17 })[x.d(0)] ?? 0, _Winerror_message: (x) => { x.m.write(x.n(1), encode("unknown error\0", 1).subarray(0, x.d(2))); return Math.min(13, x.d(2)); },
  setw: manipulator("std.setw"), setprecision: manipulator("std.setprecision"), setbase: manipulator("std.setbase"), setiosflags: manipulator("std.setiosflags"), resetiosflags: manipulator("std.resetiosflags"),
  _Random_device: (x) => { x.m.state.random = (Math.imul(x.m.state.random, 1103515245) + 12345) >>> 0; return (x.m.state.random ^ (x.m.state.random >>> 15)) >>> 0; },
  _Fiopen: (x) => { const mode = x.d(1), wide = x.info.args[0] !== "pD", handle = fileOpen(x.c, x.c.s(x.slots[0], wide), openMode(mode)); if (handle && mode & 4) { const file = x.m.handles.get(handle); file.at = file.data.length; } return handle; },
  _Execute_once: function* (x) { const at = x.n(0); if (x.m.ptr(at)) return 1; const good = yield { target: x.n(1), args: [at, x.n(2), 0] }; if (good) x.m.putPtr(at, 2); return good ? 1 : 0; },
  set_new_handler: nothing, get_new_handler: nothing, _Debug_message: nothing, _Facet_Register: nothing,
  _Rethrow_future_exception: (x) => rethrow(x.m, x.m.is64 ? x.m.ptr(x.n(0)) : x.c.n(x.slots[0])),
});

const kept = (m, object, info, base) => {
  const type = m.is64 ? base + m.u32(base + m.u32(info + 12) + 4) : m.u32(m.u32(info + 12) + 4), size = Math.min(m.u32(type + 20), 65536), at = m.alloc(Math.max(size, 16)), cell = m.alloc(32);
  m.write(at, m.read(object, size));
  m.putPtr(cell, at); m.putPtr(cell + m.word, info); m.putPtr(cell + m.word * 2, base);
  return cell;
};
const giveCaught = (m, to, cell) => { m.putPtr(to, cell); m.putPtr(to + m.word, cell); return 0; };
function* rethrow(m, cell) { if (!cell) { yield* throwError(m, "bad_alloc", "bad exception"); return; } yield* throwObject(m, m.ptr(cell), m.ptr(cell + m.word), m.ptr(cell + m.word * 2)); }
define("", {
  __ExceptionPtrCreate: (x) => giveCaught(x.m, x.n(0), 0), __ExceptionPtrDestroy: nothing,
  __ExceptionPtrCopy: (x) => giveCaught(x.m, x.n(0), x.m.ptr(x.n(1))), __ExceptionPtrAssign: (x) => giveCaught(x.m, x.n(0), x.m.ptr(x.n(1))),
  __ExceptionPtrToBool: (x) => x.m.ptr(x.n(0)) !== 0, __ExceptionPtrCompare: (x) => x.m.ptr(x.n(0)) === x.m.ptr(x.n(1)), __ExceptionPtrSwap: (x) => { const a = x.m.ptr(x.n(0)); giveCaught(x.m, x.n(0), x.m.ptr(x.n(1))); return giveCaught(x.m, x.n(1), a); },
  __ExceptionPtrCurrentException: (x) => { const record = x.m.current.catches.at(-1)?.record, [, object, info, base = 0] = record?.parameters ?? []; return giveCaught(x.m, x.n(0), record && info ? kept(x.m, object, info, base) : 0); },
  __ExceptionPtrCopyException: (x) => giveCaught(x.m, x.n(0), kept(x.m, x.n(1), x.n(2), x.m.is64 ? x.m.imageAt(x.n(2))?.base ?? x.m.base : 0)),
  __ExceptionPtrRethrow: (x) => rethrow(x.m, x.m.ptr(x.n(0))),
});

define("platform", { GetCurrentThreadId: (x) => x.c.thread.id * 4 + 0x1000, CaptureCallstack: nothing });
define("_TaskEventLogger", Object.fromEntries(["_LogScheduleTask", "_LogCancelTask", "_LogTaskCompleted", "_LogTaskExecutionCompleted", "_LogWorkItemStarted", "_LogWorkItemCompleted"].map((name) => [name, nothing])));
define("task_continuation_context", { ctor: (x) => { x.m.write(x.at, new Uint8Array(x.m.word * 2)); return x.at; } });
define("_ContextCallback", { _Capture: nothing, _Reset: nothing, _Assign: nothing, _IsCurrentOriginSTA: nothing });
define("_ExceptionHolder", { ReportUnhandledError: nothing });
define("details", {
  _ReportUnobservedException: nothing, _Release_chore: nothing,
  _Schedule_chore: (x) => { const { m } = x, at = x.n(0); return m.spawn(m.ptr(at + m.word), m.ptr(at + m.word * 2), "work") ? 0 : 0xffffffff; },
});

const consoleOwner = (index) => `console${index}`;
for (const index of [0, 1, 2]) define(consoleOwner(index), {
  ...classes.basic_streambuf,
  overflow: (x) => { const letter = x.d(0) & (x.size === 1 ? 255 : 0xffff); if (x.d(0) !== x.end) print(x.c, String.fromCharCode(letter), index); return x.d(0) === x.end ? 0 : letter; },
  xsputn: (x) => { const count = x.count(1); if (count > 0) print(x.c, textFrom(x, x.n(0), x.n(0) + Math.min(count, 65536) * x.size), index); return x.long(count); },
  underflow: (x) => { const { m } = x; if (index || (m.state.inputs ?? 0) > 20) return x.end; m.state.inputs = (m.state.inputs ?? 0) + 1; const at = (m.state.consoleInput ??= m.alloc(16)); store(m, at, x.size, 10); buffer(x).setRead(at, at, at + x.size); return 10; },
});
const CONSOLE = { cin: [0, "D"], cout: [1, "D"], cerr: [2, "D"], clog: [2, "D"], wcin: [0, "_W"], wcout: [1, "_W"], wcerr: [2, "_W"], wclog: [2, "_W"] };
const consoleStream = (m, name, place) => {
  const all = (m.state.consoles ??= new Map());
  if (all.has(name)) return all.get(name);
  const [index, char] = CONSOLE[name], size = charSize(char), at = place ?? m.alloc(160), sb = m.alloc(128), owner = index ? "basic_ostream" : "basic_istream", x = { m, char, size, end: size === 1 ? 0xffffffff : 0xffff, at, whole: 1 };
  all.set(name, at);
  m.putPtr(sb, tableOf(m, consoleOwner(index), char, BUFFER_TABLE)); buffer(x, sb).connect(); m.putPtr(buffer(x, sb).place(13), localeCell(m, mainLocale(m)));
  const ios = startStream(x, owner, spots(m)[owner]);
  startIos(x, ios, sb);
  if (index === 2 && !name.endsWith("log")) m.put32(ios + fields(m).flags, 0x203);
  if (!index) m.putPtr(ios + fields(m).tie, consoleStream(m, name === "cin" ? "cout" : "wcout"));
  return at;
};
const dataNames = new Map();
const dataOf = (name) => { if (!dataNames.has(name)) { const found = name[0] === "?" ? readMangled(name) : null; dataNames.set(name, found?.data && ["std"].includes(found.scope.at(-1)) ? found : null); } return dataNames.get(name); };
export const isStreamData = (name) => Boolean(dataOf(name));
export function fillStreamData(m, name, at) {
  const { method, owner, place, given } = dataOf(name), char = typeof given[0] === "string" ? given[0] : "D";
  if (CONSOLE[method]) return consoleStream(m, method, m.state.consoles?.has(method) ? undefined : at);
  if (/^_Ptr_/.test(method) && CONSOLE[method.slice(5)]) m.putPtr(at, consoleStream(m, method.slice(5)));
  if (method === "id") return facetOf(m, place, owner, char).cell;
  if (method === "_Id_cnt") return idCounter(m);
  if (method === "_BADOFF") m.put64(at, 0xffffffffffffffffn);
  if (method === "vtable") return tableOf(m, owner, char, owner === "basic_streambuf" ? BUFFER_TABLE : /ios/.test(owner) ? ["dtor()"] : [...FACET_START, ...(FACET_TABLES[owner]?.(char) ?? [])]);
  return at;
}
