import { CLIPBOARD } from "./pc.js";
import { ENVIRONMENTS, baseName, base64, decodeText, folderName, fromLatin1, fromUtf16, latin1, quoteWord, sizeOf, unbase64, utf16, utf8 } from "./shells.js";
import { addTask, copyTree, isSecurity, looseBase64, makeKey, putRegistry, regKey, registryHas, registryKeys, registryValues, start, targets, unzipTo, waited, wmi, wmiQuery, zipFrom } from "./tools.js";
import { Blank, Com, Trouble } from "./com-object.js";
import { mailProgram } from "./vbscript-mail.js";

export const SYSTEM_SETTINGS = { comspec: "%SystemRoot%\\system32\\cmd.exe", windir: "%SystemRoot%", temp: "%SystemRoot%\\TEMP", tmp: "%SystemRoot%\\TEMP", os: "Windows_NT", path: "%SystemRoot%\\system32;%SystemRoot%;%SystemRoot%\\System32\\Wbem", pathext: ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC", processor_architecture: "AMD64", number_of_processors: "8", processor_identifier: "Intel64 Family 6 Model 151 Stepping 2, GenuineIntel", processor_level: "6", processor_revision: "9702", username: "SYSTEM" };

export { Blank, Com, Trouble };

export const collection = (items, by = (item) => item?.get?.("Name")) => { const c = new Com("Collection", { Count: items.length, length: items.length, Item: (key) => pick(key) }, { get: (key) => pick(key) }); const pick = (key) => (typeof key === "number" ? items[key] : items.find((item) => String(by(item)).toLowerCase() === String(key).toLowerCase())) ?? null; c.items = items; return c; };
const loose = (name, extra = {}) => { const c = new Com(name, extra); c.loose = (key, args) => { if (args.length) return loose(key); const made = loose(`${name}.${key}`); c.members.set(key.toLowerCase(), { name: key, value: made }); return made; }; return c; };

const text = (value) => (value === null || value === undefined || value instanceof Blank ? "" : value instanceof Uint8Array ? latin1(value) : String(value));
const TABLES = { "windows-1252": 1, "iso-8859-1": 1, "us-ascii": 1, ascii: 1, "x-ansi": 1, "iso-8859-2": 1, "windows-1250": 1 };
export const bytesFor = (value, charset = "") => (value instanceof Uint8Array ? value : TABLES[charset.toLowerCase()] ? fromLatin1(text(value)) : /unicode|utf-16/i.test(charset) ? utf16(text(value)) : utf8(text(value)));

function textStream(session, { path = null, input = null, mode = 1, unicode = false }) {
  let at = 0, open = true;
  const write = (value) => { if (path && open) session.append(path, unicode ? utf16(value) : utf8(value)); };
  const line = () => { if (at >= input.length) throw new Trouble("Input past end of file", 62); const end = input.indexOf("\n", at), out = input.slice(at, end < 0 ? undefined : end).replace(/\r$/, ""); at = end < 0 ? input.length : end + 1; return out; };
  return new Com("TextStream", {
    ReadAll: () => { const out = (input ?? "").slice(at); at = (input ?? "").length; return out; }, ReadLine: () => line(), Read: (n) => { const out = (input ?? "").slice(at, at + n); at += out.length; return out; }, Skip: (n) => { at += n; }, SkipLine: () => { line(); },
    get AtEndOfStream() { return at >= (input ?? "").length; }, get AtEndOfLine() { return "\r\n".includes((input ?? "")[at] ?? "\n"); }, get Line() { return (input ?? "").slice(0, at).split("\n").length; }, get Column() { return 1; },
    Write: (value) => write(text(value)), WriteLine: (value) => write(`${text(value)}\r\n`), WriteBlankLines: (n) => write("\r\n".repeat(Math.min(n, 10000))), Close: () => { open = false; },
    mode,
  });
}

const SPECIAL = {
  desktop: ["USERPROFILE", "\\Desktop"], mydocuments: ["USERPROFILE", "\\Documents"], startup: ["APPDATA", "\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"], startmenu: ["APPDATA", "\\Microsoft\\Windows\\Start Menu"], programs: ["APPDATA", "\\Microsoft\\Windows\\Start Menu\\Programs"], appdata: ["APPDATA", ""], favorites: ["USERPROFILE", "\\Favorites"], fonts: ["windir", "\\Fonts"], recent: ["APPDATA", "\\Microsoft\\Windows\\Recent"], sendto: ["APPDATA", "\\Microsoft\\Windows\\SendTo"], templates: ["APPDATA", "\\Microsoft\\Windows\\Templates"],
  allusersdesktop: ["PUBLIC", "\\Desktop"], allusersstartup: ["ProgramData", "\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"], allusersstartmenu: ["ProgramData", "\\Microsoft\\Windows\\Start Menu"], allusersprograms: ["ProgramData", "\\Microsoft\\Windows\\Start Menu\\Programs"],
};
const SHELL_FOLDERS = { 0: "desktop", 2: "programs", 5: "mydocuments", 7: "startup", 8: "recent", 9: "sendto", 11: "startmenu", 16: "desktop", 20: "fonts", 21: "templates", 24: "allusersstartup", 26: "appdata" };
export function specialFolder(session, name) { const found = SPECIAL[String(name).toLowerCase()]; return found ? session.env.get(found[0]) + found[1] : ""; }
export function shellFolder(session, id) {
  const n = Number(id);
  if (n === 28) return session.env.get("LOCALAPPDATA");
  if (n === 35) return session.env.get("ProgramData");
  if (n === 36) return "C:\\Windows";
  if (n === 37) return "C:\\Windows\\System32";
  if (n === 38) return session.env.get("ProgramFiles");
  if (n === 39) return `${session.env.get("USERPROFILE")}\\Pictures`;
  if (n === 40) return session.env.get("USERPROFILE");
  return SHELL_FOLDERS[n] ? specialFolder(session, SHELL_FOLDERS[n]) : "";
}

function shortcut(session, path) {
  const link = { TargetPath: "", Arguments: "", WorkingDirectory: "", Description: "", IconLocation: ",0", WindowStyle: 1, Hotkey: "", FullName: path, Save() { const target = text(made.get("TargetPath")), args = text(made.get("Arguments")); session.write(path, utf8(`L\0${target} ${args}`)); (session.links ??= new Map()).set(session.pc.normalize(path).toLowerCase(), { target, args }); } };
  const made = new Com("WshShortcut", link);
  return made;
}

function shell(session, proc) {
  const expand = (value) => text(value).replace(/%([^%]+)%/g, (whole, name) => proc.env.get(name) ?? whole);
  const split = (path) => { const plain = text(path), at = plain.lastIndexOf("\\"); return [plain.slice(0, at), plain.slice(at + 1)]; };
  const saved = (name) => `${ENVIRONMENTS.system}\\${text(name)}`.toLowerCase(), systemValue = (name) => session.pc.registry.get(saved(name)) ?? SYSTEM_SETTINGS[text(name).toLowerCase()] ?? "";
  const environment = (scope) => /^(?:system)?$/i.test(text(scope ?? "")) ? new Com("WshEnvironment", { Item: systemValue, Remove: (name) => { session.pc.registry.set(saved(name), ""); }, Count: 13 }, { get: systemValue, set: (name, value) => session.pc.setRegistry(ENVIRONMENTS.system, text(name), text(value)) }) : new Com("WshEnvironment", { Item: (name) => proc.env.get(text(name)) ?? "", Remove: (name) => proc.env.set(text(name), ""), Count: 30 }, { get: (name) => proc.env.get(text(name)) ?? "", set: (name, value) => { proc.env.set(text(name), text(value)); const key = ENVIRONMENTS[text(scope ?? "").toLowerCase()]; if (key) session.pc.setRegistry(key, text(name), text(value)); } });
  return new Com("WScript.Shell", {
    Run: (command) => start(session, expand(command), session.proc(proc)).code ?? 0,
    Exec: (command) => { const result = start(session, expand(command), session.proc(proc)); return new Com("WshScriptExec", { StdOut: textStream(session, { input: result.out }), StdErr: textStream(session, { input: result.err ?? "" }), StdIn: textStream(session, { input: "" }), Status: 1, ExitCode: result.code, ProcessID: 4711, Terminate: () => {} }); },
    ExpandEnvironmentStrings: expand, Environment: (scope) => environment(scope),
    SpecialFolders: (name) => (name === undefined ? new Com("SpecialFolders", { Item: (n) => specialFolder(session, text(n)), Count: 18, length: 18 }, { get: (n) => specialFolder(session, text(n)) }) : specialFolder(session, text(name))),
    RegRead: (path) => { const [key, name] = split(path), found = registryValues(session, name ? key : text(path))?.get(name.toLowerCase()); session.pc.note(text(path)); if (!found) throw new Trouble(`Invalid root in registry key "${text(path)}".`, 0x80070002); return found.value; },
    RegWrite: (path, value) => { const [key, name] = split(path); putRegistry(session, key, name, value ?? ""); }, RegDelete: (path) => { const [key, name] = split(path); session.pc.log("registry", "Deleted from the registry", regKey(text(path))); registryValues(session, key)?.delete(name.toLowerCase()); },
    CreateShortcut: (path) => shortcut(session, session.resolve(text(path), proc.cwd)),
    Popup: (message) => { session.pc.print(`${text(message)}\n`); return 1; }, SendKeys: () => {}, AppActivate: () => true, LogEvent: () => true,
    get CurrentDirectory() { return proc.cwd; }, set CurrentDirectory(path) { proc.cwd = session.resolve(text(path), proc.cwd); },
  });
}

const DATE = new Date(2026, 0, 2, 10, 0, 0);
export function files(session, proc) {
  const at = (path) => session.resolve(text(path), proc.cwd), missing = (path) => { throw new Trouble("File not found", 53); };
  const dropSlash = (path) => path.replace(/(.)\\$/, (all, c) => (c === ":" ? all : c));
  const fileOf = (path) => {
    const full = at(path), found = session.file(full);
    if (!found && !session.exists(full)) missing(full);
    return new Com("File", { Name: baseName(full), Path: found?.path ?? full, ShortPath: full, ShortName: baseName(full), get Size() { const held = session.file(full); return held ? sizeOf(held.data) : 0; }, Type: "File", get Attributes() { return 32; }, set Attributes(n) { if (n & 6) session.pc.log("evasion", "Hid a file", full, 1); }, DateCreated: DATE, DateLastModified: DATE, DateLastAccessed: DATE, get ParentFolder() { return folderOf(folderName(full)); }, get Drive() { return drive(); }, Delete: () => session.remove(full), Copy: (to) => copy(full, to), Move: (to) => move(full, to), OpenAsTextStream: (mode = 1) => openText(full, mode) }, { get: () => full });
  };
  const folderOf = (path) => {
    const full = dropSlash(at(path));
    if (!session.isFolder(full)) throw new Trouble("Path not found", 76);
    const list = (directory) => session.entries(full).filter((e) => e.directory === directory);
    return new Com("Folder", { Name: baseName(full), Path: full, ShortPath: full, get Files() { return collection(list(false).map((e) => fileOf(e.path))); }, get SubFolders() { return collection(list(true).map((e) => folderOf(e.path))); }, get Size() { let n = 0; session.walk(full, (e) => { n += e.size; }); return n; }, IsRootFolder: full.length < 4, get ParentFolder() { return folderOf(folderName(full)); }, Attributes: 16, DateCreated: DATE, DateLastModified: DATE, Delete: () => removeFolder(full), Copy: (to) => { copyTree(session, full, at(to)); }, Move: (to) => { copyTree(session, full, at(to), { move: true }); }, CreateTextFile: (name) => create(`${full}\\${text(name)}`) }, { get: () => full });
  };
  const place = (from, to) => (/\\$/.test(text(to)) || session.isFolder(at(to)) ? `${dropSlash(at(to))}\\${baseName(from)}` : at(to));
  const copy = (from, to) => { const list = targets(session, text(from), proc.cwd).filter((e) => !e.directory); if (!list.length && !session.copy(at(from), place(at(from), to))) missing(from); for (const e of list) session.copy(e.path, place(e.path, to)); };
  const move = (from, to) => { const list = targets(session, text(from), proc.cwd).filter((e) => !e.directory); if (!list.length) missing(from); for (const e of list) { session.copy(e.path, place(e.path, to)); session.remove(e.path); } };
  const removeFolder = (path) => { const found = []; session.walk(at(path), (e) => { if (!e.directory) found.push(e.path); }); for (const item of found) session.remove(item); session.pc.directories.delete(at(path).toLowerCase()); };
  const create = (path, _, unicode) => { session.write(at(path), new Uint8Array()); return textStream(session, { path: at(path), mode: 2, unicode: Boolean(unicode) }); };
  const openText = (path, mode = 1, make = false) => {
    const full = at(path);
    if (mode === 1) { const data = session.read(full); if (!data) missing(full); return textStream(session, { path: full, input: decodeText(data) }); }
    if (!session.file(full) && !make && mode !== 2 && mode !== 8) missing(full);
    if (mode === 2 || !session.file(full)) session.write(full, new Uint8Array());
    return textStream(session, { path: full, mode });
  };
  const drive = () => new Com("Drive", { DriveLetter: "C", Path: "C:", DriveType: 2, IsReady: true, FileSystem: "NTFS", TotalSize: 999292923904, FreeSpace: 512000000000, AvailableSpace: 512000000000, SerialNumber: 1513918962, VolumeName: "Windows", get RootFolder() { return folderOf("C:\\"); } });
  let names = 0;
  return new Com("FileSystemObject", {
    FileExists: (path) => Boolean(text(path)) && !session.isFolder(at(path)) && session.exists(at(path)), FolderExists: (path) => Boolean(text(path)) && session.isFolder(at(path)), DriveExists: (path) => /^c/i.test(text(path)),
    GetSpecialFolder: (n) => { const path = [`C:\\Windows`, `C:\\Windows\\System32`, proc.env.get("TEMP")][Number(n)] ?? "C:\\Windows"; return new Com("Folder", { Path: path, Name: baseName(path), ...(session.isFolder(path) ? { get Files() { return folderOf(path).get("Files"); }, CreateTextFile: (name) => create(`${path}\\${text(name)}`) } : {}) }, { get: () => path }); },
    GetTempName: () => `rad${(0x4a2f1 + names++ * 977).toString(16).toUpperCase()}.tmp`, CreateTextFile: create, OpenTextFile: openText, DeleteFile: (path) => { const list = targets(session, text(path), proc.cwd).filter((e) => !e.directory); if (!list.length) missing(path); for (const e of list) session.remove(e.path); }, DeleteFolder: removeFolder,
    CopyFile: copy, MoveFile: move, CopyFolder: (from, to) => { for (const e of /[*?]/.test(text(from)) ? targets(session, text(from), proc.cwd) : [{ path: at(from) }]) copyTree(session, e.path, /\\$/.test(text(to)) ? `${dropSlash(at(to))}\\${baseName(e.path)}` : at(to)); }, MoveFolder: (from, to) => { copyTree(session, at(from), at(to), { move: true }); }, CreateFolder: (path) => { session.pc.makeDirectory(at(path)); return folderOf(path); },
    GetFile: fileOf, GetFolder: folderOf, GetDrive: drive, get Drives() { return collection([drive()]); }, GetDriveName: (path) => text(path).slice(0, 2),
    GetParentFolderName: (path) => { const plain = text(path).replace(/\\+$/, ""), cut = plain.lastIndexOf("\\"); return cut < 0 ? "" : cut === 2 ? plain.slice(0, 3) : plain.slice(0, cut); }, GetFileName: (path) => baseName(text(path)), GetBaseName: (path) => baseName(text(path)).replace(/\.[^.]*$/, ""), GetExtensionName: (path) => /\.([^.\\]*)$/.exec(text(path))?.[1] ?? "", BuildPath: (a, b) => `${text(a).replace(/\\$/, "")}\\${text(b).replace(/^\\/, "")}`, GetAbsolutePathName: at, GetFileVersion: () => "10.0.26200.1",
  });
}

function request(session) {
  let method = "GET", url = "", body = new Uint8Array(), done = false;
  const headers = [];
  const made = new Com("XMLHTTP", {
    Open: (m, u) => { method = text(m).toUpperCase(); url = text(u); done = false; }, SetRequestHeader: (name, value) => { headers.push(`${text(name)}: ${text(value)}`); }, Send: (data) => { const sent = data instanceof Com ? utf8(text(data.get("xml") ?? "")) : bytesFor(data ?? ""); body = session.request(method, url, sent); done = true; const tries = session.tries ??= new Map(); tries.set(url, (tries.get(url) ?? 0) + 1); const then = made.get("onreadystatechange"); if (typeof then === "function") then(); },
    SetTimeouts: () => {}, SetOption: () => {}, WaitForResponse: () => true, Abort: () => {}, SetProxy: () => {}, SetCredentials: () => {}, SetAutoLogonPolicy: () => {}, SetClientCertificate: () => {}, OverrideMimeType: () => {},
    GetResponseHeader: (name) => (/length/i.test(text(name)) ? String(body.length) : "text/plain"), GetAllResponseHeaders: () => `Content-Length: ${body.length}\r\n`,
    get ReadyState() { return done ? 4 : 1; }, get Status() { return !done ? 0 : (session.tries.get(url) ?? 0) > 8 && session.tries.get(url) % 2 ? 404 : 200; }, StatusText: "OK", get ResponseText() { return decodeText(body); }, get ResponseBody() { return body; }, get ResponseStream() { return body; }, get ResponseXML() { return xml(session, decodeText(body)); }, Option: () => null, onreadystatechange: null,
  });
  return made;
}

function stream(session, proc) {
  let data = new Uint8Array(), size = 0, at = 0, charset = "unicode", type = 2;
  const put = (part) => { if (at + part.length > data.length) { const next = new Uint8Array(session.spend(Math.max(1024, (at + part.length) * 2))); next.set(data.subarray(0, size)); data = next; } data.set(part, at); at += part.length; size = Math.max(size, at); };
  const all = () => data.subarray(0, size), decode = (part) => (/unicode|utf-16/i.test(charset) && !(part.length > 1 && part[0] < 128 && part[1] && part[1] < 128) ? fromUtf16(part).replace(/^\ufeff/, "") : /utf-8/i.test(charset) ? decodeText(part) : latin1(part));
  return new Com("ADODB.Stream", {
    get Type() { return type; }, set Type(n) { type = Number(n); }, Mode: 3, LineSeparator: -1, get Charset() { return charset; }, set Charset(value) { charset = text(value); }, get Position() { return at; }, set Position(n) { at = Math.max(0, Number(n)); }, get Size() { return sizeOf(all()); }, get EOS() { return at >= size; }, State: 1,
    Open: () => {}, Close: () => { data = new Uint8Array(); size = at = 0; }, Flush: () => {}, Cancel: () => {}, SetEOS: () => { size = at; },
    Write: (value) => put(value instanceof Uint8Array ? value : bytesFor(value ?? "")), WriteText: (value, line) => put(bytesFor(`${text(value)}${line === 1 ? "\r\n" : ""}`, charset)),
    Read: (n) => { const part = all().slice(at, n > 0 ? at + n : undefined); at += part.length; return part; }, ReadText: (n) => { if (n === -2) { const rest = decode(all().subarray(at)), end = rest.indexOf("\n"), line = end < 0 ? rest : rest.slice(0, end + 1); at = end < 0 ? size : at + bytesFor(line, charset).length; return line.replace(/\r?\n$/, ""); } const part = decode(all().subarray(at)); at = size; return n > 0 ? part.slice(0, n) : part; },
    LoadFromFile: (path) => { const found = session.read(session.resolve(text(path), proc.cwd)); if (!found) throw new Trouble("File could not be opened.", 0x800a0bba); data = found.slice(); size = data.length; at = 0; }, SaveToFile: (path) => { const full = session.resolve(text(path), proc.cwd), out = all().slice(); session.write(full, out); if (session.last && latin1(out.subarray(0, 300)).includes("__isthisarat_reply")) session.pc.fetched.add(baseName(full).toLowerCase()); },
    CopyTo: (other) => { other.call("Write", [all().slice(at)]); },
  });
}

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (value) => value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, h, d, n) => (h ? String.fromCharCode(parseInt(h, 16)) : d ? String.fromCharCode(Number(d)) : entities[n] ?? whole));
export function readXml(source) {
  const root = { name: "#document", attributes: {}, children: [], text: "" }, stack = [root];
  let count = 0;
  for (const m of source.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (++count > 200000) break;
    const top = stack.at(-1);
    if (m[1] !== undefined) top.text += m[1]; else if (m[2]) { if (stack.length > 1) stack.pop(); } else if (m[3]) { const node = { name: m[3], attributes: Object.fromEntries([...m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((a) => [a[1], unescape(a[2] ?? a[3])])), children: [], text: "" }; top.children.push(node); if (!m[5]) stack.push(node); } else if (m[6]) top.text += unescape(m[6]);
  }
  return root;
}
const wholeText = (node) => node.text + node.children.map(wholeText).join("");
function xmlNode(session, node) {
  const all = () => { const out = [], visit = (n) => { for (const child of n.children) { out.push(child); visit(child); } }; visit(node); return out; };
  const find = (path) => { const name = text(path).split(/[/\\[]/).filter(Boolean).filter((p) => !p.includes("]")).pop() ?? ""; return all().filter((n) => n.name.split(":").pop().toLowerCase() === name.split(":").pop().toLowerCase()); };
  const made = new Com("XMLNode", {
    nodeName: node.name, tagName: node.name, get dataType() { return node.kind ?? ""; }, set dataType(value) { node.kind = text(value).toLowerCase(); }, get text() { return node.bytes ? base64(node.bytes).replace(/.{72}/g, "$&\n") : wholeText(node); }, set text(value) { node.text = text(value); node.bytes = null; node.children = []; }, get nodeValue() { return wholeText(node); },
    get nodeTypedValue() { if (node.bytes) return node.bytes; const value = wholeText(node); return node.kind === "bin.base64" ? unbase64(value) ?? looseBase64(value) ?? new Uint8Array() : node.kind === "bin.hex" ? Uint8Array.from(value.match(/[0-9a-f]{2}/gi) ?? [], (h) => parseInt(h, 16)) : value; },
    set nodeTypedValue(value) { node.bytes = bytesFor(value); node.text = node.kind === "bin.hex" ? Array.from(node.bytes, (b) => b.toString(16).padStart(2, "0")).join("") : base64(node.bytes); if (node.kind === "bin.hex") node.bytes = null; },
    get childNodes() { return collection(node.children.map((n) => xmlNode(session, n))); }, get attributes() { return new Com("Attributes", { getNamedItem: (name) => new Com("Attr", { text: node.attributes[text(name)] ?? "", value: node.attributes[text(name)] ?? "" }) }); },
    getAttribute: (name) => node.attributes[text(name)] ?? null, setAttribute: (name, value) => { node.attributes[text(name)] = text(value); }, appendChild: (child) => { if (child?.node) node.children.push(child.node); return child; }, get firstChild() { return node.children[0] ? xmlNode(session, node.children[0]) : null; },
    selectSingleNode: (path) => { const found = find(path)[0]; return found ? xmlNode(session, found) : null; }, selectNodes: (path) => collection(find(path).map((n) => xmlNode(session, n))), getElementsByTagName: (name) => collection(find(name).map((n) => xmlNode(session, n))), get xml() { return wholeText(node); },
  });
  made.node = node;
  return made;
}
function xml(session, source = "") {
  const root = readXml(source), made = xmlNode(session, root);
  const add = (name, value) => made.members.set(name.toLowerCase(), { name, ...value });
  const load = (value) => { const next = readXml(value); root.children = next.children; root.text = next.text; const code = /<ms(?:xsl)?:script\b([^>]*)>([\s\S]*?)<\/ms(?:xsl)?:script>/i.exec(value); made.script = code ? { basic: /vbs/i.test(code[1]), code: code[2].replace(/<!\[CDATA\[|\]\]>/g, "") } : null; return root.children.length > 0; };
  add("async", { value: false }); add("validateOnParse", { value: false }); add("setProperty", { call: () => {} });
  add("createElement", { call: (name) => xmlNode(session, { name: text(name), attributes: {}, children: [], text: "" }) });
  add("loadXML", { call: (value) => load(text(value)) });
  add("load", { call: (from) => load(/^https?:/i.test(text(from)) ? decodeText(session.request("GET", text(from))) : decodeText(session.read(session.resolve(text(from))) ?? new Uint8Array())) });
  add("save", { call: (to) => session.write(session.resolve(text(to)), utf8(wholeText(root))) });
  add("transformNode", { call: (sheet) => { if (sheet?.script) session.markup?.(`<script language="${sheet.script.basic ? "VBScript" : "JScript"}">${sheet.script.code}</script>`); return ""; } });
  add("documentElement", { get: () => (root.children[0] ? xmlNode(session, root.children[0]) : null) });
  add("parseError", { value: new Com("ParseError", { errorCode: 0, reason: "" }) }); add("readyState", { value: 4 });
  return made;
}

function shellApplication(session, proc) {
  const open = (file, args) => { const target = text(file), rest = text(args); start(session, /^[a-z][\w+.-]+:/i.test(target) && !/^[a-z]:/i.test(target) ? target : `${quoteWord(target)} ${rest}`.trim(), session.proc(proc)); };
  const item = (e) => new Com("FolderItem", { Name: e.name, Path: e.path, IsFolder: Boolean(e.directory), Size: e.size ?? 0, Type: "File", InvokeVerb: (verb) => { if (/run|open/i.test(text(verb))) open(e.path); }, Verbs: () => collection([]), get GetFolder() { return folder(e.path); } });
  const folder = (value) => {
    const id = value instanceof Com ? text(value.item?.get() ?? value.get("Path")) : value, path = typeof id === "number" || /^\d+$/.test(text(id)) ? shellFolder(session, id) : session.resolve(text(id), proc.cwd);
    const zip = /\.zip$/i.test(path);
    if (!zip && !session.isFolder(path)) return null;
    const list = () => { if (zip) { const c = collection([]); c.zip = path; c.members.set("count", { name: "Count", value: 1 }); return c; } return collection(session.entries(path).map(item)); };
    return new Com("Folder", { Title: baseName(path), Self: item({ name: baseName(path), path, directory: true }), Items: list, ParseName: (name) => { const full = `${path}\\${text(name)}`; return session.exists(full) ? item({ name: text(name), path: full, directory: session.isFolder(full) }) : null; }, GetDetailsOf: () => "", NewFolder: (name) => session.pc.makeDirectory(`${path}\\${text(name)}`), MoveHere: (from) => copy(from, true), CopyHere: (from) => copy(from) });
    function copy(from) {
      const sources = from instanceof Com ? from.items?.map((i) => text(i.get("Path"))) ?? [text(from.get("Path"))] : [session.resolve(text(from), proc.cwd)];
      if (from?.zip) { const data = session.file(from.zip)?.data; if (data) unzipTo(session, data, path, from.zip); return; }
      if (zip) { session.zips ??= new Map(); const held = session.zips.get(path.toLowerCase()) ?? []; held.push(...sources); session.zips.set(path.toLowerCase(), held); session.write(path, zipFrom(session, held)); return; }
      for (const source of sources) if (session.isFolder(source)) copyTree(session, source, `${path}\\${baseName(source)}`); else session.copy(source, `${path}\\${baseName(source)}`);
    }
  };
  return new Com("Shell.Application", { ShellExecute: (file, args, _, verb) => { if (/runas/i.test(text(verb))) session.pc.log("process", "Asked for administrator rights", text(file), 1); open(file, args); }, Open: (path) => open(path), Explore: () => {}, NameSpace: folder, MinimizeAll: () => {}, UndoMinimizeAll: () => {}, Windows: () => collection([]), IsUserAnAdmin: () => true, ShellSpecialFolder: () => null, IsServiceRunning: () => true, CanStartStopService: () => true, ServiceStop: (name) => { if (isSecurity(text(name))) session.pc.log("tamper", "Tried to weaken Windows Defender", text(name), 3); return true; } });
}

export function wmiRow(session, row, name = "") {
  const made = new Com(name || "SWbemObject", { ...row, Terminate: () => { session.pc.log("process", "Closed another program", text(row.Name), 1); return 0; }, Delete_: () => 0, StopService: () => { if (isSecurity(text(row.Name))) session.pc.log("tamper", "Tried to weaken Windows Defender", text(row.Name), 3); return 0; }, StartService: () => 0, ChangeStartMode: () => { if (isSecurity(text(row.Name))) session.pc.log("tamper", "Tried to weaken Windows Defender", text(row.Name), 3); return 0; }, GetOwner: () => 0 });
  made.members.set("properties_", { name: "Properties_", get: () => collection(Object.entries(row).map(([key, value]) => new Com("SWbemProperty", { Name: key, Value: value }))) });
  made.loose = (key) => (/_$/.test(key) ? loose(key) : null);
  return made;
}
export function wmiService(session, proc) {
  const create = (command) => { session.pc.log("evasion", "Started a program through a side door of Windows", text(command), 1); start(session, text(command), session.proc(proc)); return 0; };
  const klass = (name) => {
    const key = text(name).replace(/^.*:/, "");
    if (/^win32_process$/i.test(key)) return new Com("Win32_Process", { Create: create, SpawnInstance_: () => loose("instance"), Methods_: () => loose("methods") });
    if (/^stdregprov$/i.test(key)) return registryProvider(session);
    if (/^win32_processstartup$/i.test(key)) return loose("Win32_ProcessStartup", { SpawnInstance_: () => loose("instance") });
    if (/^win32_shadowcopy|systemrestore/i.test(key)) return loose(key);
    const m = /^(\w+)\.\w+=["']?([^"']*)/.exec(key), rows = wmi(session.pc, m ? m[1] : key);
    return rows.length ? wmiRow(session, (m && rows.find((r) => Object.values(r).some((v) => text(v).toLowerCase() === m[2].toLowerCase()))) || rows[0], key) : loose(key);
  };
  return new Com("SWbemServices", { ExecQuery: (query) => collection(wmiQuery(session.pc, text(query)).map((row) => wmiRow(session, row))), InstancesOf: (name) => collection(wmi(session.pc, text(name)).map((row) => wmiRow(session, row))), Get: klass, ExecNotificationQuery: () => new Com("SWbemEventSource", { NextEvent: () => { waited(session.pc, 60000); throw new Trouble("Timed out", 0x80043001); } }), ExecMethod: (name, method, input) => { if (/create/i.test(text(method))) create(input?.get?.("CommandLine")); return loose("result"); }, Security_: loose("Security_") });
}
const HIVES = { 0x80000000: "HKCR", 0x80000001: "HKCU", 0x80000002: "HKLM", 0x80000003: "HKU" };
function registryProvider(session) {
  const path = (hive, key) => `${HIVES[Number(hive) >>> 0] ?? "HKLM"}\\${text(key)}`, put = (hive, key, name, value) => { putRegistry(session, path(hive, key), text(name), value); return 0; };
  const read = (hive, key, name, out) => { const found = registryValues(session, path(hive, key))?.get(text(name).toLowerCase()); if (out && typeof out === "object" && "value" in out) out.value = found?.value ?? null; return found ? 0 : 1; };
  const listed = (out, names, key) => { if (out && typeof out === "object" && "value" in out) out.value = names.length ? names : null; return names.length || registryHas(session, key) ? 0 : 2; };
  return new Com("StdRegProv", { SetStringValue: put, SetExpandedStringValue: put, SetDWORDValue: put, SetBinaryValue: put, SetMultiStringValue: put, GetStringValue: read, GetDWORDValue: read, GetExpandedStringValue: read, GetBinaryValue: read, CreateKey: (hive, key) => { makeKey(session, path(hive, key)); return 0; }, DeleteKey: (hive, key) => { registryValues(session, path(hive, key))?.clear(); return 0; }, DeleteValue: (hive, key, name) => (registryValues(session, path(hive, key))?.delete(text(name).toLowerCase()) ? 0 : 2), EnumKey: (hive, key, out) => listed(out, registryKeys(session, path(hive, key)), path(hive, key)), EnumValues: (hive, key, out, kinds) => { const held = [...(registryValues(session, path(hive, key))?.values() ?? [])]; if (kinds && typeof kinds === "object" && "value" in kinds) kinds.value = held.map((v) => (typeof v.value === "number" ? 4 : 1)); return listed(out, held.map((v) => v.name), path(hive, key)); }, CheckAccess: (hive, key, wanted, out) => { if (out && typeof out === "object" && "value" in out) out.value = true; return 0; } });
}

function scheduler(session, proc) {
  const task = () => { const actions = [], definition = loose("TaskDefinition"); definition.set("Actions", new Com("Actions", { Create: () => { const action = new Com("Action", { Path: "", Arguments: "", WorkingDirectory: "", Id: "" }); actions.push(action); return action; }, Count: 1 })); definition.set("Triggers", new Com("Triggers", { Create: () => loose("Trigger") })); definition.actions = actions; return definition; };
  const folder = () => new Com("TaskFolder", { RegisterTaskDefinition: (name, definition) => { for (const action of definition?.actions ?? []) addTask(session, proc, text(name), `${quoteWord(text(action.get("Path")))} ${text(action.get("Arguments"))}`.trim()); return loose("RegisteredTask", { Run: () => null }); }, RegisterTask: (name, source) => { const m = readXml(text(source)), find = (n, key) => (n.name === key ? wholeText(n).trim() : n.children.map((c) => find(c, key)).find(Boolean) ?? ""); addTask(session, proc, text(name), `${quoteWord(find(m, "Command"))} ${find(m, "Arguments")}`.trim()); return loose("RegisteredTask"); }, GetTask: () => { throw new Trouble("The system cannot find the file specified.", 0x80070002); }, GetTasks: () => collection([]), GetFolder: folder, GetFolders: () => collection([]), DeleteTask: () => null, CreateFolder: folder });
  return new Com("Schedule.Service", { Connect: () => null, NewTask: task, GetFolder: folder, Connected: true });
}

function dictionary() {
  const map = new Map(), at = (key) => (map.fold && typeof key === "string" ? key.toLowerCase() : key instanceof Com ? key : key);
  const value = (key) => map.get(at(key))?.[1] ?? null;
  const c = new Com("Dictionary", { Add: (key, v) => { if (map.has(at(key))) throw new Trouble("This key is already associated with an element of this collection", 457); map.set(at(key), [key, v]); }, Exists: (key) => map.has(at(key)), Item: value, Items: () => [...map.values()].map((p) => p[1]), Keys: () => [...map.values()].map((p) => p[0]), get Count() { return map.size; }, Remove: (key) => { map.delete(at(key)); }, RemoveAll: () => map.clear(), get CompareMode() { return map.fold ? 1 : 0; }, set CompareMode(n) { map.fold = Number(n) === 1; } }, { get: value, set: (key, v) => map.set(at(key), [map.get(at(key))?.[0] ?? key, v]) });
  Object.defineProperty(c, "items", { get: () => [...map.values()].map((p) => p[0]) });
  return c;
}

const encoder = (session, name) => { const put = /unicode/i.test(name) ? utf16 : utf8, take = /unicode/i.test(name) ? fromUtf16 : decodeText; return new Com(name, { GetBytes_4: (v) => put(text(v)), GetBytes: (v) => put(text(v)), GetString: (b) => take(b), GetByteCount_2: (v) => put(text(v)).length }); };

export function createCom(session, proc, given) {
  const name = text(given), key = name.toLowerCase().replace(/\.\d+(?:\.\d+)?$/, "");
  session.pc.note(name);
  if (/xmlhttp|winhttprequest/.test(key)) return request(session);
  if (/domdocument|xmldom/.test(key)) return xml(session);
  switch (key) {
    case "wscript.shell": return shell(session, proc);
    case "scripting.filesystemobject": return files(session, proc);
    case "scripting.dictionary": return dictionary();
    case "adodb.stream": return stream(session, proc);
    case "shell.application": return shellApplication(session, proc);
    case "outlook.application": return mailProgram(session);
    case "schedule.service": return scheduler(session, proc);
    case "wbemscripting.swbemlocator": return new Com("SWbemLocator", { ConnectServer: () => wmiService(session, proc), Security_: loose("Security_") });
    case "wbemscripting.swbemdatetime": return loose("SWbemDateTime");
    case "wscript.network": return new Com("WScript.Network", { UserName: "demo", ComputerName: "DESKTOP-DEMO", UserDomain: "DESKTOP-DEMO", MapNetworkDrive: () => null, RemoveNetworkDrive: () => null, EnumNetworkDrives: () => collection([]), EnumPrinterConnections: () => collection([]) });
    case "htmlfile": return new Com("htmlfile", { parentWindow: new Com("window", { clipboardData: new Com("clipboardData", { getData: () => { session.pc.log("spy", "Read what you copied", "", 1); return session.clipboard ?? CLIPBOARD; }, setData: (_, value) => { session.clipboard = text(value); session.pc.copied(text(value)); }, clearData: () => {} }), execScript: (code, language) => session.markup?.(`<script language="${text(language)}">${text(code)}</script>`) }), write: () => {}, open: () => {}, close: () => {}, body: loose("body"), getElementById: (id) => loose(text(id)), getElementsByTagName: () => collection([]), getElementsByName: () => collection([]), createElement: (name) => loose(text(name)) });
    case "internetexplorer.application": { let page = ""; return new Com("InternetExplorer", { Visible: false, Busy: false, ReadyState: 4, Navigate: (url) => { page = /^https?:/i.test(text(url)) ? decodeText(session.request("GET", text(url))) : ""; }, get Document() { return loose("document", { body: new Com("body", { innerText: page, innerHTML: page, outerText: page }), getElementById: () => null, getElementsByTagName: () => collection([]), documentElement: new Com("documentElement", { outerHTML: page, innerText: page }) }); }, Quit: () => {}, Silent: true, ToolBar: 0, StatusBar: 0, Width: 0, Height: 0, Left: 0, Top: 0 }); }
    case "system.text.utf8encoding": case "system.text.asciiencoding": case "system.text.unicodeencoding": return encoder(session, key);
    case "adox.catalog": return new Com("Catalog", { Create: (words) => { const path = /data source\s*=\s*"?([^;"]+)/i.exec(text(words))?.[1]; if (path) session.write(session.resolve(path.trim(), proc.cwd), utf8("\0\x01\0\0Standard Jet DB\0")); return loose("Connection"); }, ActiveConnection: loose("Connection"), Tables: loose("Tables") });
    case "microsoft.update.session": case "microsoft.update.servicemanager": case "sapi.spvoice": case "wmplayer.ocx": case "hnetcfg.fwpolicy2": return loose(name);
    default: session.info("Used a part of Windows that is not in the fake PC", name); return loose(name);
  }
}

export function getObject(session, proc, given) {
  const name = text(given);
  if (/^winmgmts:/i.test(name)) { session.pc.note(name); const m = /(?:^winmgmts:|[:!\\/])((?:win32_\w+|stdregprov|cim_\w+)(?:\.[\s\S]*)?)$/i.exec(name); return m ? wmiService(session, proc).call("Get", [m[1]]) : wmiService(session, proc); }
  if (/^script:/i.test(name)) { const source = name.slice(7), code = /^https?:/i.test(source) ? decodeText(session.request("GET", source)) : decodeText(session.read(session.resolve(source, proc.cwd)) ?? new Uint8Array()); if (!session.ran(code)) session.markup?.(code); return loose("scriptlet"); }
  if (/^new:/i.test(name)) { const id = name.slice(4).replace(/[{}]/g, "").toLowerCase(); return createCom(session, proc, CLSID[id] ?? id); }
  if (/^WinNT:|^LDAP:/i.test(name)) return loose(name);
  return createCom(session, proc, name);
}
export const CLSID = { "72c24dd5-d70a-438b-8a42-98424b88afb8": "WScript.Shell", "f935dc22-1cf0-11d0-adb9-00c04fd58a0b": "WScript.Shell", "13709620-c279-11ce-a49e-444553540000": "Shell.Application", "0d43fe01-f093-11cf-8940-00a0c9054228": "Scripting.FileSystemObject", "88d96a0a-f192-11d4-a65f-0040963251e5": "MSXML2.XMLHTTP", "ee09b103-97e0-11cf-978f-00a02463e06f": "Scripting.Dictionary", "9ba05972-f6a8-11cf-a442-00a0c90a8f39": "Shell.Application", "c08afd90-f2a1-11d1-8455-00a0c91f3880": "Shell.Application" };
