import { unzip } from "./archive.js";
import { indexOf, toLatin1, toUtf8 } from "./bytes.js";

const MAX_FILES = 20000;
const MAX_ROOM = 400 * 1024 * 1024;
const LARGE_FILE = 256 * 1024 * 1024;
const MAX_TRIES = 220;
const TRY_TIME = 12000;

export const COMMON_PASSWORDS = ["infected", "malware", "1234", "123", "password", "12345", "123456", "virus", "1337", "0000", "1111", "2024", "2025", "2026", "2027", "pass", "admin", "qwerty", "infected123", "4321", "github", "free", "setup", "crack", "cheat", "test"];

const starts = (bytes, at, ...signature) => signature.every((value, i) => bytes[at + i] === value);
const textAt = (bytes, at, size) => toLatin1(bytes.subarray(at, at + size));

const TYPES = [
  ["RAR archive", (b) => starts(b, 0, 0x52, 0x61, 0x72, 0x21, 0x1a, 7) || starts(b, 0, 0x52, 0x61, 0x72, 0x21)],
  ["7z archive", (b) => starts(b, 0, 0x37, 0x7a, 0xbc, 0xaf)],
  ["CAB archive", (b) => starts(b, 0, 0x4d, 0x53, 0x43, 0x46, 0, 0, 0, 0)],
  ["XZ archive", (b) => starts(b, 0, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0)],
  ["BZIP2 archive", (b) => starts(b, 0, 0x42, 0x5a, 0x68) && starts(b, 4, 0x31, 0x41, 0x59, 0x26, 0x53, 0x59)],
  ["Zstandard archive", (b) => starts(b, 0, 0x28, 0xb5, 0x2f, 0xfd)],
  ["LZH archive", (b) => /^-l(?:h[0-7d]|z[s45])-$/.test(textAt(b, 2, 5))],
  ["ARJ archive", (b) => starts(b, 0, 0x60, 0xea) && b[2] + b[3] * 256 <= 2600 && b[10] === 2],
  ["WIM archive", (b) => textAt(b, 0, 8) === "MSWIM\0\0\0"],
  ["Virtual disk", (b) => textAt(b, 0, 8) === "vhdxfile" || textAt(b, 0, 8) === "conectix" || b.length > 512 && textAt(b, b.length - 512, 8) === "conectix"],
  ["Windows help file", (b) => textAt(b, 0, 4) === "ITSF"],
  ["Debian package", (b) => textAt(b, 0, 21) === "!<arch>\ndebian-binary"],
  ["RPM package", (b) => starts(b, 0, 0xed, 0xab, 0xee, 0xdb)],
  ["macOS disk image", (b) => b.length > 512 && textAt(b, b.length - 512, 4) === "koly"],
  ["ACE archive", (b) => textAt(b, 7, 7) === "**ACE**"],
  ["Electron app package", (b) => isAsar(b)],
];
const SINGLE_FILE = new Set(["XZ archive", "BZIP2 archive", "Zstandard archive"]);

export const archiveType = (bytes) => TYPES.find(([, test]) => test(bytes))?.[0] ?? null;
export const isPacked = (type) => type === "ZIP archive" || TYPES.some(([name]) => name === type);

const isAsar = (bytes) => bytes.length > 32 && starts(bytes, 0, 4, 0, 0, 0) && textAt(bytes, 16, 9) === '{"files":';

export function readAsar(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = 8 + view.getUint32(4, true);
  const files = [];
  const result = { files, skipped: 0, damaged: false };
  let header;
  try { header = JSON.parse(toUtf8(bytes.subarray(16, 16 + view.getUint32(12, true)))); } catch { return { ...result, damaged: true }; }
  const walk = (folder, prefix, depth) => {
    for (const [name, entry] of Object.entries(folder ?? {})) {
      if (entry?.files && depth < 64) walk(entry.files, `${prefix}${name}/`, depth + 1);
      else if (entry?.offset !== undefined && !entry.unpacked) {
        const at = start + Number(entry.offset);
        if (files.length >= MAX_FILES || !(at >= start) || at + entry.size > bytes.length) result.skipped++;
        else files.push({ name: prefix + name, bytes: bytes.subarray(at, at + entry.size) });
      }
    }
  };
  walk(header.files, "", 0);
  return result;
}

