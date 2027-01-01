import { define, encode, entries, fromBase64, inputStream, items, KINDS, make, outputStream, readAll, show, toBase64, unsigned, wrapFor, writeTo } from "./phone-java.js";
import { deflate } from "./js-crypto.js";
import { digest } from "./phone-crypto.js";
import { unpackAny } from "../core/formats/inflate.js";
import { JArray, JObject } from "./phone-vm.js";

const IO = (name) => `Ljava/io/${name};`;
const MOST = 64 * 1024 * 1024;
const nothing = () => {};
const lost = (vm, name) => vm.error("Ljava/lang/NullPointerException;", `Called ${name} of nothing`);
const own = (vm, s, id) => { const found = s.cls ? vm.findVirtual(s.cls, id) : null; return found?.offset ? found : null; };
const ask = (vm, s, name, ...args) => { if (!(s instanceof JObject)) throw lost(vm, name); return vm.invoke(s, name, args); };

function drained(vm, s, method) {
  const buffer = vm.newArray("[B", 65536), out = [];
  let total = 0, empty = 0;
  while (total < MOST) {
    const count = vm.call(method, s, [buffer, 0, buffer.data.length]);
    if (count < 0) break;
    if (!count && ++empty > 100) break;
    vm.charge(20);
    out.push(unsigned(buffer).slice(0, count));
    total += count;
  }
  const whole = new Uint8Array(total);
  let at = 0;
  for (const part of out) { whole.set(part, at); at += part.length; }
  return whole;
}

export function drain(vm, s) {
  if (!s.cls || s.custom || s.kind && s.kind !== "in") return null;
  const method = own(vm, s, "read([BII)I");
  if (method) return drained(vm, s, method);
  return s.inner instanceof JObject && !s.kind ? readAll(vm, s.inner) : null;
}

const few = (vm, s, count) => {
  const method = own(vm, s, "read([BII)I"), out = [];
  if (!method) { while (out.length < count) { const one = ask(vm, s, "read"); if (one < 0) break; out.push(one); } return Uint8Array.from(out); }
  const buffer = vm.newArray("[B", Math.min(count, MOST));
  let at = 0;
  while (at < buffer.data.length) { const got = vm.call(method, s, [buffer, at, buffer.data.length - at]); if (got <= 0) break; at += got; }
  return unsigned(buffer).slice(0, at);
};
const BULK = {
  readAllBytes: (s, a, vm) => vm.bytes(readAll(vm, s)),
  readNBytes: (s, a, vm) => { const part = few(vm, s, a.length > 1 ? a[2] : a[0]); if (a.length < 2) return vm.bytes(part); unsigned(a[0]).set(part, a[1]); return part.length; },
  transferTo: (s, a, vm) => { const data = readAll(vm, s); if (a[0]?.kind === "out" || a[0]?.cls) writeTo(vm, a[0], data); else ask(vm, a[0], "write", vm.bytes(data), 0, data.length); return BigInt(data.length); },
  skip: (s, a, vm) => BigInt(few(vm, s, Math.max(0, Number(a[0]))).length),
};
export const bulk = (name, kind, before) => {
  const action = BULK[name];
  if (!action || kind && kind !== "in") return before;
  return (s, a, vm, ref) => (s?.cls && (s.custom || own(vm, s, "read([BII)I") || s.inner && !s.kind && name !== "skip") ? action(s, a, vm, ref) : before(s, a, vm, ref));
};

