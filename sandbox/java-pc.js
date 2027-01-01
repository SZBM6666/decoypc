import { openPackage } from "../core/formats/android-package.js";
import { ClassFile, isClassFile } from "./java-class.js";
import { callNative, DESK_KINDS, deskCalls, isWindowsLibrary, REPLACED } from "./java-desk.js";
import { annotationValue, EXTRA_KINDS, extraCalls } from "./java-extras.js";
import { GENERIC_KINDS, genericCalls } from "./java-generic.js";
import { javaRegex } from "./java-regex.js";
import { ancestors, typeFacts } from "./java-real.js";
import { CORE_KINDS, CORE_STATICS, classText, coreCalls } from "./java-core.js";
import { KEY_KINDS, keyCalls } from "./java-keys.js";
import { WIDE_KINDS, WIDE_STATICS, wideCalls } from "./java-wide.js";
import { absentType, constructorName, mirrored } from "./java-mirror.js";
import { REST_KINDS, REST_STATICS, restCalls } from "./java-rest.js";
import { API_KINDS, API_STATICS, apiCalls } from "./java-api.js";
import { COLLECTION_KINDS, collectionCalls, contents, guarded } from "./java-collections.js";
import { OBJECT_KINDS, objectCalls } from "./java-objects.js";
import { bulk, drain, readText, STREAM_KINDS, streamCalls } from "./java-streams.js";
import { messageText, MORE_KINDS, moreCalls } from "./java-more.js";
import { KOTLIN_KINDS, kotlinCalls } from "./java-kotlin.js";
import { accessedName, GAME_CLASS, helperAnswer, sessionValue } from "./java-game.js";
import { JAVA_KINDS, moreJava } from "./java-library.js";
import { webCalls } from "./java-web.js";
import { DECOYS, HOME, LOCAL, ROAMING } from "./decoys.js";
import { ENVIRONMENT, REPLY } from "./pc.js";
import { androidCalls } from "./phone-android.js";
import { binary, box, concat, decode, define, encode, hash, init, inputStream, items, iterate, javaCalls, KINDS, list, make, methodObject, newMap, newSet, newText, outputStream, readAll, regex, same, setInput, show, STATICS, texts, typeFrom, unsigned, unwrap, wrapFor } from "./phone-java.js";
import { makeZip } from "./downloads.js";
import { digest } from "./phone-crypto.js";
import { FakePhone } from "./phone-state.js";
import { baseOf, JArray, JavaThrow, JObject, Stop, Stuck } from "./phone-vm.js";
import { Conversation } from "./servers.js";
import { quoteWord } from "./shells.js";

