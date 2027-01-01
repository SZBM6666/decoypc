import { Arr, Box, NetError, Obj, Ref } from "./dotnet-types.js";
import { Dec, Moment, enumOf, format, lib, show } from "./dotnet-core.js";
import { load, restOf, say, textOf, where } from "./dotnet-io.js";
import { doneTask, newTask } from "./dotnet-threads.js";
import { powershellText } from "./powershell.js";
import { base64, fromUtf8, utf8 } from "./shells.js";

const many = (vm, v) => [...vm.each(v)];
const X = "System.Xml.", L = "System.Xml.Linq.", D = "System.Diagnostics.";

const NAMED = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" };
const plainText = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, n) => (n[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, /^#x/i.test(n) ? parseInt(n.slice(2), 16) : Number(n.slice(1)))) : NAMED[n] ?? all));
const safeText = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const safeValue = (s) => safeText(s).replace(/"/g, "&quot;");
class Node { constructor(kind, name = "", value = "") { this.kind = kind; this.name = name; this.value = value; this.kids = []; this.attrs = []; this.up = null; } }
const join = (up, node, at = up.kids.length) => { if (node.up) node.up.kids.splice(node.up.kids.indexOf(node), 1); node.up = up; up.kids.splice(at, 0, node); return node; };
const damaged = (vm, what) => vm.fault(`${X}XmlException`, what);
export function parseXml(vm, text) {
  const root = new Node("document"), part = /<!--([\s\S]*?)-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?([\s\S]*?)\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
  let at = root, last = 0;
  text = text.replace(/^\ufeff/, "");
  vm.spend(text.length * 2);
  if (!text.trim()) throw damaged(vm, "Root element is missing.");
  for (let m; (m = part.exec(text)); ) {
    last = part.lastIndex;
    vm.tick();
    if (m[1] !== undefined) join(at, new Node("comment", "#comment", m[1]));
    else if (m[2] !== undefined) join(at, new Node("cdata", "#cdata-section", m[2]));
    else if (m[3] !== undefined) { const [, name, value = ""] = /^(\S+)\s*([\s\S]*)$/.exec(m[3]) ?? [null, m[3]]; join(at, new Node(name === "xml" ? "declaration" : "instruction", name, value)); } else if (m[4] !== undefined) { if (at.name !== m[4]) throw damaged(vm, `The '${at.name}' start tag does not match the end tag of '${m[4]}'.`); at = at.up; } else if (m[5] !== undefined) {
      const made = join(at, new Node("element", m[5]));
      for (const [, name, value] of m[6].matchAll(/([^\s=]+)\s*=\s*("[^"]*"|'[^']*')/g)) { const a = new Node("attribute", name, plainText(value.slice(1, -1))); a.up = made; made.attrs.push(a); }
      if (m[7]) made.empty = true; else at = made;
    } else if (m[8] !== undefined && (m[8].trim() ? at !== root || (() => { throw damaged(vm, "Data at the root level is invalid. Line 1, position 1."); })() : false)) join(at, new Node("text", "#text", plainText(m[8])));
  }
  if (last < text.length || at !== root) throw damaged(vm, at !== root ? `Unexpected end of file has occurred. The following elements are not closed: ${at.name}.` : "Data at the root level is invalid. Line 1, position 1.");
  if (!root.kids.some((k) => k.kind === "element")) throw damaged(vm, "Root element is missing.");
  return root;
}
const inner = (n) => (n.kind === "element" || n.kind === "document" ? n.kids.map((k) => (k.kind === "comment" || k.kind === "instruction" || k.kind === "declaration" ? "" : inner(k))).join("") : n.value);
const outer = (n, pad = null, deep = 0) => {
  const line = pad === null ? "" : "\r\n", gap = pad === null ? "" : pad.repeat(deep);
  switch (n.kind) {
    case "document": return n.kids.map((k) => outer(k, pad, deep)).join(line);
    case "text": return safeText(n.value);
    case "cdata": return `<![CDATA[${n.value}]]>`;
    case "comment": return `${gap}<!--${n.value}-->`;
    case "declaration": case "instruction": return `${gap}<?${n.name} ${n.value}?>`;
    case "attribute": return `${n.name}="${safeValue(n.value)}"`;
    default: {
      const open = `${gap}<${n.name}${n.attrs.map((a) => ` ${outer(a)}`).join("")}`;
      if (!n.kids.length) return n.empty === false ? `${open}></${n.name}>` : `${open} />`;
      if (pad === null || n.kids.some((k) => k.kind === "text" || k.kind === "cdata")) return `${open}>${n.kids.map((k) => outer(k)).join("")}</${n.name}>`;
      return `${open}>${line}${n.kids.map((k) => outer(k, pad, deep + 1)).join(line)}${line}${gap}</${n.name}>`;
    }
  }
};
const bare = (name) => name.replace(/^[^:]*:/, "");
const all = (n, out = []) => { for (const k of n.kids) { if (k.kind === "element") { out.push(k); all(k, out); } } return out; };
const topOf = (n) => { while (n.up) n = n.up; return n; };
const elements = (n) => n.kids.filter((k) => k.kind === "element");
function select(vm, from, path) {
  const found = new Set();
  for (const one of path.split("|")) {
    let at = [from], rest = one.trim();
    if (rest.startsWith("/")) at = [topOf(from)];
    const step = /^(\/\/|\/)?(\.\.|\.|@?[\w:*.-]+(?:\(\))?)((?:\[[^\]]*\])*)/;
    while (rest) {
      const m = step.exec(rest);
      if (!m) throw vm.stop(`the XPath ${path}`);
      rest = rest.slice(m[0].length);
      const name = m[2];
      let next = [];
      for (const n of at) {
        const scope = m[1] === "//" ? [n, ...all(n)] : [n];
        for (const s of scope) {
          vm.tick();
          let hits = name === "." ? [s] : name === ".." ? (s.up ? [s.up] : []) : name[0] === "@" ? s.attrs.filter((a) => name === "@*" || a.name === name.slice(1)) : name === "text()" ? s.kids.filter((k) => k.kind === "text" || k.kind === "cdata") : name === "node()" ? s.kids : elements(s).filter((e) => name === "*" || e.name === name || bare(e.name) === bare(name));
          for (const [, test] of m[3].matchAll(/\[([^\]]*)\]/g)) {
            const equal = /^\s*(@?[\w:.-]+|text\(\)|\.)\s*(!?=)\s*(?:'([^']*)'|"([^"]*)"|(\d+))\s*$/.exec(test);
            if (/^\d+$/.test(test)) hits = hits.slice(Number(test) - 1, Number(test));
            else if (test === "last()") hits = hits.slice(-1);
            else if (equal || /^@?[\w:.-]+$/.test(test)) hits = hits.filter((h) => { const what = select(vm, h, equal ? equal[1] : test); return equal ? what.some((w) => inner(w) === (equal[3] ?? equal[4] ?? equal[5])) === (equal[2] === "=") : what.length > 0; });
            else throw vm.stop(`the XPath ${path}`);
          }
          next.push(...hits);
        }
      }
      at = [...new Set(next)];
    }
    for (const n of at) found.add(n);
  }
  return [...found];
}
const source = (vm, v) => (typeof v === "string" ? (/^\s*</.test(v) ? v : fromUtf8(load(vm, v.replace(/^file:\/\/\//i, "")))) : v?.n?.reading ? v.n.reading.text : v?.n?.stream || vm.is(v, vm.type("System.IO.Stream")) ? textFrom(restOf(vm, v)) : (() => { const n = textOf(vm, v), out = n.s.slice(n.at); n.at = n.s.length; return out; })());
const textFrom = (b) => (b[0] === 0xff && b[1] === 0xfe ? new TextDecoder("utf-16le").decode(b.subarray(2)) : fromUtf8(b));
const target = (vm, v, text) => { if (typeof v === "string") vm.session.write(where(vm, v), utf8(text)); else if (typeof v.n?.s === "string" && /Builder/.test(v.t.name)) v.n.s += text; else if (v.n?.writing) v.n.writing.put(text); else if (v.n?.stream || vm.is(v, vm.type("System.IO.Stream"))) vm.send(v, "Write", vm.bytes(utf8(text)), 0, utf8(text).length); else say(vm, v, text); };

const KIND = { document: "XmlDocument", element: "XmlElement", attribute: "XmlAttribute", text: "XmlText", cdata: "XmlCDataSection", comment: "XmlComment", declaration: "XmlDeclaration", instruction: "XmlProcessingInstruction" };
const TYPES = { element: 1, attribute: 2, text: 3, cdata: 4, instruction: 7, comment: 8, document: 9, declaration: 17 };
const nodeOf = (vm, n) => { if (!n) return null; if (!n.shown) { n.shown = new Obj(vm.type(X + KIND[n.kind]), []); n.shown.n = { node: n }; } return n.shown; };
const listOf = (vm, list) => vm.native(`${X}XmlNodeList`, { items: list.map((n) => nodeOf(vm, n)) });
const the = (o) => o.n.node;
const siblings = (o, by) => { const n = the(o), list = n.up?.kids ?? []; return list[list.indexOf(n) + by] ?? null; };
const putInner = (vm, n, text) => { if (n.kind === "element") { n.kids = []; if (text) join(n, new Node("text", "#text", text)); } else n.value = text ?? ""; };
const attribute = (n, name) => n.attrs.find((a) => a.name === name) ?? null;
const setAttribute = (n, name, value) => { const old = attribute(n, name); if (old) old.value = String(value ?? ""); else { const a = new Node("attribute", name, String(value ?? "")); a.up = n; n.attrs.push(a); } };
const named = (vm, o, name, ns) => elements(the(o)).find((e) => e.name === name || (ns !== undefined && bare(e.name) === name)) ?? null;
const NODE = {
  get_Name: (vm, o) => (the(o).kind === "document" ? "#document" : the(o).name), get_LocalName: (vm, o) => bare(the(o).name), get_Prefix: (vm, o) => /^([^:]*):/.exec(the(o).name)?.[1] ?? "", get_NamespaceURI: (vm, o) => attribute(the(o), "xmlns")?.value ?? "", get_NodeType: (vm, o) => TYPES[the(o).kind], get_Value: (vm, o) => (/element|document/.test(the(o).kind) ? null : the(o).value), set_Value: (vm, o, v) => { the(o).value = v; },
  get_InnerText: (vm, o) => inner(the(o)), set_InnerText: (vm, o, v) => putInner(vm, the(o), v), get_InnerXml: (vm, o) => the(o).kids.map((k) => outer(k)).join(""), set_InnerXml: (vm, o, v) => { const n = the(o); n.kids = []; for (const k of parseXml(vm, `<r>${v}</r>`).kids[0].kids.slice()) join(n, k); }, get_OuterXml: (vm, o) => outer(the(o)),
  get_ChildNodes: (vm, o) => listOf(vm, the(o).kids), get_HasChildNodes: (vm, o) => the(o).kids.length > 0, get_FirstChild: (vm, o) => nodeOf(vm, the(o).kids[0]), get_LastChild: (vm, o) => nodeOf(vm, the(o).kids.at(-1)), get_NextSibling: (vm, o) => nodeOf(vm, siblings(o, 1)), get_PreviousSibling: (vm, o) => nodeOf(vm, siblings(o, -1)), get_ParentNode: (vm, o) => nodeOf(vm, the(o).up), get_OwnerDocument: (vm, o) => nodeOf(vm, topOf(the(o)).kind === "document" ? topOf(the(o)) : the(o).home), get_Attributes: (vm, o) => (the(o).kind === "element" ? vm.native(`${X}XmlAttributeCollection`, { node: the(o) }) : null),
  "get_Item/1": (vm, o, name) => nodeOf(vm, named(vm, o, name)), "get_Item/2": (vm, o, name, ns) => nodeOf(vm, named(vm, o, name, ns)), SelectSingleNode: (vm, o, path) => nodeOf(vm, select(vm, the(o), path)[0]), SelectNodes: (vm, o, path) => listOf(vm, select(vm, the(o), path)),
  AppendChild: (vm, o, c) => { join(the(o), the(c)); return c; }, PrependChild: (vm, o, c) => { join(the(o), the(c), 0); return c; }, InsertBefore: (vm, o, c, at) => { join(the(o), the(c), at ? the(o).kids.indexOf(the(at)) : undefined); return c; }, InsertAfter: (vm, o, c, at) => { join(the(o), the(c), at ? the(o).kids.indexOf(the(at)) + 1 : 0); return c; }, RemoveChild: (vm, o, c) => { the(o).kids = the(o).kids.filter((k) => k !== the(c)); the(c).up = null; return c; }, ReplaceChild: (vm, o, c, old) => { const at = the(o).kids.indexOf(the(old)); the(o).kids.splice(at, 1); the(old).up = null; join(the(o), the(c), at); return old; }, RemoveAll: (vm, o) => { the(o).kids = []; the(o).attrs = []; },
  CloneNode: (vm, o, deep) => { const twin = (n) => { const c = new Node(n.kind, n.name, n.value); c.attrs = n.attrs.map(twin); c.attrs.forEach((a) => { a.up = c; }); if (deep) for (const k of n.kids) join(c, twin(k)); return c; }; return nodeOf(vm, twin(the(o))); }, GetEnumerator: (vm, o) => vm.walker(the(o).kids.map((k) => nodeOf(vm, k))), WriteTo: (vm, o, w) => target(vm, w, outer(the(o))), Normalize: () => undefined,
};
lib(`${X}XmlNode`, { faces: ["System.Collections.IEnumerable", "System.ICloneable"], m: NODE });
lib(`${X}XmlLinkedNode`, { base: `${X}XmlNode` });
for (const name of ["XmlText", "XmlCDataSection", "XmlComment", "XmlDeclaration", "XmlProcessingInstruction"]) lib(X + name, { base: `${X}XmlLinkedNode`, m: { get_Data: (vm, o) => the(o).value, get_InnerText: (vm, o) => the(o).value } });
lib(`${X}XmlAttribute`, { base: `${X}XmlNode`, m: { get_OwnerElement: (vm, o) => nodeOf(vm, the(o).up) } });
lib(`${X}XmlElement`, { base: `${X}XmlLinkedNode`, m: { GetAttribute: (vm, o, name) => attribute(the(o), name)?.value ?? "", SetAttribute: (vm, o, ...a) => setAttribute(the(o), a[0], a.at(-1)), HasAttribute: (vm, o, name) => Boolean(attribute(the(o), name)), RemoveAttribute: (vm, o, name) => { the(o).attrs = the(o).attrs.filter((a) => a.name !== name); }, GetAttributeNode: (vm, o, name) => nodeOf(vm, attribute(the(o), name)), get_HasAttributes: (vm, o) => the(o).attrs.length > 0, get_IsEmpty: (vm, o) => !the(o).kids.length, GetElementsByTagName: (vm, o, name) => listOf(vm, all(the(o)).filter((e) => name === "*" || e.name === name)) } });
const made = (kind) => (vm, o, ...a) => { const n = new Node(kind, kind === "text" ? "#text" : kind === "comment" ? "#comment" : kind === "cdata" ? "#cdata-section" : kind === "declaration" ? "xml" : a.length === 3 && a[0] ? `${a[0]}:${a[1]}` : a.length === 3 ? a[1] : a[0], kind === "text" || kind === "comment" || kind === "cdata" ? a[0] : kind === "declaration" ? `version="${a[0]}"${a[1] ? ` encoding="${a[1]}"` : ""}${a[2] ? ` standalone="${a[2]}"` : ""}` : kind === "instruction" ? a[1] : ""); n.home = the(o); return nodeOf(vm, n); };
const fillDocument = (vm, o, text) => { const root = parseXml(vm, text); root.shown = o; o.n.node = root; };
lib(`${X}XmlDocument`, { base: `${X}XmlNode`, m: { ".ctor": (vm, o) => { const n = new Node("document"); n.shown = o; o.n = { node: n }; }, Load: (vm, o, v) => fillDocument(vm, o, source(vm, v)), LoadXml: (vm, o, s) => fillDocument(vm, o, s), Save: (vm, o, to) => target(vm, to, outer(the(o), "  ")), get_DocumentElement: (vm, o) => nodeOf(vm, elements(the(o))[0]), CreateElement: made("element"), CreateAttribute: made("attribute"), CreateTextNode: made("text"), CreateComment: made("comment"), CreateCDataSection: made("cdata"), CreateXmlDeclaration: made("declaration"), CreateProcessingInstruction: made("instruction"), GetElementsByTagName: (vm, o, name) => listOf(vm, all(the(o)).filter((e) => name === "*" || e.name === name)), ImportNode: (vm, o, n, deep) => NODE.CloneNode(vm, n, deep), GetElementById: (vm, o, id) => nodeOf(vm, all(the(o)).find((e) => attribute(e, "id")?.value === id)), set_PreserveWhitespace: () => undefined, get_PreserveWhitespace: () => false, set_XmlResolver: () => undefined, get_NameTable: () => null, get_Schemas: () => null } });
lib(`${X}XmlNodeList`, { faces: ["System.Collections.IEnumerable", "System.IDisposable"], m: { get_Count: (vm, l) => l.n.items.length, get_ItemOf: (vm, l, i) => l.n.items[i] ?? null, Item: (vm, l, i) => l.n.items[i] ?? null, GetEnumerator: (vm, l) => vm.walker(l.n.items), Dispose: () => undefined } });
const pick = (vm, c, i) => nodeOf(vm, typeof i === "number" ? the(c).attrs[i] : attribute(the(c), i));
lib([`${X}XmlAttributeCollection`, `${X}XmlNamedNodeMap`], { faces: ["System.Collections.IEnumerable"], m: { get_Count: (vm, c) => the(c).attrs.length, get_ItemOf: pick, Item: pick, GetNamedItem: pick, Append: (vm, c, a) => { setAttribute(the(c), the(a).name, the(a).value); return a; }, SetNamedItem: (vm, c, a) => { setAttribute(the(c), the(a).name, the(a).value); return a; }, Remove: (vm, c, a) => { the(c).attrs = the(c).attrs.filter((x) => x.name !== the(a).name); return a; }, RemoveNamedItem: (vm, c, name) => { the(c).attrs = the(c).attrs.filter((x) => x.name !== name); return null; }, RemoveAll: (vm, c) => { the(c).attrs = []; }, GetEnumerator: (vm, c) => vm.walker(the(c).attrs.map((a) => nodeOf(vm, a))) } });
lib([`${X}XmlNamespaceManager`, `${X}NameTable`, `${X}XmlUrlResolver`, `${X}XmlSecureResolver`], { m: { ".ctor": (vm, o) => { o.n = {}; }, AddNamespace: () => undefined, get_DefaultNamespace: () => "", LookupNamespace: () => null, set_Credentials: () => undefined } });
lib(`${X}XmlException`, { base: "System.SystemException", m: { get_LineNumber: () => 1, get_LinePosition: () => 1 } });
enumOf(`${X}XmlNodeType`, { None: 0, Element: 1, Attribute: 2, Text: 3, CDATA: 4, EntityReference: 5, Entity: 6, ProcessingInstruction: 7, Comment: 8, Document: 9, DocumentType: 10, Whitespace: 13, SignificantWhitespace: 14, EndElement: 15, EndEntity: 16, XmlDeclaration: 17 });
enumOf(`${X}Formatting`, ["None", "Indented"]); enumOf(`${X}DtdProcessing`, ["Prohibit", "Ignore", "Parse"]); enumOf(`${X}ConformanceLevel`, ["Auto", "Fragment", "Document"]);

const flatten = (n, out, deep = 0) => { for (const k of n.kids) { out.push({ node: k, deep }); if (k.kind === "element" && (k.kids.length || !k.empty)) { flatten(k, out, deep + 1); out.push({ node: k, deep, end: true }); } } return out; };
const reader = (vm, o, text) => { o.n = { reading: { text, get steps() { delete this.steps; return (this.steps = flatten(parseXml(vm, text), [])); } }, at: -1, attr: -1 }; };
const now = (o) => o.n.reading.steps[o.n.at] ?? null;
const seen = (o) => { const s = now(o); return !s ? null : o.n.attr >= 0 ? s.node.attrs[o.n.attr] : s.node; };
const step = (o) => { o.n.attr = -1; o.n.at = Math.min(o.n.at + 1, o.n.reading.steps.length); return o.n.at < o.n.reading.steps.length; };
const content = (o) => { while (now(o) && /comment|instruction|declaration/.test(now(o).node.kind) || o.n.at < 0) if (!step(o)) break; return now(o) ? (now(o).end ? 15 : TYPES[now(o).node.kind]) : 0; };
const skipPast = (o) => { const s = now(o); if (s?.node.kind === "element" && !s.end && !(s.node.empty && !s.node.kids.length)) while (step(o)) if (now(o).end && now(o).node === s.node) break; step(o); };
const follow = (o, name) => { while (step(o)) if (!now(o).end && now(o).node.kind === "element" && (now(o).node.name === name || bare(now(o).node.name) === name)) return true; return false; };
const wholeText = (vm, o) => { const s = now(o); if (!s) return ""; const text = inner(s.node); skipPast(o); return text; };
const get = (o, i) => { const s = now(o); return !s ? null : typeof i === "number" ? s.node.attrs[i]?.value ?? null : attribute(s.node, i)?.value ?? null; };
const READER = {
  Create: (vm, v) => { const o = vm.native(`${X}XmlReader`, {}); reader(vm, o, source(vm, v)); return o; }, Read: (vm, o) => step(o), get_NodeType: (vm, o) => (now(o) ? (now(o).end ? 15 : TYPES[seen(o).kind]) : 0), get_Name: (vm, o) => seen(o)?.name?.replace(/^#.*/, "") ?? "", get_LocalName: (vm, o) => bare(seen(o)?.name?.replace(/^#.*/, "") ?? ""), get_Value: (vm, o) => (seen(o) && seen(o).kind !== "element" ? seen(o).value : ""), get_NamespaceURI: () => "", get_Prefix: () => "", get_Depth: (vm, o) => now(o)?.deep ?? 0, get_IsEmptyElement: (vm, o) => Boolean(now(o)?.node.empty && !now(o).node.kids.length), get_HasAttributes: (vm, o) => Boolean(now(o)?.node.attrs.length), get_AttributeCount: (vm, o) => now(o)?.node.attrs.length ?? 0, get_HasValue: (vm, o) => seen(o)?.kind !== "element", get_EOF: (vm, o) => o.n.at >= o.n.reading.steps.length, get_ReadState: (vm, o) => (o.n.at < 0 ? 0 : now(o) ? 1 : 3),
  GetAttribute: (vm, o, i) => get(o, i), get_Item: (vm, o, i) => get(o, i), MoveToContent: (vm, o) => content(o), MoveToElement: (vm, o) => { const was = o.n.attr >= 0; o.n.attr = -1; return was; }, MoveToFirstAttribute: (vm, o) => { if (!now(o)?.node.attrs.length || now(o).end) return false; o.n.attr = 0; return true; }, MoveToNextAttribute: (vm, o) => { if (!now(o) || now(o).end || o.n.attr + 1 >= now(o).node.attrs.length) return false; o.n.attr++; return true; }, MoveToAttribute: (vm, o, i) => { const at = typeof i === "number" ? i : now(o)?.node.attrs.findIndex((a) => a.name === i) ?? -1; if (at < 0) return typeof i === "number" ? undefined : false; o.n.attr = at; return typeof i === "number" ? undefined : true; },
  IsStartElement: (vm, o, name) => content(o) === 1 && (typeof name !== "string" || now(o).node.name === name), ReadStartElement: (vm, o) => { content(o); step(o); }, ReadEndElement: (vm, o) => { content(o); step(o); }, ReadToFollowing: (vm, o, name) => follow(o, name), ReadToDescendant: (vm, o, name) => { const s = now(o); if (s && s.node.empty) return false; while (step(o)) { if (s && now(o).end && now(o).node === s.node) return false; if (!now(o).end && now(o).node.name === name) return true; } return false; }, ReadToNextSibling: (vm, o, name) => { const deep = now(o)?.deep ?? 0; skipPast(o); while (now(o) && now(o).deep >= deep) { if (!now(o).end && now(o).deep === deep && now(o).node.name === name) return true; step(o); } return false; },
  ReadString: (vm, o) => { const s = now(o); if (s?.node.kind === "element" && !s.end) step(o); let out = ""; while (now(o) && /text|cdata/.test(now(o).node.kind)) { out += now(o).node.value; step(o); } return out; }, ReadElementContentAsString: wholeText, ReadElementString: (vm, o) => { content(o); return wholeText(vm, o); }, ReadContentAsString: (vm, o) => READER.ReadString(vm, o), ReadElementContentAsInt: (vm, o) => parseInt(wholeText(vm, o), 10) || 0, ReadElementContentAsBoolean: (vm, o) => /^(?:true|1)$/.test(wholeText(vm, o)), ReadInnerXml: (vm, o) => { const s = now(o), text = s ? s.node.kids.map((k) => outer(k)).join("") : ""; skipPast(o); return text; }, ReadOuterXml: (vm, o) => { const s = now(o), text = s ? outer(s.node) : ""; skipPast(o); return text; }, Skip: (vm, o) => skipPast(o), ReadSubtree: (vm, o) => READER.Create(vm, outer(now(o).node)), Close: () => undefined, Dispose: () => undefined, get_LineNumber: () => 1, get_LinePosition: () => 1, HasLineInfo: () => true, set_WhitespaceHandling: () => undefined, set_DtdProcessing: () => undefined, set_XmlResolver: () => undefined, set_Namespaces: () => undefined, set_ProhibitDtd: () => undefined,
};
lib(`${X}XmlReader`, { faces: ["System.IDisposable", `${X}IXmlLineInfo`], m: READER });
lib([`${X}XmlTextReader`, `${X}XmlNodeReader`], { base: `${X}XmlReader`, m: { ".ctor": (vm, o, v) => reader(vm, o, v?.n?.node ? outer(the(v)) : source(vm, v)) } });

class Writing {
  constructor(vm, to, pad, declare) { Object.assign(this, { vm, to, pad, declare, root: new Node("document"), done: false }); this.at = this.root; this.raw = ""; }
  put(text) { const n = new Node("text"); n.raw = text; for (const k of parseXml(this.vm, `<r>${text}</r>`).kids[0].kids.slice()) join(this.at, k); }
  add(kind, name, value) { return join(this.at, new Node(kind, name, value)); }
  flush(last) { if (this.done || !last) return; this.done = true; const head = this.declare ? `<?xml version="1.0" encoding="utf-8"?>${this.pad === null ? "" : "\r\n"}` : ""; if (this.root.kids.length) target(this.vm, this.to, head + outer(this.root, this.pad)); }
}
const writingOn = (vm, o, to, set) => { const s = set?.n ?? {}; o.n = { writing: new Writing(vm, to, s.Indent ? s.IndentChars ?? "  " : null, set !== undefined ? !s.OmitXmlDeclaration : false) }; };
const w = (o) => o.n.writing, closeWriter = (vm, o) => { w(o).flush(true); if (typeof w(o).to !== "string" && !w(o).to?.n?.text && w(o).to?.n?.close) vm.send(w(o).to, "Close"); };
const valued = (vm, v) => (v === null || v === undefined ? "" : typeof v === "string" ? v : v instanceof Box && v.t.code === 2 ? (v.v ? "true" : "false") : show(vm, v, vm.m.sig.params.at(-1)));
const nameFrom = (vm, a) => (a.length >= 3 && a[0] ? `${a[0]}:${a[1]}` : a.length >= 3 ? a[1] : a[0]);
const WRITER = {
  Create: (vm, to, set = null) => { const o = vm.native(`${X}XmlWriter`, {}); writingOn(vm, o, to?.n?.b !== undefined ? to : to, set ?? {}); return o; }, WriteStartDocument: (vm, o) => { w(o).declare = true; }, WriteEndDocument: () => undefined, WriteStartElement: (vm, o, ...a) => { w(o).at = w(o).add("element", nameFrom(vm, a)); }, WriteEndElement: (vm, o) => { w(o).at = w(o).at.up ?? w(o).root; }, WriteFullEndElement: (vm, o) => { w(o).at.empty = false; w(o).at = w(o).at.up ?? w(o).root; }, WriteElementString: (vm, o, ...a) => { const e = w(o).add("element", a[0]); putInner(vm, e, a.at(-1) ?? ""); }, WriteAttributeString: (vm, o, ...a) => setAttribute(w(o).at, a.length === 4 && a[0] ? `${a[0]}:${a[1]}` : a.length === 4 ? a[1] : a[0], a.at(-1)), WriteStartAttribute: (vm, o, ...a) => { o.n.attr = nameFrom(vm, a); setAttribute(w(o).at, o.n.attr, ""); }, WriteEndAttribute: (vm, o) => { o.n.attr = null; },
  WriteString: (vm, o, s) => { if (o.n.attr) setAttribute(w(o).at, o.n.attr, s); else if (s) w(o).add("text", "#text", s); }, WriteValue: (vm, o, v) => WRITER.WriteString(vm, o, valued(vm, v)), WriteCData: (vm, o, s) => { w(o).add("cdata", "", s); }, WriteComment: (vm, o, s) => { w(o).add("comment", "", s); }, WriteProcessingInstruction: (vm, o, a, b) => { w(o).add("instruction", a, b); }, WriteRaw: (vm, o, s) => w(o).put(s), WriteWhitespace: () => undefined, WriteNode: (vm, o, r) => { w(o).put(r.n.reading.text.replace(/<\?xml[^>]*\?>/, "")); }, Flush: (vm, o) => { if (w(o).at === w(o).root) w(o).flush(true); }, Close: closeWriter, Dispose: closeWriter, set_Formatting: (vm, o, v) => { w(o).pad = v ? "  " : null; }, set_Indentation: () => undefined, set_IndentChar: () => undefined, WriteDocType: () => undefined, LookupPrefix: () => null, get_Settings: () => null,
};
lib(`${X}XmlWriter`, { faces: ["System.IDisposable"], m: WRITER });
lib(`${X}XmlTextWriter`, { base: `${X}XmlWriter`, m: { ".ctor": (vm, o, to) => writingOn(vm, o, to) } });
const bag = (names, blank = {}) => ({ ".ctor": (vm, o) => { o.n = {}; }, ...Object.fromEntries(names.flatMap((n) => [[`get_${n}`, (vm, o) => o.n[n] ?? blank[n] ?? null], [`set_${n}`, (vm, o, v) => { o.n[n] = v; }]])) });
lib(`${X}XmlWriterSettings`, { m: bag(["Indent", "IndentChars", "Encoding", "OmitXmlDeclaration", "NewLineChars", "NewLineHandling", "NewLineOnAttributes", "ConformanceLevel", "CloseOutput", "CheckCharacters", "Async"]) });
lib(`${X}XmlReaderSettings`, { m: { ...bag(["IgnoreWhitespace", "IgnoreComments", "IgnoreProcessingInstructions", "DtdProcessing", "ProhibitDtd", "XmlResolver", "ConformanceLevel", "CheckCharacters", "CloseInput", "MaxCharactersFromEntities", "MaxCharactersInDocument", "ValidationType", "ValidationFlags", "Async", "NameTable", "Schemas"]), add_ValidationEventHandler: () => undefined } });
lib(`${X}XmlConvert`, { m: { ToString: (vm, v) => valued(vm, v), ToInt32: (vm, s) => parseInt(s, 10) || 0, ToBoolean: (vm, s) => /^(?:true|1)$/.test(s), EncodeName: (vm, s) => s, DecodeName: (vm, s) => s, EncodeLocalName: (vm, s) => s } });

const LINQ = { document: "XDocument", element: "XElement", attribute: "XAttribute", text: "XText", cdata: "XCData", comment: "XComment", declaration: "XDeclaration", instruction: "XProcessingInstruction" };
const linq = (vm, n) => { if (!n) return null; if (!n.linq) { n.linq = new Obj(vm.type(L + LINQ[n.kind]), []); n.linq.n = { node: n }; } return n.linq; };
const nameText = (v) => (typeof v === "string" ? v : v?.n?.name ?? "").replace(/^\{([^}]*)\}/, "");
const xname = (vm, name, space = "") => vm.native(`${L}XName`, { name, space });
const match = (n, name) => name === undefined || n.name === nameText(name) || bare(n.name) === nameText(name);
const some = (vm, kind, list) => vm.collection("System.Collections.Generic.List`1", [vm.type(L + kind)], list.map((n) => linq(vm, n)));
const pour = (vm, n, v) => { if (v === null || v === undefined) return; if (v instanceof Box || typeof v !== "object") { const text = valued(vm, v); if (text) join(n, new Node("text", "#text", text)); return; } if (v.n?.node) { const c = the(v); if (c.kind === "attribute") setAttribute(n, c.name, c.value); else if (c.kind === "document") for (const k of c.kids.slice()) join(n, k); else join(n, c.up ? the(NODE.CloneNode(vm, { n: { node: c } }, true)) : c); return; } if (v instanceof Arr || vm.is(v, vm.type("System.Collections.IEnumerable"))) { for (const x of many(vm, v)) pour(vm, n, x); return; } join(n, new Node("text", "#text", vm.text(v))); };
const drop = (n) => { if (!n.up) return; if (n.kind === "attribute") n.up.attrs = n.up.attrs.filter((a) => a !== n); else n.up.kids.splice(n.up.kids.indexOf(n), 1); n.up = null; };
const CONTAINER = { Elements: (vm, o, name) => some(vm, "XElement", elements(the(o)).filter((e) => match(e, name))), Element: (vm, o, name) => linq(vm, elements(the(o)).find((e) => match(e, name))), Descendants: (vm, o, name) => some(vm, "XElement", all(the(o)).filter((e) => match(e, name))), Nodes: (vm, o) => some(vm, "XNode", the(o).kids), get_FirstNode: (vm, o) => linq(vm, the(o).kids[0]), get_LastNode: (vm, o) => linq(vm, the(o).kids.at(-1)), "Add/1": (vm, o, v) => (v instanceof Arr ? many(vm, v).forEach((x) => pour(vm, the(o), x)) : pour(vm, the(o), v)), AddFirst: (vm, o, v) => { const n = the(o), old = n.kids.length; pour(vm, n, v); n.kids.unshift(...n.kids.splice(old)); }, RemoveNodes: (vm, o) => { the(o).kids = []; } };
lib(`${L}XObject`, { m: { get_Parent: (vm, o) => (the(o).up?.kind === "element" ? linq(vm, the(o).up) : null), get_Document: (vm, o) => (topOf(the(o)).kind === "document" ? linq(vm, topOf(the(o))) : null), get_NodeType: (vm, o) => TYPES[the(o).kind], ToString: (vm, o, flat) => outer(the(o), flat === true ? null : "  "), Remove: (vm, o) => drop(the(o)) } });
lib(`${L}XNode`, { base: `${L}XObject`, m: { ReplaceWith: (vm, o, v) => { const n = the(o), up = n.up, at = up.kids.indexOf(n), before = up.kids.length; drop(n); pour(vm, up, v); up.kids.splice(at, 0, ...up.kids.splice(before - 1)); }, get_NextNode: (vm, o) => linq(vm, siblings(o, 1)), Ancestors: (vm, o) => { const out = []; for (let n = the(o).up; n?.kind === "element"; n = n.up) out.push(n); return some(vm, "XElement", out); } } });
lib(`${L}XContainer`, { base: `${L}XNode`, m: CONTAINER });
const parsed = (vm, text) => { const root = parseXml(vm, text); return root; }, saved = (vm, o, to) => target(vm, to, (the(o).kind === "document" && the(o).kids.some((k) => k.kind === "declaration") ? "" : "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n") + outer(the(o), "  "));
lib(`${L}XDocument`, { base: `${L}XContainer`, m: { ".ctor": (vm, o, ...a) => { const n = new Node("document"); n.linq = o; o.n = { node: n }; a.forEach((v) => (v instanceof Arr ? many(vm, v).forEach((x) => pour(vm, n, x)) : pour(vm, n, v))); }, Load: (vm, v) => linq(vm, parsed(vm, source(vm, v))), Parse: (vm, s) => linq(vm, parsed(vm, s)), get_Root: (vm, o) => linq(vm, elements(the(o))[0]), Save: saved, get_Declaration: (vm, o) => linq(vm, the(o).kids.find((k) => k.kind === "declaration")) } });
lib(`${L}XElement`, { base: `${L}XContainer`, m: { ".ctor": (vm, o, name, ...a) => { const n = new Node("element", nameText(name)); n.linq = o; o.n = { node: n }; a.forEach((v) => (v instanceof Arr ? many(vm, v).forEach((x) => pour(vm, n, x)) : pour(vm, n, v))); }, Load: (vm, v) => linq(vm, elements(parsed(vm, source(vm, v)))[0]), Parse: (vm, s) => linq(vm, elements(parsed(vm, s))[0]), Save: saved, get_Name: (vm, o) => xname(vm, the(o).name), set_Name: (vm, o, v) => { the(o).name = nameText(v); }, get_Value: (vm, o) => inner(the(o)), set_Value: (vm, o, v) => putInner(vm, the(o), v), SetValue: (vm, o, v) => putInner(vm, the(o), valued(vm, v)), Attribute: (vm, o, name) => linq(vm, the(o).attrs.find((a) => match(a, name))), Attributes: (vm, o, name) => some(vm, "XAttribute", the(o).attrs.filter((a) => match(a, name))), SetAttributeValue: (vm, o, name, v) => { if (v === null) the(o).attrs = the(o).attrs.filter((a) => !match(a, name)); else setAttribute(the(o), nameText(name), valued(vm, v)); }, SetElementValue: (vm, o, name, v) => { const old = elements(the(o)).find((e) => match(e, name)); if (v === null) { if (old) drop(old); return; } putInner(vm, old ?? join(the(o), new Node("element", nameText(name))), valued(vm, v)); }, get_HasElements: (vm, o) => elements(the(o)).length > 0, get_HasAttributes: (vm, o) => the(o).attrs.length > 0, get_IsEmpty: (vm, o) => !the(o).kids.length, DescendantsAndSelf: (vm, o, name) => some(vm, "XElement", [the(o), ...all(the(o))].filter((e) => match(e, name))), GetDefaultNamespace: (vm, o) => vm.native(`${L}XNamespace`, { space: attribute(the(o), "xmlns")?.value ?? "" }), op_Explicit: (vm, o) => (o === null ? null : linqValue(vm, o)) } });
const linqValue = (vm, o) => { const back = vm.m.sig.returns, text = inner(the(o)); if (back.code === 14) return text; if (back.code === 2) return /^(?:true|1)$/i.test(text.trim()); if (back.name.startsWith("System.Nullable")) return vm.fallback.convert(vm, text, back.args[0]); return vm.fallback.convert(vm, text, back); };
lib(`${L}XAttribute`, { base: `${L}XObject`, m: { ".ctor": (vm, o, name, v) => { const n = new Node("attribute", nameText(name), valued(vm, v)); n.linq = o; o.n = { node: n }; }, get_Name: (vm, o) => xname(vm, the(o).name), get_Value: (vm, o) => the(o).value, set_Value: (vm, o, v) => { the(o).value = v; }, SetValue: (vm, o, v) => { the(o).value = valued(vm, v); }, op_Explicit: (vm, o) => (o === null ? null : linqValue(vm, o)) } });
for (const [name, kind] of [["XText", "text"], ["XCData", "cdata"], ["XComment", "comment"]]) lib(L + name, { base: `${L}XNode`, m: { ".ctor": (vm, o, v) => { const n = new Node(kind, "", v); n.linq = o; o.n = { node: n }; }, get_Value: (vm, o) => the(o).value, set_Value: (vm, o, v) => { the(o).value = v; } } });
lib(`${L}XDeclaration`, { m: { ".ctor": (vm, o, v, e, s) => { const n = new Node("declaration", "xml", `version="${v}"${e ? ` encoding="${e}"` : ""}${s ? ` standalone="${s}"` : ""}`); n.linq = o; o.n = { node: n }; } } });
lib(`${L}XName`, { m: { op_Implicit: (vm, s) => (s === null ? null : xname(vm, s)), Get: (vm, s, ns) => xname(vm, s, ns), get_LocalName: (vm, o) => bare(o.n.name.replace(/^\{[^}]*\}/, "")), get_NamespaceName: (vm, o) => o.n.space, get_Namespace: (vm, o) => vm.native(`${L}XNamespace`, { space: o.n.space }), ToString: (vm, o) => o.n.name, op_Equality: (vm, a, b) => a?.n.name === b?.n.name, op_Inequality: (vm, a, b) => a?.n.name !== b?.n.name, Equals: (vm, a, b) => a.n.name === b?.n?.name, GetHashCode: () => 7 } });
lib(`${L}XNamespace`, { m: { op_Implicit: (vm, s) => vm.native(`${L}XNamespace`, { space: s }), Get: (vm, s) => vm.native(`${L}XNamespace`, { space: s }), op_Addition: (vm, ns, s) => xname(vm, s, ns.n.space), get_None: (vm) => vm.native(`${L}XNamespace`, { space: "" }), get_Xml: (vm) => vm.native(`${L}XNamespace`, { space: "http://www.w3.org/XML/1998/namespace" }), get_NamespaceName: (vm, o) => o.n.space, ToString: (vm, o) => o.n.space } });
lib(`${L}Extensions`, { m: { Remove: (vm, list) => { for (const x of many(vm, list).slice()) drop(the(x)); }, Descendants: (vm, list, name) => some(vm, "XElement", many(vm, list).flatMap((x) => all(the(x))).filter((e) => match(e, name))), Elements: (vm, list, name) => some(vm, "XElement", many(vm, list).flatMap((x) => elements(the(x))).filter((e) => match(e, name))), Attributes: (vm, list, name) => some(vm, "XAttribute", many(vm, list).flatMap((x) => the(x).attrs).filter((a) => match(a, name))) } });
lib(`${X}XPath.Extensions`, { m: { XPathSelectElement: (vm, o, path) => linq(vm, select(vm, the(o), path)[0]), XPathSelectElements: (vm, o, path) => some(vm, "XElement", select(vm, the(o), path)) } });

const fromJson = (vm, v) => (v === null || typeof v === "string" ? v : typeof v === "number" ? (Number.isInteger(v) ? (Math.abs(v) < 2147483648 ? vm.box(v, vm.types.basic(8)) : vm.box(BigInt(v), vm.types.basic(10))) : vm.box(v, vm.types.basic(13))) : typeof v === "boolean" ? vm.box(Number(v), vm.types.basic(2)) : Array.isArray(v) ? new Arr(vm.types.array(vm.types.basic(28)), v.map((x) => fromJson(vm, x))) : (() => { const d = vm.native("System.Collections.Generic.Dictionary`2", null, [], [vm.types.basic(14), vm.types.basic(28)]); for (const [k, x] of Object.entries(v)) vm.send(d, "set_Item", k, fromJson(vm, x)); return d; })());
const labelIn = (vm, on, plain) => {
  const out = { as: plain, skip: false, member: false, order: -1 };
  for (const a of vm.fallback.attributes(vm, on, null)) {
    const kind = a.t.name.replace(/^.*\./, "");
    if (/^(?:JsonIgnore|IgnoreDataMember|ScriptIgnore)Attribute$/.test(kind)) { const when = a.n?.Condition; out.skip ||= when === undefined || Number(vm.raw(when)) === 1; }
    if (kind === "DataMemberAttribute") { out.member = true; if (a.n?.Order) out.order = Number(vm.raw(a.n.Order)); }
    const name = kind === "JsonPropertyNameAttribute" ? a.n?.first : kind === "DataMemberAttribute" ? a.n?.Name : null;
    if (name) out.as = String(vm.raw(name));
  }
  return out;
};
const marked = (vm, t) => Boolean(t.row) && (t.contract ??= vm.fallback.attributes(vm, vm.typeObject(t), null).some((a) => a.t.name === "System.Runtime.Serialization.DataContractAttribute"));
const labels = (vm, at) => at.labels ??= (() => {
  const { md } = at.mod, map = md.find(21, "parent", at.row.id)[0], props = new Map();
  if (map) { const [from, to] = md.range(21, map.id, "properties", 23); for (let id = from; id < to; id++) { const { name } = md.row(23, id); props.set(name, labelIn(vm, { n: { propRow: id, propMod: at.mod } }, name)); } }
  vm.types.layout(at);
  return { props, fields: new Map((at.own ?? []).filter((f) => !f.still && f.row).map((f) => [f.name, /^</.test(f.name) ? { as: f.name, skip: false } : labelIn(vm, { n: { f } }, f.name)])) };
})();
const placeOf = (held, key, vm) => [...held].find(([n, l]) => (l.as === key || vm?.jsonHow?.naming && l.as === n && naming(vm, n) === key) && !l.skip)?.[0] ?? (vm?.jsonHow && !vm.jsonHow.loose ? undefined : [...held].find(([, l]) => l.as.toLowerCase() === key.toLowerCase() && !l.skip)?.[0]);
const LETTERS = { "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\\": "\\\\" };
const jsonWord = (vm, s) => (vm.jsonHow && !vm.jsonHow.relaxed ? `"${s.replace(/[\u0000-\u001f"&'+<>`\\\u007f-\uffff]/g, (c) => LETTERS[c] ?? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`)}"` : JSON.stringify(s));
const naming = (vm, s) => { const kind = vm.jsonHow?.naming; if (!kind) return s; if (kind === "CamelCase") return s.replace(/^[A-Z]+(?![a-z])|^[A-Z]/, (x) => x.toLowerCase()); const words = s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").split(" ").join(kind.startsWith("Snake") ? "_" : "-"); return kind.endsWith("Upper") ? words.toUpperCase() : words.toLowerCase(); };
const paramNames = (m) => { const { md } = m.mod, out = [], [from, to] = md.range(6, m.row.id, "params", 8); for (let i = from; i < to; i++) { const row = md.row(8, i); if (row.sequence) out[row.sequence - 1] = row.name; } return out; };
const builtBy = (vm, t, v) => {
  if (!t.row || t.value) return null;
  const all = vm.types.methods(t).filter((x) => x.name === ".ctor");
  if (all.some((x) => !x.sig.params.length)) return null;
  const open = all.filter((x) => (x.row.flags & 7) === 6), use = all.find((x) => vm.fallback.attributes(vm, { n: { m: x } }, null).some((a) => a.t.name === "System.Text.Json.Serialization.JsonConstructorAttribute")) ?? (open.length === 1 ? open[0] : null);
  if (!use) return null;
  const names = paramNames(use), at = labels(vm, t), used = new Set();
  const args = use.sig.params.map((p, i) => { const name = names[i] ?? "", prop = [...at.props].find(([n]) => n.toLowerCase() === name.toLowerCase()), want = prop?.[1].as ?? name, key = Object.keys(v).find((k) => k === want || k === naming(vm, want)) ?? (vm.jsonHow?.loose ? Object.keys(v).find((k) => k.toLowerCase() === want.toLowerCase()) : undefined); if (key === undefined) return vm.types.zero(p); used.add(key); return intoType(vm, v[key], p); });
  return [vm.create(use, t, args), used];
};
const intoType = (vm, v, t) => {
  if (v === null || v === undefined) return t.value ? vm.types.zero(t) : null;
  if (t.name === "System.Object") return fromJson(vm, v);
  if (t.name.startsWith("System.Nullable`1")) return intoType(vm, v, t.args[0]);
  if (t.enum) return typeof v === "number" ? v : vm.enumNames(t).find(([n]) => n.toLowerCase() === String(v).toLowerCase())?.[1] ?? 0;
  if (t.code || !t.row && t.value) return vm.fallback.convert(vm, fromJson(vm, v), t);
  if (t.shape === "array") return vm.list(v.map((x) => intoType(vm, x, t.elem)), t);
  if (Array.isArray(v)) return vm.collection("System.Collections.Generic.List`1", [t.args?.[0] ?? vm.types.basic(28)], v.map((x) => intoType(vm, x, t.args?.[0] ?? vm.types.basic(28))));
  if (!t.row) { if (!/Dictionary/.test(t.name)) return fromJson(vm, v); const d = vm.native("System.Collections.Generic.Dictionary`2", null, [], t.args); for (const [k, x] of Object.entries(v)) vm.send(d, "set_Item", k, intoType(vm, x, t.args[1])); return d; }
  const built = vm.jsonHow && builtBy(vm, t, v);
  const o = built ? built[0] : marked(vm, t) ? (vm.begun(t), vm.types.make(t)) : vm.activate(t);
  for (const [k, x] of Object.entries(v)) {
    if (built?.[1].has(k)) continue;
    let done = false;
    for (let at = t; at?.row && !done; at = vm.types.base(at)) {
      const { props, fields } = labels(vm, at), prop = placeOf(props, k, vm), set = prop && vm.types.methods(at).find((m) => m.name === `set_${prop}`);
      if (set) { vm.invoke(set, [o, intoType(vm, x, set.sig.params[0])]); done = true; break; }
      const field = placeOf(fields, k), f = field && at.own.find((y) => !y.still && y.name === field);
      if (f) { o.f[f.slot] = intoType(vm, x, f.type); done = true; }
    }
  }
  return o;
};
const contractJson = (vm, v, deep) => {
  const chain = [];
  for (let at = vm.typeOf(v); at?.row; at = vm.types.base(at)) chain.unshift(at);
  const out = chain.flatMap((at) => {
    const held = labels(vm, at), list = [...held.props].filter(([, l]) => l.member).map(([name, l]) => { const m = vm.types.methods(at).find((x) => x.name === `get_${name}`); return [l, () => (m ? toJson(vm, vm.invoke(m, [v]), m.sig.returns, deep + 1) : "null")]; });
    for (const f of at.own ?? []) if (held.fields.get(f.name)?.member) list.push([held.fields.get(f.name), () => toJson(vm, v.f[f.slot], f.type, deep + 1)]);
    return list.sort(([a], [b]) => a.order - b.order || (a.as < b.as ? -1 : 1));
  });
  return `{${out.map(([l, value]) => `${JSON.stringify(l.as)}:${value()}`).join(",")}}`;
};
const toJson = (vm, v, t = null, deep = 0) => {
  if (deep > 40) throw vm.fault("System.ArgumentException", "RecursionLimit exceeded.");
  vm.tick();
  if (v instanceof Box) { t = v.t; v = v.v; }
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return jsonWord(vm, v);
  if (v instanceof Moment && vm.jsonHow) { const s = show(vm, v, null, "o").replace(/\.(\d*?)0+(?=\D|$)/, (_, d) => (d ? `.${d}` : "")); return `"${/DateTimeOffset/.test(t?.name ?? "") ? s.replace(/Z$/, "+00:00") : s}"`; }
  if (v instanceof Moment) return `"\\/Date(${(v.ticks - 621355968000000000n) / 10000n})\\/"`;
  if (vm.jsonHow && v instanceof Arr && v.a instanceof Uint8Array && v.t.elem.code === 5) return `"${base64(v.a)}"`;
  if (v instanceof Dec) return show(vm, v);
  if (t?.enum && vm.jsonHow?.names) return jsonWord(vm, show(vm, v, t));
  if (typeof v === "number" || typeof v === "bigint") return t?.code === 2 ? (v ? "true" : "false") : t?.code === 3 ? JSON.stringify(String.fromCharCode(v)) : show(vm, v, t?.enum ? null : t);
  if (v.n?.map) return `{${[...v.n.map.values()].map(([k, x]) => `${jsonWord(vm, vm.text(k))}:${toJson(vm, x, v.t.args?.[1], deep + 1)}`).join(",")}}`;
  if (v instanceof Arr || vm.is(v, vm.type("System.Collections.IEnumerable"))) return `[${many(vm, v).map((x) => toJson(vm, x, v.t.elem ?? v.t.args?.[0], deep + 1)).join(",")}]`;
  if (!vm.typeOf(v)?.row) return JSON.stringify(vm.text(v));
  if (marked(vm, vm.typeOf(v))) return contractJson(vm, v, deep);
  const out = [], seen = new Set();
  const chain = [];
  for (let at = vm.typeOf(v); at?.row; at = vm.types.base(at)) { vm.types.layout(at); chain.push(at); }
  for (const at of chain) for (const f of at.own ?? []) if (!f.still && (f.row.flags & 7) === 6 && (!vm.jsonHow || vm.jsonHow.fields) && !labels(vm, at).fields.get(f.name)?.skip) out.push(`${JSON.stringify(labels(vm, at).fields.get(f.name)?.as ?? f.name)}:${toJson(vm, v.f[f.slot], f.type, deep + 1)}`);
  for (const at of chain) for (const m of vm.types.methods(at)) if (/^get_/.test(m.name) && !m.still && !m.sig.params.length && (m.row.flags & 7) === 6 && !labels(vm, at).props.get(m.name.slice(4))?.skip) { const name = m.name.slice(4), as = labels(vm, at).props.get(name)?.as ?? name, value = toJson(vm, vm.invoke(m, [v]), m.sig.returns, deep + 1); if (seen.has(name) || name === "EqualityContract" || vm.jsonHow?.dropNull && value === "null") continue; seen.add(name); out.push(`${jsonWord(vm, as === name ? naming(vm, name) : as)}:${value}`); }
  return `{${out.join(",")}}`;
};
const readJson = (vm, s) => { try { vm.spend(s.length * 4); return JSON.parse(s); } catch { throw vm.fault("System.ArgumentException", "Invalid JSON primitive."); } };
lib("System.Web.Script.Serialization.JavaScriptSerializer", { m: { ".ctor": (vm, o) => { o.n = {}; }, Serialize: (vm, o, v) => toJson(vm, v), DeserializeObject: (vm, o, s) => fromJson(vm, readJson(vm, s)), Deserialize: (vm, o, s, t) => { const type = t?.n ?? vm.m.margs[0], made1 = intoType(vm, readJson(vm, s), type); return t ? vm.box(made1, type) : made1; }, set_MaxJsonLength: () => undefined, get_MaxJsonLength: () => 2097152, set_RecursionLimit: () => undefined } });
lib("System.Text.Json.JsonSerializer", { m: { Serialize: (vm, v) => toJson(vm, v, vm.m.margs?.[0]), Deserialize: (vm, s) => intoType(vm, readJson(vm, s), vm.m.margs[0]) } });
lib(["System.Runtime.Serialization.Json.DataContractJsonSerializer"], { m: { ".ctor": (vm, o, t) => { o.n = { t: t.n }; }, ReadObject: (vm, o, s) => vm.box(intoType(vm, readJson(vm, fromUtf8(restOf(vm, s))), o.n.t), o.n.t), WriteObject: (vm, o, s, v) => { const data = utf8(toJson(vm, v)); vm.send(s, "Write", vm.bytes(data), 0, data.length); } } });

const piece = (vm, a, from = 0, n = a ? a.a.length - from : 0) => { if (a && (from < 0 || n < 0 || from + n > a.a.length)) throw vm.fault("System.ArgumentOutOfRangeException", "Specified argument was out of the range of valid values."); return { a, from, n }; };
const spanned = (vm, name, a, from, n, t) => { const o = new Obj(vm.types.native(`System.${name}\`1`, [t]), []); o.n = piece(vm, a, from, n); return o; };
const parts = (vm, o) => o?.n ?? { a: null, from: 0, n: 0 };
const itemsOf = (vm, o) => { const s = parts(vm, o); return s.a ? s.a.a.slice(s.from, s.from + s.n) : []; };
const elemOf = (vm, o) => o?.t.args?.[0] ?? vm.m.t.args?.[0] ?? vm.types.basic(28);
for (const name of ["Span", "ReadOnlySpan", "Memory", "ReadOnlyMemory"]) lib(`System.${name}\`1`, { base: "System.ValueType", value: true, m: { ".new": (vm, a, from, n) => { const t = vm.m.t.args[0]; if (from === undefined && a instanceof Ref) return spanned(vm, name, new Arr(vm.types.array(t), a.a), a.i, 1, t); if (a === null || a instanceof Arr) return spanned(vm, name, a, from, n, t); const size = vm.types.size(t), at = vm.address(a), out = vm.types.makeArray(t, from); for (let i = 0; i < from; i++) out.a[i] = vm.memory.read(at + i * size, t); return spanned(vm, name, out, 0, from, t); }, get_Length: (vm, o) => parts(vm, o).n, get_IsEmpty: (vm, o) => !parts(vm, o).n, get_Empty: (vm) => null, get_Item: (vm, o, i) => { const s = parts(vm, o); if (i < 0 || i >= s.n) throw vm.fault("System.IndexOutOfRangeException", "Index was outside the bounds of the array."); return new Ref(s.a.a, s.from + i, elemOf(vm, o)); }, Slice: (vm, o, from, n) => { const s = parts(vm, o); if (from < 0 || from + (n ?? 0) > s.n) throw vm.fault("System.ArgumentOutOfRangeException", "Specified argument was out of the range of valid values."); return spanned(vm, name, s.a, s.from + from, n ?? s.n - from, elemOf(vm, o)); }, ToArray: (vm, o) => new Arr(vm.types.array(elemOf(vm, o)), itemsOf(vm, o)), CopyTo: (vm, o, to) => { const d = parts(vm, to); itemsOf(vm, o).forEach((v, i) => { d.a.a[d.from + i] = v; }); }, Fill: (vm, o, v) => { const s = parts(vm, o); s.a?.a.fill(v, s.from, s.from + s.n); }, Clear: (vm, o) => { const s = parts(vm, o), zero = vm.types.zero(elemOf(vm, o)); for (let i = 0; i < s.n; i++) s.a.a[s.from + i] = zero; }, op_Implicit: (vm, v) => (v === null ? null : v instanceof Arr ? spanned(vm, name, v, 0, v.a.length, v.t.elem) : spanned(vm, name, v.n.a, v.n.from, v.n.n, elemOf(vm, v))), get_Span: (vm, o) => spanned(vm, name.startsWith("Read") ? "ReadOnlySpan" : "Span", parts(vm, o).a, parts(vm, o).from, parts(vm, o).n, elemOf(vm, o)), ToString: (vm, o) => (elemOf(vm, o).code === 3 ? String.fromCharCode(...itemsOf(vm, o)) : `System.${name}<${elemOf(vm, o).short}>[${parts(vm, o).n}]`) } });
const letters = (vm, s, from = 0, n = (s?.length ?? 0) - from) => spanned(vm, "ReadOnlySpan", new Arr(vm.types.array(vm.types.basic(3)), Uint16Array.from((s ?? "").slice(from, from + n), (c) => c.charCodeAt(0))), 0, n, vm.types.basic(3));
lib("System.String", { m: { op_Implicit: (vm, s) => (/Span|Memory/.test(vm.m.sig.returns.name) ? letters(vm, s) : s) } });
lib("System.MemoryExtensions", { m: { AsSpan: (vm, v, from, n) => (v === null || typeof v === "string" ? letters(vm, v, from, n) : spanned(vm, "Span", v, from ?? 0, n ?? v.a.length - (from ?? 0), v.t.elem)), AsMemory: (vm, v, from, n) => spanned(vm, "Memory", v, from ?? 0, n ?? v.a.length - (from ?? 0), v.t.elem), SequenceEqual: (vm, a, b) => { const x = itemsOf(vm, a), y = itemsOf(vm, b); return x.length === y.length && x.every((v, i) => v === y[i]); }, IndexOf: (vm, a, b) => { const x = Array.from(itemsOf(vm, a)); if (!(b instanceof Obj)) return x.indexOf(b); const y = Array.from(itemsOf(vm, b)); for (let i = 0; i + y.length <= x.length; i++) if (y.every((v, j) => x[i + j] === v)) return i; return -1; } } });

const quietly = (names, m = {}) => lib(names, { m });
quietly("System.Runtime.InteropServices.RuntimeInformation", { IsOSPlatform: (vm, p) => (p?.n?.v ?? p) === "WINDOWS", get_OSDescription: () => "Microsoft Windows 10.0.26200", get_OSArchitecture: () => 1, get_ProcessArchitecture: () => 1, get_FrameworkDescription: (vm) => (vm.modern ? ".NET 9.0.21" : ".NET Framework 4.8.9310.0") });
lib("System.Runtime.InteropServices.OSPlatform", { base: "System.ValueType", value: true, m: { get_Windows: (vm) => vm.native("System.Runtime.InteropServices.OSPlatform", { v: "WINDOWS" }), get_Linux: (vm) => vm.native("System.Runtime.InteropServices.OSPlatform", { v: "LINUX" }), get_OSX: (vm) => vm.native("System.Runtime.InteropServices.OSPlatform", { v: "OSX" }), Create: (vm, s) => vm.native("System.Runtime.InteropServices.OSPlatform", { v: s }), ToString: (vm, o) => o.n.v } });
lib("System.Runtime.ExceptionServices.ExceptionDispatchInfo", { m: { Capture: (vm, e) => vm.native("System.Runtime.ExceptionServices.ExceptionDispatchInfo", { e }), get_SourceException: (vm, o) => o.n.e, Throw: (vm, o) => { throw new NetError(o.n?.e ?? o); } } });
lib("System.FormattableString", { m: { ToString: (vm, o) => format(vm, o.n.f, Array.from(o.n.a.a)), Invariant: (vm, o) => vm.send(o, "ToString"), get_Format: (vm, o) => o.n.f, GetArguments: (vm, o) => o.n.a, get_ArgumentCount: (vm, o) => o.n.a.a.length } });
lib("System.Runtime.CompilerServices.FormattableStringFactory", { m: { Create: (vm, f, a) => vm.native("System.FormattableString", { f, a }) } });
const attributesOf = (vm, o, t) => { const list = vm.send(o, "GetCustomAttributes", ...(t ? [t, 1] : [1])); return list === null ? [] : many(vm, list).filter((a) => !t || vm.is(a, t.n)); };
lib("System.Runtime.InteropServices.ComTypes.FILETIME", { base: "System.ValueType", value: true, fields: [["dwLowDateTime", "System.Int32"], ["dwHighDateTime", "System.Int32"]] });
lib("System.Reflection.CustomAttributeExtensions", { m: { GetCustomAttribute: (vm, o, t) => attributesOf(vm, o, t?.n ? t : vm.typeObject(vm.m.margs[0]))[0] ?? null, GetCustomAttributes: (vm, o, t) => { const type = t?.n ? t : vm.m.margs?.length ? vm.typeObject(vm.m.margs[0]) : null; return vm.list(attributesOf(vm, o, type), vm.types.array(type?.n ?? vm.type("System.Attribute"))); }, IsDefined: (vm, o, t) => attributesOf(vm, o, t).length > 0 } });
lib("System.Reflection.IntrospectionExtensions", { m: { GetTypeInfo: (vm, t) => t } });
lib("System.Reflection.TypeInfo", { base: "System.Type", m: { AsType: (vm, t) => t } });
lib("System.Type", { m: { AsType: (vm, t) => t, GetTypeInfo: (vm, t) => t } });
lib("System.Globalization.TextInfo", { m: { get_OEMCodePage: () => 437, get_ANSICodePage: () => 1252, get_IsRightToLeft: () => false } });
lib("System.Globalization.CultureInfo", { m: { GetConsoleFallbackUICulture: (vm, c) => c, get_DefaultThreadCurrentUICulture: () => null, get_DefaultThreadCurrentCulture: () => null, set_DefaultThreadCurrentUICulture: () => undefined, set_DefaultThreadCurrentCulture: () => undefined } });
lib("System.AppDomainSetup", { m: Object.fromEntries(["ConfigurationFile", "LoaderOptimization", "PrivateBinPath", "PrivateBinPathProbe", "CachePath", "DisallowBindingRedirects", "DisallowCodeDownload", "ApplicationName", "ApplicationTrust", "TargetFrameworkName", "AppDomainInitializer"].map((n) => [`set_${n}`, () => undefined]).concat([["SetConfigurationBytes", () => undefined], ["GetConfigurationBytes", () => null], ["get_PrivateBinPath", () => null]])) });
lib("System.Text.CodePagesEncodingProvider", { m: { get_Instance: () => null } });
lib("System.Runtime.InteropServices.GCHandle", { m: { set_Target: (vm, h, v) => { h.n.v = v; } } });
lib("System.Configuration.ConfigurationManager", { m: { OpenExeConfiguration: (vm) => vm.native("System.Configuration.Configuration", {}), OpenMachineConfiguration: (vm) => vm.native("System.Configuration.Configuration", {}), OpenMappedExeConfiguration: (vm) => vm.native("System.Configuration.Configuration", {}) } });
lib("System.Configuration.Configuration", { m: { ...bag([]), get_FilePath: (vm) => `${vm.pc.program}.config`, get_HasFile: () => false, get_AppSettings: (vm) => vm.native("System.Configuration.AppSettingsSection", {}), GetSection: () => null, GetSectionGroup: () => null, Save: () => undefined, get_Sections: (vm) => vm.collection("System.Collections.ArrayList", null, []) } });
lib("System.Configuration.AppSettingsSection", { m: { get_Settings: (vm, o) => (o.n.set ??= vm.native("System.Configuration.KeyValueConfigurationCollection", { items: new Map() })) } });
lib("System.Configuration.KeyValueConfigurationCollection", { m: { get_Item: (vm, o, k) => o.n.items.get(k) ?? null, Add: (vm, o, k, v) => { o.n.items.set(k, vm.native("System.Configuration.KeyValueConfigurationElement", { Key: k, Value: v })); }, Remove: (vm, o, k) => { o.n.items.delete(k); }, get_Count: (vm, o) => o.n.items.size, get_AllKeys: (vm, o) => vm.strings([...o.n.items.keys()]) } });
lib("System.Configuration.KeyValueConfigurationElement", { m: { get_Key: (vm, o) => o.n.Key, get_Value: (vm, o) => o.n.Value, set_Value: (vm, o, v) => { o.n.Value = v; } } });
const stored = (o) => ((o.n ??= {}).held ??= new Map());
lib("System.Runtime.Serialization.SerializationInfo", { m: { AddValue: (vm, o, k, v) => { stored(o).set(k, vm.object(v)); }, GetValue: (vm, o, k) => stored(o).get(k) ?? null, GetString: (vm, o, k) => stored(o).get(k) ?? null, GetInt32: (vm, o, k) => vm.raw(stored(o).get(k)) ?? 0, GetBoolean: (vm, o, k) => vm.raw(stored(o).get(k)) ?? 0 } });

const P = "System.IO.Pipes.";
const waits = (vm) => { vm.windowed = true; return vm.waitFor(null, Infinity); };
lib(`${P}PipeStream`, { base: "System.IO.Stream", m: { get_IsConnected: (vm, o) => Boolean(o.n.on), WaitForPipeDrain: () => undefined, set_ReadMode: () => undefined, get_IsMessageComplete: () => true, GetAccessControl: (vm) => vm.native(`${P}PipeSecurity`, {}), SetAccessControl: () => undefined } });
lib(`${P}NamedPipeServerStream`, { base: `${P}PipeStream`, m: { ".ctor": (vm, o, name) => { o.n = { stream: true, bytes: new Uint8Array(), size: 0, at: 0, name }; vm.session.info("Opened a pipe for other programs", name); }, WaitForConnection: waits, WaitForConnectionAsync: (vm) => newTask(vm), BeginWaitForConnection: (vm, o, cb, state) => vm.native("System.Runtime.Remoting.Messaging.AsyncResult", { state, done: false }), Disconnect: () => undefined } });
lib(`${P}NamedPipeClientStream`, { base: `${P}PipeStream`, m: { ".ctor": (vm, o, ...a) => { o.n = { stream: true, bytes: new Uint8Array(), size: 0, at: 0, name: a.filter((x) => typeof x === "string").at(-1) }; }, "Connect/0": waits } });
lib(`${P}NamedPipeClientStream`, { m: { "Connect/1": (vm) => { throw vm.fault("System.TimeoutException", "The operation has timed out."); } } });
lib(`${P}PipeSecurity`, { m: { ".ctor": () => undefined, AddAccessRule: () => undefined, SetAccessRule: () => undefined, SetOwner: () => undefined, SetGroup: () => undefined } }); lib(`${P}PipeAccessRule`, { m: { ".ctor": () => undefined } });
enumOf(`${D}SourceLevels`, { Off: 0, Critical: 1, Error: 3, Warning: 7, Information: 15, Verbose: 31, ActivityTracing: 65280, All: -1 });
enumOf(`${D}TraceEventType`, { Critical: 1, Error: 2, Warning: 4, Information: 8, Verbose: 16, Start: 256, Stop: 512, Suspend: 1024, Resume: 2048, Transfer: 4096 });
lib("System.Version", { m: { TryParse: (vm, s, out) => { const ok = /^\s*\d+(\.\d+){1,3}\s*$/.test(s ?? ""); out.set(ok ? vm.activate(vm.type("System.Version"), [s.trim()]) : null); return ok; } } });
lib("System.Runtime.Remoting.RemotingConfiguration", { m: { Configure: () => undefined, RegisterWellKnownServiceType: () => undefined, set_CustomErrorsMode: () => undefined, get_ApplicationName: () => null } });
lib("System.Console", { m: { OpenStandardError: (vm) => vm.native("System.IO.Stream", { stream: true, bytes: new Uint8Array(), size: 0, at: 0 }), OpenStandardOutput: (vm) => vm.native("System.IO.Stream", { stream: true, bytes: new Uint8Array(), size: 0, at: 0 }), OpenStandardInput: (vm) => vm.native("System.IO.Stream", { stream: true, bytes: new Uint8Array(), size: 0, at: 0 }) } });
lib("System.Security.Cryptography.CryptoConfig", { m: { MapNameToOID: (vm, name) => ({ SHA1: "1.3.14.3.2.26", MD5: "1.2.840.113549.2.5", SHA256: "2.16.840.1.101.3.4.2.1", SHA384: "2.16.840.1.101.3.4.2.2", SHA512: "2.16.840.1.101.3.4.2.3" }[String(name).toUpperCase().replace("-", "")] ?? null), get_AllowOnlyFipsAlgorithms: () => false } });

const MA = "System.Management.Automation.", RS = `${MA}Runspaces.`;
const quoted = (v) => `'${String(v).replace(/'/g, "''")}'`;
const literal = (vm, v) => {
  const x = v?.n?.made ?? v;
  if (x === null || x === undefined) return "$null";
  if (x instanceof Box && x.t.code === 2) return x.v ? "$true" : "$false";
  if (x instanceof Box) return /^-?[\d.]+$/.test(vm.text(x)) ? vm.text(x) : quoted(vm.text(x));
  if (x instanceof Arr) return x.a instanceof Uint8Array ? `([Convert]::FromBase64String('${base64(x.a)}'))` : `@(${Array.from(x.a, (y) => literal(vm, y)).join(",")})`;
  return quoted(vm.text(x));
};
const commandText = (vm, c) => (c.script ? c.items.length ? `& {${c.text}\n} ${c.items.map((i) => i(vm)).join(" ")}` : c.text : `${/^[\w.-]+$/.test(c.text) ? c.text : `& ${quoted(c.text)}`} ${c.items.map((i) => i(vm)).join(" ")}`);
const hostText = (vm, n) => n.lines.filter((l) => l.length).map((l) => (l.length === 1 ? commandText(vm, l[0]) : l.map((c) => (c.script ? `& {${c.text}\n}` : commandText(vm, c))).join(" | "))).join("\n");
const variables = (vm, space) => [...(space?.n.held ?? [])].map(([k, v]) => `\${${k}} = ${literal(vm, v)}\n`).join("");
const results = (vm, out) => vm.collection("System.Collections.ObjectModel.Collection`1", [vm.type(`${MA}PSObject`)], out.split(/\r?\n/).filter(Boolean).map((line) => vm.native(`${MA}PSObject`, { base: line })));
const hosted = (vm, n) => {
  const text = hostText(vm, n), before = variables(vm, n.space);
  if (!text.trim()) return results(vm, "");
  if (vm.session.ran(text)) return results(vm, "");
  const got = powershellText(vm.session, before + text, vm.session.proc(vm.proc));
  n.failed = Boolean(got?.code);
  return results(vm, got?.out ?? "");
};
const nextCommand = (n, text, script) => { const c = { text: text ?? "", script, items: [] }; n.lines.at(-1).push(c); n.now = c; return c; };
const spaceOf = (vm) => vm.native(`${RS}Runspace`, { held: new Map(), open: false });
const shellState = (space = null) => ({ lines: [[]], now: null, space, failed: false });
lib(`${RS}RunspaceFactory`, { m: { CreateRunspace: spaceOf, CreateRunspacePool: spaceOf, CreateOutOfProcessRunspace: spaceOf } });
lib(`${RS}InitialSessionState`, { m: { CreateDefault: (vm) => vm.native(`${RS}InitialSessionState`, {}), CreateDefault2: (vm) => vm.native(`${RS}InitialSessionState`, {}), Create: (vm) => vm.native(`${RS}InitialSessionState`, {}), set_LanguageMode: () => undefined, set_ExecutionPolicy: () => undefined, set_AuthorizationManager: () => undefined, set_ApartmentState: () => undefined, set_ThreadOptions: () => undefined } });
const SPACE = { Open: (vm, s) => { s.n.open = true; }, OpenAsync: (vm, s) => { s.n.open = true; }, Close: (vm, s) => { s.n.open = false; }, Dispose: () => undefined, CreatePipeline: (vm, s, text) => { const n = shellState(s); if (typeof text === "string") nextCommand(n, text, true); return vm.native(`${RS}Pipeline`, n); }, CreateNestedPipeline: (vm, s, text) => SPACE.CreatePipeline(vm, s, text), get_SessionStateProxy: (vm, s) => vm.native(`${RS}SessionStateProxy`, { held: s.n.held }), set_ApartmentState: () => undefined, set_ThreadOptions: () => undefined, get_DefaultRunspace: () => null, set_DefaultRunspace: () => undefined };
lib([`${RS}Runspace`, `${RS}RunspacePool`], { faces: ["System.IDisposable"], m: SPACE });
lib(`${RS}SessionStateProxy`, { m: { SetVariable: (vm, s, k, v) => { s.n.held.set(k, v); }, GetVariable: (vm, s, k) => s.n.held.get(k) ?? null } });
const COMMANDS = { AddScript: (vm, c, text) => { nextCommand(c.n.of, text, true); }, Add: (vm, c, v) => { if (typeof v === "string") nextCommand(c.n.of, v, false); else { c.n.of.lines.at(-1).push(v.n); c.n.of.now = v.n; } }, Clear: (vm, c) => { c.n.of.lines = [[]]; c.n.of.now = null; }, get_Count: (vm, c) => c.n.of.lines.flat().length };
lib(`${RS}CommandCollection`, { m: COMMANDS });
lib(`${RS}Command`, { m: { ".ctor": (vm, self, text, script = 0) => { self.n = { text, script: Boolean(script), items: [] }; }, get_Parameters: (vm, c) => vm.native(`${RS}CommandParameterCollection`, { of: c.n }), get_CommandText: (vm, c) => c.n.text, MergeMyResults: () => undefined } });
const parameter = (name, v, given) => (vm) => `-${name}${given ? ` ${literal(vm, v)}` : ""}`;
lib(`${RS}CommandParameterCollection`, { m: { Add: (vm, c, k, ...v) => { c.n.of.items.push(typeof k === "string" ? parameter(k, v[0], v.length > 0) : k.n.name ? parameter(k.n.name, k.n.v, k.n.given) : (x) => literal(x, k.n.v)); } } });
lib(`${RS}CommandParameter`, { m: { ".ctor": (vm, self, name, ...v) => { self.n = { name, v: v[0] ?? null, given: v.length > 0 }; }, get_Name: (vm, c) => c.n.name, get_Value: (vm, c) => c.n.v } });
lib(`${RS}Pipeline`, { faces: ["System.IDisposable"], m: { get_Commands: (vm, p) => (p.n.commands ??= vm.native(`${RS}CommandCollection`, { of: p.n })), Invoke: (vm, p) => hosted(vm, p.n), InvokeAsync: (vm, p) => { hosted(vm, p.n); }, get_HadErrors: (vm, p) => p.n.failed, Stop: () => undefined, Dispose: () => undefined, get_Input: (vm) => vm.native(`${RS}PipelineWriter`, {}) } });
lib(`${RS}PipelineWriter`, { m: { Close: () => undefined, Write: () => 0 } });
const again = (work) => (vm, p, ...a) => { work(vm, p, ...a); return p; };
const doneCall = (vm, value) => vm.native("System.Runtime.Remoting.Messaging.AsyncResult", { state: null, done: true, value, failed: null });
lib(`${MA}PowerShell`, { faces: ["System.IDisposable"], m: {
  Create: (vm) => vm.native(`${MA}PowerShell`, shellState()), AddScript: again((vm, p, text) => nextCommand(p.n, text, true)), AddCommand: again((vm, p, text) => nextCommand(p.n, typeof text === "string" ? text : text?.n?.text, false)),
  AddParameter: again((vm, p, k, ...v) => p.n.now?.items.push(parameter(k, v[0], v.length > 0))), AddArgument: again((vm, p, v) => p.n.now?.items.push((x) => literal(x, v))), AddParameters: again((vm, p, list) => { for (const v of many(vm, list)) p.n.now?.items.push((x) => literal(x, v)); }), AddStatement: again((vm, p) => { p.n.lines.push([]); }),
  Invoke: (vm, p, ...a) => { const made = filled(vm, p, a); return vm.m.sig.returns.k === 7 ? undefined : made; }, BeginInvoke: (vm, p, ...a) => doneCall(vm, filled(vm, p, a)), EndInvoke: (vm, p, r) => r.n.value, InvokeAsync: (vm, p) => doneTask(vm, hosted(vm, p.n)), Stop: () => undefined, Dispose: () => undefined,
  get_Runspace: (vm, p) => (p.n.space ??= spaceOf(vm)), set_Runspace: (vm, p, s) => { p.n.space = s; }, get_RunspacePool: (vm, p) => p.n.space, set_RunspacePool: (vm, p, s) => { p.n.space = s; }, get_HadErrors: (vm, p) => p.n.failed, get_Commands: (vm, p) => (p.n.commands ??= vm.native(`${RS}CommandCollection`, { of: p.n })), get_Streams: (vm) => vm.native(`${MA}PSDataStreams`, {}),
} });
const emptyRecords = (vm) => vm.collection(`${MA}PSDataCollection\`1`, [vm.types.basic(28)], []);
lib(`${MA}PSDataCollection\`1`, { base: "System.Collections.ObjectModel.Collection`1<System.Object>", m: { ".ctor": (vm, self, items = null) => { self.n = { items: items && typeof items === "object" ? many(vm, items) : [] }; }, add_DataAdded: (vm, c, d) => { c.n.added = vm.combine(c.n.added ?? null, d); }, remove_DataAdded: (vm, c, d) => { c.n.added = vm.separate(c.n.added ?? null, d); }, Complete: () => undefined, ReadAll: (vm, c) => { const items = c.n.items; c.n.items = []; return vm.collection("System.Collections.ObjectModel.Collection`1", vm.typeOf(c).args, items); }, get_IsOpen: () => false, set_BlockingEnumerator: () => undefined, Dispose: () => undefined } });
lib(`${MA}DataAddedEventArgs`, { m: { get_Index: (vm, e) => e.n.at } });
const filled = (vm, p, rest) => { const made = hosted(vm, p.n), out = rest.findLast((x) => x?.t?.name?.startsWith(`${MA}PSDataCollection`)); if (out && rest.indexOf(out) > 0) for (const v of made.n.items) { out.n.items.push(v); if (out.n.added) vm.call(out.n.added, out, vm.native(`${MA}DataAddedEventArgs`, { at: out.n.items.length - 1 })); } return made; };
lib(`${MA}PSDataStreams`, { m: { ...Object.fromEntries(["Error", "Warning", "Verbose", "Debug", "Progress", "Information"].map((n) => [`get_${n}`, emptyRecords])), ClearStreams: () => undefined } });
lib(`${MA}PSObject`, { m: { ".ctor": (vm, self, v = null) => { self.n = { base: v }; }, ToString: (vm, o) => vm.text(o.n.base), get_BaseObject: (vm, o) => o.n.base, get_ImmediateBaseObject: (vm, o) => o.n.base, AsPSObject: (vm, v) => vm.native(`${MA}PSObject`, { base: v }) } });
lib(`${MA}RunspaceInvoke`, { faces: ["System.IDisposable"], m: { ".ctor": (vm, self, s = null) => { self.n = { space: s }; }, Invoke: (vm, r, text) => { const n = shellState(r.n.space); nextCommand(n, text, true); return hosted(vm, n); }, Dispose: () => undefined } });
