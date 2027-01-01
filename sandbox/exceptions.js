const CXX = 0xe06d7363;
const CONSOLIDATE = 0x80000029;
const UNWINDING = 2, EXITING = 4, TARGET = 0x20, ANY_UNWIND = 0x66;
const MAX_FRAMES = 512;
const X64 = ["RAX", "RCX", "RDX", "RBX", "RSP", "RBP", "RSI", "RDI", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15"];
const FIELDS_64 = { RFLAGS: 0x44, ...Object.fromEntries(X64.map((name, i) => [name, 0x78 + i * 8])), RIP: 0xf8 };
const FIELDS_32 = { EDI: 0x9c, ESI: 0xa0, EBX: 0xa4, EDX: 0xa8, ECX: 0xac, EAX: 0xb0, EBP: 0xb4, EIP: 0xb8, EFLAGS: 0xc0, ESP: 0xc4 };
const signed = (value) => Number(BigInt.asIntN(32, BigInt(value)));

export class Context {
  constructor(is64, bytes) {
    this.is64 = is64;
    this.bytes = bytes ?? new Uint8Array(is64 ? 0x4d0 : 0x2cc);
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.fields = is64 ? FIELDS_64 : FIELDS_32;
    this.ip = is64 ? "RIP" : "EIP";
    this.sp = is64 ? "RSP" : "ESP";
    this.ax = is64 ? "RAX" : "EAX";
  }
  copy() { return new Context(this.is64, this.bytes.slice()); }
  get(name) {
    const at = this.fields[name];
    return this.is64 && name !== "RFLAGS" ? Number(this.view.getBigInt64(at, true)) : this.view.getUint32(at, true);
  }
  raw(name) {
    const at = this.fields[name];
    return this.is64 && name !== "RFLAGS" ? this.view.getBigUint64(at, true) : BigInt(this.view.getUint32(at, true));
  }
  set(name, value) {
    const at = this.fields[name];
    if (this.is64 && name !== "RFLAGS") this.view.setBigUint64(at, BigInt.asUintN(64, BigInt(value)), true);
    else this.view.setUint32(at, Number(BigInt.asUintN(32, BigInt(value))), true);
  }
}

export function capture(m) {
  const context = new Context(m.is64);
  for (const name of Object.keys(context.fields)) context.set(name, m.is64 ? m.regBig(name) : m.reg(name));
  const { view, bytes } = context;
  if (m.is64) {
    view.setUint32(0x30, 0x10000f, true);
    view.setUint32(0x34, 0x1f80, true);
    view.setUint16(0x38, 0x33, true);
    for (const at of [0x3a, 0x3c, 0x40, 0x42]) view.setUint16(at, 0x2b, true);
    view.setUint16(0x3e, 0x53, true);
    view.setUint16(0x100, 0x27f, true);
    view.setUint32(0x118, 0x1f80, true);
    m.vectors.forEach((id, i) => bytes.set(m.readRegister(id, 16), 0x1a0 + i * 16));
  } else {
    view.setUint32(0, 0x1007f, true);
    view.setUint32(0x1c, 0x27f, true);
    for (const [at, value] of [[0x8c, 0x2b], [0x90, 0x53], [0x94, 0x2b], [0x98, 0x2b], [0xbc, 0x23], [0xc8, 0x2b]]) view.setUint32(at, value, true);
    m.vectors.forEach((id, i) => bytes.set(m.readRegister(id, 16), 0x16c + i * 16));
  }
  return context;
}

export function resume(m, context) {
  const sp = context.get(context.sp), thread = m.current;
  for (const name of Object.keys(context.fields)) m.writeRegister(m.registers[name], context.raw(name));
  const vectors = m.is64 ? 0x1a0 : 0x16c;
  if (m.is64 || context.view.getUint32(0, true) & 0x20) m.vectors.forEach((id, i) => m.writeVector(id, context.bytes.subarray(vectors + i * 16, vectors + i * 16 + 16)));
  thread.callbacks = thread.callbacks.filter((frame) => frame.base > sp);
  thread.catches = thread.catches.filter((entry) => entry.sp > sp);
  thread.syscall = null;
}

export function callerContext(m) {
  const context = capture(m), base = m.task.base;
  context.set(context.ip, m.ptr(base));
  context.set(context.sp, base + m.word * (m.is64 ? 1 : 1 + (m.task.cleanup ?? 0)));
  return context;
}

export function describeFault(m, { code, interrupt, access }) {
  const ip = m.reg(m.ip), before = m.tryRead(ip - 2, 2), at = m.tryRead(ip, 2);
  const make = (number, address = ip, resumeAt = ip, parameters = []) => ({ code: number, address, ip: resumeAt, parameters });
  if (interrupt !== undefined) {
    if (interrupt === 0) return make(0xc0000094);
    if (interrupt === 1) return make(0x80000004);
    if (interrupt === 3) return make(0x80000003, ip - 1, ip - 1, [0]);
    if (interrupt === 4) return make(0xc0000095);
    if (interrupt === 0x2d) return m.is64 && [1, 3, 4, 5].includes(m.reg(m.ax)) ? null : make(0x80000003, ip + 1, ip, [m.reg(m.ax)]);
    if (interrupt === 0x2c) return make(0xc0000420, ip - 2, ip - 2);
    if (interrupt === 0x29) return { ...make(0xc0000409), final: true };
    const own = before[0] === 0xcd && before[1] === interrupt;
    return make(0xc0000005, own ? ip - 2 : ip, own ? ip - 2 : ip, [0, -1]);
  }
  if (code === 10) {
    if (at[0] === 0xf1) return make(0x80000004, ip + 1, ip + 1);
    return make(0xc000001d);
  }
  if (code === 0) return make(0xc0000096, ip - 1, ip - 1);
  if (access) {
    const kind = [17, 21, 25].includes(access.type) ? 8 : [20, 22, 23].includes(access.type) && access.type !== 23 ? 1 : 0;
    const operation = { 16: 0, 17: 1, 18: 8, 19: 0, 20: 1, 21: 8, 22: 1, 23: 0, 24: 8 }[access.type] ?? kind;
    if (m.guarded?.delete(access.address - (access.address % 4096))) {
      m.protect(access.address - (access.address % 4096), 4096, 7);
      return make(0x80000001, ip, ip, [operation, access.address]);
    }
    return make(0xc0000005, ip, ip, [operation, access.address]);
  }
  return make(0xc0000005, ip, ip, [0, -1]);
}

function writeRecord(m, { code, flags = 0, address = 0, parameters = [], chain = 0 }) {
  const { word } = m, bytes = new Uint8Array(m.is64 ? 0x98 : 0x50), at = m.alloca(bytes);
  m.put32(at, code); m.put32(at + 4, flags);
  m.putPtr(at + 8, chain); m.putPtr(at + 8 + word, address);
  m.put32(at + 8 + word * 2, parameters.length);
  const first = 8 + word * 2 + (m.is64 ? 8 : 4);
  parameters.slice(0, 15).forEach((value, i) => m.putPtr(at + first + i * word, value));
  return at;
}

export function readRecord(m, at) {
  const { word } = m, count = Math.min(m.u32(at + 8 + word * 2), 15), first = 8 + word * 2 + (m.is64 ? 8 : 4);
  return { code: m.u32(at), flags: m.u32(at + 4), chain: m.ptr(at + 8), address: m.ptr(at + 8 + word), parameters: Array.from({ length: count }, (_, i) => m.ptr(at + first + i * word)) };
}

const loadContext = (m, at) => new Context(m.is64, m.read(at, m.is64 ? 0x4d0 : 0x2cc));

export function* raise(m, record, context) {
  const contextAt = m.alloca(context.bytes);
  const recordAt = writeRecord(m, record);
  yield* dispatch(m, recordAt, contextAt);
}

export function* dispatch(m, record, contextAt) {
  const pair = new Uint8Array(m.word * 2), pointers = m.alloca(pair);
  m.putPtr(pointers, record); m.putPtr(pointers + m.word, contextAt);
  const code = m.u32(record);
  m.exceptions = (m.exceptions ?? 0) + 1;
  for (const handler of [...m.state.vectored]) {
    if (signed(yield { target: handler.target, args: [pointers] }) === -1) { resume(m, loadContext(m, contextAt)); return; }
  }
  const handled = yield* (m.is64 ? dispatch64 : dispatch32)(m, record, contextAt);
  if (handled) return;
  for (const handler of [...m.state.continueHandlers]) yield { target: handler.target, args: [pointers] };
  if ([0x406d1388, 0x40010006, 0x4001000a].includes(code)) { resume(m, loadContext(m, contextAt)); return; }
  if (m.state.unhandled) {
    const verdict = signed(yield { target: m.state.unhandled, args: [pointers] });
    if (verdict === -1) { resume(m, loadContext(m, contextAt)); return; }
  }
  const software = code === CXX || (code >>> 28 !== 0xc && code >>> 28 !== 0x8) || m.task.api;
  m.lastException = { code: code.toString(16), at: m.ptr(record + 8 + m.word).toString(16) };
  m.stop(software ? "exception" : "crash");
}

function lookup(m, pc) {
  const image = m.imageAt(pc);
  if (image) {
    const table = m.exceptionTable(image), { base } = image;
    let low = 0, high = table.length / 3 - 1;
    const rva = pc - base;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (rva < table[middle * 3]) high = middle - 1;
      else if (rva >= table[middle * 3 + 1]) low = middle + 1;
      else {
        let entry = { base, address: base + m.directoryOf(image, 3) + middle * 12, begin: table[middle * 3], end: table[middle * 3 + 1], info: table[middle * 3 + 2] };
        if (entry.info & 1) entry = readFunction(m, base, base + (entry.info & ~1));
        return entry;
      }
    }
  }
  for (const table of m.state.functionTables) {
    if (pc < table.base || pc >= table.end) continue;
    for (let i = 0; i < table.count; i++) {
      const entry = readFunction(m, table.base, table.address + i * 12);
      if (pc - table.base >= entry.begin && pc - table.base < entry.end) return entry;
    }
  }
  return null;
}
export const LAST_PLACES = [0x3ff80, 0x3ffa0];
const NESTED_PLACE = 0x3ffc0;
const readFunction = (m, base, address) => ({ base, address, begin: m.u32(address), end: m.u32(address + 4), info: m.u32(address + 8) });