const letters = (vm, text) => new JArray("[C", Uint16Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)));
const READER = {
  "<init>": (s, a) => { if (a[0] instanceof JObject) s.inner = a[0]; },
  read: (s, a, vm) => {
    const method = own(vm, s, "read([CII)I");
    if (!a.length) { if (!method) return s.inner ? ask(vm, s.inner, "read") : -1; const one = letters(vm, " "); return vm.call(method, s, [one, 0, 1]) > 0 ? one.data[0] : -1; }
    if (a[0]?.kind === "cells") { const { n } = a[0], room = letters(vm, " ".repeat(Math.min(65536, n.limit - n.at))), count = method ? vm.call(method, s, [room, 0, room.data.length]) : -1; for (let i = 0; i < count; i++) ask(vm, a[0], "put", room.data[i]); return count; }
    if (!(a[0] instanceof JArray)) throw lost(vm, "read");
    if (a.length === 1 || !s.inner) return method ? vm.call(method, s, [a[0], a[1] ?? 0, a[2] ?? a[0].data.length]) : s.inner ? ask(vm, s.inner, "read", a[0], 0, a[0].data.length) : -1;
    return ask(vm, s.inner, "read", ...a);
  },
  skip: (s, a, vm) => { let done = 0; const want = Number(a[0]); if (s.inner && !own(vm, s, "read([CII)I")) return ask(vm, s.inner, "skip", a[0]); while (done < want && done < MOST) { if (ask(vm, s, "read") < 0) break; done++; } return BigInt(done); },
  ready: (s, a, vm) => (s.inner ? ask(vm, s.inner, "ready") : false), markSupported: (s, a, vm) => (s.inner ? ask(vm, s.inner, "markSupported") : false), mark: (s, a, vm) => { if (!s.inner) throw vm.error(IO("IOException"), "mark() not supported"); ask(vm, s.inner, "mark", a[0]); }, reset: (s, a, vm) => { if (!s.inner) throw vm.error(IO("IOException"), "reset() not supported"); ask(vm, s.inner, "reset"); },
  transferTo: (s, a, vm) => { let count = 0; for (let one; count < MOST && (one = ask(vm, s, "read")) >= 0; count++) ask(vm, a[0], "write", one); return BigInt(count); }, close: (s, a, vm) => { if (s.inner) ask(vm, s.inner, "close"); },
};
export function readText(vm, s) {
  if (!s.cls || s.kind || !vm.isInstance(s, IO("Reader"))) return null;
  let text = "";
  const method = own(vm, s, "read([CII)I"), room = letters(vm, " ".repeat(8192));
  while (text.length < MOST) { const count = method ? vm.call(method, s, [room, 0, room.data.length]) : ask(vm, s, "read", room, 0, room.data.length); if (!(count > 0)) break; text += String.fromCharCode(...room.data.subarray(0, count)); vm.charge(count); }
  return encode(text);
}

const INPUT = {
  read: (s, a, vm) => {
    if (!a.length) return ask(vm, s.inner, "read");
    if (!(a[0] instanceof JArray)) throw lost(vm, "read");
    const method = a.length === 1 ? own(vm, s, "read([BII)I") : null;
    return method ? vm.call(method, s, [a[0], 0, a[0].data.length]) : ask(vm, s.inner, "read", a[0], a[1] ?? 0, a[2] ?? a[0].data.length);
  },
  ...Object.fromEntries(["available", "close", "mark", "reset", "markSupported", "skip"].map((name) => [name, (s, a, vm) => ask(vm, s.inner, name, ...a)])),
  ...BULK, skip: (s, a, vm) => ask(vm, s.inner, "skip", ...a),
  skipNBytes: (s, a, vm) => { if (few(vm, s, Number(a[0])).length < Number(a[0])) throw vm.error(IO("EOFException")); },
};
const OUTPUT = {
  write: (s, a, vm) => {
    if (typeof a[0] === "number") return ask(vm, s.inner, "write", a[0]);
    if (!(a[0] instanceof JArray)) throw lost(vm, "write");
    const from = a[1] ?? 0, size = a[2] ?? a[0].data.length, many = a.length === 1 ? own(vm, s, "write([BII)V") : null, one = own(vm, s, "write(I)V");
    if (many) return vm.call(many, s, [a[0], 0, size]);
    if (!one) return ask(vm, s.inner, "write", a[0], from, size);
    for (let i = 0; i < size; i++) vm.call(one, s, [a[0].data[from + i]]);
    return undefined;
  },
  flush: (s, a, vm) => ask(vm, s.inner, "flush"), close: (s, a, vm) => { if (s.shut) return; s.shut = true; ask(vm, s, "flush"); ask(vm, s.inner, "close"); },
};

