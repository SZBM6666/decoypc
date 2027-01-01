import { Reader } from "./dotnet-metadata.js";
import { I4, I8, N, O, R8, REF, VOID, VT, Arr, Box, Fn, Ref, Val } from "./dotnet-types.js";
import { Halt } from "./shells.js";

export const OP = Object.fromEntries("NOP MOV COPY ADD SUB MUL AND OR XOR SHL SHR SHRU ADDL SUBL MULL ANDL ORL XORL ADDD SUBD MULD DIVD FN2 FN1 CEQ CLT CGT CLTU BR BT BF BNULL BSOME BEQ BNE BLT BLE BGT BGE BLTU BLEU BGTU BGEU TICK TOI1 TOU1 TOI2 TOU2 LDFLD STFLD LDFLDR STFLDR LDSF STSF CCTOR LDEL LDELV STEL LDLEN LDIND STIND LDLOCA LDFLDA CALL CALLV NEWOBJ RET THROW RETHROW LEAVE ENDFINALLY ENDFILTER SWITCH GEN NOT NEG JUNK".split(" ").map((name, i) => [name, i]));
const SIZES = new Uint8Array(256), WIDE = new Uint8Array(256);
for (const [from, to, size] of [[0x0e, 0x13, 1], [0x1f, 0x1f, 1], [0x20, 0x20, 4], [0x21, 0x21, 8], [0x22, 0x22, 4], [0x23, 0x23, 8], [0x27, 0x29, 4], [0x2b, 0x37, 1], [0x38, 0x44, 4], [0x6f, 0x75, 4], [0x79, 0x79, 4], [0x7b, 0x81, 4], [0x8c, 0x8d, 4], [0x8f, 0x8f, 4], [0xa3, 0xa5, 4], [0xc2, 0xc2, 4], [0xc6, 0xc6, 4], [0xd0, 0xd0, 4], [0xdd, 0xdd, 4], [0xde, 0xde, 1]]) SIZES.fill(size, from, to + 1);
for (const [from, to, size] of [[6, 7, 4], [9, 14, 2], [18, 18, 1], [21, 22, 4], [25, 25, 1], [28, 28, 4]]) WIDE.fill(size, from, to + 1);

const LOWS = { 2: [0, 255], 3: [0, 65535], 4: [-128, 127], 5: [0, 255], 6: [-32768, 32767], 7: [0, 65535] };
const NARROW = { 2: OP.TOU1, 3: OP.TOU2, 4: OP.TOI1, 5: OP.TOU1, 6: OP.TOI2, 7: OP.TOU2 };
const LARGEST = 1 << 20;

const big = (v) => (typeof v === "bigint" ? v : BigInt(Math.trunc(Number(v)) || 0));
export const signed = (v) => BigInt.asIntN(64, v), plain = (v) => BigInt.asUintN(64, v);
const RANGES = { 4: [-128, 127], 5: [0, 255], 6: [-32768, 32767], 7: [0, 65535], 8: [-2147483648, 2147483647], 9: [0, 4294967295], 10: [-(2n ** 63n), 2n ** 63n - 1n], 11: [0n, 2n ** 64n - 1n] };

export class Compiler {
  constructor(vm) { this.vm = vm; this.types = vm.types; this.small = vm.types.basic(8); this.long = vm.types.basic(10); this.real = vm.types.basic(13); this.native = vm.types.basic(24); this.object = vm.types.basic(28); this.string = vm.types.basic(14); }

  compile(m) {
    const body = m.body ?? m.mod.md.body(m.row.rva);
    if (!body || body.size > LARGEST) throw new Halt("crash", `The code of ${m.called} cannot be read`);
    return new Job(this, m, body).work();
  }
}

class Job {
  constructor(c, m, body) {
    Object.assign(this, { c, vm: c.vm, types: c.types, m, mod: m.mod, body, targs: m.t.args, margs: m.margs, out: [], refs: [], constants: new Map(), constantList: [], stack: [], last: -1 });
    this.il = body.bytes ?? m.mod.md.image.subarray(body.code, body.code + body.size);
    this.view = new DataView(this.il.buffer, this.il.byteOffset, this.il.byteLength);
    this.refAt = new Map();
  }

  leaders() {
    const { il, view, body } = this, marks = new Uint8Array(il.length + 1), seen = new Uint8Array(il.length + 1), work = [0], add = (at, from) => { if (at < 0 || at >= il.length) return; marks[at] |= at <= from ? 3 : 1; work.push(at); };
    for (const clause of body.clauses) { marks[clause.handler] |= 1; work.push(clause.handler); if (clause.flags === 1) { marks[clause.token] |= 1; work.push(clause.token); } }
    this.taken = new Set();
    while (work.length) {
      let at = work.pop();
      while (at < il.length && !seen[at]) {
        seen[at] = 1;
        const from = at, op = il[at++];
        if (op === 0xfe) { const second = il[at++]; if (second === 13) this.taken.add(`l${view.getUint16(at, true)}`); else if (second === 10) this.taken.add(`a${view.getUint16(at, true)}`); at += WIDE[second]; if (second === 0x1a || second === 0x11) break; continue; }
        if (op === 0x45) { const count = view.getUint32(at, true), next = at + 4 + count * 4; for (let i = 0; i < count && at + 8 + i * 4 <= il.length; i++) add(next + view.getInt32(at + 4 + i * 4, true), from); at = next; marks[at] |= 1; continue; }
        if (op === 0x12) this.taken.add(`l${il[at]}`); else if (op === 0x0f) this.taken.add(`a${il[at]}`);
        if (op >= 0x2b && op <= 0x37) { add(at + 1 + view.getInt8(at), from); if (op === 0x2b) break; at += 1; marks[at] |= 1; continue; }
        if (op >= 0x38 && op <= 0x44) { add(at + 4 + view.getInt32(at, true), from); if (op === 0x38) break; at += 4; marks[at] |= 1; continue; }
        if (op === 0xdd) { add(at + 4 + view.getInt32(at, true), from); break; }
        if (op === 0xde) { add(at + 1 + view.getInt8(at), from); break; }
        if (op === 0x2a || op === 0x7a || op === 0xdc || op === 0x27) break;
        at += SIZES[op];
      }
    }
    return marks;
  }