export function lookupFunction(m, pc, baseOut) {
  const entry = lookup(m, pc);
  if (!entry) return 0;
  if (baseOut) m.putPtr(baseOut, entry.base);
  return entry.address;
}

const SLOTS = { 1: 2, 4: 2, 5: 3, 8: 2, 9: 3 };
function unwindOnce(m, entry, pc, context, wanted) {
  let current = entry, frame, machineFrame = false, info;
  for (let depth = 0; depth < 32; depth++) {
    const at = current.base + current.info, head = m.read(at, 4);
    info = { flags: head[0] >> 3, prolog: head[1], count: head[2], register: head[3] & 15, offset: (head[3] >> 4) * 16, at };
    const codes = m.read(at + 4, info.count * 2), offset = (pc - current.base - current.begin) >>> 0;
    const slot = (i) => codes[i * 2] | (codes[i * 2 + 1] << 8);
    if (frame === undefined) {
      let set = offset >= info.prolog || info.flags & 4;
      for (let i = 0; i < info.count && !set; i++) if ((codes[i * 2 + 1] & 15) === 3 && codes[i * 2] <= offset) set = true;
      frame = info.register && set ? context.get(X64[info.register]) - info.offset : context.get("RSP");
    }
    for (let i = 0; i < info.count;) {
      const kind = codes[i * 2 + 1] & 15, value = codes[i * 2 + 1] >> 4;
      const size = kind === 1 && value ? 3 : SLOTS[kind] ?? 1;
      const wide = () => slot(i + 1) + slot(i + 2) * 65536;
      if (codes[i * 2] <= offset) {
        const sp = context.get("RSP");
        if (kind === 0) { context.set(X64[value], m.big(sp)); context.set("RSP", sp + 8); }
        else if (kind === 1) context.set("RSP", sp + (value ? wide() : slot(i + 1) * 8));
        else if (kind === 2) context.set("RSP", sp + value * 8 + 8);
        else if (kind === 3) context.set("RSP", context.get(X64[info.register]) - info.offset);
        else if (kind === 4) context.set(X64[value], m.big(frame + slot(i + 1) * 8));
        else if (kind === 5) context.set(X64[value], m.big(frame + wide()));
        else if (kind === 8 || kind === 9) context.bytes.set(m.read(frame + (kind === 8 ? slot(i + 1) * 16 : wide()), 16), 0x1a0 + value * 16);
        else if (kind === 10) { const from = sp + (value ? 8 : 0); context.set("RIP", m.big(from)); context.set("RSP", m.big(from + 24)); machineFrame = true; }
      }
      i += size;
    }
    const trailer = at + 4 + ((info.count + 1) & ~1) * 2;
    if (info.flags & 4) { current = readFunction(m, current.base, trailer); continue; }
    let handler = 0, data = 0;
    if (info.flags & wanted && offset >= info.prolog) { handler = current.base + m.u32(trailer); data = trailer + 4; }
    if (!machineFrame) unwindLeaf(m, context);
    return { frame, handler, data };
  }
  throw new Error("bad guest read");
}
function unwindLeaf(m, context) {
  const sp = context.get("RSP");
  context.set("RIP", m.big(sp));
  context.set("RSP", sp + 8);
}

