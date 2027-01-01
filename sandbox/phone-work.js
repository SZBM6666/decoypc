import { isLibraryClass } from "../core/formats/android-known.js";
import { init, KINDS, list, make, newMap, newSet, typeFrom } from "./phone-java.js";
import { JObject } from "./phone-vm.js";

const W = (name) => `Landroidx/work/${name};`, CONTEXT_TYPE = "Landroid/content/Context;";
const WORKER = /^Landroidx\/work\/(?:ListenableWorker|Worker|CoroutineWorker|RxWorker|rxjava3\/RxWorker);$/;
const MAX_WORKS = 20, MAX_REPEATS = 3;

function parents(vm, type) {
  const found = [];
  let cls = vm.find(type), last = cls;
  for (; cls && found.length < 12; cls = cls.parent) { found.push(cls); last = cls; }
  if (last?.base && /^Landroidx\/work\//.test(last.base)) for (let next = vm.openShipped(last.base), n = 0; next && n < 4; next = vm.openShipped(next.info.parent), n++) found.push(next);
  return { found, base: last?.base ?? "" };
}
const isWorker = (vm, type) => { const { found, base } = parents(vm, type); return WORKER.test(base) || found.slice(1).some((cls) => WORKER.test(cls.name)); };

function mainMethod(vm, cls) {
  const plain = vm.methodNamed(cls, "doWork", 0) ?? vm.methodNamed(cls, "doWork", 1);
  if (plain?.offset) return plain;
  for (const parent of parents(vm, cls.name).found.slice(1)) for (const method of parent.methods.values()) {
    const { parameters, returns } = method.proto;
    if (!(method.access & 0x400) || returns[0] !== "L" || parameters.length > 1 || parameters.length === 1 && returns !== "Ljava/lang/Object;") continue;
    const own = vm.findVirtual(cls, method.key);
    if (own?.offset) return own;
  }
  return null;
}

function emptyContext(vm, type) {
  for (const [name, { dex, index }] of vm.sources) {
    if (!dex.classInfo(index).interfaces.includes(type)) continue;
    const cls = vm.find(name), { staticFields, instanceFields } = cls?.members ?? {};
    if (!cls || instanceFields.length || staticFields.length > 2) continue;
    vm.initialize(cls);
    const own = [...cls.statics.values()].find((value) => value instanceof JObject && value.cls === cls);
    if (own) return own;
  }
  return null;
}
function continuation(vm, type) {
  const face = vm.find(type), getter = face && [...face.methods.values()].find((m) => !m.proto.parameters.length && m.proto.returns[0] === "L");
  const context = getter && (vm.world.noContext ??= emptyContext(vm, getter.proto.returns));
  return make(type, "proxy", { interfaces: [type], handler: null, answer: (ref) => (getter && ref.name === getter.name && !ref.parameters.length ? context : null) });
}

function settings(vm) {
  const type = W("WorkerParameters"), cls = vm.find(type);
  if (!cls) return new JObject(type);
  const made = vm.create(type);
  for (const [id, slot] of cls.slots) {
    const field = id.slice(id.indexOf(":") + 1);
    if (/^\[|^.$/.test(field)) continue;
    let value = null;
    if (field === "Ljava/util/UUID;") value = make(field, "uuid", "7c9e6679-7425-40de-944b-000000000000");
    else if (field === "Ljava/util/concurrent/Executor;") value = make(field, "executor", null);
    else if (/^Ljava\/util\/(?:Set|HashSet|Collection);$/.test(field)) value = newSet([]);
    else if (vm.find(field)) { value = vm.create(field); for (const [inner, place] of value.cls.slots) if (/:Ljava\/util\/(?:Hash)?Map;$/.test(inner)) value.set(place, newMap()); }
    if (value) made.set(slot, value);
  }
  return made;
}

const MAKER = [CONTEXT_TYPE, "Ljava/lang/String;", W("WorkerParameters")].join();
function makerOf(vm, object) {
  for (let cls = object?.cls; cls; cls = cls.parent) for (const method of cls.methods.values()) if (method.offset && method.proto.parameters.join() === MAKER && method.proto.returns[0] === "L") return method;
  return null;
}
function fromFactory(vm, type) {
  const { world } = vm, { app } = world;
  if (world.workFactory === undefined) {
    world.workFactory = null;
    let set = null;
    for (let cls = app?.cls; cls && !set; cls = cls.parent) for (const method of cls.methods.values()) if (method.offset && !method.proto.parameters.length && method.proto.returns === W("Configuration")) set = vm.guard(() => vm.call(method, app, []));
    for (const value of [set?.n?.factory, ...(set?.fields?.values() ?? [])]) if (!world.workFactory && value instanceof JObject && makerOf(vm, value)) world.workFactory = value;
  }
  const made = world.workFactory && vm.guard(() => vm.call(makerOf(vm, world.workFactory), world.workFactory, [app, type.slice(1, -1).replaceAll("/", "."), settings(vm)]));
  return made instanceof JObject && made.cls?.name === type ? made : null;
}

export function startWork(world, { type, data } = {}) {
  const { vm } = world, cls = type && vm.find(type), known = (world.works ??= new Map()), count = known.get(type) ?? 0;
  if (!cls || count >= MAX_REPEATS || [...known.values()].reduce((n, x) => n + x, 0) >= MAX_WORKS) return;
  known.set(type, count + 1);
  const object = vm.create(type), needs = (m) => m.proto.parameters;
  object.workData = data;
  const start = [...cls.methods.values()].find((m) => m.name === "<init>" && needs(m).includes(CONTEXT_TYPE) && needs(m).includes(W("WorkerParameters")));
  const given = start && needs(start).some((p) => p !== CONTEXT_TYPE && p !== W("WorkerParameters")) ? fromFactory(vm, type) : null;
  if (given) given.workData = data;
  else if (start) vm.guard(() => vm.call(start, object, needs(start).map((p) => (p === CONTEXT_TYPE ? world.app : p === W("WorkerParameters") ? settings(vm) : null))));
  const method = mainMethod(vm, cls);
  if (method) vm.spawn("worker", given ?? object, method.name, method.proto.parameters.map((p) => continuation(vm, p)));
}

export function startForgotten(world) {
  const { vm, manifest } = world;
  for (const type of [...vm.mirrors.keys()]) if (type[0] === "L" && !world.works?.has(type) && !isLibraryClass(type, world.homes) && isWorker(vm, type)) startWork(world, { type });
  for (const part of manifest.components.filter((c) => c.kind === "service" && c.permission === "android.permission.BIND_JOB_SERVICE" && world.isOn(c) && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 8)) if (!world.jobs?.has(part.name)) world.startJob(part.name);
}

export function startInitializers(world) {
  const { vm, manifest } = world, done = new Set();
  const run = (type, depth = 0) => {
    const cls = depth < 8 && !done.has(type) && (vm.optimized || !type.startsWith("Landroidx/")) && vm.find(type);
    if (!cls) return;
    done.add(type);
    const object = vm.guard(() => vm.construct(type));
    if (!(object instanceof JObject)) return;
    const methods = [...cls.methods.values()].filter((m) => m.offset && !(m.access & 0x1008) && m.name !== "<init>");
    const needs = methods.find((m) => !m.proto.parameters.length && m.proto.returns === "Ljava/util/List;");
    const wanted = needs && vm.guard(() => vm.call(needs, object, []));
    for (const other of wanted?.kind === "list" ? wanted.n : []) if (other?.kind === "class") run(other.n, depth + 1);
    const start = methods.find((m) => m.proto.parameters.length === 1 && m.proto.parameters[0] === CONTEXT_TYPE);
    if (start) vm.guard(() => vm.call(start, object, [world.app]));
  };
  for (const part of manifest.components) if (part.kind === "provider" && /^androidx\.startup\./.test(part.name)) for (const { name, value } of part.meta) if ((typeof value === "string" ? value : world.resource(value?.reference)) === "androidx.startup") run(typeFrom(name));
}

export function workCalls(define, H, { makeBundle, wait, nameOf }) {
  const A = (name) => `Landroid/${name};`;
  define(H, [W("OneTimeWorkRequest$Builder"), W("PeriodicWorkRequest$Builder"), W("WorkRequest$Builder")], { "<init>": init("work", (a) => ({ type: a[0]?.n, data: makeBundle() })), build: (s) => make(W("WorkRequest"), "work", s.n) });
  KINDS.set("work", new Map(Object.entries({ setInputData: (s, a) => { s.n.data = a[0]; return s; }, getId: () => make("Ljava/util/UUID;", "uuid", "7c9e6679-7425-40de-944b-000000000000") })));
  define(H, W("OneTimeWorkRequest"), { from: (s, a) => { const one = (c) => make(W("WorkRequest"), "work", { type: c?.n, data: makeBundle() }); return a[0]?.kind === "list" ? list(a[0].n.map(one)) : one(a[0]); } });
  const enqueue = (s, a, vm) => { for (const w of a.flatMap((v) => (v?.kind === "list" ? v.n : [v]))) if (w?.kind === "work") wait(vm, () => startWork(vm.world, w.n), 1000); return s?.kind === "workchain" ? s : make(W("WorkContinuation"), "workchain", null); };
  KINDS.set("workchain", new Map(Object.entries({ then: enqueue, enqueue, getResult: () => null, getState: () => null })));
  define(H, W("WorkManager"), { getInstance: () => new JObject(W("WorkManager")), enqueue, enqueueUniqueWork: enqueue, enqueueUniquePeriodicWork: enqueue, beginWith: enqueue, beginUniqueWork: enqueue, isInitialized: () => true });
  define(H, [W("ListenableWorker"), W("Worker"), W("CoroutineWorker")], { getInputData: (s) => s.workData ?? makeBundle(), getApplicationContext: (s, a, vm) => vm.world.app, getRunAttemptCount: () => 0, isStopped: () => false, getTags: () => newSet([]), setForegroundAsync: () => null, setForeground: () => null });
  define(H, W("Configuration$Builder"), { "<init>": init("workset", () => ({ factory: null })) });
  KINDS.set("workset", new Map(Object.entries({ setWorkerFactory: (s, a) => { s.n.factory = a[0]; return s; }, build: (s) => make(W("Configuration"), "workset", s.n), getWorkerFactory: (s) => s.n.factory })));
  const put = (s, a) => { s.n.set(a[0], a[1]); return s; };
  define(H, W("Data$Builder"), { "<init>": init("bundle", () => new Map()), build: (s) => s, putAll: (s, a) => { for (const [k, v] of a[0]?.kind === "bundle" ? a[0].n : []) s.n.set(k, v); return s; }, ...Object.fromEntries(["put", "putString", "putInt", "putBoolean", "putLong", "putFloat", "putDouble", "putByte", "putStringArray", "putIntArray", "putLongArray", "putByteArray"].map((name) => [name, put])) });

  define(H, A("app/job/JobInfo$Builder"), { "<init>": init("job", (a) => ({ id: a[0], service: a[1], extras: null })), build: (s) => make(A("app/job/JobInfo"), "job", s.n), setExtras: (s, a) => { s.n.extras = a[0]; return s; } });
  KINDS.set("job", new Map(Object.entries({ getService: (s) => s.n.service, getId: (s) => s.n.id, getExtras: (s) => s.n.extras ?? makeBundle() })));
  const waiting = (vm) => (vm.world.waitingJobs ??= new Map());
  define(H, A("app/job/JobScheduler"), {
    schedule: (s, a, vm) => { const job = a[0]; if (job?.n?.service) { waiting(vm).set(job.n.id, job); wait(vm, () => { if (waiting(vm).get(job.n.id) === job) vm.world.startJob(nameOf(job.n.service), job.n); }, 1000); } return 1; },
    getAllPendingJobs: (s, a, vm) => list([...waiting(vm).values()]), getPendingJob: (s, a, vm) => waiting(vm).get(a[0]) ?? null, cancel: (s, a, vm) => { waiting(vm).delete(a[0]); }, cancelAll: (s, a, vm) => { waiting(vm).clear(); },
  });
  KINDS.set("jobparams", new Map(Object.entries({ getJobId: (s) => s.n.id, getExtras: (s) => s.n.extras ?? makeBundle(), getTransientExtras: () => makeBundle(), dequeueWork: () => null, isOverrideDeadlineExpired: () => false, getTriggeredContentUris: () => null, getTriggeredContentAuthorities: () => null, getNetwork: () => null })));
  const queued = (s, a, vm) => { const intent = a.at(-1), target = a.find((v) => v?.kind === "class")?.n, name = target ? target.slice(1, -1).replaceAll("/", ".") : nameOf(a.find((v) => v?.kind === "component")); if (name && intent?.kind === "intent") vm.world.start("service", name, intent); };
  define(H, ["Landroidx/core/app/JobIntentService;", "Landroid/support/v4/app/JobIntentService;"], { enqueueWork: queued });
}
