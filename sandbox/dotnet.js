import { LIBRARY } from "./dotnet-core.js";
import "./dotnet-collections.js";
import "./dotnet-threads.js";
import "./dotnet-io.js";
import "./dotnet-net.js";
import "./dotnet-reflect.js";
import "./dotnet-pictures.js";
import "./dotnet-system.js";
import "./dotnet-more.js";
import "./dotnet-modern.js";
import "./dotnet-extra.js";
import "./dotnet-members.js";
import "./dotnet-emit.js";
import "./dotnet-services.js";
import "./dotnet-rest.js";
import "./dotnet-next.js";
import "./dotnet-keys.js";
import "./dotnet-forms.js";
import "./dotnet-guess.js";
import { fallback, messages } from "./dotnet-windows.js";
import { Leave, Vm } from "./dotnet-vm.js";
import { close } from "./dotnet-io.js";
import { NetError } from "./dotnet-types.js";
import { entryArgs } from "./dotnet-reflect.js";
import { runLibrary } from "./dotnet-host.js";
import { readBundle } from "../core/formats/dotnet.js";
import { parsePe } from "../core/pe.js";
import { Halt, Session } from "./shells.js";
import { connect } from "./tools.js";

const TIME = 15000;
export function canRunDotNet(bytes) {
  const pe = parsePe(bytes);
  if (!pe?.isDotNet && !readBundle(bytes)) return { ok: false, reason: "This is not a .NET program." };
  return { ok: true };
}

export function makeVm(session) {
  const vm = new Vm(session, LIBRARY, { fallback });
  vm.Leave = Leave; vm.proc = session.proc(); vm.open = new Set(); vm.arguments = []; vm.commandLine = ""; vm.hooks.message = messages;
  return vm;
}
const splitLine = (line) => [...line.matchAll(/(?:[^\s"]|"(?:\\"|[^"])*"?)+/g)].map(([w]) => w.replace(/\\"/g, "\0").replace(/"/g, "").replace(/\0/g, "\""));
const settle = (vm) => { for (const file of vm.open) { try { close(vm, file); } catch {} } for (const del of vm.hooks.exit ?? []) { try { vm.call(del, null, vm.native("System.EventArgs", {})); } catch {} } };

export async function runDotNet(bytes, pc, { milliseconds = TIME, pause = async () => {}, line = "" } = {}) {
  pc.session ??= new Session(pc, milliseconds);
  const session = connect(pc.session), key = pc.program.toLowerCase();
  if (!pc.files.has(key)) pc.files.set(key, { path: pc.program, data: bytes });
  session.running = true;
  session.deadline = performance.now() + milliseconds;
  const vm = makeVm(session);
  session.net = vm;
  if (line) { const words = splitLine(line); vm.arguments = words.slice(1); vm.commandLine = words.slice(1).map((w) => (/[\s"]/.test(w) ? `"${w}"` : w)).join(" "); }
  let ended = "finished", error = null;
  try {
    const app = parsePe(bytes)?.isDotNet ? null : readBundle(bytes), folder = pc.program.slice(0, pc.program.lastIndexOf("\\") + 1);
    if (app) vm.bundle = new Map(app.files.map((file) => [file.name.toLowerCase(), file]));
    const mod = (vm.program = vm.load(app ? app.main.bytes.slice() : bytes.slice(), app ? folder + app.main.name : pc.program));
    vm.modern = Array.from({ length: mod.md.count[35] }, (_, i) => mod.md.row(35, i + 1).name).some((name) => name === "System.Runtime" || name === "System.Private.CoreLib");
    vm.types.pointer = mod.md.flags & 2 || mod.md.flags & 0x20000 ? 4 : 8;
    if (!mod.md.entry) { ended = "crash"; error = await runLibrary(vm, mod, pause); settle(vm); return { ended, error, progress: { early: true, stoppedAt: error }, memory: "" }; }
    const entry = (vm.entryMethod = mod.method(mod.md.entry));
    vm.main = vm.spawn(() => { vm.moduleStart(mod); vm.begun(entry.t); vm.spawnMain(); }, { name: "main", background: false });
    vm.spawnMain = () => { const thread = vm.spawn(entry, { args: entryArgs(vm, mod, vm.arguments), background: false }); thread.id = 1; vm.main = thread; };
    await vm.run({ get done() { return vm.main.done; } }, pause);
    settle(vm);
  } catch (problem) {
    if (problem instanceof NetError) { ended = "crash"; error = `The program stopped by itself: ${problem.value?.t?.name}`; } else if (problem instanceof Halt && (problem.reason === "exit" || problem.reason === "quiet")) settle(vm); else { ended = problem instanceof Halt && problem.reason === "time" ? "time" : "crash"; error = String(problem?.message ?? problem); if (!(problem instanceof Halt)) error = `It stopped at ${error}`; vm.problem1 = problem; }
  }
  while (session.later.length && performance.now() < session.deadline) { try { await session.later.shift()(); } catch (problem) { if (problem instanceof Halt) break; } }
  if (ended === "finished" && vm.lost) { ended = "crash"; error = `A part of the program is missing: ${vm.lost}`; }
  if (ended === "finished" && session.blind) { ended = "crash"; error = session.blind; }
  if (ended === "finished" && vm.missed) { ended = "crash"; error = vm.stop(vm.missed).message; }
  return { ended, error, ...(ended === "crash" ? { progress: { early: true, stoppedAt: error } } : {}), memory: "" };
}