const PASSWORD_WORD = "pass(?:word|wort|wd|code|phrase|e)?|pas+w(?:or)?d|pswr?d|pwd|psw|pw|parol[ae]?|парол[ья]|jelsz[oó]|contrase[nñ]a|clave|senha|mot de passe|mdp|has[lł]o|heslo|[sş]ifre|wachtwoord|l[oö]senord|密码|密碼|パスワード|비밀번호";
const AFTER_WORD = new RegExp(`(?:^|[^\\p{L}])(?:${PASSWORD_WORD})(?![\\p{L}])(?:\\s+(?:is|ist|es|to|for|for the|of the|zip|rar|7z|archive|file|to open|a|az))*\\s*[:=\\-–—>»|]*\\s*["'“„«\`(\\[<]*([^\\s"'”“»\`)\\]>]{1,64})`, "giu");
const TEXT_NAME = /(?:\.(?:txt|md|nfo|diz|url|html?|ini|log|rtf|me)|(?:^|[\\/])[^.\\/]+)$/i;
const IS_PASSWORD_NAME = new RegExp(`(?:${PASSWORD_WORD})`, "iu");

const baseName = (path) => path.split(" > ").pop().split(/[\\/]/).pop();
const withoutExtension = (name) => name.replace(/(?:\.part\d+)?\.[a-z0-9]{1,5}$/i, "");

function fromName(name) {
  const plain = withoutExtension(baseName(name));
  const spaced = plain.replace(/[_+.]+/g, " ");
  const found = [];
  for (const text of [plain, spaced]) for (const match of text.matchAll(AFTER_WORD)) found.push(match[1]);
  for (const match of plain.matchAll(/[[({]([^\])}]{2,40})[\])}]/g)) found.push(match[1].trim());
  for (const match of plain.matchAll(/(?<!\d)\d{3,8}(?!\d)/g)) found.push(match[0]);
  return found;
}

function fromText(text) {
  const found = [];
  for (const match of text.slice(0, 200000).matchAll(AFTER_WORD)) {
    found.push(match[1], match[1].replace(/[.,;!]+$/, ""));
    if (found.length > 60) break;
  }
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length <= 8) for (const line of lines) if (line.length <= 48) found.push(line, line.split(/\s+/).pop());
  return found;
}

const readText = (bytes) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  return toUtf8(bytes).replace(/^\ufeff/, "");
};

export function collectPasswords(name, { given = [], found = [], files = [], comments = [] } = {}) {
  const near = files.filter((file) => file.name !== baseName(name));
  const notes = near.filter((file) => file.bytes && file.bytes.length <= 65536 && TEXT_NAME.test(file.name)).slice(0, 60);
  const named = near.filter((file) => IS_PASSWORD_NAME.test(baseName(file.name))).slice(0, 40);
  const plain = withoutExtension(baseName(name));
  const all = [
    ...given, ...found, ...fromName(name),
    ...named.flatMap((file) => [...fromName(file.name), withoutExtension(baseName(file.name))]),
    ...comments.flatMap(fromText),
    ...notes.sort((a, b) => IS_PASSWORD_NAME.test(b.name) - IS_PASSWORD_NAME.test(a.name)).slice(0, 12).flatMap((file) => fromText(readText(file.bytes))),
    ...COMMON_PASSWORDS,
    plain, plain.toLowerCase(), plain.split(/[\s_-]/)[0], baseName(name),
  ];
  return [...new Set(all.filter((word) => typeof word === "string" && word.length && word.length <= 128 && !/[\0\r\n]/.test(word)))].slice(0, MAX_TRIES);
}

let engine;
async function start(options) {
  engine ??= import("../vendor/sevenzip.js");
  return (await engine).startSevenZip(options);
}

