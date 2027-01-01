import { compare, concat, decode, define, encode, init, items, iterate, KINDS, list, make, mapGet, newSet, readAll, regex, show, texts } from "./phone-java.js";
import { native, stream } from "./java-library.js";
import { JArray, JObject } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const OBJECT = J("lang/Object");
const table = (kinds) => new Map(Object.entries(kinds).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));
const nothing = () => {};
const same = (s) => s;
const quiet = (names, action = nothing) => Object.fromEntries(names.map((name) => [name, action]));

const plainOut = (name) => (s, a, vm, ref) => (s.kind === "out" ? KINDS.get("out").get(name)(s, a, vm, ref) : undefined);
const writeEach = (s, a, vm, ref) => {
  if (s.kind === "out") return KINDS.get("out").get("write")(s, a, vm, ref);
  const { data } = a[0] ?? {}, from = a[1] ?? 0, size = a[2] ?? data?.length ?? 0;
  if (!data) return;
  const own = s.cls && vm.findMethod(s.cls, "write(I)V"), many = a.length === 1 && s.cls && vm.findMethod(s.cls, "write([BII)V");
  if (many?.offset) { vm.call(many, s, [a[0], 0, data.length]); return; }
  if (own?.offset) for (let i = 0; i < size; i++) vm.call(own, s, [data[from + i]]);
};

const NUMBERS = new Map([["Int", "I"], ["Long", "J"], ["Double", "D"]]);
const holder = (letter, value) => { const object = make(U(`Optional${letter}`), "optionalnumber", value); object.letter = NUMBERS.get(letter); return object; };
const missing = (vm) => vm.error(U("NoSuchElementException"), "No value present");
const valueOf = (s, a, vm) => { if (s.n === null) throw missing(vm); return s.n; };
const scoped = (vm) => (vm.scoped ??= new Map());
const runScoped = (vm, s, task, name) => {
  const held = scoped(vm), before = s.n.map(([key]) => [key, held.has(key), held.get(key)]);
  for (const [key, value] of s.n) held.set(key, value);
  try { return vm.invoke(task, name, []); } finally { for (const [key, had, value] of before) if (had) held.set(key, value); else held.delete(key); }
};
const bitsOf = (vm, array) => { const found = new Set(); const width = array.type === "[J" ? 64 : 8; [...array.data].forEach((value, i) => { let n = BigInt.asUintN(width, BigInt(value)); for (let bit = 0; n; bit++, n >>= 1n) if (n & 1n) found.add(i * width + bit); }); return found; };
const wordsOf = (bits, width) => { const top = bits.size ? Math.max(...bits) : -1; const out = new Array(Math.ceil((top + 1) / width)).fill(0n); for (const bit of bits) out[Math.floor(bit / width)] |= 1n << BigInt(bit % width); return out; };

const places = (s) => {
  const { n } = s, { regex } = n.source.n;
  if (n.placed !== n.match) { n.placed = n.match; const all = new RegExp(regex.source, `${regex.flags.replace(/[dg]/g, "")}dg`); all.lastIndex = n.match?.index ?? 0; n.places = n.match ? all.exec(n.text)?.indices ?? null : null; }
  return n.places;
};
const placeOf = (s, a, vm, side) => {
  const { match } = s.n;
  if (!match) throw vm.error(J("lang/IllegalStateException"), "No match available");
  if (!a.length || a[0] === 0) return side ? match.index + match[0].length : match.index;
  const found = places(s);
  return (typeof a[0] === "string" ? new Map(Object.entries(found?.groups ?? {})).get(a[0]) : found?.[a[0]])?.[side] ?? -1;
};
const filled = (match, text) => text.replace(/\\(.)|\$(\d)|\$\{(\w+)\}/g, (_, plain, group, name) => plain ?? (group ? match[group] ?? "" : new Map(Object.entries(match.groups ?? {})).get(name) ?? ""));
const addText = (vm, target, text) => { vm.invoke(target, "append", [text]); };
const BLOCKS = [[0x80, "BASIC_LATIN"], [0x100, "LATIN_1_SUPPLEMENT"], [0x180, "LATIN_EXTENDED_A"], [0x250, "LATIN_EXTENDED_B"], [0x400, "GREEK"], [0x500, "CYRILLIC"], [0x2000, "OTHER"], [0x2070, "GENERAL_PUNCTUATION"], [0x3000, "OTHER_SYMBOLS"], [0x3040, "CJK_SYMBOLS_AND_PUNCTUATION"], [0x30a0, "HIRAGANA"], [0x3100, "KATAKANA"], [0x4e00, "OTHER_LETTERS"], [0xa000, "CJK_UNIFIED_IDEOGRAPHS"], [0xe000, "HANGUL_SYLLABLES"], [0xf900, "PRIVATE_USE_AREA"], [0xfff0, "ARABIC_PRESENTATION_FORMS_B"], [0x10000, "SPECIALS"], [0x110000, "SUPPLEMENTARY"]];
const blockOf = (s, a, vm) => { const type = J("lang/Character$UnicodeBlock"); return vm.world.staticField(vm, { owner: type, name: BLOCKS.find(([end]) => a[0] < end)?.[1] ?? "OTHER", type }); };

