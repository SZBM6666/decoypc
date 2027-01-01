import { JObject, Stop } from "./phone-vm.js";
import { decode, make, show } from "./phone-java.js";

const A = (name) => `Landroid/${name};`;
const ASSET = /^file:\/\/\/+android_(asset|res)\/([^?#]*)/i;
const PAGE_TIME = 1500, ALL_TIME = 3000, MAX_SCRIPT = 3000000;

const PAGE = String.raw`(() => {
  const host = globalThis.__page; delete globalThis.__page;
  const queue = [], heard = new Map(), timers = new Set(), byId = new Map(), all = [];
  let count = 0, now = 0;
  const attempt = (f, self, ...args) => { try { return typeof f === "function" ? f.apply(self, args) : typeof f === "string" ? (0, eval)(f) : f?.handleEvent?.(...args); } catch (e) { host("error", String(e?.message ?? e)); } };
  const later = (f, delay = 0, args = [], repeat = false) => { const id = ++count; timers.add(id); queue.push({ id, at: now + Math.max(0, Number(delay) || 0), f, args, repeat: repeat ? 3 : 0, delay: Number(delay) || 0 }); return id; };
  const listen = (target, name, f) => { if (!f) return; if (!heard.has(target)) heard.set(target, []); heard.get(target).push([String(name).toLowerCase(), f]); };
  const event = (type, target) => ({ type, target, currentTarget: target, touches: [], preventDefault() {}, stopPropagation() {}, key: "", data: undefined });
  const fire = (target, type, extra = {}) => { const e = Object.assign(event(type, target), extra); attempt(target["on" + type], target, e); for (const [name, f] of heard.get(target) ?? []) if (name === type) attempt(f, target, e); return true; };
  const full = (address) => { const text = String(address ?? ""); if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text; const base = host("base"); if (text.startsWith("//")) return base.split(":")[0] + ":" + text; if (text.startsWith("/")) return (/^[a-z]+:\/\/[^/]*/i.exec(base)?.[0] ?? "") + text; return base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + text.replace(/^\.\//, ""); };
  const body = (value) => (value === undefined || value === null ? "" : typeof value === "string" ? value : value instanceof FormData || value instanceof URLSearchParams ? value.toString() : ArrayBuffer.isView(value) ? String.fromCharCode(...value) : value instanceof ArrayBuffer ? String.fromCharCode(...new Uint8Array(value)) : typeof value === "object" ? JSON.stringify(value) : String(value));
  class FormData { constructor(form) { this.items = []; for (const f of form?.fields ?? []) if (f.name) this.append(f.name, f.value); } append(k, v) { this.items.push([String(k), body(v)]); } set(k, v) { this.append(k, v); } get(k) { return this.items.find((i) => i[0] === k)?.[1] ?? null; } toString() { return this.items.map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&"); } }
  class URLSearchParams extends FormData { constructor(text) { super(); if (typeof text === "string") for (const part of text.replace(/^\?/, "").split("&").filter(Boolean)) { const [k, v = ""] = part.split("="); this.append(decodeURIComponent(k), decodeURIComponent(v)); } else for (const [k, v] of Object.entries(text ?? {})) this.append(k, v); } }
  class XMLHttpRequest {
    constructor() { this.readyState = 0; this.status = 0; this.responseText = ""; this.response = ""; this.upload = {}; }
    open(method, url) { this.method = String(method || "GET"); this.url = full(url); this.readyState = 1; }
    setRequestHeader() {} overrideMimeType() {} abort() {} getAllResponseHeaders() { return ""; } getResponseHeader() { return null; }
    addEventListener(name, f) { listen(this, name, f); }
    send(data) { const text = host("fetch", this.method, this.url, body(data)); later(() => { this.readyState = 4; this.status = text === null ? 404 : 200; this.responseText = this.response = text ?? ""; if (this.responseType === "json") try { this.response = JSON.parse(this.responseText); } catch { this.response = null; } for (const name of ["readystatechange", "load", "loadend"]) fire(this, name); }); }
  }
  const NATIVE = /^(?:then|toJSON|\$\$typeof|nodeType|length)$/;
  const extra = () => { const kept = {}; return new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : typeof k === "symbol" || NATIVE.test(k) ? undefined : k in kept ? kept[k] : /^(?:toString|valueOf)$/.test(k) ? () => "" : (kept[k] = extra())), set: (t, k, v) => { kept[k] = v; return true; }, apply: () => extra(), construct: () => extra() }); };
  const readable = (target) => new Proxy(target, { get: (t, k) => (k in t || typeof k === "symbol" || NATIVE.test(k) || /^on[a-z]+$/.test(k) || /^(?:firstChild|lastChild|parentNode|nextSibling|previousSibling|parentElement|firstElementChild|nextElementSibling)$/.test(k) ? t[k] : (/^(?:create|get|has|is|remove|request|scroll|focus|blur|animate|insert|replace|normalize|load|play|pause)/.test(k) ? extra() : undefined)) });
  const element = (tag, attributes = {}) => {
    const node = { tagName: String(tag).toUpperCase(), nodeName: String(tag).toUpperCase(), nodeType: 1, style: {}, dataset: {}, children: [], childNodes: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: {}, fields: [], innerHTML: "", textContent: "", value: "", width: 1080, height: 2400, clientWidth: 1080, clientHeight: 2400, offsetWidth: 1080, offsetHeight: 2400, className: "", id: "", name: "",
      setAttribute(k, v) { this.attributes[k] = String(v); this[k] = v; }, getAttribute(k) { return this.attributes[k] ?? null; }, removeAttribute(k) { delete this.attributes[k]; }, hasAttribute(k) { return k in this.attributes; },
      addEventListener(name, f) { listen(self, name, f); }, removeEventListener() {}, dispatchEvent(e) { return fire(self, e?.type ?? "", e); },
      appendChild(child) { this.children.push(child); this.childNodes.push(child); put(child); return child; }, append(...list) { list.forEach((c) => typeof c === "object" && this.appendChild(c)); }, insertBefore(child) { return this.appendChild(child); }, removeChild(child) { this.children = this.children.filter((c) => c !== child); this.childNodes = this.children; return child; }, remove() {}, cloneNode() { return element(tag, attributes); }, contains: () => true,
      querySelector: (q) => document.querySelector(q), querySelectorAll: (q) => document.querySelectorAll(q), getElementsByTagName: (q) => document.getElementsByTagName(q), getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 2400, right: 1080, bottom: 2400 }),
      click() { fire(self, "click"); if (/^a$/i.test(tag) && this.href) location.assign(this.href); }, submit() { host("fetch", this.method || "GET", full(this.action || ""), new FormData(this).toString()); } };
    const self = readable(node); all.push(self);
    for (const [k, v] of Object.entries(attributes)) { node.attributes[k] = v; if (/^on/.test(k)) node[k] = function (event) { return new Function("event", v).call(self, event); }; else node[k === "class" ? "className" : k] = v; }
    if (attributes.id) byId.set(attributes.id, self);
    if (/^(?:input|textarea)$/i.test(tag) && !node.value) node.value = "demo";
    return self;
  };
  const put = (child) => {
    if (!child?.tagName) return;
    if (child.tagName === "SCRIPT") later(() => { if (child.src) { const code = host("fetch", "GET", full(child.src), ""); if (code) attempt(code); fire(child, "load"); } else attempt(child.text || child.textContent || child.innerHTML); });
    else if (/^(?:IMG|IFRAME)$/.test(child.tagName) && child.src) { host("fetch", "GET", full(child.src), ""); later(() => fire(child, "load")); }
  };
  const matching = (q) => { const text = String(q).trim(); if (text[0] === "#" && /^#[\w-]+$/.test(text)) return byId.has(text.slice(1)) ? [byId.get(text.slice(1))] : []; const name = /^[a-z]+/i.exec(text)?.[0]; return all.filter((n) => name && n.tagName.toLowerCase() === name.toLowerCase()); };
  const top = element("html"), head = element("head"), page = element("body");
  const document = { nodeType: 9, readyState: "loading", documentElement: top, head, body: page, cookie: "", title: "", referrer: "", characterSet: "UTF-8", hidden: false, visibilityState: "visible", scripts: [],
    createElement: (tag) => element(tag), createElementNS: (n, tag) => element(tag), createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }), createDocumentFragment: () => element("fragment"), createEvent: () => ({ initEvent(type) { this.type = type; } }),
    getElementById: (id) => byId.get(String(id)) ?? null, querySelector: (q) => (/^body$/i.test(q) ? page : /^head$/i.test(q) ? head : matching(q)[0] ?? null), querySelectorAll: (q) => matching(q), getElementsByTagName: (q) => (/^head$/i.test(q) ? [head] : /^body$/i.test(q) ? [page] : matching(q)), getElementsByClassName: (name) => all.filter((n) => String(n.className).split(/\s+/).includes(name)), getElementsByName: (name) => all.filter((n) => n.name === name),
    addEventListener(name, f) { listen(document, name, f); }, removeEventListener() {}, dispatchEvent(e) { return fire(document, e?.type ?? "", e); }, write(html) { host("write", String(html)); }, writeln(html) { host("write", String(html)); }, open() {}, close() {}, execCommand: () => true, hasFocus: () => true };
  const place = () => host("base");
  const go = (address) => { host("go", full(address)); };
  const location = { assign: go, replace: go, reload() {}, toString: place, get href() { return place(); }, set href(v) { go(v); }, get search() { return /\?[^#]*/.exec(place())?.[0] ?? ""; }, get hash() { return ""; }, set hash(v) {}, get protocol() { return place().split(":")[0] + ":"; }, get host() { return /^https?:\/\/([^/]*)/i.exec(place())?.[1] ?? ""; }, get hostname() { return this.host.split(":")[0]; }, get pathname() { return place().replace(/^[a-z]+:\/\/[^/]*/i, "").replace(/[?#].*$/, ""); }, get origin() { return /^[a-z]+:\/\/[^/]*/i.exec(place())?.[0] ?? ""; } };
  Object.defineProperty(document, "location", { get: () => location, set: go });
  const store = () => { const kept = new Map(); return { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => { kept.set(String(k), String(v)); }, removeItem: (k) => { kept.delete(String(k)); }, clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } }; };
  const fetchIt = async (url, options = {}) => { const text = host("fetch", String(options.method ?? "GET"), full(url?.url ?? url), body(options.body)); return { ok: text !== null, status: text === null ? 404 : 200, headers: { get: () => null }, text: async () => text ?? "", json: async () => JSON.parse(text ?? ""), arrayBuffer: async () => new ArrayBuffer(0), blob: async () => ({}) }; };
  class WebSocket { constructor(url) { this.url = full(url); host("fetch", "GET", this.url, ""); this.readyState = 1; later(() => fire(this, "open", {})); } send(data) { host("fetch", "POST", this.url, body(data)); } close() {} addEventListener(name, f) { listen(this, name, f); } }
  const known = { window: globalThis, self: globalThis, top: globalThis, parent: globalThis, document, navigator: { userAgent: host("agent"), platform: "Linux armv8l", language: "en-US", languages: ["en-US"], onLine: true, cookieEnabled: true, vendor: "Google Inc.", hardwareConcurrency: 8, plugins: [], sendBeacon: (url, data) => { host("fetch", "POST", full(url), body(data)); return true; }, vibrate: () => true }, screen: { width: 1080, height: 2400, availWidth: 1080, availHeight: 2400 }, innerWidth: 1080, innerHeight: 2400, devicePixelRatio: 2, localStorage: store(), sessionStorage: store(), history: { pushState() {}, replaceState() {}, back() {}, go() {}, length: 1 }, performance: { now: () => now }, console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    setTimeout: (f, d, ...a) => later(f, d, a), setInterval: (f, d, ...a) => later(f, d, a, true), clearTimeout: (id) => { timers.delete(id); }, clearInterval: (id) => { timers.delete(id); }, requestAnimationFrame: (f) => later(() => attempt(f, null, now), 16), cancelAnimationFrame: (id) => { timers.delete(id); },
    addEventListener: (name, f) => listen(globalThis, name, f), removeEventListener() {}, dispatchEvent: (e) => fire(globalThis, e?.type ?? "", e), alert() {}, confirm: () => true, prompt: (message, value) => host("prompt", String(message ?? ""), String(value ?? "")), open: (url) => { go(url); return null; }, close() {}, focus() {}, scrollTo() {}, getComputedStyle: () => ({ getPropertyValue: () => "" }), matchMedia: () => ({ matches: false, addListener() {}, addEventListener() {} }),
    XMLHttpRequest, FormData, URLSearchParams, WebSocket, fetch: fetchIt, Image: function () { const node = element("img"); return new Proxy(node, { set: (t, k, v) => { t[k] = v; if (k === "src") { host("fetch", "GET", full(v), ""); later(() => fire(node, "load")); } return true; } }); }, Event: function (type) { this.type = type; }, CustomEvent: function (type, more) { this.type = type; this.detail = more?.detail; }, MutationObserver: function () { this.observe = this.disconnect = () => {}; }, HTMLElement: function () {}, Element: function () {}, Node: function () {},
    atob: (text) => host("unbase64", String(text)), btoa: (text) => host("base64", String(text)) };
  for (const [k, v] of Object.entries(known)) Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true });
  Object.defineProperty(globalThis, "location", { get: () => location, set: go, configurable: true });
  return (what, a, b) => {
    if (what === "bridge") { const [names, name] = [JSON.parse(b), a]; const object = {}; for (const method of names) object[method] = (...args) => { const answer = JSON.parse(host("bridge", name, method, JSON.stringify(args.map((v) => (v === undefined ? null : typeof v === "object" && v !== null ? String(v) : v))))); return answer.value; }; globalThis[name] = object; }
    if (what === "element") { const [tag, attributes] = JSON.parse(a); const node = element(tag, attributes); if (/^form$/i.test(tag)) known.form = node; else if (/^(?:input|textarea|select)$/i.test(tag)) known.form?.fields.push(node); }
    if (what === "ready") { document.readyState = "complete"; fire(document, "readystatechange"); fire(document, "domcontentloaded"); fire(document, "load"); fire(globalThis, "domcontentloaded"); fire(globalThis, "load"); fire(page, "load"); }
    if (what === "press") for (const node of all.slice(0, 200)) { if (/^form$/i.test(node.tagName)) fire(node, "submit"); else if (node.onclick || heard.has(node)) { fire(node, "touchstart"); fire(node, "touchend"); fire(node, "click"); } }
    if (what === "tick") { queue.sort((x, y) => x.at - y.at || x.id - y.id); const next = queue.shift(); if (!next) return "0"; if (timers.has(next.id)) { now = Math.max(now, next.at); attempt(next.f, globalThis, ...next.args); if (next.repeat > 1 && timers.has(next.id)) { next.repeat--; next.at = now + Math.max(1, next.delay); queue.push(next); } } return "1"; }
    return "";
  };
})()`;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plainText = (text) => text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, number, name) => (hex || number ? String.fromCodePoint(Math.min(0x10ffff, hex ? parseInt(hex, 16) : Number(number))) : ENTITIES[name] ?? all));
const attributesOf = (text) => Object.fromEntries([...text.matchAll(/([a-z][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi)].slice(0, 40).map((m) => [m[1].toLowerCase(), plainText(m[2] ?? m[3] ?? m[4] ?? "")]));

export function partsOf(html) {
  const parts = [], text = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<(form|input|textarea|select|button|a|div|span|img|iframe|canvas|body|p|li|label)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    if (match[3]) { if (parts.length < 2000) parts.push({ tag: match[3].toLowerCase(), attributes: attributesOf(match[4]) }); continue; }
    const attributes = attributesOf(match[1]);
    if (!attributes.type || /javascript|ecmascript|module|^text\/babel$/i.test(attributes.type)) parts.push({ script: match[2], src: attributes.src ?? "" });
  }
  return parts;
}

const fits = (value, type) => (value === null || value === undefined ? (/^[ZBCSIFD]$/.test(type) ? 0 : type === "J" ? 0n : null) : type === "J" ? BigInt(Math.trunc(Number(value) || 0)) : type === "Z" ? Number(Boolean(value)) : /^[BCSI]$/.test(type) ? Number(value) | 0 : /^[FD]$/.test(type) ? Number(value) : String(value));

class Page {
  constructor(vm, view, address) {
    Object.assign(this, { vm, view, address, stop: null, left: PAGE_TIME });
    this.runtime = vm.world.quick.newRuntime();
    this.runtime.setMemoryLimit(64 * 1024 * 1024);
    this.runtime.setMaxStackSize(512 * 1024);
    this.until = 0;
    this.runtime.setInterruptHandler(() => Boolean(this.stop) || performance.now() > this.until);
    const context = (this.context = this.runtime.newContext());
    const bridge = context.newFunction("__page", (what, ...args) => {
      let answer = null;
      try { answer = this.answer(context.getString(what), args.map((a) => context.getString(a))); } catch (error) { if (error instanceof Stop) this.stop = error; }
      return answer === null || answer === undefined ? context.null : context.newString(String(answer));
    });
    context.setProp(context.global, "__page", bridge);
    bridge.dispose();
    this.timed(() => { const made = context.evalCode(PAGE, "page.js"); if (made.error) { const error = context.dump(made.error); made.error.dispose(); throw new Error(`The page did not start: ${error?.message}`); } this.tell = made.value; });
  }

  timed(action) {
    const world = this.vm.world, start = performance.now();
    if (this.closed || (world.pageTime ?? 0) > ALL_TIME || this.left <= 0) return null;
    this.until = Math.min(start + this.left, this.vm.deadline);
    try { return action(); } finally {
      const spent = performance.now() - start;
      this.left -= spent; world.pageTime = (world.pageTime ?? 0) + spent;
      if (this.stop) { const stop = this.stop; this.stop = null; throw stop; }
    }
  }

  say(...words) {
    const { context } = this, handles = words.map((w) => context.newString(w));
    const result = context.callFunction(this.tell, context.undefined, ...handles);
    handles.forEach((h) => h.dispose());
    const answer = result.error ? "0" : context.dump(result.value);
    (result.error ?? result.value).dispose();
    return answer;
  }

  run(code) {
    if (!code || code.length > MAX_SCRIPT) return null;
    return this.timed(() => {
      const result = this.context.evalCode(code, "script.js");
      const value = result.error ? null : this.context.dump(result.value);
      (result.error ?? result.value).dispose();
      for (let i = 0; i < 300 && performance.now() < this.until; i++) { this.runtime.executePendingJobs(1000); if (this.say("tick") === "0" && !this.runtime.hasPendingJob()) break; }
      return value;
    });
  }

  answer(what, args) {
    const { vm, view } = this, { phone } = vm.world;
    if (what === "base") return this.address;
    if (what === "agent") return "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/121.0 Mobile Safari/537.36";
    if (what === "base64") return btoa(args[0]);
    if (what === "unbase64") return atob(args[0]);
    if (what === "write") { this.show(args[0]); return ""; }
    if (what === "go") { vm.post(() => openAddress(vm, view, args[0], true)); return ""; }
    if (what === "fetch") {
      const [method, address, body] = args;
      const inside = packed(vm, address);
      if (inside) return decode(inside);
      if (/^(?:https?|wss?):/i.test(address)) { phone.send(address, body); return "{}"; }
      return null;
    }
    if (what === "prompt") {
      const result = make(A("webkit/JsPromptResult"), "", { value: null });
      if (view.chrome) vm.guard(() => vm.invoke(view.chrome, "onJsPrompt", [view, this.address, args[0], args[1], result]));
      return result.n.value;
    }
    if (what === "bridge") {
      const object = view.bridges?.get(args[0]), given = JSON.parse(args[2]);
      const method = object?.cls && vm.methodNamed(object.cls, args[1], given.length);
      const target = method && (vm.findVirtual(object.cls, method.key) ?? method);
      if (!target?.offset) return JSON.stringify({ value: null });
      const value = vm.guard(() => vm.call(target, object, given.map((v, i) => fits(v, target.proto.parameters[i]))));
      const kind = target.proto.returns;
      return JSON.stringify({ value: value === null || value === undefined || kind === "V" ? null : kind === "Z" ? Boolean(value) : /^[BCSIFDJ]$/.test(kind) ? Number(value) : show(vm, value) });
    }
    return null;
  }

  connect() {
    for (const [name, object] of this.view.bridges ?? []) {
      const names = new Set();
      for (let c = object?.cls; c; c = c.parent) for (const m of c.methods.values()) if (!m.name.startsWith("<")) names.add(m.name);
      this.timed(() => this.say("bridge", name, JSON.stringify([...names].slice(0, 300))));
    }
  }

  show(html) {
    for (const part of partsOf(html.slice(0, 4000000))) {
      if (part.tag) {
        this.timed(() => this.say("element", JSON.stringify([part.tag, part.attributes])));
        if (/^(?:img|iframe)$/.test(part.tag) && /^https?:/i.test(part.attributes.src ?? "")) this.vm.world.phone.send(part.attributes.src, "");
      } else if (!part.src) this.run(part.script);
      else { const address = resolve(this.address, part.src), data = packed(this.vm, address); if (data) this.run(decode(data)); else if (/^https?:/i.test(address)) this.vm.world.phone.send(address, ""); }
    }
  }

  close() { if (this.closed) return; this.closed = true; try { this.tell?.dispose(); this.context.dispose(); this.runtime.dispose(); } catch {} }
}

const resolve = (base, address) => { if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return address; try { return new URL(address, base).href; } catch { return address; } };

function packed(vm, address) {
  const match = ASSET.exec(address);
  if (!match) return null;
  let path = match[2];
  try { path = decodeURIComponent(path); } catch {}
  return vm.world.packageFile(`${match[1].toLowerCase() === "res" ? "res" : "assets"}/${path.replace(/^\/+/, "")}`);
}

const tellClient = (vm, view, name, args) => (view.client ? vm.guard(() => vm.invoke(view.client, name, [view, ...args])) : null);

function open(vm, view, html, address) {
  const { world } = vm;
  if (!world.quick || (world.pages ??= []).length >= 12) return;
  const page = new Page(vm, view, address);
  world.pages.push(page);
  view.page?.close();
  view.page = page;
  page.connect();
  page.show(html);
  page.timed(() => page.say("ready"));
  page.run("0");
}

export function openAddress(vm, view, address, asked = false) {
  const { phone } = vm.world, text = String(address);
  view.address = text;
  if (/^javascript:/i.test(text)) { let code = text.slice(11); try { code = decodeURIComponent(code); } catch {} view.page?.run(code); return; }
  if (asked && tellClient(vm, view, "shouldOverrideUrlLoading", [text])) return;
  if (/^https?:/i.test(text)) phone.send(text, "");
  else phone.log("page", "Showed a web page from inside the app", text.slice(0, 300), 0);
  const data = packed(vm, text);
  tellClient(vm, view, "onPageStarted", [text, null]);
  if (data) open(vm, view, decode(data), text.replace(/^(file:)\/+/i, "$1///"));
  tellClient(vm, view, "onPageFinished", [text]);
}

export function openText(vm, view, html, address = "about:blank") {
  vm.world.phone.log("page", "Showed a web page from inside the app", address === "about:blank" ? "" : address.slice(0, 300), 0);
  open(vm, view, html, address);
  tellClient(vm, view, "onPageFinished", [address]);
}

export function pressPages(vm) {
  for (const page of vm.world.pages ?? []) if (!page.closed) { page.timed(() => page.say("press")); page.run("0"); }
}

export const closePages = (world) => { for (const page of world.pages ?? []) page.close(); };
export const usesPages = (vm) => vm.dexes.some((dex) => { for (let i = 0; i < dex.typeIds.count; i++) if (dex.type(i) === A("webkit/WebView")) return true; return false; });

export function pageCalls(define, H, plain) {
  const go = (vm, view, address) => { vm.post(() => openAddress(vm, view, address)); };
  define(H, A("webkit/WebView"), {
    loadUrl: (s, a, vm) => go(vm, s, plain(vm, a[0])),
    loadData: (s, a, vm) => { const text = plain(vm, a[0]), coded = /base64/i.test(plain(vm, a[2])); let html = text; try { html = coded ? decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0))) : /%[0-9a-f]{2}/i.test(text) ? decodeURIComponent(text) : text; } catch {} vm.post(() => openText(vm, s, html)); },
    loadDataWithBaseURL: (s, a, vm) => { const [base, html] = [plain(vm, a[0]) || "about:blank", plain(vm, a[1])]; vm.post(() => openText(vm, s, html, base)); },
    evaluateJavascript: (s, a, vm) => { const code = plain(vm, a[0]), done = a[1]; vm.post(() => { const value = s.page?.run(code); if (done instanceof JObject) vm.guard(() => vm.invoke(done, "onReceiveValue", [JSON.stringify(value ?? null)])); }); },
    addJavascriptInterface: (s, a, vm) => { if (a[0] instanceof JObject) (s.bridges ??= new Map()).set(plain(vm, a[1]), a[0]); },
    removeJavascriptInterface: (s, a, vm) => { s.bridges?.delete(plain(vm, a[0])); },
    setWebViewClient: (s, a) => { s.client = a[0]; }, setWebChromeClient: (s, a) => { s.chrome = a[0]; },
    getUrl: (s) => s.address ?? null, getOriginalUrl: (s) => s.address ?? null,
  });
  define(H, A("webkit/JsPromptResult"), { confirm: (s, a, vm) => { s.n.value = a.length ? plain(vm, a[0]) : ""; }, cancel: () => {} });
}