async function command(bytes, args, { list, setup } = {}) {
  const output = [];
  const errors = [];
  const zip = await start({ print: (line) => { if (output.length < 400000) output.push(line); }, printErr: (line) => { if (errors.length < 50000) errors.push(line); } });
  zip.FS.writeFile("/archive", bytes, { canOwn: true });
  if (list) zip.FS.writeFile("/list", list.join("\n") + "\n");
  setup?.(zip.FS);
  let code = 2;
  try { code = zip.callMain([args[0], "-bd", "-y", "-sccUTF-8", "-scsUTF-8", ...args.slice(1), "--", "/archive"]) ?? 2; } catch (error) { errors.push(String(error?.message ?? error)); }
  return { code, output, errors, FS: zip.FS };
}

function readListing(lines) {
  const entries = [];
  const archive = {};
  let current = archive;
  let inside = false;
  let comment = null;
  for (const line of lines) {
    if (comment) {
      if (line === "}") { current.comment = comment.join("\n"); comment = null; } else if (line !== "{") comment.push(line);
      continue;
    }
    if (line.startsWith("----------")) { inside = true; continue; }
    const match = line.match(/^([A-Z][\w ]*) = ?([\s\S]*)$/);
    if (!match) continue;
    const [, key, value] = match;
    if (inside && key === "Path") { current = { path: value }; entries.push(current); }
    if (key === "Comment") { if (value) current.comment = value; else comment = []; } else if (key === "Size") current.size = Number(value) || 0;
    else if (key === "Encrypted") current.encrypted = value === "+";
    else if (key === "Folder" && value === "+" || key === "Attributes" && /^D/.test(value)) current.folder = true;
    else if (key === "Multivolume" || key === "Volume Index") current[key] = value;
    else if (!inside && key === "Type") archive.type = value;
  }
  return { archive, entries: entries.filter((entry) => !entry.folder) };
}

const passwordOption = (password) => `-p${password ?? "-"}`;

async function findPassword(bytes, candidates, type, target, deadline) {
  const until = Math.min(deadline, performance.now() + TRY_TIME);
  for (const password of candidates) {
    if (performance.now() > until) break;
    const attempt = target
      ? await command(bytes, ["t", ...type, "-spd", "-i@/list", passwordOption(password)], { list: [target] })
      : await command(bytes, ["l", ...type, "-slt", passwordOption(password)]);
    if (attempt.code < 2) return password;
  }
  return null;
}

function limitOutput(FS, { room, deadline, cut }) {
  const { write, ftruncate } = FS;
  const kept = new Map();
  let total = 0;
  const limits = { full: false };
  FS.write = (stream, buffer, offset, length, position, canOwn) => {
    const path = stream.path ?? "";
    if (!path.startsWith("/out/")) return write.call(FS, stream, buffer, offset, length, position, canOwn);
    if (performance.now() > deadline) { limits.stopped = true; throw new Error("The time is up"); }
    const at = position ?? stream.position;
    const seen = kept.get(path) ?? 0;
    kept.set(path, Math.max(seen, at + length));
    if (at + length > LARGE_FILE || total + length > room) {
      if (at + length > LARGE_FILE) cut.add(path); else { limits.full = true; cut.add(path); }
      if (position === undefined) stream.position += length;
      return length;
    }
    total += length;
    return write.call(FS, stream, buffer, offset, length, position, false);
  };
  FS.ftruncate = (stream, size) => (size > 0 ? undefined : ftruncate.call(FS, stream, size));
  return { limits, sizes: kept };
}

function collect(FS, folder = "/out") {
  const files = [];
  const stack = [folder];
  while (stack.length) {
    const current = stack.pop();
    let names = [];
    try { names = FS.readdir(current); } catch {}
    for (const name of names) {
      if (name === "." || name === "..") continue;
      const path = `${current}/${name}`;
      const { mode } = FS.lstat(path);
      if (FS.isLink(mode)) continue;
      if (FS.isDir(mode)) stack.push(path);
      else files.push(path);
    }
  }
  return files.reverse();
}

const risk = (name) => (/\.(?:exe|scr|com|pif|msi|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|lnk|jar)$/i.test(name) ? 0 : /\.(?:dll|sys|py|pyw|pyc|lua|asar|zip|rar|7z|cab|iso|img|txt|cfg|json)$/i.test(name) ? 1 : 2);