export function virtualUnwind(m, wanted, base, pc, entryAt, contextAt, dataOut, frameOut) {
  const context = loadContext(m, contextAt);
  const found = unwindOnce(m, readFunction(m, base, entryAt), pc, context, wanted);
  m.write(contextAt, context.bytes);
  if (dataOut) m.putPtr(dataOut, found.data);
  if (frameOut) m.putPtr(frameOut, found.frame);
  return found.handler;
}

function* walk(m, context, wanted) {
  for (let n = 0; n < MAX_FRAMES; n++) {
    const pc = context.get("RIP");
    if (pc === m.callbackReturn) {
      const sp = context.get("RSP") - 8;
      const call = m.current.callbacks.findLast((frame) => frame.sp === sp);
      if (!call) return;
      if (call.origin) context.bytes.set(call.origin.bytes);
      else { context.set("RIP", m.big(call.base)); context.set("RSP", call.base + 8); }
      continue;
    }
    if (!pc || pc === m.threadReturn) return;
    const before = context.copy();
    let entry, found;
    try {
      entry = lookup(m, pc);
      if (!entry) { unwindLeaf(m, context); continue; }
      found = unwindOnce(m, entry, pc, context, wanted);
    } catch (error) {
      if (/^bad guest/.test(error.message)) return;
      throw error;
    }
    yield { before, entry, ...found };
  }
}

