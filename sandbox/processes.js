import { parsePe } from "../core/pe.js";
import { ENVIRONMENT } from "./pc.js";
import { Context } from "./exceptions.js";
import { startsWithWindows } from "./startup.js";

const MOST = 16;
const FIRST_ID = 0x2224;

const runnable = (data, library = false) => {
  if (!data || data.length < 1024 || data[0] !== 0x4d || data[1] !== 0x5a) return null;
  const pe = parsePe(data);
  if (!pe || pe.isDll !== library || pe.isDotNet || !pe.sections.length) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), machine = view.getUint16(view.getUint32(60, true) + 4, true);
  return machine === 0x8664 || machine === 0x14c ? pe : null;
};

export function splitCommand(command, exists) {
  const quoted = command.match(/^\s*"([^"]+)"\s*([\s\S]*)$/);
  if (quoted) return quoted[1];
  const parts = command.trim().split(/\s+/);
  for (let n = 1; n <= Math.min(parts.length, 12); n++) { const path = parts.slice(0, n).join(" "); if (exists(path)) return path; }
  return parts[0] ?? "";
}

export function makeHost(is64) {
  const out = new Uint8Array(0x400), v = new DataView(out.buffer), optional = 0x98, table = optional + (is64 ? 0xf0 : 0xe0);
  v.setUint16(0, 0x5a4d, true); v.setUint32(60, 0x80, true); v.setUint32(0x80, 0x4550, true);
  v.setUint16(0x84, is64 ? 0x8664 : 0x14c, true); v.setUint16(0x86, 1, true); v.setUint16(0x94, is64 ? 0xf0 : 0xe0, true); v.setUint16(0x96, is64 ? 0x22 : 0x102, true);
  v.setUint16(optional, is64 ? 0x20b : 0x10b, true); v.setUint32(optional + 16, 0x1000, true);
  if (is64) v.setBigUint64(optional + 24, 0x140000000n, true); else v.setUint32(optional + 28, 0x400000, true);
  v.setUint32(optional + 32, 0x1000, true); v.setUint32(optional + 36, 0x200, true); v.setUint32(optional + 56, 0x2000, true); v.setUint32(optional + 60, 0x200, true);
  v.setUint16(optional + 68, 2, true); v.setUint32(optional + (is64 ? 108 : 92), 16, true);
  [46, 116, 101, 120, 116].forEach((b, i) => { out[table + i] = b; });
  [0x1000, 0x1000, 0x200, 0x200].forEach((n, i) => v.setUint32(table + 8 + i * 4, n, true));
  v.setUint32(table + 36, 0x60000020, true);
  out[0x200] = 0xc3;
  return out;
}

export class Family {
  constructor(root, openEngine, create) {
    this.root = root;
    this.openEngine = openEngine;
    this.create = create;
    this.machines = [root];
    this.queue = [];
    this.counts = new Map();
    this.nextId = FIRST_ID;
    this.programs = new Map([[root.program.toLowerCase(), root.bytes]]);
    root.pc.programs = this.programs;
    root.pc.starter = (command, options) => this.request(command, options);
  }

  find(path, folder) {
    const { pc } = this.root, names = /\.[a-z0-9]{1,4}$/i.test(path) ? [path] : [path, `${path}.exe`];
    const places = /[\\/]/.test(path) ? [""] : [folder, this.active?.program.replace(/\\[^\\]+$/, "")].filter(Boolean);
    for (const place of places) for (const name of names) {
      const full = pc.normalize(place ? `${place}\\${name}` : name), data = pc.files.get(full.toLowerCase())?.data ?? this.programs.get(full.toLowerCase());
      if (runnable(data)) return { path: full, data };
    }
    return null;
  }

