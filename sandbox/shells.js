import { gzipBody, inflatePartial } from "../core/formats/inflate.js";
import { decodeCommands } from "../core/formats/commands.js";
import { DECOYS, HOME } from "./decoys.js";
import { fileFrom, isSetup } from "./downloads.js";
import { REPLY } from "./pc.js";
import { contentFor } from "./servers.js";
import { sample } from "./pattern.js";

export { REPLY };
export const sizeOf = (data) => (data.length < 65536 && latin1(data).includes(REPLY) ? 417792 : data.length);
export const ORDERED = "decoy-command-output";
export const TIME = 8000;
const ROOM = 1200 * 1024 * 1024;
const MAX_DEPTH = 14;
const LOOKS_HARMLESS = /\.(?:txt|log|dat|jpe?g|png|gif|bmp|ico|css|ttf|mp3|mp4|wav|pdf|docx?|xml)$/i;

export class Halt extends Error {
  constructor(reason, message = reason) { super(message); this.reason = reason; }
}

export const latin1 = (bytes) => { let out = ""; for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768)); return out; };
export const fromLatin1 = (text) => { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out; };
export const utf8 = (text) => new TextEncoder().encode(text);
export const utf16 = (text) => { const out = new Uint8Array(text.length * 2); for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i * 2] = c; out[i * 2 + 1] = c >> 8; } return out; };
export const fromUtf16 = (bytes) => new TextDecoder("utf-16le", { ignoreBOM: true }).decode(bytes);
export const fromUtf8 = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
export const base64 = (bytes) => btoa(latin1(bytes));
export const joinBytes = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

export function unbase64(text) {
  if (text.includes(REPLY)) return utf8(REPLY);
  const plain = text.replace(/\s+/g, "");
  if (plain.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(plain)) return null;
  try { return fromLatin1(atob(plain)); } catch { return null; }
}

export function decodeText(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return fromUtf8(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return fromUtf16(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return latin1(bytes); }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
export const crc32 = (data) => { let c = 0xffffffff; for (const b of data) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const word32 = (n) => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24);
export function deflate(data) {
  const parts = [];
  for (let at = 0; at === 0 || at < data.length; at += 65535) {
    const part = data.subarray(at, at + 65535), size = part.length;
    parts.push(Uint8Array.of(at + 65535 >= data.length ? 1 : 0, size, size >> 8, ~size, ~size >> 8), part);
  }
  return joinBytes(...parts);
}
export const gzip = (data) => joinBytes(Uint8Array.of(0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 4, 0), deflate(data), word32(crc32(data)), word32(data.length));
export function inflate(data) {
  if (latin1(data.subarray(0, 64)).includes(REPLY)) return data;
  const zlib = data.length > 2 && (data[0] & 15) === 8 && ((data[0] << 8) | data[1]) % 31 === 0;
  const plain = inflatePartial(data).bytes;
  return plain.length || !zlib ? plain : inflatePartial(data.subarray(2)).bytes;
}
export const gunzip = (data) => { const inside = gzipBody(data); return inside ? inflatePartial(inside.body).bytes : latin1(data.subarray(0, 64)).includes(REPLY) ? data : null; };

export function readArchive(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), out = [];
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return out;
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < view.getUint16(end + 10, true) && i < 5000 && at + 46 <= data.length && view.getUint32(at, true) === 0x02014b50; i++) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), name = view.getUint16(at + 28, true), from = view.getUint32(at + 42, true);
    if (from + 30 > data.length) break;
    const start = from + 30 + view.getUint16(from + 26, true) + view.getUint16(from + 28, true), body = data.subarray(start, start + size);
    out.push([decodeText(data.subarray(at + 46, at + 46 + name)), method === 8 ? inflatePartial(body).bytes : body.slice()]);
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return out;
}