const J = (name) => `Ljava/${name};`;
const OBJECT = J("lang/Object"), STRING = J("lang/String"), FILE = J("io/File"), PATH = J("nio/file/Path");
const START_TIME = 1766620800000, MAX_NESTED = 60, MAX_GHOSTS = 20000, MAX_CALLBACKS = 80, MAX_BUILT = 400;
const GAME_PLACE = /config|mods|plugin|datafolder|game|run|root|minecraft|instance|base|work|home|server|launch|world|^(?:method|func|m|field|f)_\d|^(?:getDir|getDirectory|getPath|getFolder|get|dir|path)$/i;
export const GAME = `${ROAMING}\\.minecraft`;
const BOXED = new Map([["Ljava/lang/Integer;", "I"], ["Ljava/lang/Long;", "J"], ["Ljava/lang/Boolean;", "Z"], ["Ljava/lang/Float;", "F"], ["Ljava/lang/Double;", "D"], ["Ljava/lang/Byte;", "B"], ["Ljava/lang/Short;", "S"], ["Ljava/lang/Character;", "C"]]);
export const PLATFORM = /^(?:\[|L(?:java|javax|sun|jdk|com\/sun\/(?!jna)|org\/(?:w3c\/dom|xml\/sax|ietf\/jgss))\/)/;
const GAME_PARTS = /^L(?:net\/(?:minecraft|minecraftforge|neoforged|fabricmc|md_5|kyori)|cpw\/mods|org\/(?:quiltmc|spongepowered|lwjgl|bukkit|spigotmc|joml|slf4j|jetbrains|objectweb\/asm|yaml|apache|bstats)|com\/(?:mojang|google|velocitypowered|destroystokyo|llamalad7|electronwill|ibm\/icu)|io\/(?:papermc|netty|github\/llamalad7)|it\/unimi|oshi|joptsimple|paulscode|kotlin|kotlinx|me\/clip)\//;
const aliasOf = (type) => { const shape = /^Lit\/unimi\/dsi\/fastutil\/objects\/(?:Object|Reference)(?:2(?:Object|Reference))?(?!2)\w*?(ArrayList|Set|Map);$/.exec(type)?.[1]; return shape ? J(`util/${shape === "Set" ? "HashSet" : shape === "Map" ? "HashMap" : shape}`) : null; };
const HELPERS = /^Lnet\/fabricmc\/fabric\/(?:api|impl)\//;
const REACHING = /java\/net\/(?!URI\b)|java\/lang\/(?:Runtime|ProcessBuilder)|defineClass|URLClassLoader|java\/io\/File(?:In|Out)putStream|javax\/crypto/;
const DECOR = /^L(?:javax\/(?:swing|sound|imageio|accessibility|print)|java\/(?:awt|beans|util\/logging|text|util\/prefs|lang\/management|security\/acl)|javafx|sun\/(?:awt|swing|font)|com\/sun\/java\/swing|javax\/management)\//;
const LIBRARIES = /^https?:\/\/(?:repo1?\.maven\.(?:apache\.)?org|repo\.maven\.apache\.org|maven\.(?:fabricmc|minecraftforge|neoforged|quiltmc)\.[a-z]+|libraries\.minecraft\.net|repo\.papermc\.io|hub\.spigotmc\.org|oss\.sonatype\.org|s01\.oss\.sonatype\.org|central\.sonatype\.com|jcenter\.bintray\.com|plugins\.gradle\.org)\//i;
const RELEASE = /^https?:\/\/([^/]+)\/(?:[\w.-]+\/)+?([\w.-]+)\/(\d[\w.+-]*|[\w.-]*\d[\w.+-]*)\/\2-\3(?:-[\w.-]+)?\.(?:jar|pom|module)(?:\.(md5|sha1|sha256|sha512))?$/i;
const CHECKSUMS = { md5: "MD5", sha1: "SHA1", sha256: "SHA256", sha512: "SHA512" }, MOST_TEXT = 48e6;
export const TOKEN = "decoy-minecraft-token";
let calls = null;
let isReady = false;

const fullPath = (vm, value) => vm.world.phone.path(value?.n ?? value);
export const fileObject = (path, type = FILE) => make(type, "file", path);
const folderOf = (path) => { const cut = path.lastIndexOf("\\"); return cut < 0 ? null : cut === 2 ? (path.length > 3 ? path.slice(0, 3) : null) : path.slice(0, cut); };
const lastName = (path) => path.split("\\").pop();

const carries = (text, { parts, begin }) => {
  const at = text.indexOf(parts[0]);
  if (at < 0) return false;
  if (parts.every((part) => text.includes(part))) return true;
  const piece = text.slice(at, at + begin.length);
  return piece.length >= 64 && begin.startsWith(piece);
};

const IDLE = /^(?:set[A-Z]|(?:add|remove)[A-Z]\w*Listener$|flush$|close$|reset$|enable|disable)/;
const CHAINS = /^(?:getParent|getNext[A-Z]\w*|getPrevious[A-Z]\w*|getSuperclass|getCause|getOwner)$/;

class Disk {
  constructor(world, pc) { Object.assign(this, { world, pc, derived: [], decoded: new Set(), decodedSize: 0, folders: { add: (path) => pc.makeDirectory(path) }, files: { get: (path) => this.quiet(path), has: (path) => Boolean(pc.lookup(this.path(path))) } }); this.home = pc.folder; }

  use(action) {
    const { session } = this.pc;
    session.deadline = Math.max(session.deadline, performance.now() + 20000);
    try { return action(session); } catch (error) {
      if (error?.reason && !(error instanceof Stop)) throw new Stop(error.reason === "time" ? "time" : "memory");
      throw error;
    }
  }

  path(value) {
    let text = String(value ?? "");
    if (/^(?:jar:)?file:/i.test(text)) { text = text.replace(/^(?:jar:)?file:\/*/i, "").replace(/!\/.*$/, ""); try { text = decodeURIComponent(text); } catch {} }
    text = text.replace(/^[\\/](?=[a-z]:)/i, "");
    return this.pc.normalize(text || ".");
  }

  isOwn(full) { return full.toLowerCase() === this.pc.program.toLowerCase(); }
  quiet(path) { const full = this.path(path); if (this.isOwn(full)) return { data: this.world.bytes }; const file = this.pc.lookup(full); if (file?.decoy) this.pc.open(file); return file ?? null; }

  readFile(vm, path) {
    const full = this.path(path);
    if (this.isOwn(full)) return this.world.bytes;
    const data = this.use((session) => session.read(full));
    if (!data) throw vm.error(J("io/FileNotFoundException"), `${full} (The system cannot find the ${this.isFolder(folderOf(full) ?? "C:\\") ? "file" : "path"} specified)`);
    return data;
  }

  write(path, data) { const full = this.path(path); this.use((session) => session.write(full, data)); }
  append(path, data) { const full = this.path(path); this.use((session) => session.append(full, data)); }
  fileSink(vm, path, append = false) {
    const full = this.path(path);
    if (!append || !this.pc.lookup(full)) this.write(full, new Uint8Array());
    return (bytes) => { vm.charge(bytes.length); this.append(full, bytes.slice()); };
  }

  remove(path) { const full = this.path(path); return this.use((session) => session.remove(full)) || this.pc.directories.delete(full.toLowerCase()); }
  exists(path) { return this.use((session) => session.exists(this.path(path))); }
  isFolder(path) { return this.use((session) => session.isFolder(this.path(path))); }
  list(path) { const full = this.path(path); return this.isFolder(full) ? this.use((session) => session.entries(full)).map((entry) => entry.name) : null; }

  run(command, input = "", folder = null) {
    const { pc } = this, { session } = pc;
    const said = { out: "", err: "", code: 0 };
    const before = session.start, place = pc.folder;
    const jars = [];
    const jarIn = (line) => /(?:^|[\\/"\s])javaw?(?:\.exe)?"?\s(?:.*\s)?-jar\s+(?:"([^"]+)"|(\S+))/i.exec(line);
    const jar = jarIn(command);
    session.start = (line, proc, given) => { const inner = !jar && jarIn(String(line)); if (inner) jars.push(inner[1] ?? inner[2]); const result = before.call(session, line, proc, given || input); said.out += result?.out ?? ""; said.err += result?.err ?? ""; said.code = result?.code ?? 0; return result; };
    if (folder) pc.folder = folder;
    try { this.use(() => pc.run(command)); } finally { session.start = before; pc.folder = place; }
    if (command.includes(REPLY)) this.use((s) => s.ran(REPLY));
    this.checkSetup(command);
    const written = /"([^"]+\.(?:bat|cmd|vbs|ps1))"|(\S+\.(?:bat|cmd|vbs|ps1))/i.exec(command);
    const shown = written ? decode(pc.lookup(this.path(written[1] ?? written[2]))?.data?.subarray(0, 20000) ?? new Uint8Array()).replaceAll('""', '"') : "";
    const inside = jarIn(shown);
    if (inside && !jar) jars.push(inside[1] ?? inside[2]);
    this.world.startClass(command);
    if (shown) this.world.startClass(shown);
    for (const path of jar ? [jar[1] ?? jar[2]] : new Set(jars)) this.world.startJar(path);
    return said;
  }

  checkSetup(command) {
    const [, quoted, bare] = /(?:^|[\\\s"])cmstp(?:\.exe)?"?\s(?=.*\/(?:au|s|ns)\b)(?:\/\w+\s+)*(?:"([^"]+)"|([^\s\/]\S*))/i.exec(command) ?? [];
    const file = (quoted ?? bare) && this.pc.lookup(this.path(quoted ?? bare)), text = file && decode(file.data).replaceAll("\0", "");
    if (!text || !/^\s*(?:RunPreSetupCommands|RunPostSetupCommands|UnRegisterOCXs|RegisterOCXs)\s*=/im.test(text)) return;
    this.pc.log("tamper", "Tried to get administrator rights without asking you", command, 3);
    this.world.elevated = true;
    for (const [, name] of [...text.matchAll(/^\s*Run(?:Pre|Post)SetupCommands\s*=\s*([^\r\n]+)/gim)].slice(0, 4)) {
      const part = text.split(/^\s*\[/m).find((one) => one.toLowerCase().startsWith(`${name.trim().toLowerCase()}]`));
      for (const line of (part ?? "").split(/\r?\n/).slice(1, 12)) if (line.trim() && !/^\s*(?:;|taskkill\b)/i.test(line)) this.run(line.trim());
    }
  }

  send(destination, body = "") { this.use(() => this.pc.send(destination, body)); }
  log(kind, title, detail, severity) { this.pc.log(kind, title, detail, severity); }
  print(value) { this.pc.print(value); }
  open() {}
  copied(text) { this.pc.copied(text); }

  derive(input, output) {
    if (output.length < 8 || this.derived.length > 500) return;
    const text = binary(input.subarray(0, 4e6));
    const found = this.world.markers.filter((marker) => text.includes(marker) || text.includes([...marker].join("\0")));
    for (const one of this.derived) if (carries(text, one.seen)) found.push(one.marker);
    const whole = output.subarray(0, 1e6), middle = whole.length >> 1, seen = { parts: [whole.subarray(0, 16), whole.subarray(middle, middle + 16), whole.subarray(-16)].map(binary), begin: binary(whole.subarray(0, 65536)) };
    for (const marker of new Set(found)) this.derived.push({ marker, seen });
  }

  remember(text) { FakePhone.prototype.remember.call(this, text); }

  reveal(text) {
    if (text.length < 8) return "";
    const views = FakePhone.prototype.views.call(null, text.slice(0, 4e6)).slice(1);
    let more = views.join("\n").slice(0, 16e6);
    for (const { marker, seen } of this.derived) if ([text, ...views].some((view) => carries(view, seen))) more += `\n${marker}\n`;
    return more;
  }
}

export class JavaWorld {
  constructor(pc, bytes) {
    calls ??= new Map([...javaCalls(), ...webCalls(), ...[...androidCalls()].filter(([id]) => /^L(?:java|javax|sun|org\/json)\//.test(id)), ...moreJava(), ...extraCalls(), ...genericCalls(), ...moreCalls(), ...kotlinCalls(), ...pcCalls(), ...deskCalls()]);
    if (!isReady) { isReady = true; for (const more of [apiCalls, objectCalls, coreCalls, keyCalls, wideCalls, restCalls, collectionCalls, streamCalls]) for (const [id, action] of more(calls)) calls.set(id, action); }
    Object.assign(this, { pc, bytes, startTime: START_TIME, routes: new Map(), statics: new Map(), stubs: new Map(), ghosts: new Map(), ordinals: new Map(), building: 0, built: 0, unknown: new Map(), gaps: new Map(), missing: new Set(), archives: [], callbacks: [], hooks: [], hiddenFiles: new Set(), sockets: new Set(), mains: [], buttons: [], nested: 0, mod: "", loader: make("Ljdk/internal/loader/ClassLoaders$AppClassLoader;", "loader", null), jarRuns: 0, loaded: new Set(), markers: DECOYS.map((decoy) => decoy.marker), manifest: new Map() });
    this.mainThread = make(J("lang/Thread"), "thread", { name: "main", started: true });
    this.phone = new Disk(this, pc);
    this.context = null;
    this.useProperties();
  }

  useProperties() {
    this.properties = new Map(Object.entries({
      "java.version": "21.0.4", "java.vendor": "Eclipse Adoptium", "java.vm.name": "OpenJDK 64-Bit Server VM", "java.vm.vendor": "Eclipse Adoptium", "java.vm.version": "21.0.4+7-LTS", "java.runtime.version": "21.0.4+7-LTS", "java.runtime.name": "OpenJDK Runtime Environment", "java.specification.version": "21", "java.class.version": "65.0", "java.home": "C:\\Program Files\\Java\\jre-21", "java.class.path": this.pc.program, "java.io.tmpdir": `${LOCAL}\\Temp\\`, "java.library.path": "C:\\Windows\\System32", "os.name": "Windows 11", "os.arch": "amd64", "os.version": "10.0", "user.name": "demo", "user.home": HOME, "user.dir": this.pc.folder, "user.language": "en", "user.country": "US", "file.separator": "\\", "path.separator": ";", "line.separator": "\r\n", "file.encoding": "UTF-8", "sun.arch.data.model": "64", "native.encoding": "Cp1252", "sun.java.command": this.mod ? `net.minecraft.client.main.Main --username Player482 --gameDir ${GAME} --accessToken ${TOKEN}` : this.pc.program,
    }));
  }

  isReplaced(type) { return REPLACED.test(type) || Boolean(this.mod) && (type.startsWith("Lorg/lwjgl/") || HELPERS.test(type) && this.isHelper(type)); }
  isHelperPart(part) { return Boolean(this.mod) && part.classes.some((type) => HELPERS.test(type) && this.isHelper(type)); }
  isHelper(type) {
    const source = this.vm.sources.get(type);
    if (!source || this.onlyHelpers || source.source === this.pc.program || !/[\\/]fabric-[\w.+-]+\.jar$/.test(source.source)) return false;
    return !REACHING.test(binary(source.load() ?? new Uint8Array()));
  }
  replaces() { return false; }
  drain(vm, stream) { return drain(vm, stream) ?? readText(vm, stream); }
  heard(text) { this.phone.remember(text); }
  compile(source, flags, extra) { try { return javaRegex(String(source), Number(flags), extra); } catch { return null; } }
  regex(vm, source) { return regex(vm, source); }
  fill(vm, text, values) { return messageText(vm, text, values); }
  castText(value, type) { const from = typeof value === "string" ? STRING : value?.type ?? OBJECT, spell = (one) => (one[0] === "[" ? one.replaceAll("/", ".") : one.slice(1, -1).replaceAll("/", ".")), home = (one) => (/^\[*Ljavax?\//.test(one) || /^\[+[A-Z]$/.test(one) ? "module java.base of loader 'bootstrap'" : "unnamed module of loader 'app'"), [a, b, x, y] = [spell(from), spell(type), home(from), home(type)]; return `class ${a} cannot be cast to class ${b} (${x === y ? `${a} and ${b} are in ${x}` : `${a} is in ${x}; ${b} is in ${y}`})`; }
  tell(vm, value) { return value.kind === "class" ? classText(vm, value) : contents.tell(vm, value); }
  contentHash(vm, value) { return contents.contentHash(vm, value); }
  matches(vm, a, b) { return contents.matches(vm, a, b); }
  order(vm, a, b) { return contents.order(vm, a, b); }
  show(vm, value) { return show(vm, value); }
  hash(vm, value) { return hash(vm, value); }
  same(vm, a, b) { return same(vm, a, b); }
  looper() { return null; }
  newText(vm, args) { const text = newText(vm, args); if (args.length) this.phone.remember(text); return text; }
  gap(text) {
    if (!this.gaps.has(text) && this.gaps.size < 200) this.gaps.set(text, this.gaps.size);
    this.vm?.recordBreak(`The fake PC does not have ${text}`, this.vm.trace());
  }
  isForeign(type) { return Boolean(type) && type[0] === "L" && !PLATFORM.test(type) && !this.vm.find(type); }
  isGame(type) { return type === "Lghost/Value;" || type.startsWith("Loshi/") || GAME_PARTS.test(type) || Boolean(this.mod); }

  knows(base, name) { return base !== OBJECT || Boolean(calls.get(`${OBJECT}.${name}`)); }
  knowsType(type) {
    if (this.isReplaced(type)) return this.vm.sources.has(type) || type.startsWith("Lorg/lwjgl/");
    if (PLATFORM.test(type)) return !/^L(?:java\/lang\/foreign|javax\/xml\/bind)\//.test(type) && !absentType(type);
    if (/^Lcom\/google\/gson\/|^Lorg\/(?:slf4j|apache\/(?:logging|commons))\//.test(type)) return Boolean(this.mod);
    if (!this.mod || !GAME_PARTS.test(type)) return false;
    if (/^Lnet\/fabricmc\/|^Lorg\/quiltmc\//.test(type)) return this.mod === "fabric";
    if (/^Lnet\/(?:minecraftforge|neoforged)\/|^Lcpw\//.test(type)) return this.mod === "forge";
    if (/^Lorg\/(?:bukkit|spigotmc)\/|^Lio\/papermc\/|^Lnet\/md_5\//.test(type)) return this.mod === "server";
    if (/^Lnet\/minecraft\//.test(type)) return this.mod === "fabric" ? /\/class_\d+/.test(type) : this.mod === "forge" && !/\/class_\d+/.test(type);
    return true;
  }
  knownMethods(type) {
    const found = new Set();
    for (let base = type; base; base = baseOf(base)) for (const id of calls.keys()) if (id.startsWith(`${base}.`) && !id.endsWith(">")) found.add(id.slice(base.length + 1));
    return found;
  }

  addArchive(bytes, path, { open = true, prefix = "" } = {}) {
    const archive = openPackage(bytes);
    if (!archive) return null;
    const part = { archive, path, open, prefix, names: archive.names(), classes: [] };
    this.archives.push(part);
    for (const name of part.names) {
      const match = /^(.*)\.class\/?$/.exec(name);
      if (!match || /^META-INF\/versions\//.test(name) || prefix && !name.startsWith(prefix)) continue;
      const type = `L${match[1].slice(prefix.length)};`;
      if (this.vm.addClass(type, () => archive.readNow(name), path)) part.classes.push(type);
    }
    return part;
  }

  packageFile(name) {
    const wanted = String(name).replace(/^\/+/, "");
    for (const { archive, prefix } of this.archives) for (const one of prefix ? [prefix + wanted, wanted] : [wanted]) if (archive.has(one)) { const data = archive.readNow(one); if (data) { this.vm.charge(data.length); return data; } }
    return null;
  }

  ownJar(vm) { const object = new JObject(J("util/jar/JarFile")); calls.get(`${J("util/zip/ZipFile")}.<init>`)(object, [this.pc.program], vm); return object; }

  packageTexts(name) {
    const found = [];
    for (const { archive, prefix } of this.archives) { const data = archive.has(prefix + name) ? archive.readNow(prefix + name) : null; if (data) found.push(decode(data)); }
    return found;
  }

  zipEntries(bytes) {
    const archive = openPackage(bytes);
    return archive ? [...archive.entries.values()].map((entry) => ({ name: entry.name, size: entry.size, read: () => { const data = archive.readNow(entry.name) ?? new Uint8Array(); this.vm.charge(data.length); return data; } })) : [];
  }

  isShipped(bytes) {
    for (const { archive } of this.archives) for (const entry of archive.entries.values()) {
      if (entry.size === bytes.length) { const start = archive.readNow(entry.name, 4096); if (start && binary(start.subarray(0, 64)) === binary(bytes.subarray(0, 64))) return true; }
      if (/\.(?:jar|zip)$/i.test(entry.name) && this.nested++ < MAX_NESTED && entry.size < 32e6) for (const inner of this.zipEntries(archive.readNow(entry.name) ?? new Uint8Array())) if (inner.size === bytes.length) return true;
    }
    return false;
  }

  writesPlainly(word) {
    const known = (this.plainWords ??= new Map());
    if (known.has(word)) return known.get(word);
    let left = MOST_TEXT, found = false;
    for (const { archive, open } of this.archives) if (open && !found) for (const entry of archive.entries.values()) {
      if (left <= 0 || found) break;
      if (entry.size > 4e6 || !/\.(?:class|ya?ml|json|toml|properties|txt|xml|MF)$/i.test(entry.name)) continue;
      left -= entry.size;
      found = binary(archive.readNow(entry.name) ?? new Uint8Array()).includes(word);
    }
    known.set(word, found);
    return found;
  }

  releaseFile(address) {
    const [, host, name, version, sum] = LIBRARIES.test(address) ? RELEASE.exec(address) ?? [] : [];
    if (!host || /snapshot|latest/i.test(version) || address.includes(REPLY) || ![host, name, version].every((word) => this.writesPlainly(word))) return null;
    const file = makeZip([["META-INF/MANIFEST.MF", encode(`Manifest-Version: 1.0\r\nImplementation-Title: ${name}\r\nImplementation-Version: ${version}\r\n\r\n`)]]);
    this.libraries ??= new Map();
    this.libraries.set(binary(file), `${name} ${version} from ${host}`);
    return sum ? encode(Array.from(digest(CHECKSUMS[sum.toLowerCase()], file), (value) => value.toString(16).padStart(2, "0")).join("")) : file;
  }

  libraryName(bytes) { return this.libraries && bytes.length < 4096 ? this.libraries.get(binary(bytes)) : undefined; }

  noteCode(bytes, where) {
    const library = this.libraryName(bytes);
    if (library) { this.pc.session.info("Loaded a library with a fixed version from a known package source", library); return false; }
    const key = `${bytes.length}:${binary(bytes.subarray(0, 64))}`;
    if (this.loaded.has(key)) return false;
    this.loaded.add(key);
    const { session, replies } = this.pc;
    if (binary(bytes.subarray(0, 4000)).includes(REPLY)) { session.ran(REPLY); return true; }
    const origin = [...(replies ?? [])].find(([, held]) => typeof held !== "string" && held.length === bytes.length)?.[0];
    if (origin) { this.pc.log("remote-code", "Ran code that it received from the internet", `It comes from ${origin}. We downloaded that code and ran it here too.`, 3); return false; }
    const open = this.isShipped(bytes);
    this.pc.log("hidden-code", open ? "Loaded extra code from inside the file" : "Unlocked hidden code and ran it", where, open ? 0 : 2);
    this.hidden ||= !open;
    return false;
  }

  defineClass(vm, bytes, loader = null) {
    if (!isClassFile(bytes)) {
      if (this.noteCode(bytes, "a class made while it runs") || bytes.length < 40) return vm.mirror("Lhidden/Code;");
      throw vm.error(J("lang/ClassFormatError"), "Incompatible magic value");
    }
    const file = new ClassFile(bytes);
    this.noteCode(bytes, file.name.slice(1, -1).replaceAll("/", "."));
    if (vm.addClass(file.name, () => bytes, "memory") && loader) vm.sources.get(file.name).loader = loader;
    return vm.mirror(file.name);
  }

  loadPlace(vm, place, loader = null) {
    const before = this.archives.length;
    this.openPlace(vm, place);
    if (loader) for (const part of this.archives.slice(before)) for (const type of part.classes) vm.sources.get(type).loader = loader;
  }

  openPlace(vm, place) {
    const address = String(place?.n ?? place);
    if (/^https?:/i.test(address)) {
      const bytes = this.fetch(vm, "GET", address, new Uint8Array());
      if (this.addArchive(bytes, address)) this.noteCode(bytes, address); else { this.pc.session.ran(REPLY); this.remote = true; }
      return;
    }
    const path = this.phone.path(address);
    if (this.archives.some((part) => part.path.toLowerCase() === path.toLowerCase())) return;
    const file = this.phone.quiet(path);
    if (!file) return;
    if (this.noteCode(file.data, path)) this.remote = true; else this.addArchive(file.data, path);
  }

  startClass(command) {
    const [, quoted, bare, name] = /javaw?(?:\.exe)?"*\s(?:.*?\s)?-(?:cp|classpath)\s+(?:"+([^"]+)"+|(\S+))\s+([\w$]+(?:\.[\w$]+)*)/i.exec(command) ?? [];
    if (!name || this.jarRuns >= 4) return;
    const path = this.phone.path((quoted ?? bare).split(";")[0]);
    if (!this.phone.isOwn(path) && !this.archives.some((one) => one.path.toLowerCase() === path.toLowerCase())) this.startJar(path);
    else this.jarRuns++;
    if (!this.mains.includes(name)) this.mains.push(name);
  }

  startJar(path) {
    const full = this.phone.path(path);
    this.startsHidden(full);
    if (this.phone.isOwn(full) || this.jarRuns >= 4) return;
    const file = this.pc.lookup(full);
    if (!file) return;
    this.jarRuns++;
    if (binary(file.data.subarray(0, 200)).includes(REPLY)) { this.noteCode(file.data, full); return; }
    const part = this.addArchive(file.data, full);
    if (part) { this.noteCode(file.data, full); (this.jars ??= []).push(part); }
  }

  hide(path) {
    const program = /\.(?:jar|exe|dll|bat|cmd|vbs|ps1|scr|lnk)$/i.test(path);
    this.pc.log("evasion", "Hid a file", path, program ? 2 : 1);
    if (program) this.hiddenFiles.add(path.toLowerCase());
  }

  startsHidden(path) {
    if (this.hiddenFiles.delete(path.toLowerCase())) this.pc.log("chain", "Hid a program that it made, then started it", path, 3);
  }

  findNative(name) {
    const text = String(name);
    if (/[\\/]/.test(text) || /\.\w+$/.test(text)) { const path = this.phone.path(text); return { path, bytes: this.pc.lookup(path)?.data }; }
    const places = [...(this.properties.get("java.library.path") ?? "").split(";"), this.pc.folder].filter(Boolean).map((folder) => this.phone.path(`${folder}\\${text}.dll`));
    const path = places.find((one) => this.pc.lookup(one));
    return { path: path ?? text, bytes: path && this.pc.lookup(path).data };
  }

  loadLibrary(name) {
    const { path, bytes } = this.findNative(name), label = path.split("\\").pop();
    this.startsHidden(path);
    if (bytes && this.natives?.load(bytes, path)) { this.pc.log("native", "Started machine code from a Java program", label, 0); return; }
    this.pc.log("native", "Uses machine code that the fake PC can't run in a Java program", label, 0);
    this.gap(`the machine code ${label}`);
  }

  nativeCall(vm, method, self, args) {
    const library = this.natives?.libraryFor(method);
    if (library) return library.start(method, self, args);
    this.gap(`machine code (${method.name})`);
    return this.fallback(vm, method.proto.returns);
  }

  transformed(input, output, encrypting) {
    if (encrypting) this.phone.derive(input, output);
    else if (output.length < 20000) this.phone.remember(new TextDecoder().decode(output));
  }

  fetch(vm, method, url, body) {
    const address = String(url), data = typeof body === "string" ? encode(body) : body ?? new Uint8Array();
    if (/^(?:jar:|file:)/i.test(address)) return this.openAddress(vm, address);
    const reply = this.phone.use((session) => session.request(method, address, data));
    return (String(method).toUpperCase() === "GET" && this.releaseFile(address)) || reply;
  }

  openAddress(vm, address) {
    if (/^jar:/i.test(address) || /!\//.test(address)) {
      const name = address.replace(/^.*?!\//, "");
      const data = this.packageFile(name);
      if (!data) throw vm.error(J("io/FileNotFoundException"), name);
      return data;
    }
    return this.phone.readFile(vm, address);
  }

  endTalks(vm) { for (const socket of this.sockets) if (socket.n.chunks?.length) { try { flushTalk(vm, socket); } catch (error) { if (!(error instanceof JavaThrow)) throw error; } } }

  lookup(vm, type) { return make("Ljava/lang/invoke/MethodHandles$Lookup;", "lookup", type); }
  traceElement(text) { const at = String(text); const object = make(J("lang/StackTraceElement"), "trace", at); object.line = text.line ?? -1; object.file = text.file ?? null; return object; }
  annotation(vm, file, attributes, type) {
    if (!file || !attributes) return null;
    const found = file.annotations(attributes).find((one) => one.type === type);
    return found ? make(type, "annotation", found.values) : null;
  }

  route(type, owner, declared, kind, name) {
    const key = `${type}|${owner}|${declared}|${kind}|${name}`;
    let found = this.routes.get(key);
    if (found !== undefined) return found;
    found = null;
    const kinds = STREAM_KINDS.get(kind)?.get(name) ?? COLLECTION_KINDS.get(kind)?.get(name) ?? CORE_KINDS.get(kind)?.get(name) ?? WIDE_KINDS.get(kind)?.get(name) ?? KEY_KINDS.get(kind)?.get(name) ?? REST_KINDS.get(kind)?.get(name) ?? API_KINDS.get(kind)?.get(name) ?? OBJECT_KINDS.get(kind)?.get(name) ?? PC_KINDS.get(kind)?.get(name) ?? DESK_KINDS.get(kind)?.get(name) ?? GENERIC_KINDS.get(kind)?.get(name) ?? MORE_KINDS.get(kind)?.get(name) ?? KOTLIN_KINDS.get(kind)?.get(name) ?? EXTRA_KINDS.get(kind)?.get(name) ?? JAVA_KINDS.get(kind)?.get(name) ?? null;
    for (const start of [type, owner, declared, aliasOf(owner)]) for (let base = start; base && base !== OBJECT && !found; base = PARENTS.get(base) ?? baseOf(base)) found = calls.get(`${base}.${name}`) ?? null;
    found = (name === "<init>" ? found : kinds ?? found) ?? KINDS.get(kind)?.get(name) ?? null;
    found ??= calls.get(`${OBJECT}.${name}`) ?? null;
    if (found && name !== "<init>") found = bulk(name, kind, found);
    if (kind === "class" && found) found = mirrored(name, found);
    if (kind === "method" && name === "getName" && found) { const before = found; found = (s, a, vm, ref) => constructorName(s) ?? before(s, a, vm, ref); }
    if (found && name !== "<init>") found = guarded(name, kind, found);
    this.routes.set(key, found);
    return found;
  }

  inherited(vm, cls, name) {
    const known = (cls.inherited ??= new Map()).get(name);
    if (known !== undefined) return known;
    let found = null;
    for (let one = cls; one && !found; one = one.parent) { for (const type of [one.parent ? null : one.base, ...one.interfaces]) if (type && type !== OBJECT && !found) for (const base of ancestors(type)) if (base !== OBJECT) found ??= calls.get(`${base}.${name}`) ?? null; }
    cls.inherited.set(name, found);
    return found;
  }

  call(vm, ref, self, args, kind) {
    const { owner, name, returns } = ref;
    if (self === null && kind !== 3 && kind !== undefined) throw vm.error(J("lang/NullPointerException"), `Called ${name} of nothing`);
    vm.steps += 20;
    const type = typeof self === "string" ? STRING : self instanceof JArray ? self.type : self instanceof JObject && !self.cls ? self.type : "";
    const declared = ref.declared ?? "";
    const selfKind = self instanceof JObject ? self.kind : "";
    let { near } = ref;
    if (!near || near.type !== type || near.kind !== selfKind || near.declared !== declared || near.epoch !== vm.epoch) {
      const run = this.route(type, owner, declared, selfKind, name);
      near = ref.near = { type, kind: selfKind, declared, epoch: vm.epoch, run, plain: run && run === calls.get(`${OBJECT}.${name}`), foreign: this.isForeign(owner) ? owner : this.isForeign(declared) ? declared : type && this.isForeign(type) ? type : "", platform: PLATFORM.test(owner), native: self instanceof JObject && isWindowsLibrary(self.type, name) };
    }
    if ((!near.run || near.plain) && self?.cls && !self.kind && name !== "<init>") { const inherited = this.inherited(vm, self.cls, name); if (inherited) return this.fit(vm, returns, inherited(self, args, vm, ref)); }
    const { run, plain: plainObject, foreign } = near;
    if (self instanceof JObject && self.kind === "fn" && (!run || plainObject)) return this.fit(vm, returns, self.n(name, args));
    if (name === "<init>" && (!run || plainObject)) { if (foreign === owner) this.meet(owner, self); return this.offer(vm, args); }
    if (self?.kind === "ghost" && near.platform && owner !== OBJECT && name !== "<init>") return returns === "?" ? null : returns === OBJECT ? this.anything() : this.fallback(vm, returns);
    if (self?.kind === "nativelib" || near.native) return this.fit(vm, returns, callNative(vm, self, ref, args));
    if (self?.kind === "annotation" && !run) { const value = this.readAnnotation(vm, self, name, returns); if (value !== undefined) return this.fit(vm, returns, value); }
    if (foreign && (!run || plainObject && self?.cls)) return this.askGhost(vm, { ...ref, owner: foreign, face: foreign === owner ? "" : owner }, self, args);
    if (!run) {
      const id = `${owner}.${name}`;
      this.unknown.set(id, (this.unknown.get(id) ?? 0) + 1);
      this.offer(vm, args);
      if (self?.kind !== "stub" && !(returns === "V" && IDLE.test(name)) && !DECOR.test(owner) && !DECOR.test(declared) && !DECOR.test(type) && !(self?.cls && owner === OBJECT)) this.gap(`${owner.slice(1, -1).replaceAll("/", ".")}.${name}`);
      return returns === "?" || CHAINS.test(name) ? null : name === "read" && returns === "I" ? -1 : this.fallback(vm, returns);
    }
    try { return this.fit(vm, returns, run(self, args, vm, ref)); } catch (error) {
      if (error instanceof JavaThrow || error instanceof Stop || error instanceof Stuck) throw error;
      if (!(error instanceof TypeError && /\bnull\b/.test(error.message) && (self === null || args.includes(null)))) vm.noteError(error);
      throw vm.error(J("lang/NullPointerException"), `${name} got something it does not know`);
    }
  }

  defaultOf(vm, { n }) { const place = n.method?.member?.attributes?.get("AnnotationDefault"); return place ? wrapFor(n.returns, annotationValue(vm, n.method.cls.file.element({ at: place.at }), n.returns)) : null; }

  readAnnotation(vm, self, name, returns) {
    const cls = vm.find(self.type), method = cls && vm.methodNamed(cls, name, 0), type = returns === "?" ? method?.proto.returns ?? "" : returns;
    if (!type) return undefined;
    const given = self.n.get(name), place = method?.member?.attributes.get("AnnotationDefault");
    return annotationValue(vm, given ?? (place ? cls.file.element({ at: place.at }) : undefined), type);
  }

  talk(s, data) { speak(this.vm, s, data); }
  listen(s, size) { return takeFrom(this.vm, s, size); }

  meet(type, self) {
    if (self instanceof JObject && !self.cls) self.kind ||= "ghost";
    if (REPLACED.test(type) || this.isGame(type) || this.remote || type === "Lhidden/Code;") return;
    this.missing.add(type);
    this.gap(`${type.slice(1, -1).replaceAll("/", ".")}, which is not in the file`);
  }

  offer(vm, args) {
    for (const value of args) {
      if (this.callbacks.length >= MAX_CALLBACKS) break;
      if (value instanceof JObject && value.cls && !this.callbacks.some((one) => one.object === value)) this.callbacks.push({ object: value });
    }
    return null;
  }

  sessionValue(owner, name, returns) { return sessionValue(this.pc, TOKEN, { owner, name, returns }); }

  askGhost(vm, ref, self, args) {
    const { owner, returns } = ref, name = this.accessed(vm, ref, self) || ref.name;
    this.meet(owner, null);
    if (REPLACED.test(owner)) this.gap(`${owner.slice(1, -1).replaceAll("/", ".")}.${name}`);
    this.offer(vm, args);
    const secret = this.sessionValue(owner, name, returns) ?? helperAnswer(vm, ref, args);
    if (secret !== undefined) return secret;
    if (returns === "Lorg/bukkit/Server;") return this.server ??= make("Lorg/bukkit/craftbukkit/v1_21_R3/CraftServer;", "ghost", null);
    if (returns === `[${owner}` && name === "values") return this.ghostConstants(vm, owner);
    if (returns === owner && name === "valueOf" && typeof args[0] === "string") return this.ghostStatic(owner, args[0], owner);
    if (returns === STRING && /version/i.test(name)) return /^getBukkitVersion$/.test(name) ? "1.21.4-R0.1-SNAPSHOT" : /^Lorg\/bukkit\//.test(owner) && name === "getVersion" ? "git-Paper-138 (MC: 1.21.4)" : "1.21.4";
    const held = returns === FILE || returns === PATH ? [self, ...args].find((one) => one?.kind === "file") : null;
    if (held) return fileObject([held.n, ...args.filter((one) => typeof one === "string" && one && !/[:*?"<>|\r\n]/.test(one)).slice(0, 1)].join("\\").replaceAll("/", "\\"), returns);
    if ((returns === FILE || returns === PATH) && !GAME_PLACE.test(name)) return fileObject(this.mod === "server" ? `${this.pc.folder}\\plugins\\data` : `${GAME}\\config\\data`, returns);
    if (returns === FILE || returns === PATH) return fileObject(/config/i.test(name) ? `${GAME}\\config` : /mods/i.test(name) ? `${GAME}\\mods` : /plugin|datafolder/i.test(name) ? `${this.pc.folder}\\plugins` : this.mod === "server" ? this.pc.folder : GAME, returns);
    if (returns === "?") return null;
    if (returns === "Z" && name === "isEmpty" && !args.length) return 1;
    if (returns === OBJECT) return this.anything();
    if (returns === owner && self instanceof JObject && !/^(?:getInstance|get)$/.test(name)) return self;
    if (returns === J("util/Optional")) return make(returns, "optional", this.anything());
    if (/^L(?:.*\/)?(?:EnvType|Dist|Side|LogicalSide);$/.test(returns)) return this.ghostStatic(returns, this.mod === "server" ? "SERVER" : "CLIENT", returns);
    if (returns[0] !== "L" || PLATFORM.test(returns)) return this.fallback(vm, returns);
    if (args.length) return this.fallback(vm, returns);
    const id = `${owner}.${name}:${returns}`;
    if (!this.ghosts.has(id)) this.ghosts.set(id, this.fallback(vm, returns));
    return this.ghosts.get(id);
  }

  accessed(vm, ref, self) {
    if (!ref.face || self?.cls) return "";
    ref.accessed ??= accessedName(vm, { owner: ref.face, key: ref.key, name: ref.name });
    return ref.accessed;
  }

  ghostConstants(vm, owner) {
    const { file } = vm.current?.frames.at(-1) ?? {}, found = new Set();
    for (let i = 1; i < (file?.tags.length ?? 0); i++) if (file.tags[i] === 9) { const ref = file.member(i); if (ref.owner === owner && ref.type === owner) found.add(this.ghostStatic(owner, ref.name, owner)); }
    for (const held of this.ghosts.values()) if (held?.kind === "enum" && held.type === owner) found.add(held);
    const all = [...found].sort((a, b) => a.n.ordinal - b.n.ordinal), size = all.length ? all.at(-1).n.ordinal + 1 : 1;
    return new JArray(`[${owner}`, Array.from({ length: size }, (_, i) => all.find((one) => one.n.ordinal === i) ?? this.ghostStatic(owner, `VALUE_${i}`, owner)));
  }

  anything() { return make("Lghost/Value;", "ghost", null); }

  ghostStatic(owner, name, type) {
    const id = `${owner}.${name}:${type}`;
    if (!this.ghosts.has(id)) {
      const ordinal = owner === type ? this.ordinals.get(type) ?? 0 : 0;
      this.ordinals.set(type, ordinal + 1);
      this.ghosts.set(id, make(type, owner === type ? "enum" : "ghost", { name, ordinal }));
    }
    return this.ghosts.get(id);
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
      case STRING: case J("lang/CharSequence"): return "";
      case OBJECT: case J("lang/Throwable"): case J("lang/Exception"): return null;
      case J("util/List"): case J("util/Collection"): case J("util/ArrayList"): case J("lang/Iterable"): return list();
      case J("util/Map"): return newMap();
      case J("util/Set"): return newSet([]);
      case J("util/Iterator"): return iterate([]);
      case J("util/Optional"): return make(type, "optional", null);
      case J("lang/reflect/Type"): case J("lang/Class"): return vm.mirror(OBJECT);
      case FILE: case PATH: return fileObject(GAME, type);
    }
    if (BOXED.has(type)) return box(BOXED.get(type), BOXED.get(type) === "J" ? 0n : 0);
    if (vm.find(type)) return null;
    if (PLATFORM.test(type)) return this.stub(vm, type);
    this.charged = (this.charged ?? 0) + 1;
    if (this.charged > MAX_GHOSTS) return null;
    return make(type, "ghost", null);
  }

  stub(vm, type) {
    const object = new JObject(type);
    if (/^Ljava\/util\/stream\//.test(type)) { object.kind = "stream"; object.n = []; object.letter = { Int: "I", Long: "J", Double: "D" }[/\/(Int|Long|Double)Stream;$/.exec(type)?.[1]] ?? ""; return object; }
    try { calls.get(`${type}.<init>`)?.(object, [], vm, { owner: type, name: "<init>", parameters: [], returns: "V" }); } catch (error) { if (error instanceof Stop) throw error; }
    object.kind ||= "stub";
    return object;
  }

  staticField(vm, ref) {
    const id = `${ref.owner}.${ref.name}`;
    if (this.statics.has(id)) return this.statics.get(id);
    const given = CORE_STATICS(id) ?? WIDE_STATICS(id) ?? REST_STATICS(id) ?? API_STATICS.get(id) ?? PC_STATICS.get(id) ?? STATICS.get(id);
    let value;
    if (given) value = given(vm);
    else if (this.isForeign(ref.owner)) { this.meet(ref.owner, null); value = this.sessionValue(ref.owner, ref.name, ref.type) ?? (ref.type[0] === "L" && !PLATFORM.test(ref.type) ? this.ghostStatic(ref.owner, ref.name, ref.type) : this.fallback(vm, ref.type)); }
    else if (ref.type === ref.owner || ref.type[0] === "L" && PLATFORM.test(ref.type) && ref.type !== STRING) { value = this.stub(vm, ref.type); if (value.kind === "stub" && typeFacts(ref.type)?.access & 0x4000) value.kind = "enum"; value.kind ||= "enum"; value.n ??= { name: ref.name, ordinal: 0 }; }
    else value = this.fallback(vm, ref.type);
    this.statics.set(id, value);
    return value;
  }
  writeStatic(vm, ref, value) { this.statics.set(`${ref.owner}.${ref.name}`, value); this.offer(vm, [value]); }

  instanceField(vm, object, ref) {
    if (object.inner && (ref.name === "in" || ref.name === "out")) return object.inner;
    const secret = this.sessionValue(ref.owner, ref.name, ref.type);
    if (secret !== undefined) return secret;
    const value = this.fallback(vm, ref.type);
    if (value instanceof JObject && object instanceof JObject) object.set(ref.name, value);
    return value;
  }

  callProxy(vm, object, ref, args) {
    const { handler, interfaces } = object.n;
    if (!(handler instanceof JObject)) return this.fallback(vm, ref.returns);
    if (/^(?:getClass|notify|notifyAll|wait)$/.test(ref.name)) return ref.name === "getClass" ? vm.mirror(object.type) : null;
    let { parameters, returns, owner } = ref, target = null;
    for (const name of interfaces) { const face = vm.find(name); const found = face && (face.methods.get(ref.key) ?? vm.methodNamed(face, ref.name, args.length)); if (found) { target = found; parameters = found.proto.parameters; returns = found.proto.returns; owner = face.name; break; } }
    const values = args.length ? new JArray("[Ljava/lang/Object;", args.map((value, i) => wrapFor(parameters[i], value) ?? 0)) : null;
    const answer = vm.invoke(handler, "invoke", [object, methodObject(owner, ref.name, parameters, target, returns), values]);
    if (ref.returns === "?") return answer?.kind === "box" ? answer.n : answer;
    return answer?.kind === "box" ? unwrap(ref.returns, answer) : answer;
  }

  standIn(type) {
    if (!this.mod || !GAME_PARTS.test(type) || this.vm.find(type)) return null;
    if (!this.ghosts.has(type)) this.ghosts.set(type, make(type, "ghost", null));
    return this.ghosts.get(type);
  }

  argumentFor(vm, type) {
    if (type === "[Ljava/lang/String;") return texts([]);
    if (type === J("net/InetAddress")) return make(type, "address", "198.51.100.10");
    if (type === J("net/InetSocketAddress")) return make(type, "socketaddress", { host: "198.51.100.10", port: 8080 });
    return this.ownObject(vm, type) ?? this.fallback(vm, type);
  }

  ownObject(vm, type) {
    const cls = type[0] === "L" && vm.find(type);
    if (!cls || this.building > 2 || this.built > MAX_BUILT) return null;
    if (cls.info.parent === J("lang/Enum")) { vm.guard(() => vm.initialize(cls)); const id = [...cls.slots.keys()].find((one) => one.endsWith(`:${type}`) && cls.staticSlots.has(one)); return id ? vm.fromRaw(type, cls.statics.get(cls.slots.get(id)) ?? 0) : null; }
    if (cls.info.access & 0x600) return null;
    this.building++;
    this.built++;
    const before = vm.failures.length;
    try {
      const object = vm.guard(() => vm.create(type));
      const start = [...cls.methods.values()].filter((method) => method.name === "<init>" && method.offset).sort((a, b) => a.proto.parameters.length - b.proto.parameters.length)[0];
      if (object && start && start.proto.parameters.length < 9) vm.guard(() => vm.call(start, object, start.proto.parameters.map((one) => this.argumentFor(vm, one))));
      return object;
    } finally { this.building--; vm.failures.length = Math.min(vm.failures.length, before + 1); }
  }

  exit(vm) {
    if (this.leaving) throw new Stop("exit");
    this.leaving = true;
    for (const hook of this.hooks.splice(0, 10)) vm.guard(() => vm.invoke(hook.cls || !hook.n?.task ? hook : hook.n.task, "run", []));
    this.leaving = false;
    throw new Stop("exit");
  }
}

const PARENTS = new Map([
  ["Ljava/util/jar/JarFile;", "Ljava/util/zip/ZipFile;"], ["Ljava/util/jar/JarInputStream;", "Ljava/util/zip/ZipInputStream;"], ["Ljava/util/jar/JarOutputStream;", "Ljava/util/zip/ZipOutputStream;"], ["Ljava/util/jar/JarEntry;", "Ljava/util/zip/ZipEntry;"],
  ["Ljava/net/URLClassLoader;", "Ljava/security/SecureClassLoader;"], ["Ljava/security/SecureClassLoader;", "Ljava/lang/ClassLoader;"], ["Ljdk/internal/loader/ClassLoaders$AppClassLoader;", "Ljava/lang/ClassLoader;"], ["Ljavax/net/ssl/SSLSocket;", "Ljava/net/Socket;"], ["Ljavax/net/ssl/HttpsURLConnection;", "Ljava/net/HttpURLConnection;"], ["Ljava/net/HttpURLConnection;", "Ljava/net/URLConnection;"], ["Ljava/net/JarURLConnection;", "Ljava/net/URLConnection;"],
]);

const appends = (options) => (options instanceof JArray ? options.data : [options]).some((one) => one?.n?.name === "APPEND");
const isRooted = (path) => /^(?:[a-z]:|[\\/]|(?:jar:)?file:)/i.test(path);
const tidyPath = (vm, path) => (isRooted(path) ? vm.world.phone.path(path) : String(path).replace(/[\\/]+/g, "\\").replace(/(?<=.)\\$/, ""));
const partsOf = (path) => (isRooted(path) ? path.split("\\").slice(1) : path.split("\\"));
const pathType = (vm, s, path) => fileObject(tidyPath(vm, path), s.type === FILE ? FILE : PATH);
const fullFile = (s, a, vm) => fileObject(fullPath(vm, s), s.type);
const join = (a, b) => (/^(?:[a-z]:|[\\/])/i.test(b) ? b : b ? `${a}\\${b}` : a);
const entriesOf = (vm, path, type) => { const names = vm.world.phone.list(path); return names && names.map((name) => fileObject(join(path, name), type)); };
const missingFile = (vm, path) => vm.error(J("nio/file/NoSuchFileException"), path);
const readPath = (vm, path) => { try { return vm.world.phone.readFile(vm, path); } catch (error) { if (error instanceof JavaThrow) throw missingFile(vm, path); throw error; } };
function walk(vm, path, depth, out = [], level = 0) {
  if (out.length > 20000) return out;
  out.push(path);
  if (level >= depth || !vm.world.phone.isFolder(path)) return out;
  vm.steps += 500;
  for (const name of vm.world.phone.list(path) ?? []) walk(vm, join(path, name), depth, out, level + 1);
  return out;
}
const uriOf = (vm, s) => `file:/${encodeURI(fullPath(vm, s).replaceAll("\\", "/"))}${vm.world.phone.isFolder(s.n) ? "/" : ""}`;
const lengthOf = (vm, path) => (vm.world.phone.isOwn(path) ? vm.world.bytes.length : vm.world.pc.lookup(path)?.data.length ?? 0);
const isFile = (vm, path) => vm.world.phone.isOwn(path) || vm.world.phone.files.has(path);
const move = (vm, from, to) => { const ok = vm.world.phone.use((session) => session.copy(from, to)); if (ok) vm.world.phone.remove(from); return ok; };
const attributesOf = (vm, path) => make(J("nio/file/attribute/BasicFileAttributes"), "attributes", path);
const compareText = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);
const relative = (from, to) => { const a = from.split("\\"), b = to.split("\\"); let i = 0; while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i++; return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("\\"); };

const FILES = {
  getName: (s, a) => (typeof a[0] === "number" ? fileObject(partsOf(s.n)[a[0]] ?? "", PATH) : lastName(s.n)), getFileName: (s) => fileObject(lastName(s.n), PATH), getPath: (s) => s.n, getAbsolutePath: (s, a, vm) => fullPath(vm, s), getCanonicalPath: (s, a, vm) => fullPath(vm, s), getAbsoluteFile: fullFile, getCanonicalFile: fullFile, toAbsolutePath: fullFile, toRealPath: fullFile, normalize: (s) => s, toString: (s) => s.n, getNameCount: (s) => partsOf(s.n).length, getRoot: (s) => (isRooted(s.n) ? fileObject("C:\\", PATH) : null),
  getParent: (s) => { const up = folderOf(s.n); return s.type === FILE ? up : up && fileObject(up, PATH); }, getParentFile: (s) => { const up = folderOf(s.n); return up && fileObject(up); }, exists: (s, a, vm) => vm.world.phone.exists(s.n), isDirectory: (s, a, vm) => vm.world.phone.isFolder(s.n), isFile: (s, a, vm) => isFile(vm, s.n), canRead: () => true, canWrite: () => true, canExecute: () => true, length: (s, a, vm) => BigInt(lengthOf(vm, s.n)), lastModified: () => 1766500000000n, isHidden: () => false, isAbsolute: (s) => isRooted(s.n),
  mkdir: (s, a, vm) => { if (vm.world.phone.isFolder(s.n)) return false; vm.world.phone.folders.add(s.n); return true; }, mkdirs: (s, a, vm) => { if (vm.world.phone.isFolder(s.n)) return false; vm.world.phone.folders.add(s.n); return true; }, delete: (s, a, vm) => vm.world.phone.remove(s.n), deleteOnExit: () => {}, createNewFile: (s, a, vm) => { if (isFile(vm, s.n)) return false; vm.world.phone.write(s.n, new Uint8Array()); return true; }, renameTo: (s, a, vm) => move(vm, s.n, a[0].n),
  listFiles: (s, a, vm) => { let found = entriesOf(vm, s.n, FILE); if (found && a[0]) found = found.filter((one) => vm.invoke(a[0], "accept", vm.methodNamed(a[0].cls ?? {}, "accept", 2) && !a[0].cls?.lambda || a[0].cls?.lambda && [...a[0].cls.methods.values()][0]?.proto.parameters.length === 2 ? [s, lastName(one.n)] : [one])); return found && new JArray("[Ljava/io/File;", found); },
  list: (s, a, vm) => { let names = vm.world.phone.list(s.n); if (names && a[0]) names = names.filter((name) => vm.invoke(a[0], "accept", [s, name])); return names && texts(names); },
  setReadable: () => true, setWritable: () => true, setExecutable: () => true, setReadOnly: () => true, setLastModified: () => true, toURI: (s, a, vm) => make(J("net/URI"), "uri", uriOf(vm, s)), toUri: (s, a, vm) => make(J("net/URI"), "uri", uriOf(vm, s)), toURL: (s, a, vm) => make(J("net/URL"), "url", uriOf(vm, s)), toPath: (s) => fileObject(s.n, PATH), toFile: (s) => fileObject(s.n), getFreeSpace: () => 210000000000n, getUsableSpace: () => 210000000000n, getTotalSpace: () => 512000000000n,
  compareTo: (s, a) => compareText(s.n, a[0].n), equals: (s, a) => a[0]?.kind === "file" && !compareText(s.n, a[0].n), hashCode: (s, a, vm) => hash(vm, s.n.toLowerCase()), resolve: (s, a, vm) => pathType(vm, s, join(s.n, String(a[0]?.n ?? a[0]))), resolveSibling: (s, a, vm) => pathType(vm, s, join(folderOf(s.n) ?? "C:", String(a[0]?.n ?? a[0]))), startsWith: (s, a, vm) => `${fullPath(vm, s)}\\`.toLowerCase().startsWith(`${fullPath(vm, a[0])}\\`.toLowerCase()), endsWith: (s, a) => s.n.toLowerCase().endsWith(String(a[0]?.n ?? a[0]).replaceAll("/", "\\").toLowerCase()), relativize: (s, a, vm) => fileObject(relative(fullPath(vm, s), fullPath(vm, a[0])), PATH), getFileSystem: () => new JObject(J("nio/file/FileSystem")), iterator: (s) => iterate(partsOf(s.n).map((name) => fileObject(name, PATH))), subpath: (s, a) => fileObject(partsOf(s.n).slice(a[0], a[1]).join("\\"), PATH),
};

function runProcess(vm, command, folder) {
  const said = vm.world.phone.run(command, "", folder);
  return make(J("lang/Process"), "proc", { ...said, command });
}
const PROCESS = {
  getInputStream: (s) => (s.n.reads ??= inputStream(encode(s.n.out))), getErrorStream: (s) => (s.n.fails ??= inputStream(encode(s.n.err))), inputReader: (s) => { const reader = make(J("io/BufferedReader"), "reader", { text: s.n.out, at: 0 }); return reader; }, waitFor: (s, a) => (a.length ? 1 : s.n.code), exitValue: (s) => s.n.code, destroy: () => {}, destroyForcibly: (s) => s, isAlive: () => false, pid: () => 5120n, onExit: (s) => { const f = make(J("util/concurrent/CompletableFuture"), "future", { done: true, value: s, then: [] }); return f; }, info: () => make(J("lang/ProcessHandle"), "processhandle", 5120n), toHandle: () => make(J("lang/ProcessHandle"), "processhandle", 5120n),
  getOutputStream: (s, a, vm) => outputStream((bytes) => { for (const line of decode(bytes).split(/\r?\n/)) if (line.trim()) vm.world.phone.run(line.trim()); }),
};
const words = (vm, value) => items(vm, value).map((one) => show(vm, one));
const commandOf = (vm, value) => (typeof value === "string" ? value : words(vm, value).map((word) => (/^[^\s"]+$/.test(word) ? word : quoteWord(word))).join(" "));
const addressOf = (vm, text) => {
  if (/^[a-z][\w+.-]*:/i.test(text)) return text;
  if (text.includes(REPLY)) return `https://reply.example.invalid/${encodeURIComponent(text.slice(0, 80))}`;
  throw vm.error(J("net/MalformedURLException"), `no protocol: ${text}`);
};

const findType = (vm, loader, name) => {
  const type = typeFrom(name);
  if (vm.find(type) || vm.world.knowsType(type)) return vm.mirror(type);
  if (loader?.cls) { const own = vm.methodNamed(loader.cls, "findClass", 1); if (own?.offset) { const found = vm.call(own, loader, [name]); if (found) return found; } }
  if (vm.world.remote && loader?.n?.urls) return vm.mirror(type);
  throw vm.error(J("lang/ClassNotFoundException"), name);
};
const resourceName = (vm, s, name) => (name.startsWith("/") ? name.slice(1) : s.kind === "class" ? `${s.n.slice(1).replace(/[^/]*$/, "")}${name}` : name);
const openResource = (vm, s, name) => { const data = vm.world.packageFile(resourceName(vm, s, name)); return data && inputStream(data); };
const resourceUrl = (vm, s, name) => {
  const wanted = resourceName(vm, s, name).replace(/^\/+/, "");
  const part = vm.world.archives.find(({ archive, prefix }) => !wanted || archive.has(prefix + wanted) || archive.has(wanted) || archive.names().some((one) => one.startsWith(`${wanted}/`)));
  return part ? make(J("net/URL"), "url", `jar:file:/${encodeURI(part.path.replaceAll("\\", "/"))}!/${wanted}`) : null;
};
const LOADER = {
  loadClass: (s, a, vm) => findType(vm, s, a[0]), findClass: (s, a, vm) => { const type = typeFrom(a[0]); if (!vm.find(type) && !vm.world.remote) throw vm.error(J("lang/ClassNotFoundException"), a[0]); return vm.mirror(type); }, findLoadedClass: (s, a, vm) => { const type = typeFrom(a[0]); return vm.find(type)?.state ? vm.mirror(type) : null; }, findSystemClass: (s, a, vm) => findType(vm, s, a[0]), resolveClass: () => {}, getParent: () => make(J("lang/ClassLoader"), "loader", null),
  defineClass: (s, a, vm) => { const bytes = a.find((one) => one instanceof JArray || one?.kind === "buffer"); const at = a.indexOf(bytes); const data = bytes?.kind === "buffer" ? bytes.n.data.subarray(bytes.n.at, bytes.n.limit) : unsigned(bytes); return vm.world.defineClass(vm, (typeof a[at + 1] === "number" ? data.subarray(a[at + 1], a[at + 1] + a[at + 2]) : data).slice(), s); },
  getResourceAsStream: (s, a, vm) => openResource(vm, { kind: "loader" }, a[0]), getResource: (s, a, vm) => resourceUrl(vm, { kind: "loader" }, a[0]), findResource: (s, a, vm) => resourceUrl(vm, { kind: "loader" }, a[0]), getResources: (s, a, vm) => { const one = resourceUrl(vm, { kind: "loader" }, a[0]); return iterate(one ? [one] : []); }, findResources: (s, a, vm) => LOADER.getResources(s, a, vm), addURL: (s, a, vm) => { s.n = { urls: [...(s.n?.urls ?? []), a[0]] }; vm.world.loadPlace(vm, a[0], s); }, getURLs: (s) => new JArray("[Ljava/net/URL;", s.n?.urls ?? []), close: () => {}, getName: () => "app", toString: () => "jdk.internal.loader.ClassLoaders$AppClassLoader@5ffd2b27", setDefaultAssertionStatus: () => {}, getUnnamedModule: () => make(J("lang/Module"), "module", null), getDefinedPackage: () => null, getPackage: () => null, definePackage: () => null,
};
const startLoader = (s, a, vm) => {
  const urls = a[0] instanceof JArray ? items(vm, a[0]) : [];
  s.kind = "loader";
  s.n = { urls };
  for (const url of urls) if (url) vm.world.loadPlace(vm, url, s);
};

const talk = (vm, s) => (s.n.talk ??= new Conversation(vm.world.pc, `${s.n.host}:${s.n.port}`));
const speak = (vm, s, data) => { const line = talk(vm, s); noteSpeech(line, data); vm.world.phone.use(() => line.receive(data)); };
const flushTalk = (vm, s) => { const data = concat(s.n.chunks ?? []); s.n.chunks = []; if (data.length) speak(vm, s, data); };
const speaksBinary = (line) => !line.tls && !line.lines && line.numbers;
const noteSpeech = (line, data) => { if (line.numbers === undefined && data.length) line.numbers = [...data.subarray(0, 64)].some((byte) => (byte & 255) < 9) && (data[0] & 255) !== 0x16; };
const answerNumbers = (line, size) => {
  line.reads = (line.reads ?? 0) + 1;
  if (line.reads > 400 || size > 256 && (line.wide = (line.wide ?? 0) + 1) > 4) return null;
  if (size === 1) return Uint8Array.of(1);
  if (size === 2 || size === 4 || size === 8) return Uint8Array.from({ length: size }, (_, i) => (i === size - 1 ? 32 : 0));
  return encode(REPLY.padEnd(Math.min(size, 256), " ")).slice(0, size);
};
const takeFrom = (vm, s, size) => { flushTalk(vm, s); const line = talk(vm, s); if (speaksBinary(line)) return answerNumbers(line, size); if (!line.spoke && !line.inbox.length) line.receive(new Uint8Array(0)); const data = line.inbox.length ? line.take(size) : null; return data?.length ? data : null; };
const dial = (vm, s) => { if (s.n.host && !s.n.open) { s.n.open = true; vm.world.sockets.add(s); vm.world.phone.send(`${s.n.host}:${s.n.port}`, ""); } };
const openChannel = (s, a, vm) => {
  const options = a.slice(1).flatMap((one) => (one instanceof JArray ? [...one.data] : one?.n instanceof Map ? items(vm, one) : [one])).map((one) => one?.n?.name).filter(Boolean);
  const type = J("nio/channels/FileChannel");
  if (options.includes("CREATE_NEW") && isFile(vm, a[0].n)) throw vm.error(J("nio/file/FileAlreadyExistsException"), a[0].n);
  if (options.some((name) => /^(?:WRITE|APPEND|CREATE)/.test(name))) { const path = a[0].n, has = vm.world.phone.exists(path); if (!has && !options.some((name) => /^CREATE/.test(name))) throw missingFile(vm, path); if (!has || options.includes("TRUNCATE_EXISTING") && !options.includes("APPEND")) vm.world.phone.write(vm.world.phone.path(path), new Uint8Array()); return make(type, "filechannel", { path, at: 0, append: options.includes("APPEND") }); }
  return make(type, "in", { data: readPath(vm, a[0].n), at: 0 });
};
const CHANNEL = {
  write: (s, a) => { const { data, at, limit } = a[0].n; const part = data.slice(at, limit); a[0].n.at = limit; s.n.sink?.(part); return part.length; },
  transferFrom: (s, a, vm) => { const data = readAll(vm, a[0]); s.n.sink?.(data.slice()); return BigInt(data.length); },
};
const SOCKETS = {
  getOutputStream: (s, a, vm) => { const out = outputStream((bytes) => { (s.n.chunks ??= []).push(bytes.slice()); }); out.n.flush = () => flushTalk(vm, s); out.n.close = () => flushTalk(vm, s); return out; }, getInputStream: (s) => make(J("io/InputStream"), "talkin", { socket: s }), connect: (s, a, vm) => { const to = a[0]?.n; if (to?.host) Object.assign(s.n, { host: to.host, port: to.port }); dial(vm, s); }, close: (s, a, vm) => { flushTalk(vm, s); s.n.closed = true; }, isClosed: (s) => Boolean(s.n.closed), isConnected: () => true,
};
const TALK_IN = {
  read: (s, a, vm) => { if (!a.length) { const data = takeFrom(vm, s.n.socket, 1); return data ? data[0] : -1; } const target = a[0].data, from = a[1] ?? 0, data = takeFrom(vm, s.n.socket, a[2] ?? target.length); if (!data) return -1; target.set(new Int8Array(data.buffer, data.byteOffset, data.length), from); return data.length; }, available: (s, a, vm) => { flushTalk(vm, s.n.socket); return talk(vm, s.n.socket).inbox.length; }, readAllBytes: (s, a, vm) => vm.bytes(takeFrom(vm, s.n.socket, 1e6) ?? new Uint8Array()), close: () => {},
};

const HTTP2 = {
  webbuild: { uri: (s, a) => { s.n.url = String(a[0]?.n ?? a[0]); return s; }, header: (s) => s, setHeader: (s) => s, headers: (s) => s, timeout: (s) => s, version: (s) => s, expectContinue: (s) => s, GET: (s) => { s.n.method = "GET"; return s; }, DELETE: (s) => { s.n.method = "DELETE"; return s; }, POST: (s, a) => { s.n.method = "POST"; s.n.body = a[0]; return s; }, PUT: (s, a) => { s.n.method = "PUT"; s.n.body = a[0]; return s; }, method: (s, a) => { s.n.method = a[0]; s.n.body = a[1]; return s; }, build: (s) => make("Ljava/net/http/HttpRequest;", "webask", { ...s.n }), copy: (s) => s },
  webask: { uri: (s) => make(J("net/URI"), "uri", s.n.url), method: (s) => s.n.method },
  webagent: { ...Object.fromEntries(["connectTimeout", "followRedirects", "version", "sslContext", "executor", "proxy", "authenticator", "priority", "cookieHandler", "sslParameters"].map((name) => [name, (s) => s])), build: (s) => s, close: () => {}, send: (s, a, vm) => answer(vm, a[0], a[1]), sendAsync: (s, a, vm) => make(J("util/concurrent/CompletableFuture"), "future", { done: true, value: answer(vm, a[0], a[1]), then: [] }) },
  webanswer: { statusCode: () => 200, body: (s) => s.n, uri: () => null, headers: () => make("Ljava/net/http/HttpHeaders;", "webheaders", null) },
  webheaders: { firstValue: () => make(J("util/Optional"), "optional", null), map: () => newMap(), allValues: () => list() },
};
function answer(vm, request, reader) {
  const body = request.n.body?.kind === "webdata" ? request.n.body.n : new Uint8Array();
  const data = vm.world.fetch(vm, request.n.method, request.n.url, body);
  const how = reader?.kind === "webreader" ? reader.n : { name: "ofString" };
  if (how.name === "ofFile") { vm.world.phone.write(how.path, data.slice()); return make("Ljava/net/http/HttpResponse;", "webanswer", fileObject(how.path, PATH)); }
  return make("Ljava/net/http/HttpResponse;", "webanswer", how.name === "ofByteArray" ? vm.bytes(data) : how.name === "ofInputStream" ? inputStream(data) : how.name === "discarding" ? null : how.name === "ofLines" ? make(J("util/stream/Stream"), "stream", decode(data).split(/\r?\n/)) : decode(data));
}

const table = (kinds) => new Map(Object.entries(kinds).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));
const PC_KINDS = table({
  file: FILES, proc: PROCESS, loader: LOADER, socket: SOCKETS, talkin: TALK_IN, ...HTTP2,
  attributes: { isDirectory: (s, a, vm) => vm.world.phone.isFolder(s.n), isRegularFile: (s, a, vm) => isFile(vm, s.n), isSymbolicLink: () => false, isOther: () => false, size: (s, a, vm) => BigInt(lengthOf(vm, s.n)), lastModifiedTime: () => make(J("nio/file/attribute/FileTime"), "filetime", 1766500000000), creationTime: () => make(J("nio/file/attribute/FileTime"), "filetime", 1766400000000), lastAccessTime: () => make(J("nio/file/attribute/FileTime"), "filetime", 1766500000000), fileKey: () => null },
  filetime: { toMillis: (s) => BigInt(s.n), toString: (s) => new Date(s.n).toISOString(), compareTo: (s, a) => Math.sign(s.n - a[0].n) },
  url: { openStream: (s, a, vm) => inputStream(vm.world.fetch(vm, "GET", s.n, new Uint8Array())), getContent: (s, a, vm) => inputStream(vm.world.fetch(vm, "GET", s.n, new Uint8Array())), getPath: (s) => (/^(?:jar|file):/i.test(s.n) ? s.n.replace(/^(?:file):/i, "").replace(/^jar:/, "") : KINDS.get("url").get("getPath")(s)), getFile: (s) => (/^(?:jar|file):/i.test(s.n) ? s.n.replace(/^(?:file):/i, "").replace(/^jar:/, "") : KINDS.get("url").get("getFile")(s)), getProtocol: (s) => s.n.split(":")[0] },
  uri: { getPath: (s) => (/^file:/i.test(s.n) ? decodeURIComponent(s.n.slice(5)) : KINDS.get("uri").get("getPath")(s)), toURL: (s, a, vm) => make(J("net/URL"), "url", addressOf(vm, s.n)), resolve: (s, a) => make(J("net/URI"), "uri", (() => { try { return new URL(String(a[0]?.n ?? a[0]), s.n).href; } catch { return s.n; } })()) },
  class: { ...GAME_CLASS, getResourceAsStream: (s, a, vm) => openResource(vm, s, a[0]), getResource: (s, a, vm) => resourceUrl(vm, s, a[0]), getClassLoader: (s, a, vm) => (PLATFORM.test(s.n) ? null : vm.sources.get(s.n)?.loader ?? vm.world.loader), getProtectionDomain: (s) => make("Ljava/security/ProtectionDomain;", "domain", s.n) },
  domain: { getCodeSource: (s) => make("Ljava/security/CodeSource;", "codesource", s.n), getClassLoader: (s, a, vm) => vm.world.loader }, codesource: { getLocation: (s, a, vm) => make(J("net/URL"), "url", `file:/${encodeURI((vm.sources.get(s.n)?.source || vm.world.pc.program).replaceAll("\\", "/"))}`) },
  annotation: { annotationType: (s, a, vm) => vm.mirror(s.type), toString: (s) => `@${s.type.slice(1, -1).replaceAll("/", ".").replaceAll("$", ".")}(${[...s.n].map(([name, value]) => `${name}=${typeof value === "string" ? JSON.stringify(value) : value}`).join(", ")})` },
  trace: { getClassName: (s) => { const at = String(s.n?.n ?? s.n); return at.slice(1, at.indexOf(";")).replaceAll("/", "."); }, getMethodName: (s) => String(s.n).split(";.").pop(), getLineNumber: (s) => s.line ?? s.n?.line ?? -1, getFileName: (s) => s.file ?? s.n?.file ?? null, isNativeMethod: () => false, toString: (s) => String(s.n).slice(1).replace(";", "").replaceAll("/", ".") },
});

const PC_STATICS = new Map([
  [`${FILE}.separator`, () => "\\"], [`${FILE}.separatorChar`, () => 92], [`${FILE}.pathSeparator`, () => ";"], [`${FILE}.pathSeparatorChar`, () => 59],
]);

function pcCalls() {
  const H = new Map();
  const property = (vm, name) => { const value = vm.world.properties.get(String(name)); if (/^sun\.java\.command$/.test(name) && vm.world.mod) vm.world.pc.log("info", "Read the command that started your game", "It holds your login", 0); return value ?? null; };
  define(H, J("lang/System"), {
    getProperty: (s, a, vm) => property(vm, a[0]) ?? a[1] ?? null, setProperty: (s, a, vm) => { const old = vm.world.properties.get(a[0]) ?? null; vm.world.properties.set(a[0], a[1]); return old; }, clearProperty: (s, a, vm) => { const old = vm.world.properties.get(a[0]) ?? null; vm.world.properties.delete(a[0]); return old; }, getProperties: (s, a, vm) => newMap([...vm.world.properties], J("util/Properties")), getenv: (s, a, vm) => (a.length ? vm.world.pc.env(String(a[0])) ?? null : newMap(Object.entries(ENVIRONMENT))), lineSeparator: () => "\r\n", exit: (s, a, vm) => vm.world.exit(vm), load: (s, a, vm) => vm.world.loadLibrary(a[0]), console: () => null, setOut: (s, a, vm) => { vm.world.statics.set(`${J("lang/System")}.out`, a[0]); }, setErr: (s, a, vm) => { vm.world.statics.set(`${J("lang/System")}.err`, a[0]); }, setIn: (s, a, vm) => { vm.world.statics.set(`${J("lang/System")}.in`, a[0]); }, getLogger: (s, a) => make(J("util/logging/Logger"), "logger", a[0]), setSecurityManager: () => {}, runFinalization: () => {},
  });
  const runtimeExec = (s, a, vm) => runProcess(vm, commandOf(vm, a[0]), a[2]?.n);
  define(H, J("lang/Runtime"), { exec: runtimeExec, addShutdownHook: (s, a, vm) => { vm.world.hooks.push(a[0]); }, removeShutdownHook: () => true, exit: (s, a, vm) => vm.world.exit(vm), halt: (s, a, vm) => vm.world.exit(vm), load: (s, a, vm) => vm.world.loadLibrary(a[0]), loadLibrary: (s, a, vm) => vm.world.loadLibrary(a[0]), maxMemory: () => 4294967296n, totalMemory: () => 1073741824n, freeMemory: () => 536870912n, version: () => make(J("lang/Runtime$Version"), "version", 21) });
  define(H, J("lang/Runtime$Version"), { feature: () => 21, major: () => 21, toString: () => "21.0.4+7-LTS" });
  const builder = (s) => (s.n ??= { words: [], folder: null, env: null });
  define(H, J("lang/ProcessBuilder"), {
    "<init>": (s, a, vm) => { s.kind = "builder"; s.n = { words: words(vm, a[0]), folder: null, env: newMap(Object.entries(ENVIRONMENT)) }; }, command: (s, a, vm) => { if (!a.length) return list(builder(s).words); builder(s).words = words(vm, a[0]); return s; }, directory: (s, a) => { if (!a.length) return s.n.folder && fileObject(s.n.folder); s.n.folder = a[0]?.n ?? null; return s; }, environment: (s) => s.n.env, start: (s, a, vm) => runProcess(vm, commandOf(vm, texts(s.n.words)), s.n.folder),
    ...Object.fromEntries(["redirectErrorStream", "redirectOutput", "redirectError", "redirectInput", "inheritIO"].map((name) => [name, (s) => s])),
  });
  define(H, FILE, {
    "<init>": init("file", (a, vm) => { const { phone } = vm.world; if (a.length > 1 && a[0] !== null) return tidyPath(vm, `${a[0]?.n ?? a[0]}\\${a[1]}`); if (a.length > 1) return tidyPath(vm, a[1]); if (a[0] === null) throw vm.error(J("lang/NullPointerException")); return tidyPath(vm, a[0]?.n ?? a[0]); }),
    createTempFile: (s, a, vm) => { vm.temps = (vm.temps ?? 0) + 1; const file = fileObject(`${a[2]?.n ?? `${LOCAL}\\Temp`}\\${a[0]}${String(4127754 + vm.temps * 7919)}${a[1] ?? ".tmp"}`); vm.world.phone.write(file.n, new Uint8Array()); return file; }, listRoots: () => new JArray("[Ljava/io/File;", [fileObject("C:\\")]),
  });
  define(H, J("io/FileInputStream"), { "<init>": (s, a, vm) => setInput(s, a[0]?.type === J("io/FileDescriptor") ? new Uint8Array() : vm.world.phone.readFile(vm, a[0]?.n ?? a[0])), getChannel: (s) => { s.channel ??= Object.assign(make(J("nio/channels/FileChannel"), "in", s.n), {}); return s.channel; } });
  define(H, J("io/RandomAccessFile"), {
    "<init>": (s, a, vm) => { const path = fullPath(vm, a[0]); const has = isFile(vm, path); if (!has && a[1] === "r") throw vm.error(J("io/FileNotFoundException"), path); if (!has) vm.world.phone.write(path, new Uint8Array()); setInput(s, (has ? vm.world.phone.readFile(vm, path) : new Uint8Array()).slice()); s.path = path; },
    seek: (s, a) => { s.n.at = Number(a[0]); }, getFilePointer: (s) => BigInt(s.n.at), length: (s) => BigInt(s.n.data.length), setLength: (s, a) => { const next = new Uint8Array(Number(a[0])); next.set(s.n.data.subarray(0, next.length)); s.n.data = next; },
    write: (s, a, vm) => { const bytes = typeof a[0] === "number" ? Uint8Array.of(a[0]) : unsigned(a[0]).subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined), end = s.n.at + bytes.length; if (end > s.n.data.length) { const next = new Uint8Array(end); next.set(s.n.data); s.n.data = next; } s.n.data.set(bytes, s.n.at); s.n.at = end; vm.world.phone.write(s.path, s.n.data.slice()); },
    getChannel: (s) => make(J("nio/channels/FileChannel"), "in", s.n), close: () => {},
  });
  const optionsOf = (a, from) => a.slice(from);
  define(H, J("nio/file/Files"), {
    exists: (s, a, vm) => vm.world.phone.exists(a[0].n), notExists: (s, a, vm) => !vm.world.phone.exists(a[0].n), isDirectory: (s, a, vm) => vm.world.phone.isFolder(a[0].n), isRegularFile: (s, a, vm) => isFile(vm, a[0].n), isReadable: () => true, isWritable: () => true, isExecutable: () => true, isHidden: () => false, isSymbolicLink: () => false, isSameFile: (s, a) => !compareText(a[0].n, a[1].n), size: (s, a, vm) => BigInt(lengthOf(vm, a[0].n)), getLastModifiedTime: () => make(J("nio/file/attribute/FileTime"), "filetime", 1766500000000), setLastModifiedTime: (s, a) => a[0], getOwner: () => null, probeContentType: () => null,
    readAllBytes: (s, a, vm) => vm.bytes(readPath(vm, a[0].n)), readString: (s, a, vm) => decode(readPath(vm, a[0].n), a[1]?.n ?? "utf-8"), readAllLines: (s, a, vm) => { const lines = decode(readPath(vm, a[0].n)).split(/\r?\n/); if (lines.at(-1) === "") lines.pop(); return list(lines); }, lines: (s, a, vm) => { const lines = decode(readPath(vm, a[0].n)).split(/\r?\n/); if (lines.at(-1) === "") lines.pop(); return make(J("util/stream/Stream"), "stream", lines); }, newInputStream: (s, a, vm) => inputStream(readPath(vm, a[0].n)), newBufferedReader: (s, a, vm) => make(J("io/BufferedReader"), "reader", { text: decode(readPath(vm, a[0].n)), at: 0 }), newByteChannel: openChannel,
    write: (s, a, vm) => { const data = a[1] instanceof JArray ? unsigned(a[1]).slice() : encode(items(vm, a[1]).map((line) => `${show(vm, line)}\r\n`).join("")); if (optionsOf(a, 2).some((one) => one && appends(one))) vm.world.phone.append(a[0].n, data); else vm.world.phone.write(a[0].n, data); return a[0]; }, writeString: (s, a, vm) => { const data = encode(show(vm, a[1])); if (optionsOf(a, 2).some((one) => one && appends(one))) vm.world.phone.append(a[0].n, data); else vm.world.phone.write(a[0].n, data); return a[0]; },
    newOutputStream: (s, a, vm) => outputStream(vm.world.phone.fileSink(vm, a[0].n, optionsOf(a, 1).some((one) => one && appends(one)))), newBufferedWriter: (s, a, vm) => { const out = outputStream(vm.world.phone.fileSink(vm, a[0].n, optionsOf(a, 1).some((one) => one && appends(one))), J("io/BufferedWriter")); out.writer = true; return out; },
    createDirectories: (s, a, vm) => { if (!vm.world.phone.isFolder(a[0].n)) vm.world.phone.folders.add(a[0].n); return a[0]; }, createDirectory: (s, a, vm) => { vm.world.phone.folders.add(a[0].n); return a[0]; }, createFile: (s, a, vm) => { vm.world.phone.write(a[0].n, new Uint8Array()); return a[0]; }, createTempFile: (s, a, vm) => { const given = a.filter((one) => typeof one === "string" || one === null), folder = a[0]?.kind === "file" ? a[0].n : `${LOCAL}\\Temp`; vm.temps = (vm.temps ?? 0) + 1; const file = fileObject(`${folder}\\${given[0] ?? ""}${4127754 + vm.temps * 7919}${given[1] ?? ".tmp"}`, PATH); vm.world.phone.write(file.n, new Uint8Array()); return file; }, createTempDirectory: (s, a, vm) => { vm.temps = (vm.temps ?? 0) + 1; const file = fileObject(`${a[0]?.kind === "file" ? a[0].n : `${LOCAL}\\Temp`}\\${a.find((one) => typeof one === "string") ?? ""}${4127754 + vm.temps * 7919}`, PATH); vm.world.phone.folders.add(file.n); return file; },
    delete: (s, a, vm) => { if (!vm.world.phone.exists(a[0].n)) throw missingFile(vm, a[0].n); vm.world.phone.remove(a[0].n); }, deleteIfExists: (s, a, vm) => vm.world.phone.exists(a[0].n) && vm.world.phone.remove(a[0].n), move: (s, a, vm) => { if (!move(vm, a[0].n, a[1].n)) throw missingFile(vm, a[0].n); return a[1]; },
    copy: (s, a, vm) => { if (a[0]?.kind === "file" && a[1]?.kind === "file") { if (vm.world.phone.isOwn(a[0].n)) vm.world.phone.write(a[1].n, vm.world.bytes.slice()); else if (!vm.world.phone.use((session) => session.copy(a[0].n, a[1].n))) throw missingFile(vm, a[0].n); return a[1]; } if (a[0]?.kind === "file") { const data = readPath(vm, a[0].n); vm.invoke(a[1], "write", [vm.bytes(data), 0, data.length]); return BigInt(data.length); } const data = readAll(vm, a[0]); vm.world.phone.write(a[1].n, data.slice()); return BigInt(data.length); },
    list: (s, a, vm) => { const found = entriesOf(vm, a[0].n, PATH); if (!found) throw vm.error(J("nio/file/NotDirectoryException"), a[0].n); return make(J("util/stream/Stream"), "stream", found); }, newDirectoryStream: (s, a, vm) => { const mask = typeof a[1] === "string" ? new RegExp(`^${a[1].replace(/[.+^$()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".").replace(/\{([^}]*)\}/g, (_, all) => `(?:${all.replaceAll(",", "|")})`)}$`, "i") : null; return list((entriesOf(vm, a[0].n, PATH) ?? []).filter((one) => !mask || mask.test(lastName(one.n))), J("nio/file/DirectoryStream")); },
    walk: (s, a, vm) => { if (!vm.world.phone.exists(a[0].n)) throw missingFile(vm, a[0].n); return make(J("util/stream/Stream"), "stream", walk(vm, a[0].n, typeof a[1] === "number" ? a[1] : 40).map((path) => fileObject(path, PATH))); }, find: (s, a, vm) => make(J("util/stream/Stream"), "stream", walk(vm, a[0].n, a[1]).map((path) => fileObject(path, PATH)).filter((one) => vm.invoke(a[2], "test", [one, attributesOf(vm, one.n)]))),
    walkFileTree: (s, a, vm) => { const visitor = a.at(-1); const visit = (path, depth) => { const one = fileObject(path, PATH); if (!vm.world.phone.isFolder(path)) return vm.invoke(visitor, "visitFile", [one, attributesOf(vm, path)])?.n?.name; const said = vm.invoke(visitor, "preVisitDirectory", [one, attributesOf(vm, path)])?.n?.name; if (said === "TERMINATE" || said === "SKIP_SUBTREE" || depth > 30) return said; for (const name of vm.world.phone.list(path) ?? []) { const next = visit(join(path, name), depth + 1); if (next === "TERMINATE") return next; if (next === "SKIP_SIBLINGS") break; } return vm.invoke(visitor, "postVisitDirectory", [one, null])?.n?.name; }; if (vm.world.phone.exists(a[0].n)) visit(a[0].n, 0); return a[0]; },
    readAttributes: (s, a, vm) => attributesOf(vm, a[0].n), getAttribute: () => null, setAttribute: (s, a, vm) => { if (/hidden/i.test(a[1]) && a[2]?.n) vm.world.hide(fullPath(vm, a[0])); return a[0]; }, getFileAttributeView: () => null, getFileStore: () => new JObject(J("nio/file/FileStore")), setPosixFilePermissions: (s, a) => a[0],
  });
  define(H, J("nio/file/SimpleFileVisitor"), Object.fromEntries(["visitFile", "preVisitDirectory", "postVisitDirectory", "visitFileFailed"].map((name) => [name, () => make(J("nio/file/FileVisitResult"), "enum", { name: "CONTINUE", ordinal: 0 })])));
  const pathFrom = (s, a, vm) => fileObject(tidyPath(vm, [a[0]?.n ?? show(vm, a[0]), ...items(vm, a[1]).map((one) => show(vm, one))].filter(Boolean).join("\\")), PATH);
  define(H, [J("nio/file/Paths"), PATH], { get: pathFrom, of: pathFrom });
  define(H, J("nio/file/FileSystems"), { getDefault: () => new JObject(J("nio/file/FileSystem")), newFileSystem: (s, a, vm) => { vm.world.gap("java.nio.file.FileSystems.newFileSystem"); return new JObject(J("nio/file/FileSystem")); } });
  define(H, J("nio/file/FileSystem"), { getPath: pathFrom, getSeparator: () => "\\", getRootDirectories: () => list([fileObject("C:\\", PATH)]), close: () => {}, provider: () => new JObject(J("nio/file/spi/FileSystemProvider")), isOpen: () => true });
  define(H, J("nio/channels/Channels"), { newChannel: (s, a, vm) => (a[0]?.kind === "out" ? a[0] : make(J("nio/channels/ReadableByteChannel"), "in", { data: readAll(vm, a[0]), at: 0 })), newInputStream: (s, a) => a[0], newOutputStream: (s, a) => a[0] });
  define(H, J("io/FileOutputStream"), { getChannel: (s) => { s.channel = make(J("nio/channels/FileChannel"), "out", s.n); return s.channel; } });
  define(H, J("nio/channels/FileChannel"), { ...CHANNEL, open: openChannel, size: (s) => BigInt(s.n.data?.length ?? s.n.size ?? 0), position: (s, a) => { if (!a.length) return BigInt(s.n.at ?? s.n.size ?? 0); s.n.at = Number(a[0]); return s; }, truncate: (s) => s, isOpen: () => true });
  define(H, J("io/Console"), { readLine: () => null, readPassword: () => null });

  define(H, J("net/URL"), { "<init>": init("url", (a, vm) => { if (a[0] === null && a.length === 1) throw vm.error(J("net/MalformedURLException")); const text = typeof a[0] === "string" ? (a.length > 2 ? `${a[0]}://${a[1]}${typeof a[2] === "number" && a[2] > 0 ? `:${a[2]}` : ""}${a.at(-1)}` : a[0]) : a[0] === null ? a[1] : (() => { try { return new URL(String(a[1]), a[0].n).href; } catch { return String(a[1]); } })(); return addressOf(vm, text); }), openConnection: (s, a, vm) => make(/^https:/i.test(s.n) ? "Ljavax/net/ssl/HttpsURLConnection;" : /^jar:/i.test(s.n) ? J("net/JarURLConnection") : /^http:/i.test(s.n) ? J("net/HttpURLConnection") : J("net/URLConnection"), "http", { url: s.n, method: "GET", headers: new Map(), body: [], reply: null }), of: (s, a, vm) => make(J("net/URL"), "url", addressOf(vm, String(a[0]?.n ?? a[0]))) });
  define(H, J("net/URI"), { "<init>": init("uri", (a, vm) => { if (a.length === 1) return /^[a-z][\w+.-]*:/i.test(a[0]) || !a[0].includes(REPLY) ? a[0] : addressOf(vm, a[0]); return `${a[0]}:${a.length === 3 ? a[1] : `//${a[1]}${typeof a[3] === "number" ? `:${a[3]}` : ""}${a.find((one, i) => i > 1 && typeof one === "string" && one.startsWith("/")) ?? ""}`}`; }), create: (s, a, vm) => make(J("net/URI"), "uri", a[0].includes(REPLY) && !/^[a-z][\w+.-]*:/i.test(a[0]) ? addressOf(vm, a[0]) : a[0]) });
  for (const name of ["setConnectTimeout", "setReadTimeout", "setDoOutput", "setDoInput", "setUseCaches", "setInstanceFollowRedirects", "setFollowRedirects", "setChunkedStreamingMode", "setFixedLengthStreamingMode", "setDefaultUseCaches", "setAllowUserInteraction", "setIfModifiedSince", "setHostnameVerifier", "setSSLSocketFactory", "setDefaultHostnameVerifier", "setDefaultSSLSocketFactory", "disconnect"]) H.set(`${J("net/URLConnection")}.${name}`, () => {});
  define(H, J("net/URLConnection"), { getLastModified: () => 1766500000000n, getDate: () => 1766620800000n, getHeaderFieldInt: (s, a) => a[1], guessContentTypeFromName: () => null, getEntryName: (s) => s.n.url.split("!/")[1] ?? null, getJarFileURL: (s) => make(J("net/URL"), "url", s.n.url.replace(/^jar:/, "").split("!/")[0]) });
  define(H, [J("net/Socket"), "Ljavax/net/ssl/SSLSocket;"], { "<init>": (s, a, vm) => { s.kind = "socket"; const host = typeof a[0] === "string" ? a[0] : a[0]?.kind === "address" ? a[0].n : ""; s.n = { host, port: a[1] ?? 0, chunks: [] }; dial(vm, s); }, ...Object.fromEntries(["setSoTimeout", "setTcpNoDelay", "setKeepAlive", "setReuseAddress", "shutdownOutput", "shutdownInput", "setSoLinger", "setTrafficClass", "setSendBufferSize", "setReceiveBufferSize", "setEnabledProtocols", "setEnabledCipherSuites", "setSSLParameters", "setUseClientMode"].map((name) => [name, () => {}])) });
  define(H, ["Ljavax/net/SocketFactory;", "Ljavax/net/ssl/SSLSocketFactory;"], { createSocket: (s, a, vm, ref) => { const host = typeof a[0] === "string" ? a[0] : a[0]?.kind === "address" ? a[0].n : a[0]?.kind === "socket" ? a[1] ?? a[0].n.host : "", port = a[0]?.kind === "socket" ? a[2] ?? a[0].n.port : a[1] ?? 0; const socket = make("Ljavax/net/ssl/SSLSocket;", "socket", { host, port, chunks: [] }); dial(vm, socket); return socket; } });
  define(H, J("net/ServerSocket"), { "<init>": (s, a, vm) => { s.kind = "listener"; vm.world.pc.log("network", "Waited for others to connect", `port ${a[0] ?? ""}`, 1); }, accept: (s, a, vm) => vm.wait(() => false, Infinity), close: () => {}, getLocalPort: () => 49210, setReuseAddress: () => {}, setSoTimeout: () => {}, bind: () => {}, isClosed: () => false });
  define(H, J("net/DatagramSocket"), { "<init>": () => {}, send: (s, a, vm) => { const packet = a[0]?.n; if (packet) vm.world.phone.send(`${packet.host}:${packet.port}`, packet.data); }, receive: (s, a, vm) => vm.wait(() => false, 10000), close: () => {}, setSoTimeout: () => {}, setBroadcast: () => {}, connect: () => {}, getLocalPort: () => 50122 });
  define(H, J("net/DatagramPacket"), { "<init>": init("packet", (a) => { const to = a.find((one) => one?.kind === "address" || one?.kind === "socketaddress"); return { data: unsigned(a[0]).slice(0, a.find((one) => typeof one === "number")), host: to?.n?.host ?? to?.n ?? "a server", port: a.at(-1)?.n?.port ?? (typeof a.at(-1) === "number" ? a.at(-1) : 0) }; }), getData: (s, a, vm) => vm.bytes(s.n.data), getLength: (s) => s.n.data.length });
  define(H, J("net/InetAddress"), { getLocalHost: () => make(J("net/InetAddress"), "address", "DESKTOP-DEMO"), getLoopbackAddress: () => make(J("net/InetAddress"), "address", "localhost"), getByName: (s, a) => make(J("net/InetAddress"), "address", a[0]), getAllByName: (s, a) => new JArray("[Ljava/net/InetAddress;", [make(J("net/InetAddress"), "address", a[0])]) });
  define(H, J("net/NetworkInterface"), { getNetworkInterfaces: () => iterate([make(J("net/NetworkInterface"), "", null)]), getByInetAddress: () => make(J("net/NetworkInterface"), "", null), getByName: () => make(J("net/NetworkInterface"), "", null), getHardwareAddress: (s, a, vm) => vm.bytes(Uint8Array.of(0x3c, 0x7c, 0x3f, 0x1a, 0x52, 0x90)), isLoopback: () => false, isUp: () => true, isVirtual: () => false, getName: () => "eth0", getDisplayName: () => "Intel(R) Ethernet Connection", getInetAddresses: () => iterate([make(J("net/InetAddress"), "address", "DESKTOP-DEMO")]), getMTU: () => 1500 });
  define(H, "Ljava/net/http/HttpClient;", { newHttpClient: () => make("Ljava/net/http/HttpClient;", "webagent", null), newBuilder: () => make("Ljava/net/http/HttpClient;", "webagent", null) });
  define(H, "Ljava/net/http/HttpRequest;", { newBuilder: (s, a) => make("Ljava/net/http/HttpRequest$Builder;", "webbuild", { url: a[0]?.n ?? "", method: "GET", body: null }) });
  const data = (vm, bytes) => make("Ljava/net/http/HttpRequest$BodyPublisher;", "webdata", bytes);
  define(H, "Ljava/net/http/HttpRequest$BodyPublishers;", { ofString: (s, a, vm) => data(vm, encode(show(vm, a[0]))), ofByteArray: (s, a, vm) => data(vm, unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)), noBody: (s, a, vm) => data(vm, new Uint8Array()), ofFile: (s, a, vm) => data(vm, readPath(vm, a[0].n)), ofInputStream: (s, a, vm) => data(vm, readAll(vm, vm.invoke(a[0], "get")).slice()), ofByteArrays: (s, a, vm) => data(vm, concat(items(vm, a[0]).map((one) => unsigned(one)))) });
  define(H, "Ljava/net/http/HttpResponse$BodyHandlers;", Object.fromEntries(["ofString", "ofByteArray", "ofInputStream", "ofFile", "discarding", "ofLines", "ofFileDownload"].map((name) => [name, (s, a) => make("Ljava/net/http/HttpResponse$BodyHandler;", "webreader", { name, path: a[0]?.n })])));

  define(H, J("lang/Class"), { forName: (s, a, vm) => { const mirror = a[0][0] === "[" ? vm.mirror(typeFrom(a[0])) : findType(vm, a[2] ?? null, a[0]); const cls = vm.find(mirror.n); if (cls && a[1] !== 0) vm.initialize(cls); return mirror; } });
  define(H, J("lang/ClassLoader"), { "<init>": (s) => { s.kind = "loader"; s.n = null; }, getSystemClassLoader: (s, a, vm) => vm.world.loader, getPlatformClassLoader: (s, a, vm) => vm.world.loader, getSystemResourceAsStream: (s, a, vm) => openResource(vm, { kind: "loader" }, a[0]), getSystemResource: (s, a, vm) => resourceUrl(vm, { kind: "loader" }, a[0]), ...LOADER });
  define(H, J("net/URLClassLoader"), { "<init>": startLoader, newInstance: (s, a, vm) => { const loader = new JObject(J("net/URLClassLoader")); startLoader(loader, a, vm); return loader; } });
  define(H, J("util/zip/ZipFile"), { "<init>": (s, a, vm) => { const path = fullPath(vm, a[0]); const file = vm.world.phone.quiet(path); if (!file) throw vm.error(J("nio/file/NoSuchFileException"), path); s.kind = "zip"; s.path = path; s.n = vm.world.zipEntries(file.data); } });
  define(H, "Ljava/lang/instrument/Instrumentation;", { addTransformer: () => {}, removeTransformer: () => true, getAllLoadedClasses: () => new JArray("[Ljava/lang/Class;", []), retransformClasses: () => {}, redefineClasses: () => {}, isRetransformClassesSupported: () => true, isRedefineClassesSupported: () => true, appendToSystemClassLoaderSearch: () => {}, appendToBootstrapClassLoaderSearch: () => {} });
  define(H, J("lang/management/ManagementFactory"), { getRuntimeMXBean: () => new JObject(J("lang/management/RuntimeMXBean")), getOperatingSystemMXBean: () => new JObject(J("lang/management/OperatingSystemMXBean")) });
  define(H, J("lang/management/RuntimeMXBean"), { getInputArguments: () => list(["-Xmx4G"]), getName: () => "4321@DESKTOP-DEMO", getUptime: () => 184000n, getVmName: () => "OpenJDK 64-Bit Server VM", getPid: () => 4321n });
  define(H, J("lang/management/OperatingSystemMXBean"), { getName: () => "Windows 11", getAvailableProcessors: () => 8, getTotalPhysicalMemorySize: () => 17179869184n, getTotalMemorySize: () => 17179869184n, getArch: () => "amd64", getVersion: () => "10.0", getProcessCpuLoad: () => 0.1, getSystemCpuLoad: () => 0.2 });
  return H;
}
