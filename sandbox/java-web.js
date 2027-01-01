import { JArray, JObject } from "./phone-vm.js";
import { concat, decode, define, encode, init, inputStream, items, KINDS, make, readAll, show, unsigned } from "./phone-java.js";

const HTTP = (name) => `Lorg/apache/http/${name};`;
const CLIENTS = ["client/HttpClient", "impl/client/DefaultHttpClient", "impl/client/AbstractHttpClient", "impl/client/CloseableHttpClient", "impl/client/InternalHttpClient", "impl/client/SystemDefaultHttpClient"].map(HTTP).concat("Landroid/net/http/AndroidHttpClient;");
const VERBS = [["HttpGet", "GET"], ["HttpPost", "POST"], ["HttpPut", "PUT"], ["HttpDelete", "DELETE"], ["HttpHead", "HEAD"], ["HttpPatch", "PATCH"], ["HttpOptions", "OPTIONS"]];
const ENTITIES = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": "\"", "&apos;": "'" };
const NAMED = new Map(Object.entries(ENTITIES));
const MAX_ELEMENTS = 60000;
const plain = (vm, value) => (value === null || value === undefined ? "" : show(vm, value));
const formText = (text) => encodeURIComponent(text).replace(/%20/g, "+");
const pairsOf = (vm, values) => items(vm, values).map((pair) => `${formText(plain(vm, vm.invoke(pair, "getName")))}=${formText(plain(vm, vm.invoke(pair, "getValue")))}`).join("&");

function bodyOf(vm, entity) {
  if (!(entity instanceof JObject)) return new Uint8Array();
  if (entity.kind === "webbody") return entity.n.data ?? new Uint8Array();
  if (!entity.cls) return new Uint8Array();
  const target = make("Ljava/io/ByteArrayOutputStream;", "out", { chunks: [], size: 0 });
  vm.guard(() => vm.invoke(entity, "writeTo", [target]));
  return concat(target.n.chunks);
}

const newBody = (data) => make(HTTP("entity/ByteArrayEntity"), "webbody", { data });
const header = (name, value) => make(HTTP("message/BasicHeader"), "webpair", { name, value });

function execute(self, args, vm) {
  const request = args.find((value) => value instanceof JObject && (value.kind === "webrequest" || value.cls && vm.methodNamed(value.cls, "getMethod", 0)));
  const host = args.find((value) => value?.kind === "webhost");
  if (!request) throw vm.error("Ljava/io/IOException;", "No request");
  let address = request.kind === "webrequest" ? request.n.url : plain(vm, vm.invoke(request, "getURI"));
  if (host && !/^\w+:/.test(address)) address = `${host.n.scheme}://${host.n.name}${address}`;
  const method = request.kind === "webrequest" ? request.n.method : plain(vm, vm.invoke(request, "getMethod"));
  const headers = (request.n?.headers ?? []).map((pair) => `${pair.n.name}: ${pair.n.value}`).filter((line) => !/^(?:accept|content-type|connection|user-agent):/i.test(line)).join("\n");
  const body = bodyOf(vm, request.kind === "webrequest" ? request.n.entity : null);
  const reply = vm.world.fetch(vm, method, address, headers ? concat([encode(headers + "\n"), body]) : body);
  const response = make(HTTP("client/methods/CloseableHttpResponse"), "webreply", { data: reply, entity: newBody(reply) });
  const handler = args.find((value) => value instanceof JObject && value !== request && (value.kind === "webhandler" || value.cls && vm.methodNamed(value.cls, "handleResponse", 1)));
  if (!handler) return response;
  return handler.kind === "webhandler" ? decode(reply) : vm.invoke(handler, "handleResponse", [response]);
}

