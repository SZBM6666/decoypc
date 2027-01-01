import assert from "node:assert/strict";
import { test } from "node:test";
import { openUnicorn } from "../sandbox/machine.js";
import startUnicorn from "../vendor/unicorn.js";

const ROOM = 65536;
function dice(seed) {
  const next = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed >>> 8) / 16777216 * n); };
  return { next, pick: (list) => list[next(list.length)], bytes: (n) => Array.from({ length: n }, () => next(256)) };
}

class Side {
  constructor(uc, bits) {
    Object.assign(this, { uc, bits });
    this.engine = new uc.Unicorn(uc.ARCH_X86, bits === 64 ? uc.MODE_64 : uc.MODE_32);
    this.handle = uc.getValue(this.engine.handle_ptr, "*");
    this.scratch = uc._malloc(ROOM);
    [this.code, this.data] = bits === 64 ? [0x140000000n, 0x5000000000n] : [0x400000n, 0x500000n];
    [this.codeHost, this.dataHost] = [this.code, this.data].map((address) => { const host = (uc._malloc(ROOM + 4096) + 4095) & ~4095; uc.HEAPU8.fill(0, host, host + ROOM); assert.equal(uc._uc_mem_map_ptr(this.handle, address, BigInt(ROOM), 7, host), 0); return host; });
    const names = bits === 64 ? "RAX RCX RDX RBX RSP RBP RSI RDI R8 R9 R10 R11 R12 R13 R14 R15 RFLAGS RIP" : "EAX ECX EDX EBX ESP EBP ESI EDI EFLAGS EIP";
    this.registers = names.split(" ").map((name) => uc["X86_REG_" + name]);
    this.vectors = Array.from({ length: 8 }, (_, i) => uc["X86_REG_XMM" + i]);
    this.hook(uc.HOOK_BLOCK, () => { if (--this.left < 0) uc._uc_emu_stop(this.handle); }, "vijii");
    this.hook(uc.HOOK_MEM_INVALID, () => 0, "iiijiji");
    this.hook(uc.HOOK_INTR, () => uc._uc_emu_stop(this.handle), "viii");
  }
  hook(type, callback, signature) {
    const { uc } = this;
    uc.ccall("uc_hook_add", "number", ["pointer", "pointer", "number", "pointer", "pointer", "number", "number", "pointer"], [this.handle, uc._malloc(4), type, uc.addFunction(callback, signature), 0, 1n, 0n, uc._malloc(8)]);
  }
  set(id, bytes) { this.uc.HEAPU8.set(bytes, this.scratch); this.uc._uc_reg_write(this.handle, id, this.scratch); }
  get(id, size) { this.uc._uc_reg_read(this.handle, id, this.scratch); return Buffer.from(this.uc.HEAPU8.slice(this.scratch, this.scratch + size)).toString("hex"); }
  load(code, changed) {
    if (changed && this.uc.translator?.write(this.code, code)) return;
    this.uc._uc_mem_unmap(this.handle, this.code, BigInt(ROOM));
    this.uc._uc_mem_map_ptr(this.handle, this.code, BigInt(ROOM), 7, this.codeHost);
    this.uc.HEAPU8.set(code, this.codeHost);
  }
  run(size, values, vectors) {
    this.registers.slice(0, -2).forEach((id, i) => this.set(id, values[i]));
    this.set(this.registers.at(-2), [2, 2, 0, 0, 0, 0, 0, 0]);
    this.vectors.forEach((id, i) => this.set(id, vectors[i]));
    this.left = 400;
    const error = this.uc._uc_emu_start(this.handle, this.code, this.code + BigInt(size), 0n, 0);
    const { translator } = this.uc;
    if (translator) for (let i = 0; i < 16; i++) translator.work();
    const memory = Buffer.from(this.uc.HEAPU8.slice(this.dataHost, this.dataHost + ROOM)).toString("latin1") + Buffer.from(this.uc.HEAPU8.slice(this.codeHost, this.codeHost + ROOM)).toString("latin1");
    return { state: [error, ...this.registers.map((id) => this.get(id, this.bits / 8)), ...this.vectors.map((id) => this.get(id, 16))], memory };
  }
}