async function openWithSevenZip(name, bytes, options) {
  const { passwords, room = MAX_ROOM, maxFiles = MAX_FILES, deadline = performance.now() + 60000, kind = null } = options;
  const type = kind ? [`-t${kind}`] : [];
  const result = { files: [], encrypted: 0, skipped: 0, damaged: false, size: 0, password: null, comment: "" };
  let listing = await command(bytes, ["l", ...type, "-slt", passwordOption(null)]);
  const headerLocked = listing.errors.some((line) => /encrypted archive|Wrong password/i.test(line));
  let password = null;
  if (listing.code >= 2 && headerLocked) {
    password = await findPassword(bytes, collectPasswords(name, passwords), type, null, deadline);
    if (password === null) return { ...result, encrypted: 1, namesHidden: true };
    listing = await command(bytes, ["l", ...type, "-slt", passwordOption(password)]);
  }
  const { archive, entries } = readListing(listing.output);
  result.comment = archive.comment ?? "";
  result.missingParts = archive.Multivolume === "+" && (listing.code >= 2 || Number(archive["Volume Index"]) > 0) || /\.(?:part0*[2-9]\d*\.rar|0\d\d|[rz]\d\d)$/i.test(name);
  if (!entries.length) return { ...result, damaged: listing.code >= 2 };

  const locked = entries.filter((entry) => entry.encrypted);
  if (locked.length && password === null) {
    const target = locked.filter((entry) => entry.size > 0).sort((a, b) => a.size - b.size)[0];
    const readable = locked.length < entries.length ? await openWithSevenZip.plain(bytes, type, entries.filter((entry) => !entry.encrypted && entry.size <= 65536 && TEXT_NAME.test(entry.path)).slice(0, 20), deadline) : [];
    const hints = { ...passwords, files: [...(passwords?.files ?? []), ...readable, ...entries.map((entry) => ({ name: entry.path }))], comments: [...(passwords?.comments ?? []), result.comment].filter(Boolean) };
    if (target) password = await findPassword(bytes, collectPasswords(name, hints), type, target.path, deadline);
  }
  result.password = password;

  const usable = entries.filter((entry) => !entry.encrypted || password !== null);
  const total = usable.reduce((sum, entry) => sum + Math.min(entry.size ?? 0, LARGE_FILE), 0);
  let list = null;
  if (total > room || usable.length > maxFiles || usable.length < entries.length) {
    let used = 0;
    const chosen = usable.map((entry) => ({ entry, order: risk(entry.path) })).sort((a, b) => a.order - b.order || (a.entry.size ?? 0) - (b.entry.size ?? 0))
      .filter(({ entry }) => (used += Math.min(entry.size ?? 0, LARGE_FILE)) <= room).slice(0, maxFiles).map(({ entry }) => entry.path);
    result.skipped += usable.length - chosen.length;
    list = [...new Set(chosen)];
  }
  if (password === null) for (const entry of locked) { result.encrypted++; result.files.push({ name: entry.path, bytes: null, size: entry.size }); }
  if (list && !list.length) return result;

  const cut = new Set();
  let output;
  const run = await command(bytes, ["x", ...type, "-aou", "-o/out", "-spd", ...(list ? ["-i@/list"] : []), passwordOption(password)], {
    list, setup: (FS) => { FS.mkdir("/out"); output = limitOutput(FS, { room, deadline, cut }); },
  });
  const failed = new Set(run.errors.map((line) => line.match(/^ERROR: (?:Data Error in encrypted file\. )?Wrong password\??\s*: ([\s\S]+)$/i)?.[1]).filter(Boolean));
  const expected = new Map(entries.map((entry) => [entry.path, entry]));
  const paths = collect(run.FS);
  for (const path of paths) {
    const inner = path.slice(5);
    if (failed.has(inner)) { result.encrypted++; result.files.push({ name: inner, bytes: null }); continue; }
    if (result.files.length >= maxFiles) { result.skipped++; continue; }
    const node = run.FS.lookupPath(path).node;
    const content = node.contents ? new Uint8Array(node.contents.buffer ?? node.contents, node.contents.byteOffset ?? 0, node.usedBytes) : new Uint8Array();
    if (!content.length && !cut.has(path) && expected.get(inner)?.size > 0) {
      if (expected.get(inner).encrypted) { result.encrypted++; result.files.push({ name: inner, bytes: null, size: expected.get(inner).size }); } else result.skipped++;
      continue;
    }
    const file = { name: inner, bytes: content };
    if (cut.has(path)) { file.fullSize = output.sizes.get(path); if (!content.length) { result.skipped++; continue; } }
    result.size += content.length;
    result.files.push(file);
  }
  if (output.limits.full || output.limits.stopped) result.skipped++;
  if (run.code >= 2 && !failed.size) result.damaged = true;
  return result;
}