  work() {
    const { m, body, types } = this, sig = m.sig;
    this.args = [...(sig.instance ? [m.t.value ? types.wrap(m.t, "ref") : m.t] : []), ...sig.params];
    this.locals = [];
    if (m.localTypes) this.locals = m.localTypes; else if (body.locals) { const row = m.mod.md.row(17, body.locals & 0xffffff); if (row) { const r = new Reader(m.mod.md.blob(row.signature), 1), count = r.number(); for (let i = 0; i < Math.min(count, 65535); i++) { const shape = r.type(); this.locals.push(m.mod.make(shape, this.targs, this.margs)); } } }
    this.base = this.args.length + this.locals.length;
    this.constantBase = this.base + Math.max(body.stack, 8) + 4;
    const marks = this.leaders(), places = new Int32Array(this.il.length + 1).fill(-1), states = new Map(), work = [], fixes = [];
    this.marks = marks;
    const reach = (at) => {
      if (at < 0 || at >= this.il.length) throw new Halt("crash", `The code of ${m.called} is damaged`);
      if (!states.has(at)) { states.set(at, this.stack.map((e) => (e.t.k === I4 ? this.c.small : e.t))); work.push(at); }
    };
    this.reach = reach;
    this.jump = (at) => { reach(at); fixes.push(this.out.length + 4); return at; };
    for (const clause of body.clauses) {
      const caught = clause.flags === 0 ? this.mod.type(clause.token, this.targs, this.margs) : this.c.object;
      clause.type = caught;
      if (clause.flags < 2) { states.set(clause.handler, [caught]); work.push(clause.handler); if (clause.flags === 1) { states.set(clause.token, [this.c.object]); work.push(clause.token); } } else { states.set(clause.handler, []); work.push(clause.handler); }
    }
    states.set(0, []); work.push(0);
    this.lines = [];
    while (work.length) {
      let at = work.pop();
      if (places[at] >= 0) continue;
      this.stack = states.get(at).map((t, i) => ({ r: this.base + i, t }));
      this.last = -1;
      for (;;) {
        if (at >= this.il.length) { this.emit(OP.JUNK); break; }
        if (marks[at]) {
          this.settle();
          if (places[at] >= 0) { this.out.push(OP.BR, 0, 0, 0, at); fixes.push(this.out.length - 1); break; }
          for (const e of this.stack) if (e.t.k === I4) e.t = this.c.small;
          states.set(at, this.stack.map((e) => e.t));
          this.last = -1;
        }
        places[at] = this.out.length;
        if (marks[at] & 2) this.emit(OP.TICK);
        this.lines.push(this.out.length, at);
        this.vm.tick();
        const next = this.one(at);
        if (next < 0) break;
        if (this.stack.length > this.constantBase - this.base) throw new Halt("crash", `The code of ${m.called} is damaged`);
        at = next;
      }
    }
    const code = Int32Array.from(this.out);
    for (const at of fixes) code[at] = places[code[at]];
    for (const table of this.switches ?? []) for (let i = 0; i < table.length; i++) table[i] = places[table[i]];
    const init = new Array(this.constantBase + this.constantList.length).fill(null), fresh = [];
    this.locals.forEach((t, i) => { if (t.k === VT) fresh.push([this.args.length + i, t]); else init[this.args.length + i] = types.zero(t); });
    this.constantList.forEach((v, i) => { init[this.constantBase + i] = v; });
    const clauses = body.clauses.map((c) => ({ flags: c.flags, start: c.start, end: c.end, handler: c.handler, last: c.last, type: c.type, entry: places[c.handler], filter: c.flags === 1 ? places[c.token] : -1 }));
    this.vm.compiled = (this.vm.compiled ?? 0) + this.il.length;
    return { code, refs: this.refs, init, fresh, clauses, slot: this.base, lines: this.lines, places, returns: sig.returns, arity: this.args.length };
  }

  emit(op, d = 0, a = 0, b = 0, x = 0) { this.last = -1; this.out.push(op, d, a, b, x); }
  value(op, t, a = 0, b = 0, x = 0) { const d = this.base + this.stack.length; this.out.push(op, d, a, b, x); this.last = this.out.length - 5; this.stack.push({ r: d, t }); return d; }
  ref(v) { let at = this.refAt.get(v); if (at === undefined) { at = this.refs.length; this.refs.push(v); this.refAt.set(v, at); } return at; }
  constant(v, t) {
    const key = typeof v === "object" ? v : `${typeof v}${Object.is(v, -0) ? "-0" : v}`;
    let at = this.constants.get(key);
    if (at === undefined) { at = this.constantList.length; this.constantList.push(v); this.constants.set(key, at); }
    this.stack.push({ r: this.constantBase + at, t, c: typeof v === "number" ? v : undefined, still: true });
  }
  pop() { const e = this.stack.pop(); if (!e) throw new Halt("crash", `The code of ${this.m.called} is damaged`); return e; }
  settle(only = -1) {
    this.stack.forEach((e, i) => { const home = this.base + i; if (e.r !== home && (only < 0 || e.r === only)) { this.out.push(OP.MOV, home, e.r, 0, 0); this.last = -1; this.stack[i] = { r: home, t: e.t }; } });
  }
  fresh() { return this.base + this.stack.length; }
  temp() { this.spare = ((this.spare ?? 0) + 1) & 3; return this.constantBase - 4 + this.spare; }

  narrow(e, t) {
    const code = t.enum ? t.under.code : t.code, own = e.t.enum ? e.t.under.code : e.t.code;
    if (t.k === I4 && NARROW[code] && own !== code) {
      if (e.c !== undefined && e.c >= LOWS[code][0] && e.c <= LOWS[code][1]) return e.r;
      if ((own === 5 || own === 2) && code !== 4 && code !== 2) return e.r;
      if (e.t.k !== I4) e = this.as(e, I4);
      const d = this.temp(); this.out.push(NARROW[code], d, e.r, 0, 0); this.last = -1; return d;
    }
    if (t.k === R8) { if (code === 12 && own !== 12) { const d = this.temp(); this.out.push(OP.FN1, d, e.r, 0, this.ref(e.t.k === R8 ? Math.fround : toReal)); this.last = -1; return d; } if (e.t.k !== R8) return this.as(e, R8).r; return e.r; }
    if (t.k !== e.t.k && (t.k === I8 || t.k === I4 || t.k === N) && e.t.k <= N) return this.as(e, t.k).r;
    return e.r;
  }
  as(e, k) {
    if (e.t.k === k || (e.t.k === I4 && (k === N || k === R8))) return e;
    const work = k === I8 ? big : k === I4 ? (v) => (typeof v === "bigint" ? Number(BigInt.asIntN(32, v)) : v | 0) : k === R8 ? Number : (v) => (typeof v === "bigint" ? Number(v) : v);
    const d = this.temp(); this.out.push(OP.FN1, d, e.r, 0, this.ref(work)); this.last = -1;
    return { r: d, t: k === I8 ? this.c.long : k === I4 ? this.c.small : k === R8 ? this.c.real : this.c.native };
  }

  load(r, t, key, at) {
    if (t.k === VT) { if (this.il[at] === 0x7b) this.stack.push({ r, t }); else this.value(OP.COPY, t, r); return; }
    if (this.taken.has(key)) this.value(OP.MOV, t, r); else this.stack.push({ r, t });
  }
  storeTo(r, t, key) {
    const e = this.pop(), home = this.base + this.stack.length;
    for (const other of this.stack) if (other.r === r) { this.settle(r); break; }
    const wanted = this.narrow(e, t);
    if (wanted === e.r && this.last >= 0 && e.r === home && this.out[this.last + 1] === home && !this.stack.some((o) => o.r === home)) { this.out[this.last + 1] = r; this.last = -1; return; }
    this.emit(OP.MOV, r, wanted);
  }
  copied(t, at) { if (t.k === VT && this.il[at] !== 0x7b) { const e = this.stack.at(-1); this.out.push(OP.COPY, e.r, e.r, 0, 0); this.last = -1; } }

