import { APIS } from "./api.js";

const MOST_STEPS = 500;
const WORTH = 4096n;
const ENDLESS = 1n << 64n;
const NAMES = { true: ["RAX", "RCX", "RDX", "RBX", "RSP", "RBP", "RSI", "RDI", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15"], false: ["EAX", "ECX", "EDX", "EBX", "ESP", "EBP", "ESI", "EDI"] };
const mask = (size) => (1n << BigInt(size * 8)) - 1n;
const signedOf = (value, size) => BigInt.asIntN(size * 8, value);

class Unsuitable extends Error {}
const refuse = (why) => { throw new Unsuitable(why); };

class Walker {
  constructor(m) {
    this.m = m;
    this.is64 = m.is64;
    this.names = NAMES[m.is64];
    this.word = m.word;
    this.registers = this.names.map((name) => m.regBig(name) & mask(m.word));
    this.ip = m.reg(m.ip);
    this.units = new Map();
    this.cells = new Map();
    this.odd = [];
    this.code = [];
    this.loaded = [];
    const flags = m.reg(m.is64 ? "RFLAGS" : "EFLAGS");
    this.flags = { c: Boolean(flags & 1), z: Boolean(flags & 0x40), s: Boolean(flags & 0x80), o: Boolean(flags & 0x800) };
    this.values = [];
    this.blocks = 0;
  }

  note(value, size, fixed = false) { this.values.push({ value, size, fixed }); return value; }

  allowed(address, size) {
    const { m } = this, first = address - (address % 4096), last = address + size - 1;
    if (first !== last - (last % 4096)) refuse("page border");
    const region = m.region(address);
    if (!region || last >= region.end || region.kind === "module" || m.guarded?.has(first) || m.shut?.has(first)) refuse("memory");
  }
  load(address, size) {
    this.note(BigInt(address), 8, true);
    this.loaded.push([address, address + size]);
    const unit = this.units.get(address);
    if (unit?.size === size) return this.note(unit.value, size);
    this.allowed(address, size);
    const bytes = this.m.tryRead(address, size).slice();
    if (bytes.length !== size) refuse("memory");
    let value = 0n;
    for (let i = size - 1; i >= 0; i--) {
      const owner = this.cells.get(address + i);
      if (owner !== undefined) { this.odd.push(owner); const { value: whole } = this.units.get(owner); bytes[i] = Number((whole >> BigInt((address + i - owner) * 8)) & 255n); }
      value = (value << 8n) | BigInt(bytes[i]);
    }
    return this.note(value, size, this.odd.length > 0);
  }
  store(address, size, value) {
    this.values.push({ value: BigInt(address), size: 8, fixed: true, store: { address, size, value: value & mask(size) } });
    this.allowed(address, size);
    for (let i = 0; i < size; i++) { const owner = this.cells.get(address + i); if (owner !== undefined && (owner !== address || this.units.get(owner).size !== size)) refuse("mixed sizes"); }
    for (let i = 0; i < size; i++) this.cells.set(address + i, address);
    this.units.set(address, { size, value: this.note(value & mask(size), size) });
  }

  get(index, size) {
    if (size === 1 && !this.rex && index >= 4) return this.note((this.registers[index - 4] >> 8n) & 255n, 1);
    return this.note(this.registers[index] & mask(size), size);
  }
  set(index, size, value) {
    this.note(value & mask(size), size);
    if (size === 1 && !this.rex && index >= 4) {
      const whole = this.registers[index - 4];
      this.note(whole & 255n, 1, true); this.note(whole >> 16n, 8, true);
      this.registers[index - 4] = (whole & ~0xff00n) | ((value & 255n) << 8n);
      return;
    }
    if (size >= 4) { this.registers[index] = value & mask(size); return; }
    const whole = this.registers[index], keep = mask(this.word) ^ mask(size);
    this.note(whole >> BigInt(size * 8), 8, true);
    this.registers[index] = (whole & keep) | (value & mask(size));
  }

  byte() { return this.bytes[this.at++] ?? refuse("code"); }
  number(size) { let value = 0n; for (let i = 0; i < size; i++) value |= BigInt(this.byte()) << BigInt(i * 8); return BigInt.asIntN(size * 8, value); }

  modrm(size, after = 0) {
    const all = this.byte(), kind = all >> 6, low = all & 7;
    this.field = ((all >> 3) & 7) | (this.rex & 4 ? 8 : 0);
    this.digit = (all >> 3) & 7;
    if (kind === 3) { this.place = { index: low | (this.rex & 1 ? 8 : 0), size }; return this.place; }
    let base = 0n, address = 0n;
    if (low === 4) {
      const sib = this.byte(), index = ((sib >> 3) & 7) | (this.rex & 2 ? 8 : 0), root = (sib & 7) | (this.rex & 1 ? 8 : 0);
      if (index !== 4) address += this.note(this.registers[index], this.word) << BigInt(sib >> 6);
      if ((sib & 7) === 5 && kind === 0) base = this.number(4); else base = this.note(this.registers[root], this.word);
    } else if (low === 5 && kind === 0) {
      base = this.number(4);
      if (this.is64) base += BigInt(this.start + this.at + after);
    } else base = this.note(this.registers[low | (this.rex & 1 ? 8 : 0)], this.word);
    address += base;
    if (kind === 1) address += this.number(1);
    if (kind === 2) address += this.number(4);
    address &= mask(this.word);
    this.place = { address, size };
    return this.place;
  }
  target(place) { return Number(place.address) + (this.segment ? this.m.current.teb : 0); }
  read(place) { return place.index === undefined ? this.load(this.target(place), place.size) : this.get(place.index, place.size); }
  write(place, value) { if (place.index === undefined) this.store(this.target(place), place.size, value); else this.set(place.index, place.size, value); }

  push(value) { const at = this.registers[4] - BigInt(this.word); this.set(4, this.word, at); this.store(Number(at), this.word, value); }
  pop() { const at = this.registers[4], value = this.load(Number(at), this.word); this.set(4, this.word, at + BigInt(this.word)); return value; }

  arithmetic(kind, a, b, size) {
    const all = mask(size);
    if (kind === 0 || kind === 5 || kind === 7) {
      const result = this.note((kind === 0 ? a + b : a - b) & all, size);
      this.values.push(kind === 0 ? { sum: [a, b, result], size } : { order: [a, b], size });
      const [x, y, z] = [signedOf(a, size), signedOf(b, size), signedOf(result, size)];
      this.flags = { z: result === 0n, s: z < 0n, c: kind === 0 ? a + b > all : a < b, o: (kind === 0 ? x + y : x - y) !== z };
      return result;
    }
    this.note(a, size, true); this.note(b, size, true);
    const carry = kind === 2 || kind === 3 ? (this.known().c ? 1n : 0n) : 0n;
    const result = (kind === 1 ? a | b : kind === 4 ? a & b : kind === 6 ? a ^ b : kind === 2 ? a + b + carry : a - b - carry) & all, z = signedOf(result, size);
    this.flags = { z: result === 0n, s: z < 0n, c: kind === 2 ? a + b + carry > all : kind === 3 ? a < b + carry : false, o: kind === 2 ? signedOf(a, size) + signedOf(b, size) + carry !== z : kind === 3 ? signedOf(a, size) - signedOf(b, size) - carry !== z : false };
    return result;
  }
  known() { return this.flags ?? refuse("flags from before"); }
  holds(code) {
    const f = this.known(), kind = code >> 1;
    if (kind === 5) refuse("parity");
    if ((kind === 1 || kind === 3) && f.c === undefined) refuse("carry");
    const yes = [f.o, f.c, f.z, f.c || f.z, f.s, false, f.s !== f.o, f.z || f.s !== f.o][kind];
    return code & 1 ? !yes : yes;
  }
  step(up, value, size) {
    const before = this.flags, result = this.arithmetic(up ? 0 : 5, value, 1n, size);
    this.flags.c = before?.c;
    return result;
  }
  go(address) { this.next = Number(address & mask(this.word)); this.blocks++; }

  call(address) {
    const name = this.m.stubs.get(address), api = APIS[name], handler = api?.[1], { word } = this;
    if (!handler || (handler.steady === undefined && !handler.needsDevice)) refuse("function");
    const back = this.note(this.pop(), word, true), first = handler.needsDevice ? this.is64 ? this.get(1, 8) : this.load(Number(this.registers[4]), 4) : 1n;
    this.note(first, word, true);
    if (first && handler.steady === undefined) refuse("function");
    if (!first) this.store(this.m.lastErrorPlace(), 4, 6n);
    const value = first ? handler.steady : 0;
    this.set(0, word, BigInt(typeof value === "number" ? Math.trunc(value) : value) & mask(word));
    if (!this.is64 && api[2] !== "c") this.set(4, word, this.registers[4] + BigInt(api[0] * 4));
    this.go(back);
  }

  one() {
    this.start = this.ip;
    if (this.m.isStub(this.start)) { this.at = 0; this.next = 0; this.call(this.start); return; }
    this.bytes = this.m.tryRead(this.start, 16);
    if (!this.bytes.length) refuse("code");
    this.at = 0; this.rex = 0; this.segment = false; this.next = 0;
    let wide = false, op = this.byte();
    for (;; op = this.byte()) {
      if (op === 0x66) wide = true; else if (op === (this.is64 ? 0x65 : 0x64)) this.segment = true; else break;
    }
    if (this.is64 && op >= 0x40 && op < 0x50) { this.rex = op; op = this.byte(); }
    const { word } = this, size = this.rex & 8 ? 8 : wide ? 2 : 4, extra = this.rex & 1 ? 8 : 0;
    const sized = (code) => (code & 1 ? size : 1), some = (n) => { const away = this.number(n); return BigInt(this.start + this.at) + away; };
    if (op === 0x90 && !extra) return;
    if (op < 0x40 && (op & 7) < 6) {
      const kind = (op >> 3) & 7, bits = sized(op);
      if ((op & 7) < 4) {
        const place = this.modrm(bits), own = { index: this.field, size: bits }, [to, from] = op & 2 ? [own, place] : [place, own];
        if ((kind === 6 || kind === 5) && place.index === this.field && bits >= 4) { this.set(this.field, bits, 0n); this.flags = { z: true, s: false, c: false, o: false }; return; }
        const result = this.arithmetic(kind, this.read(to), this.read(from), bits);
        if (kind !== 7) this.write(to, result);
        return;
      }
      const result = this.arithmetic(kind, this.get(0, bits), this.number(bits === 8 ? 4 : bits) & mask(bits), bits);
      if (kind !== 7) this.set(0, bits, result);
      return;
    }
    if (!this.is64 && op >= 0x40 && op < 0x50) { this.set(op & 7, size, this.step(op < 0x48, this.get(op & 7, size), size)); return; }
    if (op >= 0x50 && op < 0x58) { this.push(this.get((op & 7) | extra, word)); return; }
    if (op >= 0x58 && op < 0x60) { const value = this.pop(); this.set((op & 7) | extra, word, value); return; }
    if (op === 0x68 || op === 0x6a) { this.push(this.number(op === 0x68 ? 4 : 1) & mask(word)); return; }
    if (op === 0x63 && this.is64) { const place = this.modrm(4), value = this.read(place); this.values.push({ sign: value, size: 4 }); this.set(this.field, size, signedOf(value, 4)); return; }
    if (op >= 0x70 && op < 0x80) { const to = some(1); if (this.holds(op & 15)) this.go(to); else this.blocks++; return; }
    if (op === 0x80 || op === 0x81 || op === 0x83) {
      const bits = sized(op), small = op === 0x81 ? Math.min(bits, 4) : 1, place = this.modrm(bits, small), { digit } = this;
      const a = this.read(place), result = this.arithmetic(digit, a, this.number(small) & mask(bits), bits);
      if (digit !== 7) this.write(place, result);
      return;
    }
    if (op === 0x84 || op === 0x85) {
      const bits = sized(op), place = this.modrm(bits), a = this.read(place), b = this.get(this.field, bits);
      if (place.index === this.field) { this.arithmetic(7, a, 0n, bits); return; }
      this.arithmetic(4, a, b, bits); return;
    }
    if (op === 0xa8 || op === 0xa9) { const bits = sized(op); this.arithmetic(4, this.get(0, bits), this.number(Math.min(bits, 4)) & mask(bits), bits); return; }
    if (op === 0x88 || op === 0x89) { const place = this.modrm(sized(op)); this.write(place, this.get(this.field, place.size)); return; }
    if (op === 0x8a || op === 0x8b) { const place = this.modrm(sized(op)); this.set(this.field, place.size, this.read(place)); return; }
    if (op === 0x8d) { const place = this.modrm(size); if (place.index !== undefined) refuse("lea"); this.set(this.field, size, place.address); return; }
    if ((op === 0xa1 || op === 0xa3) && !this.is64) { const place = { address: this.number(4) & mask(4), size }; if (op === 0xa1) this.set(0, size, this.read(place)); else this.write(place, this.get(0, size)); return; }
    if (op >= 0xb0 && op < 0xb8) { this.set((op & 7) | extra, 1, this.number(1)); return; }
    if (op >= 0xb8 && op < 0xc0) { this.set((op & 7) | extra, size, this.number(size)); return; }
    if (op === 0xc6 || op === 0xc7) { const bits = sized(op), small = Math.min(bits, 4), place = this.modrm(bits, small); if (this.digit) refuse("code"); this.write(place, this.number(small)); return; }
    if (op === 0xc3) { this.go(this.note(this.pop(), word, true)); return; }
    if (op === 0xc2) { const more = this.number(2) & 0xffffn, to = this.note(this.pop(), word, true); this.set(4, word, this.registers[4] + more); this.go(to); return; }
    if (op === 0xe8) { const to = some(4); this.push(BigInt(this.start + this.at)); this.go(to); return; }
    if (op === 0xe9 || op === 0xeb) { this.go(some(op === 0xe9 ? 4 : 1)); return; }
    if (op === 0xfe || op === 0xff) {
      const bits = op === 0xfe ? 1 : size, place = this.modrm(bits), { digit } = this;
      if (digit < 2) { this.write(place, this.step(digit === 0, this.read(place), bits)); return; }
      if (op === 0xfe || digit === 3 || digit === 5 || digit === 7) refuse("code");
      place.size = word;
      const value = this.read(place);
      if (digit === 6) { this.push(value); return; }
      this.note(value, word, true);
      if (digit === 2) this.push(BigInt(this.start + this.at));
      this.go(value); return;
    }
    if (op === 0x0f) {
      const second = this.byte();
      if (second === 0x1f) { this.modrm(size); return; }
      if (second >= 0x80 && second < 0x90) { const to = some(4); if (this.holds(second & 15)) this.go(to); else this.blocks++; return; }
      if (second >= 0x90 && second < 0xa0) { const place = this.modrm(1); this.write(place, this.holds(second & 15) ? 1n : 0n); return; }
      if (second === 0xb6 || second === 0xb7) { const place = this.modrm(second === 0xb6 ? 1 : 2); this.set(this.field, size, this.read(place)); return; }
      if (second === 0xbe || second === 0xbf) { const place = this.modrm(second === 0xbe ? 1 : 2), value = this.read(place); this.values.push({ sign: value, size: place.size }); this.set(this.field, size, signedOf(value, place.size)); return; }
    }
    refuse(`code ${op.toString(16)}`);
  }

  round() {
    const home = this.ip;
    this.values = []; this.blocks = 0; this.path = [];
    for (let steps = 0; steps < MOST_STEPS; steps++) {
      this.one();
      this.path.push(this.start);
      this.code.push([this.start, this.start + this.at]);
      this.ip = this.next || this.start + this.at;
      if (this.ip === home) return { path: this.path, values: this.values, registers: [...this.registers], units: new Map([...this.units].map(([at, unit]) => [at, { ...unit }])), blocks: this.blocks };
    }
    return refuse("no loop");
  }
}

const roomFor = (value, step, size) => (step > 0n ? (mask(size) - value) / step : value / -step);
const sameSign = (value, step, size) => {
  const half = 1n << BigInt(size * 8 - 1);
  if (value < half) return step > 0n ? (half - 1n - value) / step : value / -step;
  return step > 0n ? (mask(size) - value) / step : (value - half) / -step;
};
const beforeZero = (value, step) => {
  if (!step) return null;
  if (!value) return 0n;
  if (value > 0n === step > 0n) return null;
  const distance = value < 0n ? -value : value, stride = step < 0n ? -step : step;
  return (distance + stride - 1n) / stride - 1n;
};

const isMoving = (start, before, now) => {
  const all = [start.store, before.store, now.store];
  return all.every((one) => one && one.size === now.store.size && one.value === now.store.value) && now.store.address - before.store.address === now.store.size;
};

function roundsLeft(first, second, third, moving) {
  if (first.path.length !== third.path.length || second.path.length !== third.path.length || third.path.some((at, i) => at !== first.path[i] || at !== second.path[i])) refuse("path");
  if (first.values.length !== third.values.length || second.values.length !== third.values.length) refuse("values");
  let rounds = ENDLESS;
  const limit = (n) => { if (n !== null && n < rounds) rounds = n; };
  const strideOf = (a, b, c) => { const step = c - b; if (b - a !== step) refuse("not steady"); return step; };
  third.values.forEach((now, i) => {
    const before = second.values[i], start = first.values[i];
    if (now.value !== undefined) {
      if (before.value === undefined || start.value === undefined) refuse("values");
      const step = strideOf(start.value, before.value, now.value);
      if (!step) return;
      if (isMoving(start, before, now)) { moving.push({ ...now.store, seen: [start, before, now].map((one) => one.store.address) }); return; }
      if (now.fixed || before.fixed || start.fixed) refuse("not linear");
      limit(roomFor(now.value, step, now.size));
      return;
    }
    if (now.sign !== undefined) { const step = strideOf(start.sign, before.sign, now.sign); if (step) limit(sameSign(now.sign, step, now.size)); return; }
    const all = now.order ?? now.sum, steps = all.map((value, n) => strideOf((start.order ?? start.sum)[n], (before.order ?? before.sum)[n], value));
    all.forEach((value, n) => { if (steps[n]) limit(sameSign(value, steps[n], now.size)); });
    if (now.order) {
      limit(beforeZero(all[0] - all[1], steps[0] - steps[1]));
      const gap = (all[0] - all[1]) & mask(now.size);
      if (steps[0] !== steps[1]) limit(sameSign(gap, steps[0] - steps[1], now.size));
    } else limit(beforeZero(all[2], steps[2]));
  });
  return rounds;
}

const bytesOf = (value, size) => Uint8Array.from({ length: size }, (_, i) => Number((value >> BigInt(i * 8)) & 255n));

function fillRounds(m, walker, third, moving, left) {
  if (walker.odd.length) refuse("mixed sizes");
  const passed = new Set(moving.flatMap(({ seen }) => seen));
  if (passed.size !== moving.length * 3) refuse("overlap");
  const busy = [...walker.code, ...walker.loaded, ...[...third.units].filter(([at]) => !passed.has(at)).map(([at, { size }]) => [at, at + size])];
  let rounds = Math.min(left, 2 ** 32);
  for (const { address, size } of moving) {
    const next = address + size;
    for (const [from, to] of busy) if (to > next) rounds = Math.min(rounds, Math.max(0, Math.floor((from - next) / size)));
    rounds = Math.min(rounds, Math.floor(openRoom(m, next, rounds * size) / size));
  }
  for (const one of moving) for (const other of moving) if (one !== other && other.address + other.size > one.seen[0] - one.size) rounds = Math.min(rounds, Math.max(0, Math.floor((other.seen[0] - other.size - one.address - one.size) / one.size)));
  return Math.max(0, rounds - 2);
}

export function skipRounds(m, most = Infinity) {
  const walker = new Walker(m);
  try {
    const home = walker.ip;
    walker.round();
    const [first, second, third] = [walker.round(), walker.round(), walker.round()];
    const moving = [], left = roundsLeft(first, second, third, moving);
    if (left === ENDLESS) return 0;
    const room = Math.min(most / third.blocks, 2 ** 40, moving.length ? fillRounds(m, walker, third, moving, Number(left)) : Infinity), rounds = left - 2n < BigInt(Math.floor(room)) ? left - 2n : BigInt(Math.floor(room));
    if (rounds < WORTH) return 0;
    for (const at of walker.odd) if (third.units.get(at)?.value !== second.units.get(at)?.value) return 0;
    for (const [at, { size }] of third.units) if (walker.code.some(([from, to]) => at < to && at + size > from)) return 0;
    const last = third.registers.map((value, i) => {
      const step = value - second.registers[i];
      if (second.registers[i] - first.registers[i] !== step) refuse("not steady");
      const result = value + step * rounds;
      if (result < 0n || result > mask(m.word)) refuse("register");
      return result;
    });
    const passed = new Set(moving.flatMap(({ seen }) => seen));
    const cells = [...third.units].map(([at, { size, value }]) => {
      if (passed.has(at)) return { at, bytes: bytesOf(value, size) };
      const before = second.units.get(at), start = first.units.get(at);
      if (!before || !start || value - before.value !== before.value - start.value) refuse("not steady");
      const result = value + (value - before.value) * rounds;
      if (result < 0n || result > mask(size)) refuse("memory");
      return { at, bytes: bytesOf(result, size) };
    });
    for (const { at, bytes } of cells) m.write(at, bytes);
    for (const { address, size, value } of moving) fillMemory(m, address + size, Number(rounds) * size, bytesOf(value, size));
    walker.names.forEach((name, i) => { m.setReg(name, last[i]); });
    m.setReg(m.ip, home);
    return { rounds: Number(rounds) + 4, blocks: third.blocks, steps: third.path.length };
  } catch (error) {
    if (error instanceof Unsuitable) { m.refusedLoops = error.message; return 0; }
    throw error;
  }
}

const FILL_WORTH = 4096, DIRECTION = 0x400, FIXED = new Set(["module", "process"]);
function stringStep(m) {
  const code = m.tryRead(m.reg(m.ip), 4);
  let at = 0, size = 4, repeats = false;
  for (;; at++) { if (code[at] === 0xf3) repeats = true; else if (code[at] === 0x66) size = 2; else break; }
  if (!repeats) return null;
  if (m.is64 && code[at] >= 0x40 && code[at] < 0x50) { if (code[at] & 8) size = 8; at++; }
  const copies = code[at] === 0xa4 || code[at] === 0xa5;
  if (!copies && code[at] !== 0xaa && code[at] !== 0xab) return null;
  return { size: code[at] & 1 ? size : 1, copies };
}
function openRoom(m, address, total) {
  const region = m.region(address);
  if (!region || FIXED.has(region.kind)) return 0;
  let room = Math.min(total, region.end - address);
  for (const pages of [m.guarded, m.shut]) for (const page of pages ?? []) if (page + 4096 > address && page < address + room) room = Math.max(0, page - address);
  return room;
}
function fillMemory(m, to, total, pattern) {
  const region = m.region(to), size = pattern.length;
  if (region.code) { m.write(to, Uint8Array.from({ length: total }, (_, i) => pattern[i % size])); return; }
  const heap = m.uc.HEAPU8, host = region.host + to - region.start;
  if (pattern.every((value) => value === pattern[0])) { heap.fill(pattern[0], host, host + total); return; }
  heap.set(pattern, host);
  for (let ready = size; ready < total; ready *= 2) heap.copyWithin(host + ready, host, host + Math.min(ready, total - ready));
}
export function finishString(m) {
  const step = stringStep(m);
  if (!step || m.reg(m.is64 ? "RFLAGS" : "EFLAGS") & DIRECTION) return 0;
  const { size, copies } = step, [counter, target, source] = m.is64 ? ["RCX", "RDI", "RSI"] : ["ECX", "EDI", "ESI"], count = m.reg(counter), to = m.reg(target), from = m.reg(source), here = m.reg(m.ip);
  if (!(count > FILL_WORTH) || !(to > 0) || (copies && !(from > 0))) return 0;
  const total = (count - 1) * size;
  if ((here + 16 > to && here < to + total) || (copies && to > from && to < from + total)) return 0;
  const pattern = copies ? null : new Uint8Array(new BigUint64Array([m.regBig(m.is64 ? "RAX" : "EAX")]).buffer).slice(0, size);
  let done = 0;
  while (done < total) {
    let room = openRoom(m, to + done, Math.min(total - done, 0x1000000));
    if (copies) room = Math.min(room, openRoom(m, from + done, room));
    room -= room % size;
    if (!room) break;
    const region = m.region(to + done), heap = m.uc.HEAPU8, host = region.host + to + done - region.start;
    if (!copies) fillMemory(m, to + done, room, pattern);
    else if (region.code) m.write(to + done, m.read(from + done, room));
    else { const other = m.region(from + done), start = other.host + from + done - other.start; heap.copyWithin(host, start, start + room); }
    done += room;
  }
  if (!done) return 0;
  m.setReg(counter, count - done / size);
  m.setReg(target, to + done);
  if (copies) m.setReg(source, from + done);
  return done / size;
}