openWithSevenZip.plain = async (bytes, type, entries, deadline) => {
  if (!entries.length) return [];
  const run = await command(bytes, ["x", ...type, "-aou", "-o/out", "-spd", "-i@/list", passwordOption(null)], { list: entries.map((entry) => entry.path), setup: (FS) => { FS.mkdir("/out"); limitOutput(FS, { room: 4 * 1024 * 1024, deadline, cut: new Set() }); } });
  return collect(run.FS).map((path) => ({ name: path.slice(5), bytes: run.FS.readFile(path) }));
};

const END_RECORD = [0x50, 0x4b, 5, 6];

export function zipParts(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
  let end = bytes.length;
  let comment = "";
  while (end >= 22 && parts.length < 20) {
    let at = -1;
    for (let i = end - 22; i >= Math.max(0, end - 65557); i--) if (starts(bytes, i, ...END_RECORD)) { at = i; break; }
    if (at < 0) break;
    const directory = view.getUint32(at + 12, true);
    const offset = view.getUint32(at + 16, true);
    if (directory === 0xffffffff || offset === 0xffffffff) { parts.push({ start: 0, end }); break; }
    let start = at - directory - offset;
    if (start < 0) { parts.push({ start: 0, end }); break; }
    if (start > 0 && !starts(bytes, start, 0x50, 0x4b) && starts(bytes, offset, 0x50, 0x4b, 1, 2)) start = 0;
    const size = view.getUint16(at + 20, true);
    if (size) comment += toUtf8(bytes.subarray(at + 22, Math.min(end, at + 22 + size))) + "\n";
    parts.push({ start, end });
    end = start;
  }
  return { parts: parts.reverse(), comment };
}

async function openZip(name, bytes, options) {
  const { parts, comment } = zipParts(bytes);
  const result = { files: [], encrypted: 0, skipped: 0, damaged: !parts.length, size: 0, password: null, comment, parts: 0 };
  let room = options.room ?? MAX_ROOM;
  for (const part of parts.length ? parts : [{ start: 0, end: bytes.length }]) {
    const data = part.start || part.end < bytes.length ? bytes.subarray(part.start, part.end) : bytes;
    let opened = await unzip(data, { maxFiles: options.maxFiles ?? MAX_FILES, room });
    if (opened.encrypted || opened.skipped || opened.damaged) {
      const near = opened.files.filter((file) => file.bytes);
      const passwords = { ...options.passwords, files: [...(options.passwords?.files ?? []), ...near, ...opened.files.filter((file) => !file.bytes)], comments: [...(options.passwords?.comments ?? []), comment].filter(Boolean) };
      const second = await openWithSevenZip(name, data, { ...options, room, passwords, kind: "zip" });
      const count = (list) => list.files.filter((file) => file.bytes?.length).length;
      if (count(second) > count(opened) || count(second) === count(opened) && second.files.length >= opened.files.length && !second.damaged || opened.skipped && !opened.encrypted && second.files.length && !second.damaged) opened = second;
    }
    if (opened.files.length) result.parts++;
    for (const file of opened.files) result.files.push(part === parts.at(-1) ? file : { ...file, hiddenPart: true });
    result.encrypted += opened.encrypted ?? 0;
    result.skipped += opened.skipped ?? 0;
    result.size += opened.size ?? 0;
    result.damaged ||= Boolean(opened.damaged);
    result.password ??= opened.password ?? null;
    room -= opened.size ?? 0;
  }
  return result;
}