const dispatcher = (m, at, { before, entry, frame, handler, data }, contextAt, targetIp = 0) => {
  [before.raw("RIP"), entry.base, entry.address, frame, targetIp, contextAt, handler, data, 0, 0].forEach((value, i) => m.put64(at + i * 8, value));
};

function* dispatch64(m, record, contextAt) {
  const context = loadContext(m, contextAt), unwound = m.alloca(context.bytes), at = m.alloca(new Uint8Array(0x50));
  for (const step of walk(m, context, 1)) {
    if (!step.handler) continue;
    m.write(unwound, context.bytes);
    dispatcher(m, at, step, unwound);
    const answer = signed(yield { target: step.handler, args: [record, step.frame, contextAt, at] });
    if (m.ended) return true;
    if (answer === 0) { resume(m, loadContext(m, contextAt)); return true; }
  }
  return false;
}

function* unwindFrames(m, start, targetFrame, record, targetIp = 0) {
  const context = start.copy(), unwound = m.alloca(context.bytes), at = m.alloca(new Uint8Array(0x50));
  for (const step of walk(m, context, 2)) {
    if (step.frame === targetFrame) return { step, unwound, at };
    if (targetFrame && step.frame > targetFrame && step.entry) break;
    if (!step.handler) continue;
    m.write(unwound, step.before.bytes);
    dispatcher(m, at, step, unwound, targetIp);
    yield { target: step.handler, args: [record, step.frame, unwound, at] };
  }
  return null;
}

export function* unwindTo(m, start, targetFrame, targetIp, recordAt, value) {
  const given = recordAt ? readRecord(m, recordAt) : { code: 0xc0000027, address: start.get(start.ip), parameters: [] };
  const record = writeRecord(m, { ...given, flags: (given.flags ?? 0) | (targetFrame ? UNWINDING : UNWINDING | EXITING) });
  const found = yield* unwindFrames(m, start, targetFrame, record, targetIp);
  if (!found) { m.stop("exception"); return; }
  const { step, unwound, at } = found;
  if (step.handler) {
    m.put32(record + 4, m.u32(record + 4) | TARGET);
    m.write(unwound, step.before.bytes);
    dispatcher(m, at, step, unwound, targetIp);
    yield { target: step.handler, args: [record, step.frame, unwound, at] };
  }
  const context = step.before;
  context.set("RAX", value);
  if (given.code === CONSOLIDATE && given.parameters.length) {
    const next = yield { target: given.parameters[0], args: [record], origin: context };
    context.set("RIP", next);
  } else context.set("RIP", targetIp);
  resume(m, context);
}

