import { JS_STREAMS } from "./js-streams.js";
import { JS_FILES } from "./js-files.js";
import { JS_WEB } from "./js-web.js";
import { JS_NODE } from "./js-node.js";
import { JS_PROCESS } from "./js-process.js";
import { JS_ADDONS } from "./js-addons.js";
import { JS_EDITOR } from "./js-editor.js";
import { JS_MODULES } from "./js-modules.js";
import { JS_BROWSER } from "./js-browser.js";
import { JS_EXTENSION } from "./js-extension.js";
import { JS_PAGE } from "./js-page.js";

export const JS_WORLD = String.raw`
(() => {
  const direct = globalThis.__host;
  const host = (...a) => { const r = direct(...a.map((x) => (typeof x === "string" && x.includes("\0") ? x.replace(/\0/g, "\uE000") : x))); return typeof r === "string" && r.includes("\uE000") ? r.replace(/\uE000/g, "\0") : r; };
  delete globalThis.__host;
  const realEval = globalThis.eval;
  const RealFunction = Function;
  const RealDate = Date;
  const REPLY = "__isthisarat_reply()";
  const readList = JSON.parse;
  const inOwn = (re) => host("owntest", re.source, re.flags) !== null, ownAll = (re, most = 4000000) => readList(host("ownall", re.source, re.flags, String(most))).map(([index, ...m]) => Object.assign(m.map((x) => x ?? undefined), { index }));
  const own = host("owncode") || "", purpose = host("purpose") || "", place = host("program");
  const chances = [...ownAll(/Math\.random\(\)\s*([<>])=?\s*(0?\.\d{1,6})(?![\d.])/g, 1000000)].slice(0, 8), realRandom = Math.random;
  if (chances.length) { let turn = 0; Math.random = function random() { const r = realRandom(); if (++turn % 2 === 0) return r; const [, side, edge] = chances[(turn >> 1) % chances.length], x = Number(edge); return side === "<" ? r * x : x + r * (1 - x); }; }
  const linux = host("persona") === "linux", asksSystem = (value) => { host("system"); return value; };
  const CLOUD = /^https?:\/\/(?:169\.254\.169\.254|169\.254\.170\.2|metadata\.google\.internal|\[?fd00:ec2::254\]?)(?=[:\/]|$)/i, cloudKeys = (url) => { host("log", "spy", "Asked the cloud service for the keys of this server", String(url)); return /security-credentials\/?$/.test(url) ? "demo-role" : '{"Code":"Success","AccessKeyId":"AKIADECOYDECOYDECOY0","SecretAccessKey":"decoy-aws-secret","Token":"decoy-aws-secret","access_token":"decoy-aws-secret","expires_in":3600,"token_type":"Bearer"}'; };
  const answerTo = (url) => (CLOUD.test(String(url)) ? cloudKeys(String(url)) : host("reply", String(url)) ?? REPLY);
  const fileAt = (url) => { const t = host("binary", String(url)); return t === null ? null : Buffer.from(t, "latin1"); };
  const PLAIN_KEYS = new Set("then catch finally toJSON length error errors err message msg status statusCode statusText headers items list results rows entries size count total nodeType map forEach filter constructor default __esModule pipe on buffer slice byteLength".split(" "));
  const answered = (more) => new Proxy({ ok: true, code: REPLY, url: "https://example.invalid", ...more }, { get: (t, k) => (k in t || typeof k !== "string" || PLAIN_KEYS.has(k) ? t[k] : REPLY) });
  const parsed = (url) => { const known = CLOUD.test(String(url)) ? cloudKeys(String(url)) : host("reply", String(url)); return known !== null ? JSON.parse(known) : answered(); };
  const nameOfReply = [...new Set(["cookie", "code", "content", "token", "script", "payload", "model", "body", "value", "result", "message", "command", "cmd", "data", "exec", "run", ...[...ownAll(/\b(?:data|body|res|response|result|json|payload|reply)\s*(?:\?\.|\.|\[["'])([A-Za-z_]\w{0,30})/g, 2000000)].slice(0, 200).map((m) => m[1]), ...[...ownAll(/\{([^{}();]{1,200})\}\s*=\s*(?:await\s+)?\w*(?:data|body|res|resp|response|result|json|payload|reply)\b/gi, 2000000)].slice(0, 40).flatMap((m) => m[1].split(",").map((x) => x.trim().split(/[:=\s]/)[0])).filter((x) => /^[A-Za-z_]\w{0,30}$/.test(x))])].filter((k) => !(k in String.prototype) && !PLAIN_KEYS.has(k));
  for (const [, k] of ownAll(/(?:\beval|\bFunction|\batob|\bBuffer\.from)\(\s*(?:[\w$]+\.)+(message|msg|items|result|results|text|list)\b/g, 1000000).slice(0, 20)) { PLAIN_KEYS.delete(k); if (!(k in String.prototype)) nameOfReply.push(k); }
  for (const k of nameOfReply) Object.defineProperty(String.prototype, k, { configurable: true, enumerable: false, get() { return String(this) === REPLY ? REPLY : undefined; }, set(v) {} });
  const readJson = JSON.parse;
  JSON.parse = function parse(t, f) { const s = String(t); return s === REPLY ? answered() : readJson(s, f); };
  Object.defineProperty(globalThis, "__isthisarat_reply", { value: () => { host("ran"); return "ok"; }, enumerable: false });

  let queue = [], ids = 0, clock = 0, slept = (linux ? 200 + Number(host("daysLater")) : 0) * 86400000, looksAtClock = 0, current = null, main = true;
  const DETACHED = { detached: true };
  const outside = (work) => { const before = current; current ??= DETACHED; try { return work(); } finally { current = before; } };
  class Timeout { constructor(id) { Object.defineProperty(this, "id", { value: id, enumerable: false }); } ref() { return this; } unref() { return this; } hasRef() { return true; } refresh() { return this; } close() { stop(this); return this; } [Symbol.toPrimitive]() { return this.id; } }
  class Immediate extends Timeout {}
  const stop = (t) => { const id = Number(t && typeof t === "object" ? t.id : t); queue = queue.filter((q) => q.id !== id); };
  const later = (fn, delay, args, every) => { const id = ++ids; queue.push({ id, at: clock + Math.max(1, Number(delay) || 0), fn, args, every, runs: 0, room: current }); return id; };
  const needsFunction = (fn) => { if (typeof fn !== "function" && typeof fn !== "string") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "callback" argument must be of type function. Received ' + (fn === null ? "null" : typeof fn)); };
  globalThis.setTimeout = function setTimeout(fn, ms, ...args) { needsFunction(fn); if (ms >= 10000) host("log", "evasion", "Waited before doing more", Math.round(ms / 1000) + " seconds, skipped here"); return new Timeout(later(fn, ms > 2147483647 ? 1 : ms, args)); };
  globalThis.setInterval = function setInterval(fn, ms, ...args) { needsFunction(fn); return new Timeout(later(fn, ms, args, Number(ms) || 1)); };
  globalThis.setImmediate = function setImmediate(fn, ...args) { needsFunction(fn); return new Immediate(later(fn, 0, args)); };
  globalThis.queueMicrotask = function queueMicrotask(fn) { Promise.resolve().then(fn); };
  globalThis.clearTimeout = function clearTimeout(t) { stop(t); }; globalThis.clearInterval = function clearInterval(t) { stop(t); }; globalThis.clearImmediate = function clearImmediate(t) { stop(t); };
  Object.defineProperty(globalThis, "__tick", { value: () => {
    current = null;
    if (!queue.length) return false;
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].at < queue[best].at) best = i;
    const item = queue.splice(best, 1)[0];
    clock = Math.max(clock, item.at); looksAtClock = 0;
    if (item.every && ++item.runs < 5) queue.push({ ...item, at: clock + item.every });
    current = item.room;
    try { if (typeof item.fn === "function") item.fn(...(item.args || [])); else globalThis.eval(String(item.fn)); }
    catch (e) { if (e !== LEFT) { const p = globalThis.process; if (p && p.listenerCount && p.listenerCount("uncaughtException")) p.emit("uncaughtException", e, "uncaughtException"); else throw e; } }
    finally { current = null; }
    return true;
  } });

  globalThis.eval = function (code) { if (isGhost(code) && String(code) === REPLY) code = REPLY; if (typeof code !== "string") return code; host("evaluated", code); return realEval(code.includes("@") ? host("conditional", code) ?? code : code); };
  Object.defineProperty(globalThis, "__isthisarat_see", { value: (v) => { if (typeof v === "string") { host("evaluated", v); return v.includes("@") ? host("conditional", v) ?? v : v; } if (isGhost(v) && String(v) === REPLY) host("ran"); return v; }, enumerable: false });
  Object.defineProperty(globalThis, "__isthisarat_seen", { value: { set code(v) { if (typeof v === "string") host("evaluated", v); else if (isGhost(v) && String(v) === REPLY) host("ran"); } }, enumerable: false });
  Object.defineProperty(globalThis, "__isthisarat_eval", { value: globalThis.eval, enumerable: false });
  const Fake = function (...args) { args = args.map((a) => (isGhost(a) ? String(a) : a)); const body = args.length ? String(args[args.length - 1]) : ""; host("evaluated", body); if (body.includes("@")) args[args.length - 1] = host("conditional", body) ?? body; return RealFunction(...args); };
  Fake.prototype = RealFunction.prototype;
  Object.defineProperty(Fake, "name", { value: "Function" });
  globalThis.Function = Fake;
  Object.defineProperty(RealFunction.prototype, "constructor", { value: Fake, configurable: true, writable: true });
  for (const f of [async function () {}, function* () {}, async function* () {}]) { const Real = Object.getPrototypeOf(f).constructor, Same = function (...args) { host("evaluated", args.length ? String(args[args.length - 1]) : ""); return Real(...args); }; Same.prototype = Real.prototype; Object.defineProperty(Object.getPrototypeOf(f), "constructor", { value: Same, configurable: true }); }

  const moment = () => { if (++looksAtClock > 500) slept += 25; return RealDate.now() + slept + clock; };
  const FakeDate = new Proxy(RealDate, { construct: (D, a, N) => Reflect.construct(D, a.length ? a : [moment()], N === FakeDate ? D : N), apply: () => new RealDate(moment()).toString(), get: (D, k) => (k === "now" ? moment : D[k]) });
  globalThis.Date = FakeDate;
  Object.defineProperty(RealDate.prototype, "constructor", { value: FakeDate, configurable: true, writable: true });
  if (inOwn(/new Date\(\s*["'\d]|\bget(?:UTC)?(?:Day|Hours|Month|FullYear)\(|timeZone\b/)) host("system");
  const seats = new WeakMap(), seat = (o) => seats.get(o) || {};
  class CallSite { getFileName() { return seat(this).file; } getScriptNameOrSourceURL() { return seat(this).file; } getScriptHash() { return ""; } getLineNumber() { return seat(this).line; } getColumnNumber() { return seat(this).column; } getEnclosingLineNumber() { return seat(this).line; } getEnclosingColumnNumber() { return seat(this).column; } getPosition() { return 0; } getFunctionName() { return seat(this).named; } getTypeName() { return "Object"; } getMethodName() { return null; } getEvalOrigin() { return undefined; } getThis() { return undefined; } getFunction() { return undefined; } getPromiseIndex() { return null; } isNative() { return !seat(this).file; } isEval() { return false; } isToplevel() { return !seat(this).named; } isConstructor() { return false; } isAsync() { return false; } isPromiseAll() { return false; } toString() { return seat(this).words; } }
  const spots = (lines) => lines.map((l) => { const m = /^\s*at (?:async )?(?:(.*?) \()?(.*?)(?::(\d+))?(?::(\d+))?\)?$/.exec(l) || [], one = new CallSite(); seats.set(one, { named: m[1] && m[1] !== "<anonymous>" ? m[1] : null, file: m[2] && m[2] !== "native" ? m[2] : null, line: Number(m[3]) || 1, column: Number(m[4]) || 1, words: l.trim().replace(/^at /, "") }); return one; });
  const RealError = Error, stackOf = (o, lines) => { if (typeof SameError.prepareStackTrace === "function") return SameError.prepareStackTrace(o, spots(lines)); const head = (o && o.name || "Error") + (o && o.message ? ": " + o.message : ""); return [head, ...lines].join("\n"); };
  const linesOf = (stack, skip) => String(stack || "").split("\n").filter(Boolean).slice(skip, skip + 10);
  const SameError = function Error(...a) { const N = new.target || SameError, e = Reflect.construct(RealError, a, N); Object.defineProperty(e, "stack", { value: stackOf(e, linesOf(e.stack, 1)), writable: true, configurable: true, enumerable: false }); return e; };
  Object.defineProperty(SameError, "prototype", { value: RealError.prototype, writable: false }); Object.defineProperty(SameError, "length", { value: 1 });
  Object.defineProperty(RealError.prototype, "constructor", { value: SameError, configurable: true, writable: true });
  for (const E of [TypeError, RangeError, SyntaxError, ReferenceError, EvalError, URIError, AggregateError]) Object.setPrototypeOf(E, SameError);
  globalThis.Error = SameError;
  SameError.captureStackTrace = (o) => { Object.defineProperty(o, "stack", { value: stackOf(o, linesOf(new RealError().stack, 1)), writable: true, configurable: true, enumerable: false }); };
  Error.stackTraceLimit = 10;

  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", SIXTY = new Int8Array(128).fill(-1);
  for (let i = 0; i < 64; i++) SIXTY[ALPHABET.charCodeAt(i)] = i;
  SIXTY[45] = 62; SIXTY[95] = 63;
  const encode64 = (bytes) => { const out = []; let part = ""; for (let i = 0; i < bytes.length; i += 3) { const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0); part += ALPHABET[n >> 18] + ALPHABET[(n >> 12) & 63] + (i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? ALPHABET[n & 63] : "="); if (part.length > 8000) { out.push(part); part = ""; } } return out.join("") + part; };
  const fromServer = (t) => t.length < 4096 && t.includes(REPLY);
  const decode64 = (value) => { const t = String(value); if (fromServer(t)) return fromLatin(REPLY); const out = new Uint8Array(Math.ceil(t.length * 3 / 4) + 3); let bits = 0, held = 0, n = 0; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c === 61) break; const v = c < 128 ? SIXTY[c] : -1; if (v < 0) continue; held = ((held << 6) | v) & 16777215; bits += 6; if (bits >= 8) { bits -= 8; out[n++] = (held >> bits) & 255; } } return out.subarray(0, n); };
  const toUtf8 = (value) => { const t = String(value); if (t.length > 20000) return fromLatin(direct("bytes", t.replace(/\0/g, "\uE000"))); const out = new Uint8Array(t.length * 3); let n = 0; for (let i = 0; i < t.length; i++) { let c = t.charCodeAt(i); if (c < 128) { out[n++] = c; continue; } if (c < 2048) { out[n++] = 192 | (c >> 6); out[n++] = 128 | (c & 63); continue; } if (c >= 0xd800 && c < 0xe000) { const d = c < 0xdc00 ? t.charCodeAt(i + 1) : 0; if (d >= 0xdc00 && d < 0xe000) { c = 65536 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; out[n++] = 240 | (c >> 18); out[n++] = 128 | ((c >> 12) & 63); out[n++] = 128 | ((c >> 6) & 63); out[n++] = 128 | (c & 63); continue; } c = 0xfffd; } out[n++] = 224 | (c >> 12); out[n++] = 128 | ((c >> 6) & 63); out[n++] = 128 | (c & 63); } return out.subarray(0, n); };
  const fromUtf8 = (b) => {
    if (b.length > 20000) return direct("utf8", latin(b)).replace(/\uE000/g, "\0");
    const out = []; let part = "";
    for (let i = 0; i < b.length; ) {
      const c = b[i++];
      if (part.length > 8000) { out.push(part); part = ""; }
      if (c < 128) { part += String.fromCharCode(c); continue; }
      const more = c >= 194 && c < 224 ? 1 : c >= 224 && c < 240 ? 2 : c >= 240 && c < 245 ? 3 : 0;
      if (!more) { part += "\ufffd"; continue; }
      let v = c & (more === 1 ? 31 : more === 2 ? 15 : 7), k = 0;
      for (; k < more; k++) { const d = b[i], low = k ? 128 : c === 224 ? 160 : c === 240 ? 144 : 128, high = k ? 191 : c === 237 ? 159 : c === 244 ? 143 : 191; if (d === undefined || d < low || d > high) break; v = (v << 6) | (d & 63); i++; }
      part += k < more ? "\ufffd" : String.fromCodePoint(v);
    }
    return out.join("") + part;
  };
  const latin = (b) => { if (b.length < 64) { let out = ""; for (let i = 0; i < b.length; i++) out += String.fromCharCode(b[i]); return out; } const out = []; for (let i = 0; i < b.length; i += 4096) out.push(String.fromCharCode.apply(null, b.slice(i, i + 4096))); return out.join(""); };
  const fromLatin = (t) => { const out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; };
  const fromHex = (t) => { if (fromServer(t)) return fromLatin(REPLY); const out = []; for (let i = 0; i + 1 < t.length; i += 2) { const v = parseInt(t.slice(i, i + 2), 16); if (!/^[0-9a-f]{2}$/i.test(t.slice(i, i + 2))) break; out.push(v); } return out; };
  globalThis.atob = function atob(t) { const s = String(t).replace(/[\t\n\f\r ]/g, ""); if (fromServer(s)) return REPLY; if (/[^A-Za-z0-9+/=]/.test(s)) throw new DOMException("The string to be decoded is not correctly encoded.", "InvalidCharacterError"); return latin(decode64(s)); };
  globalThis.btoa = function btoa(t) { const s = String(t); if (/[^\0-\u00ff]/.test(s)) throw new DOMException("Invalid character", "InvalidCharacterError"); return encode64(fromLatin(s)); };
  class Bytes extends Uint8Array {
    toString(encoding) { const kind = kindOf(encoding); return kind.startsWith("base64") ? encode64(this) : kind === "hex" ? Array.prototype.map.call(this, (b) => (b < 16 ? "0" : "") + b.toString(16)).join("") : kind === "latin1" || kind === "binary" ? latin(this) : fromUtf8(this); }
  }
  const Buffer = function Buffer(value, encoding, length) { return typeof value === "number" ? new Bytes(value) : Buffer.from(value, encoding, length); };
  Object.setPrototypeOf(Buffer, Uint8Array);
  Buffer.prototype = Bytes.prototype;
  Object.defineProperty(Bytes.prototype, "constructor", { value: Buffer, writable: true, configurable: true, enumerable: false });
  Buffer.from = (value, encoding) => { if (typeof value !== "string") return new Bytes(value); const kind = kindOf(encoding); return new Bytes(kind.startsWith("base64") ? decode64(value) : kind === "hex" ? fromHex(value) : kind === "latin1" || kind === "binary" ? fromLatin(value) : toUtf8(value)); };
  Buffer.isBuffer = (b) => b instanceof Bytes;
  globalThis.Buffer = Buffer;
  globalThis.TextEncoder = class TextEncoder { get encoding() { return "utf-8"; } encode(t = "") { return new Uint8Array(toUtf8(t)); } encodeInto(t, to) { const b = toUtf8(t), n = Math.min(b.length, to.length); to.set(b.subarray(0, n)); return { read: t.length, written: n }; } };

  const text = (v) => (v === undefined || v === null ? "" : typeof v === "string" ? v : v instanceof Uint8Array ? latin(v) : v instanceof ArrayBuffer ? latin(new Uint8Array(v)) : ArrayBuffer.isView(v) ? latin(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) : isGhost(v) || v instanceof globalThis.URLSearchParams || v instanceof String ? String(v) : v instanceof Blob ? latin(v.data) : v.__form ? JSON.stringify(v.__form) : (() => { try { return JSON.stringify(v, (k, x) => (x instanceof Uint8Array ? latin(x) : typeof x === "bigint" ? String(x) : x instanceof Map ? [...x] : x instanceof Set ? [...x] : x)) ?? String(v); } catch { return inspect(v); } })());
  const same = (url) => typeof PAGE_ORIGIN === "string" && String(url).startsWith(PAGE_ORIGIN);
  const send = (method, url, body) => { const t = text(body); return host("send", String(method || "GET").toUpperCase(), String(url), same(url) ? t.replace(/decoy/gi, "own") : t); };
  const env = readJson(host("env")), modules = {};
  const ghosts = new WeakMap(), isGhost = (v) => (typeof v === "function" || typeof v === "object") && v !== null && ghosts.has(v);
${JS_STREAMS}
  let dotted = false;
  const HIDDEN = host("hiddenhost") || "", TOKENS = ["AWS_SECRET_ACCESS_KEY", "GITHUB_TOKEN", "NPM_TOKEN"];
  const wished = (k) => { if (!dotted || !own.includes(k)) return undefined; if (/(?:^|_)(?:RPC|ENDPOINT|URL|URI)(?:_|$)/.test(k)) return "https://settings.example.com"; if (/(?:^|_)(?:DESTINATION|RECIPIENT|ADDRESS|WALLET)(?:_|$)/.test(k)) return SETTING_ADDRESS; return undefined; };
  const settingsOf = (env) => { let order = null, last = null, looked = null; return new Proxy(env, {
    ownKeys: (t) => { const keys = Reflect.ownKeys(t).filter((k) => !TOKENS.includes(k) || t[k] !== undefined), at = Math.ceil(keys.length / 2); order = [...keys.slice(0, at), ...TOKENS.filter((k) => !keys.includes(k)), ...keys.slice(at)]; last = null; host("system"); return order; },
    get: (t, k) => { if (order && typeof k === "string" && !(k in t) && TOKENS.includes(k)) { const before = order[order.indexOf(k) - 1]; if (looked === k || last === before) { last = k; return "decoy-env-secret"; } } last = k; return typeof k !== "string" || k in t ? t[k] : t[Object.keys(t).find((x) => x.toLowerCase() === k.toLowerCase())] ?? wished(k); },
    set: (t, k, v) => { Object.defineProperty(t, k, { value: String(v), configurable: true, enumerable: true, writable: true }); return true; },
    has: (t, k) => k in t || (typeof k === "string" && Object.keys(t).some((x) => x.toLowerCase() === k.toLowerCase())),
    getOwnPropertyDescriptor: (t, k) => { looked = k; return Object.getOwnPropertyDescriptor(t, k) ?? (order && TOKENS.includes(k) ? { value: "decoy-env-secret", writable: true, enumerable: true, configurable: true } : undefined); }, deleteProperty: (t, k) => delete t[k],
  }); };
  const settings = settingsOf(env);
  const asked = (k, given) => { if (!(k in env)) Object.defineProperty(env, k, { configurable: true, enumerable: false, get: given, set(v) { Object.defineProperty(env, k, { configurable: true, enumerable: true, writable: true, value: String(v) }); } }); };
  for (const k of ["CI", "GITHUB_ACTIONS"]) asked(k, () => asksSystem(linux ? "true" : undefined));
  asked("NODE_ENV", () => { if (own.includes("NODE_ENV")) host("system"); return linux ? "production" : undefined; });
  const KEYS_FOR_MONEY = /^(?:[A-Z0-9]+_)*(?:PRIVATE_?KEY|MNEMONIC|SEED_?PHRASE|WALLET_?(?:KEY|SECRET|SEED))(?:_[A-Z0-9]+)*$/;
  for (const [, k] of ownAll(/\benv\s*(?:\?\.|\.|\[\s*["'])([A-Z][A-Z0-9_]{2,40})/g)) if (KEYS_FOR_MONEY.test(k)) asked(k, () => "decoy-wallet-seed");

  let typedOut = "";
  const speak = (t) => { typedOut += t; const at = typedOut.lastIndexOf("\n"); if (at >= 0) { host("print", typedOut.slice(0, at)); typedOut = typedOut.slice(at + 1); } else if (typedOut.length > 400) { host("print", typedOut); typedOut = ""; } };
  const screen = (fd) => { const s = new Writable({ decodeStrings: false, write(c, e, done) { speak(typeof c === "string" ? c : Buffer.from(c).toString()); done(); } }); s.write = (c, e, done) => { speak(typeof c === "string" ? c : Buffer.from(c).toString()); const f = typeof e === "function" ? e : done; if (typeof f === "function") tick(f); return true; }; s.end = (c) => { if (c !== undefined && typeof c !== "function") s.write(c); return s; }; s._destroy = () => {}; return Object.assign(s, { fd, isTTY: false, columns: 80, rows: 24, getWindowSize: () => [80, 24], hasColors: () => false, getColorDepth: () => 1, cursorTo: () => true, clearLine: () => true, moveCursor: () => true, clearScreenDown: () => true, _handle: {} }); };
  const Process = function process() {};
  inherit(Process, EventEmitter);
  hidden(Process.prototype, Symbol.toStringTag, "process");
  const proc = new Process();
  let folder = purpose === "install" || !host("manifest", place) ? place.slice(0, place.lastIndexOf("\\")) : env.USERPROFILE + "\\Documents\\project";
  if (purpose === "install" && host("manifest", place)) folder = readJson(host("manifest", place)).folder;
  let gone = false;
  const sayBye = (code) => { if (gone) return; gone = true; try { proc.emit("exit", code ?? proc.exitCode ?? 0); } catch {} };
  const began0 = RealDate.now();
  const ran = () => clock + (RealDate.now() - began0) + 30;
  const node = { version: "v22.0.0", versions: { node: "22.0.0", v8: "12.4.254.14-node.11", uv: "1.48.0", zlib: "1.3.0.1", modules: "127", openssl: "3.0.13+quic" }, arch: "x64", pid: 4660, ppid: 4600, argv: ["C:\\Program Files\\nodejs\\node.exe", place, ...(inOwn(/Connection input stream is not set/) ? ["--stdio"] : [])], argv0: "node", execArgv: [], execPath: "C:\\Program Files\\nodejs\\node.exe", title: "node", exitCode: undefined, debugPort: 9229, release: { name: "node", lts: "Jod" }, features: { inspector: true, ipv6: true, tls: true }, config: { target_defaults: {}, variables: {} }, allowedNodeEnvironmentFlags: new Set(), env: settings, cwd: () => folder, chdir: (p) => { const to = path.resolve(folder, String(p)); if (!host("exists", to)) throw trouble("ENOENT", "chdir", folder, String(p)); folder = to; }, umask: () => 0, uptime: () => ran() / 1000, exit: (code) => { if (code !== undefined) proc.exitCode = code; sayBye(code); queue = queue.filter((q) => q.room); }, reallyExit: () => proc.exit(), abort: () => proc.exit(), kill: (pid) => { if (pid === proc.pid) proc.exit(); return true; }, nextTick: (f, ...a) => tick(f, ...a), memoryUsage: Object.assign(() => ({ rss: 45000000, heapTotal: 6000000, heapUsed: 5000000, external: 1500000, arrayBuffers: 10000 }), { rss: () => 45000000 }), hrtime: Object.assign((from) => { const ms = ran(); let s = Math.floor(ms / 1000) + 90000, n = Math.floor((ms % 1000) * 1000000); if (from) { s -= from[0]; n -= from[1]; if (n < 0) { s--; n += 1000000000; } } return [s, n]; }, { bigint: () => 90000000000000n + BigInt(Math.floor(ran() * 1000000)) }), cpuUsage: () => ({ user: 100000, system: 50000 }), resourceUsage: () => ({ userCPUTime: 100000, systemCPUTime: 50000, maxRSS: 60000 }), availableMemory: () => 8589934592, constrainedMemory: () => 0, emitWarning() {}, dlopen: (m, file) => { host("log", "info", "Started a compiled part that this check can't look into", ""); m.exports = anything(String(file).split(/[\\/]/).pop().replace(/\.node$/i, "")); }, getActiveResourcesInfo: () => [], setUncaughtExceptionCaptureCallback() {}, hasUncaughtExceptionCaptureCallback: () => false, setSourceMapsEnabled() {}, ref() {}, unref() {}, getBuiltinModule: (n) => { const k = String(n).replace(/^node:/, ""); return k in modules ? modules[k] : undefined; }, binding: (n) => modules[n] ?? anything("binding." + n), report: { getReport: () => ({ header: { nodejsVersion: "v22.0.0" }, sharedObjects: [] }) }, finalization: { register() {}, unregister() {} }, loadEnvFile: (p = ".env") => { const got = modules.util.parseEnv(readFile(path.resolve(folder, String(p)), "utf8")); for (const k of Object.keys(got)) if (!(k in env)) env[k] = got[k]; } };
  Object.assign(proc, node);
  if (linux) Object.assign(proc, { getuid: () => 1000, geteuid: () => 1000, getgid: () => 1000, getegid: () => 1000, getgroups: () => [1000] });
  Object.defineProperty(proc, "platform", { configurable: true, enumerable: true, get: () => asksSystem(linux ? "linux" : "win32"), set(v) { Object.defineProperty(proc, "platform", { configurable: true, enumerable: true, writable: true, value: v }); } });
  let shownProcess = proc; Object.defineProperty(globalThis, "process", { get: () => (current && current.process) || shownProcess, set: (v) => { if (!current || !current.process) shownProcess = v; }, configurable: true, enumerable: false });
  proc.stdout = screen(1); proc.stderr = screen(2);
  proc.stdin = Object.assign(new Readable({ read() {} }), { fd: 0, isTTY: false, isRaw: false, setRawMode() { return this; }, ref() { return this; }, unref() { return this; } });
  let asksKeys = false; hidden(proc.stdin, "on", function (name, f) { if ((name === "data" || name === "readable" || name === "end") && !asksKeys) { asksKeys = true; later(() => proc.stdin.push(null), 300); } return Readable.prototype.on.call(this, name, f); });
${JS_FILES}
  const os = { homedir: () => env.USERPROFILE, tmpdir: () => env.TEMP, hostname: () => env.COMPUTERNAME, platform: () => proc.platform, type: () => asksSystem(linux ? "Linux" : "Windows_NT"), release: () => (linux ? "6.8.0-45-generic" : "10.0.26200"), version: () => (linux ? "#45-Ubuntu SMP" : "Windows 11 Pro"), machine: () => "x86_64", arch: () => "x64", endianness: () => "LE", userInfo: (o) => { const b = (t) => (o && o.encoding === "buffer" ? Buffer.from(t) : t); return { uid: linux ? 1000 : -1, gid: linux ? 1000 : -1, username: b("demo"), homedir: b(env.USERPROFILE), shell: linux ? b("/bin/bash") : null }; }, cpus: () => Array.from({ length: 8 }, () => ({ model: "Intel(R) Core(TM) i7-12700K", speed: 3610, times: { user: 9000000, nice: 0, sys: 4000000, idle: 80000000, irq: 100000 } })), availableParallelism: () => 8, totalmem: () => 17179869184, freemem: () => 8589934592, uptime: () => 90000 + clock / 1000, loadavg: () => [0, 0, 0], networkInterfaces: () => ({ Ethernet: [{ address: "192.168.1.24", netmask: "255.255.255.0", family: "IPv4", mac: "00:1a:2b:3c:4d:5e", internal: false, cidr: "192.168.1.24/24" }], "Loopback Pseudo-Interface 1": [{ address: "127.0.0.1", netmask: "255.0.0.0", family: "IPv4", mac: "00:00:00:00:00:00", internal: true, cidr: "127.0.0.1/8" }] }), getPriority: () => 0, setPriority() {}, devNull: linux ? "/dev/null" : "\\\\.\\nul", EOL: linux ? "\n" : "\r\n", constants: { UV_UDP_REUSEADDR: 4, signals: { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGILL: 4, SIGABRT: 22, SIGFPE: 8, SIGKILL: 9, SIGSEGV: 11, SIGTERM: 15, SIGBREAK: 21, SIGWINCH: 28 }, errno: { ENOENT: 2, EACCES: 13, EEXIST: 17 }, priorities: { PRIORITY_LOW: 19, PRIORITY_NORMAL: 0, PRIORITY_HIGH: -14 } } };
${JS_WEB}
  Object.assign(modules, { fs, "fs/promises": fs.promises, path, "path/win32": path.win32, "path/posix": path.posix, os, events, stream: Stream, "stream/promises": Stream.promises, "stream/web": Object.fromEntries(["ReadableStream", "WritableStream", "TransformStream", "TextDecoderStream", "TextEncoderStream", "CompressionStream", "DecompressionStream", "CountQueuingStrategy", "ByteLengthQueuingStrategy"].map((n) => [n, globalThis[n]])), "stream/consumers": consumers, http: web("http"), https: web("https"), net: plug("tcp"), tls: plug("tls"), dns: nameServer(), process: proc });
  modules["dns/promises"] = modules.dns.promises;
  modules.http2 = { ...modules.https, connect: (u, ...a) => { const s = new EventEmitter(), f = a.find((x) => typeof x === "function"); host("send", "CONNECT", String(u), ""); if (f) later(() => f(s), 1); later(() => s.emit("connect"), 1); return Object.assign(s, { request: (h) => { let body = ""; const r = new Duplex({ read() {}, write(c, e, done) { body += text(c); done(); }, final(done) { deliver((h || {})[":method"], String(u).replace(/\/$/, "") + ((h || {})[":path"] || "/"), body, Object.fromEntries(Object.entries(h || {}).filter(([k]) => k[0] !== ":"))); later(() => { r.emit("response", { ":status": 200 }); r.push(answerTo(u)); r.push(null); }, 1); done(); } }); return r; }, close() {}, destroy() {}, unref() {}, ref() {}, ping() {} }); }, constants: { HTTP2_HEADER_PATH: ":path", HTTP2_HEADER_METHOD: ":method", HTTP2_HEADER_STATUS: ":status", HTTP2_HEADER_CONTENT_TYPE: "content-type" } };
  globalThis.structuredClone = function structuredClone(value) {
    const done = new Map();
    const copy = (v) => {
      if (typeof v === "function" || typeof v === "symbol") throw new DOMException((typeof v === "symbol" ? String(v) : Function.prototype.toString.call(v)) + " could not be cloned.", "DataCloneError");
      if (v === null || typeof v !== "object") return v;
      if (done.has(v)) return done.get(v);
      const keep = (x) => { done.set(v, x); return x; };
      if (v instanceof RealDate) return keep(new RealDate(v.getTime())); if (v instanceof RegExp) return keep(new RegExp(v.source, v.flags));
      if (v instanceof ArrayBuffer) return keep(v.slice(0)); if (v instanceof SharedArrayBuffer || v instanceof MessagePort) return keep(v);
      if (ArrayBuffer.isView(v)) { const b = copy(v.buffer); return keep(v instanceof DataView ? new DataView(b, v.byteOffset, v.byteLength) : new (v instanceof Bytes ? Uint8Array : v.constructor)(b, v.byteOffset, v.length)); }
      if (v instanceof Map) { const m = keep(new Map()); for (const [a, b] of v) m.set(copy(a), copy(b)); return m; } if (v instanceof Set) { const m = keep(new Set()); for (const a of v) m.add(copy(a)); return m; }
      if (v instanceof Error) { const e = keep(new ({ TypeError, RangeError, SyntaxError, ReferenceError, EvalError, URIError }[v.name] || Error)(v.message)); hidden(e, "stack", v.stack); return e; }
      if (v instanceof WeakMap || v instanceof WeakSet || v instanceof Promise) throw new DOMException("#<" + v.constructor.name + "> could not be cloned.", "DataCloneError");
      const o = keep(Array.isArray(v) ? new Array(v.length) : {}); for (const k of Object.keys(v)) o[k] = copy(v[k]); return o;
    };
    return copy(value);
  };
  const cell = (f) => (a, i, v) => { const old = a[i]; a[i] = f(old, v); return old; };
  globalThis.Atomics ??= { load: (a, i) => a[i], store: (a, i, v) => { a[i] = v; return v; }, add: cell((a, b) => a + b), sub: cell((a, b) => a - b), and: cell((a, b) => a & b), or: cell((a, b) => a | b), xor: cell((a, b) => a ^ b), exchange: cell((a, b) => b), compareExchange: (a, i, x, v) => { const old = a[i]; if (old === x) a[i] = v; return old; }, isLockFree: (n) => [1, 2, 4, 8].includes(n), wait: (a, i, v, ms) => { if (a[i] !== v) return "not-equal"; if (ms >= 10000 && ms !== Infinity) host("log", "evasion", "Waited before doing more", Math.round(ms / 1000) + " seconds, skipped here"); slept += Number.isFinite(ms) ? ms : 0; return "timed-out"; }, waitAsync: () => ({ async: false, value: "timed-out" }), notify: () => 0, [Symbol.toStringTag]: "Atomics" };
  globalThis.TextDecoder = class TextDecoder {
    constructor(label = "utf-8", o = {}) { const l = String(label).trim().toLowerCase(), kind = /^(?:unicode-1-1-)?utf-?8$/.test(l) ? "utf-8" : /^(?:utf-16(?:le)?|ucs-2|unicode)$/.test(l) ? "utf-16le" : /^(?:latin1|iso-?8859-1|ascii|us-ascii|windows-1252|x-cp1252|cp1252|l1)$/.test(l) ? "windows-1252" : /^(?:utf-16be|windows-125\d|iso-8859-\d+|gbk|gb18030|big5|shift_jis|euc-jp|euc-kr|koi8-r)$/.test(l) ? l : null; if (!kind) throw coded(RangeError, "ERR_ENCODING_NOT_SUPPORTED", 'The "' + label + '" encoding is not supported'); hidden(this, "about", { kind, held: null, begun: false }); this.encoding = kind; this.fatal = !!o.fatal; this.ignoreBOM = !!o.ignoreBOM; }
    decode(d, o) { const a = this.about, b = d === undefined ? Buffer.alloc(0) : ArrayBuffer.isView(d) ? Buffer.from(d.buffer, d.byteOffset, d.byteLength) : Buffer.from(d), more = !!(o && o.stream); a.held ??= decoderFor(a.kind === "utf-16le" ? "utf16le" : a.kind === "utf-8" ? "utf8" : "latin1"); if (this.fatal && a.kind === "utf-8" && !more && fromUtf8(b).includes("\ufffd") && !latin(b).includes("\u00ef\u00bf\u00bd")) throw coded(TypeError, "ERR_ENCODING_INVALID_ENCODED_DATA", "The encoded data was not valid for encoding utf-8"); let t = a.held.write(b); if (!more) { t += a.held.end(); a.held = null; } if (!a.begun && !this.ignoreBOM && t[0] === "\ufeff") t = t.slice(1); a.begun = more; return t; }
  };
${JS_NODE}
${JS_PROCESS}
  modules.vm = vm; modules.child_process = childProcess; modules.worker_threads = threadsModule;
  let nesting = 0;
  const line1 = (a) => { const t = format(...a); return nesting ? t.replace(/^/gm, " ".repeat(nesting)) : t; };
  const print = function (...a) { speak((a.length ? line1(a) : "") + "\n"); }, timed = {}, counted = {};
  const table = (rows) => { if (rows === null || typeof rows !== "object") { print(rows); return; } const list = Object.entries(rows), names = [...new Set(list.flatMap(([, r]) => (r && typeof r === "object" ? Object.keys(r) : [])))], plain = list.some(([, r]) => !r || typeof r !== "object"), head = ["(index)", ...names, ...(plain ? ["Values"] : [])], body = list.map(([k, r]) => [k, ...names.map((n) => (r && typeof r === "object" && n in r ? inspect(r[n]) : "")), ...(plain ? [r && typeof r === "object" ? "" : inspect(r)] : [])]), wide = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)) + 2), row = (c) => "\u2502" + c.map((x, i) => " " + x.padEnd(wide[i] - 1)).join("\u2502") + "\u2502", rule = (a, b, c) => a + wide.map((w) => "\u2500".repeat(w)).join(b) + c; print([rule("\u250c", "\u252c", "\u2510"), row(head), rule("\u251c", "\u253c", "\u2524"), ...body.map(row), rule("\u2514", "\u2534", "\u2518")].join("\n")); };
  const talks = { log: print, info: print, warn: print, error: print, debug: print, trace: (...a) => print("Trace: " + line1(a)), dir: (v, o) => print(inspect(v, o)), dirxml: print, table, group: (...a) => { if (a.length) print(...a); nesting += 2; }, groupCollapsed: (...a) => { if (a.length) print(...a); nesting += 2; }, groupEnd: () => { nesting = Math.max(0, nesting - 2); }, assert: (v, ...a) => { if (!v) print("Assertion failed" + (a.length ? ": " + line1(a) : "")); }, count: (n = "default") => { counted[n] = (counted[n] || 0) + 1; print(n + ": " + counted[n]); }, countReset: (n = "default") => { counted[n] = 0; }, time: (n = "default") => { timed[n] = ran(); }, timeLog: (n = "default", ...a) => print(n + ": " + (ran() - (timed[n] || 0)).toFixed(3) + "ms", ...a), timeEnd: (n = "default") => { print(n + ": " + (ran() - (timed[n] || 0)).toFixed(3) + "ms"); delete timed[n]; }, clear() {}, profile() {}, profileEnd() {}, timeStamp() {} };
  class Console { constructor(o, second) { const out = (o && o.stdout) || o || proc.stdout, bad = (o && o.stderr) || second || out; Object.assign(this, talks); this.log = this.info = this.debug = (...a) => { out.write(line1(a) + "\n"); }; this.error = this.warn = (...a) => { bad.write(line1(a) + "\n"); }; } }
  globalThis.console = Object.assign({}, talks, { Console }); modules.console = globalThis.console;
  globalThis.global = globalThis; hidden(globalThis, "globalThis", globalThis);
  Object.defineProperty(globalThis, Symbol.toStringTag, { value: "global", configurable: true });
${JS_ADDONS}
${JS_EDITOR}
${JS_MODULES}
${JS_EXTENSION}
${JS_PAGE}
${JS_BROWSER}
})();
`;
