export const JS_STREAMS = String.raw`
  const ticks = [];
  let ticking = false;
  const failed = (e) => { const p = globalThis.process; if (p && p.listenerCount && p.listenerCount("uncaughtException")) p.emit("uncaughtException", e, "uncaughtException"); else later(() => { throw e; }, 0); };
  const drainTicks = () => { ticking = false; while (ticks.length) { const [f, a] = ticks.shift(); try { f(...a); } catch (e) { failed(e); } } };
  const tick = (f, ...a) => { ticks.push([f, a]); if (!ticking) { ticking = true; Promise.resolve().then(drainTicks); } };
  const coded = (Kind, code, message) => { const e = new Kind(message); e.code = code; Object.defineProperty(e, "name", { value: Kind.name, configurable: true, writable: true }); return e; };
  const hidden = (o, k, value) => Object.defineProperty(o, k, { value, writable: true, configurable: true, enumerable: false });
  const inherit = (a, b) => { Object.setPrototypeOf(a.prototype, b.prototype); Object.setPrototypeOf(a, b); };
  const methods = (o, list) => { for (const k of Reflect.ownKeys(list)) { const d = Object.getOwnPropertyDescriptor(list, k); d.enumerable = false; Object.defineProperty(o, k, d); } return o; };

  const listOf = (self) => { if (!Object.prototype.hasOwnProperty.call(self, "_events") || !self._events) self._events = Object.create(null); return self._events; };
  const EventEmitter = function EventEmitter() { EventEmitter.init.call(this); };
  EventEmitter.init = function () { listOf(this); };
  const attach = (self, name, f, first) => { if (typeof f !== "function") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "listener" argument must be of type function. Received ' + (f === null ? "null" : typeof f)); const all = listOf(self); if (all.newListener) self.emit("newListener", name, f.listener || f); const old = all[name] || []; all[name] = first ? [f, ...old] : [...old, f]; return self; };
  const single = (self, name, f) => { const g = function (...a) { self.removeListener(name, g); return f.apply(this, a); }; g.listener = f; return g; };
  Object.assign(EventEmitter.prototype, {
    on(name, f) { return attach(this, name, f); }, addListener(name, f) { return this.on(name, f); }, prependListener(name, f) { return attach(this, name, f, true); },
    once(name, f) { return this.on(name, single(this, name, f)); }, prependOnceListener(name, f) { return attach(this, name, single(this, name, f), true); },
    off(name, f) { return this.removeListener(name, f); },
    removeListener(name, f) { const all = listOf(this), old = all[name]; if (!old) return this; const at = old.findLastIndex((x) => x === f || x.listener === f); if (at < 0) return this; const rest = old.filter((_, i) => i !== at); if (rest.length) all[name] = rest; else delete all[name]; if (all.removeListener) this.emit("removeListener", name, f); return this; },
    removeAllListeners(name) { if (name === undefined) this._events = Object.create(null); else delete listOf(this)[name]; return this; },
    emit(name, ...a) { const all = listOf(this)[name]; if (!all) { if (name !== "error") return false; if (a[0] instanceof Error) throw a[0]; const e = coded(Error, "ERR_UNHANDLED_ERROR", "Unhandled error. (" + String(a[0]) + ")"); e.context = a[0]; throw e; } for (const f of all) f.apply(this, a); return true; },
    listeners(name) { return (listOf(this)[name] || []).map((f) => f.listener || f); }, rawListeners(name) { return [...(listOf(this)[name] || [])]; }, listenerCount(name) { return (listOf(this)[name] || []).length; }, eventNames() { return Reflect.ownKeys(listOf(this)); },
    setMaxListeners(n) { hidden(this, "_maxListeners", n); return this; }, getMaxListeners() { return this._maxListeners === undefined ? EventEmitter.defaultMaxListeners : this._maxListeners; },
  });
  const events = EventEmitter;
  events.EventEmitter = events; events.defaultMaxListeners = 10; events.errorMonitor = Symbol("events.errorMonitor"); events.captureRejectionSymbol = Symbol.for("nodejs.rejection"); events.captureRejections = false; events.usingDomains = false;
  const hear = (from, name, f) => { if (typeof from.on === "function") { from.on(name, f); return () => from.removeListener(name, f); } from.addEventListener(name, f); return () => from.removeEventListener(name, f); };
  events.once = (from, name, options) => new Promise((ok, no) => { const signal = options && options.signal; if (signal && signal.aborted) { no(aborted(signal)); return; } const stop = [hear(from, name, (...a) => { done(); ok(a); })]; const done = () => { for (const f of stop) f(); }; if (name !== "error" && typeof from.on === "function") stop.push(hear(from, "error", (e) => { done(); no(e); })); if (signal) stop.push(hear(signal, "abort", () => { done(); no(aborted(signal)); })); });
  events.on = (from, name, options) => { const got = [], waiting = []; let broken = null, over = false; const give = (x) => { const w = waiting.shift(); if (w) w[0]({ value: x, done: false }); else got.push(x); }; const fail = (e) => { const w = waiting.shift(); if (w) w[1](e); else broken = e; }; const stop = [hear(from, name, (...a) => give(a))]; if (name !== "error" && typeof from.on === "function") stop.push(hear(from, "error", fail)); if (options && options.signal) stop.push(hear(options.signal, "abort", () => fail(aborted(options.signal)))); return { next: () => (got.length ? Promise.resolve({ value: got.shift(), done: false }) : broken ? Promise.reject(broken) : over ? Promise.resolve({ value: undefined, done: true }) : new Promise((ok, no) => waiting.push([ok, no]))), return: () => { over = true; for (const f of stop) f(); return Promise.resolve({ value: undefined, done: true }); }, throw: (e) => { fail(e); return Promise.resolve({ value: undefined, done: true }); }, [Symbol.asyncIterator]() { return this; } }; };
  events.getEventListeners = (e, n) => (e.listeners ? e.listeners(n) : []); events.listenerCount = (e, n) => e.listenerCount(n); events.setMaxListeners = (n, ...all) => { for (const e of all) if (e.setMaxListeners) e.setMaxListeners(n); if (!all.length) events.defaultMaxListeners = n; }; events.getMaxListeners = (e) => (e.getMaxListeners ? e.getMaxListeners() : 10); events.addAbortListener = (s, f) => { s.addEventListener("abort", f, { once: true }); return { [Symbol.dispose || "dispose"]() { s.removeEventListener("abort", f); } }; };
  events.EventEmitterAsyncResource = class extends EventEmitter {};
  const emitter = () => new EventEmitter();

  let happening;
  class FakeEvent { constructor(type, o = {}) { hidden(this, "about", {}); this.type = String(type); this.bubbles = !!o.bubbles; this.cancelable = !!o.cancelable; this.defaultPrevented = false; this.target = this.currentTarget = null; this.timeStamp = clock; for (const k of Object.keys(o)) if (!(k in this)) this[k] = o[k]; } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.about.halt = true; } stopImmediatePropagation() { this.about.stop = this.about.halt = true; } composedPath() { return [this.target]; } }
  hidden(FakeEvent, "name", "Event");
  class FakeTarget {
    addEventListener(name, f, o) { if (!f) return; if (!this.heard) hidden(this, "heard", {}); const all = (this.heard[name] ||= []); if (!all.some((x) => x.f === f)) all.push({ f, once: !!(o && o.once), capture: o === true || !!(o && o.capture) }); }
    removeEventListener(name, f) { if (this.heard && this.heard[name]) this.heard[name] = this.heard[name].filter((x) => x.f !== f); }
    dispatchEvent(event) { event.target ??= this; event.currentTarget = this; happening = event; for (const x of [...((this.heard && this.heard[event.type]) || [])]) { if (x.once) this.removeEventListener(event.type, x.f); try { if (typeof x.f === "function") x.f.call(this, event); else x.f.handleEvent(event); } catch (e) { failed(e); } if (event.about && event.about.stop) break; } if (typeof this["on" + event.type] === "function") this["on" + event.type](event); return !event.defaultPrevented; }
  }
  hidden(FakeTarget, "name", "EventTarget");
  class CustomEvent extends FakeEvent { constructor(t, o = {}) { super(t, o); this.detail = o.detail ?? null; } }
  class MessageEvent extends FakeEvent { constructor(t, o = {}) { super(t, o); this.data = o.data; this.origin = o.origin || ""; } }
  class ErrorEvent extends FakeEvent {} class CloseEvent extends FakeEvent {} class ProgressEvent extends FakeEvent {}
  Object.assign(globalThis, { Event: FakeEvent, EventTarget: FakeTarget, CustomEvent, MessageEvent, ErrorEvent, CloseEvent, ProgressEvent });
  const DOM_CODES = { AbortError: 20, TimeoutError: 23, DataCloneError: 25, NotFoundError: 8, SyntaxError: 12, InvalidStateError: 11 };
  globalThis.DOMException = class DOMException extends Error { constructor(m = "", name = "Error") { super(m); const label = typeof name === "string" ? name : (name && name.name) || "Error"; hidden(this, "name", label); hidden(this, "code", DOM_CODES[label] || 0); } };
  class AbortSignal extends FakeTarget { constructor() { super(); this.aborted = false; this.reason = undefined; this.onabort = null; } throwIfAborted() { if (this.aborted) throw this.reason; } static abort(r) { const c = new AbortController(); c.abort(r); return c.signal; } static timeout(ms) { const c = new AbortController(); globalThis.setTimeout(() => c.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), ms); return c.signal; } static any(list) { const c = new AbortController(); for (const s of list) { if (s.aborted) c.abort(s.reason); else s.addEventListener("abort", () => c.abort(s.reason)); } return c.signal; } }
  class AbortController { constructor() { this.signal = new AbortSignal(); } abort(reason) { const s = this.signal; if (s.aborted) return; s.aborted = true; s.reason = reason === undefined ? new DOMException("This operation was aborted", "AbortError") : reason; s.dispatchEvent(new FakeEvent("abort")); } }
  Object.assign(globalThis, { AbortController, AbortSignal });
  const aborted = (signal) => { const e = coded(Error, "ABORT_ERR", "The operation was aborted"); hidden(e, "name", "AbortError"); e.cause = signal && signal.reason; return e; };

  const Stream = function Stream(o) { EventEmitter.call(this, o); };
  inherit(Stream, EventEmitter);
  const asBytes = (d, encoding) => (typeof d === "string" ? Buffer.from(d, encoding) : Buffer.isBuffer(d) ? d : d instanceof Uint8Array || d instanceof ArrayBuffer ? Buffer.from(d) : d);
  const shutDown = (self) => { const r = self._readableState, w = self._writableState; if (r) r.destroyed = true; if (w) w.destroyed = true; };
  const life = {
    destroy(error, done) {
      const r = this._readableState, w = this._writableState, main = w || r;
      if (!main || main.destroyed) { if (typeof done === "function") tick(done, null); return this; }
      shutDown(this);
      if (error) { if (r) r.errored = error; if (w) w.errored = error; }
      const finish = (e) => { const bad = e || error; if (r) r.closed = true; if (w) w.closed = true; if (typeof done === "function") done(bad || null); tick(() => { if (bad && !main.told) { main.told = true; this.emit("error", bad); } this.emit("close"); }); };
      const begin = () => { try { this._destroy(error || null, finish); } catch (e) { finish(e); } };
      begin();
      return this;
    },
    _destroy(error, done) { done(error); },
    get destroyed() { const s = this._readableState || this._writableState; return !!(s && s.destroyed); }, set destroyed(v) { for (const s of [this._readableState, this._writableState]) if (s) s.destroyed = !!v; },
    get closed() { const s = this._writableState || this._readableState; return !!(s && s.closed); }, get errored() { const s = this._writableState || this._readableState; return (s && s.errored) || null; },
    [Symbol.asyncDispose || Symbol.for("asyncDispose")]() { this.destroy(); return Promise.resolve(); },
  };
  const maybeClose = (self) => { const r = self._readableState, w = self._writableState; if ((!r || r.endEmitted || (self.readable === false && !r.ended && r.never)) && (!w || w.finished) && (r || w).autoDestroy !== false) self.destroy(); };
  const Readable = function Readable(o) { if (!(this instanceof Readable)) return new Readable(o); beginReading(this, o); Stream.call(this, o); };
  const beginReading = (self, o) => {
    o = o || {};
    const objects = !!(o.objectMode || o.readableObjectMode);
    hidden(self, "_readableState", { buffer: [], length: 0, flowing: null, ended: false, endEmitted: false, reading: false, sync: false, objectMode: objects, highWaterMark: o.readableHighWaterMark ?? o.highWaterMark ?? (objects ? 16 : 65536), encoding: null, decoder: null, destroyed: false, closed: false, errored: null, pipes: [], autoDestroy: o.autoDestroy, waiting: false, told: false, pulled: 0 });
    if (o.encoding) self.setEncoding(o.encoding);
    if (typeof o.read === "function") self._read = o.read;
    if (typeof o.destroy === "function") self._destroy = o.destroy;
    if (typeof o.construct === "function") tick(() => o.construct.call(self, (e) => { if (e) self.destroy(e); }));
    if (o.signal) o.signal.addEventListener("abort", () => self.destroy(aborted(o.signal)));
  };
  inherit(Readable, Stream);
  const sizeOf = (s, c) => (s.objectMode ? 1 : c.length);
  const pull = (self) => { const s = self._readableState; if (s.reading || s.ended || s.destroyed || s.length >= s.highWaterMark) return; s.reading = true; s.sync = true; try { self._read(s.highWaterMark); } catch (e) { self.destroy(e); } s.sync = false; };
  const wakeReader = (self) => { const s = self._readableState; if (s.waiting) return; s.waiting = true; tick(() => { s.waiting = false; if (s.destroyed && !s.ended) return; if (s.flowing) flow(self); else if (s.length || s.ended) { if (listOf(self).readable) self.emit("readable"); if (s.ended && !s.length) endReading(self); } }); };
  const endReading = (self) => { const s = self._readableState; if (s.endEmitted || s.ending) return; s.ending = true; tick(() => { if (s.endEmitted || s.length || s.errored) { s.ending = false; return; } s.endEmitted = true; self.readable = false; self.emit("end"); const w = self._writableState; if (w && !w.ending && self.allowHalfOpen === false) self.end(); maybeClose(self); }); };
  const flow = (self) => { const s = self._readableState; while (s.flowing && !s.destroyed) { const c = self.read(); if (c === null) break; } };
  const chunkIn = (self, chunk, encoding, front) => {
    const s = self._readableState;
    s.reading = false;
    if (chunk === null) { if (s.ended) return false; if (s.decoder) { const rest = s.decoder.end(); if (rest) { s.buffer.push(rest); s.length += rest.length; } } s.ended = true; wakeReader(self); return false; }
    if (s.ended && !front) { self.destroy(coded(Error, "ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF")); return false; }
    if (!s.objectMode) { if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) { if (chunk === undefined) return s.length < s.highWaterMark; self.destroy(coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "chunk" argument must be of type string or an instance of Buffer, TypedArray, or DataView.')); return false; } chunk = s.decoder ? (typeof chunk === "string" ? (kindOf(encoding || "utf8") === kindOf(s.encoding) ? chunk : s.decoder.write(Buffer.from(chunk, encoding))) : s.decoder.write(chunk)) : asBytes(chunk, encoding); if (!chunk.length) { if (!s.sync) wakeReader(self); return true; } }
    if (front) s.buffer.unshift(chunk); else s.buffer.push(chunk);
    s.length += sizeOf(s, chunk);
    wakeReader(self);
    return s.length < s.highWaterMark;
  };
  const kindOf = (e) => String(e || "utf8").toLowerCase().replace(/^utf-8$/, "utf8");
  methods(Readable.prototype, {
    ...{}, _read() { throw coded(Error, "ERR_METHOD_NOT_IMPLEMENTED", "The _read() method is not implemented"); },
    push(c, e) { return chunkIn(this, c, e, false); }, unshift(c, e) { return chunkIn(this, c, e, true); },
    read(n) {
      const s = this._readableState;
      if (n === 0) { if (s.ended && !s.length) endReading(this); else pull(this); return null; }
      if (!s.length) pull(this);
      if (!s.length) { if (s.ended) endReading(this); return null; }
      let out;
      if (s.objectMode || n === undefined && s.flowing) out = s.buffer.shift();
      else { const all = s.buffer.length === 1 ? s.buffer[0] : s.decoder ? s.buffer.join("") : Buffer.concat(s.buffer); if (n === undefined || (n >= all.length && s.ended) || n === all.length) { out = all; s.buffer = []; } else if (n > all.length) { s.buffer = [all]; s.highWaterMark = Math.max(s.highWaterMark, n + 1); pull(this); return null; } else { out = all.slice(0, n); s.buffer = [all.slice(n)]; } }
      s.length -= sizeOf(s, out);
      if (s.length < s.highWaterMark) pull(this);
      if (!s.length && s.ended) endReading(this);
      if (out !== null) this.emit("data", out);
      return out;
    },
    on(name, f) { const r = EventEmitter.prototype.on.call(this, name, f), s = this._readableState; if (name === "data") { if (s && s.flowing !== false) this.resume(); } else if (name === "readable" && s) { s.flowing = false; if (s.length || s.ended) wakeReader(this); else tick(() => { pull(this); }); } return r; },
    addListener(name, f) { return this.on(name, f); },
    resume() { const s = this._readableState; if (!s.flowing) { s.flowing = !listOf(this).readable; tick(() => { if (s.flowing) { flow(this); if (s.flowing && !s.length) this.read(0); } }); this.emit("resume"); } return this; },
    pause() { const s = this._readableState; if (s.flowing !== false) { s.flowing = false; this.emit("pause"); } return this; }, isPaused() { return this._readableState.flowing === false; },
    setEncoding(e) { const s = this._readableState; s.encoding = e; s.decoder = decoderFor(e); if (s.buffer.length) { const t = s.decoder.write(Buffer.concat(s.buffer)); s.buffer = t ? [t] : []; s.length = t.length; } return this; },
    pipe(to, o) {
      const s = this._readableState, end = !(o && o.end === false) && to !== globalThis.process.stdout && to !== globalThis.process.stderr;
      if (this.piped) this.piped(to);
      const onData = (c) => { if (to.write(c) === false && !to.destroyed) { this.pause(); to.once && to.once("drain", () => { s.flowing = true; flow(this); }); } };
      const onEnd = () => { if (to.end) to.end(); };
      this.on("data", onData);
      if (end) { if (s.endEmitted) tick(onEnd); else this.once("end", onEnd); }
      s.pipes.push({ to, onData, onEnd });
      if (to.emit) to.emit("pipe", this);
      if (s.flowing !== true) this.resume();
      return to;
    },
    unpipe(to) { const s = this._readableState; for (const p of s.pipes.filter((x) => !to || x.to === to)) { this.removeListener("data", p.onData); this.removeListener("end", p.onEnd); s.pipes.splice(s.pipes.indexOf(p), 1); if (p.to.emit) p.to.emit("unpipe", this); } if (!s.pipes.length) s.flowing = false; return this; },
    wrap(old) { old.on("data", (c) => this.push(c)); old.on("end", () => this.push(null)); this._read = () => {}; return this; },
    iterator(o) { return walk(this, o); }, [Symbol.asyncIterator]() { return walk(this); },
    async toArray() { const out = []; for await (const x of this) out.push(x); return out; }, async forEach(f) { let i = 0; for await (const x of this) await f(x, i++); }, async reduce(f, start) { let has = arguments.length > 1, v = start; for await (const x of this) { if (has) v = await f(v, x); else { v = x; has = true; } } return v; },
    map(f) { const from = this; return Readable.from((async function* () { for await (const x of from) yield await f(x); })()); }, filter(f) { const from = this; return Readable.from((async function* () { for await (const x of from) if (await f(x)) yield x; })()); }, flatMap(f) { const from = this; return Readable.from((async function* () { for await (const x of from) yield* await f(x); })()); },
    take(n) { const from = this; return Readable.from((async function* () { if (n > 0) for await (const x of from) { yield x; if (--n <= 0) return; } })()); }, drop(n) { const from = this; return Readable.from((async function* () { for await (const x of from) if (n-- <= 0) yield x; })()); },
    async some(f) { for await (const x of this) if (await f(x)) return true; return false; }, async every(f) { for await (const x of this) if (!(await f(x))) return false; return true; }, async find(f) { for await (const x of this) if (await f(x)) return x; },
    compose(to) { return pipeline(this, to, () => {}); },
    get readable() { const s = this._readableState; return s ? s.shown !== false && !s.destroyed && !s.endEmitted && !s.errored : false; }, set readable(v) { if (this._readableState) this._readableState.shown = !!v; },
    get readableEnded() { return !!(this._readableState && this._readableState.endEmitted); }, get readableFlowing() { return this._readableState.flowing; }, get readableLength() { return this._readableState.length; }, get readableObjectMode() { return this._readableState.objectMode; }, get readableEncoding() { return this._readableState.encoding; }, get readableHighWaterMark() { return this._readableState.highWaterMark; }, get readableAborted() { const s = this._readableState; return s.destroyed && !s.endEmitted; }, get readableDidRead() { return this._readableState.flowing !== null; },
  });
  methods(Readable.prototype, life);
  Stream.prototype.pipe = function (to, o) { this.on("data", (c) => to.write(c)); if (!(o && o.end === false)) this.on("end", () => to.end && to.end()); if (to.emit) to.emit("pipe", this); return to; };
  const walk = (stream, o) => {
    const s = stream._readableState; let error = null, bell = null;
    const ring = () => { if (bell) { const f = bell; bell = null; f(); } };
    if (!s) { const got = []; let over = false; stream.on("data", (c) => { got.push(c); ring(); }); for (const n of ["end", "close"]) stream.on(n, () => { over = true; ring(); }); return (async function* () { for (;;) { while (got.length) yield got.shift(); if (over) return; await new Promise((ok) => { bell = ok; }); } })(); }
    for (const n of ["readable", "end", "close"]) stream.on(n, ring);
    stream.on("error", (e) => { error = e; ring(); });
    return (async function* () {
      try {
        for (;;) {
          const c = s.destroyed ? null : stream.read();
          if (c !== null) { yield c; continue; }
          if (error || s.errored) throw error || s.errored;
          if (s.endEmitted) return;
          if (s.destroyed) { if (s.ended) return; throw coded(Error, "ERR_STREAM_PREMATURE_CLOSE", "Premature close"); }
          await new Promise((ok) => { bell = ok; });
        }
      } finally { if (!(o && o.destroyOnReturn === false) && !s.destroyed) stream.destroy(); }
    })();
  };
  Readable.from = (source, o) => {
    if (typeof source === "string" || source instanceof Uint8Array) { let given = false; return new Readable({ objectMode: true, ...o, read() { if (given) return; given = true; this.push(source); this.push(null); } }); }
    if (!source || !(source[Symbol.asyncIterator] || source[Symbol.iterator])) throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "iterable" argument must be an instance of Iterable.');
    const it = source[Symbol.asyncIterator] ? source[Symbol.asyncIterator]() : source[Symbol.iterator]();
    let busy = false;
    return new Readable({ objectMode: true, highWaterMark: 1, ...o, read() { if (busy) return; busy = true; const step = () => Promise.resolve().then(() => it.next()).then(async ({ value, done }) => { if (done) { this.push(null); return; } const v = await value; if (v === null) throw coded(TypeError, "ERR_STREAM_NULL_VALUES", "May not write null values to stream"); busy = false; if (this.push(v)) this._read(); }).catch((e) => this.destroy(e)); step(); }, destroy(e, done) { if (typeof it.return === "function") Promise.resolve().then(() => it.return()).then(() => done(e), () => done(e)); else done(e); } });
  };

  const Writable = function Writable(o) { if (!(this instanceof Writable) && !(this instanceof Duplex)) return new Writable(o); beginWriting(this, o); Stream.call(this, o); };
  const beginWriting = (self, o) => {
    o = o || {};
    const objects = !!(o.objectMode || o.writableObjectMode);
    hidden(self, "_writableState", { queue: [], length: 0, writing: false, ending: false, ended: false, finished: false, finalCalled: false, needDrain: false, corked: 0, objectMode: objects, decodeStrings: o.decodeStrings !== false, defaultEncoding: o.defaultEncoding || "utf8", highWaterMark: o.writableHighWaterMark ?? o.highWaterMark ?? (objects ? 16 : 65536), destroyed: false, closed: false, errored: null, autoDestroy: o.autoDestroy, told: false, after: [] });
    if (typeof o.write === "function") self._write = o.write;
    if (typeof o.writev === "function") self._writev = o.writev;
    if (typeof o.final === "function") self._final = o.final;
    if (typeof o.destroy === "function") self._destroy = o.destroy;
    if (o.signal && !self._readableState) o.signal.addEventListener("abort", () => self.destroy(aborted(o.signal)));
  };
  inherit(Writable, Stream);
  const pump = (self) => {
    const s = self._writableState;
    while (!s.writing && s.queue.length && !s.corked && !s.destroyed) {
      const many = self._writev && s.queue.length > 1 ? s.queue.splice(0) : null, next = many ? null : s.queue.shift();
      const list = many || [next];
      let sync = true, called = false;
      s.writing = true;
      const done = (e) => {
        if (called) return;
        called = true;
        s.writing = false;
        for (const x of list) s.length -= x.size;
        const after = () => { if (e) { for (const x of list) if (x.done) x.done(e); self.destroy(e); return; } for (const x of list) if (x.done) x.done(null); if (s.needDrain && !s.length && !s.ending) { s.needDrain = false; self.emit("drain"); } finishUp(self); };
        if (sync) tick(after); else { after(); pump(self); }
      };
      try { if (many) self._writev(many.map((x) => ({ chunk: x.chunk, encoding: x.encoding })), done); else self._write(next.chunk, next.encoding, done); } catch (e) { sync = false; self.destroy(e); return; }
      sync = false;
    }
  };
  const finishUp = (self) => {
    const s = self._writableState;
    if (!s.ending || s.queue.length || s.writing || s.finished || s.destroyed || s.finalCalled || s.length) return;
    s.finalCalled = true;
    const over = (e) => { if (e) { self.destroy(e); return; } tick(() => { if (s.finished || s.destroyed) return; s.finished = true; self.emit("finish"); for (const f of s.after.splice(0)) f(null); maybeClose(self); }); };
    if (typeof self._final === "function") { try { self._final(over); } catch (e) { self.destroy(e); } } else over();
  };
  methods(Writable.prototype, {
    write(chunk, encoding, done) {
      const s = this._writableState;
      if (typeof encoding === "function") { done = encoding; encoding = null; }
      if (chunk === null) throw coded(TypeError, "ERR_STREAM_NULL_VALUES", "May not write null values to stream");
      if (!s.objectMode && typeof chunk !== "string" && !(chunk instanceof Uint8Array)) throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "chunk" argument must be of type string or an instance of Buffer, TypedArray, or DataView. Received ' + (chunk === undefined ? "undefined" : "type " + typeof chunk));
      const bad = s.ending ? coded(Error, "ERR_STREAM_WRITE_AFTER_END", "write after end") : s.destroyed ? coded(Error, "ERR_STREAM_DESTROYED", "Cannot call write after a stream was destroyed") : null;
      if (bad) { tick(() => { if (done) done(bad); if (s.ending && !s.told) { s.told = true; this.emit("error", bad); } }); return false; }
      if (typeof chunk === "string" && s.decodeStrings && !s.objectMode) { chunk = Buffer.from(chunk, encoding || s.defaultEncoding); encoding = "buffer"; } else if (chunk instanceof Uint8Array) { if (!s.objectMode) chunk = asBytes(chunk); encoding = "buffer"; }
      const size = s.objectMode ? 1 : chunk.length;
      s.queue.push({ chunk, encoding: encoding || s.defaultEncoding, done, size });
      s.length += size;
      pump(this);
      const room = s.length < s.highWaterMark;
      if (!room) s.needDrain = true;
      return room;
    },
    end(chunk, encoding, done) { if (typeof chunk === "function") { done = chunk; chunk = encoding = undefined; } else if (typeof encoding === "function") { done = encoding; encoding = undefined; } const s = this._writableState; if (chunk !== undefined && chunk !== null) this.write(chunk, encoding); if (s.corked) { s.corked = 0; pump(this); } if (typeof done === "function") { if (s.finished) tick(done, null); else s.after.push(done); } if (!s.ending) { s.ending = true; s.ended = true; finishUp(this); } return this; },
    cork() { this._writableState.corked++; }, uncork() { const s = this._writableState; if (s.corked && !--s.corked) pump(this); }, setDefaultEncoding(e) { this._writableState.defaultEncoding = e; return this; },
    _write(c, e, done) { if (this._writev) this._writev([{ chunk: c, encoding: e }], done); else throw coded(Error, "ERR_METHOD_NOT_IMPLEMENTED", "The _write() method is not implemented"); },
    get writable() { const s = this._writableState; return !!s && s.shown !== false && !s.destroyed && !s.ending && !s.errored; }, set writable(v) { if (this._writableState) this._writableState.shown = !!v; },
    get writableEnded() { return !!(this._writableState && this._writableState.ending); }, get writableFinished() { return !!(this._writableState && this._writableState.finished); }, get writableLength() { return this._writableState.length; }, get writableNeedDrain() { return this._writableState.needDrain; }, get writableObjectMode() { return this._writableState.objectMode; }, get writableHighWaterMark() { return this._writableState.highWaterMark; }, get writableCorked() { return this._writableState.corked; },
  });
  methods(Writable.prototype, life);
  Writable.prototype.pipe = function () { this.destroy(coded(Error, "ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable")); };
  const Duplex = function Duplex(o) { if (!(this instanceof Duplex)) return new Duplex(o); beginReading(this, o); beginWriting(this, o); Stream.call(this, o); this.allowHalfOpen = !(o && o.allowHalfOpen === false); };
  inherit(Duplex, Readable);
  for (const k of Object.getOwnPropertyNames(Writable.prototype)) if (!(k in Readable.prototype) && k !== "constructor") Object.defineProperty(Duplex.prototype, k, Object.getOwnPropertyDescriptor(Writable.prototype, k));
  const plainInstance = Function.prototype[Symbol.hasInstance];
  Object.defineProperty(Writable, Symbol.hasInstance, { value(it) { return plainInstance.call(this, it) || (this === Writable && !!it && !!it._writableState); } });
  Duplex.from = (x) => (x && x.readable && x.writable && !(x instanceof Stream) ? Object.assign(new PassThrough(), {}) : x instanceof Stream ? x : Readable.from(x));
  const Transform = function Transform(o) { if (!(this instanceof Transform)) return new Transform(o); Duplex.call(this, o); if (o && typeof o.transform === "function") this._transform = o.transform; if (o && typeof o.flush === "function") this._flush = o.flush; };
  inherit(Transform, Duplex);
  methods(Transform.prototype, {
    _transform() { throw coded(Error, "ERR_METHOD_NOT_IMPLEMENTED", "The _transform() method is not implemented"); },
    _write(c, e, done) { const s = this._readableState; this._transform(c, e, (error, out) => { if (error) { done(error); return; } if (out !== undefined && out !== null) this.push(out); if (s.length < s.highWaterMark || s.ended) done(); else this.held = done; }); },
    _read() { const s = this._readableState; s.reading = false; if (this.held) { const f = this.held; this.held = null; f(); } },
    _final(done) { const over = () => { this.push(null); done(); }; if (typeof this._flush === "function") this._flush((e, out) => { if (e) { done(e); return; } if (out !== undefined && out !== null) this.push(out); over(); }); else over(); },
  });
  const PassThrough = function PassThrough(o) { if (!(this instanceof PassThrough)) return new PassThrough(o); Transform.call(this, o); };
  inherit(PassThrough, Transform);
  PassThrough.prototype._transform = function (c, e, done) { done(null, c); };

  const finished = (stream, o, done) => {
    if (typeof o === "function") { done = o; o = {}; }
    const r = stream._readableState, w = stream._writableState; let told = false;
    const wantRead = !!r && !(o && o.readable === false) && (!w || stream.readable !== false), wantWrite = !!w && !(o && o.writable === false);
    const say = (e) => { if (told) return; told = true; stop(); done.call(stream, e || undefined); };
    const check = () => { if ((!wantRead || r.endEmitted) && (!wantWrite || w.finished)) say(); };
    const onClose = () => { if ((wantRead && !r.endEmitted) || (wantWrite && !w.finished)) say((r && r.errored) || (w && w.errored) || coded(Error, "ERR_STREAM_PREMATURE_CLOSE", "Premature close")); else say(); };
    const hooks = [["end", check], ["finish", check], ["error", say], ["close", r || w ? onClose : () => say()]];
    const stop = () => { for (const [n, f] of hooks) stream.removeListener(n, f); };
    for (const [n, f] of hooks) stream.on(n, f);
    if ((r || w) && (r || w).closed) tick(onClose); else if (r || w) tick(check);
    return stop;
  };
  const isStream = (x) => !!x && typeof x.on === "function" && (typeof x.pipe === "function" || typeof x.write === "function");
  const joinParts = (parts, done, o) => {
    let answer, over = false;
    const nodes = [];
    const stopAll = (e) => { if (over) return; over = true; for (const s of nodes) if (s.destroy && !s.destroyed) { if (s.on) s.on("error", () => {}); s.destroy(e); } done(e); };
    if (o && o.signal) { if (o.signal.aborted) { tick(() => stopAll(aborted(o.signal))); } else o.signal.addEventListener("abort", () => stopAll(aborted(o.signal))); }
    let cur = parts[0], left = 0;
    const mine = (s) => { nodes.push(s); left++; finished(s, (e) => { if (e && !(e.code === "ERR_STREAM_PREMATURE_CLOSE" && over)) stopAll(e); else if (!--left && !over) { over = true; done(null, answer); } }); };
    const readerOf = (x) => (isStream(x) ? x : x instanceof ReadableStream ? Readable.fromWeb(x) : typeof x === "function" ? Readable.from(x({ signal: o && o.signal })) : Readable.from(x));
    cur = readerOf(cur);
    mine(cur);
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i], from = cur;
      if (typeof part === "function" && !isStream(part)) {
        const made = part(from, { signal: (o && o.signal) || new AbortController().signal });
        if (made && made[Symbol.asyncIterator] || made && made[Symbol.iterator] && typeof made !== "string") { cur = Readable.from(made); if (i < parts.length - 1) mine(cur); else { left++; (async () => { for await (const x of cur) answer = x; })().then(() => { if (!--left && !over) { over = true; done(null, undefined); } }, stopAll); } }
        else { left++; Promise.resolve(made).then((v) => { answer = v; if (!--left && !over) { over = true; done(null, answer); } }, stopAll); cur = null; }
      } else { const to = part && part.writable && typeof part.getWriter !== "function" && part.readable instanceof ReadableStream ? Duplex.from(part) : typeof part.getWriter === "function" ? Writable.fromWeb(part) : part; mine(to); from.pipe(to); cur = to; }
    }
    return cur;
  };
  const pipeline = (...parts) => { const done = typeof parts[parts.length - 1] === "function" ? parts.pop() : () => {}; if (parts.length === 1 && Array.isArray(parts[0])) parts = parts[0]; const o = parts.length > 2 && parts[parts.length - 1] && !isStream(parts[parts.length - 1]) && typeof parts[parts.length - 1] === "object" && "signal" in parts[parts.length - 1] ? parts.pop() : null; return joinParts(parts, (e, v) => tick(done, e || undefined, v), o); };
  const promised = (...parts) => new Promise((ok, no) => { const last = parts[parts.length - 1], o = last && typeof last === "object" && !isStream(last) && !last[Symbol.asyncIterator] && !last.getWriter && ("signal" in last || "end" in last) ? parts.pop() : null; if (parts.length === 1 && Array.isArray(parts[0])) parts = parts[0]; try { joinParts(parts, (e, v) => (e ? no(e) : ok(v)), o); } catch (e) { no(e); } });
  Object.assign(Stream, { Stream, Readable, Writable, Duplex, Transform, PassThrough, pipeline, finished, compose: (...p) => pipeline(...p, () => {}), addAbortSignal: (s, x) => { s.addEventListener("abort", () => x.destroy(aborted(s))); return x; }, isReadable: (s) => !!(s && s.readable), isWritable: (s) => !!(s && s.writable), isErrored: (s) => !!(s && s.errored), isDisturbed: (s) => !!(s && s.readableDidRead), isDestroyed: (s) => !!(s && s.destroyed), getDefaultHighWaterMark: (o) => (o ? 16 : 65536), setDefaultHighWaterMark() {}, duplexPair: (o) => pairOf(o) });
  const pairOf = (o) => { const make = () => new Duplex({ ...o, read() {}, write(c, e, done) { this.other.push(c); done(); }, final(done) { this.other.push(null); done(); } }); const a = make(), b = make(); hidden(a, "other", b); hidden(b, "other", a); return [a, b]; };
  const streamPromises = { pipeline: promised, finished: (s, o) => new Promise((ok, no) => finished(s, o || {}, (e) => (e ? no(e) : ok()))) };
  Stream.promises = streamPromises;

  const decoderFor = (encoding) => { const kind = kindOf(encoding); let rest = Buffer.alloc(0); const keep = (b, n) => { rest = b.subarray(b.length - n); return b.subarray(0, b.length - n); }; return { encoding: kind, write(d) { if (typeof d === "string") return d; let b = rest.length ? Buffer.concat([rest, asBytes(d)]) : asBytes(d); rest = Buffer.alloc(0); if (kind === "utf8") { let back = 0; for (let i = 1; i <= Math.min(3, b.length); i++) { const c = b[b.length - i]; if ((c & 192) === 128) continue; if (c >= 192 && i < (c >= 240 ? 4 : c >= 224 ? 3 : 2)) back = i; break; } if (back) b = keep(b, back); } else if (/^base64/.test(kind)) b = keep(b, b.length % 3); else if (/^(?:utf-?16le|ucs-?2)$/.test(kind)) b = keep(b, b.length % 2); return b.toString(kind); }, end(d) { const out = (d ? this.write(d) : "") + (rest.length ? rest.toString(kind) : ""); rest = Buffer.alloc(0); return out; } }; };

  class ReadableStream {
    constructor(source = {}, strategy = {}) {
      hidden(this, "s", { queue: [], waiting: [], closed: false, error: null, reader: null, pulling: false, high: strategy.highWaterMark ?? 1, source });
      const s = this.s;
      const settle = () => { while (s.waiting.length && (s.queue.length || s.closed || s.error)) { const [ok, no] = s.waiting.shift(); if (s.queue.length) ok({ value: s.queue.shift(), done: false }); else if (s.error) no(s.error); else ok({ value: undefined, done: true }); } if (s.closed && !s.queue.length && s.over) s.over(); };
      hidden(this, "c", { enqueue: (v) => { if (s.closed) throw new TypeError("Invalid state: Controller is already closed"); s.queue.push(v); settle(); }, close: () => { s.closed = true; settle(); }, error: (e) => { s.error = e; settle(); }, get desiredSize() { return s.closed ? 0 : s.high - s.queue.length; }, byobRequest: null });
      s.begun = Promise.resolve(source.start ? source.start(this.c) : undefined).catch((e) => this.c.error(e));
      hidden(this, "pull", async () => { if (s.pulling || s.closed || s.error || !source.pull) return; s.pulling = true; await s.begun; try { while (s.waiting.length && !s.closed && !s.error) { const before = s.queue.length + s.waiting.length; await source.pull(this.c); if (before === s.queue.length + s.waiting.length && s.waiting.length) await new Promise((ok) => later(ok, 1)); } } catch (e) { this.c.error(e); } s.pulling = false; });
    }
    get locked() { return !!this.s.reader; }
    getReader() { if (this.s.reader) throw new TypeError("Invalid state: ReadableStream is locked"); const s = this.s; let over; const reader = { closed: new Promise((ok) => { over = ok; }), read: () => new Promise((ok, no) => { if (s.queue.length) { ok({ value: s.queue.shift(), done: false }); if (s.closed && !s.queue.length) over(); return; } if (s.error) { no(s.error); return; } if (s.closed) { over(); ok({ value: undefined, done: true }); return; } s.waiting.push([ok, no]); this.pull(); }), releaseLock: () => { s.reader = null; }, cancel: async (r) => { s.closed = true; s.queue.length = 0; over(); if (s.source.cancel) await s.source.cancel(r); } }; s.over = () => over(); s.reader = reader; return reader; }
    async cancel(r) { this.s.closed = true; this.s.queue.length = 0; if (this.s.source.cancel) await this.s.source.cancel(r); }
    tee() { const all = [], from = this.getReader(); let asked = null; const pullBoth = () => (asked ??= from.read().then(({ value, done }) => { asked = null; for (const c of all) { if (done) c.close(); else c.enqueue(value); } })); const make = () => new ReadableStream({ start(c) { all.push(c); }, pull: pullBoth }); return [make(), make()]; }
    async pipeTo(to, o) { const r = this.getReader(), w = to.getWriter(); for (;;) { const { value, done } = await r.read(); if (done) break; await w.write(value); } if (!(o && o.preventClose)) await w.close(); }
    pipeThrough(pair, o) { this.pipeTo(pair.writable, o).catch(() => {}); return pair.readable; }
    async *values() { const r = this.getReader(); try { for (;;) { const { value, done } = await r.read(); if (done) return; yield value; } } finally { r.releaseLock(); } }
    [Symbol.asyncIterator]() { return this.values(); }
    static from(list) { const it = list[Symbol.asyncIterator] ? list[Symbol.asyncIterator]() : list[Symbol.iterator](); return new ReadableStream({ async pull(c) { const { value, done } = await it.next(); if (done) c.close(); else c.enqueue(await value); } }); }
  }
  class WritableStream {
    constructor(sink = {}) { hidden(this, "s", { sink, writer: null, last: Promise.resolve(sink.start ? sink.start({ error() {} }) : undefined), closed: false }); }
    get locked() { return !!this.s.writer; }
    getWriter() { const s = this.s; let over; s.writer = { ready: Promise.resolve(), closed: new Promise((ok) => { over = ok; }), desiredSize: 1, write: (v) => (s.last = s.last.then(() => (s.sink.write ? s.sink.write(v, { error() {} }) : undefined))), close: () => (s.last = s.last.then(() => (s.sink.close ? s.sink.close() : undefined)).then(() => { s.closed = true; over(); })), abort: async (r) => { if (s.sink.abort) await s.sink.abort(r); over(); }, releaseLock: () => { s.writer = null; } }; return s.writer; }
    async close() { return this.getWriter().close(); } async abort(r) { if (this.s.sink.abort) await this.s.sink.abort(r); }
  }
  class TransformStream { constructor(t = {}) { let c; const ready = new ReadableStream({ start(k) { c = k; } }); const k = { enqueue: (v) => c.enqueue(v), terminate: () => c.close(), error: (e) => c.error(e), get desiredSize() { return 1; } }; this.readable = ready; const begun = t.start ? t.start(k) : undefined; this.writable = new WritableStream({ start: () => begun, write: (v) => (t.transform ? t.transform(v, k) : k.enqueue(v)), close: async () => { if (t.flush) await t.flush(k); c.close(); }, abort: (e) => c.error(e) }); } }
  class TextDecoderStream extends TransformStream { constructor(e = "utf8") { const d = decoderFor(e); super({ transform(v, k) { const t = d.write(asBytes(v)); if (t) k.enqueue(t); }, flush(k) { const t = d.end(); if (t) k.enqueue(t); } }); this.encoding = e; } }
  class TextEncoderStream extends TransformStream { constructor() { super({ transform(v, k) { k.enqueue(new globalThis.TextEncoder().encode(v)); } }); } }
  const packing = (work) => { const all = []; return { transform(v) { all.push(asBytes(v)); }, flush(k) { k.enqueue(new Uint8Array(work(Buffer.concat(all)))); } }; };
  class CompressionStream extends TransformStream { constructor(f) { super(packing((d) => modules.zlib[f === "gzip" ? "gzipSync" : f === "deflate" ? "deflateSync" : "deflateRawSync"](d))); } }
  class DecompressionStream extends TransformStream { constructor() { super(packing((d) => modules.zlib.unzipSync(d))); } }
  Object.assign(globalThis, { ReadableStream, WritableStream, TransformStream, TextDecoderStream, TextEncoderStream, CompressionStream, DecompressionStream, CountQueuingStrategy: class { constructor(o) { Object.assign(this, o); } }, ByteLengthQueuingStrategy: class { constructor(o) { Object.assign(this, o); } } });
  Readable.fromWeb = (web, o) => { const r = web.getReader(); return new Readable({ ...o, read() { r.read().then(({ value, done }) => this.push(done ? null : (o && o.objectMode) || typeof value === "string" ? value : asBytes(value)), (e) => this.destroy(e)); } }); };
  Readable.toWeb = (s) => new ReadableStream({ start(c) { s.on("data", (d) => c.enqueue(d instanceof Uint8Array ? new Uint8Array(d) : d)); s.on("end", () => c.close()); s.on("error", (e) => c.error(e)); } });
  Writable.fromWeb = (web) => { const w = web.getWriter(); return new Writable({ write(c, e, done) { w.write(c).then(() => done(), done); }, final(done) { w.close().then(() => done(), done); } }); };
  Writable.toWeb = (s) => new WritableStream({ write: (v) => new Promise((ok, no) => s.write(v, (e) => (e ? no(e) : ok()))), close: () => new Promise((ok) => s.end(ok)) });
  const gather = async (from) => { const all = []; for await (const c of from instanceof ReadableStream ? from.values() : from) all.push(asBytes(c)); return Buffer.concat(all.map((x) => (x instanceof Uint8Array ? x : Buffer.from(String(x))))); };
  const consumers = { buffer: gather, text: async (s) => (await gather(s)).toString(), json: async (s) => JSON.parse((await gather(s)).toString()), arrayBuffer: async (s) => exact(await gather(s)), blob: async (s) => new globalThis.Blob([await gather(s)]), bytes: async (s) => new Uint8Array(await gather(s)) };
  const exact = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
`;