export function* cSpecificHandler(m, record, frame, contextAt, at) {
  const caller = callerContext(m);
  const { code, flags } = readRecord(m, record);
  const base = m.ptr(at + 8), data = m.ptr(at + 56), pc = m.ptr(at) - base, first = m.u32(at + 72);
  const scopes = Array.from({ length: Math.min(m.u32(data), 4096) }, (_, i) => [0, 4, 8, 12].map((o) => m.u32(data + 4 + i * 16 + o)));
  if (!(flags & ANY_UNWIND)) {
    const pointers = m.alloca(new Uint8Array(16));
    m.putPtr(pointers, record); m.putPtr(pointers + 8, contextAt);
    for (const [begin, end, filter, target] of scopes.slice(first)) {
      if (pc < begin || pc >= end || !target) continue;
      const verdict = filter === 1 ? 1 : signed(yield { target: base + filter, args: [pointers, frame] });
      if (verdict < 0) return 0;
      if (verdict > 0) { yield* unwindTo(m, caller, frame, base + target, record, code); return undefined; }
    }
    return 1;
  }
  const targetPc = m.ptr(at + 32) - base;
  for (let i = first; i < scopes.length; i++) {
    const [begin, end, handler, target] = scopes[i];
    if (pc < begin || pc >= end) continue;
    if (flags & TARGET && targetPc >= begin && targetPc < end) break;
    if (target) continue;
    m.put32(at + 72, i + 1);
    yield { target: base + handler, args: [1, frame] };
  }
  return 1;
}

const chain = (m) => m.ptr(m.current.teb);
const nestedHandler = (m) => m.modules.get("ntdll.dll") + NESTED_PLACE;
export const lastHandlers = (m) => LAST_PLACES.map((place) => m.modules.get("ntdll.dll") + place);
const isOwnHandler = (m, handler) => handler === nestedHandler(m) || lastHandlers(m).includes(handler);
function* dispatch32(m, record, contextAt) {
  const spare = m.alloca(new Uint8Array(4));
  let node = chain(m);
  for (let n = 0; n < MAX_FRAMES && node && node !== 0xffffffff; n++) {
    const next = m.ptr(node), handler = m.ptr(node + 4);
    if (isOwnHandler(m, handler)) { node = next; continue; }
    const around = chain(m), inner = m.alloca(new Uint8Array(12));
    m.putPtr(inner, around); m.putPtr(inner + 4, nestedHandler(m)); m.putPtr(inner + 8, node);
    m.putPtr(m.current.teb, inner);
    const answer = signed(yield { target: handler, args: [record, node, contextAt, spare], cdecl: true });
    if (m.ended) return true;
    m.putPtr(m.current.teb, around);
    if (answer === 0) { resume(m, loadContext(m, contextAt)); return true; }
    node = next;
  }
  return false;
}

export function* unwindChain(m, target, recordAt) {
  const given = recordAt ? readRecord(m, recordAt) : { code: 0xc0000027, parameters: [] };
  const record = writeRecord(m, { ...given, flags: (given.flags ?? 0) | (target ? UNWINDING : UNWINDING | EXITING) });
  const contextAt = m.alloca(capture(m).bytes), spare = m.alloca(new Uint8Array(4));
  for (let n = 0; n < MAX_FRAMES; n++) {
    const node = chain(m);
    if (!node || node === 0xffffffff || node === target || (target && node > target)) return;
    const next = m.ptr(node);
    if (!isOwnHandler(m, m.ptr(node + 4))) yield { target: m.ptr(node + 4), args: [record, node, contextAt, spare], cdecl: true };
    m.putPtr(m.current.teb, next);
  }
}

export function* unwind32(m, target, recordAt, value) {
  const caller = callerContext(m);
  yield* unwindChain(m, target, recordAt);
  caller.set("EAX", value);
  resume(m, caller);
}

export function* leaveScopes(m, node, table, none, stop) {
  for (let n = 0; n < MAX_FRAMES; n++) {
    const level = m.u32(node + 12);
    if (level === none || level === stop) return;
    const [outer, filter, handler] = [0, 4, 8].map((o) => m.u32(table + level * 12 + o));
    m.put32(node + 12, outer);
    if (!filter) yield { target: handler, args: [], registers: { EBP: node + 16 } };
  }
}