  one(at) {
    const { il, view, c } = this;
    const op = il[at++];
    switch (op) {
      case 0x00: case 0x01: return at;
      case 0x02: case 0x03: case 0x04: case 0x05: this.load(op - 2, this.args[op - 2], `a${op - 2}`, at); return at;
      case 0x06: case 0x07: case 0x08: case 0x09: this.load(this.args.length + op - 6, this.locals[op - 6], `l${op - 6}`, at); return at;
      case 0x0a: case 0x0b: case 0x0c: case 0x0d: this.storeTo(this.args.length + op - 10, this.locals[op - 10]); return at;
      case 0x0e: this.load(il[at], this.args[il[at]], `a${il[at]}`, at + 1); return at + 1;
      case 0x0f: this.address(il[at], this.args[il[at]]); return at + 1;
      case 0x10: this.storeTo(il[at], this.args[il[at]]); return at + 1;
      case 0x11: this.load(this.args.length + il[at], this.locals[il[at]], `l${il[at]}`, at + 1); return at + 1;
      case 0x12: this.address(this.args.length + il[at], this.locals[il[at]]); return at + 1;
      case 0x13: this.storeTo(this.args.length + il[at], this.locals[il[at]]); return at + 1;
      case 0x14: this.constant(null, this.types.null); return at;
      case 0x1f: this.constant(view.getInt8(at), c.small); return at + 1;
      case 0x20: this.constant(view.getInt32(at, true), c.small); return at + 4;
      case 0x21: this.constant(view.getBigInt64(at, true), c.long); return at + 8;
      case 0x22: this.constant(view.getFloat32(at, true), this.types.basic(12)); return at + 4;
      case 0x23: this.constant(view.getFloat64(at, true), c.real); return at + 8;
      case 0x25: { const e = this.stack.at(-1); if (!e) this.pop(); if (e.t.k === VT) this.value(OP.COPY, e.t, e.r); else { this.stack.push({ ...e }); this.last = -1; } return at; }
      case 0x26: this.pop(); return at;
      case 0x27: this.stop("a jump to another method"); return -1;
      case 0x28: return this.call(view.getInt32(at, true), false, at + 4);
      case 0x6f: return this.call(view.getInt32(at, true), true, at + 4);
      case 0x29: this.calli(view.getInt32(at, true)); return at + 4;
      case 0x2a: { if (this.m.sig.returns.k === VOID) this.emit(OP.RET, 0, -1); else { const e = this.pop(); this.emit(OP.RET, 0, this.narrow(e, this.m.sig.returns)); } return -1; }
      case 0x2b: return this.jumpTo(at + 1 + view.getInt8(at));
      case 0x38: return this.jumpTo(at + 4 + view.getInt32(at, true));
      case 0x45: {
        const count = view.getUint32(at, true), next = at + 4 + count * 4, e = this.pop(), table = new Int32Array(count);
        const r = this.as(e, I4).r;
        this.settle();
        for (let i = 0; i < count; i++) this.reach((table[i] = next + view.getInt32(at + 4 + i * 4, true)));
        (this.switches ??= []).push(table);
        this.emit(OP.SWITCH, 0, r, 0, this.site(table));
        return next;
      }
      case 0x58: case 0x59: case 0x5a: case 0x5b: case 0x5c: case 0x5d: case 0x5e: case 0x5f: case 0x60: case 0x61: case 0x62: case 0x63: case 0x64: this.binary(op); return at;
      case 0x65: { const e = this.pop(); if (e.t.k === I4) this.value(OP.NEG, c.small, e.r); else this.one1(e, e.t.k === I8 ? (v) => signed(-v) : (v) => -v, e.t); return at; }
      case 0x66: { const e = this.pop(); if (e.t.k === I4) this.value(OP.NOT, c.small, e.r); else this.one1(e, (v) => (typeof v === "bigint" ? ~v : Number(~big(v))), e.t); return at; }
      case 0x67: case 0x68: case 0x69: case 0x6a: case 0x6b: case 0x6c: case 0x6d: case 0x6e: this.convert([4, 6, 8, 10, 12, 13, 9, 11][op - 0x67]); return at;
      case 0x70: { const t = this.token(at), from = this.pop(), to = this.pop(); this.gen([to.r, from.r], ([p, q], R, vm) => vm.put(R[p], t, vm.fetch(R[q], t))); return at + 4; }
      case 0x71: { const t = this.token(at), e = this.pop(); this.indirect(e, t); this.copied(t, at + 4); return at + 4; }
      case 0x72: { this.constant(this.mod.md.text(view.getInt32(at, true) & 0xffffff), c.string); return at + 4; }
      case 0x73: this.create(view.getInt32(at, true)); return at + 4;
      case 0x74: { const t = this.token(at), e = this.pop(); this.value(OP.FN1, t, e.r, 0, this.ref((v) => this.vm.castTo(v, t))); return at + 4; }
      case 0x75: { const t = this.token(at), e = this.pop(), vm = this.vm; this.value(OP.FN1, t.value ? c.object : t, e.r, 0, this.ref((v) => (v !== null && vm.is(v, t) ? v : null))); return at + 4; }
      case 0x76: { const e = this.pop(); this.one1(e, (v) => (typeof v === "bigint" ? Number(plain(v)) : v < 0 ? v + 4294967296 : v), c.real); return at; }
      case 0x79: { const t = this.token(at), e = this.pop(), vm = this.vm; this.value(OP.FN1, this.types.wrap(t, "ref"), e.r, 0, this.ref((v) => vm.unboxRef(v, t))); return at + 4; }
      case 0x7a: { const e = this.pop(); this.emit(OP.THROW, 0, e.r); return -1; }
      case 0x7b: this.loadField(view.getInt32(at, true), at + 4); return at + 4;
      case 0x7c: this.fieldAddress(view.getInt32(at, true)); return at + 4;
      case 0x7d: this.storeField(view.getInt32(at, true)); return at + 4;
      case 0x7e: case 0x7f: {
        const field = this.mod.fieldOf(view.getInt32(at, true), this.targs, this.margs);
        if (!field.still && !field.native) { this.stop(`the field ${field.t.name}.${field.name}`); this.stack.push({ r: this.fresh(), t: field.type }); return at + 4; }
        if (field.native) { const vm = this.vm; if (op === 0x7e) this.gen([], () => vm.nativeStatic(field), field.type); else this.gen([], () => new Ref(vm.nativeStatics(field.t), field.name, field.type), this.types.wrap(field.type, "ref")); return at + 4; }
        this.started(field.t);
        this.types.layout(field.t);
        if (op === 0x7e) { this.value(OP.LDSF, field.type, 0, field.slot, this.ref(field.t.statics)); this.copied(field.type, at + 4); } else { const t = field.t, ref = this.types.wrap(field.type, "ref"); this.gen([], () => { const made = new Ref(t.statics, field.slot, field.type); made.rva = field; return made; }, ref); }
        return at + 4;
      }
      case 0x80: {
        const field = this.mod.fieldOf(view.getInt32(at, true), this.targs, this.margs), e = this.pop();
        if (field.native) { const vm = this.vm; this.gen([e.r], ([a], R) => { vm.nativeStatics(field.t)[field.name] = R[a]; }); return at + 4; }
        this.started(field.t); this.types.layout(field.t);
        this.emit(OP.STSF, 0, this.narrow(e, field.type), field.slot, this.ref(field.t.statics)); return at + 4;
      }
      case 0x81: { const t = this.token(at), v = this.pop(), to = this.pop(); this.emit(OP.STIND, 0, to.r, this.narrow(v, t), this.ref(t)); return at + 4; }
      case 0x8c: { const t = this.token(at), e = this.pop(); this.box(e, t); return at + 4; }
      case 0x8d: { const t = this.token(at), e = this.pop(), types = this.types, array = types.array(t); this.one1(e, (n) => types.makeArray(t, Number(n), array), array); return at + 4; }
      case 0x8e: { const e = this.pop(); this.value(OP.LDLEN, c.small, e.r); return at; }
      case 0x8f: { const t = this.token(at), i = this.index(), a = this.pop(), vm = this.vm; this.value(OP.FN2, this.types.wrap(t, "ref"), a.r, i.r, this.ref((x, n) => vm.elementRef(x, n, t))); return at + 4; }
      case 0x90: case 0x91: case 0x92: case 0x93: case 0x94: case 0x95: case 0x96: case 0x97: case 0x98: case 0x99: case 0x9a: {
        const i = this.index(), a = this.pop(), code = [4, 5, 6, 7, 8, 9, 10, 24, 12, 13, 28][op - 0x90];
        this.value(OP.LDEL, op === 0x9a ? (a.t.shape === "array" ? a.t.elem : c.object) : this.types.basic(code), a.r, i.r);
        const own = a.t.shape === "array" ? this.types.store(a.t.elem) : null, want = this.types.store(this.types.basic(code));
        if (op < 0x94 && own !== want && !(own && own.BYTES_PER_ELEMENT === want.BYTES_PER_ELEMENT && (op === 0x91 || op === 0x93) && own !== Int8Array && own !== Int16Array)) { const e = this.stack.at(-1); this.out.push(NARROW[code], e.r, e.r, 0, 0); this.last = this.out.length - 5; }
        return at;
      }
      case 0x9b: case 0x9c: case 0x9d: case 0x9e: case 0x9f: case 0xa0: case 0xa1: case 0xa2: { let v = this.pop(); const i = this.index(), a = this.pop(); if (op === 0x9f && v.t.k !== I8) v = this.as(v, I8); else if (op < 0x9f && v.t.k === I8) v = this.as(v, I4); this.emit(OP.STEL, v.r, a.r, i.r); return at; }
      case 0xa3: { const t = this.token(at), i = this.index(), a = this.pop(); this.value(t.k === VT && il[at + 4] !== 0x7b ? OP.LDELV : OP.LDEL, t, a.r, i.r); return at + 4; }
      case 0xa4: { const t = this.token(at), v = this.pop(), i = this.index(), a = this.pop(); this.emit(OP.STEL, this.narrow(v, t), a.r, i.r); return at + 4; }
      case 0xa5: { const t = this.token(at), e = this.pop(), vm = this.vm; this.value(OP.FN1, t, e.r, 0, this.ref((v) => vm.unbox(v, t))); return at + 4; }
      case 0xb3: case 0xb4: case 0xb5: case 0xb6: case 0xb7: case 0xb8: case 0xb9: case 0xba: this.convert([4, 5, 6, 7, 8, 9, 10, 11][op - 0xb3], true); return at;
      case 0x82: case 0x83: case 0x84: case 0x85: case 0x86: case 0x87: case 0x88: case 0x89: case 0x8a: case 0x8b: this.convert([4, 6, 8, 10, 5, 7, 9, 11, 24, 25][op - 0x82], true, true); return at;
      case 0xc3: { const e = this.pop(), vm = this.vm; this.one1(e, (v) => { if (!Number.isFinite(v)) throw vm.fault("System.ArithmeticException", "Overflow or underflow in the arithmetic operation."); return v; }, e.t); return at; }
      case 0xd0: this.loadToken(view.getInt32(at, true)); return at + 4;
      case 0xd1: this.convert(7); return at; case 0xd2: this.convert(5); return at; case 0xd3: this.convert(24); return at; case 0xe0: this.convert(25); return at;
      case 0xd4: this.convert(24, true); return at; case 0xd5: this.convert(25, true); return at;
      case 0xd6: case 0xd7: case 0xd8: case 0xd9: case 0xda: case 0xdb: this.checked(op); return at;
      case 0xdc: this.emit(OP.ENDFINALLY); return -1;
      case 0xdd: case 0xde: { const to = op === 0xdd ? at + 4 + view.getInt32(at, true) : at + 1 + view.getInt8(at); this.stack = []; this.jump(to); this.out.push(OP.LEAVE, to, 0, at - 1, to); this.last = -1; return -1; }
      case 0xdf: { const v = this.pop(), to = this.pop(); this.emit(OP.STIND, 0, to.r, v.r, this.ref(to.t.elem ?? c.native)); return at; }
      case 0xfe: return this.wide(at);
      default:
        if (op >= 0x15 && op <= 0x1e) { this.constant(op - 0x16, c.small); return at; }
        if ((op >= 0x2c && op <= 0x37) || (op >= 0x39 && op <= 0x44)) { const short = op < 0x38, next = at + (short ? 1 : 4); this.branch(short ? op - 0x2c : op - 0x39, next + (short ? view.getInt8(at) : view.getInt32(at, true))); return next; }
        if (op >= 0x46 && op <= 0x50) { const e = this.pop(), code = [4, 5, 6, 7, 8, 9, 10, 24, 12, 13, 28][op - 0x46], known = e.t.elem; this.indirect(e, op === 0x50 ? known && known.k === O ? known : c.object : known && known.k === N && op === 0x4d ? known : this.types.basic(code)); return at; }
        if (op >= 0x51 && op <= 0x57) { let v = this.pop(); const to = this.pop(), t = to.t.elem, base = this.types.basic([28, 4, 6, 8, 10, 12, 13][op - 0x51]), real = t && t.k === base.k && this.types.size(t) === this.types.size(base) ? t : op === 0x52 ? this.types.basic(5) : base; if (op === 0x55 && v.t.k !== I8) v = this.as(v, I8); this.emit(OP.STIND, 0, to.r, real.k === I4 && v.t.k <= N ? this.narrow(v, real) : v.r, this.ref(real)); return at; }
        this.stop(`an unknown instruction (${op.toString(16)})`); return -1;
    }
  }