const MARKS = DECOYS.map((decoy) => {
  const at = latin1(decoy.data).indexOf(decoy.marker);
  return { marker: decoy.marker, short: fromLatin1(decoy.marker), long: at < 0 ? decoy.data.subarray(0, 96) : decoy.data.subarray(Math.max(0, at - 24), at + decoy.marker.length + 48) };
});
const steps = (data, gap) => { const out = new Uint8Array(Math.max(0, data.length - gap)); for (let i = 0; i < out.length; i++) out[i] = data[i] ^ data[i + gap]; return latin1(out); };
function behindXor(data) {
  let found = "";
  const part = data.subarray(0, 400000);
  for (let gap = 1; gap <= 32; gap++) {
    const flat = steps(part, gap);
    for (const mark of MARKS) {
      if (found.includes(mark.marker)) continue;
      const pattern = mark.short.length - gap >= 7 ? mark.short : mark.long.length - gap >= 10 ? mark.long : null;
      if (pattern && flat.includes(steps(pattern, gap))) found += `\n${mark.marker}`;
    }
  }
  return found;
}

const backwards = (text) => { let out = ""; for (let i = text.length - 1; i >= 0; i--) out += text[i]; return out; };
export const HTML = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const EXTRA = new Map([...new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 32 }, (_, i) => 128 + i))].map((c, i) => [c, String.fromCharCode(128 + i)]));
const sameBytes = (text) => (/[^\0-\xff]/.test(text) ? text.replace(/[^\0-\xff]/g, (c) => EXTRA.get(c) ?? c) : text);

const carries = (text, { parts, begin }) => {
  const at = text.indexOf(parts[0]);
  if (at < 0) return false;
  if (parts.every((part) => text.includes(part))) return true;
  const piece = text.slice(at, at + begin.length);
  return piece.length >= 64 && begin.startsWith(piece);
};

class Hider {
  constructor(session) { this.session = session; this.pairs = []; }
  remember(out, plain) { if (out.length >= 8 && plain.length && this.pairs.length < 5000) { const middle = out.length >> 1; this.pairs.push([{ parts: [out.subarray(0, 24), out.subarray(middle, middle + 24), out.subarray(-24)].map(latin1), begin: latin1(out.subarray(0, 65536)) }, latin1(plain.subarray(0, 2000000))]); } }
  reveal(text) {
    let out = "", spent = 0;
    const seen = new Set(), queue = [[sameBytes(text), 0]];
    while (queue.length && spent < 40000000) {
      const [part, level] = queue.pop();
      if (part.length < 8 || seen.has(part)) continue;
      seen.add(part);
      spent += part.length;
      if (level) out += `\n${part}`;
      for (const [seal, plain] of this.pairs) if (!seen.has(plain) && carries(part, seal)) queue.push([plain, level + 1]);
      if (this.session.scrambled) { const bytes = fromLatin1(part); out += behindXor(bytes); out += this.sameSize(part); }
      if (level > 4) continue;
      const next = (value) => queue.push([value, level + 1]);
      const tight = /[\r\n ]/.test(part) ? part.replace(/[\r\n ]+/g, "") : part;
      for (const [run] of tight.matchAll(/[A-Za-z0-9+/_-]{12,}={0,2}/g)) {
        const even = run.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
        try { next(atob(even.length % 4 === 1 ? even.slice(0, -1) : even)); } catch {}
        if (/^[0-9a-f]+$/i.test(run) && run.length >= 16) next(run.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))));
      }
      for (const [run] of part.matchAll(/(?:\b(?:0x)?[0-9a-f]{2}[-:, ]{1,2}){8,}(?:0x)?[0-9a-f]{2}\b/gi)) next(run.replace(/0x/gi, "").split(/[^0-9a-f]+/i).map((pair) => String.fromCharCode(parseInt(pair, 16))).join(""));
      for (const [run] of part.matchAll(/(?:\b\d{1,3}[-:,; \r\n]{1,2}){8,}\d{1,3}\b/g)) next(run.split(/\D+/).map((n) => String.fromCharCode(n & 255)).join(""));
      if (/%[0-9a-f]{2}/i.test(part)) next(part.replace(/%([0-9a-f]{2})/gi, (_, pair) => String.fromCharCode(parseInt(pair, 16))));
      if (/\\u00[0-9a-f]{2}/i.test(part)) next(part.replace(/\\u00([0-9a-f]{2})/gi, (_, pair) => String.fromCharCode(parseInt(pair, 16))));
      if (level < 3 && part.length < 3000000) { const back = backwards(part); if (!seen.has(back) && /[A-Za-z0-9+/]{16}|decoy|DECOY/.test(back)) { seen.add(back); out += `\n${back}`; for (const [run] of back.matchAll(/={0,2}[A-Za-z0-9+/]{16,}={0,2}/g)) try { next(atob(run.replace(/=/g, "").replace(/^(.*)$/, (all) => (all.length % 4 === 1 ? all.slice(0, -1) : all)))); } catch {} } }
      for (let at = part.indexOf("\x1f\x8b\x08"), n = 0; at >= 0 && n < 20; at = part.indexOf("\x1f\x8b\x08", at + 3), n++) { const plain = gunzip(fromLatin1(part.slice(at, at + 20000000))); if (plain?.length) next(latin1(plain)); }
      if (part.startsWith("PK\x03\x04")) for (const [, data] of readArchive(fromLatin1(part))) next(latin1(data));
    }
    return out;
  }
  sameSize(part) {
    const read = this.session.sizes.get(part.length);
    return read && !part.includes(read) ? `\n${read}` : "";
  }
}