const PIPE_IN = { "<init>": (s, a, vm) => { s.kind = "in"; s.n = { data: new Uint8Array(), at: 0, pipe: true }; if (a[0]?.kind === "out") a[0].n.pipe = s; }, connect: (s, a) => { if (a[0]?.n) a[0].n.pipe = s; }, close: nothing, ...Object.fromEntries(["read", "readAllBytes", "readNBytes", "transferTo", "skip"].map((name) => [name, (s, a, vm, ref) => { const act = () => (name === "transferTo" ? BULK.transferTo : KINDS.get("in").get(name) ?? BULK[name])(s, a, vm, ref), { n } = s, is = () => n.closed || name === "read" && n.at < n.data.length; return is() ? act() : vm.wait(is, 60000, act); }])) };
const add = (s, bytes) => { const { n } = s, rest = n.data.subarray(n.at), next = new Uint8Array(rest.length + bytes.length); next.set(rest); next.set(bytes, rest.length); n.data = next; n.at = 0; };
const PIPE_OUT = { "<init>": (s, a) => { s.kind = "out"; s.n = { chunks: [], size: 0, pipe: a[0] ?? null, sink: (bytes) => { if (s.n.pipe) add(s.n.pipe, bytes); } }; }, connect: (s, a) => { s.n.pipe = a[0]; }, close: (s) => { if (s.n.pipe) s.n.pipe.n.closed = true; }, flush: nothing };

const seeds = (vm, count) => { let out = new Uint8Array(0); while (out.length < count) { vm.seeds = (vm.seeds ?? 0) + 1; const more = digest("SHA256", encode(`seed ${vm.seeds}`)), next = new Uint8Array(out.length + more.length); next.set(out); next.set(more, out.length); out = next; } return vm.bytes(out.slice(0, count)); };
const RIGHTS = ["OWNER_READ", "OWNER_WRITE", "OWNER_EXECUTE", "GROUP_READ", "GROUP_WRITE", "GROUP_EXECUTE", "OTHERS_READ", "OTHERS_WRITE", "OTHERS_EXECUTE"], PERMISSION = "Ljava/nio/file/attribute/PosixFilePermission;";