  index() { const i = this.pop(); return i.t.k === I8 ? this.as(i, I4) : i; }
  one1(e, work, t) { this.value(OP.FN1, t, e.r, 0, this.ref(work)); }
  gen(regs, work, t = null) { const vm = this.vm, at = this.ref((R) => work(regs, R, vm)); if (t) this.value(OP.GEN, t, 0, 0, at); else this.emit(OP.GEN, this.fresh(), 0, 0, at); }
  stop(what) { this.gen([], () => { throw new Halt("crash", `It stopped at ${what} in ${this.m.called}, which the fake PC does not know`); }); }
  token(at) { return this.mod.type(this.view.getInt32(at, true), this.targs, this.margs); }
  address(r, t) { this.value(OP.LDLOCA, this.types.wrap(t, "ref"), r, 0, this.ref(t)); }
  started(t) { if (!t.row || t.started || (t === this.m.t && this.m.still)) return; if (this.types.method(t, ".cctor")?.t === t) this.emit(OP.CCTOR, 0, 0, 0, this.ref(t)); else t.started = true; }
  jumpTo(to) { this.settle(); this.jump(to); this.out.push(OP.BR, 0, 0, 0, to); this.last = -1; return -1; }

  branch(which, to) {
    const b = which > 1 ? this.pop() : null, a = this.pop();
    const x = a.r, y = b?.r ?? 0;
    let op, k = a.t.k;
    this.settle();
    if (which < 2) op = k === O || k === REF || k === VT ? (which ? OP.BSOME : OP.BNULL) : k === N ? (which ? OP.BT : OP.BF) : which ? OP.BT : OP.BF;
    else {
      const mixed = a.t.k !== b.t.k && a.t.k <= N && b.t.k <= N;
      if (mixed) k = a.t.k === I8 || b.t.k === I8 ? -1 : R8;
      if (which === 2 || which === 7) {
        if (k === REF || k === N || k === VT || k === -1) { this.compare("same", x, y, which === 2 ? OP.BT : OP.BF, to); return; }
        op = which === 2 ? OP.BEQ : OP.BNE;
      } else if (which < 7) { if (k === REF || k === -1) { this.compare([, , , "ge", "gt", "le", "lt"][which], x, y, OP.BT, to); return; } op = [OP.BGE, OP.BGT, OP.BLE, OP.BLT][which - 3]; } else {
        if (k === I4) op = [OP.BGEU, OP.BGTU, OP.BLEU, OP.BLTU][which - 8];
        else { this.compare(k === R8 || k === N ? ["nlt", "nle", "ngt", "nge"][which - 8] : k === O ? ["same", "differ", "same", "differ"][which - 8] : ["geu", "gtu", "leu", "ltu"][which - 8], x, y, OP.BT, to); return; }
      }
    }
    this.jump(to);
    this.out.push(op, 0, x, y, to); this.last = -1;
  }
  compare(how, x, y, op, to) { const d = this.temp(); this.out.push(OP.FN2, d, x, y, this.ref(COMPARE[how])); this.jump(to); this.out.push(op, 0, d, 0, to); this.last = -1; }

