import { Arr, Del, I4, I8, N, NetError, Obj, R8, Ref, VOID } from "./dotnet-types.js";
import { isDecoyText } from "./pc.js";
import { Halt, REPLY, latin1, utf8 } from "./shells.js";

const SHAPE = /plugin|addin|add_in|extension|module|payload|client|loader|script/i;
const FIRST = /^(?:main|run|start|init|initiali[sz]e|load|execute|exec|entry|inject|awake|install|connect|begin|launch|plugin|on(?:load|enable|start|initiali[sz]ed?|command|packet|connect))/i;
const SKIP = /^(?:ToString|Equals|GetHashCode|GetType|Dispose|Finalize|CompareTo|Clone|GetObjectData|MemberwiseClone)$|^(?:get|set|remove|op)_|[<>]/;
const CALLS = 60, CLASSES = 8;

const plain = (name) => name.replace(/<.*$/, "");
export const isOutside = (vm, t) => Boolean(vm.host && t && !t.row && !t.lib && vm.host.outside.has(plain(t.name).split("+")[0]));

function hostValue(vm, t) {
  if (t.k === VOID) return undefined;
  if (t.shape === "ref") return new Ref([t.elem.value || t.elem.k === N ? vm.types.zero(t.elem) : hostValue(vm, t.elem)], 0, t.elem);
  if (t.code === 14) return "";
  if (t.value || t.k === N) return vm.types.zero(t);
  if (t.shape === "array") return vm.types.makeArray(t.elem, 0);
  if (t.shape === "param") return null;
  if (!t.row && vm.types.isFace(t) && /^System\.Collections\.(?:Generic\.)?I(?:ReadOnly)?(?:Dictionary|List|Collection|Enumerable)(?:`\d)?$/.test(t.name)) return vm.native(/Dictionary/.test(t.name) ? (t.args ? "System.Collections.Generic.Dictionary`2" : "System.Collections.Hashtable") : t.args ? "System.Collections.Generic.List`1" : "System.Collections.ArrayList", null, [], t.args);
  if (vm.types.derives(t, "System.Delegate")) return vm.delegate(t, (...args) => { told(vm, args); const back = t.row ? vm.types.methods(t).find((m) => m.name === "Invoke")?.sig.returns : null; return back ? hostValue(vm, back) : undefined; });
  if (isOutside(vm, t) || (t.row && vm.types.isFace(t))) { const made = new Obj(t, []); made.n = { host: true }; return made; }
  return null;
}
export function wild(vm, v, t) {
  if (v.n.wild === "xaml" && t.shape === "array") return vm.types.makeArray(t.elem, t.elem.value ? 256 : 0);
  if (v.n.wild === "xaml") return t.value || vm.types.isFace(t) ? hostValue(vm, t) : vm.activate(t);
  if (t.k === I4 || t.k === I8 || t.k === R8) return vm.wrap(v.n.wild, t);
  const word = v.n.far ? REPLY : "";
  if (word) vm.commanded = true;
  if (t.code === 14) return word;
  if (t.shape === "array" && t.elem.code === 14) { const made = vm.types.makeArray(t.elem, 8); made.a.fill(word); return made; }
  if (t.shape === "array" && t.elem.code === 5 && word) return vm.bytes(utf8(word));
  return hostValue(vm, t);
}
const FAR = /packet|receive|remote|network|socket|fromserver/i;
const COMMANDS = 32;
const listOf = (p) => p.shape === "array" && p.elem.code === 28;
const packet = (vm, p, k, far) => { const made = vm.types.makeArray(p.elem, 12); for (let i = 0; i < 12; i++) { made.a[i] = new Obj(vm.types.basic(28), []); made.a[i].n = { wild: i > 1 ? 0 : i ? k & 7 : k >> 3, far }; } return made; };
function told(vm, args, deep = 0) {
  for (const v of args) {
    const text = typeof v === "string" ? v : v instanceof Arr && v.a instanceof Uint8Array ? latin1(v.a) : null;
    if (text !== null) { if (isDecoyText(text)) vm.pc.send("the program that loaded this library", text); } else if (v instanceof Arr && deep < 3) told(vm, Array.from(v.a.slice(0, 100)), deep + 1); else if (v?.n?.items && deep < 3) told(vm, v.n.items.slice(0, 100), deep + 1);
  }
}
export function hostCall(vm, m, args) {
  told(vm, args.slice(m.sig.instance ? 1 : 0));
  if (/^add_/.test(m.name)) { const del = args.at(-1); if (del instanceof Del && vm.host.events.length < 50) vm.host.events.push(del); return undefined; }
  return hostValue(vm, m.sig.returns);
}

const shown = (flags) => (flags & 7) === 1 || (flags & 7) === 2;
function candidates(vm, mod) {
  const all = [];
  for (let id = 2; id <= mod.md.count[2]; id++) {
    const row = mod.md.row(2, id);
    if (!row || row.flags & 0x20 || mod.md.find(42, "owner", id | 0x2000000).length || /[<>]/.test(row.name)) continue;
    const t = mod.def(id);
    if (t.enum || t.value || vm.types.derives(t, "System.Delegate") || vm.types.derives(t, "System.Attribute") || vm.types.derives(t, "System.Exception")) continue;
    const methods = vm.types.methods(t), base = vm.types.base(t), still = (row.flags & 0x180) === 0x180;
    const near = isOutside(vm, base) || vm.types.faces(t).some((f) => isOutside(vm, f)), named = vm.types.faces(t).some((f) => f.row && SHAPE.test(f.name));
    const makers = methods.filter((m) => m.name === ".ctor" && ((m.flags & 7) === 6 || near)).sort((a, b) => a.sig.params.length - b.sig.params.length);
    if ((row.flags & 0x80 && !still) || (!still && !makers.length)) continue;
    if (!shown(row.flags) && !near && !named) continue;
    const usable = still || !makers[0].sig.params.length || near || named || makers[0].sig.params.every((p) => vm.types.isFace(p));
    const work = methods.filter((m) => !SKIP.test(m.name) && m.name[0] !== "." && !m.generic && !m.abstract && (((m.flags & 7) === 6) || (near && (m.virtual || FIRST.test(m.name)))));
    if (usable && work.length) all.push({ t, maker: still ? null : makers[0], work: work.sort((a, b) => FIRST.test(b.name) - FIRST.test(a.name)), plugin: near || named });
  }
  const plugins = all.filter((c) => c.plugin);
  return plugins.length ? plugins.slice(0, CLASSES) : all.length <= CLASSES ? all : [];
}

export async function runLibrary(vm, mod, pause) {
  const { session } = vm, end = session.deadline, gaps = new Set();
  vm.host = { outside: (vm.outside ??= new Set()), events: [] };
  let done = 0, total = 0, breath = performance.now();
  const until = async (ready, budget) => {
    let running = null;
    session.deadline = Math.min(end, performance.now() + budget);
    try {
      for (;;) {
        session.check();
        if (performance.now() - breath > 60) { await pause(); breath = performance.now(); }
        if (ready()) return true;
        const thread = (running = vm.next());
        if (thread) vm.resume(thread); else if (!vm.idle()) return ready();
        if (vm.threads.length > 60) vm.threads = vm.threads.filter((t) => !t.done);
      }
    } catch (problem) {
      const cut = problem instanceof Halt && problem.reason === "time" && performance.now() < end;
      if (running) running.done = true;
      if (cut) return false;
      if (problem instanceof NetError) return false;
      if (problem instanceof Halt && problem.reason !== "crash" && problem.reason !== "exit" && problem.reason !== "quiet") throw problem;
      const text = String(problem?.message ?? problem);
      if (!/^The program stopped by itself/.test(text)) gaps.add(text);
      return false;
    } finally { session.deadline = end; }
  };
  const call = async (work, counts = 1) => { total += counts; const thread = vm.spawn(work, { after: () => undefined }); if (await until(() => thread.done, 1500) && !thread.failed) { done += counts; return thread; } vm.failures = [...vm.failures ?? [], thread.failed?.value ?? null]; thread.done = true; return null; };
  await call(() => { vm.moduleStart(mod); }, 0);
  const list = candidates(vm, mod);
  if (list.some((c) => c.plugin && c.work.some((m) => FAR.test(m.name)))) session.last ??= "the server of the program that loads this library";
  if (!list.length) return "This .NET library (.dll) has no starting point. Another program has to load it.";
  for (const { t, maker, work, plugin } of list) {
    let self = null;
    if (maker) { const made = await call(() => { self = vm.create(maker, t, maker.sig.params.map((p) => hostValue(vm, p))); }, 0); if (!made || !self) continue; }
    for (const m of work) {
      if (total >= CALLS || performance.now() > end - 500) break;
      const rounds = plugin && m.sig.params.some(listOf) ? COMMANDS : 1;
      for (let k = 0; k < rounds; k++) await call(() => { const args = m.sig.params.map((p) => (rounds > 1 && listOf(p) ? packet(vm, p, k, FAR.test(m.name)) : hostValue(vm, p))); if (m.still) vm.begun(t); vm.invoke(m, m.still ? args : [self, ...args]); }, k ? 0 : 1);
    }
  }
  for (const del of vm.host.events.splice(0)) { const params = vm.types.methods(del.t).find((m) => m.name === "Invoke")?.sig.params ?? del.m?.sig.params ?? []; await call(() => { vm.call(del, ...params.map((p) => hostValue(vm, p))); }); }
  await until(() => !vm.threads.some((t) => !t.done), 3000);
  return `This is a library. We started ${done} of its functions (${total} tried) without the program that it belongs to, so we can't see everything it does.${gaps.size ? ` ${[...gaps][0]}` : ""}`;
}
