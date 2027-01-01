import { ClassFile, isClassFile } from "./java-class.js";
import { pressKeys } from "./java-desk.js";
import { GAME, JavaWorld } from "./java-pc.js";
import { heldBack } from "./java-reach.js";
import { JavaVm } from "./java-vm.js";
import { decode, texts, typeFrom } from "./phone-java.js";
import { JavaThrow, JObject, Stop, Thread } from "./phone-vm.js";
import { folderName } from "./shells.js";

const MODS = /^L(?:net\/minecraftforge\/fml\/common|net\/neoforged\/fml\/common|cpw\/mods\/fml\/common)\/Mod;$/;
const BUS = /\/(?:Mod\$|)EventBusSubscriber;$/;
const LISTENS = /\/(?:SubscribeEvent|EventHandler|Mod\$EventHandler|Listener|EventTarget|Subscribe);$/;
const INJECTS = /^Lorg\/spongepowered\/asm\/mixin\/injection\/|^Lcom\/llamalad7\/mixinextras\//;
const GAME_START = /(?:^|[/.])(?:class_310|MinecraftClient|Minecraft|class_542|Main);?$/;
const targetsOf = (mark) => [mark.values.get("value"), mark.values.get("targets")].flat().map((one) => String(one?.type ?? one ?? ""));
const START_MIXIN = "Lorg/spongepowered/asm/mixin/Mixin;";
const MAX_SCAN = 8000, MAX_LISTENERS = 60, MAX_MIXINS = 60, MAX_LIBRARY = 60, MAX_STARTS = 40, HOOK_LIMIT = 3000, IDLE_STEPS = 8e6;
const REACHES = /^L(?:java\/net\/(?:HttpURLConnection|URLConnection|Socket|URLClassLoader|http\/HttpClient)|java\/lang\/(?:Runtime|ProcessBuilder)|okhttp3\/OkHttpClient|org\/apache\/http\/client\/HttpClient|java\/awt\/Robot);$/;
const STARTS = /^(?:start|run|init|main|load|launch|execute|invoke|premain|agentmain|attach|install|setup|begin|initialize)$/i;
const LIBRARIES = /^L(?:oshi|mslinks|javassist|gnu|jdk|sun|net\/(?:bytebuddy|java|jpountz|lingala|kyori|objecthunter)|com\/(?:sun|github|formdev|esotericsoftware|zaxxer|mysql|mongodb|ibm|typesafe|viaversion|beust|melloware)|io\/(?:github|ktor|papermc|undertow|vertx|grpc|reactivex)|reactor|joptsimple|picocli|org\/(?:joml|lwjgl|jnativehook|java_websocket|jline|fusesource|hibernate|springframework|eclipse|gradle|codehaus|checkerframework|reactivestreams|reflections|bson|h2|mariadb|postgresql|w3c|xml|ow2|osgi|junit|mockito))\//;
const COMMON = /^L(?:kotlin|kotlinx|scala|groovy|io\/netty|okhttp3|okio|org\/(?:apache|slf4j|bouncycastle|objectweb|json|jetbrains|intellij|spongepowered|jsoup|yaml|sqlite)|com\/(?:google|fasterxml|squareup|sun\/jna|mojang|llamalad7|electronwill)|net\/fabricmc|javax)\//;

const manifestOf = (data) => {
  const found = new Map();
  for (const line of decode(data ?? new Uint8Array()).replace(/\r?\n /g, "").split(/\r?\n\r?\n/)[0].split(/\r?\n/)) { const at = line.indexOf(":"); if (at > 0) found.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim()); }
  return found;
};
const readJson = (data) => { try { return JSON.parse(decode(data).replace(/^\ufeff/, "").replace(/[\u0000-\u001f]+/g, " ")); } catch { return null; } };
const fileIn = (part, name) => (part.archive.has(name) ? part.archive.readNow(name) : null);
const entryName = (entry) => (typeof entry === "string" ? entry : entry?.value ?? entry?.class ?? null);