  binary(op) {
    let b = this.pop(), a = this.pop();
    const c = this.c, x = a.t.k, y = b.t.k, shift = op >= 0x62;
    if (shift) {
      if (y === I8) b = this.as(b, I4);
      if (x === I4) this.value([OP.SHL, OP.SHR, OP.SHRU][op - 0x62], c.small, a.r, b.r);
      else this.value(OP.FN2, a.t, a.r, b.r, this.ref(x === I8 ? SHIFTS[op - 0x62] : NSHIFTS[op - 0x62]));
      return;
    }
    if (x === I4 && y === I4) {
      const fast = { 0x58: OP.ADD, 0x59: OP.SUB, 0x5a: OP.MUL, 0x5f: OP.AND, 0x60: OP.OR, 0x61: OP.XOR }[op];
      if (fast) this.value(fast, c.small, a.r, b.r); else this.value(OP.FN2, c.small, a.r, b.r, this.ref(this.vm.divisions[op - 0x5b][0]));
    } else if (x === R8 && y === R8) {
      const small = a.t.code === 12 && b.t.code === 12, fast = { 0x58: OP.ADDD, 0x59: OP.SUBD, 0x5a: OP.MULD, 0x5b: OP.DIVD }[op];
      if (fast) this.value(fast, c.real, a.r, b.r); else this.value(OP.FN2, c.real, a.r, b.r, this.ref((p, q) => p % q));
      if (small) { const e = this.stack.at(-1); this.out.push(OP.FN1, e.r, e.r, 0, this.ref(Math.fround)); e.t = a.t; this.last = this.out.length - 5; }
    } else if (x === I8 || y === I8) {
      const native = x === N || y === N || x === REF || y === REF;
      if (native) { this.value(OP.FN2, x === N || x === REF ? a.t : b.t, a.r, b.r, this.ref((p, q) => this.vm.pointerMath(op, p, q))); return; }
      a = this.as(a, I8); b = this.as(b, I8);
      const fast = { 0x58: OP.ADDL, 0x59: OP.SUBL, 0x5a: OP.MULL, 0x5f: OP.ANDL, 0x60: OP.ORL, 0x61: OP.XORL }[op];
      if (fast) this.value(fast, c.long, a.r, b.r); else this.value(OP.FN2, c.long, a.r, b.r, this.ref(this.vm.divisions[op - 0x5b][1]));
    } else {
      const t = x === REF && y === REF ? c.native : x === REF ? a.t.elem ? this.types.wrap(a.t.elem, "ptr") : a.t : y === REF ? this.types.wrap(b.t.elem, "ptr") : a.t.shape === "ptr" ? a.t : b.t.shape === "ptr" ? b.t : c.native;
      this.value(OP.FN2, t, a.r, b.r, this.ref((p, q) => this.vm.pointerMath(op, p, q)));
    }
  }
  checked(op) {
    const b = this.pop(), a = this.pop(), which = (op - 0xd6) >> 1, un = Boolean((op - 0xd6) & 1), k = a.t.k === I8 || b.t.k === I8 ? I8 : a.t.k === I4 && b.t.k === I4 ? I4 : N, vm = this.vm;
    const [low, high] = k === I8 ? RANGES[un ? 11 : 10] : k === I4 ? RANGES[un ? 9 : 8] : [-Infinity, Infinity];
    this.value(OP.FN2, k === I8 ? this.c.long : k === I4 ? this.c.small : this.c.native, a.r, b.r, this.ref((p, q) => {
      if (k === N) return vm.pointerMath(0x58 + which, p, q);
      let x = big(p), y = big(q);
      if (un) { const bits = k === I8 ? 64 : 32; x = BigInt.asUintN(bits, x); y = BigInt.asUintN(bits, y); }
      const r = which === 0 ? x + y : which === 1 ? x * y : x - y;
      if (r < BigInt(low) || r > BigInt(high)) throw vm.fault("System.OverflowException", "Arithmetic operation resulted in an overflow.");
      return k === I8 ? signed(r) : Number(BigInt.asIntN(32, r));
    }));
  }