export async function unpack(name, bytes, options = {}) {
  const type = options.type ?? (starts(bytes, 0, 0x50, 0x4b) ? "ZIP archive" : archiveType(bytes));
  let result;
  if (type === "Electron app package") result = readAsar(bytes);
  else if (type === "ACE archive") result = { files: [], unsupported: true };
  else if (type === "ZIP archive") result = await openZip(name, bytes, options);
  else result = await openWithSevenZip(name, bytes, options);
  if (SINGLE_FILE.has(type) && result.files.length === 1) {
    const inner = baseName(name).replace(/\.t(?:xz|bz2?|zst)$/i, ".tar").replace(/\.(?:xz|bz2|zst|lzma)$/i, "");
    result.files[0].name = inner === baseName(name) ? `${inner} (unpacked)` : inner;
  }
  const traversal = result.files.filter((file) => /(?:^|[\\/])\.\.[\\/]/.test(file.name)).map((file) => file.name);
  if (type === "RAR archive") traversal.push(...streamEscapes(bytes));
  return { encrypted: 0, skipped: 0, damaged: false, size: 0, password: null, comment: "", ...result, type, escapes: traversal.slice(0, 5) };
}

function streamEscapes(bytes) {
  const found = [];
  for (let at = indexOf(bytes, [0x3a, 0x2e, 0x2e, 0x5c, 0x2e, 0x2e, 0x5c]); at >= 0 && found.length < 5; at = indexOf(bytes, [0x3a, 0x2e, 0x2e, 0x5c, 0x2e, 0x2e, 0x5c], at + 7)) {
    const path = textAt(bytes, at, 260).match(/^:(?:\.\.\\){2,}[\x20-\x7e]+/)?.[0];
    if (path) found.push(path);
  }
  return found;
}

const NSIS = [0xef, 0xbe, 0xad, 0xde, 0x4e, 0x75, 0x6c, 0x6c, 0x73, 0x6f, 0x66, 0x74, 0x49, 0x6e, 0x73, 0x74];

export function attachedArchive(bytes, sections) {
  const from = sections.reduce((max, section) => Math.max(max, section.raw + section.rawSize), 0);
  if (!from || from + 32 > bytes.length) return null;
  const overlay = bytes.subarray(from);
  const installer = indexOf(overlay.subarray(0, 4 * 1024 * 1024), NSIS);
  if (installer >= 0) return { kind: "Nsis", label: "Installer made with NSIS", bytes };
  const head = overlay.subarray(0, 1024 * 1024);
  const options = [["Self-extracting RAR archive", [0x52, 0x61, 0x72, 0x21, 0x1a, 7]], ["Self-extracting 7z archive", [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]], ["Self-extracting CAB archive", [0x4d, 0x53, 0x43, 0x46, 0, 0, 0, 0]], ["Program with a ZIP archive attached", [0x50, 0x4b, 3, 4]]];
  const hit = options.map(([label, signature]) => ({ label, at: indexOf(head, signature) })).filter((option) => option.at >= 0).sort((a, b) => a.at - b.at)[0];
  return hit ? { kind: null, label: hit.label, bytes: overlay.subarray(hit.at), script: toUtf8(head.subarray(0, Math.min(hit.at, 4096))) } : null;
}

export function startedBySetup(comment = "", script = "") {
  const text = `${comment}\n${script}`;
  const found = [...text.matchAll(/^\s*(?:Setup|Presetup)\s*=\s*(.+?)\s*$/gim), ...text.matchAll(/(?:RunProgram|ExecuteFile|AutoInstall)\s*=\s*"((?:[^"\\]|\\.)+)"/gi)].map((match) => match[1]);
  return { programs: [...new Set(found)].slice(0, 5), silent: /^\s*Silent\s*=\s*[12]/im.test(comment) || /GUIMode\s*=\s*"2"|MiscFlags\s*=\s*"[^"]*4/i.test(script) };
}