const unescape = (text) => text.replace(/&(?:lt|gt|amp|quot|apos);|&#(x?)([0-9a-f]{1,6});/gi, (all, hex, digits) => { if (!digits) return NAMED.get(all.toLowerCase()) ?? all; const code = parseInt(digits, hex ? 16 : 10); return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ""; });

export function readXml(text) {
  const root = { type: 9, name: "#document", attributes: new Map(), children: [], parent: null };
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!(?:[^<>[]|\[[^\]]*\])*>|<\/([^\s>]+)\s*>|<([^\s/>!?][^\s/>]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let node = root, count = 0, last = 0;
  const addText = (value) => { if (node !== root) node.children.push({ type: 3, name: "#text", value, attributes: new Map(), children: [], parent: node }); };
  for (const match of text.replace(/^\ufeff/, "").matchAll(token)) {
    if (/\S/.test(text.slice(last, match.index)) && last) return null;
    last = match.index + match[0].length;
    if (++count > MAX_ELEMENTS) return null;
    const [, cdata, closed, opened, attributes, single, words] = match;
    if (cdata !== undefined) addText(cdata);
    else if (words !== undefined) addText(unescape(words));
    else if (closed !== undefined) { if (node.name !== closed) return null; node = node.parent; }
    else if (opened !== undefined) {
      const next = { type: 1, name: opened, attributes: new Map(), children: [], parent: node };
      for (const [, name, double, one] of attributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) next.attributes.set(name, unescape(double ?? one ?? ""));
      node.children.push(next);
      if (!single) node = next;
    }
  }
  return node === root && root.children.some((child) => child.type === 1) ? root : null;
}

function* walk(node) { for (const child of node.children) { yield child; yield* walk(child); } }
const textOf = (node) => (node.type === 3 ? node.value : node.children.map(textOf).join(""));
const local = (name) => name.replace(/^.*:/, "");
const wrap = (node) => (node ? node.object ??= make(node.type === 9 ? "Lorg/w3c/dom/Document;" : node.type === 1 ? "Lorg/w3c/dom/Element;" : "Lorg/w3c/dom/Text;", "dom", node) : null);
const nodes = (list) => make("Lorg/w3c/dom/NodeList;", "domlist", list);
const attributeNode = (name, value) => (value === undefined ? null : { type: 2, name, value, attributes: new Map(), children: [], parent: null });
const beside = (node, step) => node.parent?.children[node.parent.children.indexOf(node) + step] ?? null;
const matching = (node, name) => [...walk(node)].filter((child) => child.type === 1 && (name === "*" || child.name === name || local(child.name) === name));

function sourceText(vm, value) {
  if (typeof value === "string") return value;
  if (value?.kind === "source") return sourceText(vm, value.n);
  if (value?.kind === "file") return decode(vm.world.phone.readFile(vm, value.n));
  return decode(readAll(vm, value));
}

function parseOrFail(vm, text) {
  vm.charge(text.length * 4);
  const tree = readXml(text);
  if (!tree) throw vm.error("Lorg/xml/sax/SAXException;", "Not valid XML");
  return tree;
}

function sayEvents(vm, handler, tree) {
  const attributesOf = (node) => make("Lorg/xml/sax/Attributes;", "saxattributes", [...node.attributes]);
  const visit = (node) => {
    if (node.type === 3) { const letters = new JArray("[C", Uint16Array.from(node.value, (letter) => letter.charCodeAt(0))); vm.invoke(handler, "characters", [letters, 0, letters.data.length]); return; }
    vm.invoke(handler, "startElement", ["", local(node.name), node.name, attributesOf(node)]);
    for (const child of node.children) visit(child);
    vm.invoke(handler, "endElement", ["", local(node.name), node.name]);
  };
  vm.invoke(handler, "startDocument");
  for (const child of tree.children) visit(child);
  vm.invoke(handler, "endDocument");
}

export function pullEvents(text) {
  const tree = readXml(text), events = [[0, null, 0]];
  if (!tree) return events;
  const visit = (node, depth) => {
    if (node.type === 3) { events.push([4, node, depth - 1]); return; }
    events.push([2, node, depth]);
    for (const child of node.children) visit(child, depth + 1);
    events.push([3, node, depth]);
  };
  for (const child of tree.children) visit(child, 1);
  events.push([1, null, 0]);
  return events;
}

export function storedDeflate(data, bare) {
  const parts = bare ? [] : [Uint8Array.of(0x78, 0x01)];
  for (let at = 0; at === 0 || at < data.length; at += 65535) {
    const part = data.subarray(at, at + 65535);
    parts.push(Uint8Array.of(at + 65535 >= data.length ? 1 : 0, part.length & 255, part.length >> 8, ~part.length & 255, (~part.length >> 8) & 255), part);
  }
  if (!bare) {
    let a = 1, b = 0;
    for (const byte of data) { a = (a + byte) % 65521; b = (b + a) % 65521; }
    parts.push(Uint8Array.of(b >> 8, b & 255, a >> 8, a & 255));
  }
  return concat(parts);
}

const slice = (args) => unsigned(args[0]).slice(args[1] ?? 0, args.length > 1 ? args[1] + args[2] : undefined);
const headersNamed = (self, name) => self.n.headers.filter((pair) => pair.n.name.toLowerCase() === String(name).toLowerCase());
const REQUEST = {
  setEntity: (s, a) => { s.n.entity = a[0]; }, getEntity: (s) => s.n.entity, getURI: (s) => make("Ljava/net/URI;", "uri", s.n.url), setURI: (s, a, vm) => { s.n.url = plain(vm, a[0]); }, getMethod: (s) => s.n.method,
  setHeader: (s, a, vm) => { const pair = a.length > 1 ? header(plain(vm, a[0]), plain(vm, a[1])) : a[0]; if (pair?.kind !== "webpair") return; s.n.headers = s.n.headers.filter((old) => old.n.name !== pair.n.name).concat(pair); },
  addHeader: (s, a, vm) => { const pair = a.length > 1 ? header(plain(vm, a[0]), plain(vm, a[1])) : a[0]; if (pair?.kind === "webpair") s.n.headers.push(pair); },
  getFirstHeader: (s, a) => headersNamed(s, a[0])[0] ?? null, containsHeader: (s, a) => headersNamed(s, a[0]).length > 0, getAllHeaders: (s) => new JArray(`[${HTTP("Header")}`, [...s.n.headers]), abort: () => {}, setParams: () => {}, setConfig: () => {}, releaseConnection: () => {},
};
const DOM = {
  getDocumentElement: (s) => wrap(s.n.children.find((child) => child.type === 1)), getElementsByTagName: (s, a) => nodes(matching(s.n, a[0])), getElementsByTagNameNS: (s, a) => nodes(matching(s.n, a[1])), getElementById: (s, a) => wrap([...walk(s.n)].find((child) => child.attributes.get("id") === a[0])),
  getChildNodes: (s) => nodes(s.n.children), getNodeName: (s) => s.n.name, getTagName: (s) => s.n.name, getLocalName: (s) => local(s.n.name), getName: (s) => s.n.name, getNodeValue: (s) => s.n.value ?? null, getValue: (s) => s.n.value ?? null, getData: (s) => s.n.value ?? "", getWholeText: (s) => s.n.value ?? "", getTextContent: (s) => s.n.value ?? textOf(s.n),
  getNodeType: (s) => s.n.type, getAttribute: (s, a) => s.n.attributes.get(a[0]) ?? "", hasAttribute: (s, a) => s.n.attributes.has(a[0]), getAttributes: (s) => (s.n.type === 1 ? make("Lorg/w3c/dom/NamedNodeMap;", "domlist", [...s.n.attributes].map(([name, value]) => attributeNode(name, value))) : null), hasAttributes: (s) => s.n.attributes.size > 0, getAttributeNode: (s, a) => wrap(attributeNode(a[0], s.n.attributes.get(a[0]))),
  getFirstChild: (s) => wrap(s.n.children[0]), getLastChild: (s) => wrap(s.n.children.at(-1)), getNextSibling: (s) => wrap(beside(s.n, 1)), getPreviousSibling: (s) => wrap(beside(s.n, -1)), getParentNode: (s) => wrap(s.n.parent), hasChildNodes: (s) => s.n.children.length > 0, normalize: () => {}, getOwnerDocument: (s) => { let node = s.n; while (node.parent) node = node.parent; return wrap(node); },
};
for (const [kind, table] of Object.entries({
  webclient: { execute, close: () => {} },
  webrequest: REQUEST,
  webreply: { getEntity: (s) => s.n.entity, getStatusLine: (s) => make(HTTP("message/BasicStatusLine"), "webline", s), setEntity: (s, a) => { s.n.entity = a[0]; }, getFirstHeader: () => null, getLastHeader: () => null, getHeaders: () => new JArray(`[${HTTP("Header")}`, []), getAllHeaders: () => new JArray(`[${HTTP("Header")}`, []), containsHeader: () => false, close: () => {}, getStatusCode: () => 200, getCode: () => 200 },
  webline: { getStatusCode: () => 200, getReasonPhrase: () => "OK", toString: () => "HTTP/1.1 200 OK" },
  webbody: { getContent: (s) => inputStream(s.n.data), getContentLength: (s) => BigInt(s.n.data.length), writeTo: (s, a, vm) => { vm.invoke(a[0], "write", [vm.bytes(s.n.data), 0, s.n.data.length]); }, consumeContent: () => {}, isStreaming: () => true, isRepeatable: () => true, isChunked: () => false, getContentType: () => header("Content-Type", "text/plain"), getContentEncoding: () => null, setContentType: () => {}, setContentEncoding: () => {}, setChunked: () => {}, close: () => {} },
  webpair: { getName: (s) => s.n.name, getValue: (s) => s.n.value, toString: (s) => `${s.n.name}=${s.n.value}` },
  webhost: { getHostName: (s) => s.n.name.replace(/:\d+$/, ""), getSchemeName: (s) => s.n.scheme, toURI: (s) => `${s.n.scheme}://${s.n.name}` },
  dom: DOM,
  domlist: { getLength: (s) => s.n.length, item: (s, a) => wrap(s.n[a[0]]), getNamedItem: (s, a) => wrap(s.n.find((node) => node.name === a[0])) },
  saxattributes: { getLength: (s) => s.n.length, getValue: (s, a) => (typeof a[0] === "number" ? s.n[a[0]]?.[1] : s.n.find(([name]) => name === a.at(-1) || local(name) === a.at(-1))?.[1]) ?? null, getLocalName: (s, a) => local(s.n[a[0]]?.[0] ?? ""), getQName: (s, a) => s.n[a[0]]?.[0] ?? "", getIndex: (s, a) => s.n.findIndex(([name]) => name === a.at(-1)) },
  deflater: { setInput: (s, a) => { s.n.parts.push(slice(a)); }, finish: (s) => { s.n.closing = true; }, finished: (s) => s.n.out !== null && s.n.at >= s.n.out.length, needsInput: (s) => !s.n.closing && !s.n.out, deflate: (s, a) => { if (!s.n.closing && !s.n.out) return 0; s.n.out ??= storedDeflate(concat(s.n.parts), s.n.bare); const from = a[1] ?? 0, size = Math.min(a[2] ?? a[0].data.length, s.n.out.length - s.n.at); unsigned(a[0]).set(s.n.out.subarray(s.n.at, s.n.at + size), from); s.n.at += size; return size; }, reset: (s) => { s.n = { parts: [], out: null, at: 0, closing: false, bare: s.n.bare }; }, end: () => {}, setLevel: () => {}, setStrategy: () => {}, getTotalOut: (s) => s.n.at, getTotalIn: (s) => s.n.parts.reduce((sum, part) => sum + part.length, 0) },
})) KINDS.set(kind, new Map(Object.entries(table)));

export function webCalls() {
  const H = new Map();
  define(H, CLIENTS, { "<init>": init("webclient", () => null), newInstance: () => make(CLIENTS[0], "webclient", null), execute });
  define(H, [HTTP("impl/client/HttpClients"), HTTP("impl/client/HttpClientBuilder")], { createDefault: () => make(CLIENTS[0], "webclient", null), createSystem: () => make(CLIENTS[0], "webclient", null), createMinimal: () => make(CLIENTS[0], "webclient", null), build: () => make(CLIENTS[0], "webclient", null), create: () => new JObject(HTTP("impl/client/HttpClientBuilder")), custom: () => new JObject(HTTP("impl/client/HttpClientBuilder")) });
  for (const name of ["setUserAgent", "setSSLContext", "setSSLSocketFactory", "setDefaultRequestConfig", "setRedirectStrategy", "setConnectionManager", "disableCookieManagement", "useSystemProperties", "setDefaultHeaders", "setSSLHostnameVerifier"]) H.set(`${HTTP("impl/client/HttpClientBuilder")}.${name}`, (s) => s);
  for (const [name, method] of VERBS) define(H, HTTP(`client/methods/${name}`), { "<init>": init("webrequest", (a, vm) => ({ method, url: plain(vm, a[0]), headers: [], entity: null })) });
  define(H, [HTTP("client/methods/HttpEntityEnclosingRequestBase"), HTTP("client/methods/HttpRequestBase")], { "<init>": (s) => { s.kind = "webrequest"; s.n = { method: "POST", url: "", headers: [], entity: null }; } });
  define(H, HTTP("entity/StringEntity"), { "<init>": init("webbody", (a, vm) => ({ data: encode(plain(vm, a[0])) })) });
  define(H, HTTP("client/entity/UrlEncodedFormEntity"), { "<init>": init("webbody", (a, vm) => ({ data: encode(pairsOf(vm, a[0])) })) });
  define(H, HTTP("entity/ByteArrayEntity"), { "<init>": init("webbody", (a) => ({ data: slice(a[0] && typeof a[1] === "number" ? a : [a[0]]) })) });
  define(H, HTTP("entity/InputStreamEntity"), { "<init>": init("webbody", (a, vm) => ({ data: readAll(vm, a[0]).slice() })) });
  define(H, HTTP("entity/FileEntity"), { "<init>": init("webbody", (a, vm) => ({ data: vm.world.phone.readFile(vm, a[0]?.n ?? a[0]) })) });
  define(H, [HTTP("entity/BasicHttpEntity"), HTTP("entity/HttpEntityWrapper"), HTTP("entity/BufferedHttpEntity")], { "<init>": init("webbody", (a, vm) => ({ data: bodyOf(vm, a[0]) })), setContent: (s, a, vm) => { s.n.data = readAll(vm, a[0]).slice(); }, setContentLength: () => {} });
  define(H, HTTP("util/EntityUtils"), { toString: (s, a, vm) => decode(bodyOf(vm, a[0])), toByteArray: (s, a, vm) => vm.bytes(bodyOf(vm, a[0])), consume: () => {}, consumeQuietly: () => {}, getContentCharSet: () => "UTF-8" });
  define(H, [HTTP("message/BasicNameValuePair"), HTTP("message/BasicHeader")], { "<init>": init("webpair", (a, vm) => ({ name: plain(vm, a[0]), value: a[1] === null ? null : plain(vm, a[1]) })) });
  define(H, HTTP("client/utils/URLEncodedUtils"), { format: (s, a, vm) => pairsOf(vm, a[0]) });
  define(H, HTTP("impl/client/BasicResponseHandler"), { "<init>": init("webhandler", () => null), handleResponse: (s, a, vm) => decode(bodyOf(vm, vm.invoke(a[0], "getEntity"))) });
  define(H, HTTP("HttpHost"), { "<init>": init("webhost", (a, vm) => ({ name: plain(vm, a[0]) + (a[1] > 0 ? `:${a[1]}` : ""), scheme: typeof a[2] === "string" ? a[2] : "http" })) });
  define(H, HTTP("HttpVersion"), { toString: () => "HTTP/1.1" });

  define(H, ["Ljavax/xml/parsers/DocumentBuilderFactory;", "Ljavax/xml/parsers/SAXParserFactory;"], { newInstance: (s, a, vm, ref) => new JObject(ref.owner) });
  H.set("Ljavax/xml/parsers/DocumentBuilderFactory;.newDocumentBuilder", () => new JObject("Ljavax/xml/parsers/DocumentBuilder;"));
  define(H, "Ljavax/xml/parsers/DocumentBuilder;", { parse: (s, a, vm) => wrap(parseOrFail(vm, sourceText(vm, a[0]))), newDocument: () => wrap({ type: 9, name: "#document", attributes: new Map(), children: [], parent: null }) });
  define(H, "Lorg/xml/sax/InputSource;", { "<init>": init("source", (a) => a[0] ?? ""), setCharacterStream: (s, a) => { s.n = a[0]; }, setByteStream: (s, a) => { s.n = a[0]; }, setEncoding: () => {}, getCharacterStream: (s) => s.n, getByteStream: (s) => s.n });
  H.set("Ljavax/xml/parsers/SAXParserFactory;.newSAXParser", () => new JObject("Ljavax/xml/parsers/SAXParser;"));
  define(H, "Ljavax/xml/parsers/SAXParser;", { parse: (s, a, vm) => sayEvents(vm, a[1], parseOrFail(vm, sourceText(vm, a[0]))), getXMLReader: () => new JObject("Lorg/xml/sax/XMLReader;") });
  define(H, "Lorg/xml/sax/XMLReader;", { setContentHandler: (s, a) => { s.reads = a[0]; }, parse: (s, a, vm) => { if (s.reads) sayEvents(vm, s.reads, parseOrFail(vm, sourceText(vm, a[0]))); } });
  H.set("Landroid/util/Xml;.parse", (s, a, vm) => sayEvents(vm, a[1], parseOrFail(vm, sourceText(vm, a[0]))));

  define(H, "Ljava/util/zip/Deflater;", { "<init>": init("deflater", (a) => ({ parts: [], out: null, at: 0, closing: false, bare: Boolean(a[1]) })) });
  return H;
}