export function* exceptHandler(m, record, node, contextAt, cookieAt) {
  const four = cookieAt !== undefined, none = four ? 0xfffffffe : 0xffffffff;
  const table = four ? ((m.u32(node + 8) ^ m.u32(cookieAt)) >>> 0) + 16 : m.u32(node + 8);
  if (m.u32(record + 4) & ANY_UNWIND) { yield* leaveScopes(m, node, table, none, none); return 1; }
  const pointers = m.alloca(new Uint8Array(8));
  m.putPtr(pointers, record); m.putPtr(pointers + 4, contextAt);
  m.putPtr(node - 4, pointers);
  let level = m.u32(node + 12);
  for (let n = 0; n < MAX_FRAMES && level !== none; n++) {
    const [outer, filter, handler] = [0, 4, 8].map((o) => m.u32(table + level * 12 + o));
    if (filter) {
      const verdict = signed(yield { target: filter, args: [], registers: { EBP: node + 16 } });
      if (verdict < 0) return 0;
      if (verdict > 0) {
        yield* unwindChain(m, node, record);
        yield* leaveScopes(m, node, table, none, level);
        m.put32(node + 12, outer);
        const context = loadContext(m, contextAt);
        context.set("EBP", node + 16);
        context.set("ESP", m.ptr(node - 8));
        context.set("EIP", handler);
        resume(m, context);
        return undefined;
      }
    }
    level = outer;
  }
  return 1;
}

function compressed(m, cursor) {
  const first = m.u8(cursor.at);
  const size = (first & 1) === 0 ? 1 : (first & 3) === 1 ? 2 : (first & 7) === 3 ? 3 : (first & 15) === 7 ? 4 : 5;
  const bytes = m.read(cursor.at, size);
  cursor.at += size;
  if (size === 5) return new DataView(bytes.buffer).getUint32(1, true);
  let value = 0;
  for (let i = size - 1; i >= 0; i--) value = value * 256 + bytes[i];
  return Math.floor(value / 2 ** size);
}
const nextInt = (m, cursor) => { const value = m.u32(cursor.at) | 0; cursor.at += 4; return value; };

function functionInfo3(m, base, at) {
  const field = (n) => m.u32(at + n * 4) | 0;
  const pointer = (value) => (value ? base + (m.is64 ? value : value >>> 0) : 0);
  const states = Math.min(field(1), 20000), size = m.is64 ? 20 : 16;
  const unwindMap = pointer(field(2)), tryMap = pointer(field(4)), ipMap = pointer(field(6));
  return {
    synchronous: m.u32(at) >= 0x19930522 && (field(m.is64 ? 9 : 8) & 1) !== 0,
    action: (state) => ({ to: m.u32(unwindMap + state * 8) | 0, target: pointer(m.u32(unwindMap + state * 8 + 4) | 0) }),
    states,
    tries: Array.from({ length: Math.min(field(3), 4096) }, (_, i) => {
      const block = tryMap + i * 20, handlers = pointer(m.u32(block + 16) | 0);
      return {
        low: m.u32(block) | 0, high: m.u32(block + 4) | 0,
        handlers: Array.from({ length: Math.min(m.u32(block + 12), 256) }, (_, n) => {
          const entry = handlers + n * size;
          return { adjectives: m.u32(entry), type: pointer(m.u32(entry + 4) | 0), object: m.u32(entry + 8) | 0, target: pointer(m.u32(entry + 12) | 0), frame: m.is64 ? m.u32(entry + 16) : 0, next: [] };
        }),
      };
    }),
    stateOf: (rva) => {
      let state = -1;
      for (let i = 0; i < field(5); i++) { if (m.u32(ipMap + i * 8) > rva) break; state = m.u32(ipMap + i * 8 + 4) | 0; }
      return state;
    },
  };
}

