import { dexFiles, isDex } from "../core/formats/android-dex.js";
import { findBrand, isLibraryClass, ownHomes } from "../core/formats/android-known.js";
import { openPackage } from "../core/formats/android-package.js";
import { parseXml, ResourceTable } from "../core/formats/android-resources.js";
import { openApp, readManifest } from "../core/formats/android.js";
import { androidCalls, cursor, viewWithId, pushClick, fetchReply, instanceField, mainRun, makeIntent, makeUri, staticField } from "./phone-android.js";
import { binary, box, encode, javaCalls, KIND_OF, KINDS, list, make, methodObject, newMap, newSet, newText, STATICS, typeFrom, unwrap, wrapFor } from "./phone-java.js";
import { webCalls } from "./java-web.js";
import { liveReply, waitsFor } from "./phone-live.js";
import { markValue, sharedCall, sharedKind, shapedCall } from "./phone-marks.js";
import { attachView, drawPart, drawsScreen, repaint, shippedParent } from "./phone-parts.js";
import { kitOf } from "./phone-kits.js";
import { startForgotten, startInitializers } from "./phone-work.js";
import { chained } from "./phone-answers.js";
import { askedPlace, placeFor } from "./phone-place.js";
import { closePages, pressPages, usesPages } from "./phone-page.js";
import { learn, useScreens } from "./phone-screen.js";
import { CALLER, FakePhone, judgePhone, NEW_TEXT, REPLY, TYPED } from "./phone-state.js";
import { baseOf, BASES, JArray, JavaThrow, JObject, SMALL_APP, Stop, Vm } from "./phone-vm.js";
import { loadQuickJs } from "../vendor/quickjs.js";

