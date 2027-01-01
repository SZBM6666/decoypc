export const JS_WEB = String.raw`
  class Blob {
    constructor(parts = [], o = {}) { hidden(this, "data", Buffer.concat([...parts].map((p) => (p instanceof Blob ? p.data : p instanceof Uint8Array || p instanceof ArrayBuffer ? Buffer.from(p) : ArrayBuffer.isView(p) ? Buffer.from(p.buffer, p.byteOffset, p.byteLength) : Buffer.from(String(p)))))); this.type = String(o.type || "").toLowerCase(); }
    get size() { return this.data.length; } async text() { return this.data.toString(); } async arrayBuffer() { return exact(this.data); } async bytes() { return new Uint8Array(this.data); }
    slice(a, b, type) { return new Blob([this.data.subarray(a ?? 0, b ?? this.data.length)], { type }); }
    stream() { const d = this.data; return new ReadableStream({ start(c) { if (d.length) c.enqueue(new Uint8Array(d)); c.close(); } }); }
  }
  class File extends Blob { constructor(parts, name, o = {}) { super(parts, o); this.name = String(name); this.lastModified = o.lastModified ?? 1766700000000; } }
  class FormData {
    constructor(form) { hidden(this, "list", []); for (const x of (form && form.elements) || []) if (x && x.name) this.list.push([x.name, String(x.value)]); }
    make(k, v, name) { return [String(k), v instanceof Blob ? (name || !(v instanceof File) ? new File([v], name || "blob", { type: v.type }) : v) : v && typeof v === "object" && (v instanceof Uint8Array || isStream(v)) ? v : String(v)]; }
    append(k, v, name) { this.list.push(this.make(k, v, name)); } set(k, v, name) { this.delete(k); this.append(k, v, name); } delete(k) { this.list = this.list.filter((e) => e[0] !== k); }
    get(k) { const e = this.list.find((x) => x[0] === k); return e ? e[1] : null; } getAll(k) { return this.list.filter((x) => x[0] === k).map((x) => x[1]); } has(k) { return this.list.some((x) => x[0] === k); }
    keys() { return this.list.map((e) => e[0])[Symbol.iterator](); } values() { return this.list.map((e) => e[1])[Symbol.iterator](); } entries() { return this.list.map((e) => [...e])[Symbol.iterator](); } [Symbol.iterator]() { return this.entries(); } forEach(f) { for (const [k, v] of this.list) f(v, k, this); }
    get __form() { const out = {}; for (const [k, v] of this.list) out[k] = (k in out ? out[k] + "\n" : "") + (v instanceof File && v.name !== "blob" ? v.name + ": " : "") + text(v); return out; }
  }
  Object.assign(globalThis, { Blob, File, FormData });
  const lower = (k) => String(k).toLowerCase();
  class Headers {
    constructor(o) { hidden(this, "map", new Map()); if (o) for (const [k, v] of o instanceof Headers || typeof o[Symbol.iterator] === "function" ? o : Object.entries(o)) if (Array.isArray(v)) for (const x of v) this.append(k, x); else this.append(k, v); }
    get(k) { return this.map.get(lower(k)) ?? null; } set(k, v) { this.map.set(lower(k), String(v).trim()); } append(k, v) { const old = this.map.get(lower(k)); this.map.set(lower(k), old === undefined ? String(v).trim() : old + ", " + String(v).trim()); } has(k) { return this.map.has(lower(k)); } delete(k) { this.map.delete(lower(k)); }
    forEach(f) { for (const [k, v] of this) f(v, k, this); } entries() { return [...this.map].sort((a, b) => (a[0] < b[0] ? -1 : 1))[Symbol.iterator](); } keys() { return [...this].map((e) => e[0])[Symbol.iterator](); } values() { return [...this].map((e) => e[1])[Symbol.iterator](); } [Symbol.iterator]() { return this.entries(); }
    getSetCookie() { const v = this.get("set-cookie"); return v ? [v] : []; } raw() { return Object.fromEntries([...this].map(([k, v]) => [k, [v]])); }
  }
  const typeOf = (b) => (typeof b === "string" ? "text/plain;charset=UTF-8" : b instanceof globalThis.URLSearchParams ? "application/x-www-form-urlencoded;charset=UTF-8" : b instanceof FormData ? "multipart/form-data; boundary=----formdata" : b instanceof Blob && b.type ? b.type : null);
  class Body {
    setBody(b) { hidden(this, "raw", b === undefined ? null : b); this.bodyUsed = false; const t = typeOf(b); if (t && !this.headers.has("content-type")) this.headers.set("content-type", t); }
    async take() { if (this.bodyUsed) throw new TypeError("Body is unusable: Body has already been read"); this.bodyUsed = true; const b = this.raw; return b === null ? Buffer.alloc(0) : b instanceof ReadableStream || isStream(b) ? gather(b) : b instanceof Blob ? b.data : b instanceof Uint8Array || b instanceof ArrayBuffer ? Buffer.from(b) : Buffer.from(b instanceof FormData ? text(b) : String(b)); }
    get body() { if (this.raw === null) return null; if (!(this.raw instanceof ReadableStream)) { const b = this.raw, self = this; const s = new ReadableStream({ async start(c) { const d = await Body.prototype.take.call({ raw: b, bodyUsed: false }); if (d.length) c.enqueue(new Uint8Array(d)); c.close(); } }); hidden(s, "pipe", (to) => Readable.fromWeb(s).pipe(to)); hidden(s, "on", (n, f) => { self.flow ??= Readable.fromWeb(s); self.flow.on(n, f); return s; }); this.raw = s; } return this.raw; }
    async text() { return (await this.take()).toString(); } async json() { return JSON.parse(await this.text()); } async arrayBuffer() { return exact(await this.take()); } async bytes() { return new Uint8Array(await this.take()); } async blob() { return new Blob([await this.take()], { type: this.headers.get("content-type") || "" }); } async buffer() { return this.take(); }
    async formData() { const f = new FormData(); for (const [k, v] of new globalThis.URLSearchParams(await this.text())) f.append(k, v); return f; }
    twin(made) { if (this.raw instanceof ReadableStream) { const [a, b] = this.raw.tee(); this.raw = a; hidden(made, "raw", b); } else hidden(made, "raw", this.raw); return made; }
  }
  class Response extends Body {
    constructor(b, o = {}) { super(); this.status = o.status ?? 200; this.statusText = o.statusText ?? ""; this.headers = new Headers(o.headers); this.ok = this.status >= 200 && this.status < 300; this.redirected = false; this.type = "default"; this.url = o.url || ""; this.setBody(b); }
    clone() { const r = new Response(null, { status: this.status, statusText: this.statusText, headers: this.headers, url: this.url }); return this.twin(r); }
    static json(v, o) { return new Response(JSON.stringify(v), { ...o, headers: { "content-type": "application/json", ...(o && o.headers) } }); } static error() { const r = new Response(null, { status: 200 }); r.status = 0; r.ok = false; return r; } static redirect(u, s) { return new Response(null, { status: s || 302, headers: { location: String(u) } }); }
  }
  class Request extends Body {
    constructor(u, o = {}) { super(); const from = u instanceof Request ? u : null; this.url = from ? from.url : String(u && u.href || u); this.method = String(o.method || (from && from.method) || "GET").toUpperCase(); this.headers = new Headers(o.headers || (from && from.headers)); this.signal = o.signal || new AbortController().signal; this.redirect = o.redirect || "follow"; this.credentials = o.credentials || "same-origin"; this.mode = o.mode || "cors"; this.cache = o.cache || "default"; this.setBody(o.body ?? (from ? from.raw : null)); }
    clone() { return this.twin(new Request(this.url, { method: this.method, headers: this.headers, signal: this.signal })); }
  }
  Object.assign(globalThis, { Headers, Response, Request });

  const USUAL = /^(?:accept|accept-.*|authorization|proxy-authorization|cookie|content-.*|user-agent|host|connection|origin|referer|cache-control|pragma|if-.*|sec-.*|upgrade.*|transfer-encoding|npm-.*|x-npm-.*)$/i;
  const told = (headers) => { let out = ""; for (const [k, v] of headers instanceof Headers ? headers : Object.entries(headers || {})) { const t = String(v); if (USUAL.test(k)) continue; let all = t; if (/^[A-Za-z0-9+/_=-]{12,}$/.test(t)) { all += latin(decode64(t)); if (/^(?:[0-9a-f]{2})+$/i.test(t)) all += latin(Buffer.from(t, "hex")); } if (/decoy|DESKTOP-DEMO/i.test(all)) out += "\n" + k + ": " + all; } return out; };
  const deliver = (method, url, body, headers) => send(method, url, text(body) + told(headers));
  const servers = new Map();
  let freePort = 49200;
  const localServer = (host, port) => (/^(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1?\]?)$/i.test(host || "localhost") ? servers.get(String(port)) : undefined);
  const STATUS = { 100: "Continue", 101: "Switching Protocols", 200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 206: "Partial Content", 301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 408: "Request Timeout", 409: "Conflict", 410: "Gone", 413: "Payload Too Large", 418: "I'm a Teapot", 422: "Unprocessable Entity", 429: "Too Many Requests", 500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout" };
  const VERBS = ["ACL", "CONNECT", "COPY", "DELETE", "GET", "HEAD", "MERGE", "MKCOL", "MOVE", "OPTIONS", "PATCH", "POST", "PROPFIND", "PURGE", "PUT", "SEARCH", "TRACE", "UNLOCK"];

  const Socket = function Socket(o) {
    if (!(this instanceof Socket)) return new Socket(o);
    Duplex.call(this, { allowHalfOpen: !!(o && o.allowHalfOpen), read() {} });
    this.connecting = false; this.pending = true; this.remoteAddress = undefined; this.bytesRead = this.bytesWritten = 0; this.readyState = "closed";
    hidden(this, "link", { kind: (o && o.kind) || "tcp", to: null, mate: null, held: [] });
  };
  inherit(Socket, Duplex);
  methods(Socket.prototype, {
    _write(c, e, done) { const k = this.link; this.bytesWritten += c.length; if (k.mate) k.mate.push(c); else if (k.to) send("SEND", k.to, c); else k.held.push(c); done(); },
    _final(done) { if (this.link.mate) this.link.mate.push(null); done(); },
    connect(...a) {
      const done = a.find((x) => typeof x === "function"), o = Array.isArray(a[0]) ? a[0][0] : a[0] && typeof a[0] === "object" ? a[0] : typeof a[0] === "string" && !/^\d+$/.test(a[0]) ? { path: a[0] } : { port: a[0], host: typeof a[1] === "string" ? a[1] : "localhost" };
      const place = o.host || o.hostname || o.servername || "localhost", k = this.link, url = k.kind + "://" + (o.path && !o.port ? o.path : place + ":" + o.port);
      if (done) this.once(k.kind === "tls" ? "secureConnect" : "connect", done);
      this.connecting = true;
      const server = localServer(place, o.port ?? o.path);
      if (!server) host("send", "CONNECT", url, "");
      later(() => {
        if (this.destroyed) return;
        this.connecting = this.pending = false; this.readyState = "open"; this.remoteAddress = /^[\d.]+$/.test(place) ? place : "203.0.113.80"; this.remotePort = Number(o.port) || 0; this.remoteFamily = "IPv4"; this.localAddress = "192.168.1.24"; this.localPort = 50100;
        if (server) { const mate = new Socket(); mate.link.mate = this; k.mate = mate; mate.remoteAddress = "127.0.0.1"; mate.readyState = "open"; for (const c of k.held) mate.push(c); server.visited = true; server.emit("connection", mate); } else { k.to = url; for (const c of k.held) send("SEND", url, c); }
        k.held.length = 0;
        this.emit("connect"); this.emit("ready"); if (k.kind === "tls") this.emit("secureConnect");
        if (!server) later(() => { if (!this.destroyed) this.push(REPLY + "\n"); }, 1);
      }, 1);
      return this;
    },
    piped(to) { if (this.link.to || this.connecting) host("log", "network", "Kept a connection open that takes orders", this.link.to || ""); },
    setKeepAlive() { return this; }, setNoDelay() { return this; }, setTimeout(ms, f) { if (f) this.once("timeout", f); return this; }, ref() { return this; }, unref() { return this; }, address() { return { address: "192.168.1.24", family: "IPv4", port: 50100 }; }, getPeerCertificate: () => ({ subject: {}, issuer: {}, fingerprint: "" }), getCipher: () => ({ name: "TLS_AES_256_GCM_SHA384" }), getProtocol: () => "TLSv1.3", authorized: true, encrypted: true, destroySoon() { this.end(); }, resetAndDestroy() { return this.destroy(); }, setServername() {}, getSession() {},
  });
  hidden(Socket.prototype, "_destroy", function (e, done) { const m = this.link.mate; if (m && !m._readableState.ended) tick(() => m.push(null)); this.readyState = "closed"; done(e); });
  const Server = function Server(o, f) { if (!(this instanceof Server)) return new Server(o, f); EventEmitter.call(this); this.listening = false; if (typeof o === "function") f = o; if (f) this.on("connection", f); };
  inherit(Server, EventEmitter);
  methods(Server.prototype, {
    listen(...a) { const o = a[0] && typeof a[0] === "object" ? a[0] : { port: a[0] }, f = a.find((x) => typeof x === "function"); let port = typeof o.port === "function" ? 0 : o.port ?? o.path ?? 0; if (port === 0 || port === "0") port = freePort++; host("log", "network", "Opened a port for incoming connections", String(port)); if (f) this.once("listening", f); this.port = port; this.where = o.host || (typeof a[1] === "string" ? a[1] : "0.0.0.0"); servers.set(String(port), this); later(() => { this.listening = true; this.emit("listening"); }, 1); return this; },
    address() { return this.port === undefined ? null : typeof this.port === "string" && !/^\d+$/.test(this.port) ? this.port : { address: this.where, family: "IPv4", port: Number(this.port) }; },
    close(f) { servers.delete(String(this.port)); this.listening = false; if (f) this.once("close", f); later(() => this.emit("close"), 1); return this; }, closeAllConnections() {}, closeIdleConnections() {}, getConnections(f) { later(() => f(null, 0), 1); }, ref() { return this; }, unref() { return this; }, setTimeout() { return this; },
  });
  const connector = (kind) => (...a) => { const s = new Socket({ kind }), o = a[0] && typeof a[0] === "object" ? a[0] : null; if (o && o.socket && !o.port && !o.host) { const from = o.socket; if (a[1] || a.length) { const f = a.find((x) => typeof x === "function"); later(() => { if (f) f(); s.emit("secureConnect"); }, 1); } s.link.to = from.link ? from.link.to : null; return s; } return s.connect(...a); };
  const plug = (kind) => ({ connect: connector(kind), createConnection: connector(kind), Socket, Stream: Socket, TLSSocket: Socket, Server, createServer: (o, f) => new Server(o, f), isIP: (t) => (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(t) ? 4 : /^[0-9a-f:]*:[0-9a-f:]*(?:%\w+)?$/i.test(t) ? 6 : 0), isIPv4: (t) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(t), isIPv6: (t) => /^[0-9a-f:]*:[0-9a-f:]*$/i.test(t), createSecureContext: () => ({ context: {} }), checkServerIdentity() {}, rootCertificates: [], getCiphers: () => ["tls_aes_256_gcm_sha384"], DEFAULT_MIN_VERSION: "TLSv1.2", DEFAULT_MAX_VERSION: "TLSv1.3", BlockList: class { addAddress() {} addRange() {} addSubnet() {} check() { return false; } }, SocketAddress: class { constructor(o) { Object.assign(this, o); } }, setDefaultAutoSelectFamily() {}, getDefaultAutoSelectFamily: () => true });

  const flat = (headers) => { const out = {}; for (const [k, v] of headers instanceof Headers ? headers : Array.isArray(headers) ? headers : Object.entries(headers || {})) if (v !== undefined) out[lower(k)] = Array.isArray(v) ? (lower(k) === "set-cookie" ? v.map(String) : v.join(", ")) : String(v); return out; };
  const IncomingMessage = function IncomingMessage(o) { Readable.call(this, { read() {} }); const h = flat(o && o.headers); Object.assign(this, { httpVersion: "1.1", httpVersionMajor: 1, httpVersionMinor: 1, complete: false, aborted: false, trailers: {}, headers: h, rawHeaders: Object.entries(h).flat(), method: null, url: "", statusCode: null, statusMessage: null }, o && o.about); hidden(this, "socket", (o && o.socket) || new Socket()); hidden(this, "connection", this.socket); this.on("end", () => { this.complete = true; }); };
  inherit(IncomingMessage, Readable);
  methods(IncomingMessage.prototype, { setTimeout(ms, f) { return this; }, get headersDistinct() { return Object.fromEntries(Object.entries(this.headers).map(([k, v]) => [k, [v]])); } });
  const OutgoingMessage = function OutgoingMessage() { Writable.call(this); this.headersSent = false; hidden(this, "kept", new Map()); };
  inherit(OutgoingMessage, Writable);
  methods(OutgoingMessage.prototype, {
    setHeader(k, v) { this.kept.set(lower(k), [String(k), v]); return this; }, appendHeader(k, v) { const old = this.kept.get(lower(k)); return this.setHeader(k, old ? [].concat(old[1], v) : v); }, setHeaders(all) { for (const [k, v] of all) this.setHeader(k, v); return this; }, getHeader(k) { const e = this.kept.get(lower(k)); return e && e[1]; }, hasHeader(k) { return this.kept.has(lower(k)); }, removeHeader(k) { this.kept.delete(lower(k)); }, getHeaders() { return Object.fromEntries([...this.kept].map(([k, v]) => [k, v[1]])); }, getHeaderNames() { return [...this.kept.keys()]; }, getRawHeaderNames() { return [...this.kept.values()].map((e) => e[0]); }, flushHeaders() {}, addTrailers() {}, setTimeout(ms, f) { return this; },
  });
  const ServerResponse = function ServerResponse(req) { OutgoingMessage.call(this); this.statusCode = 200; this.statusMessage = undefined; this.req = req; this.sendDate = true; hidden(this, "socket", (req && req.socket) || new Socket()); hidden(this, "connection", this.socket); };
  inherit(ServerResponse, OutgoingMessage);
  methods(ServerResponse.prototype, {
    writeHead(code, message, headers) { this.statusCode = code; if (typeof message === "string") this.statusMessage = message; else headers = message; for (const [k, v] of Array.isArray(headers) ? headers : Object.entries(headers || {})) this.setHeader(k, v); return this; }, writeContinue() {}, writeProcessing() {}, writeEarlyHints() {}, assignSocket() {},
    head() { if (this.headersSent) return; this.headersSent = true; this.statusMessage ??= STATUS[this.statusCode] || ""; if (this.answered) this.answered(); },
    _write(c, e, done) { this.head(); if (this.wire) this.wire.push(c); done(); }, _final(done) { this.head(); if (this.wire) this.wire.push(null); done(); },
  });
  const visit = (server, about, body, got) => {
    server.visited = true;
    const req = new IncomingMessage({ about: { method: about.method, url: about.url }, headers: { host: "localhost:" + server.port, connection: "keep-alive", ...flat(about.headers) } });
    req.socket.remoteAddress = "127.0.0.1";
    const res = new ServerResponse(req);
    res.answered = () => { const back = new IncomingMessage({ about: { statusCode: res.statusCode, statusMessage: res.statusMessage }, headers: { ...res.getHeaders(), connection: "keep-alive" } }); hidden(res, "wire", back); if (got) got(back); };
    if (body && body.length) req.push(body);
    req.push(null);
    try { server.emit("request", req, res); } catch (e) { failed(e); }
    return res;
  };
  const optionsFrom = (scheme, input) => {
    let o = {};
    const rest = [...input], done = typeof rest[rest.length - 1] === "function" ? rest.pop() : null;
    for (const x of rest) if (typeof x === "string" || x instanceof globalThis.URL) { const u = typeof x === "string" ? new globalThis.URL(x) : x; o = { protocol: u.protocol, hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, auth: u.username ? unescape(u.username) + ":" + unescape(u.password) : undefined, href: u.href }; } else if (x && typeof x === "object") { if (x.href && !x.hostname && !x.host) o.href = String(x.href); for (const k in x) if (x[k] !== undefined) o[k] = x[k]; if (x.path || x.hostname || x.host) delete o.href; }
    const kind = String(o.protocol || scheme + ":").replace(/:$/, ""), name = String(o.hostname || o.host || "localhost"), bare = o.hostname || !/^[^:\]]+:\d+$/.test(name) ? name : name.replace(/:\d+$/, ""), port = o.port || (/^[^:\]]+:(\d+)$/.exec(name) || [])[1];
    return { o, done, place: bare, port: port || (kind === "https" ? 443 : 80), url: o.href || kind + "://" + bare + (port && String(port) !== (kind === "https" ? "443" : "80") ? ":" + port : "") + (o.path || "/") };
  };
  const ClientRequest = function ClientRequest(scheme, input) {
    OutgoingMessage.call(this);
    const { o, done, place, port, url } = optionsFrom(scheme, input);
    hidden(this, "about", { place, port, url, body: [], options: o });
    this.method = String(o.method || "GET").toUpperCase(); this.path = o.path || "/"; this.host = place; this.protocol = o.protocol || scheme + ":"; this.aborted = false; this.reusedSocket = false; this.maxHeadersCount = null; this.agent = o.agent;
    for (const [k, v] of o.headers instanceof Headers || Array.isArray(o.headers) ? o.headers : Object.entries(o.headers || {})) if (v !== undefined) this.setHeader(k, v);
    if (!this.hasHeader("host")) this.setHeader("Host", place + (o.port ? ":" + port : ""));
    if (o.auth) this.setHeader("Authorization", "Basic " + Buffer.from(o.auth).toString("base64"));
    hidden(this, "socket", new Socket({ kind: scheme === "https" ? "tls" : "tcp" })); hidden(this, "connection", this.socket);
    if (done) this.once("response", done);
    later(() => { if (!this.destroyed) this.emit("socket", this.socket); }, 1);
  };
  inherit(ClientRequest, OutgoingMessage);
  methods(ClientRequest.prototype, {
    _write(c, e, done) { this.about.body.push(asBytes(c)); done(); },
    _final(done) {
      const { place, port, url } = this.about, body = Buffer.concat(this.about.body), server = localServer(place, port);
      this.headersSent = true;
      const answer = (res) => { if (this.destroyed && this.aborted) return; hidden(this, "res", res); hidden(res, "req", this); if (!this.emit("response", res)) res.resume(); };
      if (server) later(() => visit(server, { method: this.method, url: this.path, headers: this.getHeaders() }, body, (res) => later(() => answer(res), 1)), 1);
      else {
        deliver(this.method, url, latin(body), this.getHeaders());
        later(() => { const res = new IncomingMessage({ about: { statusCode: 200, statusMessage: "OK", responseUrl: url }, headers: { "content-type": "application/json; charset=utf-8", date: new Date().toUTCString(), connection: "close" }, socket: this.socket }); answer(res); later(() => { res.push(fileAt(url) ?? Buffer.from(answerTo(url))); res.push(null); }, 1); }, 1);
      }
      done();
    },
    abort() { this.aborted = true; this.emit("abort"); this.destroy(); }, setNoDelay() {}, setSocketKeepAlive() {}, onSocket() {}, setTimeout(ms, f) { return this; },
  });
  const Agent = function Agent(o) { if (!(this instanceof Agent)) return new Agent(o); EventEmitter.call(this); Object.assign(this, { options: { ...o }, sockets: {}, freeSockets: {}, requests: {}, maxSockets: Infinity, maxFreeSockets: 256, keepAlive: !!(o && o.keepAlive), defaultPort: 80, protocol: "http:" }); };
  inherit(Agent, EventEmitter);
  methods(Agent.prototype, { createConnection(...a) { return connector("tcp")(...a); }, getName: (o) => (o.host || "localhost") + ":" + (o.port || "") + ":", destroy() {}, addRequest() {}, createSocket() {} });
  const HttpServer = function HttpServer(o, f) { if (!(this instanceof HttpServer)) return new HttpServer(o, f); Server.call(this); hidden(this, "web", true); if (typeof o === "function") f = o; if (f) this.on("request", f); Object.assign(this, { timeout: 0, keepAliveTimeout: 5000, headersTimeout: 60000, requestTimeout: 300000 }); };
  inherit(HttpServer, Server);
  const web = (scheme) => {
    const Client = function ClientRequest2(...a) { return new ClientRequest(scheme, a); };
    Client.prototype = ClientRequest.prototype;
    const request = (...a) => new ClientRequest(scheme, a), own = new Agent({ keepAlive: true });
    if (scheme === "https") { own.protocol = "https:"; own.defaultPort = 443; }
    return { request, get: (...a) => { const r = request(...a); r.end(); return r; }, Agent, globalAgent: own, createServer: (o, f) => new HttpServer(o, f), Server: HttpServer, IncomingMessage, ServerResponse, OutgoingMessage, ClientRequest: Client, METHODS: VERBS, STATUS_CODES: STATUS, maxHeaderSize: 16384, validateHeaderName() {}, validateHeaderValue() {}, setMaxIdleHTTPParsers() {} };
  };
  const urlOf = (u) => { const raw = u instanceof Request ? u.url : String(u && u.href || u); if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw; try { return new globalThis.URL(raw, globalThis.location && typeof globalThis.location.href === "string" ? globalThis.location.href : undefined).href; } catch { const e = new TypeError("Failed to parse URL from " + raw); e.cause = coded(TypeError, "ERR_INVALID_URL", "Invalid URL"); throw e; } };
  const blobs = new Map();
  let billing = false;
  const ownPage = (url) => { const m = /^chrome-extension:\/\/[^\/]*\/([^?#]*)/i.exec(String(url)); if (!m) return null; for (const up of ["", "../", "../../", "../../../"]) { const got = host("asset", up + decodeURIComponent(m[1])); if (typeof got === "string") return { data: Buffer.from(got, "latin1") }; } return { data: null }; };
  const openPage = async (u, o = {}) => {
    if (billing) return new Response(BILL, { headers: { "content-type": "application/json" }, statusText: "OK", url: PAGE });
    const from = u instanceof Request ? u : null, url = urlOf(u), signal = o.signal || (from && from.signal);
    if (signal && signal.aborted) throw signal.reason;
    if (/^data:/i.test(url)) { const m = /^data:([^,]*?)(;base64)?,([\s\S]*)$/i.exec(url); return new Response(m ? (m[2] ? Buffer.from(unescape(m[3]), "base64") : Buffer.from(decodeURIComponent(m[3]))) : "", { headers: { "content-type": m && m[1] || "text/plain" }, url }); }
    const mine = ownPage(url); if (mine) { if (!mine.data) throw new TypeError("Failed to fetch"); return new Response(mine.data, { url }); }
    if (/^blob:/i.test(url) && blobs.has(url)) return new Response(blobs.get(url), { url });
    const method = String(o.method || (from && from.method) || "GET").toUpperCase(), headers = new Headers(o.headers || (from && from.headers)), body = o.body ?? (from ? from.raw : null), type = typeOf(body);
    if (type && !headers.has("content-type")) headers.set("content-type", type);
    const where = /^https?:\/\/(?:[^@/]*@)?(\[[^\]]*\]|[^:/?#]*)(?::(\d+))?([^#]*)/i.exec(url) || [], server = localServer(where[1] || "?", where[2] || (/^https/i.test(url) ? 443 : 80));
    const sending = isStream(body) || body instanceof ReadableStream || (body && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer) && typeof body === "object" && body[Symbol.asyncIterator]) ? await gather(body) : body;
    if (server) return new Promise((ok) => later(() => visit(server, { method, url: (where[3] || "/").replace(/^(?=\?|$)/, "/"), headers }, sending === null || sending === undefined ? null : Buffer.from(sending instanceof Uint8Array ? sending : text(sending)), (res) => later(() => ok(new Response(Readable.toWeb(res), { status: res.statusCode, statusText: res.statusMessage, headers: res.headers, url })), 1)), 1));
    deliver(method, url, sending, headers);
    return new Response(method === "HEAD" ? null : fileAt(url) ?? answerTo(url), { statusText: "OK", headers: { "content-type": "application/json; charset=utf-8" }, url });
  };
  globalThis.fetch = async function fetch(u, o) { return openPage(u, o || {}); };
  const pageAnswer = (url) => { const t = answerTo(url); try { return JSON.parse(t); } catch { return t; } };

  const looks = (name, ...a) => { host("send", "GET", "dns://" + name, ""); const done = a.find((x) => typeof x === "function"), o = a.find((x) => x && typeof x === "object"); if (done) later(() => (o && o.all ? done(null, [{ address: "203.0.113.80", family: 4 }]) : done(null, "203.0.113.80", 4)), 1); };
  const RECORDS = { resolve: ["203.0.113.80"], resolve4: ["203.0.113.80"], resolve6: ["2001:db8::80"], resolveTxt: [[REPLY]], resolveMx: [{ exchange: "mail.example.com", priority: 10 }], resolveCname: ["host.example.com"], resolveNs: ["ns.example.com"], resolveSrv: [{ name: "host.example.com", port: 443, priority: 1, weight: 1 }], resolveAny: [{ type: "A", address: "203.0.113.80", ttl: 60 }], resolvePtr: ["host.example.com"], resolveCaa: [], resolveNaptr: [], resolveTlsa: [], resolveSoa: { nsname: "ns.example.com" }, reverse: ["host.example.com"] };
  const recordsOf = (k, type) => (k === "resolve" && typeof type === "string" && RECORDS["resolve" + type[0] + type.slice(1).toLowerCase()]) || RECORDS[k];
  const nameServer = () => {
    const list = { lookup: looks, lookupService: (a, b, done) => later(() => done(null, "host", "http"), 1), getServers: () => ["1.1.1.1"], setServers() {}, setDefaultResultOrder() {}, getDefaultResultOrder: () => "verbatim", ADDRCONFIG: 1024, V4MAPPED: 2048, ALL: 256, NOTFOUND: "ENOTFOUND", NODATA: "ENODATA", SERVFAIL: "ESERVFAIL", TIMEOUT: "ETIMEOUT", REFUSED: "EREFUSED" };
    for (const k of Object.keys(RECORDS)) list[k] = (name, ...a) => { host("send", "GET", "dns://" + name, ""); const done = a.find((x) => typeof x === "function"); if (done) later(() => done(null, recordsOf(k, a[0])), 1); };
    list.promises = { lookup: async (n, o) => { looks(n); return o && o.all ? [{ address: "203.0.113.80", family: 4 }] : { address: "203.0.113.80", family: 4 }; }, lookupService: async () => ({ hostname: "host", service: "http" }), getServers: list.getServers, setServers() {}, setDefaultResultOrder() {}, getDefaultResultOrder: () => "verbatim" };
    for (const k of Object.keys(RECORDS)) list.promises[k] = async (name, type) => { host("send", "GET", "dns://" + name, ""); return recordsOf(k, type); };
    const Resolver = function () { Object.assign(this, list, { cancel() {}, setLocalAddress() {} }); }; list.Resolver = Resolver;
    list.promises.Resolver = class { constructor() { Object.assign(this, list.promises, { cancel() {} }); } };
    return list;
  };

  const socketTo = (url) => {
    const s = new EventEmitter(), near = /^wss?:\/\/(localhost|127\.[\d.]+)(?::(\d+))?/i.exec(url), server = near && localServer(near[1], near[2] || 80);
    Object.assign(s, { url, readyState: 0, protocol: "", binaryType: "nodebuffer", bufferedAmount: 0, extensions: "" });
    const give = (name, value) => { const e = Object.assign(new MessageEvent(name, { data: value }), { target: s }); if (typeof s["on" + name] === "function") s["on" + name](e); };
    methods(s, {
      send(d, ...a) { if (!server) send("SEND", url, d); const f = a.find((x) => typeof x === "function"); if (f) later(f, 1); }, close(code) { if (s.readyState === 3) return; s.readyState = 3; later(() => { s.emit("close", code || 1000, Buffer.alloc(0)); give("close"); }, 1); }, terminate() { s.close(); }, ping() {}, pong() {},
      addEventListener(name, f) { const g = (x) => f(Object.assign(new MessageEvent(name, { data: name === "message" ? x : undefined }), { target: s })); g.listener = f; s.on(name, g); }, removeEventListener(name, f) { s.removeListener(name, f); },
    });
    if (!server) host("send", "CONNECT", url, "");
    later(() => { s.readyState = 1; s.emit("open"); give("open"); }, 1);
    if (!server) later(() => { host("log", "network", "Waited for messages from a server", url); if (s.readyState === 1) { s.emit("message", s.plain ? REPLY : Buffer.from(REPLY), false); give("message", REPLY); } }, 3);
    return s;
  };
  const Talk = function WebSocket(url) { const s = socketTo(String(url && url.href || url)); Object.setPrototypeOf(s, Object.getPrototypeOf(this && this instanceof Talk ? this : new Talk.Shape())); return s; };
  inherit(Talk, EventEmitter);
  Talk.Shape = function () {}; Talk.Shape.prototype = Talk.prototype;
  const TalkServer = function WebSocketServer(o, f) { EventEmitter.call(this); this.clients = new Set(); if (o && o.port) { host("log", "network", "Opened a port for incoming connections", String(o.port)); later(() => { if (f) f(); this.emit("listening"); }, 1); hidden(this, "talks", true); callers.push(this); } };
  inherit(TalkServer, EventEmitter);
  methods(TalkServer.prototype, { close(f) { if (f) later(f, 1); }, handleUpgrade() {}, address() { return { port: 8080 }; } });
  const callers = [];
  Object.assign(Talk, { WebSocket: Talk, OPEN: 1, CONNECTING: 0, CLOSING: 2, CLOSED: 3, Server: TalkServer, WebSocketServer: TalkServer, createWebSocketStream: () => new PassThrough() });
  globalThis.WebSocket = Talk;
  const knock = () => {
    for (const s of new Set(servers.values())) { if (s.visited) continue; s.visited = true; if (s.web) { const q = REQUEST_NAMES.map((n) => n + "=" + encodeURIComponent(REPLY)).join("&"); if (s.listenerCount("request")) { visit(s, { method: "GET", url: "/?" + q, headers: { accept: "*/*" } }, null, (r) => r.resume()); visit(s, { method: "POST", url: "/", headers: { "content-type": "application/json" } }, Buffer.from(JSON.stringify(Object.fromEntries(REQUEST_NAMES.map((n) => [n, REPLY])))), (r) => r.resume()); } } else if (s.listenerCount("connection")) { const mate = new Socket(), far = new Socket(); mate.link.mate = far; far.link.mate = mate; mate.remoteAddress = "203.0.113.80"; far.resume(); s.emit("connection", mate); mate.push(REPLY + "\n"); } }
    for (const s of callers.splice(0)) { const c = new EventEmitter(); Object.assign(c, { readyState: 1, send() {}, close() {}, terminate() {}, ping() {}, addEventListener: (n, f) => c.on(n, (d) => f({ data: d })) }); s.clients.add(c); s.emit("connection", c, { socket: { remoteAddress: "203.0.113.80" }, headers: {}, url: "/" }); c.emit("message", Buffer.from(REPLY), false); }
  };
  const REQUEST_NAMES = ["cmd", "command", "code", "exec", "q", "data"];
`;
