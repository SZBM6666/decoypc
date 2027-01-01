import { inflate, toLatin1, toUtf8 } from "../bytes.js";
import { readManifest } from "../formats/android.js";
import { openPackage, readSigner } from "../formats/android-package.js";
import { parseXml, ResourceTable, childrenOf } from "../formats/android-resources.js";
import { describeJar } from "../formats/java.js";
import { isInstaller, openOle } from "../formats/ole.js";
import { isTar, readTar } from "../formats/package.js";
import { parseShortcut } from "../formats/shortcut.js";

const MAX_LISTED = 200;
const SMALL = 8 * 1024 * 1024;
const PDF_TEXT = 60 * 1024 * 1024;
const WINDOWS_EPOCH = 11644473600;
const iso = (milliseconds) => (Number.isFinite(milliseconds) && Math.abs(milliseconds) < 8.64e15 ? new Date(milliseconds).toISOString() : null);
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const fileTime = (view, at) => { const ticks = view.getBigUint64(at, true); return ticks ? iso((Number(ticks / 10000n) / 1000 - WINDOWS_EPOCH) * 1000) : null; };

function zipTimes(archive) {
  const { bytes, view } = archive;
  let [first, last] = [null, null];
  for (let at = archive.directory, i = 0; i < archive.entries.size && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; i++) {
    const [time, day] = [view.getUint16(at + 12, true), view.getUint16(at + 14, true)];
    const pad = (value) => String(value).padStart(2, "0");
    const text = `${1980 + (day >> 9)}-${pad((day >> 5) & 15)}-${pad(day & 31)} ${pad(time >> 11)}:${pad((time >> 5) & 63)}:${pad((time & 31) * 2)}`;
    if ((day >> 5) & 15) { if (!first || text < first) first = text; if (!last || text > last) last = text; }
    at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return { oldest: first, newest: last };
}

function listing(files) {
  const byExtension = {};
  for (const { name } of files) { const kind = name.match(/\.([a-z0-9]{1,10})$/i)?.[1].toLowerCase() ?? "other"; byExtension[kind] = (byExtension[kind] ?? 0) + 1; }
  return { files: files.length, unpackedSize: files.reduce((sum, { size }) => sum + size, 0), byExtension: Object.fromEntries(Object.entries(byExtension).sort((a, b) => b[1] - a[1]).slice(0, 30)), names: files.slice(0, MAX_LISTED).map(({ name, size }) => ({ name, size })) };
}

export function zipDetails(archive) {
  const entries = [...archive.entries.values()].filter(({ name }) => !name.endsWith("/"));
  return { ...listing(entries), ...zipTimes(archive), encrypted: entries.some(({ flags }) => flags & 1), damaged: archive.damaged };
}

function cabDetails(bytes) {
  const view = viewOf(bytes);
  const files = [];
  for (let i = 0, at = view.getUint32(16, true); i < view.getUint16(28, true) && at + 17 <= bytes.length; i++) {
    const end = bytes.indexOf(0, at + 16);
    if (end < 0) break;
    const label = view.getUint16(at + 14, true) & 0x80 ? "utf-8" : "windows-1252";
    files.push({ name: new TextDecoder(label).decode(bytes.subarray(at + 16, Math.min(end, at + 272))), size: view.getUint32(at, true) });
    at = end + 1;
  }
  return listing(files);
}

export async function archiveDetails(bytes, kind) {
  if (kind === "zip") { const archive = openPackage(bytes); return archive && zipDetails(archive); }
  if (kind === "tar" || isTar(bytes)) return { ...listing(readTar(bytes).files.map((file) => ({ name: file.name, size: file.bytes?.length ?? 0 }))), encrypted: false };
  if (kind === "gzip") {
    const view = viewOf(bytes);
    const flags = bytes[3];
    let at = 10;
    if (flags & 4) at += 2 + view.getUint16(at, true);
    const end = flags & 8 ? bytes.indexOf(0, at) : -1;
    return { originalName: end > 0 ? toLatin1(bytes.subarray(at, Math.min(end, at + 260))) : null, modified: view.getUint32(4, true) ? iso(view.getUint32(4, true) * 1000) : null, unpackedSize: view.getUint32(bytes.length - 4, true) };
  }
  if (kind === "archive" && toLatin1(bytes.subarray(0, 4)) === "MSCF") return cabDetails(bytes);
  return { listed: false };
}

export async function apkDetails(archive) {
  const tree = parseXml(await archive.read("AndroidManifest.xml", SMALL) ?? new Uint8Array());
  const tableBytes = await archive.read("resources.arsc", 32 * 1024 * 1024);
  let table = null;
  try { table = tableBytes && new ResourceTable(tableBytes); } catch {}
  const manifest = readManifest(tree, table);
  if (!manifest) return null;
  const root = childrenOf(tree.root, "manifest")[0];
  const sdk = childrenOf(root, "uses-sdk")[0];
  const text = (value) => (value === undefined || value === null ? null : String((table ? table.text(value) : "") || value));
  const ofKind = (pattern) => manifest.components.filter(({ kind }) => pattern.test(kind)).map(({ name }) => name).slice(0, MAX_LISTED);
  return {
    packageName: manifest.packageName, label: manifest.label, versionName: text(root.attributes.get("versionName")), versionCode: text(root.attributes.get("versionCode")),
    minimumSdk: text(sdk?.attributes.get("minSdkVersion")), targetSdk: text(sdk?.attributes.get("targetSdkVersion")), mainActivity: manifest.launcher?.name ?? null,
    permissions: [...manifest.permissions], activities: ofKind(/^activity/), services: ofKind(/^service$/), receivers: ofKind(/^receiver$/), providers: ofKind(/^provider$/),
    nativeCode: [...new Set(archive.names().map((name) => name.match(/^lib\/([^/]+)\//)?.[1]).filter(Boolean))], signer: await readSigner(archive),
  };
}

export async function jarDetails(archive) {
  const manifestBytes = await archive.read("META-INF/MANIFEST.MF", 1024 * 1024);
  const lines = manifestBytes ? toUtf8(manifestBytes).replace(/\r?\n /g, "").split(/\r?\n\r?\n/)[0].split(/\r?\n/) : [];
  const manifest = Object.fromEntries(lines.map((line) => line.match(/^([\w-]{1,70}): ?(.*)$/)).filter(Boolean).slice(0, 60).map(([, key, value]) => [key, value.slice(0, 500)]));
  const names = archive.names();
  const about = ["fabric.mod.json", "quilt.mod.json", "META-INF/mods.toml", "META-INF/neoforge.mods.toml", "mcmod.info", "plugin.yml", "paper-plugin.yml", "bungee.yml", "velocity-plugin.json"].filter((name) => names.includes(name));
  const files = await Promise.all(about.map(async (name) => ({ name, bytes: await archive.read(name, 1024 * 1024) })));
  const firstClass = names.find((name) => name.endsWith(".class") && !name.startsWith("META-INF/"));
  const head = firstClass ? await archive.start(firstClass, 8) : [];
  const major = head.length >= 8 ? head[6] * 256 + head[7] : 0;
  return { kind: describeJar(files), mainClass: manifest["Main-Class"] ?? null, classes: names.filter((name) => name.endsWith(".class")).length, javaVersion: major >= 49 ? major - 44 : null, signed: names.some((name) => /^META-INF\/[^/]+\.(?:RSA|DSA|EC)$/i.test(name)), manifest };
}

const plainXml = (text) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();

export async function officeDetails(archive) {
  const read = async (name) => { const data = archive.has(name) ? await archive.read(name, SMALL) : null; return data ? toUtf8(data) : ""; };
  const [core, app, types] = [await read("docProps/core.xml"), await read("docProps/app.xml"), await read("[Content_Types].xml")];
  const field = (text, tag) => { const value = text.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([^<]{0,1000})<`))?.[1]; return value ? plainXml(value) : null; };
  const names = archive.names();
  return {
    program: field(app, "Application"), programVersion: field(app, "AppVersion"), title: field(core, "title"), author: field(core, "creator"), lastEditor: field(core, "lastModifiedBy"), company: field(app, "Company"),
    created: field(core, "created"), modified: field(core, "modified"), pages: Number(field(app, "Pages")) || null, words: Number(field(app, "Words")) || null, template: field(app, "Template"),
    macros: names.some((name) => /vbaProject\.bin$/i.test(name)) || /macroEnabled/i.test(types), embeddedFiles: names.filter((name) => /\/(?:embeddings|activeX)\//i.test(name)).slice(0, MAX_LISTED),
  };
}

const SUMMARY = { 2: "title", 3: "subject", 4: "author", 5: "keywords", 6: "comments", 7: "template", 8: "lastEditor", 9: "revision", 12: "created", 13: "modified", 14: "pages", 15: "words", 18: "program" };

function readSummary(bytes) {
  const view = viewOf(bytes);
  const start = view.getUint32(44, true);
  const found = {};
  const places = Array.from({ length: Math.min(view.getUint32(start + 4, true), 100) }, (_, i) => [view.getUint32(start + 8 + i * 8, true), start + view.getUint32(start + 12 + i * 8, true)]);
  const codePageAt = places.find(([id]) => id === 1)?.[1];
  const codePage = codePageAt ? view.getUint16(codePageAt + 4, true) : 1252;
  const label = codePage === 65001 ? "utf-8" : codePage >= 1250 && codePage <= 1258 ? `windows-${codePage}` : codePage === 932 ? "shift_jis" : codePage === 936 ? "gbk" : "windows-1252";
  for (const [id, at] of places) {
    if (!SUMMARY[id] || at + 8 > bytes.length) continue;
    const type = view.getUint32(at, true);
    if (type === 30) found[SUMMARY[id]] = new TextDecoder(label).decode(bytes.subarray(at + 8, at + 8 + Math.min(view.getUint32(at + 4, true), 2000))).replace(/\0[^]*$/, "").trim() || null;
    else if (type === 64) found[SUMMARY[id]] = fileTime(view, at + 4);
    else if (type === 3) found[SUMMARY[id]] = view.getInt32(at + 4, true);
  }
  return found;
}

export function oleDetails(bytes) {
  const ole = openOle(bytes);
  if (!ole) return null;
  const summary = ole.streams.find(({ path }) => path === "\x05SummaryInformation");
  let facts = {};
  try { if (summary) facts = readSummary(ole.read(summary)); } catch {}
  const has = (pattern) => ole.streams.some(({ path }) => pattern.test(path));
  const kind = isInstaller(ole) ? "Windows installer (MSI)" : has(/^WordDocument$/) ? "Word document" : has(/^(?:Workbook|Book)$/) ? "Excel workbook" : has(/^PowerPoint Document$/) ? "PowerPoint presentation" : has(/^__properties_version1/) ? "Outlook message" : "Compound file";
  if (kind.startsWith("Windows installer")) {
    delete facts.pages;
    delete facts.words;
    return { kind, macros: false, ...facts, streams: [] };
  }
  return { kind, macros: has(/(?:^|\/)(?:_VBA_PROJECT|VBA\/dir)$/i), ...facts, streams: ole.streams.slice(0, MAX_LISTED).map(({ path, size }) => ({ name: path.replace(/[^\x20-\x7e]/g, "?"), size })) };
}

const PLAIN = new Map(Array.from({ length: 32 }, (_, i) => [toLatin1(Uint8Array.of(128 + i)), 128 + i]));
const byteOf = (letter) => PLAIN.get(letter) ?? letter.charCodeAt(0);

function pdfText(text, at) {
  if (text[at] === "<") {
    const bytes = Uint8Array.from(text.slice(at + 1, text.indexOf(">", at)).replace(/\s/g, "").match(/../g) ?? [], (pair) => parseInt(pair, 16));
    return bytes[0] === 0xfe && bytes[1] === 0xff ? new TextDecoder("utf-16be").decode(bytes) : toLatin1(bytes);
  }
  let value = "";
  let depth = 0;
  for (let i = at + 1; i < text.length && value.length < 2000; i++) {
    const letter = text[i];
    if (letter === "\\") {
      const octal = text.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0];
      value += octal ? String.fromCharCode(parseInt(octal, 8) & 255) : { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[text[i + 1]] ?? text[i + 1] ?? "";
      i += octal ? octal.length : 1;
    } else if (letter === ")" && depth-- === 0) break;
    else { if (letter === "(") depth++; value += letter; }
  }
  return value.startsWith("\xfe\xff") ? new TextDecoder("utf-16be").decode(Uint8Array.from(value.slice(2), byteOf)) : value;
}

export async function pdfDetails(bytes) {
  const text = toLatin1(bytes.subarray(0, PDF_TEXT));
  const pieces = [text];
  const start = /\/ObjStm\b/g;
  let room = 16 * 1024 * 1024;
  for (let count = 0; count < 400 && room > 0 && start.exec(text); count++) {
    const from = text.indexOf("stream", start.lastIndex);
    if (from < 0 || from - start.lastIndex > 400) continue;
    const data = bytes.subarray(from + (text[from + 6] === "\r" ? 8 : 7), text.indexOf("endstream", from + 6));
    try { const out = await inflate(data.at(-1) === 10 ? data.subarray(0, data.at(-2) === 13 ? -2 : -1) : data, "deflate", room); room -= out.length; pieces.push(toLatin1(out)); } catch {}
  }
  const count = (pattern) => pieces.reduce((sum, piece) => { let hits = 0; pattern.lastIndex = 0; while (pattern.exec(piece)) hits++; return sum + hits; }, 0);
  const field = (name) => {
    for (const piece of pieces) {
      const hit = new RegExp(`/${name}\\s{0,4}(?=[(<](?!<))`).exec(piece);
      if (hit) return pdfText(piece, hit.index + hit[0].length).replace(/\0/g, "").trim() || null;
    }
    return null;
  };
  const when = (value) => { const m = value?.match(/^D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?/); return m ? `${m[1]}-${m[2] ?? "01"}-${m[3] ?? "01"} ${m[4] ?? "00"}:${m[5] ?? "00"}:${m[6] ?? "00"}` : value ?? null; };
  const encrypted = /\/Encrypt\b/.test(text);
  const hidden = (value) => (encrypted ? null : value);
  return {
    version: text.slice(0, 1024).match(/%PDF-(\d\.\d)/)?.[1] ?? null, pages: count(/\/Type\s{0,4}\/Page(?![\w])/g) || null, encrypted,
    title: hidden(field("Title")), author: hidden(field("Author")), creator: hidden(field("Creator")), producer: hidden(field("Producer")), created: hidden(when(field("CreationDate"))), modified: hidden(when(field("ModDate"))),
    links: count(/\/URI\s{0,4}[(<]/g), scripts: count(/\/(?:JavaScript|JS)\b/g), attachments: count(/\/EmbeddedFile\b/g), forms: count(/\/AcroForm\b/g), startsActions: count(/\/OpenAction\b|\/AA\s{0,4}<</g), launches: count(/\/Launch\b/g),
  };
}

export function shortcutDetails(bytes) {
  const link = parseShortcut(bytes);
  if (!link) return null;
  const view = viewOf(bytes);
  let machine = null;
  for (let at = 76; at + 96 <= bytes.length; at++) {
    if (view.getUint32(at, true) !== 0x60 || view.getUint32(at + 4, true) !== 0xa0000003) continue;
    machine = toLatin1(bytes.subarray(at + 16, at + 32)).replace(/\0[^]*$/, "") || null;
    break;
  }
  return {
    target: link.target, arguments: link.arguments, workingFolder: link.workingFolder, description: link.name, relativePath: link.relativePath, icon: link.icon, window: { 1: "normal", 3: "maximized", 7: "minimized" }[link.window] ?? String(link.window),
    targetCreated: fileTime(view, 28), targetAccessed: fileTime(view, 36), targetModified: fileTime(view, 44), targetSize: view.getUint32(52, true), madeOnComputer: machine, extraData: link.appended?.length ?? 0,
  };
}