  convert(code, checked = false, un = false) {
    const e = this.pop(), k = e.t.k, vm = this.vm, t = this.types.basic(code);
    if (checked && k <= N) {
      const range = RANGES[code] ?? (code === 24 ? [-(2 ** 63), 2 ** 63] : [0, 2 ** 64]);
      this.one1(e, (v) => {
        if (un) v = k === I8 ? plain(v) : v < 0 && k !== R8 ? v + 4294967296 : v;
        if (k === R8) v = Math.trunc(v);
        if (typeof v !== "bigint" && typeof v !== "number") v = vm.address(v);
        if (!(v >= range[0] && v <= range[1])) throw vm.fault("System.OverflowException", "Arithmetic operation resulted in an overflow.");
        return code === 10 || code === 11 ? signed(big(v)) : code === 9 || code === 8 ? Number(v) | 0 : Number(v);
      }, t);
      return;
    }
    if (k === I4) {
      if (NARROW[code]) { if (e.c !== undefined && e.c >= LOWS[code][0] && e.c <= LOWS[code][1]) this.stack.push({ ...e, t }); else this.value(NARROW[code], t, e.r); return; }
      if (code === 8 || code === 9 || code === 24) { this.stack.push({ ...e, t }); return; }
      if (code === 10) this.one1(e, BigInt, t); else if (code === 11) this.one1(e, (v) => BigInt(v >>> 0), t); else if (code === 25) this.one1(e, (v) => v >>> 0, t); else if (code === 12) this.one1(e, Math.fround, t); else this.stack.push({ ...e, t });
      return;
    }
    if (k === I8) {
      if (code === 10 || code === 11) this.stack.push({ ...e, t });
      else if (code === 24 || code === 25) this.one1(e, (v) => (code === 24 ? Number(v) : Number(plain(v))), t); else if (code === 12) this.one1(e, (v) => Math.fround(Number(v)), t); else if (code === 13) this.one1(e, Number, t);
      else { const cut = CUTS[code]; this.one1(e, (v) => cut(Number(BigInt.asIntN(32, v))), t); }
      return;
    }
    if (k === R8) {
      if (code === 12) this.one1(e, Math.fround, t); else if (code === 13) this.stack.push({ ...e, t });
      else if (code === 10) this.one1(e, (v) => (v >= -(2 ** 63) && v < 2 ** 63 ? BigInt(Math.trunc(v)) : -(2n ** 63n)), t); else if (code === 11) this.one1(e, (v) => (Number.isFinite(v) ? signed(BigInt(Math.trunc(v))) : -(2n ** 63n)), t);
      else if (code === 24 || code === 25) this.one1(e, (v) => Math.trunc(v) || 0, t); else if (code === 8) this.one1(e, (v) => (v > -2147483649 && v < 2147483648 ? Math.trunc(v) | 0 : -2147483648), t); else { const cut = CUTS[code]; this.one1(e, (v) => cut(Math.trunc(v) | 0), t); }
      return;
    }
    const pointer = e.t.elem && (code === 24 || code === 25) ? this.types.wrap(e.t.elem, "ptr") : t;
    if (k === N && (code === 24 || code === 25)) { this.stack.push({ ...e, t: pointer }); return; }
    const cut = CUTS[code];
    this.one1(e, (v) => { const n = typeof v === "number" ? v : vm.address(v); return code === 10 ? BigInt(n) : code === 11 ? BigInt.asIntN(64, BigInt(n)) : cut ? cut(n | 0) : n; }, pointer);
  }

  indirect(e, t) { if (t.k === I4 && e.t.elem && e.t.elem.k === I4 && this.types.size(e.t.elem) === this.types.size(t)) { const known = e.t.elem; this.value(OP.LDIND, known, e.r, 0, this.ref(known)); if (known.code !== t.code && NARROW[t.code]) { this.out.push(NARROW[t.code], this.stack.at(-1).r, this.stack.at(-1).r, 0, 0); this.stack.at(-1).t = t; this.last = this.out.length - 5; } } else this.value(OP.LDIND, t, e.r, 0, this.ref(t)); }
  box(e, t) {
    const vm = this.vm;
    if (!t.value) { this.stack.push({ ...e, t }); return; }
    const r = this.narrow(e, t);
    this.value(OP.FN1, t.name === "System.Nullable`1" ? this.c.object : this.c.object, r, 0, this.ref((v) => vm.box(v, t)));
    this.stack.at(-1).boxed = t;
  }

  loadField(token, at) {
    const field = this.mod.fieldOf(token, this.targs, this.margs), e = this.pop(), vm = this.vm;
    if (field.still && !field.native) { this.started(field.t); this.types.layout(field.t); this.value(OP.LDSF, field.type, 0, field.slot, this.ref(field.t.statics)); this.copied(field.type, at); return; }
    if (field.native) { this.one1(e, (v) => vm.nativeField(v, field), field.type); return; }
    if (field.t.shared) { this.one1(e, (v) => vm.sharedLoad(v, field), field.type); return; }
    this.value(e.t.k === REF || e.t.k === N ? OP.LDFLDR : OP.LDFLD, field.type, e.r, this.ref(field), field.slot);
    this.copied(field.type, at);
  }
  fieldAddress(token) {
    const field = this.mod.fieldOf(token, this.targs, this.margs), e = this.pop(), vm = this.vm;
    if (field.still && !field.native) { this.started(field.t); this.types.layout(field.t); const t = field.t; this.gen([], () => new Ref(t.statics, field.slot, field.type), this.types.wrap(field.type, "ref")); return; }
    if (field.native) { this.one1(e, (v) => { const held = v instanceof Ref ? v.get() : v; return new Ref(held?.n ?? held, field.name, field.type); }, this.types.wrap(field.type, "ref")); return; }
    this.value(OP.FN1, this.types.wrap(field.type, e.t.k === N ? "ptr" : "ref"), e.r, 0, this.ref((v) => vm.fieldRef(v, field)));
  }
  storeField(token) {
    const field = this.mod.fieldOf(token, this.targs, this.margs), v = this.pop(), o = this.pop(), vm = this.vm, r = this.narrow(v, field.type);
    if (field.still && !field.native) { this.started(field.t); this.types.layout(field.t); this.emit(OP.STSF, 0, r, field.slot, this.ref(field.t.statics)); return; }
    if (field.native) { this.gen([o.r, r], ([p, q], R) => { const held = R[p] instanceof Ref ? R[p].get() : R[p]; if (held === null) throw vm.nothing(); (held.n ?? held)[field.name] = R[q]; }); return; }
    if (field.t.shared) { this.gen([o.r, r], ([p, q], R) => vm.sharedStore(R[p], field, R[q])); return; }
    this.emit(o.t.k === REF || o.t.k === N ? OP.STFLDR : OP.STFLD, this.ref(field), o.r, r, field.slot);
  }