const coded = (s, data) => { const { width, line, ...options } = s.n, text = toBase64(data, options); return width ? text.match(new RegExp(`.{1,${width}}`, "g"))?.join(line) ?? "" : text; };
const U = (name) => `Ljava/util/${name};`, S = (name) => `Ljava/security/${name};`, X = (name) => `Ljavax/crypto/${name};`;
const joined = (parts) => { const out = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0)); let at = 0; for (const one of parts) { out.set(one, at); at += one.length; } return out; };
const gather = (s, target, change) => { const parts = []; s.kind = "out"; s.n = { chunks: [], size: 0, sink: (bytes) => { parts.push(bytes); } }; s.pack = { target, end: () => change(joined(parts)) }; };
const pack = (vm, s) => { if (!s.pack || s.pack.done) return; s.pack.done = true; const out = s.pack.end(); if (out?.length) writeTo(vm, s.pack.target, out); };
const packed = (start) => ({ "<init>": start, finish: (s, a, vm) => pack(vm, s), flush: nothing, close: (s, a, vm) => { pack(vm, s); if (s.pack?.target instanceof JObject) ask(vm, s.pack.target, "close"); } });
const cut = (a) => (typeof a[0] === "number" ? Uint8Array.of(a[0] & 255) : unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined));
const FILE = {
  data: (vm, s) => vm.world.phone.readFile(vm, s.n.path),
  put: (vm, s, bytes, at) => { const old = FILE.data(vm, s), next = new Uint8Array(Math.max(old.length, at + bytes.length)); vm.charge(next.length); next.set(old); next.set(bytes, at); vm.world.phone.write(vm.world.phone.path(s.n.path), next); return bytes.length; },
};
const moved = (vm, s, bytes) => { const at = s.n.append ? FILE.data(vm, s).length : s.n.at; FILE.put(vm, s, bytes, at); s.n.at = at + bytes.length; return bytes.length; };
const fill = (vm, target, part) => { if (!part.length) return target.n.limit === target.n.at ? 0 : -1; target.n.data.set(part, target.n.at); target.n.at += part.length; return part.length; };
const FILECHANNEL = {
  read: (s, a, vm) => { const at = a.length > 1 && typeof a[1] !== "object" ? Number(a[1]) : s.n.at, { n } = a[0], count = fill(vm, a[0], FILE.data(vm, s).slice(at, at + n.limit - n.at)); if (a.length < 2 && count > 0) s.n.at += count; return count; },
  write: (s, a, vm) => { const { n } = a[0], part = n.data.slice(n.at, n.limit); n.at = n.limit; return a.length > 1 ? FILE.put(vm, s, part, Number(a[1])) : moved(vm, s, part); },
  size: (s, a, vm) => BigInt(FILE.data(vm, s).length), position: (s, a) => { if (!a.length) return BigInt(s.n.at); s.n.at = Number(a[0]); return s; }, truncate: (s, a, vm) => { const old = FILE.data(vm, s), size = Number(a[0]); if (size < old.length) vm.world.phone.write(vm.world.phone.path(s.n.path), old.slice(0, size)); s.n.at = Math.min(s.n.at, size); return s; },
  transferFrom: (s, a, vm) => { const data = readAll(vm, a[0]).slice(0, Number(a[2])); FILE.put(vm, s, data, Number(a[1])); return BigInt(data.length); }, transferTo: (s, a, vm) => { const part = FILE.data(vm, s).slice(Number(a[0]), Number(a[0]) + Number(a[1])); if (a[2]?.kind === "filechannel") moved(vm, a[2], part); else writeTo(vm, a[2], part); return BigInt(part.length); },
  isOpen: (s) => !s.n.closed, close: (s) => { s.n.closed = true; }, force: nothing, lock: (s) => make("Ljava/nio/channels/FileLock;", "filelock", { channel: s }), tryLock: (s) => make("Ljava/nio/channels/FileLock;", "filelock", { channel: s }),
};
const PLAIN = new Map([["I", "int"], ["J", "long"], ["S", "short"], ["B", "byte"], ["C", "char"], ["Z", "boolean"], ["F", "float"], ["D", "double"], ["V", "void"]]);
const seenMarks = (vm, file, attributes) => { const shown = attributes?.get("RuntimeVisibleAnnotations"); return shown && file ? file.annotations(new Map([["RuntimeVisibleAnnotations", shown]])).map((one) => make(one.type, "annotation", one.values)) : []; };
const marksOf = {
  class: (vm, s) => { const cls = vm.find(s.n), own = seenMarks(vm, cls?.file, cls?.file?.attributes); for (let up = cls?.parent; up; up = up.parent) for (const one of seenMarks(vm, up.file, up.file?.attributes)) if (!own.some((had) => had.type === one.type) && vm.find(one.type)?.file?.annotations(vm.find(one.type).file.attributes).some((mark) => mark.type === "Ljava/lang/annotation/Inherited;")) { one.above = true; own.push(one); } return own; },
  method: (vm, s) => seenMarks(vm, s.n.method?.cls.file, s.n.method?.member?.attributes),
  field: (vm, s) => seenMarks(vm, s.n.cls?.file, s.n.cls?.file?.fields.find((one) => one.name === s.n.name && one.type === s.n.type)?.attributes),
};
const marking = (kind) => { const markOf = (vm, s, type) => marksOf[kind](vm, s).find((one) => one.type === type) ?? null; const all = (s, a, vm) => new JArray("[Ljava/lang/annotation/Annotation;", marksOf[kind](vm, s)); return [kind, new Map(Object.entries({ getAnnotations: all, getDeclaredAnnotations: (s, a, vm) => new JArray("[Ljava/lang/annotation/Annotation;", marksOf[kind](vm, s).filter((one) => !one.above)), getAnnotation: (s, a, vm) => markOf(vm, s, a[0]?.n), isAnnotationPresent: (s, a, vm) => Boolean(markOf(vm, s, a[0]?.n)), getDeclaredAnnotation: (s, a, vm) => marksOf[kind](vm, s).find((one) => one.type === a[0]?.n && !one.above) ?? null, getAnnotationsByType: (s, a, vm) => new JArray(`[${a[0].n}`, marksOf[kind](vm, s).filter((one) => one.type === a[0].n)) }))]; };
const SPLITTER = {
  trySplit: (s, a, vm) => { const { n } = s, half = (n.values.length - n.at) >> 1; if (!half) return null; const part = n.values.slice(n.at, n.at + half); n.at += half; return make(s.type, "splitter", { values: part, at: 0 }); },
  characteristics: () => 0x4050, hasCharacteristics: (s, a) => (0x4050 & a[0]) === a[0],
};
const NUMBER_STEPS = Object.fromEntries(["nextInt", "nextLong", "nextDouble"].map((name) => [name, (s, a, vm) => { const value = ask(vm, s, "next"); return value?.kind === "box" ? value.n : value; }]));
export const STREAM_KINDS = new Map([["splitter", new Map(Object.entries(SPLITTER))], ["iterator", new Map(Object.entries(NUMBER_STEPS))], marking("class"), ["method", new Map([...marking("method")[1], ["invoke", (s, a, vm, ref) => (a[0]?.kind === "annotation" ? wrapFor(s.n.returns ?? s.n.method?.proto.returns, ask(vm, a[0], s.n.name)) : KINDS.get("method").get("invoke")(s, a, vm, ref))], ["toString", (s) => { const dots = (type) => { let many = 0; while (type[many] === "[") many++; const one = type.slice(many); return (PLAIN.get(one) ?? one.slice(1, -1).replaceAll("/", ".")) + "[]".repeat(many); }, { access = 1, proto } = s.n.method ?? {}, words = ["public", "private", "protected", "static", "final", "synchronized"].filter((_, i) => access & (1 << i)); if (access & 0x100) words.push("native"); if (access & 0x400) words.push("abstract"); const back = s.n.name === "<init>" ? "" : `${dots(proto?.returns ?? s.n.returns ?? "V")} `; return `${words.join(" ")}${words.length ? " " : ""}${back}${dots(s.n.method?.cls.name ?? s.n.owner)}${back ? `.${s.n.name}` : ""}(${s.n.parameters.map(dots).join(",")})`; }]])], marking("field"), ["filechannel", new Map(Object.entries(FILECHANNEL))], ["filelock", new Map(Object.entries({ isValid: () => true, isShared: () => false, release: nothing, close: nothing, channel: (s) => s.n.channel }))]]);

