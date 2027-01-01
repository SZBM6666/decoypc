import { APIS } from "./winapi.js";
import { Arr, Box, Del, Fn, Obj, Ref, VT, Val } from "./dotnet-types.js";
import { Guid } from "./dotnet-core.js";
import { Halt } from "./shells.js";
import { Family } from "./processes.js";
import { EPOCH } from "./kernel.js";

const REAL = 260, START = Number(EPOCH / 10000n) - 11644473600000;
class Unfit extends Error {}
class Handles extends Map {
  constructor(vm) { super(); this.vm = vm; }
}
class Desk {
  constructor(vm) {
    this.vm = vm; this.pc = vm.pc; this.program = vm.pc.program; this.is64 = vm.types.pointer === 8; this.word = vm.types.pointer; this.id = 4321; this.launchedAs = ""; this.extraArguments = vm.commandLine ?? ""; this.options = {};
    this.world = { locale: "en-US", language: 0x409, get clockShift() { return vm.date().getTime() - START - vm.now(); }, admin: true }; this.handles = new Handles(vm); this.nextHandle = 0x10100; this.allocations = new Map(); this.threads = []; this.loadOrder = []; this.base = 0x400000; this.imageSize = 0x20000; this.asked = new Set(); this.unknown = new Set(); this.missingFiles = new Set(); this.modules = new Map(); this.libraries = new Map(); this.regions = [];
    this.state = { tick: 5400000, skipped: 0, heapFree: new Map(), tls: 0, random: 0x1234567, vectored: [], continueHandlers: [], functionTables: [], unhandled: 0, lastError: 0, folder: vm.proc.cwd };
    this.processHeap = 0x650000; this.apiCalls = 0; this.blocks = 0; this.family = new Family(this);
  }
  get isAdmin() { return true; }
  region(at) { return this.vm.memory.find(at); }
  read(at, size) { return this.vm.memory.take(at, size); }
  tryRead(at, size) { try { return this.read(at, size); } catch { return null; } }
  write(at, data) { this.vm.memory.put(at, data); }
  view(at, size) { const b = this.read(at, size); return new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8(at) { return this.read(at, 1)[0]; }
  u16(at) { return this.view(at, 2).getUint16(0, true); }
  u32(at) { return this.view(at, 4).getUint32(0, true); }
  big(at) { return this.view(at, 8).getBigUint64(0, true); }
  ptr(at) { return this.is64 ? Number(BigInt.asIntN(64, this.big(at))) : this.u32(at); }
  put16(at, v) { this.write(at, Uint8Array.of(v & 255, (v >> 8) & 255)); }
  put32(at, v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, Number(BigInt.asIntN(32, BigInt(v))), true); this.write(at, b); }
  put64(at, v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigInt64(0, BigInt.asIntN(64, BigInt(v)), true); this.write(at, b); }
  putPtr(at, v) { if (this.is64) this.put64(at, v); else this.put32(at, v); }
  string(at, wide) { return at ? at > 0 && at < 0x10000 ? `#${at}` : this.vm.memory.text(at, Boolean(wide)) : ""; }
  encode(text, wide, end = true) { const all = end ? `${text}\0` : text; if (!wide) return new TextEncoder().encode(all); const out = new Uint8Array(all.length * 2); for (let i = 0; i < all.length; i++) { out[i * 2] = all.charCodeAt(i) & 255; out[i * 2 + 1] = all.charCodeAt(i) >> 8; } return out; }
  putString(at, text, wide) { this.write(at, this.encode(text, wide)); }
  alloc(size) { const at = this.vm.memory.reserve(size); this.allocations.set(at, size); return at; }
  free(at) { this.allocations.delete(at); this.vm.memory.free(at); }
  newString(text, wide) { const data = this.encode(text, wide), at = this.alloc(data.length); this.write(at, data); return at; }
  open(object) { const handle = this.nextHandle; this.nextHandle += 4; this.handles.set(handle, object); return handle; }
  now() { return this.state.tick + this.vm.now(); }
  passTime(ms) { this.vm.skip(ms); }
  askTime() { return this.now(); }
  setLastError(code) { this.state.lastError = code; this.vm.lastError = code; }
  lastError() { return this.state.lastError; }
  noteText() {}
  isListed() { return true; }
  isSystem() { return true; }
  exists(name) { return Boolean(APIS[name]); }
  moduleBase(name) { return this.vm.memory.module(name); }
  commandLine() { return `"${this.program}"${this.extraArguments ? ` ${this.extraArguments}` : ""}`; }
}
class Asked {
  constructor(desk, name, wide, values, thread) { this.m = desk; this.pc = desk.pc; this.name = name; this.wide = wide; this.values = values; this.thread = thread; }
  keep() {}
  n(i) { return Number(this.values[i] ?? 0); }
  d(i) { return Number(BigInt.asUintN(32, BigInt(Math.trunc(Number(this.values[i] ?? 0))))); }
  big(i) { return BigInt.asUintN(64, BigInt(this.values[i] ?? 0)); }
  long(v) { return v; }
  f(i) { return Number(this.values[i] ?? 0); }
  real(v) { return v; }
  s(i, wide = this.wide) { return this.text(this.n(i), wide); }
  text(at, wide = this.wide) { return this.m.string(at, wide); }
  data(at, size) { return at && size > 0 ? this.m.read(at, Math.min(size, 16 * 1024 * 1024)) : new Uint8Array(); }
  fail(code, value = 0) { this.m.setLastError(code); return value; }
  later() { throw new Unfit(); }
  wait() { throw new Unfit(); }
}
const laid = (vm, t) => { vm.types.layout(t); if (t.bytes === undefined) return null; return (t.flat ??= Object.create(t, { k: { value: VT }, value: { value: true } })); };
function lower(vm, v, wide, after) {
  const { memory } = vm;
  if (v === null || v === undefined) return 0;
  if (typeof v === "number" || typeof v === "bigint") return v;
  if (typeof v === "string") { const data = vm.desk.encode(v, wide), at = memory.reserve(data.length); memory.put(at, data); return at; }
  if (v instanceof Fn || v instanceof Del) throw new Unfit();
  if (v instanceof Ref && v.t?.code !== 14) return memory.address(v);
  if (v instanceof Guid) { const at = memory.reserve(16); memory.put(at, memory.encode(v, vm.type("System.Guid"))); return at; }
  if (v instanceof Val) { if (v.f.length === 1 && typeof v.f[0] !== "object") return v.f[0]; const at = memory.reserve(vm.types.size(v.t)); memory.put(at, memory.encode(v, v.t)); return at; }
  if (v instanceof Box) return memory.address(v);
  if (v instanceof Arr) {
    if (v.t.elem.code === 3) { const step = wide ? 2 : 1, at = memory.reserve(v.a.length * step + step), text = String.fromCharCode(...v.a); memory.put(at, vm.desk.encode(text, wide, false)); after.push(() => { const b = memory.take(at, v.a.length * step); for (let i = 0; i < v.a.length; i++) v.a[i] = wide ? b[i * 2] | (b[i * 2 + 1] << 8) : b[i]; }); return at; }
    return memory.address(v);
  }
  if (v instanceof Obj && v.n && "s" in v.n) { const room = Math.max(REAL, v.n.room ?? 0, v.n.s.length) + 1, step = wide ? 2 : 1, at = memory.reserve(room * step); memory.put(at, vm.desk.encode(v.n.s, wide)); after.push(() => { v.n.s = memory.text(at, wide); }); return at; }
  if (v instanceof Obj && v.n && ("handle" in v.n || "h" in v.n)) return memory.address(v);
  if (v instanceof Obj && v.t.row) { const t = laid(vm, v.t); if (!t) throw new Unfit(); const at = memory.reserve(v.t.bytes); memory.put(at, memory.encode(v, t)); after.push(() => { const made = memory.decode(memory.take(at, v.t.bytes), t); for (let i = 0; i < made.f.length; i++) v.f[i] = made.f[i]; }); return at; }
  throw new Unfit();
}
export function bridged(vm, name, args, wide) {
  const plain = name.replace(/[AW]$/, ""), found = [...(wide ? [`${name}W`, name] : [name, `${name}A`]), `${plain}${wide ? "W" : "A"}`].find((n) => Object.hasOwn(APIS, n));
  if (!found) return undefined;
  const handler = APIS[found][1], text = /W$/.test(found) ? true : /A$/.test(found) && Object.hasOwn(APIS, `${found.slice(0, -1)}W`) ? false : wide;
  if (handler.constructor.name !== "Function") return undefined;
  const desk = (vm.desk ??= new Desk(vm)), after = [];
  try {
    const values = args.map((v) => lower(vm, v, text, after)), call = new Asked(desk, found, text, values, (vm.thread.desk ??= { id: vm.thread.id, done: false, teb: 0 }));
    desk.apiCalls++; desk.state.lastError = 0; vm.lastError = 0;
    const out = handler(call);
    if (out !== null && typeof out === "object") return undefined;
    for (const back of after) back();
    vm.lastError = desk.state.lastError;
    return out ?? 0;
  } catch (error) { if (error instanceof Halt || error?.value) throw error; if (!(error instanceof Unfit) && !(error instanceof TypeError) && !(error instanceof RangeError)) throw error; if (vm.debugBridge) vm.debugBridge(found, error); return undefined; }
}