function functionInfo4(m, base, at, begin) {
  const cursor = { at }, head = m.u8(cursor.at++);
  if (head & 4) compressed(m, cursor);
  const unwindMap = head & 8 ? base + nextInt(m, cursor) : 0;
  const tryMap = head & 16 ? base + nextInt(m, cursor) : 0;
  let ipMap = base + nextInt(m, cursor);
  if (head & 2) {
    const segments = { at: ipMap };
    ipMap = 0;
    for (let n = compressed(m, segments); n > 0; n--) { const start = nextInt(m, segments), to = nextInt(m, segments); if (start === begin) ipMap = base + to; }
  }
  const info = { synchronous: (head & 32) !== 0, tries: [], parentFrame: head & 1 ? compressed(m, cursor) : undefined };
  let actions;
  const loadActions = () => {
    actions = [];
    if (!unwindMap) return;
    const list = { at: unwindMap }, places = new Map();
    for (let n = compressed(m, list), i = 0; i < n && i < 20000; i++) {
      const start = list.at, value = compressed(m, list), kind = value & 3, back = value >>> 2;
      const entry = { kind, target: 0, object: 0, to: places.get(start - back) ?? -1 };
      if (kind) entry.target = base + nextInt(m, list);
      if (kind === 1 || kind === 2) entry.object = compressed(m, list);
      places.set(start, i);
      actions.push(entry);
    }
  };
  info.action = (state) => { if (!actions) loadActions(); return actions[state] ?? { to: -1, target: 0 }; };
  if (tryMap) {
    const list = { at: tryMap };
    for (let n = compressed(m, list); n > 0 && info.tries.length < 4096; n--) {
      const block = { low: compressed(m, list), high: compressed(m, list), last: compressed(m, list), handlers: [] };
      const entries = { at: base + nextInt(m, list) };
      for (let k = compressed(m, entries); k > 0 && block.handlers.length < 256; k--) {
        const flags = m.u8(entries.at++);
        const entry = { adjectives: flags & 1 ? compressed(m, entries) : 0, type: flags & 2 ? base + nextInt(m, entries) : 0, object: flags & 4 ? compressed(m, entries) : 0, target: base + nextInt(m, entries), next: [] };
        for (let i = (flags >> 4) & 3; i > 0; i--) entry.next.push(flags & 8 ? base + nextInt(m, entries) : base + begin + compressed(m, entries));
        block.handlers.push(entry);
      }
      info.tries.push(block);
    }
  }
  info.stateOf = (rva) => {
    if (!ipMap) return -1;
    const list = { at: ipMap };
    let state = -1, address = begin;
    for (let n = compressed(m, list); n > 0; n--) { address += compressed(m, list); const next = compressed(m, list) - 1; if (address > rva) break; state = next; }
    return state;
  };
  return info;
}

function* runActions(m, info, from, to, frame) {
  for (let state = from, n = 0; state > to && state >= 0 && n < 20000; n++) {
    const action = info.action(state);
    if (action.target) {
      const place = action.kind === 1 ? frame + action.object : action.kind === 2 ? m.ptr(frame + action.object) : 0;
      yield m.is64 ? { target: action.target, args: [place, frame] } : { target: action.target, args: [], registers: { EBP: frame } };
    }
    if (action.to >= state) return;
    state = action.to;
  }
}

function matches(m, handler, thrown) {
  if (!handler.type || !m.u8(handler.type + m.word * 2)) return { any: true };
  if (!thrown) return null;
  const wanted = m.string(handler.type + m.word * 2, false, 1024);
  for (const type of thrown.types) if (type.descriptor === handler.type || type.name === wanted) return type;
  return null;
}

function thrownObject(m, record) {
  const [, object, info, base = 0] = record.parameters;
  if (!info) return null;
  const pointer = (at) => { const value = m.u32(at); return value ? (m.is64 ? base + value : value) : 0; };
  const list = pointer(info + 12);
  return {
    object, info, base, destroy: pointer(info + 4),
    types: Array.from({ length: list ? Math.min(m.u32(list), 64) : 0 }, (_, i) => {
      const at = pointer(list + 4 + i * 4), descriptor = pointer(at + 4);
      return { flags: m.u32(at), descriptor, name: m.string(descriptor + m.word * 2, false, 1024), shift: [8, 12, 16].map((o) => m.u32(at + o) | 0), size: m.u32(at + 20), copy: pointer(at + 24) };
    }),
  };
}

const adjust = (m, object, [member, table, index]) => {
  let at = object + member;
  if (table >= 0) { at += table; at += m.u32(m.ptr(at) + index) | 0; }
  return at;
};

function* giveObject(m, handler, type, thrown, frame) {
  if (!handler.object || type.any || !thrown) return;
  const to = frame + handler.object;
  if (handler.adjectives & 8) { m.putPtr(to, adjust(m, thrown.object, type.shift)); return; }
  if (type.flags & 1) {
    m.write(to, m.read(thrown.object, Math.min(type.size, 65536)));
    if (type.size === m.word && m.ptr(to) > 0x10000) m.putPtr(to, adjust(m, m.ptr(to), type.shift));
    return;
  }
  const from = adjust(m, thrown.object, type.shift);
  if (!type.copy) { m.write(to, m.read(from, Math.min(type.size, 65536))); return; }
  yield m.is64 ? { target: type.copy, args: type.flags & 4 ? [to, from, 1] : [to, from] } : { target: type.copy, args: type.flags & 4 ? [from, 1] : [from], registers: { ECX: to } };
}

function chooseHandler(m, info, state, record, thrown) {
  for (const block of info.tries) {
    if (state < block.low || state > block.high) continue;
    for (const handler of block.handlers) {
      if (record.code !== CXX && (info.synchronous || handler.type)) continue;
      const type = matches(m, handler, thrown);
      if (type) return { block, handler, type };
    }
  }
  return null;
}