  loadToken(token) {
    const table = token >>> 24, vm = this.vm;
    if (table === 1 || table === 2 || table === 27) { const t = this.mod.type(token, this.targs, this.margs); this.gen([], () => vm.handle("type", t), this.types.get("System.RuntimeTypeHandle")); return; }
    if (table === 4) { const field = this.mod.fieldOf(token, this.targs, this.margs); this.gen([], () => vm.handle("field", field), this.types.get("System.RuntimeFieldHandle")); return; }
    if (table === 10 && this.mod.md.blob(this.mod.md.row(10, token & 0xffffff).signature)[0] === 6) { const field = this.mod.fieldOf(token, this.targs, this.margs); this.gen([], () => vm.handle("field", field), this.types.get("System.RuntimeFieldHandle")); return; }
    const m = this.mod.method(token, this.targs, this.margs);
    this.gen([], () => vm.handle("method", m), this.types.get("System.RuntimeMethodHandle"));
  }

  arguments(m, count) {
    const regs = new Array(count), params = m.sig.params, shift = count - params.length;
    if (this.stack.length < count) this.damaged();
    return this.passed(this.stack.splice(this.stack.length - count, count), params, shift, regs);
  }
  damaged() { throw new Halt("crash", `The code of ${this.m.called} is damaged`); }
  passed(taken, params, shift, regs) {
    const home = this.base + this.stack.length;
    for (let i = 0; i < taken.length; i++) {
      const e = taken[i], t = i < shift ? null : params[i - shift];
      const r = t ? this.narrow(e, t) : e.r;
      if (r !== e.r) { this.out.push(OP.MOV, home + i, r, 0, 0); regs[i] = home + i; } else regs[i] = r;
    }
    return regs;
  }
  result(t, op, site, at) {
    if (t.k === VOID) this.emit(op, this.fresh(), 0, 0, this.site(site)); else { this.value(op, t, 0, 0, this.site(site)); if (t.k === VT && this.il[at] === 0x7b) site.keep = true; }
  }
  site(s) { this.refs.push(s); return this.refs.length - 1; }

  call(token, virtual, at) {
    let m = this.mod.method(token, this.targs, this.margs); const { limit } = this;
    this.limit = null;
    if (limit && !virtual && !m.sig.instance && this.types.isFace(m.t)) m = this.vm.staticOf(limit, m);
    const { sig } = m;
    const count = sig.params.length + (sig.instance ? 1 : 0);
    if (m.mod && !m.row && m.t.shape === "array") { this.arrayCall(m, count); return at; }
    if (!m.row && this.quick(m, count)) return at;
    if (virtual && limit) {
      const spot = this.stack.length - count, self = this.stack[spot];
      if (!limit.value) { this.spill(spot); this.out.push(OP.LDIND, this.base + spot, this.stack[spot].r, 0, this.ref(limit)); this.stack[spot] = { r: this.base + spot, t: limit }; } else {
        const own = limit.row ? this.types.target(limit, m) : null;
        if (own?.row && own.t === limit) { const regs = this.arguments(own, count); this.result(own.sig.returns, OP.CALL, { m: own, args: regs, returns: own.sig.returns }, at); return at; }
        this.spill(spot);
        const vm = this.vm, d = this.base + spot;
        this.out.push(OP.LDIND, d, self.r, 0, this.ref(limit), OP.FN1, d, d, 0, this.ref((v) => vm.box(v instanceof Val ? v.clone() : v, limit)));
        this.stack[spot] = { r: d, t: this.c.object };
      }
    }
    const regs = this.arguments(m, count);
    if (!virtual && m.still) this.started(m.t);
    if (m.row && !virtual && m.t.value && m.name === ".ctor") this.started(m.t);
    const direct = !virtual || (m.row && !m.virtual && !this.types.isFace(m.t));
    this.last = -1;
    this.result(sig.returns, direct ? OP.CALL : OP.CALLV, { m, args: regs, returns: sig.returns, check: virtual }, at);
    return at;
  }
  spill(spot) { for (let i = spot; i < this.stack.length; i++) { const e = this.stack[i], home = this.base + i; if (e.r !== home && !e.still) { this.out.push(OP.MOV, home, e.r, 0, 0); this.stack[i] = { r: home, t: e.t }; } } this.last = -1; }
  quick(m, count) {
    const vm = this.vm;
    if (m.t.code === 14 && count === 2 && m.name === "get_Chars") { const i = this.pop(), s = this.pop(); this.value(OP.FN2, this.types.basic(3), s.r, i.r, this.ref((v, n) => { if (v === null) throw vm.nothing(); if (n < 0 || n >= v.length) throw vm.fault("System.IndexOutOfRangeException", "Index was outside the bounds of the array."); return v.charCodeAt(n); })); return true; }
    if (m.t.code === 14 && count === 1 && m.name === "get_Length") { const s = this.pop(); this.one1(s, (v) => { if (v === null) throw vm.nothing(); return v.length; }, this.c.small); return true; }
    if (m.t.code === 14 && count === 2 && (m.name === "op_Equality" || m.name === "op_Inequality")) { const b = this.pop(), a = this.pop(), eq = m.name === "op_Equality"; this.value(OP.FN2, this.types.basic(2), a.r, b.r, this.ref(eq ? (x, y) => (x === y ? 1 : 0) : (x, y) => (x === y ? 0 : 1))); return true; }
    return false;
  }
  arrayCall(m, count) {
    const regs = this.arguments(m, count), vm = this.vm, t = m.t, last = regs.length - 1;
    this.last = -1;
    if (m.name === "Get") this.gen(regs, (r, R) => { const [a, i] = vm.spot(R[r[0]], r.slice(1).map((x) => R[x])); const v = a.a[i]; return v instanceof Val ? v.clone() : v; }, t.elem);
    else if (m.name === "Set") this.gen(regs, (r, R) => { const [a, i] = vm.spot(R[r[0]], r.slice(1, last).map((x) => R[x])); a.a[i] = R[r[last]]; });
    else if (m.name === "Address") this.gen(regs, (r, R) => { const [a, i] = vm.spot(R[r[0]], r.slice(1).map((x) => R[x])); return new Ref(a.a, i, t.elem); }, this.types.wrap(t.elem, "ref"));
    else this.stop(`${t.name}.${m.name}`);
  }
  calli(token) {
    const row = this.mod.md.row(17, token & 0xffffff), shape = new Reader(this.mod.md.blob(row.signature)).method(), make = (a) => this.mod.make(a, this.targs, this.margs), fn = this.pop(), vm = this.vm;
    const sig = { instance: shape.instance, params: shape.params.map(make), returns: make(shape.returns), generic: 0 }, count = sig.params.length + (sig.instance ? 1 : 0), regs = this.arguments({ sig }, count);
    this.gen([fn.r, ...regs], ([f, ...rest], R) => vm.callPointer(R[f], sig, rest.map((r) => R[r])), sig.returns.k === VOID ? null : sig.returns);
  }
  create(token) {
    const m = this.mod.method(token, this.targs, this.margs), t = m.t, vm = this.vm, count = m.sig.params.length, regs = this.arguments(m, count);
    this.last = -1;
    if (t.shape === "array") {
      this.gen(regs, (r, R) => vm.makeRanked(t, r.map((x) => R[x])), t);
      return;
    }
    this.started(t);
    this.value(OP.NEWOBJ, t, 0, 0, this.site({ m, args: regs, returns: t, t }));
  }

