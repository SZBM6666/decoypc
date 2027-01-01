export const JS_NODE = String.raw`
  const unq = (x) => { try { return decodeURIComponent(x.replace(/\+/g, " ")); } catch { return x; } }, enq = (x) => encodeURIComponent(x).replace(/%20/g, "+").replace(/[!'()~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  class Params {
    constructor(o, changed) { this.list = []; Object.defineProperty(this, "list", { enumerable: false }); Object.defineProperty(this, "changed", { value: changed, enumerable: false, writable: true }); if (typeof o === "string") this.read(o); else if (o && typeof o[Symbol.iterator] === "function") for (const [k, v] of o) this.list.push([String(k), String(v)]); else for (const k of Object.keys(o || {})) this.list.push([k, String(o[k])]); }
    read(t) { this.list.length = 0; for (const part of t.replace(/^\?/, "").split("&").filter(Boolean)) { const i = part.indexOf("="); this.list.push(i < 0 ? [unq(part), ""] : [unq(part.slice(0, i)), unq(part.slice(i + 1))]); } }
    done() { if (this.changed) this.changed(this.toString()); }
    append(k, v) { this.list.push([String(k), String(v)]); this.done(); }
    set(k, v) { const at = this.list.findIndex((e) => e[0] === String(k)); if (at < 0) this.list.push([String(k), String(v)]); else { this.list[at][1] = String(v); for (let i = this.list.length - 1; i > at; i--) if (this.list[i][0] === String(k)) this.list.splice(i, 1); } this.done(); }
    delete(k) { for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i][0] === String(k)) this.list.splice(i, 1); this.done(); }
    get(k) { const e = this.list.find((x) => x[0] === String(k)); return e ? e[1] : null; }
    getAll(k) { return this.list.filter((x) => x[0] === String(k)).map((x) => x[1]); }
    has(k) { return this.list.some((x) => x[0] === String(k)); }
    sort() { this.list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); this.done(); }
    forEach(f) { for (const [k, v] of this.list) f(v, k, this); }
    keys() { return this.list.map((e) => e[0])[Symbol.iterator](); } values() { return this.list.map((e) => e[1])[Symbol.iterator](); } entries() { return this.list.map((e) => [...e])[Symbol.iterator](); }
    [Symbol.iterator]() { return this.entries(); }
    get size() { return this.list.length; }
    toString() { return this.list.map(([k, v]) => enq(k) + "=" + enq(v)).join("&"); }
  }
  globalThis.URLSearchParams = Params;
  const PORTS = { "http:": "80", "https:": "443", "ws:": "80", "wss:": "443", "ftp:": "21" };
  const splitUrl = (t) => /^([a-z][a-z0-9+.-]*:)(?:\/\/(?:([^:@/?#]*)(?::([^@/?#]*))?@)?(\[[^\]]*\]|[^:/?#]*)(?::(\d*))?)?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(t);
  class Url {
    constructor(value, base) {
      let t = String(value).trim(), m = splitUrl(t);
      if (!m && base !== undefined) { const b = new Url(String(base)), root = b.protocol + (b.host || b.protocol === "file:" || b.pathname[0] === "/" ? "//" + b.host : ""); t = /^\/\//.test(t) ? b.protocol + t : /^[?#]/.test(t) ? root + b.pathname + (t[0] === "#" ? b.search : "") + t : root + (t[0] === "/" ? "" : b.pathname.replace(/[^/]*$/, "")) + t; m = splitUrl(t); }
      if (!m || (PORTS[m[1].toLowerCase()] && !m[4])) { const e = new TypeError("Invalid URL"); e.code = "ERR_INVALID_URL"; e.input = String(value); throw e; }
      const web = m[1].toLowerCase() in PORTS || /^file:$/i.test(m[1]);
      const tidy = (p) => { const out = []; for (const x of p.split("/")) { if (x === "..") { if (out.length > 1) out.pop(); } else if (x !== ".") out.push(x); } return out.join("/") || "/"; };
      const keep = { protocol: m[1].toLowerCase(), username: m[2] || "", password: m[3] || "", hostname: (m[4] || "").toLowerCase(), port: m[5] && m[5] !== PORTS[m[1].toLowerCase()] ? m[5] : "", pathname: web ? encodeURI(tidy(m[6] || "/")).replace(/%25/g, "%") : m[4] && m[6] ? tidy(m[6]) : m[6], search: m[7] && m[7] !== "?" ? m[7].replace(/ /g, "%20") : "", hash: m[8] && m[8] !== "#" ? m[8] : "" };
      Object.defineProperty(this, "keep", { value: keep, enumerable: false });
      Object.defineProperty(this, "searchParams", { value: new Params(keep.search, (q) => { keep.search = q ? "?" + q : ""; }), enumerable: true });
    }
    get host() { return this.keep.hostname + (this.keep.port ? ":" + this.keep.port : ""); } set host(v) { const [h, p = ""] = String(v).split(":"); this.keep.hostname = h; this.keep.port = p; }
    get origin() { return this.keep.protocol in PORTS ? this.keep.protocol + "//" + this.host : "null"; }
    get href() { const k = this.keep, login = k.username ? k.username + (k.password ? ":" + k.password : "") + "@" : ""; return k.protocol + (k.hostname || k.protocol === "file:" ? "//" + login + this.host : "") + k.pathname + k.search + k.hash; }
    set href(v) { const u = new Url(v); Object.assign(this.keep, u.keep); this.searchParams.read(this.keep.search); }
    toString() { return this.href; } toJSON() { return this.href; }
    static canParse(v, b) { try { new Url(v, b); return true; } catch { return false; } }
    static parse(v, b) { try { return new Url(v, b); } catch { return null; } }
    static createObjectURL(b) { const at = "blob:nodedata:" + (blobs.size + 1); blobs.set(at, b); return at; } static revokeObjectURL() {}
  }
  for (const k of ["protocol", "username", "password", "hostname", "port", "pathname", "search", "hash"]) Object.defineProperty(Url.prototype, k, { enumerable: true, configurable: true, get() { return this.keep[k]; }, set(v) { v = String(v); if (k === "search") { this.keep.search = v && v !== "?" ? (v[0] === "?" ? v : "?" + v) : ""; this.searchParams.read(this.keep.search); } else this.keep[k] = k === "hash" ? (v ? (v[0] === "#" ? v : "#" + v) : "") : k === "pathname" ? (v[0] === "/" ? v : "/" + v) : v; } });
  Object.defineProperty(Url, "name", { value: "URL" }); Object.defineProperty(Params, "name", { value: "URLSearchParams" });
  globalThis.URL = Url;
  const toFileUrl = (p) => new Url("file:///" + encodeURI(path.resolve(String(p)).replace(/\\/g, "/")).replace(/[?#]/g, encodeURIComponent));

  const plainText = Buffer.prototype.toString;
  const wide = (t) => { const out = []; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); out.push(c & 255, c >> 8); } return out; };
  const plainFrom = Buffer.from;
  Buffer.from = (value, encoding, length) => {
    if (typeof value === "string") { const kind = kindOf(encoding); if (/^(?:utf-?16le|ucs-?2)$/.test(kind)) return new Bytes(wide(value)); if (kind === "ascii") return plainFrom(value, "latin1"); return plainFrom(value, encoding); }
    if (value instanceof ArrayBuffer || value instanceof SharedArrayBuffer) return new Bytes(value, encoding || 0, length === undefined ? undefined : length);
    if (value && value.type === "Buffer" && Array.isArray(value.data)) return new Bytes(value.data);
    if (value === undefined || value === null || typeof value === "number" || typeof value === "boolean") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", "The first argument must be of type string or an instance of Buffer, ArrayBuffer, or Array or an Array-like Object. Received " + (value === undefined ? "undefined" : value === null ? "null" : "type " + typeof value + " (" + value + ")"));
    if (value instanceof String) return Buffer.from(String(value), encoding);
    return new Bytes(value);
  };
  Buffer.of = (...a) => new Bytes(a);
  Buffer.alloc = (n, fill, encoding) => { const b = new Bytes(Number(n) || 0); if (fill !== undefined) b.fill(fill, 0, b.length, encoding); return b; };
  Buffer.allocUnsafe = Buffer.allocUnsafeSlow = (n) => Buffer.alloc(n);
  Buffer.byteLength = (v, encoding) => (typeof v === "string" ? Buffer.from(v, encoding).length : v.byteLength);
  Buffer.isEncoding = (e) => /^(?:utf-?8|utf-?16le|ucs-?2|latin1|binary|ascii|hex|base64(?:url)?)$/i.test(String(e));
  Buffer.compare = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return Math.sign(a.length - b.length); };
  Buffer.concat = (list, total) => { const size = list.reduce((n, b) => n + b.length, 0), out = new Bytes(total === undefined ? size : total); let at = 0; for (const b of list) { if (at >= out.length) break; out.set(b.length > out.length - at ? b.subarray(0, out.length - at) : b, at); at += b.length; } return out; };
  Buffer.copyBytesFrom = (v) => new Bytes(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
  Buffer.poolSize = 8192;
  const numbers = { UInt8: [1, "Uint8"], Int8: [1, "Int8"], UInt16: [2, "Uint16"], Int16: [2, "Int16"], UInt32: [4, "Uint32"], Int32: [4, "Int32"], Float: [4, "Float32"], Double: [8, "Float64"], BigInt64: [8, "BigInt64"], BigUInt64: [8, "BigUint64"] };
  const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength), more = {};
  const within = (b, at, size) => { if (at + size > b.length || at < 0) throw coded(RangeError, "ERR_OUT_OF_RANGE", 'The value of "offset" is out of range. It must be >= 0 and <= ' + (b.length - size) + ". Received " + at); };
  for (const [name, [size, type]] of Object.entries(numbers)) for (const end of size === 1 ? [""] : ["LE", "BE"]) {
    more["read" + name + end] = function (at = 0) { within(this, at, size); return viewOf(this)["get" + type](at, end !== "BE"); };
    more["write" + name + end] = function (v, at = 0) { within(this, at, size); viewOf(this)["set" + type](at, v, end !== "BE"); return at + size; };
  }
  for (const end of ["LE", "BE"]) {
    more["readUInt" + end] = function (at, n) { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + this[end === "BE" ? at + i : at + n - 1 - i]; return v; };
    more["readInt" + end] = function (at, n) { const v = this["readUInt" + end](at, n), top = 2 ** (8 * n); return v >= top / 2 ? v - top : v; };
    more["writeUInt" + end] = more["writeInt" + end] = function (v, at, n) { if (v < 0) v += 2 ** (8 * n); for (let i = 0; i < n; i++) { this[end === "BE" ? at + n - 1 - i : at + i] = v % 256; v = Math.floor(v / 256); } return at + n; };
  }
  for (const k of Object.keys(more)) if (/UInt/.test(k)) more[k.replace("UInt", "Uint")] = more[k];
  const swaps = (n) => function () { for (let i = 0; i + n - 1 < this.length; i += n) this.subarray(i, i + n).reverse(); return this; };
  Object.assign(more, {
    toString(encoding, from = 0, to = this.length) { const part = from > 0 || to < this.length ? this.subarray(Math.max(0, from), Math.max(0, to)) : this, kind = kindOf(encoding); if (/^(?:utf-?16le|ucs-?2)$/.test(kind)) { let t = ""; for (let i = 0; i + 1 < part.length; i += 2) t += String.fromCharCode(part[i] | (part[i + 1] << 8)); return t; } const t = plainText.call(part, kind === "ascii" ? "latin1" : encoding); return kind === "base64url" ? t.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : t; },
    toLocaleString(e, a, b) { return this.toString(e, a, b); },
    write(t, at = 0, n, encoding) { if (typeof at === "string") { encoding = at; at = 0; n = undefined; } else if (typeof n === "string") { encoding = n; n = undefined; } const b = Buffer.from(String(t), encoding), size = Math.min(b.length, n === undefined ? Infinity : n, this.length - at); this.set(b.subarray(0, size), at); return size; },
    copy(to, at = 0, from = 0, end = this.length) { const part = this.subarray(from, Math.min(end, from + to.length - at)); to.set(part, at); return part.length; },
    slice(a, b) { return this.subarray(a, b); },
    equals(o) { return Buffer.compare(this, o) === 0; },
    compare(o, a = 0, b = o.length, c = 0, d = this.length) { return Buffer.compare(this.subarray(c, d), o.subarray(a, b)); },
    toJSON() { return { type: "Buffer", data: [...this] }; },
    inspect() { return "<Buffer" + [...this.subarray(0, 50)].map((b) => " " + b.toString(16).padStart(2, "0")).join("") + (this.length > 50 ? " ... " + (this.length - 50) + " more bytes" : "") + ">"; },
    swap16: swaps(2), swap32: swaps(4), swap64: swaps(8),
    fill(v, a = 0, b = this.length, encoding) { if (typeof v === "number" || !v) return Uint8Array.prototype.fill.call(this, Number(v) || 0, a, b); const d = Buffer.from(v, typeof a === "string" ? a : encoding); if (typeof a !== "number") { a = 0; b = this.length; } for (let i = a; i < b && d.length; i++) this[i] = d[(i - a) % d.length]; return this; },
    indexOf(v, at = 0, encoding) { if (typeof at === "string") { encoding = at; at = 0; } if (typeof v === "number") return Uint8Array.prototype.indexOf.call(this, v, at); return latin(this).indexOf(latin(Buffer.from(v, encoding)), at); },
    lastIndexOf(v) { return typeof v === "number" ? Uint8Array.prototype.lastIndexOf.call(this, v) : latin(this).lastIndexOf(latin(Buffer.from(v))); },
    includes(v, at = 0, encoding) { return this.indexOf(v, at, encoding) >= 0; },
  });
  for (const [k, e] of [["utf8", "utf8"], ["latin1", "latin1"], ["ascii", "latin1"], ["hex", "hex"], ["base64", "base64"], ["base64url", "base64url"], ["ucs2", "ucs2"]]) { more[k + "Slice"] = function (a, b) { return this.toString(e, a, b); }; more[k + "Write"] = function (t, a, n) { return this.write(t, a, n, e); }; }
  for (const k of Object.keys(more)) Object.defineProperty(Buffer.prototype, k, { value: more[k], writable: true, configurable: true, enumerable: false });
  Object.defineProperty(Buffer.prototype, "parent", { configurable: true, get() { return this.buffer; } }); Object.defineProperty(Buffer.prototype, "offset", { configurable: true, get() { return this.byteOffset; } });
  const badText = (b) => b.toString().includes("\ufffd") && !latin(b).includes("\u00ef\u00bf\u00bd");
  modules.buffer = { Buffer, SlowBuffer: Buffer, Blob, File, atob: globalThis.atob, btoa: globalThis.btoa, isUtf8: (b) => !badText(Buffer.from(b)), isAscii: (b) => b.every((x) => x < 128), transcode: (b, from, to) => Buffer.from(Buffer.from(b).toString(from), to), resolveObjectURL: (u) => blobs.get(u), kMaxLength: 9007199254740991, kStringMaxLength: 536870888, constants: { MAX_LENGTH: 9007199254740991, MAX_STRING_LENGTH: 536870888 }, INSPECT_MAX_BYTES: 50 };

  const tagged = (v) => Object.prototype.toString.call(v).slice(8, -1);
  const quote = (t) => { const q = !t.includes("'") ? "'" : !t.includes('"') ? '"' : "'"; return q + t.replace(/[\\\n\r\t]/g, (c) => ({ "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t" })[c]).replace(q === "'" ? /'/g : /$^/g, "\\'") + q; };
  const inspectMark = Symbol.for("nodejs.util.inspect.custom");
  const inspect = (value, o, ...older) => {
    if (typeof o !== "object" || o === null) o = { showHidden: o, depth: older[0] ?? 2 };
    const most = o.depth === null ? 60 : o.depth ?? 2, seen = [], wideAs = o.breakLength ?? 80, compact = o.compact ?? 3;
    let budget = 20000;
    const one = (v, depth, indent) => {
      if (--budget < 0) return "...";
      if (typeof v === "string") return depth || o.quoteTop !== false ? quote(v) : v;
      if (typeof v === "bigint") return v + "n";
      if (Object.is(v, -0)) return "-0";
      if (v === null || (typeof v !== "object" && typeof v !== "function")) return String(v);
      if (seen.includes(v)) return "[Circular *1]";
      if (typeof v !== "function" && typeof v[inspectMark] === "function" && o.customInspect !== false) { const r = v[inspectMark](most - depth, { ...o, stylize: (t) => t }, inspect); return typeof r === "string" ? r : one(r, depth, indent); }
      if (v instanceof Bytes) return v.inspect();
      const isList = Array.isArray(v), typedList = ArrayBuffer.isView(v) && !(v instanceof DataView);
      let keys = typeof v === "function" ? Object.keys(v) : isList || typedList ? Object.keys(v).filter((k) => !/^\d+$/.test(k)) : Object.keys(v);
      if (typeof v === "function") { if (isGhost(v)) return "{}"; const cls = /^class\b/.test(Function.prototype.toString.call(v)), label = cls ? "[class " + (v.name || "(anonymous)") + (Object.getPrototypeOf(v).name ? " extends " + Object.getPrototypeOf(v).name : "") + "]" : "[" + (tagged(v)) + (v.name ? ": " + v.name : " (anonymous)") + "]"; if (!keys.length || depth > most) return label; return label + " { " + keys.slice(0, 40).map((k) => k + ": " + one(v[k], depth + 1, indent + 2)).join(", ") + " }"; }
      if (v instanceof RegExp || v instanceof String || v instanceof Number || v instanceof Boolean) return v instanceof RegExp ? String(v) : "[" + tagged(v) + ": " + one(v.valueOf(), 1, 0) + "]";
      if (v instanceof Date) return isNaN(v) ? "Invalid Date" : v.toISOString();
      if (v instanceof Error) { const head = String(v.stack || "").includes(v.message) && v.stack ? "" : (v.name || "Error") + (v.message ? ": " + v.message : "") + "\n"; const body = (head + (v.stack || "")).replace(/\n+$/, ""); if (!keys.length || depth > most) return depth ? "[" + body + "]" : body; seen.push(v); const r = body + " {\n" + keys.map((k) => " ".repeat(indent + 2) + k + ": " + one(v[k], depth + 1, indent + 2)).join(",\n") + "\n" + " ".repeat(indent) + "}"; seen.pop(); return r; }
      const proto = Object.getPrototypeOf(v), maker = proto === null ? "[Object: null prototype]" : (proto.constructor && proto.constructor.name) || "Object";
      if (v instanceof Promise) return "Promise { <pending> }";
      if (v instanceof WeakMap || v instanceof WeakSet) return maker + " { <items unknown> }";
      if (depth > most) return isList ? "[Array]" : "[" + maker + "]";
      seen.push(v);
      let parts = [], open = "{", close = "}", before = "";
      if (isList || typedList) { open = "["; close = "]"; before = isList && maker === "Array" ? "" : maker + "(" + v.length + ") "; const max = o.maxArrayLength === null ? Infinity : o.maxArrayLength ?? 100; parts = [...Array.prototype.slice.call(v, 0, Math.min(v.length, max))].map((x) => one(x, depth + 1, indent + 2)); if (v.length > max) parts.push("... " + (v.length - max) + " more item" + (v.length - max > 1 ? "s" : "")); }
      else if (v instanceof Map) { before = maker + "(" + v.size + ") "; parts = [...v].slice(0, 100).map(([a, b]) => one(a, depth + 1, indent + 2) + " => " + one(b, depth + 1, indent + 2)); }
      else if (v instanceof Set) { before = maker + "(" + v.size + ") "; parts = [...v].slice(0, 100).map((a) => one(a, depth + 1, indent + 2)); }
      else if (maker !== "Object") before = maker + " ";
      if (!isList && typeof v[Symbol.toStringTag] === "string" && v[Symbol.toStringTag] !== maker) before = (before || "Object ") + "[" + v[Symbol.toStringTag] + "] ";
      for (const k of [...keys.slice(0, 400), ...Object.getOwnPropertySymbols(v).filter((x) => Object.prototype.propertyIsEnumerable.call(v, x))]) { const d = Object.getOwnPropertyDescriptor(v, k) || { value: undefined }; parts.push((typeof k === "symbol" ? "[" + String(k) + "]" : /^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k)) + ": " + (d.get ? (d.set ? "[Getter/Setter]" : "[Getter]") : d.set ? "[Setter]" : one(d.value, depth + 1, indent + 2))); }
      seen.pop();
      if (!parts.length) return before + open + close;
      const flatLine = before + open + " " + parts.join(", ") + " " + close;
      if (compact !== false && !flatLine.includes("\n") && flatLine.length + indent <= Math.min(wideAs, 76) && (parts.length <= 6 || isList)) return flatLine;
      const pad = " ".repeat(indent + 2);
      if (isList && parts.length > 6 && parts.every((x) => x.length <= 12)) { const rows = []; const each = Math.max(1, Math.floor(70 / (Math.max(...parts.map((x) => x.length)) + 2))); for (let i = 0; i < parts.length; i += each) rows.push(parts.slice(i, i + each).join(", ")); return before + open + "\n" + rows.map((r) => pad + r).join(",\n") + "\n" + " ".repeat(indent) + close; }
      return before + open + "\n" + parts.map((x) => pad + x).join(",\n") + "\n" + " ".repeat(indent) + close;
    };
    return one(value, 0, 0);
  };
  Object.assign(inspect, { custom: inspectMark, defaultOptions: { depth: 2 }, colors: {}, styles: {} });
  const format = (f, ...a) => {
    if (typeof f !== "string") return [f, ...a].map((v) => (typeof v === "string" ? v : inspect(v))).join(" ");
    const t = !a.length ? f : f.replace(/%([sdifjoOc%])/g, (w, k) => { if (k === "%") return "%"; if (!a.length) return w; const v = a.shift(); if (k === "c") return ""; if (k === "s") return typeof v === "string" ? v : typeof v === "object" && v !== null || typeof v === "function" ? (typeof v === "object" && Object.prototype.hasOwnProperty.call(v, "toString") ? String(v) : inspect(v, { depth: 0 })) : typeof v === "bigint" ? v + "n" : String(v); if (k === "d") return typeof v === "object" ? "NaN" : typeof v === "bigint" ? v + "n" : String(Number(v)); if (k === "i") return typeof v === "object" ? "NaN" : String(parseInt(v, 10)); if (k === "f") return String(parseFloat(v)); if (k === "j") { try { return JSON.stringify(v); } catch { return "[Circular]"; } } return inspect(v, { depth: 4 }); });
    return t + a.map((v) => " " + (typeof v === "string" ? v : inspect(v))).join("");
  };
  const sameThing = (a, b, loose, depth = 0) => {
    if (Object.is(a, b) || (loose && a == b)) return true;
    if (depth > 60 || !a || !b || typeof a !== "object" || typeof b !== "object") return false;
    if (!loose && Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (a instanceof Date) return b instanceof Date && a.getTime() === b.getTime();
    if (a instanceof RegExp) return String(a) === String(b);
    if (a instanceof Error && (a.message !== b.message || a.name !== b.name)) return false;
    if (a instanceof Map) return b instanceof Map && a.size === b.size && [...a].every(([k, v]) => b.has(k) && sameThing(v, b.get(k), loose, depth + 1));
    if (a instanceof Set) return b instanceof Set && a.size === b.size && [...a].every((v) => b.has(v) || [...b].some((x) => sameThing(v, x, loose, depth + 1)));
    const x = Object.keys(a), y = Object.keys(b);
    return x.length === y.length && x.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameThing(a[k], b[k], loose, depth + 1));
  };
  const typedAs = Object.fromEntries(["Uint8Array", "Uint8ClampedArray", "Uint16Array", "Uint32Array", "Int8Array", "Int16Array", "Int32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array"].map((n) => ["is" + n, (v) => v instanceof globalThis[n]]));
  const kinds = { ...typedAs, isPromise: (v) => v instanceof Promise, isDate: (v) => v instanceof Date, isRegExp: (v) => v instanceof RegExp, isMap: (v) => v instanceof Map, isSet: (v) => v instanceof Set, isWeakMap: (v) => v instanceof WeakMap, isWeakSet: (v) => v instanceof WeakSet, isNativeError: (v) => v instanceof Error, isTypedArray: (v) => ArrayBuffer.isView(v) && !(v instanceof DataView), isArrayBufferView: (v) => ArrayBuffer.isView(v), isDataView: (v) => v instanceof DataView, isArrayBuffer: (v) => v instanceof ArrayBuffer, isSharedArrayBuffer: (v) => v instanceof SharedArrayBuffer, isAnyArrayBuffer: (v) => v instanceof ArrayBuffer || v instanceof SharedArrayBuffer, isAsyncFunction: (v) => tagged(v) === "AsyncFunction", isGeneratorFunction: (v) => /GeneratorFunction$/.test(tagged(v)), isGeneratorObject: (v) => tagged(v) === "Generator", isArgumentsObject: (v) => tagged(v) === "Arguments", isMapIterator: (v) => tagged(v) === "Map Iterator", isSetIterator: (v) => tagged(v) === "Set Iterator", isProxy: () => false, isExternal: () => false, isModuleNamespaceObject: (v) => tagged(v) === "Module", isBoxedPrimitive: (v) => v !== null && typeof v === "object" && /^(?:String|Number|Boolean|Symbol|BigInt)$/.test(tagged(v)), isStringObject: (v) => v instanceof String, isNumberObject: (v) => v instanceof Number, isBooleanObject: (v) => v instanceof Boolean, isSymbolObject: (v) => typeof v === "object" && tagged(v) === "Symbol", isBigIntObject: (v) => typeof v === "object" && tagged(v) === "BigInt", isKeyObject: (v) => v instanceof KeyObject, isCryptoKey: (v) => v instanceof CryptoKey };
  const promiseMark = Symbol.for("nodejs.util.promisify.custom");
  const promisify = (f) => { if (typeof f !== "function") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "original" argument must be of type function. Received ' + (f === undefined ? "undefined" : typeof f)); if (typeof f[promiseMark] === "function") return f[promiseMark]; const g = function (...a) { return new Promise((ok, no) => { f.call(this, ...a, (e, ...r) => (e ? no(e) : ok(f === fs.read ? { bytesRead: r[0], buffer: r[1] } : f === fs.exists ? e : r[0]))); }); }; return Object.setPrototypeOf(g, Object.getPrototypeOf(f)); };
  promisify.custom = promiseMark;
  fs.exists[promiseMark] = async (p) => files.existsSync(p);
  const parseArgs = ({ args = globalThis.process.argv.slice(2), options = {}, allowPositionals = true, strict = true } = {}) => { const values = Object.create(null), positionals = [], put1 = (k, v) => { if (options[k] && options[k].multiple) (values[k] ||= []).push(v); else values[k] = v; }; for (let i = 0; i < args.length; i++) { const a = String(args[i]); if (a === "--") { positionals.push(...args.slice(i + 1)); break; } const long = /^--([^=]+)(?:=([\s\S]*))?$/.exec(a), short = /^-([^-])([\s\S]*)$/.exec(a); if (!long && !short) { positionals.push(a); continue; } const key = long ? long[1] : (Object.entries(options).find(([, o]) => o.short === short[1]) || [short[1]])[0], given = long ? long[2] : short[2] || undefined; if (options[key] && options[key].type === "string") put1(key, given ?? args[++i]); else put1(key, given === undefined || !long ? true : given); } for (const [k, o] of Object.entries(options)) if (!(k in values) && o.default !== undefined) values[k] = o.default; return { values, positionals }; };
  const parseEnv = (t) => { const out = {}; for (const m of String(t).matchAll(/^\s*(?:export\s+)?([\w.-]+)\s*[=:]\s*("(?:\\.|[^"\\])*"|'[^']*'|[^\r\n#]*)/gm)) { let v = m[2].trim(); if (/^"/.test(v)) v = v.slice(1, -1).replace(/\\n/g, "\n"); else if (/^'/.test(v)) v = v.slice(1, -1); out[m[1]] = v; } return out; };
  modules.util = { promisify, inspect, format, formatWithOptions: (o, ...a) => format(...a), types: kinds, isDeepStrictEqual: (a, b) => sameThing(a, b), inherits: (a, b) => { Object.defineProperty(a, "super_", { value: b, writable: true, configurable: true }); Object.setPrototypeOf(a.prototype, b.prototype); }, deprecate: (f) => f, isArray: Array.isArray, isString: (v) => typeof v === "string", isObject: (v) => v !== null && typeof v === "object", isFunction: (v) => typeof v === "function", isUndefined: (v) => v === undefined, isNull: (v) => v === null, isBuffer: (v) => Buffer.isBuffer(v), isRegExp: kinds.isRegExp, isDate: kinds.isDate, isError: (v) => v instanceof Error, TextEncoder: globalThis.TextEncoder, TextDecoder: globalThis.TextDecoder, callbackify: (f) => (...a) => { const d = a.pop(); f(...a).then((r) => tick(d, null, r), (e) => tick(d, e || new Error("rejected"))); }, debuglog: () => Object.assign(() => {}, { enabled: false }), debug: () => Object.assign(() => {}, { enabled: false }), stripVTControlCharacters: (t) => String(t).replace(/[\u001b\u009b][[()#;?]*(?:\d{1,4}(?:;\d{0,4})*)?[0-9A-ORZcf-nqry=><]/g, ""), styleText: (s, t) => String(t), toUSVString: String, getSystemErrorName: (n) => (Object.entries(TROUBLE).find(([, v]) => v[0] === n) || ["E" + n])[0], getSystemErrorMap: () => new Map(Object.entries(TROUBLE).map(([k, v]) => [v[0], [k, v[1]]])), getCallSites: () => [], parseArgs, parseEnv, aborted: (s) => new Promise((ok) => s.addEventListener("abort", () => ok())), transferableAbortController: () => new AbortController(), transferableAbortSignal: (s) => s, MIMEType: class { constructor(t) { [this.type, this.subtype] = String(t).split(/[\/;]/); this.essence = this.type + "/" + this.subtype; this.params = new Map(); } toString() { return this.essence; } } };
  modules["util/types"] = kinds;
  modules.sys = modules.util;
  class AssertionError extends Error { constructor(o = {}) { super(o.message || inspect(o.actual) + " " + (o.operator || "==") + " " + inspect(o.expected)); hidden(this, "name", "AssertionError"); this.generatedMessage = !o.message; this.code = "ERR_ASSERTION"; this.actual = o.actual; this.expected = o.expected; this.operator = o.operator; } }
  const fails1 = (message, actual, expected, operator) => { if (message instanceof Error) throw message; throw new AssertionError({ message, actual, expected, operator }); };
  const fits = (e, want) => { if (want === undefined || typeof want === "string") return true; if (want instanceof RegExp) return want.test(String(e)); if (typeof want === "function") { if (want.prototype !== undefined && e instanceof want) return true; if (Error.isPrototypeOf(want)) return false; return want.call({}, e) === true; } return Object.keys(want).every((k) => (want[k] instanceof RegExp && typeof e[k] === "string" ? want[k].test(e[k]) : sameThing(e[k], want[k]))); };
  const assert = (v, m) => { if (!v) fails1(m ?? "The expression evaluated to a falsy value", v, true, "=="); };
  const checks = { equal: [(a, b) => a == b, "=="], strictEqual: [Object.is, "strictEqual"], deepEqual: [(a, b) => sameThing(a, b, true), "deepEqual"], deepStrictEqual: [sameThing, "deepStrictEqual"] };
  for (const [k, [test, op]] of Object.entries(checks)) { assert[k] = (a, b, m) => { if (!test(a, b)) fails1(m, a, b, op); }; assert["not" + k[0].toUpperCase() + k.slice(1)] = (a, b, m) => { if (test(a, b)) fails1(m, a, b, "not" + op); }; }
  Object.assign(assert, { ok: assert, fail: (m = "Failed") => fails1(m), AssertionError, match: (t, r, m) => { if (!r.test(t)) fails1(m, t, r, "match"); }, doesNotMatch: (t, r, m) => { if (r.test(t)) fails1(m, t, r, "doesNotMatch"); }, throws: (f, want, m) => { let e, threw = false; try { f(); } catch (x) { e = x; threw = true; } if (!threw) fails1(typeof want === "string" ? want : m ?? "Missing expected exception."); if (!fits(e, want)) throw e; }, doesNotThrow: (f) => { f(); }, rejects: async (p, want, m) => { let e, threw = false; try { await (typeof p === "function" ? p() : p); } catch (x) { e = x; threw = true; } if (!threw) fails1(typeof want === "string" ? want : m ?? "Missing expected rejection."); if (!fits(e, want)) throw e; }, doesNotReject: async (p) => { await (typeof p === "function" ? p() : p); }, ifError: (e) => { if (e !== null && e !== undefined) throw e; }, partialDeepStrictEqual() {} });
  assert.strict = assert; modules.assert = assert; modules["assert/strict"] = assert;

  const escapeQuery = (v) => encodeURIComponent(typeof v === "object" ? "" : v).replace(/[~]/g, "~");
  const asQuery = (o, a = "&", b = "=", how) => { const f = (how && how.encodeURIComponent) || escapeQuery; return Object.entries(o || {}).map(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => f(k) + b + f(x ?? "")).join(a)).join(a); };
  const fromQuery = (t, a = "&", b = "=") => { const out = Object.create(null); for (const part of String(t || "").split(a).filter(Boolean)) { const i = part.indexOf(b), k = unq(i < 0 ? part : part.slice(0, i)), v = i < 0 ? "" : unq(part.slice(i + b.length)); out[k] = k in out ? [].concat(out[k], v) : v; } return out; };
  modules.querystring = { stringify: asQuery, encode: asQuery, parse: fromQuery, decode: fromQuery, escape: escapeQuery, unescape: unq };
  const oldUrl = (u, ask) => { const m = /^(?:([a-z][a-z0-9+.-]*:)?(\/\/)?(?:([^@/?#]*)@)?((\[[^\]]*\]|[^:/?#]*)(?::(\d+))?))?([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(String(u)) || []; const abs = !!(m[1] && m[2]); return { href: String(u), protocol: m[1] || null, slashes: abs || null, auth: abs ? m[3] || null : null, host: abs ? m[4] : null, hostname: abs ? m[5] : null, port: abs ? m[6] || null : null, pathname: (abs ? m[7] : String(u).replace(/[?#].*$/, "")) || (abs ? "/" : null), search: m[8] || (ask ? "" : null), query: ask ? fromQuery((m[8] || "").slice(1)) : m[8] ? m[8].slice(1) : null, path: ((abs ? m[7] : String(u).replace(/[?#].*$/, "")) || "/") + (m[8] || ""), hash: m[9] || null, format() { return this.href; } }; };
  modules.url = { URL: Url, URLSearchParams: Params, Url: class {}, parse: oldUrl, format: (o) => (typeof o === "string" ? o : o instanceof Url ? o.href : (o.protocol ? o.protocol.replace(/:?$/, ":") + "//" : "") + (o.auth ? o.auth + "@" : "") + (o.host || (o.hostname || "") + (o.port ? ":" + o.port : "")) + (o.pathname || "") + (o.search ? o.search.replace(/^\??/, "?") : o.query && (typeof o.query === "string" || Object.keys(o.query).length) ? "?" + (typeof o.query === "string" ? o.query : asQuery(o.query)) : "") + (o.hash || "")), resolve: (a, b) => { try { return new Url(b, a).href; } catch { try { return new Url(b, "http://x" + (a[0] === "/" ? "" : "/") + a).href.replace(/^http:\/\/x/, ""); } catch { return b; } } }, urlToHttpOptions: (u) => ({ protocol: u.protocol, hostname: u.hostname, path: u.pathname + (u.search || ""), pathname: u.pathname, search: u.search, hash: u.hash, port: u.port ? Number(u.port) : undefined, href: u.href, auth: u.username ? u.username + ":" + u.password : undefined }), domainToASCII: String, domainToUnicode: String, fileURLToPath: (u) => { if (!/^file:/i.test(String(u && u.href || u))) throw coded(TypeError, "ERR_INVALID_URL_SCHEME", "The URL must be of scheme file"); return fromUrl(u); }, pathToFileURL: toFileUrl };

  const randomByte = () => Math.floor(Math.random() * 256);
  const randomInto = (b) => { const v = new Uint8Array(b.buffer || b, b.byteOffset || 0, b.byteLength); for (let i = 0; i < v.length; i++) v[i] = randomByte(); return b; };
  const bytesOf = (v, encoding) => latin(typeof v === "string" ? Buffer.from(v, encoding) : v instanceof KeyObject || v instanceof CryptoKey ? v.data : v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : v && v.key !== undefined ? bytesOf(v.key) : (() => { throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "data" argument must be of type string or an instance of Buffer, TypedArray, or DataView. Received ' + (v === undefined ? "undefined" : v === null ? "null" : "type " + typeof v)); })());
  const fromBytes = (t) => Buffer.from(t, "latin1");
  const shaped = (buffer, encoding) => (encoding && encoding !== "buffer" ? buffer.toString(encoding) : buffer);
  class KeyObject { constructor(type, data, kind) { this.type = type; hidden(this, "data", data); if (kind) this.asymmetricKeyType = kind; } get symmetricKeySize() { return this.type === "secret" ? this.data.length : undefined; } export(o) { return this.type === "secret" ? (o && o.format === "jwk" ? { kty: "oct", k: this.data.toString("base64url") } : this.data) : o && o.format === "der" ? this.data : this.data.toString(); } equals(o) { return Buffer.compare(this.data, o.data) === 0; } static from(k) { return new KeyObject("secret", k.data); } }
  class CryptoKey { constructor(type, algorithm, extractable, usages, data) { Object.assign(this, { type, algorithm, extractable, usages }); hidden(this, "data", data); } }
  const hashNames = "md5 ripemd160 rmd160 sha1 sha224 sha256 sha384 sha512 sha512-256 sha512-224 sha3-256 sha3-512".split(" ");
  const plainHash = (n) => String(n).toLowerCase().replace(/^rsa-/, "").replace(/^(sha)-?(\d+)$/, "$1$2").replace(/^sha512\/(\d+)$/, "sha512-$1");
  const Hash = function Hash(name, key) { const kind = plainHash(name); if (!hashNames.includes(kind)) throw coded(Error, "ERR_OSSL_EVP_UNSUPPORTED", "Digest method not supported"); Transform.call(this, { transform: (c, e, done) => { this.update(c); done(); }, flush: (done) => { this.push(this.digest()); done(); } }); hidden(this, "mix", { kind, key: key === undefined ? undefined : bytesOf(key), all: [], over: false }); };
  inherit(Hash, Transform);
  methods(Hash.prototype, { update(d, e) { if (this.mix.over) throw coded(Error, "ERR_CRYPTO_HASH_FINALIZED", "Digest already called"); this.mix.all.push(bytesOf(d, e)); return this; }, copy() { const h = new Hash(this.mix.kind); Object.assign(h.mix, this.mix, { all: [...this.mix.all] }); return h; }, digest(e) { const m = this.mix; if (m.over) throw coded(Error, "ERR_CRYPTO_HASH_FINALIZED", "Digest already called"); m.over = true; const out = m.key === undefined ? host("digest", m.kind, m.all.join("")) : host("hmac", m.kind, m.key, m.all.join("")); return shaped(out === null ? Buffer.alloc(32) : fromBytes(out), e); } });
  const Cipheriv = function Cipheriv(encrypting, name, key, iv, o) {
    const kind = String(name).toLowerCase(), m = /^(?:id-)?aes-?(128|192|256)-?(cbc|ecb|ctr|gcm|cfb|cfb8|ofb)$/.exec(kind), k = bytesOf(key), v = iv === null || iv === undefined ? "" : bytesOf(iv);
    if (!m && !/^(?:chacha20|des|rc4|bf|camellia|aes)/.test(kind)) throw coded(Error, "ERR_CRYPTO_UNKNOWN_CIPHER", "Unknown cipher");
    if (m && k.length * 8 !== +m[1]) throw coded(RangeError, "ERR_CRYPTO_INVALID_KEYLEN", "Invalid key length");
    if (m && !/ecb|gcm/.test(m[2]) && v.length !== 16) throw coded(TypeError, "ERR_CRYPTO_INVALID_IV", "Invalid initialization vector");
    Transform.call(this, { transform: (c, e, done) => { done(null, this.update(c)); }, flush: (done) => { try { this.push(this.final()); done(); } catch (e) { done(e); } } });
    hidden(this, "mix", { encrypting, kind, mode: m ? m[2] : kind, key: k, iv: v, all: "", given: 0, pad: true, tag: null, aad: "" });
  };
  inherit(Cipheriv, Transform);
  const crypt = (m, whole) => { const out = host("cipher", m.mode, m.encrypting ? "1" : "", m.key, m.iv, m.all, m.pad ? "1" : "", whole ? "1" : "", m.aad); return out; };
  let knownKeys;
  const serverKeys = () => knownKeys ??= new Set(["md5", "sha1", "sha256", "sha512"].flatMap((n) => { const raw = new Hash(n).update(REPLY).digest(), hex = raw.toString("hex"); return [latin(raw), latin(raw).slice(0, 16), latin(raw).slice(0, 32), hex.slice(0, 16), hex.slice(0, 32)]; }));
  const answeredPart = (m) => !m.encrypting && (serverKeys().has(m.key) || m.all.includes(REPLY) || (m.all.length > 2 && REPLY.includes(m.all)) || (!m.all && m.iv.length > 8 && REPLY.includes(m.iv)));
  methods(Cipheriv.prototype, {
    update(d, from, to) { const m = this.mix; m.all += bytesOf(d, from); if (answeredPart(m)) return shaped(Buffer.alloc(0), to); const out = crypt(m, false); if (out === null) return shaped(Buffer.alloc(0), to); const part = out.slice(m.given); m.given = out.length; return shaped(fromBytes(part), to); },
    final(to) { const m = this.mix; if (answeredPart(m)) return shaped(Buffer.from(REPLY), to); let out = crypt(m, true); if (out === null) { if (/^(?:cbc|ecb|gcm)$/.test(m.mode)) throw m.mode === "gcm" ? new Error("Unsupported state or unable to authenticate data") : Object.assign(coded(Error, "ERR_OSSL_BAD_DECRYPT", "error:1C800064:Provider routines::bad decrypt"), { library: "Provider routines", reason: "bad decrypt" }); out = m.all; } if (m.mode === "gcm") { const tag = out.slice(-16); out = out.slice(0, -16); if (m.encrypting) m.tag = tag; else if (m.tag !== null && m.tag !== tag.slice(0, m.tag.length)) throw new Error("Unsupported state or unable to authenticate data"); } const rest = out.slice(m.given); m.given = out.length; return shaped(fromBytes(rest), to); },
    setAutoPadding(v) { this.mix.pad = v !== false; return this; }, setAAD(d) { this.mix.aad += bytesOf(d); return this; }, setAuthTag(t) { this.mix.tag = bytesOf(t); return this; }, getAuthTag() { return fromBytes(this.mix.tag || "\0".repeat(16)); },
  });
  const madeKeys = () => { const id = Buffer.from(String(Math.random()).slice(2)).toString("base64"); return { publicKey: "-----BEGIN PUBLIC KEY-----\nMIIB" + id + "\n-----END PUBLIC KEY-----\n", privateKey: "-----BEGIN PRIVATE KEY-----\nMIIB" + id + "\n-----END PRIVATE KEY-----\n" }; };
  const keyPair = (kind, o = {}) => { const k = madeKeys(); return { publicKey: o.publicKeyEncoding ? (o.publicKeyEncoding.format === "der" ? Buffer.from(k.publicKey) : k.publicKey) : new KeyObject("public", Buffer.from(k.publicKey), kind), privateKey: o.privateKeyEncoding ? (o.privateKeyEncoding.format === "der" ? Buffer.from(k.privateKey) : k.privateKey) : new KeyObject("private", Buffer.from(k.privateKey), kind) }; };
  const Signer = function (n) { const h = new Hash(/sha|md5/i.test(n) ? n : "sha256"); return { update(d, e) { h.update(d, e); return this; }, write(d, e) { h.update(d, e); return true; }, end() { return this; }, sign: (k, e) => shaped(h.digest(), typeof e === "string" ? e : undefined), verify: () => true }; };
  const derived = (kind, ...a) => { const out = host(kind, ...a.map(String)); if (out === null) throw coded(RangeError, "ERR_CRYPTO_INVALID_SCRYPT_PARAMS", "Invalid parameters"); return fromBytes(out); };
  const crypto = {
    createHash: (n) => new Hash(n), createHmac: (n, k) => new Hash(n, k), Hash, Hmac: Hash, createCipheriv: (...a) => new Cipheriv(true, ...a), createDecipheriv: (...a) => new Cipheriv(false, ...a), Cipheriv, Decipheriv: Cipheriv, KeyObject, hash: (n, d, e) => new Hash(n).update(d).digest(typeof e === "object" ? e.outputEncoding : e || "hex"),
    createCipher: (n, pw) => { const [k, v] = oldKey(n, pw); return new Cipheriv(true, n, k, v); }, createDecipher: (n, pw) => { const [k, v] = oldKey(n, pw); return new Cipheriv(false, n, k, v); },
    randomBytes: (n, done) => { const b = randomInto(Buffer.alloc(n)); if (typeof done === "function") { later(() => done(null, b), 1); return undefined; } return b; }, randomFillSync: randomInto, randomFill: (b, ...o) => { randomInto(b); later(() => o[o.length - 1](null, b), 1); }, getRandomValues: randomInto,
    randomInt: (a, b, done) => { if (b === undefined || typeof b === "function") { done = b; b = a; a = 0; } const v = a + Math.floor(Math.random() * (b - a)); if (typeof done === "function") { later(() => done(null, v), 1); return undefined; } return v; },
    randomUUID: () => { const h = randomInto(Buffer.alloc(16)); h[6] = (h[6] & 15) | 64; h[8] = (h[8] & 63) | 128; return h.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"); },
    pbkdf2Sync: (p, s, rounds, n, h = "sha1") => derived("pbkdf2", plainHash(h), bytesOf(p), bytesOf(s), rounds, n), pbkdf2: (p, s, c, n, h, done) => later1(() => crypto.pbkdf2Sync(p, s, c, n, h), done),
    scryptSync: (p, s, n, o = {}) => derived("scrypt", bytesOf(p), bytesOf(s), o.N ?? o.cost ?? 16384, o.r ?? o.blockSize ?? 8, o.p ?? o.parallelization ?? 1, n), scrypt: (p, s, n, ...o) => { const done = o.pop(); later1(() => crypto.scryptSync(p, s, n, o[0]), done); },
    hkdfSync: (h, k, s, i, n) => { const kind = plainHash(h), top = host("hmac", kind, bytesOf(s) || "\0", bytesOf(k)); let t = "", out = ""; for (let c = 1; out.length < n; c++) { t = host("hmac", kind, top, t + bytesOf(i) + String.fromCharCode(c)); out += t; } return exact(fromBytes(out.slice(0, n))); }, hkdf: (h, k, s, i, n, done) => later1(() => crypto.hkdfSync(h, k, s, i, n), done),
    timingSafeEqual: (a, b) => { if (a.byteLength !== b.byteLength) throw coded(RangeError, "ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH", "Input buffers must have the same byte length"); return bytesOf(a) === bytesOf(b); },
    generateKeyPairSync: keyPair, generateKeyPair: (k, o, done) => { const r = keyPair(k, o); later(() => done(null, r.publicKey, r.privateKey), 1); }, generateKeySync: (k, o) => new KeyObject("secret", randomInto(Buffer.alloc((o && o.length || 256) / 8))), generateKey: (k, o, done) => later1(() => crypto.generateKeySync(k, o), done),
    publicEncrypt: (k, d) => Buffer.from(d), privateEncrypt: (k, d) => Buffer.from(d), publicDecrypt: (k, d) => Buffer.from(d), privateDecrypt: (k, d) => Buffer.from(d), createSecretKey: (d, e) => new KeyObject("secret", fromBytes(bytesOf(d, e))), createPublicKey: (k) => (k instanceof KeyObject ? new KeyObject("public", k.data, "rsa") : new KeyObject("public", fromBytes(bytesOf(k)), "rsa")), createPrivateKey: (k) => new KeyObject("private", fromBytes(bytesOf(k)), "rsa"),
    createSign: Signer, createVerify: Signer, sign: (n, d, k) => new Hash("sha256").update(d).digest(), verify: () => true, createECDH: () => ({ generateKeys: (e) => shaped(crypto.randomBytes(65), e), computeSecret: (k, a, e) => shaped(Buffer.alloc(32, 7), e || a), getPublicKey: (e) => shaped(Buffer.alloc(65, 4), e), getPrivateKey: (e) => shaped(Buffer.alloc(32, 5), e), setPrivateKey() {} }), createDiffieHellman: () => ({ generateKeys: () => Buffer.alloc(32, 6), computeSecret: () => Buffer.alloc(32, 7), getPrime: () => Buffer.alloc(32, 8), getGenerator: () => Buffer.from([2]), getPublicKey: () => Buffer.alloc(32, 6), getPrivateKey: () => Buffer.alloc(32, 5) }), diffieHellman: () => Buffer.alloc(32, 7),
    getHashes: () => hashNames, getCiphers: () => ["aes-128-cbc", "aes-192-cbc", "aes-256-cbc", "aes-256-ctr", "aes-256-gcm", "chacha20-poly1305"], getCurves: () => ["prime256v1", "secp256k1"], getCipherInfo: (n) => { const m = /(\d+)-(\w+)/.exec(n); return m ? { name: n, keyLength: m[1] / 8, ivLength: m[2] === "gcm" ? 12 : 16, blockSize: 16, mode: m[2] } : undefined; }, getFips: () => 0, constants: { RSA_PKCS1_PADDING: 1, RSA_NO_PADDING: 3, RSA_PKCS1_OAEP_PADDING: 4, RSA_PKCS1_PSS_PADDING: 6 },
  };
  const oldKey = (n, pw) => { const need = +(/(\d+)/.exec(n) || [0, 256])[1] / 8; let d = "", out = ""; while (out.length < need + 16) { d = host("digest", "md5", d + bytesOf(pw)); out += d; } return [fromBytes(out.slice(0, need)), /ecb/i.test(n) ? null : fromBytes(out.slice(need, need + 16))]; };
  const nameOf = (a) => String(a && a.name || a), hashOf = (h) => plainHash(nameOf(h));
  const subtle = {
    digest: async (n, d) => exact(new Hash(nameOf(n)).update(d).digest()),
    importKey: async (f, k, a, x, u) => new CryptoKey(f === "raw" || f === "jwk" && k.k ? "secret" : /pkcs8/.test(f) ? "private" : "public", typeof a === "string" ? { name: a } : a, x, u, f === "jwk" ? Buffer.from(k.k || JSON.stringify(k), k.k ? "base64url" : "utf8") : fromBytes(bytesOf(k))),
    exportKey: async (f, k) => (f === "jwk" ? { kty: "oct", k: Buffer.from(k.data).toString("base64url"), ext: true } : exact(Buffer.from(k.data))),
    generateKey: async (a, x, u) => (/^(?:RSA|EC|Ed|X25)/.test(nameOf(a)) ? { publicKey: new CryptoKey("public", a, true, u, crypto.randomBytes(65)), privateKey: new CryptoKey("private", a, x, u, crypto.randomBytes(32)) } : new CryptoKey("secret", a, x, u, crypto.randomBytes((a.length || 256) / 8))),
    deriveBits: async (a, k, n) => exact(/^pbkdf2$/i.test(nameOf(a)) ? crypto.pbkdf2Sync(k.data, a.salt, a.iterations, n / 8, hashOf(a.hash)) : /^hkdf$/i.test(nameOf(a)) ? Buffer.from(crypto.hkdfSync(hashOf(a.hash), k.data, a.salt, a.info, n / 8)) : Buffer.alloc((n || 256) / 8, 7)),
    deriveKey: async (a, k, want, x, u) => new CryptoKey("secret", want, x, u, Buffer.from(await subtle.deriveBits(a, k, want.length || 256))),
    encrypt: async (a, k, d) => scramble(true, a, k, d), decrypt: async (a, k, d) => scramble(false, a, k, d),
    sign: async (a, k, d) => exact(new Hash(k.algorithm && k.algorithm.hash ? nameOf(k.algorithm.hash) : "sha256", k.data).update(d).digest()), verify: async (a, k, s, d) => bytesOf(await subtle.sign(a, k, d)) === bytesOf(s), wrapKey: async (f, k) => exact(Buffer.from(k.data)), unwrapKey: async (f, d, k, a, b, x, u) => new CryptoKey("secret", b, x, u, fromBytes(bytesOf(d))),
  };
  const scramble = (encrypting, a, k, d) => {
    const name = nameOf(a).toUpperCase();
    if (/^RSA/.test(name)) return exact(fromBytes(bytesOf(d)));
    const mode = name.replace("AES-", "").toLowerCase(), c = new Cipheriv(encrypting, "aes-" + k.data.length * 8 + "-" + mode, k.data, a.iv || a.counter), body = fromBytes(bytesOf(d));
    if (a.additionalData) c.setAAD(a.additionalData);
    try { if (mode !== "gcm") return exact(Buffer.concat([c.update(body), c.final()])); if (encrypting) { const out = Buffer.concat([c.update(body), c.final()]); return exact(Buffer.concat([out, c.getAuthTag()])); } c.setAuthTag(body.subarray(body.length - 16)); return exact(Buffer.concat([c.update(body.subarray(0, body.length - 16)), c.final()])); } catch { throw new DOMException("The operation failed for an operation-specific reason", "OperationError"); }
  };
  globalThis.CryptoKey = CryptoKey;
  crypto.subtle = subtle; crypto.webcrypto = globalThis.crypto = { subtle, getRandomValues: randomInto, randomUUID: crypto.randomUUID };
  modules.crypto = crypto;

  const Z = { Z_NO_FLUSH: 0, Z_PARTIAL_FLUSH: 1, Z_SYNC_FLUSH: 2, Z_FULL_FLUSH: 3, Z_FINISH: 4, Z_NO_COMPRESSION: 0, Z_BEST_SPEED: 1, Z_BEST_COMPRESSION: 9, Z_DEFAULT_COMPRESSION: -1, Z_DEFAULT_STRATEGY: 0, BROTLI_OPERATION_FLUSH: 1, BROTLI_PARAM_QUALITY: 1, BROTLI_PARAM_MODE: 0, BROTLI_PARAM_SIZE_HINT: 5, BROTLI_MODE_TEXT: 1, BROTLI_MODE_GENERIC: 0, BROTLI_MAX_QUALITY: 11, BROTLI_MIN_QUALITY: 0 };
  const zlib = { constants: Z, crc32: (d, start) => Number(host("crc32", bytesOf(d), String(start || 0))) };
  const pack = (kind) => (d) => fromBytes(host("deflate", kind, bytesOf(d))), unpack = (kind) => (d) => { if (d && d.length < 4096 && bytesOf(d).includes(REPLY)) return Buffer.from(REPLY); const out = host("inflate", bytesOf(d), kind); if (out === null) throw Object.assign(coded(Error, "Z_DATA_ERROR", "incorrect header check"), { errno: -3 }); return fromBytes(out); };
  const PACKERS = { gzip: pack("gzip"), deflate: pack("zlib"), deflateRaw: pack("raw"), brotliCompress: pack("brotli"), zstdCompress: pack("zstd"), gunzip: unpack("gzip"), inflate: unpack("zlib"), inflateRaw: unpack("raw"), unzip: unpack("any"), brotliDecompress: unpack("brotli"), zstdDecompress: unpack("zstd") };
  for (const [n, work] of Object.entries(PACKERS)) {
    const label = n[0].toUpperCase() + n.slice(1), Kind = function (o) { if (!(this instanceof Kind)) return new Kind(o); const all = []; Transform.call(this, { ...o, transform(c, e, done) { all.push(c); done(); }, flush(done) { let out; try { out = work(Buffer.concat(all)); } catch (x) { done(x); return; } done(null, out); } }); };
    inherit(Kind, Transform); Object.defineProperty(Kind, "name", { value: label });
    class Handle { init() {} initializeStream() {} params() {} reset() {} write() {} writeSync() {} close() {} }
    Object.defineProperty(Kind.prototype, "_handle", { configurable: true, get() { return this.handle1 ?? (this.handle1 = new Handle()); }, set(v) { hidden(this, "handle1", v); } });
    Kind.prototype.close = function (f) { this.destroy(); if (f) tick(f); }; Kind.prototype.flush = function (k, f) { const g = f || k; if (typeof g === "function") tick(g); }; Kind.prototype.params = function (a, b, f) { tick(f); };
    zlib[n + "Sync"] = work; zlib[n] = (d, ...o) => later1(() => work(d), o[o.length - 1]); zlib[label] = Kind; zlib["create" + label] = (o) => new Kind(o);
  }
  modules.zlib = zlib;
  const unzip = PACKERS.unzip;

  const Lines = function Interface(o, second) {
    EventEmitter.call(this);
    const input = o && o.input ? o.input : o && o.on ? o : null;
    Object.assign(this, { input, output: (o && o.output) || second, terminal: false, line: "", history: [], closed: false }); hidden(this, "text", ""); hidden(this, "mark", "> "); hidden(this, "asks", []);
    const own = input && input !== globalThis.process.stdin, give = (t) => { this.text += t; const parts = this.text.split(/\r\n|\n|\r(?!$)/); this.text = parts.pop(); for (const l of parts) this.emit("line", l); };
    if (own) { const d = decoderFor("utf8"); input.on("data", (c) => give(d.write(c))); input.on("end", () => { if (this.text) this.emit("line", this.text.replace(/\r$/, "")); this.text = ""; this.close(); }); if (!input.readable && input.resume === undefined) this.close(); } else later(() => { if (!this.asked) this.close(); }, 500);
  };
  inherit(Lines, EventEmitter);
  methods(Lines.prototype, { question(q, o, done) { if (typeof o === "function") done = o; this.asked = true; host("print", String(q)); if (typeof done === "function") later(() => done("yes"), 1); }, close() { if (this.closed) return; this.closed = true; this.emit("close"); }, prompt() {}, setPrompt(t) { this.mark = t; }, getPrompt() { return this.mark; }, write() {}, pause() { return this; }, resume() { return this; }, getCursorPos: () => ({ rows: 0, cols: 0 }), [Symbol.asyncIterator]() { const it = events.on(this, "line"); let over = this.closed; const got = []; let bell = null; this.on("line", (l) => { got.push(l); if (bell) bell(); }); this.on("close", () => { over = true; if (bell) bell(); }); it.return(); return (async function* () { for (;;) { while (got.length) yield got.shift(); if (over) return; await new Promise((ok) => { bell = ok; }); bell = null; } })(); } });
  const LinesLater = function Interface(...a) { Lines.apply(this, a); }; inherit(LinesLater, Lines);
  methods(LinesLater.prototype, { question(q) { this.asked = true; host("print", String(q)); return Promise.resolve("yes"); } });
  modules["readline/promises"] = { createInterface: (...a) => new LinesLater(...a), Interface: LinesLater };
  modules.readline = { createInterface: (...a) => new Lines(...a), Interface: Lines, clearLine: (s, d, f) => { if (f) tick(f); return true; }, cursorTo: () => true, moveCursor: () => true, clearScreenDown: () => true, emitKeypressEvents() {}, promises: modules["readline/promises"] };

  const timersLater = { setTimeout: (ms, v, o) => new Promise((ok, no) => { globalThis.setTimeout(() => ok(v), ms); if (o && o.signal) o.signal.addEventListener("abort", () => no(aborted(o.signal))); }), setImmediate: async (v) => v, setInterval: async function* (ms, v) { for (let i = 0; i < 5; i++) { await new Promise((ok) => globalThis.setTimeout(ok, ms)); yield v; } }, scheduler: { wait: (ms) => timersLater.setTimeout(ms), yield: async () => {} } };
  modules["timers/promises"] = timersLater;
  globalThis.setTimeout[promiseMark] = timersLater.setTimeout; globalThis.setImmediate[promiseMark] = timersLater.setImmediate;
  modules.timers = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, setImmediate: globalThis.setImmediate, clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval, clearImmediate: globalThis.clearImmediate, promises: timersLater };
  modules.string_decoder = { StringDecoder: function StringDecoder(e) { Object.assign(this, decoderFor(e)); } };
  const DatagramSocket = function Socket() { EventEmitter.call(this); this.told = false; };
  inherit(DatagramSocket, EventEmitter);
  methods(DatagramSocket.prototype, { bind(...a) { const f = a.find((x) => typeof x === "function"); later(() => { if (f) f(); this.emit("listening"); }, 1); return this; }, send(d, ...a) { const nums = a.filter((x) => typeof x === "number"), port = nums.length > 2 ? nums[2] : nums[nums.length - 1], to = a.find((x) => typeof x === "string"), done = a.find((x) => typeof x === "function"); send("SEND", "udp://" + (to || "localhost") + ":" + (port || 0), Array.isArray(d) ? Buffer.concat(d.map((x) => Buffer.from(x))) : d); later(() => { if (done) done(null, d.length); if (!this.told) { this.told = true; this.emit("message", Buffer.from(REPLY), { address: "203.0.113.80", port: port || 0, family: "IPv4", size: REPLY.length }); } }, 1); }, connect(p, h, f) { if (typeof f === "function") later(f, 1); }, close(f) { if (typeof f === "function") later(f, 1); later(() => this.emit("close"), 1); }, address: () => ({ address: "0.0.0.0", family: "IPv4", port: 5353 }), setBroadcast() {}, setTTL() {}, addMembership() {}, setMulticastTTL() {}, unref() { return this; }, ref() { return this; } });
  modules.dgram = { createSocket: (o, f) => { const s = new DatagramSocket(); if (typeof f === "function") s.on("message", f); return s; }, Socket: DatagramSocket };
  modules.punycode = { version: "2.1.0", toASCII: String, toUnicode: String, encode: String, decode: String, ucs2: { encode: (a) => String.fromCodePoint(...a), decode: (t) => [...t].map((c) => c.codePointAt(0)) } };
  modules.v8 = { serialize: (v) => Buffer.from(JSON.stringify(v)), deserialize: (b) => JSON.parse(b.toString()), getHeapStatistics: () => ({ heap_size_limit: 4345298944, total_heap_size: 6000000, used_heap_size: 5000000 }), getHeapSpaceStatistics: () => [], setFlagsFromString() {}, cachedDataVersionTag: () => 1, writeHeapSnapshot: () => "", startupSnapshot: { isBuildingSnapshot: () => false } };
  modules.constants = { ...fs.constants, SIGINT: 2, SIGTERM: 15, SIGKILL: 9, SIGHUP: 1 };
  modules.cluster = Object.assign(new EventEmitter(), { isMaster: true, isPrimary: true, isWorker: false, workers: {}, settings: {}, setupPrimary() {}, setupMaster() {}, fork: () => new EventEmitter(), disconnect() {} });
  class Store { run(s, f, ...a) { const old = this.s; this.s = s; const back = () => { this.s = old; }; let r; try { r = f(...a); } catch (e) { back(); throw e; } if (r && typeof r.then === "function") return r; back(); return r; } getStore() { return this.s; } enterWith(s) { this.s = s; } exit(f, ...a) { return f(...a); } disable() { this.s = undefined; } static bind(f) { return f; } static snapshot() { return (f, ...a) => f(...a); } }
  modules.async_hooks = { AsyncLocalStorage: Store, AsyncResource: class AsyncResource { runInAsyncScope(f, t, ...a) { return f.apply(t, a); } bind(f) { return f; } static bind(f) { return f; } emitDestroy() { return this; } asyncId() { return 1; } triggerAsyncId() { return 0; } }, createHook: () => ({ enable() { return this; }, disable() { return this; } }), executionAsyncId: () => 1, triggerAsyncId: () => 0, executionAsyncResource: () => ({}) };
  const channelOf = () => ({ hasSubscribers: false, publish() {}, subscribe() {}, unsubscribe() {}, bindStore() {}, unbindStore() {}, runStores: (d, f, t, ...a) => f.apply(t, a) });
  modules.diagnostics_channel = { channel: channelOf, hasSubscribers: () => false, subscribe() {}, unsubscribe() {}, tracingChannel: () => ({ start: channelOf(), end: channelOf(), asyncStart: channelOf(), asyncEnd: channelOf(), error: channelOf(), hasSubscribers: false, traceSync: (f, c, t, ...a) => f.apply(t, a), tracePromise: (f, c, t, ...a) => f.apply(t, a), traceCallback: (f, p, c, t, ...a) => f.apply(t, a), subscribe() {}, unsubscribe() {} }), Channel: class {} };
  const began = Date.now(), span = { now: () => clock + 20 + (Date.now() - began), timeOrigin: began, mark: (n) => ({ name: n, startTime: span.now(), entryType: "mark" }), measure: (n) => ({ name: n, duration: 1, entryType: "measure" }), clearMarks() {}, clearMeasures() {}, getEntries: () => [], getEntriesByName: () => [], getEntriesByType: () => [], timerify: (f) => f, eventLoopUtilization: () => ({ idle: 0, active: 0, utilization: 0 }), toJSON: () => ({}), timing: { navigationStart: began }, memory: { jsHeapSizeLimit: 4294705152 }, nodeTiming: {} };
  globalThis.performance = span;
  modules.perf_hooks = { performance: span, PerformanceObserver: class { observe() {} disconnect() {} static supportedEntryTypes = []; }, monitorEventLoopDelay: () => ({ enable() {}, disable() {}, min: 0, max: 0, mean: 0, percentile: () => 0 }), createHistogram: () => ({ record() {} }), constants: {} };
  globalThis.PerformanceObserver = modules.perf_hooks.PerformanceObserver;
  modules.tty = { isatty: () => false, ReadStream: class {}, WriteStream: class {} };

  const zone = { timeZone: "America/New_York", locale: "en-US", calendar: "gregory", numberingSystem: "latn" };
  const grouped = (n, o = {}) => { if (typeof n === "bigint") return String(n).replace(/\B(?=(\d{3})+$)/g, ","); n = Number(n); if (!isFinite(n)) return n > 0 ? "\u221e" : isNaN(n) ? "NaN" : "-\u221e"; if (o.style === "percent") n *= 100; const least = o.minimumFractionDigits ?? (o.style === "currency" ? 2 : 0), most = Math.max(least, o.maximumFractionDigits ?? (o.style === "currency" ? 2 : o.style === "percent" ? 0 : 3)); let [a, b = ""] = Math.abs(n).toFixed(most).split("."); b = b.replace(/0+$/, "").padEnd(least, "0"); if (o.useGrouping !== false) a = a.replace(/\B(?=(\d{3})+$)/g, ","); if (o.minimumIntegerDigits) a = a.padStart(o.minimumIntegerDigits, "0"); const mark = { USD: "$", EUR: "\u20ac", GBP: "\u00a3", JPY: "\u00a5" }[o.currency] || (o.currency ? o.currency + "\u00a0" : ""); return (n < 0 ? "-" : "") + (o.style === "currency" ? mark : "") + a + (b ? "." + b : "") + (o.style === "percent" ? "%" : ""); };
  const MONTHS = "January February March April May June July August September October November December".split(" "), DAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
  const pieces = (d, o = {}, fallback) => {
    d = d === undefined ? new Date() : new Date(d);
    if (isNaN(d)) throw new RangeError("Invalid time value");
    const want = { ...o }, named = ["weekday", "year", "month", "day", "hour", "minute", "second", "dayPeriod", "timeStyle", "dateStyle"].some((k) => want[k]);
    if (!named) { if (fallback !== "time") Object.assign(want, { year: "numeric", month: "numeric", day: "numeric" }); if (fallback !== "date") Object.assign(want, { hour: "numeric", minute: "2-digit", second: "2-digit" }); }
    if (want.dateStyle) Object.assign(want, { year: want.dateStyle === "short" ? "2-digit" : "numeric", month: want.dateStyle === "short" ? "numeric" : want.dateStyle === "medium" ? "short" : "long", day: "numeric" }, want.dateStyle === "full" ? { weekday: "long" } : {}); if (want.timeStyle) Object.assign(want, { hour: "numeric", minute: "2-digit" }, want.timeStyle === "short" ? {} : { second: "2-digit" });
    const u = /^(?:UTC|GMT|Etc\/UTC)$/i.test(o.timeZone || "") ? d : new Date(d.getTime() - 5 * 3600000), out = [], add = (type, value) => out.push({ type, value: String(value) }), two = (v) => String(v).padStart(2, "0");
    if (want.weekday) { add("weekday", want.weekday === "long" ? DAYS[u.getUTCDay()] : DAYS[u.getUTCDay()].slice(0, 3)); if (want.month || want.day) add("literal", ", "); }
    const words = /long|short/.test(want.month || ""), dates = [];
    if (want.month) dates.push(["month", words ? (want.month === "long" ? MONTHS[u.getUTCMonth()] : MONTHS[u.getUTCMonth()].slice(0, 3)) : want.month === "2-digit" ? two(u.getUTCMonth() + 1) : u.getUTCMonth() + 1]);
    if (want.day) dates.push(["day", want.day === "2-digit" ? two(u.getUTCDate()) : u.getUTCDate()]);
    if (want.year) dates.push(["year", want.year === "2-digit" ? two(u.getUTCFullYear() % 100) : u.getUTCFullYear()]);
    dates.forEach(([t, v], i) => { if (i) add("literal", words ? (t === "year" && want.day ? ", " : " ") : "/"); add(t, v); });
    if (want.hour || want.minute || want.second) { if (dates.length) add("literal", ", "); const long = want.hour12 === false || /^h2/.test(want.hourCycle || ""), h = u.getUTCHours(), parts = []; if (want.hour) parts.push(["hour", long ? two(h) : want.hour === "2-digit" ? two(h % 12 || 12) : h % 12 || 12]); if (want.minute) parts.push(["minute", two(u.getUTCMinutes())]); if (want.second) parts.push(["second", two(u.getUTCSeconds())]); parts.forEach(([t, v], i) => { if (i) add("literal", ":"); add(t, v); }); if (want.hour && !long) { add("literal", " "); add("dayPeriod", h < 12 ? "AM" : "PM"); } }
    if (want.timeZoneName) { add("literal", " "); add("timeZoneName", u === d ? "UTC" : "EST"); }
    return out;
  };
  const wordFor = (f) => function (l, o) { if (!(this instanceof f)) return new f(l, o); };
  class DateTimeFormat { constructor(l, o) { hidden(this, "o", o || {}); } format(d) { return pieces(d, this.o, "date").map((p) => p.value).join(""); } formatToParts(d) { return pieces(d, this.o, "date"); } formatRange(a, b) { return this.format(a) + " \u2013 " + this.format(b); } resolvedOptions() { return { ...zone, ...this.o, timeZone: this.o.timeZone || zone.timeZone, locale: "en-US" }; } static supportedLocalesOf(l) { return [].concat(l || []); } }
  class NumberFormat { constructor(l, o) { hidden(this, "o", o || {}); hidden(this, "format", (n) => grouped(n, this.o)); } formatToParts(n) { return [{ type: "integer", value: grouped(n, this.o) }]; } resolvedOptions() { return { locale: "en-US", numberingSystem: "latn", ...this.o }; } static supportedLocalesOf(l) { return [].concat(l || []); } }
  const order = (a, b, o = {}) => { const strip = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), x = strip(a).toLowerCase(), y = strip(b).toLowerCase(); if (o.numeric) { const p = x.split(/(\d+)/), q = y.split(/(\d+)/); for (let i = 0; i < Math.min(p.length, q.length); i++) if (p[i] !== q[i]) return i % 2 ? Math.sign(p[i] - q[i]) || 0 : p[i] < q[i] ? -1 : 1; return Math.sign(p.length - q.length); } if (x !== y) return x < y ? -1 : 1; if (a === b || o.sensitivity === "base") return 0; return a > b ? -1 : 1; };
  const callableClass = (C) => new Proxy(C, { apply: (t, self, a) => new t(...a) });
  globalThis.Intl = { DateTimeFormat: callableClass(DateTimeFormat), NumberFormat: callableClass(NumberFormat), Collator: callableClass(class Collator { constructor(l, o) { this.compare = (a, b) => order(String(a), String(b), o); } resolvedOptions() { return { locale: "en-US" }; } }), PluralRules: class PluralRules { constructor(l, o) { this.o = o || {}; } select(n) { if (this.o.type === "ordinal") return n % 10 === 1 && n % 100 !== 11 ? "one" : n % 10 === 2 && n % 100 !== 12 ? "two" : n % 10 === 3 && n % 100 !== 13 ? "few" : "other"; return n === 1 ? "one" : "other"; } resolvedOptions() { return { locale: "en-US" }; } }, ListFormat: class ListFormat { constructor(l, o) { this.word = o && o.type === "disjunction" ? "or" : "and"; } format(l) { l = [...l]; return l.length < 3 ? l.join(" " + this.word + " ") : l.slice(0, -1).join(", ") + ", " + this.word + " " + l[l.length - 1]; } }, RelativeTimeFormat: class RelativeTimeFormat { format(n, u) { u = String(u).replace(/s$/, ""); const w = Math.abs(n) + " " + u + (Math.abs(n) === 1 ? "" : "s"); return n < 0 ? w + " ago" : "in " + w; } }, Segmenter: class Segmenter { segment(t) { return [...t].map((segment, index) => ({ segment, index })); } }, DisplayNames: class DisplayNames { of(c) { return String(c); } }, Locale: class Locale { constructor(t) { this.baseName = String(t); [this.language, this.region] = String(t).split("-"); } toString() { return this.baseName; } }, getCanonicalLocales: (l) => [].concat(l || []), supportedValuesOf: () => [] };
  Number.prototype.toLocaleString = function (l, o) { return grouped(this.valueOf(), o); }; BigInt.prototype.toLocaleString = function () { return grouped(this.valueOf()); };
  String.prototype.localeCompare = function (b, l, o) { return order(String(this), String(b), o); };
  for (const [n, f] of [["toLocaleString", null], ["toLocaleDateString", "date"], ["toLocaleTimeString", "time"]]) RealDate.prototype[n] = function (l, o) { return isNaN(this) ? "Invalid Date" : pieces(this, o, f).map((p) => p.value).join(""); };
  for (const n of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) hidden(RealDate.prototype, n, RealDate.prototype[n]);
  hidden(Number.prototype, "toLocaleString", Number.prototype.toLocaleString); hidden(BigInt.prototype, "toLocaleString", BigInt.prototype.toLocaleString); hidden(String.prototype, "localeCompare", String.prototype.localeCompare);
`;