function* enterCatch(m, { handler, record, thrown, frame, origin, state }) {
  const thread = m.current, entry = { record, sp: m.reg(m.sp), state, frame, thrown };
  thread.catches.push(entry);
  const next = yield m.is64 ? { target: handler.target, args: [0, frame], origin } : { target: handler.target, args: [], registers: { EBP: frame } };
  const at = thread.catches.indexOf(entry);
  if (at >= 0) thread.catches.splice(at, 1);
  if (thrown?.destroy && !entry.thrownAgain) yield m.is64 ? { target: thrown.destroy, args: [thrown.object] } : { target: thrown.destroy, args: [], registers: { ECX: thrown.object } };
  return next;
}

export function* cxxHandler64(m, recordAt, frame, contextAt, at, version) {
  const caller = callerContext(m), record = readRecord(m, recordAt);
  const base = m.ptr(at + 8), begin = m.u32(m.ptr(at + 16)), pc = m.ptr(at) - base, data = base + m.u32(m.ptr(at + 56));
  const info = version === 4 ? functionInfo4(m, base, data, begin) : functionInfo3(m, base, data);
  let home = frame;
  if (info.parentFrame !== undefined) home = m.ptr(frame + info.parentFrame);
  else if (version !== 4) for (const block of info.tries) for (const handler of block.handlers) if (handler.target === base + begin) home = m.ptr(frame + handler.frame);
  const active = m.current.catches.findLast((entry) => entry.frame === home && home === frame);
  const state = active ? active.state : info.stateOf(pc);
  if (record.flags & ANY_UNWIND) { yield* runActions(m, info, state, -1, home); return 1; }
  if (!info.tries.length) return 1;
  const thrown = record.code === CXX ? thrownObject(m, record) : null;
  const found = chooseHandler(m, info, state, record, thrown);
  if (!found) return 1;
  yield* giveObject(m, found.handler, found.type, thrown, home);
  const unwinding = writeRecord(m, { ...record, flags: record.flags | UNWINDING });
  const reached = yield* unwindFrames(m, caller, frame, unwinding);
  if (!reached) { m.stop("exception"); return undefined; }
  yield* runActions(m, info, state, found.block.low, home);
  const context = reached.step.before;
  const next = yield* enterCatch(m, { handler: found.handler, record, thrown, frame: home, origin: context, state: found.block.high + 1 });
  context.set("RIP", found.handler.next.length && next < 16 ? found.handler.next[next] : next);
  resume(m, context);
  return undefined;
}

export function* cxxHandler32(m, recordAt, node, contextAt, infoAt) {
  const record = readRecord(m, recordAt), info = functionInfo3(m, 0, infoAt), frame = node + 12;
  const state = m.u32(node + 8) | 0;
  if (record.flags & ANY_UNWIND) { yield* runActions(m, info, state, -1, frame); m.put32(node + 8, -1); return 1; }
  if (!info.tries.length) return 1;
  const thrown = record.code === CXX ? thrownObject(m, record) : null;
  const found = chooseHandler(m, info, state, record, thrown);
  if (!found) return 1;
  yield* giveObject(m, found.handler, found.type, thrown, frame);
  yield* unwindChain(m, node, recordAt);
  yield* runActions(m, info, state, found.block.low, frame);
  m.put32(node + 8, found.block.high + 1);
  const next = yield* enterCatch(m, { handler: found.handler, record, thrown, frame, state: found.block.high + 1 });
  const context = loadContext(m, contextAt);
  context.set("EBP", frame);
  context.set("ESP", m.ptr(node - 4));
  context.set("EIP", next);
  resume(m, context);
  return undefined;
}

export function* throwObject(m, object, info, base) {
  let parameters = [0x19930520, object, info];
  if (m.is64) parameters.push(info ? base ?? m.imageAt(info)?.base ?? m.base : 0);
  if (!info) {
    const active = m.current.catches.at(-1);
    if (!active) { m.stop("exception"); return; }
    active.thrownAgain = true;
    parameters = active.record.parameters;
  }
  const context = callerContext(m);
  yield* raise(m, { code: CXX, flags: 1, address: context.get(context.ip), parameters }, context);
}

export function* raiseFromCaller(m, code, flags, parameters) {
  const context = callerContext(m);
  yield* raise(m, { code, flags: flags & 1, address: context.get(context.ip), parameters }, context);
}

export function* raiseRecord(m, at) {
  const context = callerContext(m), record = readRecord(m, at);
  yield* raise(m, { ...record, address: context.get(context.ip) }, context);
}