  wide(at) {
    const { il, view, c, vm } = this, op = il[at++];
    switch (op) {
      case 0x01: case 0x02: case 0x03: case 0x04: case 0x05: {
        const b = this.pop(), a = this.pop(), k = a.t.k, bool = c.small;
        const odd = a.t.k !== b.t.k && !(k === O && b.t.k === O);
        if (k === O || b.t.k === O) this.value(OP.FN2, bool, a.r, b.r, this.ref(op === 1 ? COMPARE.same : COMPARE.differ));
        else if (op === 1) { if (k === REF || k === N || odd || k === VT) this.value(OP.FN2, bool, a.r, b.r, this.ref(COMPARE.same)); else this.value(OP.CEQ, bool, a.r, b.r); } else if (k === REF || b.t.k === REF || odd) this.value(OP.FN2, bool, a.r, b.r, this.ref(COMPARE[["", "", "gt", "gtu", "lt", "ltu"][op]]));
        else if (op === 2) this.value(OP.CGT, bool, a.r, b.r); else if (op === 4) this.value(OP.CLT, bool, a.r, b.r);
        else if (k === I4) this.value(OP.CLTU, bool, op === 3 ? b.r : a.r, op === 3 ? a.r : b.r); else this.value(OP.FN2, bool, a.r, b.r, this.ref(COMPARE[k === R8 ? (op === 3 ? "nle" : "nge") : op === 3 ? "gtu" : "ltu"]));
        this.stack.at(-1).t = this.types.basic(2);
        return at;
      }
      case 0x06: { const m = this.mod.method(view.getInt32(at, true), this.targs, this.margs); this.gen([], () => new Fn(m), c.native); return at + 4; }
      case 0x07: { const m = this.mod.method(view.getInt32(at, true), this.targs, this.margs), e = this.pop(); this.one1(e, (v) => { if (v === null) throw vm.nothing(); return new Fn(vm.virtual(v, m)); }, c.native); return at + 4; }
      case 0x09: this.load(view.getUint16(at, true), this.args[view.getUint16(at, true)], `a${view.getUint16(at, true)}`, at + 2); return at + 2;
      case 0x0a: this.address(view.getUint16(at, true), this.args[view.getUint16(at, true)]); return at + 2;
      case 0x0b: this.storeTo(view.getUint16(at, true), this.args[view.getUint16(at, true)]); return at + 2;
      case 0x0c: this.load(this.args.length + view.getUint16(at, true), this.locals[view.getUint16(at, true)], `l${view.getUint16(at, true)}`, at + 2); return at + 2;
      case 0x0d: this.address(this.args.length + view.getUint16(at, true), this.locals[view.getUint16(at, true)]); return at + 2;
      case 0x0e: this.storeTo(this.args.length + view.getUint16(at, true), this.locals[view.getUint16(at, true)]); return at + 2;
      case 0x0f: { const e = this.pop(); this.one1(e, (n) => vm.memory.reserve(Number(n) || 1), c.native); return at; }
      case 0x11: { const e = this.pop(); this.emit(OP.ENDFILTER, 0, e.r); return -1; }
      case 0x12: case 0x19: return at + 1;
      case 0x13: case 0x14: case 0x1e: return at;
      case 0x15: { const t = this.token(at), e = this.pop(), types = this.types; this.gen([e.r], ([a], R) => vm.put(R[a], t, types.zero(t))); return at + 4; }
      case 0x16: this.limit = this.token(at); return at + 4;
      case 0x17: { const n = this.pop(), from = this.pop(), to = this.pop(); this.gen([to.r, from.r, n.r], ([a, b, d], R) => vm.memory.put(vm.address(R[a]), vm.memory.take(vm.address(R[b]), R[d] >>> 0))); return at; }
      case 0x18: { const n = this.pop(), v = this.pop(), to = this.pop(); this.gen([to.r, v.r, n.r], ([a, b, d], R) => vm.memory.put(vm.address(R[a]), new Uint8Array(vm.spend(R[d] >>> 0)).fill(R[b]))); return at; }
      case 0x1a: this.emit(OP.RETHROW); return -1;
      case 0x1c: this.constant(this.types.size(this.token(at)), c.small); return at + 4;
      case 0x00: this.stop("a list of loose arguments"); this.stack.push({ r: this.fresh(), t: c.native }); return at;
      default: this.stop(`an unknown instruction (fe${op.toString(16)})`); return -1;
    }
  }
}

const toReal = (v) => Math.fround(Number(v));
const CUTS = { 4: (v) => (v << 24) >> 24, 5: (v) => v & 255, 6: (v) => (v << 16) >> 16, 7: (v) => v & 65535, 3: (v) => v & 65535, 8: (v) => v, 9: (v) => v };
const SHIFTS = [(a, n) => signed(a << BigInt(n & 63)), (a, n) => a >> BigInt(n & 63), (a, n) => signed(plain(a) >> BigInt(n & 63))];
const NSHIFTS = [(a, n) => Number(signed(big(a) << BigInt(n & 63))), (a, n) => Number(big(a) >> BigInt(n & 63)), (a, n) => Number(plain(big(a)) >> BigInt(n & 63))];
const whole = (v) => (typeof v === "bigint" ? plain(v) : typeof v === "number" ? (v < 0 ? v + 4294967296 : v) : v instanceof Ref ? v.i : v === null ? 0 : 1);
const sameSpot = (a, b) => a === b || (a instanceof Ref && b instanceof Ref && a.a === b.a && a.i === b.i) || (a instanceof Fn && b instanceof Fn && a.m === b.m) || (typeof a !== typeof b && a !== null && b !== null && typeof a !== "object" && typeof b !== "object" && typeof a !== "string" && typeof b !== "string" && a == b) || (a === 0 && b === null) || (a === null && b === 0);
const yes = (test) => (a, b) => (test(a, b) ? 1 : 0);
const spot = (v) => (v instanceof Ref ? (typeof v.i === "number" ? v.i : 0) : v);
const COMPARE = {
  same: yes(sameSpot), differ: yes((a, b) => !sameSpot(a, b)), lt: yes((a, b) => spot(a) < spot(b)), le: yes((a, b) => spot(a) <= spot(b)), gt: yes((a, b) => spot(a) > spot(b)), ge: yes((a, b) => spot(a) >= spot(b)),
  nlt: yes((a, b) => !(spot(a) < spot(b))), nle: yes((a, b) => !(spot(a) <= spot(b))), ngt: yes((a, b) => !(spot(a) > spot(b))), nge: yes((a, b) => !(spot(a) >= spot(b))),
  ltu: yes((a, b) => whole(a) < whole(b)), leu: yes((a, b) => whole(a) <= whole(b)), gtu: yes((a, b) => whole(a) > whole(b)), geu: yes((a, b) => whole(a) >= whole(b)),
};
export { COMPARE, Arr, Box };