function describe(part) {
  const found = { manifest: manifestOf(fileIn(part, "META-INF/MANIFEST.MF")), entries: [], mod: "", plugin: [], mixins: [] };
  const fabric = fileIn(part, "fabric.mod.json"), quilt = fileIn(part, "quilt.mod.json");
  const settings = readJson(fabric ?? new Uint8Array()) ?? readJson(quilt ?? new Uint8Array())?.quilt_loader ?? null;
  if (fabric || quilt) {
    found.mod = "fabric";
    const order = ["preLaunch", "pre_launch", "main", "init", "client", "client_init", "server"];
    const given = Object.entries(settings?.entrypoints ?? {});
    for (const [kind, list] of given.sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99)) for (const entry of [list].flat().slice(0, 20)) { const name = entryName(entry); if (typeof name === "string") found.entries.push({ kind, name }); }
    for (const name of Object.values(settings?.languageAdapters ?? {})) if (typeof name === "string") found.entries.unshift({ kind: "adapter", name });
    for (const one of [settings?.mixins ?? settings?.mixin ?? []].flat()) { const name = typeof one === "string" ? one : one?.config; if (typeof name === "string") found.mixins.push(name); }
  }
  found.forge = part.names.some((name) => /^(?:mcmod\.info|META-INF\/(?:neoforge\.)?mods\.toml)$/.test(name)) || found.manifest.has("fmlcoreplugin");
  if (found.forge) found.mod ||= "forge";
  for (const name of ["plugin.yml", "paper-plugin.yml", "bungee.yml"]) { const main = /^main\s*:\s*["']?([\w.$]+)/m.exec(decode(fileIn(part, name) ?? new Uint8Array()))?.[1]; if (main) { found.plugin.push(main); found.mod ||= "server"; } }
  const velocity = readJson(fileIn(part, "velocity-plugin.json") ?? new Uint8Array())?.main;
  if (typeof velocity === "string") { found.plugin.push(velocity); found.mod ||= "server"; }
  for (const name of (found.manifest.get("mixinconfigs") ?? "").split(",")) if (name.trim()) found.mixins.push(name.trim());
  return found;
}

const GUIDE = /\busage\b[^\n]{0,40}:|^\s*-{1,2}[a-z][\w-]*\b[^\n]*?\s{2,}\S|--help\b|\b(?:missing|needs?|no|specify|provide|expected|required)\b[^\n]{0,40}\b(?:arguments?|parameters?|file ?names?|input|options?|commands?|files?)\b/im;

class Runner {
  constructor(world, vm, pause) { Object.assign(this, { world, vm, pause, started: 0, wanted: [], exited: false }); }

  async phase(action, milliseconds = 20000, budget = 0) {
    const { vm } = this;
    vm.stepLimit = budget ? vm.steps + budget : Infinity;
    try { action(); await vm.drain(milliseconds, this.pause); } catch (error) {
      if (!(error instanceof Stop) || error.reason !== "exit" && error.reason !== "phase") throw error;
      this.exited ||= error.reason === "exit";
      vm.threads = [];
      vm.tasks = [];
      vm.current = null;
      vm.nest = 0;
    }
  }

  launch(method, self, args, limit = 0) {
    const thread = new Thread("main");
    thread.limit = limit;
    thread.object = self;
    this.started++;
    this.vm.enter(thread, method, self, args);
    this.vm.threads.push(thread);
  }

  argumentsOf(method) { return method.proto.parameters.map((type) => this.world.argumentFor(this.vm, type)); }

  build(cls) {
    const { vm } = this;
    return vm.guard(() => {
      const object = vm.create(cls.name);
      const starts = [...cls.methods.values()].filter((method) => method.name === "<init>");
      const start = starts.find((method) => !method.proto.parameters.length) ?? starts.sort((a, b) => a.proto.parameters.length - b.proto.parameters.length)[0];
      this.started++;
      if (start) vm.call(start, object, this.argumentsOf(start));
      return object;
    });
  }

  find(name) {
    const cls = this.vm.find(typeFrom(name));
    if (!cls) this.world.gap(`${name}, the part that should start`);
    return cls;
  }

  async main(name, args = []) {
    const cls = this.find(name);
    if (!cls) return;
    const { vm } = this;
    const start = cls.methods.get("main([Ljava/lang/String;)V") ?? cls.methods.get("main()V");
    const inherited = start ?? vm.findMethod(cls, "main([Ljava/lang/String;)V");
    if (!inherited || !this.canStart(inherited)) { this.world.gap(`${name} has no start`); return; }
    await this.phase(() => {
      vm.guard(() => vm.initialize(cls));
      const self = inherited.access & 8 ? null : this.build(cls);
      if (inherited.offset) this.launch(inherited, self, inherited.proto.parameters.length ? [texts(args)] : []);
      else vm.guard(() => this.callNative(inherited));
    }, 60000);
  }

  async agent(name) {
    const cls = this.find(name);
    if (!cls) return;
    const start = ["premain", "agentmain"].map((one) => this.vm.methodNamed(cls, one)).find((method) => method?.offset);
    if (start) await this.phase(() => { this.vm.guard(() => this.vm.initialize(cls)); this.launch(start, null, ["", new JObject("Ljava/lang/instrument/Instrumentation;")].slice(0, start.proto.parameters.length)); });
  }

  async entry({ kind, name }) {
    const [place, member] = name.split("::");
    const cls = this.find(place);
    if (!cls) return;
    await this.phase(() => {
      this.vm.guard(() => this.vm.initialize(cls));
      if (member) { const method = this.vm.methodNamed(cls, member); if (method?.offset) this.launch(method, method.access & 8 ? null : this.build(cls), this.argumentsOf(method)); return; }
      const object = this.build(cls);
      if (!object) return;
      const wanted = ["onInitialize", "onInitializeClient", "onPreLaunch", "onInitializeServer"].map((one) => this.vm.methodNamed(cls, one)).filter((method) => method?.offset);
      const matching = wanted.filter((method) => kind === "main" ? method.name === "onInitialize" : /^client/.test(kind) ? method.name === "onInitializeClient" : /^pre/.test(kind) ? method.name === "onPreLaunch" : true);
      for (const method of matching.length ? matching : wanted) this.launch(method, object, this.argumentsOf(method));
    });
  }

  async plugin(name) {
    const cls = this.find(name);
    if (!cls) return;
    await this.phase(() => {
      const object = this.build(cls);
      if (!object) return;
      for (const one of ["onLoad", "onEnable", "onProxyInitialization"]) { const method = this.vm.methodNamed(cls, one); if (method?.offset) this.launch(method, object, this.argumentsOf(method)); }
    });
  }

  classesOf(part, libraries = null) {
    const found = [];
    for (const type of part.classes.slice(0, MAX_SCAN)) {
      if (COMMON.test(type) || libraries?.(type)) continue;
      const cls = this.vm.find(type);
      if (cls?.file) found.push(cls);
    }
    return found;
  }

  listeners(cls, object, limit) {
    let count = 0;
    for (const method of cls.methods.values()) {
      if (!method.member || !method.offset || this.listened >= limit) continue;
      const marks = cls.file.annotations(method.member.attributes);
      if (!marks.some((mark) => LISTENS.test(mark.type))) continue;
      if (!(method.access & 8) && !object) continue;
      this.listened = (this.listened ?? 0) + 1;
      count++;
      this.vm.guard(() => this.launch(method, method.access & 8 ? null : object, this.argumentsOf(method), HOOK_LIMIT));
    }
    return count;
  }

  async forge(part) {
    const all = this.classesOf(part);
    const marked = all.map((cls) => ({ cls, marks: cls.file.annotations(cls.file.attributes) }));
    for (const { cls, marks } of marked) {
      if (!marks.some((mark) => MODS.test(mark.type))) continue;
      await this.phase(() => {
        this.vm.guard(() => this.vm.initialize(cls));
        const object = this.build(cls);
        if (object) this.listeners(cls, object, MAX_LISTENERS);
      });
    }
    for (const { cls, marks } of marked) if (marks.some((mark) => BUS.test(mark.type))) await this.phase(() => this.listeners(cls, null, MAX_LISTENERS));
  }

  async mixins(part, names) {
    const { vm } = this, found = [];
    for (const name of names.slice(0, 6)) {
      const settings = readJson(fileIn(part, name) ?? new Uint8Array());
      for (const one of [...settings?.mixins ?? [], ...settings?.client ?? []]) {
        const cls = typeof one === "string" && vm.find(typeFrom(`${settings.package ?? ""}.${one}`));
        const mark = cls && cls.file.annotations(cls.file.attributes).find((one) => one.type === START_MIXIN);
        if (!mark) continue;
        const handlers = [...cls.methods.values()].filter((method) => method.offset && method.member && cls.file.annotations(method.member.attributes).some((mark) => INJECTS.test(mark.type)));
        if (handlers.length) found.push({ cls, handlers, first: targetsOf(mark).some((type) => GAME_START.test(type)) || /MinecraftClient|MixinMinecraft$/.test(one) });
      }
    }
    found.sort((a, b) => b.first - a.first);
    let count = 0;
    const attempt = async ({ cls, handlers }) => {
      const before = { broken: vm.broken, breaks: [...vm.breaks] };
      await this.phase(() => {
        const object = vm.guard(() => vm.create(cls.name));
        for (const method of handlers) vm.guard(() => this.launch(method, method.access & 8 ? null : object, this.argumentsOf(method), HOOK_LIMIT));
      }, 3000);
      const failed = vm.breaks.length > before.breaks.length;
      return { failed, before };
    };
    const again = [];
    for (const one of found) {
      if (count >= MAX_MIXINS) break;
      one.handlers = one.handlers.slice(0, MAX_MIXINS - count);
      count += one.handlers.length;
      const { failed, before } = await attempt(one);
      if (failed) { Object.assign(vm, before); again.push(one); }
    }
    for (const one of again) await attempt(one);
  }

  canStart = (method) => Boolean(method.offset) || Boolean(method.access & 0x100 && this.world.natives?.libraryFor(method));
  callNative(method) { this.started++; return this.world.nativeCall(this.vm, method, null, this.argumentsOf(method)); }

  hiddenStarts(part) {
    const canStart = this.canStart;
    const outer = (type) => type.replace(/\$.*;$/, ";"), used = new Set();
    const own = describe(part).manifest.get("main-class")?.split(".").slice(0, 3).join("/") ?? "?";
    const shaded = part.names.map((name) => /^META-INF\/maven\/([^/]+)\/[^/]+\/pom\.properties$/.exec(name)?.[1]).filter((group) => group?.includes(".")).map((group) => `L${group.replaceAll(".", "/")}/`);
    const all = this.classesOf(part, (type) => !type.startsWith(`L${own}`) && (LIBRARIES.test(type) || shaded.length > 1 && shaded.some((group) => type.startsWith(group))));
    for (const { file, name } of all) for (let i = 1; i < file.tags.length; i++) if (file.tags[i] === 7) { const type = file.type(i); if (outer(type) !== outer(name)) used.add(outer(type)); }
    const ran = all.filter((cls) => cls.state).length;
    const idle = all.filter((cls) => !(cls.file.access & 0x600) && ![...cls.methods.values()].some((method) => method.code && method.name !== "<clinit>"));
    const roots = idle.filter((cls) => outer(cls.name) === cls.name && !used.has(cls.name));
    const named = idle.filter((cls) => !roots.includes(cls) && [...cls.methods.values()].some((method) => canStart(method) && (method.access & 9) === 9 && /^(?:main|start|launch|premain|agentmain|execute|init|load|run)$/i.test(method.name)));
    return { all: all.length, ran, starts: [...roots, ...named] };
  }

  async exploreMod(part) {
    const { vm, world } = this;
    const before = { gaps: new Map(world.gaps), broken: vm.broken, internal: vm.internal, stuck: vm.stuck, breaks: [...vm.breaks] };
    const half = performance.now() + Math.max(0, vm.deadline - performance.now()) / 2, limit = vm.steps + 40e6;
    const idle = this.classesOf(part, (type) => LIBRARIES.test(type)).filter(({ file, ...cls }) => { if (file.access & 0x600) return false; for (let i = 1; i < file.tags.length; i++) if (file.tags[i] === 7 && REACHES.test(file.type(i))) return true; return false; });
    for (const cls of idle.slice(0, MAX_STARTS)) {
      const methods = [...cls.methods.values()].filter((method) => method.offset && !method.code && !(method.access & 0x1000) && method.name[0] !== "<" && method.proto.parameters.length < 4 && !/^(?:get|is|has|to|set|equals|hashCode|close|compare)/.test(method.name)).slice(0, 8);
      let object = null;
      if (methods.some((method) => !(method.access & 8))) await this.phase(() => { object = this.build(cls); }, 1000);
      for (const method of methods) {
        if (performance.now() > half || vm.steps > limit) break;
        if (method.access & 8 || object) await this.phase(() => { vm.guard(() => this.launch(method, method.access & 8 ? null : object, this.argumentsOf(method))); }, 3000);
      }
    }
    await this.after();
    world.gaps = before.gaps;
    Object.assign(vm, { broken: before.broken, internal: before.internal, stuck: before.stuck, breaks: before.breaks });
  }

  async explore(part) {
    const { vm, world } = this;
    const { canStart } = this, { all, ran, starts } = this.hiddenStarts(part);
    this.partial = all >= 20 && ran < all / 10 && !(this.started && GUIDE.test(world.pc.output));
    const before = { gaps: new Map(world.gaps), broken: vm.broken, internal: vm.internal, stuck: vm.stuck, failures: vm.failures.length };
    const half = performance.now() + Math.max(0, vm.deadline - performance.now()) / 2, limit = vm.steps + 60e6;
    for (const cls of starts.slice(0, MAX_STARTS)) {
      if (performance.now() > half || vm.steps > limit) break;
      const plain = [...cls.methods.values()].filter((method) => canStart(method) && method.access & 8 && !(method.access & 0x1000) && method.name[0] !== "<" && method.proto.parameters.length < 4);
      const wanted = plain.filter((method) => STARTS.test(method.name));
      const chosen = wanted.length ? wanted : plain.length < 4 ? plain : [];
      const runs = vm.findMethod(cls, "run()V");
      await this.phase(() => {
        vm.guard(() => vm.initialize(cls));
        for (const method of chosen.slice(0, 3)) vm.guard(() => (method.offset ? this.launch(method, null, this.argumentsOf(method)) : this.callNative(method)));
        if (runs?.offset && !(runs.access & 8) && cls.methods.has("<init>()V")) { const object = this.build(cls); if (object) this.launch(runs, object, []); }
      }, 3000);
    }
    await this.after();
    world.gaps = before.gaps;
    Object.assign(vm, { broken: before.broken, internal: before.internal, stuck: before.stuck });
  }

  answerCallbacks() {
    const { vm, world } = this;
    const waiting = world.callbacks.filter((one) => !one.done);
    for (const one of waiting) {
      one.done = true;
      const { cls } = one.object;
      if (!cls || one.object.kind === "thread") continue;
      if (this.listeners(cls, one.object, MAX_LISTENERS * 2)) continue;
      const own = [...cls.methods.values()].filter((method) => method.offset && !(method.access & 0x1008) && method.name !== "<init>" && !/^(?:get|is|has|to|equals|hashCode|close|compare)/.test(method.name));
      if (!cls.lambda && !cls.interfaces.length && !cls.info.name.includes("$")) continue;
      for (const method of own.slice(0, 4)) {
        const exact = method.template ? [...one.object.capturedTypes ?? [], ...method.template.exact.parameters].slice(-method.proto.parameters.length || undefined) : method.proto.parameters;
        vm.guard(() => this.launch(method, one.object, method.proto.parameters.map((type, i) => world.argumentFor(vm, type.length === 1 ? type : exact[i] ?? type)), world.mod ? HOOK_LIMIT : 0));
      }
    }
    return waiting.length;
  }

  heldPart() {
    const { vm, world } = this;
    if (!vm.breaks.length) return null;
    const classes = [...vm.sources.keys()].filter((type) => !COMMON.test(type) && !LIBRARIES.test(type)).slice(0, MAX_SCAN).map((type) => vm.find(type)).filter((cls) => cls?.file);
    const checked = new Set();
    for (const { text, trace } of vm.breaks) {
      const key = trace.join();
      if (checked.has(key)) continue;
      checked.add(key);
      const deed = trace.length ? heldBack(vm, trace, classes) : null;
      if (deed) return `A part of this ${world.mod === "server" ? "plugin" : "mod"} that ${deed} could not run here. ${text}`.slice(0, 300);
      if (!trace.length && / the part that should start$/.test(text) && this.started < 2) return `${text}.`;
    }
    return null;
  }

  async after() {
    const { world, vm } = this;
    for (let round = 0; round < 3; round++) {
      const buttons = world.buttons.splice(0, 12);
      if (!this.answerCallbacks() && !buttons.length && !world.keyWatchers?.length) break;
      await this.phase(() => {
        for (const listener of buttons) vm.guard(() => vm.invoke(listener, "actionPerformed", [new JObject("Ljava/awt/event/ActionEvent;")]));
        pressKeys(vm);
      }, 10000);
    }
    for (let i = 0; i < world.mains.length; i++) if (!this.began?.has(world.mains[i])) { (this.began ??= new Set()).add(world.mains[i]); await this.main(world.mains[i]); }
    while (world.jars?.length) { const part = world.jars.shift(); const { manifest } = describe(part); if (manifest.get("main-class")) await this.main(manifest.get("main-class")); }
    const budget = world.mod ? IDLE_STEPS : 0;
    await this.phase(() => {}, 3600000, budget);
    await this.phase(() => {}, 90000000, budget);
    await this.phase(() => { for (const hook of world.hooks.splice(0, 10)) vm.guard(() => vm.invoke(hook, "run", [])); }, 5000);
  }
}

const mentions = (bytes, text) => { const first = text.charCodeAt(0); for (let at = bytes.indexOf(first); at >= 0 && at <= bytes.length - text.length; at = bytes.indexOf(first, at + 1)) { let i = 1; while (i < text.length && bytes[at + i] === text.charCodeAt(i)) i++; if (i === text.length) return true; } return false; };
function needsMachine({ world, vm }, part) {
  if (part.names.some((name) => /\.dll$/i.test(name))) return true;
  for (const type of part.classes.slice(0, MAX_SCAN)) {
    if (COMMON.test(type) || LIBRARIES.test(type)) continue;
    const { file } = vm.find(type) ?? {};
    if (file && mentions(file.bytes, "java/lang/System") && (mentions(file.bytes, "loadLibrary") || mentions(file.bytes, "\0\u0004load"))) return true;
  }
  return Boolean(world.natives);
}

async function script(runner, name, bytes) {
  const { world, vm } = runner;
  if (isClassFile(bytes)) {
    const file = new ClassFile(bytes);
    vm.addClass(file.name, () => bytes, world.pc.program);
    const cls = vm.find(file.name);
    if (!cls) return "damaged";
    if (vm.findMethod(cls, "main([Ljava/lang/String;)V")?.offset) await runner.main(file.name.slice(1, -1).replaceAll("/", "."));
    else await runner.phase(() => { runner.started++; vm.guard(() => vm.initialize(cls)); });
    await runner.after();
    return "";
  }
  const part = world.addArchive(bytes, world.pc.program);
  if (!part) return "damaged";
  const about = describe(part), { manifest } = about;
  const nested = [];
  for (const inner of part.names.filter((one) => /^(?:META-INF\/(?:jars|jarjar)|BOOT-INF\/lib|WEB-INF\/lib|lib)\/.+\.jar$/i.test(one)).slice(0, 80)) {
    const data = part.archive.readNow(inner);
    const added = data && world.addArchive(data, `${world.pc.program}!/${inner}`);
    if (added && /^META-INF\/jar/i.test(inner)) nested.push(added);
  }
  if (part.names.some((one) => one.startsWith("BOOT-INF/classes/"))) part.classes.push(...world.addArchive(bytes, world.pc.program, { prefix: "BOOT-INF/classes/" }).classes);
  const all = [{ part, about }, ...nested.map((one) => ({ part: one, about: describe(one) }))];
  world.mod = about.mod || all.find((one) => one.about.mod)?.about.mod || "";
  const fits = part.classes.some((type) => /^Lnet\/minecraft\//.test(type));
  if (!world.mod && !manifest.get("main-class") && fits) world.mod = "forge";
  if (world.mod) { const folder = world.mod === "server" ? folderName(world.pc.program) : GAME; world.pc.folder = folder; }
  world.onlyHelpers = !part.classes.length;
  world.useProperties();
  await runner.pause();
  if (needsMachine(runner, part)) { const { openNativeHost } = await import("./java-native.js"); world.natives = await openNativeHost(world, vm); }

  for (const key of ["premain-class", "agent-class", "launcher-agent-class"]) if (manifest.get(key)) await runner.agent(manifest.get(key));
  if (manifest.get("fmlcoreplugin")) { const cls = runner.find(manifest.get("fmlcoreplugin")); if (cls) await runner.phase(() => { const object = runner.build(cls); if (object) for (const one of ["getASMTransformerClass", "injectData", "call"]) { const method = vm.methodNamed(cls, one); if (method?.offset) runner.launch(method, object, runner.argumentsOf(method)); } }); }
  for (const { part: one, about: said } of all) {
    if (world.isHelperPart(one)) continue;
    for (const entry of said.entries) await runner.entry(entry);
    for (const plugin of said.plugin) await runner.plugin(plugin);
    if (said.forge || one === part && world.mod === "forge") await runner.forge(one);
  }
  if (manifest.get("main-class")) await runner.main(/^org\.springframework\.boot\.loader\./.test(manifest.get("main-class")) && manifest.get("start-class") || manifest.get("main-class"));
  for (const { part: one, about: said } of all) if (said.mixins.length && !world.isHelperPart(one)) await runner.mixins(one, said.mixins);
  if (!runner.started) {
    const starts = runner.classesOf(part).filter((cls) => cls.methods.get("main([Ljava/lang/String;)V")?.offset).slice(0, 4);
    for (const cls of starts) await runner.main(cls.name.slice(1, -1).replaceAll("/", "."));
    if (!starts.length) {
      runner.library = true;
      for (const cls of runner.classesOf(part).filter((one) => one.methods.has("<clinit>()V")).slice(0, MAX_LIBRARY)) await runner.phase(() => { vm.guard(() => vm.initialize(cls)); }, 1000);
    }
  }
  await runner.after();
  if (world.mod) await runner.exploreMod(part);
  else if (!manifest.get("premain-class")) await runner.explore(part);
  return "";
}

export async function runJava(bytes, pc, { milliseconds = 15000, pause = async () => {}, name = "", inspect = null } = {}) {
  pc.folder ??= folderName(pc.program);
  const key = pc.program.toLowerCase();
  if (!pc.files.has(key)) pc.files.set(key, { path: pc.program, data: bytes });
  const world = new JavaWorld(pc, bytes);
  const vm = new JavaVm(world, { deadline: performance.now() + milliseconds, maxSteps: 400e6 });
  world.vm = vm;
  const reveal = pc.reveal;
  pc.reveal = (text) => (reveal?.(text) ?? "") + world.phone.reveal(text);
  const runner = new Runner(world, vm, pause);
  const result = { ended: "finished", error: null };
  const stop = (reason) => { result.ended = "stopped"; result.error = reason; };
  try { if (await script(runner, name, bytes) === "damaged") stop("This file is damaged, so the fake PC can't start it."); } catch (error) {
    if (error instanceof Stop) result.ended = error.reason;
    else { stop("The fake PC could not run a part of this program."); vm.noteError(error instanceof JavaThrow ? new Error(vm.describe(error.object)) : error); }
  }
  try { world.endTalks(vm); } catch (error) { if (!(error instanceof Stop)) vm.noteError(error); }
  if (world.mod) for (const event of pc.events.filter((one) => one.kind === "startup")) pc.log("dropped", "A mod or plugin made something start with Windows", event.detail, 3);
  pc.reveal = reveal;
  const nativeText = world.natives?.texts() ?? "";
  world.natives?.close();
  if (vm.stuck && result.ended === "finished") result.ended = "steps";
  if (result.ended === "finished" && world.mod && runner.started) {
    const held = runner.heldPart();
    if (held) stop(held);
  } else if (result.ended === "finished") {
    const [gap] = world.gaps.keys();
    if (runner.library) stop("Nothing in this file starts by itself, so the fake PC could only start small parts of it.");
    else if (!runner.started) stop("The fake PC found no part that starts.");
    else if (gap) stop(`The fake PC does not have ${gap}.`);
    else if (vm.internal) stop("The fake PC could not run a part of this program.");
    else if (runner.partial) stop("Only a small part of this program ran, because nothing else in it starts by itself.");
    else if (vm.broken) stop(`The program stopped early: ${vm.broken}`.slice(0, 300));
  }
  const shipped = new Set();
  if (world.phone.decoded.size) for (const cls of vm.classes.values()) for (let i = 1; i < (cls?.file?.tags.length ?? 0); i++) if (cls.file.tags[i] === 1) { const text = cls.file.text(i); if (world.phone.decoded.has(text)) shipped.add(text); }
  result.memory = [...world.phone.decoded].filter((text) => !shipped.has(text)).concat(nativeText).join("\n").slice(0, 400000);
  inspect?.({ steps: vm.steps, used: vm.used, failures: vm.failures, unknown: world.unknown, gaps: [...world.gaps.keys()], internal: vm.internal, started: runner.started, mod: world.mod });
  return result;
}