const CONTENT = 0x1020002;
const START_TIME = 1766620800000;
const MAX_STARTS = 14, MAX_CODE = 160 * 1024 * 1024, MAX_NESTED = 40;
const NETWORK_CALLS = new Set(["getResponseWithInterceptorChain", "getResponseWithInterceptorChain$okhttp"]);
const SCOPES = new Set(["getLifecycleScope", "getViewModelScope"]);
const BOXED = new Map([["Ljava/lang/Integer;", "I"], ["Ljava/lang/Long;", "J"], ["Ljava/lang/Boolean;", "Z"], ["Ljava/lang/Float;", "F"], ["Ljava/lang/Double;", "D"]]);
const OBJECT = "Ljava/lang/Object;", STRING = "Ljava/lang/String;";
const HARMLESS = /^(?:\[|Ljava\/(?:lang|util)\/|Landroid\/(?:os\/Build|util\/(?:Log|SparseArray|ArrayMap));|Landroid\/os\/Build\$|Ldalvik\/(?:annotation\/|system\/VMRuntime;))/;
const HARMFUL = /^Ljava\/lang\/(?:Runtime|ProcessBuilder|ClassLoader);/;
function isHelper(dex) {
  if (dex.classDefs.count > 10 || dex.bytes.length > 20000) return false;
  const own = new Set();
  for (let i = 0; i < dex.classDefs.count; i++) own.add(dex.className(i));
  for (let i = 0; i < dex.methodIds.count; i++) { const { owner, name } = dex.method(i) ?? {}; if (owner === "Landroid/content/Context;" && /^get(?:ApplicationInfo|PackageName)$/.test(name)) continue; if (!owner || !own.has(owner) && (!HARMLESS.test(owner) || HARMFUL.test(owner))) return false; }
  return true;
}
let calls = null, modelled = null;

class World {
  constructor(archives, bytes, manifest, table, phone, country) {
    this.place = placeFor(country);
    this.wanted = new Set();
    calls ??= new Map([...javaCalls(), ...webCalls(), ...androidCalls()]);
    Object.assign(this, { homes: ownHomes(manifest), archives, packageBytes: bytes, manifest, table, phone, startTime: START_TIME, apkPath: `/data/app/${manifest.packageName}/base.apk`, routes: new Map(), stubs: new Map(), receivers: [], observers: [], clicks: [], clipWatchers: [], switched: new Map(), starts: 0, running: new Map(), missing: new Set(), activity: null, screen: null, delivering: "", nested: 0, loaded: new Set(), views: new Map(), marks: new Map(), told: new Set(), layouts: new Map(), certificate: encode("isthisarat test certificate") });
    this.accessibility = this.serviceNeeding("BIND_ACCESSIBILITY_SERVICE");
    this.listener = this.serviceNeeding("BIND_NOTIFICATION_LISTENER_SERVICE");
    this.context = new JObject("Landroid/app/ContextImpl;");
    this.app = new JObject("Landroid/app/Application;");
    this.loader = make("Ldalvik/system/PathClassLoader;", "loader", null);
    this.main = new JObject("Landroid/os/Looper;");
    this.workerLooper = new JObject("Landroid/os/Looper;");
    this.workerLooper.worker = true;
    this.stores = new Map();
    this.unknown = new Map();
    this.mainThread = make("Ljava/lang/Thread;", "thread", { name: "main", started: true });
  }

  serviceNeeding(permission) { return this.manifest.components.find((c) => c.kind === "service" && c.permission === `android.permission.${permission}`)?.name ?? null; }
  isReplaced(name) { return name === "Landroidx/lifecycle/ViewModelLazy;" || name.startsWith("Landroidx/lifecycle/compose/"); }
  machineCode(path) {
    const name = path.match(/^\/data\/(?:app\/lib\/arm64|user\/0\/[^/]+\/lib)\/([^/]+)$/)?.[1];
    const found = name && ["arm64-v8a", "armeabi-v7a", "armeabi", "x86_64", "x86"].map((kind) => this.packageFile(`lib/${kind}/${name}`)).find(Boolean);
    return found ? { data: found } : null;
  }
  compared(mine, other) { for (const [x, y] of [[mine, other], [other, mine]]) { const place = askedPlace(this.place, x, y); if (place && this.wanted.size < 40) this.wanted.add(place); } }
  scopeObject(vm) { const maker = this.mainScope(); return (this.scope ??= maker ? vm.call(maker, null, []) : null); }
  replaces(ref) { return NETWORK_CALLS.has(ref.name) && (ref.declared ?? ref.owner).startsWith("Lokhttp3/") || SCOPES.has(ref.name) && ref.owner.startsWith("Landroidx/lifecycle/") && Boolean(this.mainScope()); }
  mainScope() { const maker = this.vm.find("Lkotlinx/coroutines/CoroutineScopeKt;"); return maker?.methods.get("MainScope()Lkotlinx/coroutines/CoroutineScope;") ?? null; }
  handles(ref) { if (drawsScreen(ref.owner, ref.name, [])) return true; for (let base = ref.owner; base && base !== OBJECT; base = shippedParent(this.vm, base)) if (calls.get(`${base}.${ref.name}`)) return true; return /Compat;$/.test(ref.owner) && Boolean(calls.get(`Landroid/content/Context;.${ref.name}`)); }
  isTextApp() { return this.manifest.components.some((c) => c.kind === "receiver" && c.filters.some((f) => f.actions.includes("android.provider.Telephony.SMS_DELIVER"))); }
  entries(id) { return typeof id === "number" && this.table ? this.table.list(id >>> 0) : []; }
  setting(id) { const found = typeof id === "number" && this.table ? this.table.values(id >>> 0) : []; return (found.find((v) => !v.language) ?? found[0])?.value ?? 0; }
  identifier(name, type) { const m = name.match(/^(?:[^:/]*:)?(?:([^/]+)\/)?(.+)$/); const kind = m?.[1] ?? type; return m && kind && this.table ? this.table.find(String(kind), m[2]) | 0 : 0; }
  isModelled(type) { modelled ??= new Set([...[...calls.keys()].map((id) => id.slice(0, id.indexOf(";.") + 1)), ...KIND_OF.keys(), ...BASES.keys()]); return modelled.has(type) || Boolean(sharedCall(`${type}.<init>`)); }
  lookup(vm, type) { return make("Ljava/lang/invoke/MethodHandles$Lookup;", "lookup", type); }
  knows(base, name) { return base !== OBJECT || Boolean(calls.get(`${OBJECT}.${name}`)); }
  knowsType(type) { if (this.homes.some((home) => type.startsWith(home))) return false; return this.vm.sources.has(type) || /^\[|^L(?:android|java|javax|dalvik)\/|^Lorg\/(?:json|apache\/http|w3c\/dom|xml\/sax|xmlpull)\/|^L(?:sun\/misc\/Unsafe|libcore\/io\/Memory);|^Lcom\/android\/org\/conscrypt\/(?:SSLParametersImpl|OpenSSLSocketImpl|OpenSSLSocketFactoryImpl|Conscrypt);/.test(type) && !/^Landroid\/support\/|^Ljava\/lang\/(?:Record|foreign)/.test(type); }
  newText(vm, args) { const text = newText(vm, args); if (args.length) this.phone.remember(text); return text; }
  looper(main) { return main || (this.vm.current?.name ?? "main") === "main" ? this.main : this.workerLooper; }
  prefs(name) { const key = String(name); if (!this.stores.has(key)) this.stores.set(key, make("Landroid/content/SharedPreferences;", "prefs", new Map())); return this.stores.get(key); }
  names() { return this.archives.flatMap((archive) => archive.names()); }
  packageFile(name) { for (const archive of this.archives) if (archive.has(name)) { const data = archive.readNow(name); if (data) { this.vm.charge(data.length); return data; } } return null; }
  resource(id) { return typeof id === "number" && this.table ? this.table.text({ reference: id >>> 0 }) : ""; }
  seesFiles() { return ["READ_EXTERNAL_STORAGE", "MANAGE_EXTERNAL_STORAGE", "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "WRITE_EXTERNAL_STORAGE"].some((name) => this.manifest.permissions.has(name)); }
  metaData() { return new Map((this.manifest.meta ?? []).map((m) => [m.name, m.value])); }

  contentOf(address) {
    if (/^content:\/\/media/.test(address)) { if (!this.seesFiles()) return null; this.phone.open("photos", address); return this.phone.photo; }
    if (/^(?:file:|\/)/.test(address)) { try { return this.phone.readFile(this.vm, address); } catch (error) { if (error instanceof JavaThrow) return null; throw error; } }
    return null;
  }

  fetch(vm, method, url, body) { return fetchReply(vm, method, url, body); }

  knownMethods(type) {
    const found = new Set();
    for (let base = type; base; base = baseOf(base)) for (const id of calls.keys()) if (id.startsWith(`${base}.`) && !id.endsWith(">")) found.add(id.slice(base.length + 1));
    for (const name of KINDS.get(KIND_OF.get(type))?.keys() ?? []) found.add(name);
    return found;
  }

  zipEntries(bytes) {
    const archive = openPackage(bytes);
    return archive ? [...archive.entries.values()].map((entry) => ({ name: entry.name, size: entry.size, read: () => { const data = archive.readNow(entry.name) ?? new Uint8Array(); this.vm.charge(data.length); return data; } })) : [];
  }

  loadLibrary(name) { this.phone.log("native", "Uses machine code that the fake phone can't run", String(name).split("/").pop(), 0); this.native = true; }

  loadFile(path) {
    const full = this.phone.path(path);
    if (full === this.apkPath) return;
    let data = null;
    try { data = this.phone.readFile(this.vm, full); } catch (error) { if (!(error instanceof JavaThrow)) throw error; }
    if (data) this.loadCode(data, full);
  }

  loadCode(data, where) {
    const key = `${data.length}:${binary(data.subarray(0, 64))}`;
    if (this.loaded.has(key)) return;
    this.loaded.add(key);
    if (this.phone.fetched.has(where) || binary(data.subarray(0, 4000)).includes(REPLY)) { this.phone.log("remote-code", "Downloaded code and tried to run it", where, 3); return; }
    const codes = isDex(data) ? [data] : this.zipEntries(data).filter((entry) => /\.dex$/.test(entry.name)).map((entry) => entry.read());
    if (!codes.length) return;
    const parts = codes.filter(isDex).flatMap((code) => dexFiles(code));
    const open = codes.every((code) => this.isShipped(code)), small = !open && parts.length > 0 && parts.every(isHelper);
    this.phone.log("hidden-code", open ? "Loaded extra code from inside the app" : small ? "Unlocked a tiny helper and ran it" : "Unlocked hidden code and ran it", where, open || small ? 0 : 2);
    this.hidden ||= !open && !small;
    for (const dex of parts) this.vm.addDex(dex);
  }

  isShipped(code) {
    for (const archive of this.archives) for (const entry of archive.entries.values()) {
      if (entry.size === code.length) { const start = archive.readNow(entry.name, 4096); if (start && binary(start.subarray(0, 64)) === binary(code.subarray(0, 64))) return true; }
      if (/\.(?:jar|zip|apk)$/i.test(entry.name) && this.nested++ < MAX_NESTED && entry.size < 32e6) for (const inner of this.zipEntries(archive.readNow(entry.name) ?? new Uint8Array())) if (inner.size === code.length) return true;
    }
    return false;
  }

  transformed(input, output, encrypting) {
    if (encrypting) this.phone.derive(input, output);
    else if (output.length < 20000) this.phone.remember(new TextDecoder().decode(output));
  }

  route(type, owner, declared, kind, name) {
    const key = `${type}|${owner}|${declared}|${kind}|${name}`;
    let found = this.routes.get(key);
    if (found !== undefined) return found;
    found = shapedCall(kind, name);
    for (const start of [type, owner, declared]) for (let base = start; base && base !== OBJECT && !found; base = shippedParent(this.vm, base)) found = calls.get(`${base}.${name}`) ?? null;
    found ??= KINDS.get(kind)?.get(name) ?? null;
    if (!found && type && !kind && (/^(?:getContext|getActivity|requireContext|requireActivity|getApplicationContext)$/.test(name))) found = (s, a, vm) => (/Activity/.test(name) ? vm.world.activity : vm.world.activity ?? vm.world.app);
    for (const start of [type, owner, declared]) for (let base = start; base && base !== OBJECT && !found; base = baseOf(base)) found = sharedCall(`${base}.${name}`);
    if (kind) found ??= sharedKind(kind, name);
    found ??= calls.get(`${OBJECT}.${name}`) ?? null;
    this.routes.set(key, found);
    return found;
  }

  call(vm, ref, self, args, kind) {
    const { owner, name, returns } = ref;
    if (SCOPES.has(name) && this.replaces(ref)) return (this.scope ??= vm.call(this.mainScope(), null, []));
    if (this.replaces(ref)) return this.answerCall(vm, self);
    if (self === null && kind !== 3 && kind !== undefined) throw vm.error("Ljava/lang/NullPointerException;", `Called ${name} of nothing`);
    vm.steps += 20;
    if (typeof self === "string" && self.length <= 6 && typeof args[0] === "string" && args[0].length <= 6 && args.length === 1) this.compared(self, args[0]);
    else if (name === "contains" && typeof args[0] === "string" && args[0].length <= 6 && (self?.kind === "list" || self?.kind === "set")) for (const value of (self.kind === "set" ? [...self.n.values()].map((v) => v?.[0]) : self.n).slice(0, 80)) if (typeof value === "string" && value.length <= 6) this.compared(args[0], value);
    if (self?.kind === "mark") { const value = markValue(vm, self, name, returns); if (value !== undefined) return returns === "?" ? value : this.fit(vm, returns, value); }
    if (this.watch && args.length) learn(this, name, self, args[0]);
    const type = typeof self === "string" ? STRING : self instanceof JObject && !self.cls ? self.type : "";
    let run = this.route(type, owner, ref.declared ?? "", self instanceof JObject ? self.kind : "", name);
    if (kind === 3 && args[0] instanceof JObject && /Compat;$/.test(owner)) {
      const inner = calls.get(`Landroid/content/Context;.${name}`);
      if (inner && !calls.get(`${owner}.${name}`)) return this.fit(vm, returns, inner(args[0], args.slice(1), vm, ref));
    }
    if (run === calls.get(`${OBJECT}.<init>`) && name === "<init>") return null;
    if (!run && kind === 3 && drawsScreen(owner, name, args)) return drawPart(vm, ref, args, pushClick);
    if (!run) this.unknown.set(`${owner}.${name}`, (this.unknown.get(`${owner}.${name}`) ?? 0) + 1);
    if (!run) { const again = chained(self, name, returns); if (again) return again; }
    if (!run) return returns === "?" ? null : name === "read" && returns === "I" ? -1 : this.fallback(vm, returns);
    return this.fit(vm, returns, run(self, args, vm, ref));
  }

  fit(vm, returns, value) {
    if (value === undefined) return returns === "?" ? null : this.fallback(vm, returns);
    if (returns === "?" || value === null || value?.ready) return value;
    if (returns[0] === "L") {
      if (typeof value === "boolean") return box("Z", value ? 1 : 0);
      if (typeof value === "number") return box(BOXED.get(returns) ?? "I", value);
      if (typeof value === "bigint") return box("J", value);
    }
    return value;
  }

  fallback(vm, type) {
    if (type === "V" || type === "?") return null;
    if (type.length === 1) return type === "J" ? 0n : 0;
    if (type[0] === "[") return vm.newArray(type, 0);
    switch (type) {
      case STRING: case "Ljava/lang/CharSequence;": return "";
      case OBJECT: case "Ljava/lang/Throwable;": case "Ljava/lang/Exception;": return null;
      case "Ljava/util/List;": case "Ljava/util/Collection;": case "Ljava/util/ArrayList;": case "Ljava/lang/Iterable;": return list();
      case "Ljava/util/Map;": return newMap();
      case "Ljava/util/Set;": return newSet([]);
      case "Landroid/content/Context;": return this.activity ?? this.app;
      case "Ljava/lang/reflect/Type;": return vm.mirror(OBJECT);
      case "Landroid/app/Application;": return this.app;
      case "Landroid/app/Activity;": return this.activity;
      case "Landroidx/lifecycle/Lifecycle;": return new JObject(type);
      case "Landroid/database/Cursor;": return cursor([], []);
      case "Landroid/os/Looper;": return this.main;
      default: return BOXED.has(type) ? box(BOXED.get(type), BOXED.get(type) === "J" ? 0n : 0) : vm.find(type) || !/^L(?:androidx?|java|javax|dalvik|org\/(?:json|apache\/http|w3c\/dom|xml\/sax|xmlpull)|com\/google\/android)\//.test(type) ? null : this.stub(vm, type);
    }
  }

  stub(vm, type) {
    const object = new JObject(type);
    try { calls.get(`${type}.<init>`)?.(object, [], vm, { owner: type, name: "<init>", parameters: [], returns: "V" }); } catch (error) { if (error instanceof Stop) throw error; }
    return object;
  }

  staticField(vm, ref) {
    const id = `${ref.owner}.${ref.name}`;
    if (this.stubs.has(id)) return this.stubs.get(id);
    const value = STATICS.has(id) ? STATICS.get(id)(vm) : staticField(vm, ref);
    this.stubs.set(id, value);
    return value;
  }

  instanceField(vm, object, ref) {
    const value = instanceField(vm, object, ref);
    if (value instanceof JObject && object instanceof JObject) object.set(ref.name, value);
    return value;
  }

  callProxy(vm, object, ref, args) {
    const { handler, interfaces, answer: given } = object.n;
    if (given) return given(ref);
    if (!(handler instanceof JObject)) return this.fallback(vm, ref.returns);
    let { parameters, returns, owner } = ref, target = null;
    for (const name of interfaces) { const face = vm.find(name); const found = face && (face.methods.get(ref.key) ?? vm.methodNamed(face, ref.name, args.length)); if (found) { target = found; parameters = found.proto.parameters; returns = found.proto.returns; owner = face.name; break; } }
    const values = args.length ? new JArray("[Ljava/lang/Object;", args.map((value, i) => wrapFor(parameters[i], value) ?? 0)) : null;
    const answer = vm.invoke(handler, "invoke", [object, methodObject(owner, ref.name, parameters, target, returns), values]);
    if (ref.returns === "?") return answer?.kind === "box" ? answer.n : answer;
    return answer?.kind === "box" ? unwrap(BOXED.has(ref.returns) || ref.returns === OBJECT ? ref.returns : ref.returns, answer) : answer;
  }

  answerCall(vm, self) {
    const request = vm.invoke(self, "request") ?? vm.invoke(self, "getOriginalRequest");
    if (!request) throw vm.error("Ljava/io/IOException;", "No request");
    const url = String(vm.invoke(vm.invoke(request, "url"), "toString") ?? "");
    let body = "";
    const content = vm.invoke(request, "body");
    if (content?.cls && vm.find("Lokio/Buffer;")) vm.guard(() => { const buffer = vm.construct("Lokio/Buffer;"); vm.invoke(content, "writeTo", [buffer]); const bytes = vm.invoke(buffer, "readByteArray", []); if (bytes) body = new Uint8Array(bytes.data.buffer, bytes.data.byteOffset, bytes.data.length); });
    const method = String(vm.invoke(request, "method") ?? "GET"), time = waitsFor(this, method, url);
    return time ? vm.wait(() => false, time, () => this.answerRequest(vm, request, method, url, body)) : this.answerRequest(vm, request, method, url, body);
  }

  answerRequest(vm, request, method, url, body) {
    this.phone.send(url, body);
    const reply = liveReply(this, method, url) ?? `{"ok":true,"message":"${REPLY}"}`;
    const builder = vm.construct("Lokhttp3/Response$Builder;");
    const protocol = vm.find("Lokhttp3/Protocol;");
    if (protocol) vm.initialize(protocol);
    const version = protocol ? [...protocol.statics].find(([slot]) => slot.includes("HTTP_1_1:"))?.[1] ?? null : null;
    vm.invoke(builder, "request", [request]);
    vm.invoke(builder, "protocol", [version]);
    vm.invoke(builder, "code", [200]);
    vm.invoke(builder, "message", ["OK"]);
    const maker = vm.find("Lokhttp3/ResponseBody;");
    const create = maker && [...maker.methods.values()].find((m) => m.name === "create" && m.access & 8 && m.proto.parameters.length === 2 && m.proto.parameters[1] === STRING && /MediaType/.test(m.proto.parameters[0]));
    if (create) { vm.initialize(maker); vm.invoke(builder, "body", [vm.call(create, null, [null, reply])]); }
    return vm.invoke(builder, "build", []);
  }

  activityFor(intent) {
    const { action, pkg } = intent.n;
    if (!action || pkg && pkg !== this.manifest.packageName) return "";
    const found = this.manifest.components.find((c) => /^activity/.test(c.kind) && c.filters.some((f) => f.actions.includes(action)));
    return found && action !== "android.intent.action.VIEW" && action !== "android.intent.action.MAIN" ? found.target || found.name : "";
  }

  isOn(part) { const state = this.switched.get(part.name) ?? 0; return state === 1 || state === 0 && part.enabled; }

  create(name) {
    const type = typeFrom(name);
    if (!this.vm.find(type)) { if (!isLibraryClass(type, this.homes)) this.missing.add(name); return null; }
    this.missing.delete(name);
    this.started = (this.started ?? 0) + 1;
    return this.vm.guard(() => this.vm.construct(type));
  }

  sequence(object, steps, done = () => {}) {
    const next = () => { const step = steps.shift(); if (step) mainRun(this.vm, object, step[0], step[1] ?? [], next); else done(); };
    next();
  }

  start(kind, name, intent) {
    const { vm } = this;
    const alias = this.manifest.components.find((c) => c.name === name && c.target);
    const real = alias?.target ?? name;
    if (!real.startsWith(this.manifest.packageName) && !vm.find(typeFrom(real))) return;
    const count = this.running.get(real)?.count ?? 0;
    if (count >= 2 || kind !== "service" && this.starts >= MAX_STARTS) return;
    this.starts++;
    const before = this.running.get(real)?.object;
    vm.post(() => {
      const object = kind === "service" && before || this.create(real);
      if (!object) return;
      this.running.set(real, { count: count + 1, object });
      object.intent = intent;
      if (kind === "service") return this.sequence(object, [...(before ? [] : [["attachBaseContext", [this.context]], ["onCreate"]]), ["onStart", [intent, count + 1]], ["onStartCommand", [intent, 0, count + 1]], ["onHandleIntent", [intent]], ["onHandleWork", [intent]], ...(before ? [] : [["onBind", [intent]]])]);
      this.activity = object;
      this.views.delete(CONTENT);
      this.placed = new Map();
      this.sequence(object, [["attachBaseContext", [this.context]], ["onCreate", [null]], ["onStart"], ["onPostCreate", [null]], ["onResume"], ["onWindowFocusChanged", [1]]]);
    }, 20);
  }

  showFragment(object, { place = 0, attributes = null } = {}) {
    if (object.shown || (this.fragments = (this.fragments ?? 0) + 1) > 20) return;
    object.shown = true;
    object.place = place;
    const { vm } = this, context = this.activity ?? this.app;
    const settle = (made) => {
      const holder = place ? viewWithId(vm, place) : null, view = made instanceof JObject ? made : new JObject("Landroid/view/ViewGroup;");
      object.fragmentView = view;
      if (made instanceof JObject && holder && holder !== view && !view.parentView) { (holder.children ??= []).push(view); view.parentView = holder; attachView(vm, view); }
      return [view, null];
    };
    const early = [...(attributes ? [["onInflate", [context, attributes, null]]] : []), ["onAttach", [context]], ["onCreate", [null]]];
    const inflater = () => [new JObject("Landroid/view/LayoutInflater;"), place ? viewWithId(vm, place) : null, null];
    if (attributes) {
      const direct = (name, args) => { const method = object.cls && vm.methodNamed(object.cls, name, args.length), target = method && (vm.findVirtual(object.cls, method.key) ?? method); return target?.offset ? vm.guard(() => vm.call(target, object, args)) : null; };
      for (const [name, args] of early) direct(name, args);
      direct("onViewCreated", settle(direct("onCreateView", inflater())));
      vm.post(() => this.sequence(object, [["onStart"], ["onResume"]]));
      return;
    }
    vm.post(() => this.sequence(object, early, () => {
      const method = object.cls && vm.methodNamed(object.cls, "onCreateView", 3), target = method && (vm.findVirtual(object.cls, method.key) ?? method);
      const after = (made) => this.sequence(object, [["onViewCreated", settle(made)], ["onStart"], ["onResume"]]);
      if (!target?.offset || !vm.guard(() => vm.onMain(target, object, inflater(), after))) after(null);
    }));
  }

  startJob(name, { id = 1, extras = null } = {}) {
    const count = this.jobs?.get(name) ?? 0;
    if (count >= 3) return;
    (this.jobs ??= new Map()).set(name, count + 1);
    const object = this.create(name);
    if (object) this.sequence(object, [["attachBaseContext", [this.context]], ["onCreate"], ["onStartJob", [make("Landroid/app/job/JobParameters;", "jobparams", { id, extras })]]]);
  }

  broadcast(intent, ordered = false) {
    if (intent?.kind !== "intent" || (this.sends = (this.sends ?? 0) + 1) > 60) return;
    const { action, component } = intent.n;
    const targets = this.receivers.filter((r) => action && r.actions.includes(action)).map((r) => r.object);
    const names = component ? [component.n.name] : this.manifest.components.filter((c) => c.kind === "receiver" && action && this.isOn(c) && c.filters.some((f) => f.actions.includes(action))).map((c) => c.name);
    this.vm.post(() => {
      for (const name of names) { this.told.add(name); const object = this.create(name); if (object) targets.push(object); }
      for (const object of targets) this.deliver(object, intent, ordered);
    });
  }

  deliver(object, intent, ordered) {
    if (ordered) this.delivering = "sms";
    object.intent = intent;
    if (this.vm.methodNamed(object.cls ?? {}, "onReceive", 2)) return mainRun(this.vm, object, "onReceive", [this.app, intent]);
    if (/DEVICE_ADMIN_ENABLED/.test(intent.n.action)) mainRun(this.vm, object, "onEnabled", [this.app, intent]);
  }
}

const RINGING = [["state", "RINGING"], ["incoming_number", CALLER], ["subscription", 1]];
const PUSHED = [["message", "Hello"], ["title", "News"], ["body", "Hello"], ["type", "1"], ["collapse_key", "do_not_collapse"], ["from", "123456789012"]];
const NEWS = new Map(Object.entries({
  "android.intent.action.PHONE_STATE": [[RINGING], [[["state", "OFFHOOK"], ["incoming_number", CALLER]]], [[["state", "IDLE"], ["incoming_number", CALLER]]]],
  "android.intent.action.NEW_OUTGOING_CALL": [[[["android.intent.extra.PHONE_NUMBER", CALLER]]]],
  "android.net.conn.CONNECTIVITY_CHANGE": [[[["networkType", 1], ["noConnectivity", 0]]]],
  "android.net.wifi.WIFI_STATE_CHANGED": [[[["wifi_state", 3], ["previous_wifi_state", 2]]]],
  "android.intent.action.PACKAGE_ADDED": [[[["android.intent.extra.UID", 10250]], "package:com.example.notes"]],
  "android.intent.action.PACKAGE_REMOVED": [[[["android.intent.extra.UID", 10250]], "package:com.example.notes"]],
  "android.intent.action.PACKAGE_REPLACED": [[[["android.intent.extra.UID", 10250]], "package:com.example.notes"]],
  "android.intent.action.BATTERY_CHANGED": [[[["level", 80], ["scale", 100], ["status", 3], ["plugged", 0]]]],
  "com.google.android.c2dm.intent.REGISTRATION": [[[["registration_id", "sample-push-address-0001"]]]],
  "com.google.android.c2dm.intent.RECEIVE": [[PUSHED]],
}));
const HANDLED = /^android\.(?:provider\.Telephony\.(?:SMS_RECEIVED|SMS_DELIVER|WAP_PUSH_\w+|SMS_CB_RECEIVED)|app\.action\.\w+|intent\.action\.BOOT_COMPLETED|intent\.action\.(?:MASTER_CLEAR|FACTORY_RESET))$/;

function callListeners(world) {
  const { vm, manifest } = world;
  if (!manifest.permissions.has("READ_PHONE_STATE")) return;
  const number = manifest.permissions.has("READ_CALL_LOG") || manifest.permissions.has("PROCESS_OUTGOING_CALLS") ? CALLER : "";
  for (const object of (world.phoneListeners ?? []).slice(0, 5)) for (const state of [1, 2, 0]) vm.post(() => { if (state) world.phone.open("caller", "an incoming call"); mainRun(vm, object, "onCallStateChanged", vm.methodNamed(object.cls, "onCallStateChanged", 2) ? [state, number] : [state]); }, state === 1 ? 0 : state === 2 ? 1000 : 9000);
}

function tellNews(world) {
  const { vm, manifest } = world;
  const parts = manifest.components.filter((c) => c.kind === "receiver" && world.isOn(c) && !isLibraryClass(typeFrom(c.name), world.homes));
  const actions = new Set([...parts.flatMap((c) => c.filters.flatMap((f) => f.actions)), ...world.receivers.flatMap((r) => r.actions)].filter((action) => action && !HANDLED.test(action)));
  let wait = 0;
  for (const action of [...actions].slice(0, 24)) for (const [extras = [], data = null] of NEWS.get(action) ?? [[]]) {
    const calls = /PHONE_STATE|OUTGOING_CALL/.test(action);
    if (calls && !manifest.permissions.has("READ_PHONE_STATE") && !manifest.permissions.has("PROCESS_OUTGOING_CALLS")) continue;
    vm.post(() => { if (calls) world.phone.open("caller", "an incoming call"); world.broadcast(makeIntent(action, extras, data ? makeUri(data) : null)); }, calls ? wait += 1000 : 0);
  }
  for (const part of parts.filter((c) => !c.filters.some((f) => f.actions.length)).slice(0, 8)) if (!world.told.has(part.name)) vm.post(() => { if (!world.told.has(part.name)) { const intent = makeIntent(); intent.n.component = make("Landroid/content/ComponentName;", "component", { name: part.name, pkg: manifest.packageName }); world.broadcast(intent); } }, 2000);
}

function tellPush(world) {
  const { vm, manifest } = world;
  for (const part of manifest.components.filter((c) => c.kind === "service" && c.filters.some((f) => f.actions.includes("com.google.firebase.MESSAGING_EVENT")) && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 2)) {
    const object = world.running.get(part.name)?.object ?? world.create(part.name);
    if (!object?.cls) continue;
    const type = "Lcom/google/firebase/messaging/RemoteMessage;";
    const message = make(type, "push", new Map(PUSHED));
    world.sequence(object, [["attachBaseContext", [world.context]], ["onCreate"], ["onNewToken", ["sample-push-address-0001"]], ["onMessageReceived", [message]]]);
  }
}

async function script(world, pause) {
  const { vm, manifest, phone } = world;
  const main = (object, steps) => { if (object) world.sequence(object, steps); };
  const receives = (action) => manifest.components.some((c) => c.kind === "receiver" && c.filters.some((f) => f.actions.includes(action)));
  if (manifest.application) {
    const app = world.create(manifest.application);
    if (app) { world.app = app; main(app, [["attachBaseContext", [world.context]]]); }
    await vm.drain(0, pause);
  }
  for (const provider of manifest.components.filter((c) => c.kind === "provider" && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 8)) main(world.create(provider.name), [["attachInfo", [world.context, new JObject("Landroid/content/pm/ProviderInfo;")]], ["onCreate"]]);
  startInitializers(world);
  if (world.app.cls) { main(world.app, [["onCreate"]]); await vm.drain(2000, pause); }
  const front = manifest.launcher ?? manifest.components.find((c) => /^activity/.test(c.kind) && c.enabled);
  if (front) world.start("activity", front.target || front.name, makeIntent("android.intent.action.MAIN"));
  await vm.drain(20000, pause);
  world.pressing = phone.pressing = true;
  const handled = Boolean(world.pages?.length || world.clicks.length);
  if (world.pages?.length) { vm.post(() => pressPages(vm)); await vm.drain(3000, pause); }
  for (let round = 0; round < 3 && world.clicks.length; round++) {
    const clicks = world.clicks.splice(0).slice(0, 12);
    for (const click of clicks) vm.post(() => mainRun(vm, click.object, click.method ?? "onClick", click.args ?? [click.view]));
    if (world.canvases) vm.post(() => repaint(vm), 500);
    await vm.drain(5000, pause);
  }
  world.pressing = phone.pressing = false;
  phone.away = !handled;
  if (phone.asked.has("admin") || manifest.components.some((c) => c.permission === "android.permission.BIND_DEVICE_ADMIN")) { phone.asked.add("admin"); world.broadcast(makeIntent("android.app.action.DEVICE_ADMIN_ENABLED")); }
  if (receives("android.intent.action.BOOT_COMPLETED")) world.broadcast(makeIntent("android.intent.action.BOOT_COMPLETED"));
  for (const service of manifest.components.filter((c) => c.kind === "service" && !c.permission && world.isOn(c) && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 12)) if (!world.running.has(service.name)) world.start("service", service.name, makeIntent(service.filters[0]?.actions[0] ?? null));
  await vm.drain(10000, pause);

  if (manifest.permissions.has("RECEIVE_SMS") || manifest.permissions.has("READ_SMS")) {
    if (manifest.permissions.has("RECEIVE_SMS")) {
      const data = encode(JSON.stringify(NEW_TEXT));
      const pdus = new JArray("[Ljava/lang/Object;", [new JArray("[B", new Int8Array(data))]);
      for (const action of ["android.provider.Telephony.SMS_RECEIVED", ...(world.isTextApp() ? ["android.provider.Telephony.SMS_DELIVER"] : [])]) world.broadcast(makeIntent(action, [["pdus", pdus], ["format", "3gpp"], ["subscription", 1]]), true);
    }
    for (const { address, object } of world.observers) if (/sms/.test(address)) mainRun(vm, object, "onChange", [0]);
    await vm.drain(10000, pause);
    world.delivering = "";
  }
  tellNews(world);
  callListeners(world);
  tellPush(world);
  await vm.drain(12000, pause);
  if (world.clipWatchers.length) { for (const object of world.clipWatchers.slice(0, 4)) mainRun(vm, object, "onPrimaryClipChanged"); await vm.drain(3000, pause); }
  if (world.listener) {
    const object = world.create(world.listener);
    if (object) {
      main(object, [["attachBaseContext", [world.context]], ["onCreate"], ["onListenerConnected"], ["onNotificationPosted", [make("Landroid/service/notification/StatusBarNotification;", "note", null)]]]);
      await vm.drain(8000, pause);
    }
  }
  if (world.accessibility) {
    const object = world.create(world.accessibility);
    if (object) {
      main(object, [["attachBaseContext", [world.context]], ["onCreate"], ["onServiceConnected"]]);
      await vm.drain(5000, pause);
      await useScreens(world, object, (target, event) => mainRun(vm, target, "onAccessibilityEvent", [event]), (time) => vm.drain(time, pause));
    }
  }
  for (const service of manifest.components.filter((c) => c.kind === "service" && SYSTEM_PART.test(c.permission ?? "") && world.isOn(c) && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 4)) if (!world.running.has(service.name)) world.start("service", service.name, makeIntent(service.filters[0]?.actions[0] ?? null));
  for (const name of [...world.missing]) if (vm.find(typeFrom(name))) { const part = manifest.components.find((c) => c.name === name); if (part) world.start(/^activity/.test(part.kind) ? "activity" : "service", name, makeIntent()); else world.create(name); }
  startForgotten(world);
  await vm.drain(3600000, pause);
  world.pressing = phone.pressing = true;
  for (const part of manifest.components.filter((c) => c.kind === "activity" && world.isOn(c) && !world.running.has(c.name) && !isLibraryClass(typeFrom(c.name), world.homes)).slice(0, 8)) { world.starts = 0; world.start("activity", part.name, makeIntent(part.filters[0]?.actions[0] ?? null)); }
  await vm.drain(5000, pause);
  world.pressing = phone.pressing = false;
  await vm.drain(90000000, pause);
}

const SYSTEM_PART = /^android\.permission\.BIND_(?!ACCESSIBILITY_SERVICE|NOTIFICATION_LISTENER_SERVICE|JOB_SERVICE|DEVICE_ADMIN)/;
function checkIcon(world) {
  const { manifest, phone, switched } = world;
  const fronts = manifest.components.filter((c) => /^activity/.test(c.kind) && c.filters.some((f) => f.actions.includes("android.intent.action.MAIN") && f.categories.includes("android.intent.category.LAUNCHER")));
  const shown = fronts.filter((c) => { const state = switched.get(c.name) ?? 0; return state === 1 || state === 0 && c.enabled; });
  if (fronts.some((c) => c.enabled) && !shown.length) phone.log("icon", world.quietly ? "Removed its icon from the phone so that you can't find it" : "Has a button that removes its icon from the phone", fronts[0].name, world.quietly ? 3 : 1);
}

const RANK = ["nothing", "suspicious", "danger"];
export async function runInFakePhone(name, bytes, options = {}) {
  const { onEvent = () => {}, milliseconds = 15000 } = options, from = performance.now(), told = new Set();
  const tell = (event) => { const key = `${event.kind}|${event.title}|${event.detail}`; if (!told.has(key)) { told.add(key); onEvent(event); } };
  const { wanted, ...first } = await runOnce(name, bytes, { ...options, onEvent: tell });
  const left = milliseconds - (performance.now() - from), country = wanted?.[0];
  if (!country || first.verdict === "danger" || left < milliseconds / 2) return first;
  const { wanted: _, ...second } = await runOnce(name, bytes, { ...options, inspect: null, onEvent: tell, milliseconds: left, country });
  return RANK.indexOf(second.verdict) > RANK.indexOf(first.verdict) ? second : first;
}

async function runOnce(name, bytes, { onEvent = () => {}, pause = async () => {}, milliseconds = 15000, inspect = null, country = "us" } = {}) {
  const unsupported = (reason) => ({ supported: false, reason });
  const app = await openApp(bytes);
  if (!app) return unsupported("This Android app is damaged, so the fake phone can't start it.");
  const [base] = app.archives;
  const settings = await base.read("AndroidManifest.xml", 16 * 1024 * 1024);
  const tableBytes = base.has("resources.arsc") ? await base.read("resources.arsc", 64 * 1024 * 1024) : null;
  const table = tableBytes ? new ResourceTable(tableBytes) : null;
  const manifest = settings ? readManifest(parseXml(settings), table) : null;
  if (!manifest) return unsupported("The settings of this Android app are damaged, so the fake phone can't start it.");
  const phone = new FakePhone(manifest.packageName, onEvent);
  const answers = (kinds, action) => manifest.components.some((c) => kinds.test(c.kind) && c.filters.some((f) => f.actions.includes(action)));
  if (answers(/^activity/, "android.intent.action.DIAL")) for (const id of ["contacts", "calls"]) phone.ownData.add(id);
  if (answers(/^receiver$/, "android.provider.Telephony.SMS_DELIVER")) for (const id of ["contacts", "sms"]) phone.ownData.add(id);
  phone.disguised = findBrand(manifest.label, manifest.packageName)?.genuine === false;
  const world = new World(app.archives, app.bundle ? base.bytes : bytes, manifest, table, phone, country);
  const vm = new Vm(world, { deadline: performance.now() + milliseconds });
  world.vm = vm;
  let size = 0;
  for (const archive of app.archives) for (const file of archive.names().filter((n) => /^classes\d*\.dex$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
    const code = await archive.read(file, MAX_CODE);
    if (!isDex(code) || size + code.length > MAX_CODE) continue;
    size += code.length;
    try { for (const dex of dexFiles(code)) vm.addDex(dex); } catch {}
    await pause();
  }
  if (!size) return unsupported("This file has no Android code of its own, so there is nothing to start.");
  const result = { supported: true, runner: "android", ended: "finished", error: "" };
  if (usesPages(vm)) world.quick = await loadQuickJs();
  try { await script(world, pause); } catch (error) {
    if (error instanceof Stop) result.ended = error.reason;
    else { result.ended = "crash"; result.error = String(error?.message ?? error).slice(0, 300); vm.noteError(error); }
  }
  closePages(world);
  if (vm.stuck && result.ended === "finished") result.ended = "steps";
  try { checkIcon(world); } catch {}
  const idle = !world.started && !world.missing.size;
  if (idle) { result.ended = "hidden"; result.error = "This app has no window and nothing else that the fake phone can start."; }
  else if (!world.started) { result.ended = "hidden"; result.error = "The real code of this app is hidden, and the fake phone could not unlock it."; }
  else if (result.ended === "finished" && world.missing.size && world.missing.has(manifest.launcher?.target || manifest.launcher?.name)) { result.ended = "hidden"; result.error = "The main part of this app is hidden, and the fake phone could not unlock it."; }
  const verdict = judgePhone(phone), kit = verdict === "nothing" && result.ended !== "hidden" ? kitOf(world) : null;
  if (verdict === "nothing" && result.ended === "finished" && (vm.handedOver || world.native) && vm.ownSize() <= SMALL_APP) Object.assign(result, { ended: "hidden", error: "Almost all of this app is machine code, which the fake phone can't run." });
  if (kit) result.error = kit.name === "machine code" ? "The main part of this app is machine code, which the fake phone can't run." : `The main part of this app is made with ${kit.name}, which the fake phone can't run.`;
  if (kit) Object.assign(result, { ended: "hidden", progress: { early: true, stoppedAt: result.error.slice(0, -1) } });
  if (result.ended === "hidden" && verdict === "nothing" && !idle) Object.assign(result, { unseen: true, progress: { early: true, stoppedAt: result.error.replace(/\.$/, "") } });
  const shipped = new Set();
  for (const dex of vm.dexes.slice(0, 40)) for (let i = 0; i < dex.stringIds.count && phone.decoded.size; i++) { const text = dex.string(i); if (phone.decoded.has(text)) shipped.add(text); }
  inspect?.({ steps: vm.steps, used: vm.used, failures: vm.failures, unknown: world.unknown, internal: vm.internal, started: world.started ?? 0 });
  return {
    ...result, wanted: [...world.wanted], verdict, events: phone.events, output: phone.output, opened: [...phone.touched].map(([id, label]) => ({ id, label })),
    leaks: phone.leaks.map(({ label, destination }) => ({ label, destination })), memory: [...phone.decoded].filter((text) => !shipped.has(text)).join("\n").slice(0, 400000),
  };
}