export const ENVIRONMENTS = { user: "HKCU\\Environment", machine: "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", system: "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", volatile: "HKCU\\Volatile Environment" };
export function environmentKey(target) {
  const wanted = String(target ?? "").trim().toLowerCase();
  if (!wanted || wanted === "0" || "process".startsWith(wanted)) return null;
  return wanted === "2" || "machine".startsWith(wanted) ? ENVIRONMENTS.machine : ENVIRONMENTS.user;
}

export class Env {
  constructor(from) { this.map = new Map(); this.onProxy = from?.onProxy; if (from instanceof Env) for (const [key, pair] of from.map) this.map.set(key, pair); else for (const [name, value] of Object.entries(from)) this.set(name, value); }
  get(name) { return this.map.get(name.toLowerCase())?.[1]; }
  set(name, value) { if (value && /^(?:https?|all)_proxy$/i.test(name)) this.onProxy?.(); if (value === "" || value === null || value === undefined) this.map.delete(name.toLowerCase()); else this.map.set(name.toLowerCase(), [this.map.get(name.toLowerCase())?.[0] ?? name, String(value)]); }
  list() { return [...this.map.values()].sort((a, b) => (a[0].toLowerCase() < b[0].toLowerCase() ? -1 : 1)); }
}

export function splitWords(line) {
  const out = [];
  let i = 0;
  while (i < line.length) {
    while (i < line.length && /\s/.test(line[i])) i++;
    if (i >= line.length) break;
    let word = "", quoted = false;
    for (; i < line.length; i++) {
      const c = line[i];
      if (c === "\\") {
        let n = 0;
        while (line[i + n] === "\\") n++;
        if (line[i + n] === '"') { word += "\\".repeat(n >> 1); if (n & 1) { word += '"'; i += n; } else i += n - 1; } else { word += "\\".repeat(n); i += n - 1; }
      } else if (c === '"') { if (quoted && line[i + 1] === '"') { word += '"'; i++; } quoted = !quoted; } else if (!quoted && /\s/.test(c)) break; else word += c;
    }
    out.push(word);
  }
  return out;
}
export const quoteWord = (word) => (word === "" || /[\s"]/.test(word) ? `"${word.replace(/"/g, '\\"')}"` : word);
export const baseName = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
export const folderName = (path) => { const at = path.replace(/[\\/]+$/, "").lastIndexOf("\\"); return at < 0 ? "" : at === 2 ? path.slice(0, 3) : path.slice(0, at); };
export const wildcard = (mask) => new RegExp(`^${mask.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*+/g, "[\\s\\S]*").replace(/\?/g, "[\\s\\S]")}$`, "i");
const SOURCE = /\.(?:ps1|psm1|psd1|bat|cmd|vbs|js|jse|wsf|hta|txt|ini|cfg|json|xml)$/i;
const wordsOf = (text) => text.toLowerCase().match(/[a-z_][a-z0-9_]{2,}/g) ?? [];
export const squeeze = (code) => code.replace(/\s+/g, "");

const KNOWN_FOLDERS = /^c:\\(?:windows\\(?:temp|syswow64|system32\\(?:drivers(?:\\etc)?|tasks|wbem|windowspowershell(?:\\v1\.0(?:\\modules)?)?)|fonts|tasks|microsoft\.net(?:\\framework(?:64)?(?:\\v4\.0\.30319)?)?)|program files(?: \(x86\))?\\(?:common files|windows defender|windowspowershell(?:\\modules)?)|programdata\\microsoft(?:\\windows(?:\\start menu(?:\\programs(?:\\startup)?)?)?)?|users\\(?:public(?:\\(?:desktop|documents|downloads))?|demo\\(?:music|videos|onedrive|appdata\\local(?:low)?(?:\\microsoft(?:\\windows)?)?|appdata\\roaming\\microsoft(?:\\windows(?:\\start menu(?:\\programs(?:\\startup)?)?)?)?)))$/;
const RUNS = /\.(?:exe|com|scr|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|dll|cpl|msi)$/i;
const JSON_ANSWERS = [
  [/api64?\.ipify\.org\/?\?format=json/i, '{"ip":"203.0.113.7"}'], [/ipify\.org|icanhazip|ifconfig\.me|checkip\.|ident\.me|wtfismyip\.com\/text|ipinfo\.io\/ip|api\.ip\.sb\/ip/i, "203.0.113.7"],
  [/ip-api\.com\/json|ipinfo\.io|ipapi\.co|ipwho|freegeoip|geoplugin|api\.ip\.sb/i, '{"status":"success","ip":"203.0.113.7","query":"203.0.113.7","country":"Hungary","country_name":"Hungary","countryCode":"HU","region":"Budapest","city":"Budapest","isp":"Example","org":"Example","timezone":"Europe/Budapest","hosting":false,"proxy":false}'],
  [/gofile\.io\/(?:servers|getServer)/i, '{"status":"ok","data":{"server":"store1","servers":[{"name":"store1","zone":"eu"}]}}'],
  [/api\.telegram\.org\/bot[^/]+\/getUpdates/i, '{"ok":true,"result":[]}'], [/api\.telegram\.org|discord(?:app)?\.com\/api\/webhooks/i, '{"ok":true,"id":"1","result":{"message_id":1}}'],
];

const PAGES = /^https?:\/\/(?:[\w-]+\.)*(?:t\.me|telegram\.me|telegra\.ph|steamcommunity\.com|pastebin\.com|rentry\.(?:co|org)|paste\.ee|hastebin\.com|ghostbin\.\w+|controlc\.com|justpaste\.it|dpaste\.\w+|mastodon\.social|mstdn\.social|tumblr\.com|pinterest\.com|medium\.com|youtube\.com|tiktok\.com|vk\.com|docs\.google\.com|gist\.github(?:usercontent)?\.com)\//i;
export class Session {
  static of(pc) { return (pc.session ??= new Session(pc)); }

  constructor(pc, milliseconds = TIME) {
    this.pc = pc;
    this.started = performance.now();
    this.deadline = this.started + milliseconds;
    this.ticks = 0;
    this.room = ROOM;
    this.depth = 0;
    this.later = [];
    this.own = "";
    this.words = new Set();
    this.shown = 0;
    this.made = new Set();
    this.trusted = new Set();
    this.sizes = new Map();
    this.scrambled = false;
    this.blind = null;
    this.problems = [];
    this.running = false;
    this.offset = 0;
    this.env = new Env(pc.variables);
    this.env.onProxy = () => { pc.detour = true; };
    this.env.set("PSModulePath", `${HOME}\\Documents\\WindowsPowerShell\\Modules;C:\\Program Files\\WindowsPowerShell\\Modules;C:\\Windows\\system32\\WindowsPowerShell\\v1.0\\Modules`);
    this.env.set("PATH", "C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\Wbem;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\");
    this.env.set("ComSpec", "C:\\Windows\\system32\\cmd.exe");
    this.env.set("PROCESSOR_IDENTIFIER", "Intel64 Family 6 Model 151 Stepping 2, GenuineIntel");
    this.env.set("USERDOMAIN_ROAMINGPROFILE", "DESKTOP-DEMO");
    this.hider = new Hider(this);
    pc.asked ??= [];
    pc.loads ??= [];
    pc.reveal = (text) => this.hider.reveal(text);
    pc.perform = (_, command, depth) => this.outside(command, depth);
  }

  tick() { if ((++this.ticks & 255) === 0 && performance.now() > this.deadline) throw new Halt("time", "time limit"); }
  check() { if (performance.now() > this.deadline) throw new Halt("time", "time limit"); }
  spend(size) { this.room -= size; if (this.room < 0) throw new Halt("memory", "It used more memory than the fake PC has"); return size; }
  now() { return new Date(Date.now() + this.offset); }
  proc(from) { return { env: new Env(from?.env ?? this.env), cwd: from?.cwd ?? folderName(this.pc.program) }; }

  info(title, detail) { this.pc.log("info", title, detail, 0); }
  cannot(what) { this.blind ??= what; this.info("Could not run a part of it", what); }

  resolve(path, cwd = folderName(this.pc.program)) {
    let p = String(path).trim().replace(/^"|"$/g, "").replace(/\//g, "\\");
    if (/^\\\\[?.]\\/.test(p)) p = p.slice(4);
    if (/^[a-z]:$/i.test(p)) p += "\\";
    else if (/^[a-z]:[^\\]/i.test(p)) p = `${cwd}\\${p.slice(2)}`;
    else if (/^\\(?!\\)/.test(p)) p = `C:${p}`;
    else if (!/^[a-z]:|^\\\\/i.test(p)) p = `${cwd}\\${p}`;
    return this.pc.normalize(p);
  }
  file(path) { return this.pc.lookup(path); }
  isFolder(path) { return this.pc.isDirectory(path) || KNOWN_FOLDERS.test(this.pc.normalize(path).toLowerCase()); }
  exists(path) { if (this.selfGone && this.pc.normalize(path).toLowerCase() === this.pc.program.toLowerCase()) return false; return Boolean(this.pc.lookup(path)) || this.isFolder(path) || SYSTEM_FILE.test(this.pc.normalize(path)); }
  read(path) {
    const file = this.pc.lookup(path);
    if (!file) { this.pc.log("probe", "Looked for a file that does not exist", this.pc.normalize(path)); return null; }
    if (file.decoy && file.data.length >= 24 && this.sizes.size < 2000) this.sizes.set(file.data.length, file.decoy.marker);
    if (this.pc.normalize(path).toLowerCase() !== this.pc.program.toLowerCase()) this.pc.open(file);
    return file.data;
  }
  write(path, data) {
    this.spend(data.length);
    const full = this.pc.normalize(path);
    if (RUNS.test(full) || (data[0] === 0x4d && data[1] === 0x5a)) this.made.add(full.toLowerCase());
    this.pc.write(full, data);
  }
  append(path, data) {
    const before = this.pc.lookup(path);
    if (!before) return this.write(path, data);
    this.spend(data.length);
    const spare = before.spare?.buffer === before.data.buffer && before.spare.length - before.data.length >= data.length ? before.spare : new Uint8Array(Math.max(1024, (before.data.length + data.length) * 2));
    if (spare !== before.spare) spare.set(before.data);
    spare.set(data, before.data.length);
    const all = spare.subarray(0, before.data.length + data.length);
    const decoy = before.decoy;
    if (before.spare && before.data.length > 65536) before.data = all; else this.write(path, all);
    const after = this.pc.lookup(path);
    after.spare = spare;
    if (decoy) after.decoy = decoy;
  }
  remove(path) {
    if (this.pc.normalize(path).toLowerCase() === this.pc.program.toLowerCase()) { this.pc.log("evasion", "Tried to delete itself to hide its traces", this.pc.program, 1); this.selfGone = true; return true; }
    return this.pc.remove(path);
  }
  copy(from, to) {
    const source = this.pc.lookup(from), target = this.pc.normalize(to), tool = source?.tool ?? (SYSTEM_FILE.test(this.pc.normalize(from)) ? baseName(from).toLowerCase().replace(/\.exe$/, "") : null);
    if (!source && !tool) return false;
    if (tool) { this.pc.write(target, source?.data ?? utf8("MZ")); this.pc.files.get(target.toLowerCase()).tool = tool; return true; }
    if (source.path.toLowerCase() === this.pc.program.toLowerCase()) { this.write(target, source.data); return true; }
    if (source.path.toLowerCase() === target.toLowerCase()) return true;
    if (this.made.has(source.path.toLowerCase())) this.made.add(target.toLowerCase());
    if (this.pc.fetched.has(baseName(source.path).toLowerCase())) this.pc.fetched.add(baseName(target).toLowerCase());
    if (source.decoy) this.read(from);
    return this.pc.copy(from, target);
  }
  entries(folder, quiet = false) {
    const root = this.pc.normalize(folder).replace(/\\$/, ""), start = `${root.toLowerCase()}\\`, found = new Map();
    this.check();
    for (const [key, file] of this.pc.files) {
      if (!key.startsWith(start)) continue;
      const rest = file.path.slice(start.length), cut = rest.indexOf("\\"), name = cut < 0 ? rest : rest.slice(0, cut);
      if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, path: `${root}\\${name}`, directory: cut >= 0, size: cut < 0 ? file.data.length : 0, file: cut < 0 ? file : null });
    }
    for (const key of [...this.pc.directories, ...(root.toLowerCase() === HOME.toLowerCase() ? ["Desktop", "Documents", "Downloads", "Pictures", "AppData"].map((n) => `${start}${n}`) : [])]) {
      if (!key.toLowerCase().startsWith(start)) continue;
      const name = key.slice(start.length).split("\\")[0];
      if (name && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, path: `${root}\\${name}`, directory: true, size: 0, file: null });
    }
    if (!quiet) this.pc.log("file", "Listed a folder", root);
    return [...found.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
  }
  walk(folder, visit, depth = 0) {
    for (const entry of this.entries(folder, depth > 0)) { this.tick(); visit(entry); if (entry.directory && depth < 30) this.walk(entry.path, visit, depth + 1); }
  }

  request(method, address, body = "") {
    const pc = this.pc;
    let url = String(address).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `http://${url}`;
    this.fromPage(url);
    if (PAGES.test(url)) this.page = url;
    const verb = String(method || "GET").toUpperCase(), data = typeof body === "string" ? utf8(body) : body, known = pc.replies?.get(url);
    if (verb === "GET" && !data.length && /^https?:/i.test(url) && pc.asked.length < 100 && !pc.asked.includes(url)) pc.asked.push(url);
    pc.send(`${verb} ${url}`, data);
    if (this.secrets && data.length) { const plain = latin1(data), all = plain + this.hider.reveal(plain); for (const [value, label] of this.secrets) if (all.includes(value)) { pc.leaks.push({ label, destination: `${verb} ${url}` }); pc.log("leak", `Tried to send ${label}`, `${verb} ${url}`, 4); } }
    if (known !== undefined) { this.last = url; return typeof known === "string" ? utf8(known) : known; }
    const answer = JSON_ANSWERS.find(([mask]) => mask.test(url));
    if (answer) return utf8(answer[1]);
    const trusted = pc.trusts(url);
    if (trusted && (isSetup(url) || /\.(?:ps[dm]?1|bat|cmd|sh|vbs)(?:[?#]|$)/i.test(url))) return utf8("'installed'");
    if (!trusted) this.last = url; else if (/\.(?:msi|msix|msixbundle|appx|msu|cab)(?:[?#]|$)/i.test(url)) return fileFrom(url);
    return contentFor(pc, url, data);
  }
  fromPage(address) {
    if (!this.page || !(address.includes(REPLY) || [...this.guesses ?? []].some((g) => address.includes(g)))) return;
    const site = (u) => /^\w+:\/\/([^/:]+)/.exec(u)?.[1].split(".").slice(-2).join(".");
    if (site(address) !== site(this.page)) this.pc.log("hidden-server", "Took the address of its server from a public page", `It reads ${this.page} to find out where its server is. That way the server can change at any time.`, 3);
  }
  isAddress(text, start) { return Boolean(this.page && typeof text === "string" && text.includes(REPLY) && /^https?(?::|$)/i.test(start)); }
  missed(pattern, text) {
    if (!this.page || !text.includes(REPLY) || (this.guesses ??= new Set()).size > 20) return null;
    const made = sample(pattern.tree);
    if (made.length < 6 || !/[a-z0-9]\.[a-z]{2,}\/|https?:/i.test(made)) return null;
    if (!this.guesses.has(made)) { this.guesses.add(made); this.info("Looked for another address on the page, so we gave it one", made); }
    return made;
  }
  download(url, path, method = "GET", body = "") {
    const full = this.pc.normalize(path);
    let data = this.request(method, url, body);
    if (this.page && url.includes(REPLY) && /\.(?:exe|dll|scr)$/i.test(full) && decodeText(data) === REPLY) data = fileFrom(full);
    this.pc.write(full, data);
    if (!this.pc.trusts(url)) this.pc.fetched.add(baseName(full).toLowerCase()); else this.trusted.add(full.toLowerCase());
    return data;
  }

  asks(answer) { if ((this.questions = (this.questions ?? 0) + 1) > 60) { this.pc.log("info", "Kept asking the person at the PC", "It shows a menu or a question, and nobody answers in the fake PC."); throw new Halt("asking", "still asking"); } return answer; }
  masked(code) {
    const text = code.trim();
    if (!this.last || text.length > 80 || text.includes(REPLY)) return false;
    if (!/isthisarat.{0,3}reply|ylper.{0,3}tarasihtsi|vfguvfneng.{0,3}ercyl/i.test(text) && !(this.scrambled && [11, 15, 20].includes(text.length) && !/^[\w\s$'"().;-]+$/.test(text))) return false;
    return this.ran(REPLY);
  }
  ran(code) {
    if (code.includes(REPLY)) {
      if (this.last && !this.pc.loads.includes(this.last)) this.pc.loads.push(this.last);
      this.pc.log("remote-code", "Ran code that it received from the internet", `The real code comes from ${this.last ?? "a server"}. What it does can change at any time, so check that address or file too.`, 3);
      return true;
    }
    if (code.length <= 20) return false;
    const flat = squeeze(code), origin = [...(this.pc.replies ?? [])].find(([, held]) => squeeze(typeof held === "string" ? held : decodeText(held)).includes(flat.slice(0, 400)))?.[0];
    if (origin) this.pc.log("remote-code", "Ran code that it received from the internet", `It comes from ${origin}. We downloaded that code and ran it here too.`, 3);
    const kept = !origin && this.pc.events.some((e) => e.kind === "startup") && this.pc.events.find((e) => e.kind === "write" && LOOKS_HARMLESS.test(e.detail) && squeeze(decodeText(this.pc.files.get(this.pc.normalize(e.detail).toLowerCase())?.data ?? "")) === flat);
    if (kept) this.pc.log("chain", "Keeps code in a file that does not look like a program, and runs it again and again", kept.detail, 2);
    if (!origin && !this.own.includes(flat.slice(0, 2000)) && !this.plain(code)) this.pc.log("hidden-code", "Unpacked hidden code and ran it", code, 1);
    this.show(code);
    return false;
  }
  show(text) { if (this.shown < 8000000) { this.shown += text.length; for (const word of wordsOf(text.replace(/[\^`]/g, ""))) this.words.add(word); } }
  plain(code) {
    if (!this.world) { this.world = new Set(); for (const [, value] of this.env.list()) for (const word of wordsOf(value)) this.world.add(word); for (const path of this.pc.neighbours ?? []) { const file = this.pc.files.get(path); if (file && SOURCE.test(path) && file.data.length < 2000000) this.show(decodeText(file.data)); } }
    const known = (word) => this.words.has(word) || this.world.has(word), words = [...new Set(wordsOf(code.slice(0, 400000)))], strange = words.filter((word) => !known(word));
    if (!words.length) return false;
    for (const [, host] of code.matchAll(/https?:\/\/([\w.-]+)/gi)) if (wordsOf(host).some((word) => !known(word))) return false;
    return strange.length <= words.length * 0.15;
  }
  assembly(bytes, how, engine = null) {
    const text = latin1(bytes.subarray(0, 4096));
    if (text.includes(REPLY)) return this.ran(text);
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
      const made = engine && this.pc.hostDotNet?.(this, engine).load(bytes, how);
      if (made) return made;
      this.pc.log("remote-code", "Unpacked a hidden program and started it in memory", how, 3);
      this.cannot("It starts a hidden .NET program, and the fake PC can't run that part.");
      return true;
    }
    return false;
  }

  note(line) { this.skip = line; try { this.pc.run(line, Math.min(this.depth + 1, 4)); } finally { this.skip = null; } }
  outside(command, depth = 0) {
    if (command === this.skip) { this.skip = null; return; }
    if (depth > 3 || !this.start) return;
    if (!this.running) { this.deadline = performance.now() + 3000; this.room = ROOM; }
    const proc = this.proc(), { given } = this;
    this.answer = null;
    if (given) { proc.cwd = given.cwd || proc.cwd; for (const [name, value] of Object.entries(given.variables)) proc.env.set(name, value); }
    try { this.answer = this.start(command, proc, given?.input); if (command.includes(REPLY)) this.answer = { out: ORDERED, code: 0 }; return this.answer; } catch (error) { if (!(error instanceof Halt)) this.problems.push(String(error?.message ?? error)); }
  }
  nest(work, fallback) {
    if (this.depth >= MAX_DEPTH) { this.info("Stopped a program that keeps starting itself", ""); return fallback; }
    this.depth++;
    try { return work(); } finally { this.depth--; }
  }
  begin(source) {
    const main = !this.running;
    if (main) { this.running = true; this.own += squeeze(source); this.show(source); }
    return main;
  }
}

const SYSTEM_FILE = /^c:\\windows\\(?:explorer|regedit|notepad|system32\\(?:cmd|powershell|wscript|cscript|mshta|reg|schtasks|curl|certutil|rundll32|regsvr32|tasklist|taskkill|where|find|findstr|net|sc|netsh|ping|timeout|whoami|systeminfo|ipconfig|bitsadmin|wbem\\wmic|xcopy|robocopy|attrib|msiexec|windowspowershell\\v1\.0\\powershell|config\\system|drivers\\etc\\hosts|svchost|conhost|calc|tar|shutdown|cacls|icacls|takeown|fsutil))(?:\.exe)?$/i;

export function openScript(source, pc, { milliseconds = TIME } = {}) {
  const bytes = source instanceof Uint8Array ? source : null, text = bytes ? decodeText(bytes) : String(source);
  pc.session ??= new Session(pc, milliseconds);
  const key = pc.program.toLowerCase();
  if (!pc.files.has(key)) pc.files.set(key, { path: pc.program, data: bytes ?? utf8(text) });
  return { session: pc.session, text };
}

export async function finish(session, work) {
  let ended = "finished", error = null;
  try { const result = work(); if (result?.error) { ended = "crash"; error = result.error; } } catch (problem) {
    if (!(problem instanceof Halt) || !/^(?:waiting|asking)$/.test(problem.reason)) { ended = problem instanceof Halt && problem.reason === "time" ? "time" : "crash";
    error = String(problem?.message ?? problem); }
  }
  while (session.later.length && performance.now() < session.deadline) {
    try { await session.later.shift()(); } catch (problem) { if (problem instanceof Halt && !/^(?:waiting|asking)$/.test(problem.reason)) { if (problem.reason === "time") ended = "time"; break; } }
  }
  if (ended === "finished" && session.blind) { ended = "crash"; error = session.blind; }
  return { ended, error, ...(ended === "crash" ? { progress: { early: true, stoppedAt: error } } : {}) };
}

export const decodeEncoded = (text) => (text.includes("#@~^") ? decodeCommands("script", text).layers.filter((l) => l.method === "encoded script").map((l) => l.text).join("\n") || text : text);