export const EXTRA_KINDS = table({
  matcher: {
    start: (s, a, vm) => placeOf(s, a, vm, 0), end: (s, a, vm) => placeOf(s, a, vm, 1), region: (s, a) => { s.n.at = a[0]; s.n.match = null; return s; }, regionStart: () => 0, regionEnd: (s) => s.n.text.length, useTransparentBounds: same, useAnchoringBounds: same, usePattern: (s, a) => { [s.n.source] = a; return s; }, pattern: (s) => s.n.source, hasMatch: (s) => Boolean(s.n.match), toMatchResult: (s) => make(J("util/regex/Matcher"), "matcher", { ...s.n }), requireEnd: () => false,
    appendReplacement: (s, a, vm) => { const { text, match } = s.n; addText(vm, a[0], text.slice(s.n.copied ?? 0, match.index) + filled(match, show(vm, a[1]))); s.n.copied = match.index + match[0].length; return s; }, appendTail: (s, a, vm) => { addText(vm, a[0], s.n.text.slice(s.n.copied ?? 0)); return a[0]; },
    replaceAll: (s, a, vm, ref) => { if (typeof a[0] === "string") return KINDS.get("matcher").get("replaceAll")(s, a, vm, ref); const find = KINDS.get("matcher").get("find"); let out = "", last = 0; s.n.at = 0; while (find(s, [], vm)) { const { match } = s.n; out += s.n.text.slice(last, match.index) + filled(match, show(vm, vm.invoke(a[0], "apply", [s]))); last = match.index + match[0].length; vm.charge(80); } return out + s.n.text.slice(last); },
    results: (s, a, vm) => { const found = [], find = KINDS.get("matcher").get("find"); while (find(s, [], vm)) { found.push(make(J("util/regex/Matcher"), "matcher", { ...s.n })); vm.charge(80); } return stream(found); },
  },
  pattern: { asPredicate: (s, a, vm) => native(U("function/Predicate"), (name, [text]) => vm.invoke(vm.invoke(s, "matcher", [text]), "find", [])), asMatchPredicate: (s, a, vm) => native(U("function/Predicate"), (name, [text]) => vm.invoke(vm.invoke(s, "matcher", [text]), "matches", [])), splitAsStream: (s, a, vm) => stream([...vm.invoke(s, "split", [a[0]]).data]) },
  reader: { mark: (s) => { s.n.marked = s.n.at; }, reset: (s) => { s.n.at = s.n.marked ?? 0; }, markSupported: () => true, skip: (s, a) => { const size = Math.min(Number(a[0]), s.n.text.length - s.n.at); s.n.at += size; return BigInt(size); } },
  in: { unread: (s, a) => { const { n } = s; if (typeof a[0] === "number") { if (n.at > 0) { n.at--; if (n.data[n.at] !== (a[0] & 255)) { n.data = n.data.slice(); n.data[n.at] = a[0]; } } else n.data = concat([Uint8Array.of(a[0]), n.data]); return; } const part = Uint8Array.from(a[0].data.subarray(a[1] ?? 0, (a[1] ?? 0) + (a[2] ?? a[0].data.length))); n.data = concat([part, n.data.subarray(n.at)]); n.at = 0; } },
  optionalnumber: { isPresent: (s) => s.n !== null, isEmpty: (s) => s.n === null, getAsInt: valueOf, getAsLong: valueOf, getAsDouble: valueOf, orElse: (s, a) => s.n ?? a[0], orElseThrow: valueOf, orElseGet: (s, a, vm) => s.n ?? vm.invoke(a[0], `getAs${{ I: "Int", J: "Long", D: "Double" }[s.letter]}`, []), ifPresent: (s, a, vm) => { if (s.n !== null) vm.invoke(a[0], "accept", [s.n]); }, toString: (s) => (s.n === null ? "Optional.empty" : `Optional[${s.n}]`) },
  scoped: { get: (s, a, vm) => { if (!scoped(vm).has(s)) throw missing(vm); return scoped(vm).get(s); }, isBound: (s, a, vm) => scoped(vm).has(s), orElse: (s, a, vm) => (scoped(vm).has(s) ? scoped(vm).get(s) : a[0]), orElseThrow: (s, a, vm) => { if (!scoped(vm).has(s)) throw vm.invoke(a[0], "get", []) ?? missing(vm); return scoped(vm).get(s); } },
  carrier: { where: (s, a) => make(J("lang/ScopedValue$Carrier"), "carrier", [...s.n, [a[0], a[1]]]), run: (s, a, vm) => { runScoped(vm, s, a[0], "run"); }, call: (s, a, vm) => runScoped(vm, s, a[0], "call"), get: (s, a) => s.n.findLast(([key]) => key === a[0])?.[1] ?? null },
  bits: { toLongArray: (s, a, vm) => { const words = wordsOf(s.n, 64), out = vm.newArray("[J", words.length); words.forEach((word, i) => { out.data[i] = BigInt.asIntN(64, word); }); return out; }, toByteArray: (s, a, vm) => vm.bytes(Uint8Array.from(wordsOf(s.n, 8), Number)) },
  encoder: { canEncode: () => true, encode: (s, a, vm) => vm.invoke(s.n, "encode", [show(vm, a[0])]), ...quiet(["onMalformedInput", "onUnmappableCharacter", "reset", "replaceWith", "charset"], same), maxBytesPerChar: () => 4, averageBytesPerChar: () => 1.1 },
  decoder: { decode: (s, a, vm) => vm.invoke(s.n, "decode", [a[0]]), ...quiet(["onMalformedInput", "onUnmappableCharacter", "reset", "replaceWith", "charset"], same), maxCharsPerByte: () => 1 },
  charset: { newEncoder: (s) => make(J("nio/charset/CharsetEncoder"), "encoder", s), newDecoder: (s) => make(J("nio/charset/CharsetDecoder"), "decoder", s), aliases: () => newSet([]), canEncode: () => true, contains: () => true },
  bundle: { getString: (s, a, vm) => mapGet(vm, s.n, a[0]) ?? a[0], getObject: (s, a, vm) => mapGet(vm, s.n, a[0]), containsKey: (s, a, vm) => mapGet(vm, s.n, a[0]) !== null, keySet: (s) => newSet([...s.n.n.keys()]), getKeys: (s) => iterate([...s.n.n.keys()]), getLocale: () => make(U("Locale"), "locale", "en_US"), getBaseBundleName: () => "" },
  phaser: { ...quiet(["register", "arrive", "arriveAndDeregister", "arriveAndAwaitAdvance", "awaitAdvance", "bulkRegister", "getPhase"], () => 0), isTerminated: () => true, forceTermination: nothing },
  channel: {
    connect: (s, a, vm) => { const to = a[0]?.n; Object.assign(s.n, { host: to?.host ?? "", port: to?.port ?? 0 }); vm.world.phone.send(`${s.n.host}:${s.n.port}`, ""); return true; }, finishConnect: () => true, isConnected: () => true, isOpen: (s) => !s.n.closed, isConnectionPending: () => false, configureBlocking: same, isBlocking: () => true, setOption: same, socket: (s) => { const socket = make(J("net/Socket"), "socket", s.n); s.n.chunks ??= []; return socket; }, register: () => new JObject(J("nio/channels/SelectionKey")), close: (s) => { s.n.closed = true; }, bind: same, accept: () => null, getRemoteAddress: (s) => make(J("net/InetSocketAddress"), "socketaddress", s.n), getLocalAddress: () => null, shutdownInput: same, shutdownOutput: same,
    write: (s, a, vm) => { const buffer = a[0]?.n; if (!buffer?.data) return 0; const part = buffer.data.slice(buffer.at, buffer.limit); buffer.at = buffer.limit; vm.world.talk(s, part); return part.length; }, read: (s, a, vm) => { const buffer = a[0]?.n, data = buffer?.data ? vm.world.listen(s, buffer.limit - buffer.at) : null; if (!data) return -1; buffer.data.set(data, buffer.at); buffer.at += data.length; return data.length; },
  },
  random: { ints: (s, a, vm) => stream(Array.from({ length: Math.min(typeof a[0] === "bigint" ? Number(a[0]) : 64, 10000) }, () => vm.invoke(s, "nextInt", a.length > 1 ? [a.at(-1) - a.at(-2)] : []) + (a.length > 1 ? a.at(-2) : 0)), "I") },
  method: { getDeclaredAnnotation: (s, a, vm) => vm.invoke(s, "getAnnotation", [a[0]]), getAnnotatedReturnType: () => null, trySetAccessible: () => true, canAccess: () => true, isDefault: () => false, getExceptionTypes: () => new JArray("[Ljava/lang/Class;", []) },
  executor: quiet(["setExecuteExistingDelayedTasksAfterShutdownPolicy", "setContinueExistingPeriodicTasksAfterShutdownPolicy", "setRemoveOnCancelPolicy", "setCorePoolSize", "setMaximumPoolSize", "setKeepAliveTime", "allowCoreThreadTimeOut", "setThreadFactory", "setRejectedExecutionHandler", "purge", "prestartAllCoreThreads"]),
});