  hosted(command, folder) {
    const [, tool, rest] = command.match(/^\s*"?(?:[^"]*\\)?(rundll32|regsvr32)(?:\.exe)?"?\s+([\s\S]+)$/i) ?? [];
    if (!tool) return null;
    const register = /^regsvr32$/i.test(tool), [, quoted, bare, wanted, words] = (register ? rest.replace(/(^|\s)[/-][a-z](?::\S*)?(?=\s|$)/gi, " ").trim() : rest).match(register ? /^(?:"([^"]+)"|(.+))()()/ : /^(?:"([^"]+)"|([^,]+?))\s*(?:[,\s]\s*([#\w@?]+))?(?:\s+([\s\S]*))?$/) ?? [];
    const path = quoted ?? bare;
    if (!path) return null;
    const { pc } = this.root, places = /[\\/]/.test(path) ? [""] : [folder, this.active?.program.replace(/\\[^\\]+$/, ""), "C:\\Windows\\System32"].filter(Boolean);
    const parts = register && !quoted ? path.split(/(?<=\S)(?=\s)/) : [path], starts = parts.map((_, i) => parts.slice(0, i + 1).join("")).slice(0, 40);
    for (const start of starts) for (const place of places) for (const name of [start, `${start}.dll`]) {
      const full = pc.normalize(place ? `${place}\\${name}` : name), data = pc.files.get(full.toLowerCase())?.data ?? this.programs.get(full.toLowerCase());
      if (runnable(data, true)) return { path: full, data, wanted: register ? "DllRegisterServer" : wanted || undefined, words };
    }
    return null;
  }

  library(path, wanted) {
    const { pc } = this.root, full = pc.normalize(path), data = pc.files.get(full.toLowerCase())?.data ?? this.programs.get(full.toLowerCase());
    return runnable(data, true) ? { path: full, data, wanted } : null;
  }

  restart() {
    const { root } = this, { pc } = root;
    if (this.restarted || root.ended !== "finished" || !this.openEngine) return false;
    this.restarted = performance.now();
    const before = new Set(this.machines.map((m) => m.program.toLowerCase()));
    this.use(root);
    this.counts.clear();
    for (const { line, ...options } of startsWithWindows(pc)) {
      const path = (options.library || splitCommand(line, (name) => this.find(name, null))).toLowerCase();
      if (!before.has(pc.normalize(path).toLowerCase())) this.request(line, { ...options, booted: true });
    }
    if (this.queue.length) pc.log("info", "Restarted the fake PC", "To see what the programs do that now start with Windows.");
    return this.queue.length > 0;
  }

  request(command, { application = "", suspended = false, folder, variables, inherit = false, standard = null, title = "", admin, service, library, wanted, booted } = {}) {
    if (!this.openEngine) return null;
    const parent = this.active ?? this.root, near = folder || parent.state.folder;
    const program = library ? this.library(library, wanted) : this.find(application || splitCommand(command, (path) => this.find(path, near)), near) ?? this.hosted(command, near);
    if (!program && !suspended) return null;
    if (program && !service && !booted) this.root.pc.startsOwn(program.path);
    if (!program && (service || booted)) return null;
    const line = command || `"${application}"`, key = line.toLowerCase(), times = this.counts.get(key) ?? 0;
    if (this.machines.length + this.queue.length >= MOST || times >= 3) return null;
    this.counts.set(key, times + 1);
    const process = { kind: "process", name: title || line, id: this.nextId, own: false, waiting: true };
    this.nextId += 4;
    this.queue.push({ process, program: program ?? { path: application || splitCommand(command, () => false), data: makeHost(parent.is64) }, line, suspended, folder: near, variables: variables ?? parent.state.variables, admin: admin ?? parent.state.admin, inherit, standard, parent, host: !program, service, booted });
    return process;
  }

  async startQueued() {
    while (this.queue.length) {
      const { process, program, line, suspended, folder, variables, admin, inherit, standard, parent, host, service, booted } = this.queue.shift();
      try {
        this.use(null, program.path);
        const machine = this.create(await this.openEngine(), program.data, { program: program.path, commandLine: line, id: process.id, folder, variables, host, wanted: program.wanted, words: program.words });
        machine.family = this;
        machine.parent = parent;
        machine.state.admin = admin;
        machine.state.named = booted ? (this.afterRestart ??= new Map()) : parent.state.named ??= new Map();
        machine.state.service = service;
        machine.booted = booted || parent.booted;
        if (inherit || standard) { machine.handles = new Map(parent.handles); machine.nextHandle = Math.max(machine.nextHandle, parent.nextHandle); machine.standard = standard; }
        machine.state.skipped = parent.state.skipped;
        this.programs.set(program.path.toLowerCase(), program.data);
        this.machines.push(machine);
        process.child = machine;
        machine.process = process;
        machine.held = suspended;
        machine.begin();
      } catch (error) { this.root.problems.push(`child: ${error.stack ?? error}`); }
      process.waiting = false;
    }
  }

  use(machine, program = machine.program) {
    this.active = machine;
    const { pc } = this.root;
    pc.program = program;
    pc.folder = machine?.state.folder ?? null;
  }

  async run(tick) {
    const { root } = this, started = performance.now(), own = root.program;
    let lastTick = started;
    this.use(root);
    root.begin();
    for (;;) {
      if (this.queue.length) await this.startQueued();
      const alive = this.machines.filter((m) => !m.ended);
      if (!alive.length) { if (performance.now() - started < root.budget - 3000 && this.restart()) continue; break; }
      let busy = false;
      for (const machine of alive) {
        const now = performance.now();
        if (now - started > root.budget || (this.restarted && now - this.restarted > 6000)) { for (const m of this.machines) if (!m.ended) m.stop("time"); break; }
        machine.sliceEnd = now + 25;
        this.use(machine);
        if (machine.turn(alive.length > 1 || this.queue.length > 0)) busy = true;
        if (machine.ended) this.finish(machine);
        if (performance.now() - lastTick > 40) { await tick(); lastTick = performance.now(); }
      }
      if (busy || this.queue.length || this.machines.every((m) => m.ended)) continue;
      const waiting = this.machines.filter((m) => !m.ended).map((m) => [m, m.soonest()]).sort((a, b) => a[1] - b[1]);
      if (!waiting.length) continue;
      if (waiting[0][1] === Infinity && waiting.some(([m]) => m.state.person?.())) continue;
      if (waiting[0][1] === Infinity) { for (const [m] of waiting) { m.stop("waiting"); this.finish(m); } continue; }
      for (const [m, time] of waiting) if (time === waiting[0][1]) { this.use(m); m.turn(false); if (m.ended) this.finish(m); break; } else m.passTime(waiting[0][1]);
    }
    this.use(root, own);
  }

  finish(machine) {
    for (const thread of machine.threads) thread.done = true;
    if (machine === this.root) return;
    machine.finalText = machine.memoryText();
    for (const region of machine.unpackedRegions) region.bytes = region.bytes.slice();
    machine.countCode();
    machine.close();
  }
}

export const childOf = (h) => (h?.child && !h.child.ended ? h.child : null);
export function variablesFrom(c, at, wide) {
  const out = new Map(Object.keys(ENVIRONMENT).map((name) => [name.toLowerCase(), null]));
  out.names = new Map();
  for (let i = 0; i < 2000; i++) {
    const line = c.m.string(at, wide);
    if (!line) break;
    at += (wide ? line.length : new TextEncoder().encode(line).length) * (wide ? 2 : 1) + (wide ? 2 : 1);
    const cut = line.indexOf("=", 1);
    if (cut > 0) { out.set(line.slice(0, cut).toLowerCase(), line.slice(cut + 1)); out.names.set(line.slice(0, cut).toLowerCase(), line.slice(0, cut)); }
  }
  return out;
}

export function firstContext(machine) {
  if (!machine.firstContext) {
    const context = new Context(machine.is64), { is64 } = machine;
    context.set(context.ip, machine.at.modules + 0x20000);
    context.set(context.sp, machine.threads[0].start.sp);
    context.set(is64 ? "RCX" : "EAX", machine.base + machine.entry);
    context.set(is64 ? "RDX" : "EBX", machine.peb);
    machine.firstContext = context;
  }
  return machine.firstContext;
}
export function setFirstContext(machine, bytes) {
  const before = firstContext(machine), after = new Context(machine.is64, bytes), { is64 } = machine;
  const start = after.get(after.ip) !== before.get(before.ip) && after.get(after.ip) ? after.get(after.ip) : after.get(is64 ? "RCX" : "EAX");
  machine.firstContext = after;
  if (start) machine.threads[0].start.ip = start;
}
export function shareSections(machine) {
  for (const one of machine.shared ?? []) {
    const { from, section: { view, size }, place, name } = one, region = view && !from.ended && from.region(view);
    if (!region) continue;
    const bytes = from.tryRead(view, Math.min(size, region.end - view));
    if (!bytes.some((value) => value)) continue;
    machine.write(place, bytes);
    if (place <= machine.base && place + bytes.length > machine.base) machine.rewritten = true;
    if (!name) continue;
    machine.pc.log("injection", "Wrote code into another program", name, 3);
    from.keepRemote(name, bytes);
    one.name = "";
  }
}
export function release(machine) {
  shareSections(machine);
  if (!machine.held) return;
  machine.held = false;
  const base = machine.ptr(machine.peb + machine.word * 2);
  if (base !== machine.base || machine.rewritten) machine.adoptImage(base);
}