function instruction({ next, pick, bytes }, bits) {
  const wide = bits === 64 && next(2) ? [0x48] : [], small = pick([0, 1, 0x7f, 0x80, 0xff, next(256)]), register = pick([0, 1, 2]);
  const operand = (field = register) => (next(2) ? [0xc0 | field << 3 | pick([0, 1, 2])] : [0x80 | field << 3 | pick([3, 5, 6, 7]), next(256), next(16), 0, 0]);
  const wideOp = (...code) => [...(next(6) ? [] : [0x66]), ...wide, ...code, ...operand()];
  return pick([
    () => wideOp(next(8) << 3 | next(4)),
    () => [...wide, 0x83, ...operand(next(8)), small],
    () => [...wide, pick([0xc0, 0xc1]), ...operand(next(8)), small],
    () => wideOp(pick([0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x8b])),
    () => wideOp(0x0f, pick([0xaf, 0xa3, 0xab, 0xb0, 0xb1, 0xb6, 0xb7, 0xbc, 0xbd, 0xbe, 0xbf, 0xc0, 0xc1, 0x40 | next(16), 0x90 | next(16)])),
    () => [...wide, 0xf7, 0xc0 | pick([2, 3, 4, 5, 6, 7]) << 3 | 1],
    () => [pick([0x50, 0x51, 0x58, 0x5a, 0x98, 0x99, 0x9c, 0xf5, 0xf8, 0xf9])],
    () => [0x66, 0x0f, pick([0xef, 0xfe, 0xd4, 0xfc, 0x62, 0x6c, 0xf4, 0x74, 0xdb, 0xd5]), 0xc0 | next(64)],
    () => [pick([0xf3, 0x66]), 0x0f, pick([0x6f, 0x7f]), ...operand()],
    () => [0x0f, pick([0x57, 0x58, 0x59, 0x5c, 0x28, 0x14]), 0xc0 | next(64)],
  ])();
}

function program(random, bits) {
  const { next } = random, code = [], starts = [], jumps = [], own = [], changes = next(3) === 0;
  for (let count = 3 + next(6), i = 0; i < count; i++) {
    starts.push(code.length);
    for (let n = 1 + next(8); n; n--) {
      if (changes && next(6) === 0) { own.push(code.length); code.push(0xc6, 5, 0, 0, 0, 0, next(256)); } else code.push(...instruction(random, bits));
    }
    if (next(3)) { code.push(0x0f, 0x80 | next(16), 0, 0, 0, 0); jumps.push([code.length - 4, next(count)]); }
  }
  code.push(0xe9, 0, 0, 0, 0);
  jumps.push([code.length - 4, 0]);
  const bytes = Uint8Array.from([...code, 0x90, 0x90]), view = new DataView(bytes.buffer);
  for (const [at, to] of jumps) view.setInt32(at, starts[to] - at - 4, true);
  for (const at of own) { const to = next(code.length); view.setInt32(at + 2, bits === 64 ? to - at - 7 : 0x400000 + to, true); }
  return bytes;
}

for (const bits of [64, 32]) test(`translated code does exactly what the interpreter does (${bits} bit)`, async () => {
  const random = dice(bits), { next, bytes } = random;
  const pair = [new Side(await openUnicorn(startUnicorn, { translate: false }), bits), new Side(await openUnicorn(startUnicorn, { threshold: 2, busy: 3 }), bits)];
  for (let n = 0; n < 60; n++) {
    let code = program(random, bits);
    for (const side of pair) side.load(code);
    for (let turn = 0; turn < 4; turn++) {
      if (turn === 2) { code = code.slice(); code[next(code.length - 2)] ^= 1 + next(255); for (const side of pair) side.load(code, true); }
      const values = pair[0].registers.map((_, i) => { const value = Buffer.from(bytes(8)); if (i > 2 && i < 8) value.writeBigUInt64LE(pair[0].data + BigInt(0x4000 + i * 0x800)); return value.subarray(0, bits / 8); });
      const vectors = pair[0].vectors.map(() => bytes(16)), [wanted, got] = pair.map((side) => side.run(code.length - 2, values, vectors));
      if (/\x0f\x31|\x0f\x01\xf9|\x0f\xc7[\xf0-\xff]|\x0f\xae/.test(wanted.memory.slice(ROOM))) { for (const side of pair) side.uc.HEAPU8.fill(0, side.dataHost, side.dataHost + ROOM); break; }
      assert.deepEqual(got.state, wanted.state, `program ${n}, turn ${turn}: ${Buffer.from(code).toString("hex")}`);
      assert.ok(got.memory === wanted.memory, `memory after program ${n}, turn ${turn}`);
    }
  }
  assert.ok(pair[1].uc.translator.made > 200 && pair[1].uc.translator.regions > 20, JSON.stringify([pair[1].uc.translator.made, pair[1].uc.translator.regions]));
});