export function extraCalls() {
  const H = new Map();
  for (const letter of NUMBERS.keys()) define(H, U(`Optional${letter}`), { of: (s, a) => holder(letter, a[0]), empty: () => holder(letter, null) });
  define(H, J("lang/ScopedValue"), { newInstance: () => make(J("lang/ScopedValue"), "scoped", null), where: (s, a) => make(J("lang/ScopedValue$Carrier"), "carrier", [[a[0], a[1]]]) });
  define(H, [J("lang/Float"), J("lang/Double")], { isFinite: (s, a) => Number.isFinite(a[0]), isInfinite: (s, a) => { const value = a.length ? a[0] : s.n; return !Number.isFinite(value) && !Number.isNaN(value); } });
  define(H, J("awt/Color"), { getRGB: (s) => s.n?.color ?? -16777216, getRed: (s) => ((s.n?.color ?? 0) >> 16) & 255, getGreen: (s) => ((s.n?.color ?? 0) >> 8) & 255, getBlue: (s) => (s.n?.color ?? 0) & 255, getAlpha: (s) => ((s.n?.color ?? -1) >>> 24) & 255 });
  define(H, [J("nio/FloatBuffer"), J("nio/IntBuffer"), J("nio/ShortBuffer"), J("nio/DoubleBuffer"), J("nio/LongBuffer")], { get: (s, a) => (a[0] instanceof JArray ? s : 0), remaining: () => 0, capacity: () => 0, limit: (s, a) => (a.length ? s : 0), position: (s, a) => (a.length ? s : 0), hasRemaining: () => false });
  define(H, J("lang/ClassValue"), { "<init>": nothing, get: (s, a, vm) => { const held = (s.held ??= new Map()); if (!held.has(a[0])) held.set(a[0], vm.invoke(s, "computeValue", [a[0]])); return held.get(a[0]); }, remove: (s, a) => { s.held?.delete(a[0]); } });
  define(H, J("net/JarURLConnection"), { getManifest: (s, a, vm) => vm.invoke(vm.world.ownJar(vm), "getManifest", []), getJarFile: (s, a, vm) => vm.world.ownJar(vm), getEntryName: (s) => String(s.n?.url ?? "").split("!/")[1] ?? null, getMainAttributes: (s, a, vm) => vm.invoke(vm.invoke(vm.world.ownJar(vm), "getManifest", []), "getMainAttributes", []) });
  define(H, J("lang/Character$UnicodeBlock"), { of: blockOf });
  define(H, J("lang/Character$UnicodeScript"), { of: (s, a, vm) => { const type = J("lang/Character$UnicodeScript"); return vm.world.staticField(vm, { owner: type, name: a[0] < 0x250 ? "LATIN" : "COMMON", type }); } });
  define(H, J("lang/ClassLoader"), { registerAsParallelCapable: () => true, isRegisteredAsParallelCapable: () => true, getDefinedPackages: () => new JArray("[Ljava/lang/Package;", []) });
  define(H, J("lang/String"), { splitWithDelimiters: (s, a, vm) => { const cut = regex(vm, a[0]); const out = []; let last = 0; for (const match of s.matchAll(new RegExp(cut.source, `${cut.flags.replace("g", "")}g`))) { if (a[1] > 0 && out.length >= 2 * (a[1] - 1)) break; if (!match[0]) continue; out.push(s.slice(last, match.index), match[0]); last = match.index + match[0].length; } out.push(s.slice(last)); return texts(out); } });
  define(H, U("Collections"), { binarySearch: (s, a, vm) => { const all = items(vm, a[0]); let low = 0, high = all.length - 1; while (low <= high) { const middle = (low + high) >> 1, order = a[2] ? vm.invoke(a[2], "compare", [all[middle], a[1]]) : compare(vm, all[middle], a[1]); if (order === 0) return middle; if (order < 0) low = middle + 1; else high = middle - 1; } return -low - 1; } });
  define(H, U("concurrent/locks/ReentrantReadWriteLock"), { getReadHoldCount: () => 0, getWriteHoldCount: () => 0, isWriteLocked: () => false, isWriteLockedByCurrentThread: () => false, getReadLockCount: () => 0, hasQueuedThreads: () => false });
  define(H, [J("lang/Thread"), U("concurrent/ForkJoinWorkerThread")], { getDefaultUncaughtExceptionHandler: (s, a, vm) => vm.uncaught ?? null, setDefaultUncaughtExceptionHandler: (s, a, vm) => { [vm.uncaught] = a; } });
  define(H, J("nio/file/DirectoryStream"), { close: nothing });
  define(H, U("Locale"), { getExtensionKeys: () => newSet([]), getUnicodeLocaleKeys: () => newSet([]) });
  define(H, U("TimeZone"), { setDefault: nothing });
  define(H, J("math/BigInteger"), { shiftLeft: (s, a) => make(J("math/BigInteger"), "big", a[0] < 0 ? s.n >> BigInt(-a[0]) : s.n << BigInt(Math.min(a[0], 100000))), shiftRight: (s, a) => make(J("math/BigInteger"), "big", a[0] < 0 ? s.n << BigInt(Math.min(-a[0], 100000)) : s.n >> BigInt(a[0])) });
  define(H, U("BitSet"), { valueOf: (s, a, vm) => make(U("BitSet"), "bits", a[0] instanceof JArray ? bitsOf(vm, a[0]) : new Set()) });
  define(H, [U("concurrent/locks/ReentrantReadWriteLock"), U("concurrent/locks/ReadWriteLock")], { "<init>": nothing, readLock: (s) => (s.reading ??= make(U("concurrent/locks/ReentrantLock"), "lock", null)), writeLock: (s) => (s.writing ??= make(U("concurrent/locks/ReentrantLock"), "lock", null)) });
  define(H, U("concurrent/locks/StampedLock"), { "<init>": nothing, ...quiet(["writeLock", "readLock", "tryOptimisticRead", "tryConvertToWriteLock"], () => 1n), validate: () => true, ...quiet(["unlockWrite", "unlockRead", "unlock"]) });
  define(H, [U("concurrent/locks/Lock"), U("concurrent/locks/ReentrantLock")], { ...quiet(["lock", "unlock", "lockInterruptibly"]), tryLock: () => true });
  define(H, U("concurrent/Phaser"), { "<init>": init("phaser", () => null) });
  define(H, U("concurrent/CyclicBarrier"), { "<init>": nothing, await: () => 0 });
  define(H, U("concurrent/Exchanger"), { "<init>": nothing, exchange: (s, a) => a[0] });
  define(H, U("ResourceBundle"), { getBundle: (s, a, vm) => { const name = show(vm, a[0]).replaceAll(".", "/"); const data = vm.world.packageFile(`${name}.properties`) ?? vm.world.packageFile(`${name}_en.properties`); if (!data) throw vm.error(U("MissingResourceException"), `Can't find bundle for base name ${a[0]}`); const map = make(U("Properties"), "map", new Map()); for (const line of decode(data).split(/\r?\n/)) { const found = /^\s*([^#!=:\s][^=:]*?)\s*[=:]\s*(.*)$/.exec(line); if (found) map.n.set(found[1], [found[1], found[2]]); } return make(U("PropertyResourceBundle"), "bundle", map); }, clearCache: nothing });
  define(H, J("net/Authenticator"), { "<init>": nothing, setDefault: nothing });
  define(H, J("net/CookieHandler"), { setDefault: nothing, getDefault: () => null });
  define(H, J("net/ProxySelector"), { setDefault: nothing, getDefault: () => new JObject(J("net/ProxySelector")), select: () => list() });
  define(H, J("lang/ModuleLayer"), { boot: () => new JObject(J("lang/ModuleLayer")), findModule: () => make(U("Optional"), "optional", null), modules: () => newSet([]), configuration: () => new JObject(J("lang/module/Configuration")), empty: () => new JObject(J("lang/ModuleLayer")), findLoader: (s, a, vm) => vm.world.loader });
  define(H, J("lang/Package"), { getName: (s) => s.n ?? "", getImplementationVersion: () => null, getSpecificationVersion: () => null, getImplementationTitle: () => null, getSpecificationTitle: () => null, getImplementationVendor: () => null, isSealed: () => false, getPackage: () => null, getPackages: () => new JArray("[Ljava/lang/Package;", []), getAnnotation: () => null, isAnnotationPresent: () => false });
  define(H, J("lang/InheritableThreadLocal"), { "<init>": init("local", () => new Map()) });
  define(H, J("nio/CharBuffer"), { wrap: (s, a, vm) => make(J("nio/CharBuffer"), "text", { value: a[0] instanceof JArray ? String.fromCharCode(...a[0].data.subarray(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined).subarray(0, 60000)) : show(vm, a[0]) }), allocate: () => make(J("nio/CharBuffer"), "text", { value: "" }) });
  define(H, J("nio/channels/SocketChannel"), { open: (s, a, vm) => { const channel = make(J("nio/channels/SocketChannel"), "channel", { host: "", port: 0 }); if (a[0]) vm.invoke(channel, "connect", [a[0]]); return channel; } });
  define(H, J("nio/channels/ServerSocketChannel"), { open: (s, a, vm) => { vm.world.pc.log("network", "Waited for others to connect", "", 1); return make(J("nio/channels/ServerSocketChannel"), "channel", { host: "", port: 0 }); } });
  define(H, J("nio/channels/AsynchronousSocketChannel"), { open: () => make(J("nio/channels/AsynchronousSocketChannel"), "channel", { host: "", port: 0 }) });
  define(H, J("nio/channels/DatagramChannel"), { open: () => make(J("nio/channels/DatagramChannel"), "channel", { host: "", port: 0 }) });
  define(H, J("nio/channels/Selector"), { open: () => new JObject(J("nio/channels/Selector")), select: (s, a, vm) => vm.wait(() => false, a.length ? Number(a[0]) || 60000 : 60000, () => 0), selectNow: () => 0, selectedKeys: () => newSet([]), keys: () => newSet([]), isOpen: () => true, wakeup: same, close: nothing });
  define(H, J("nio/channels/SelectionKey"), { interestOps: (s, a) => (a.length ? s : 0), attach: () => null, attachment: () => null, cancel: nothing, isValid: () => true });
  define(H, J("nio/file/FileSystem"), { supportedFileAttributeViews: () => newSet(["basic", "dos", "acl", "owner", "user"]), isReadOnly: () => false, getFileStores: () => list(), newWatchService: () => new JObject(J("nio/file/WatchService")) });
  define(H, J("nio/file/WatchService"), { take: (s, a, vm) => vm.wait(() => false, 60000, () => null), poll: () => null, close: nothing });
  define(H, J("io/OutputStream"), { write: writeEach, flush: plainOut("flush"), close: plainOut("close") });
  define(H, J("nio/file/spi/FileSystemProvider"), { installedProviders: () => list(), getScheme: () => "file" });
  define(H, U("concurrent/ScheduledThreadPoolExecutor"), Object.fromEntries(EXTRA_KINDS.get("executor")));
  define(H, U("concurrent/ThreadPoolExecutor$AbortPolicy"), { "<init>": nothing });
  define(H, "Lsun/misc/Signal;", { "<init>": nothing, handle: () => null, raise: nothing });
  define(H, J("util/jar/JarFile"), { getJarEntry: (s, a, vm) => vm.invoke(s, "getEntry", [a[0]]), isMultiRelease: () => false, runtimeVersion: () => make(J("lang/Runtime$Version"), "version", 21) });
  define(H, J("util/concurrent/Flow$Subscription"), { request: nothing, cancel: nothing });
  define(H, U("concurrent/SubmissionPublisher"), { "<init>": nothing, submit: () => 0, close: nothing });
  define(H, J("io/ObjectOutputStream"), { "<init>": init("out", (a) => ({ target: a[0], chunks: [], size: 0 })), writeObject: (s, a, vm) => { const data = encode(typeof a[0] === "string" ? a[0] : show(vm, a[0])); vm.invoke(s, "write", [vm.bytes(concat([Uint8Array.of(0x74, data.length >> 8, data.length & 255), data])), 0, data.length + 3]); }, reset: nothing });
  define(H, J("io/ObjectInputStream"), { "<init>": (s, a, vm) => { s.kind = "in"; s.n = { data: readAll(vm, a[0]), at: 0 }; }, readObject: (s) => { const size = Math.max(0, s.n.data.length - s.n.at); const held = s.n.data.subarray(s.n.at + (s.n.data[s.n.at] === 0x74 ? 3 : 0), s.n.at + size); s.n.at = s.n.data.length; return decode(held); } });
  define(H, "Ljava/security/ProtectionDomain;", { "<init>": init("domain", () => OBJECT) });
  define(H, "Ljava/security/Policy;", { setPolicy: nothing, getPolicy: () => null });
  define(H, J("lang/ProcessBuilder$Redirect"), { to: () => null, from: () => null, appendTo: () => null });
  define(H, J("lang/ref/Cleaner"), { create: () => new JObject(J("lang/ref/Cleaner")), register: () => new JObject(J("lang/ref/Cleaner$Cleanable")) });
  define(H, J("lang/ref/Cleaner$Cleanable"), { clean: nothing });
  define(H, U("prefs/Preferences"), { userRoot: () => new JObject(U("prefs/Preferences")), systemRoot: () => new JObject(U("prefs/Preferences")), userNodeForPackage: () => new JObject(U("prefs/Preferences")), node: same, get: (s, a, vm) => { vm.world.pc.log("info", "Asked Windows about this PC", show(vm, a[0]), 0); return a[1] ?? null; }, put: nothing, flush: nothing, remove: nothing, getInt: (s, a) => a[1], getBoolean: (s, a) => a[1] });
  return H;
}

export function annotationValue(vm, given, type) {
  if (given === undefined) return undefined;
  if (type[0] === "[") { const values = Array.isArray(given) ? given : [given], array = vm.newArray(type, values.length); values.forEach((value, i) => { array.data[i] = vm.toRaw(type.slice(1), annotationValue(vm, value, type.slice(1))); }); return array; }
  if (type === J("lang/String")) return String(given);
  if (type === "J") return BigInt(given);
  if (type.length === 1) return Number(given);
  if (type === J("lang/Class")) return vm.mirror(String(given));
  if (given?.values instanceof Map) return make(type, "annotation", given.values);
  const cls = vm.find(type);
  if (!cls) return vm.world.ghostStatic(type, String(given), type);
  vm.initialize(cls);
  return vm.fromRaw(type, cls.statics.get(cls.slots.get(`${given}:${type}`)) ?? 0);
}