const adler = (state, bytes) => { let a = state & 65535, b = state >>> 16; for (const one of bytes) { a = (a + one) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; };
const crc32c = (state, bytes) => { let c = ~state; for (const one of bytes) { c ^= one; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; } return ~c >>> 0; };
const sums = (start, step) => ({ "<init>": (s) => { s.kind = "sum"; s.n = start; }, update: (s, a, vm) => { const data = a[0]?.kind === "buffer" ? a[0].n.data.slice(a[0].n.at, a[0].n.limit) : cut(a); vm.charge(data.length); s.n = step(s.n, data); }, getValue: (s) => BigInt(s.n), reset: (s) => { s.n = start; } });

export function streamCalls(calls) {
  const H = new Map(), before = (type, name) => calls.get(`${IO(type)}.${name}`);
  const filtered = (type, table) => {
    const start = before(type, "<init>");
    define(H, IO(type), { "<init>": (s, a, vm, ref) => { if (s.cls && a[0] instanceof JObject && ref.owner === IO(type)) { s.inner = a[0]; return undefined; } return start?.(s, a, vm, ref); }, ...Object.fromEntries(Object.entries(table).map(([name, action]) => { const old = calls.get(`${IO(type)}.${name}`); return [name, (s, a, vm, ref) => (s.inner && !s.kind ? action(s, a, vm, ref) : (KINDS.get(s.kind)?.get(name) ?? old ?? nothing)(s, a, vm, ref))]; })) });
  };
  filtered("FilterInputStream", INPUT);
  filtered("FilterOutputStream", OUTPUT);
  define(H, [IO("Reader"), IO("FilterReader")], READER);
  define(H, IO("PipedInputStream"), PIPE_IN);
  define(H, IO("PipedOutputStream"), PIPE_OUT);
  define(H, "Ljava/security/SecureRandom;", { generateSeed: (s, a, vm) => seeds(vm, a[0]), getSeed: (s, a, vm) => seeds(vm, a[0]), getAlgorithm: () => "DRBG" });
  define(H, IO("LineNumberReader"), { getLineNumber: (s) => s.n.text.slice(0, s.n.at).split("\n").length - 1 + (s.n.line ?? 0), setLineNumber: (s, a) => { s.n.line = a[0] - (s.n.text.slice(0, s.n.at).split("\n").length - 1); } });
  define(H, U("zip/GZIPOutputStream"), packed((s, a) => gather(s, a[0], (data) => deflate("gzip", data))));
  define(H, U("zip/DeflaterOutputStream"), packed((s, a) => gather(s, a[0], (data) => deflate(a[1]?.n?.bare ? "raw" : "zlib", data))));
  define(H, U("zip/InflaterOutputStream"), packed((s, a) => gather(s, a[0], (data) => unpackAny(data, MOST) ?? data)));
  define(H, U("zip/DeflaterInputStream"), { "<init>": (s, a, vm) => { s.kind = "in"; s.n = { data: deflate("zlib", readAll(vm, a[0])), at: 0 }; } });
  define(H, X("CipherOutputStream"), packed((s, a, vm) => gather(s, a[0], (data) => { const { cipher } = s; if (!cipher) return data; const out = ask(vm, cipher, "doFinal", vm.bytes(data)); return out?.data ? unsigned(out) : data; })));
  const cipherStart = H.get(`${X("CipherOutputStream")}.<init>`);
  define(H, X("CipherOutputStream"), { "<init>": (s, a, vm, ref) => { s.cipher = a[1]; return cipherStart(s, a, vm, ref); } });
  define(H, S("DigestInputStream"), { "<init>": (s, a, vm) => { s.kind = "in"; s.n = { data: readAll(vm, a[0]).slice(), at: 0 }; s.sum = a[1]; s.on = true; }, on: (s, a) => { s.on = Boolean(a[0]); }, getMessageDigest: (s) => s.sum, setMessageDigest: (s, a) => { s.sum = a[0]; }, ...Object.fromEntries(["read", "readAllBytes", "readNBytes", "skip"].map((name) => [name, (s, a, vm, ref) => { const { n } = s, from = n.at, out = (KINDS.get("in").get(name) ?? BULK[name])(s, a, vm, ref), part = n.data.slice(from, n.at); if (s.on && s.sum && part.length && name !== "skip") ask(vm, s.sum, "update", vm.bytes(part)); return out; }])) });
  define(H, S("DigestOutputStream"), { "<init>": (s, a) => { s.kind = "out"; s.n = { target: a[0], chunks: [], size: 0 }; s.sum = a[1]; s.on = true; }, on: (s, a) => { s.on = Boolean(a[0]); }, getMessageDigest: (s) => s.sum, setMessageDigest: (s, a) => { s.sum = a[0]; }, write: (s, a, vm) => { const data = cut(a); if (s.on && s.sum) ask(vm, s.sum, "update", vm.bytes(data)); writeTo(vm, s, data); } });
  const path = (type) => `Ljava/security/cert/${type};`, held = { "<init>": (s, a) => { s.kind = "pkix"; s.n = { params: a, checkers: [], stores: [] }; } };
  define(H, [path("PKIXParameters"), path("PKIXBuilderParameters")], { ...held, addCertPathChecker: (s, a) => { s.n.checkers.push(a[0]); }, setCertPathCheckers: (s, a, vm) => { s.n.checkers = a[0] ? items(vm, a[0]) : []; }, addCertStore: nothing, setCertStores: nothing, setRevocationEnabled: nothing, isRevocationEnabled: () => true, setMaxPathLength: nothing, getMaxPathLength: () => 5, setDate: nothing, setTargetCertConstraints: nothing, setTrustAnchors: nothing });
  define(H, path("PKIXRevocationChecker"), { setOptions: nothing, setOcspResponder: nothing, init: nothing, check: nothing });
  define(H, [path("CertPathBuilder"), path("CertPathValidator")], { getInstance: (s, a, vm, ref) => make(ref.owner, "pkix", { name: a[0] }), getRevocationChecker: () => make(path("PKIXRevocationChecker"), "pkix", {}), getAlgorithm: (s) => s.n.name, getDefaultType: () => "PKIX" });
  define(H, "Ljavax/net/ssl/CertPathTrustManagerParameters;", { ...held, getParameters: (s) => s.n.params[0] });
  define(H, U("zip/Adler32"), sums(1, adler));
  define(H, U("zip/CRC32C"), sums(0, crc32c));
  define(H, X("SealedObject"), { "<init>": (s, a) => { s.kind = "sealed"; s.n = { value: a[0], name: a[1]?.n?.name }; }, getAlgorithm: (s) => s.n.name, getObject: (s) => s.n.value });
  define(H, X("spec/ChaCha20ParameterSpec"), { "<init>": (s, a) => { s.kind = "chachaspec"; s.n = { nonce: unsigned(a[0]).slice(), count: a[1] }; }, getNonce: (s, a, vm) => vm.bytes(s.n.nonce), getCounter: (s) => s.n.count });
  define(H, U("Base64$Encoder"), { wrap: (s, a) => { const out = make(IO("OutputStream"), "out", null); gather(out, a[0], (data) => encode(coded(s, data))); return out; }, encodeToString: (s, a) => coded(s, unsigned(a[0])), encode: (s, a, vm) => { const out = encode(coded(s, a[0]?.kind === "buffer" ? a[0].n.data.slice(a[0].n.at, a[0].n.limit) : unsigned(a[0]))); if (a[1]?.data) { a[1].data.set(out); return out.length; } return a[0]?.kind === "buffer" ? vm.world.call(vm, { owner: "Ljava/nio/ByteBuffer;", name: "wrap", parameters: ["[B"], returns: "Ljava/nio/ByteBuffer;" }, null, [vm.bytes(out)]) : vm.bytes(out); } });
  const mime = calls.get(`${U("Base64")}.getMimeEncoder`);
  define(H, U("Base64"), { getMimeEncoder: (s, a, vm, ref) => { const out = mime(s, a, vm, ref); if (a.length) out.n = { width: a[0] - (a[0] % 4), line: String.fromCharCode(...unsigned(a[1])) }; return out; } });
  const plainClose = calls.get(`${IO("OutputStream")}.close`);
  define(H, IO("OutputStream"), { finish: (s, a, vm) => pack(vm, s), close: (s, a, vm, ref) => { if (s.pack) { pack(vm, s); if (s.pack.target instanceof JObject) ask(vm, s.pack.target, "close"); return undefined; } return plainClose?.(s, a, vm, ref); } });
  const barrier = { "<init>": (s, a) => { s.kind = "gate"; s.n = { size: a[0], action: a[1] ?? null, count: 0, turn: 0 }; }, getParties: (s) => s.n.size, getNumberWaiting: (s) => s.n.count, isBroken: () => false, reset: (s) => { s.n.count = 0; s.n.turn++; }, await: (s, a, vm) => { const { n } = s, order = n.size - ++n.count; if (!order) { n.count = 0; n.turn++; if (n.action) vm.invoke(n.action, "run", []); return 0; } const { turn } = n; return vm.wait(() => n.turn > turn, a.length ? Number(a[0]) * (a[1]?.n ?? 1) : 60000, () => order); } };
  define(H, U("concurrent/CyclicBarrier"), barrier);
  define(H, U("Locale$Builder"), { "<init>": (s) => { s.kind = "localebuilder"; s.n = { language: "", script: "", region: "", variant: "" }; }, ...Object.fromEntries(["Language", "Script", "Region", "Variant"].map((name) => [`set${name}`, (s, a) => { s.n[name.toLowerCase()] = a[0] ?? ""; return s; }])), setLocale: (s, a) => { const [language = "", region = ""] = String(a[0]?.n ?? "").split("_"); Object.assign(s.n, { language, region }); return s; }, setLanguageTag: (s, a) => { const [language = "", region = ""] = String(a[0] ?? "").split("-"); Object.assign(s.n, { language, region }); return s; }, clear: (s) => { s.n = { language: "", script: "", region: "", variant: "" }; return s; }, build: (s) => make(U("Locale"), "locale", [s.n.language.toLowerCase(), s.n.region.toUpperCase(), s.n.variant].join("_").replace(/_+$/, "")) });
  define(H, "Ljava/time/format/DateTimeFormatter;", { formatTo: (s, a, vm) => { ask(vm, a[1], "append", ask(vm, s, "format", a[0])); } });
  define(H, "Ljava/lang/String;", { describeConstable: (s) => make(U("Optional"), "optional", s) });
  define(H, "Ljava/net/URI;", { toASCIIString: (s) => String(s.n).replace(/[\u0080-\uffff]+| /g, (text) => encodeURIComponent(text)) });
  define(H, U("Base64$Decoder"), { wrap: (s, a, vm) => inputStream(fromBase64(String.fromCharCode(...readAll(vm, a[0])))) });
  const titled = (vm, one) => (typeof one === "string" ? one : one?.kind === "title" ? one.n : show(vm, one)), mapPut = (vm, map, name, value) => KINDS.get("map").get("put")(map, [name, value], vm);
  const pairs = (vm, map) => entries(vm, map).map(([name, value]) => [titled(vm, name), show(vm, value)]), folded = (vm, map, name) => pairs(vm, map).find(([one]) => one.toLowerCase() === titled(vm, name).toLowerCase())?.[1] ?? null;
  const rows = (all) => all.map(([name, value]) => { let line = `${name}: ${value}`, out = ""; while (line.length > 72) { out += `${line.slice(0, 72)}\r\n `; line = line.slice(72); } return `${out}${line}\r\n`; }).join("");
  define(H, U("jar/Attributes$Name"), { "<init>": (s, a) => { s.kind = "title"; s.n = a[0]; }, toString: (s) => s.n, hashCode: (s, a, vm) => vm.world.hash(vm, s.n.toLowerCase()), equals: (s, a, vm) => titled(vm, a[0]).toLowerCase() === s.n.toLowerCase() });
  define(H, U("jar/Attributes"), { getValue: (s, a, vm) => folded(vm, s, a[0]), get: (s, a, vm) => folded(vm, s, a[0]), containsKey: (s, a, vm) => folded(vm, s, a[0]) !== null, put: (s, a, vm) => { mapPut(vm, s, titled(vm, a[0]), a[1]); return null; } });
  define(H, U("jar/Manifest"), { write: (s, a, vm) => { const all = pairs(vm, s.n), first = all.filter(([name]) => name === "Manifest-Version"); writeTo(vm, a[0], encode(first.length ? `${rows([...first, ...all.filter(([name]) => name !== "Manifest-Version")])}\r\n` : "\r\n")); } });
  define(H, U("jar/JarInputStream"), { "<init>": (s, a, vm) => { s.kind = "in"; const zip = vm.world.zipEntries(readAll(vm, a[0])), entries = [...zip]; if (/^META-INF\/MANIFEST\.MF$/i.test(zip[0]?.name ?? "")) zip.shift(); s.n = { data: new Uint8Array(), at: 0, zip, entries }; } });
  define(H, "Ljava/nio/channels/Channels;", { newOutputStream: (s, a, vm) => (a[0]?.kind === "filechannel" ? outputStream((bytes) => { moved(vm, a[0], bytes); }) : a[0]), newInputStream: (s, a, vm) => (a[0]?.kind === "filechannel" ? inputStream(FILE.data(vm, a[0]).slice(a[0].n.at)) : a[0]) });
  const right = (vm, name) => calls.get(`${PERMISSION}.valueOf`)?.(null, [name], vm) ?? make(PERMISSION, "enum", { name, ordinal: RIGHTS.indexOf(name) });
  define(H, "Ljava/nio/file/attribute/PosixFilePermissions;", { toString: (s, a, vm) => { const held = new Set(items(vm, a[0]).map((one) => one.n?.name)); return RIGHTS.map((name, i) => (held.has(name) ? "rwx"[i % 3] : "-")).join(""); }, fromString: (s, a, vm) => { const text = String(a[0]); if (!/^(?:[r-][w-][x-]){3}$/.test(text)) throw vm.error("Ljava/lang/IllegalArgumentException;", "Invalid mode"); const set = make("Ljava/util/LinkedHashSet;", "set", new Map()); RIGHTS.forEach((name, i) => { if (text[i] !== "-") vm.invoke(set, "add", [right(vm, name)]); }); return set; } });
  return H;
}
