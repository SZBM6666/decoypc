import { installScripts, judgeParts, readPackage } from "./formats/parts.js";
import { entropy, extractStrings, inflate, sha256, toLatin1, toUtf8 } from "./bytes.js";
import { unzip } from "./archive.js";
import { unpackPyInstaller } from "./formats/pyinstaller.js";
import { unpackNodeProgram } from "./node-bundles.js";
import { readInstaller } from "./msi.js";
import { crackStrings, decodeInlineXor, decodeNuitka, decodeScript } from "./decoders.js";
import { isAndroid, readAndroid } from "./formats/android.js";
import { decodeCommands, decodeEncodedCommands, findRemoteCommand, inspectPasteLure, textFromBytes, withoutRemarks } from "./formats/commands.js";
import { readBundle, readDotNet } from "./formats/dotnet.js";
import { isAr, isRobloxModel, nameUnityFiles, readAr, readBuiltFile, readRobloxModel } from "./formats/holders.js";
import { extensionArchive, judgeExtension, readManifest } from "./formats/extension.js";
import { gzipBody, inflatePartial } from "./formats/inflate.js";
import { describeJar, readClasses } from "./formats/java.js";
import { judgeListedExtension, judgeListedPackage, judgeListedText } from "./engine/listed.js";
import { inspectOfficeParts, isOneNote, judgeMacros, readOneNote, readRtf, RUNNABLE } from "./formats/office.js";
import { hasOldMacros, isInstaller, openOle, readMacros, readPackages } from "./formats/ole.js";
import { judgeCarrier, isDiskImage, isTar, judgeDiskImage, judgeNodePackage, judgeAgentInstructions, judgeSetupScript, readDiskImage, readTar } from "./formats/package.js";
import { readPdf } from "./formats/pdf.js";
import { isRenpyArchive, isRenpyScript, readRenpyArchive, readRenpyScript } from "./formats/renpy.js";
import { codeInside, fetchAndRun, isPickle, judgeBlend, judgeTriggers, readPickle } from "./formats/triggers.js";
import { judgeInternetShortcut, judgeShortcut, parseShortcut } from "./formats/shortcut.js";
import { scan, scanMemory } from "./engine/index.js";
import { addOpinions, emptyOpinions, finishOpinions } from "./engine/opinions.js";
import { parsePe } from "./pe.js";
import { findMediaLoader, hasCodeInside, isMedia, textBehindPicture } from "./smuggle.js";
import { archiveType, attachedArchive, isPacked, startedBySetup, unpack } from "./unpack.js";
import { BEHAVIOURS, CHANNELS, FAMILIES, FORMAT_RULES, HIDDEN_WINDOW, INJECTION, KNOWN_FILES, KNOWN_HOSTS, REMOTE_CODE, SCRIPT_RULES, SHOWN_COMMAND, TARGETS } from "./rules.js";

export const MAX_SIZE = 200 * 1024 * 1024;
const MAX_DEPTH = 5;
const MAX_UNPACKED = 800 * 1024 * 1024;
const MAX_TIME = 120000;
const SCRIPT_NAME = /\.(?:js|mjs|cjs|ts|lua|luau|py|pyw|ps1|psm1|bat|cmd|vbs|vbe|vba|jse|wsf|hta|sh|json|html?|xhtml|svg|php|rb|txt|cfg|cs|pth)$/i;
const CODE_NAME = /\.(?:js|mjs|cjs|ts|lua|luau|py|pyw|ps1|psm1|bat|cmd|vbs|vbe|vba|jse|wsf|hta|sh|html?|xhtml|svg|php|pth)$/i;
const RUNNABLE_NAME = /\.(?:exe|scr|com|pif|bat|cmd|ps1|vbs|js|jse|hta|msi|lnk|jar)$/i;

const PAGE_NAME = /\.(?:html?|xhtml|svg|hta|php|js)$/i;
const ARCHIVES = new Set(["ZIP archive", "Java program", "Android app", "Office document", "Browser extension"]);
const JAR_MEDIA = /\.(?:png|jpe?g|gif|ogg|wav|mp3|ttf|otf|nbt|schem|schematic|mcmeta|fsh|vsh|glsl|obj|mtl|bbmodel|lang|properties|md|css)$|^(?:assets|data)\/.*\.json$/i;

const startsWith = (bytes, ...signature) => signature.every((b, i) => bytes[i] === b);

export function detectType(name, bytes) {
  if (startsWith(bytes, 0x4d, 0x5a)) return "Windows program";
  if (isAndroid(bytes)) return "Android app";
  if (startsWith(bytes, 0x50, 0x4b, 3, 4)) return /\.jar$/i.test(name) ? "Java program" : /\.apk$/i.test(name) ? "Android app" : /\.(?:doc|dot|xls|xlt|xla|ppt|pot|pps)[xmb]$/i.test(name) ? "Office document" : /\.xpi$/i.test(name) ? "Browser extension" : "ZIP archive";
  if (startsWith(bytes, 0x52, 0x61, 0x72, 0x21)) return "RAR archive";
  if (startsWith(bytes, 0x37, 0x7a, 0xbc, 0xaf)) return "7z archive";
  if (startsWith(bytes, 0x7f, 0x45, 0x4c, 0x46)) return "Linux program";
  if (startsWith(bytes, 0xca, 0xfe, 0xba, 0xbe) && bytes[7] >= 45) return "Java class";
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return /\.msi$/i.test(name) ? "Windows installer" : "Older Office document or installer";
  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46)) return "PDF document";
  if (startsWith(bytes, 0x4c, 0, 0, 0, 1, 0x14, 2, 0)) return "Windows shortcut";
  if (startsWith(bytes, 0x43, 0x72, 0x32, 0x34)) return "Browser extension";
  if (startsWith(bytes, 0x1f, 0x8b, 8)) return "Compressed archive";
  if (isOneNote(bytes)) return "OneNote notebook";
  if (startsWith(bytes, 0x7b, 0x5c, 0x72, 0x74)) return "RTF document";
  if (isDiskImage(bytes)) return "Disk image";
  if (isTar(bytes)) return "TAR archive";
  const packed = archiveType(bytes);
  if (packed) return packed;
  if (startsWith(bytes, 0xff, 0xfe) || startsWith(bytes, 0xfe, 0xff)) return SCRIPT_NAME.test(name) ? "Script or text" : "Text";
  const sample = bytes.subarray(0, 4096);
  if (sample.length && !sample.includes(0)) return SCRIPT_NAME.test(name) ? "Script or text" : "Text";
  return "Unknown file type";
}

export function isFalseMark(bytes) {
  if (!(bytes[0] === 0xff && bytes[1] === 0xfe) || bytes.length < 12) return false;
  const body = bytes.subarray(2, 2000);
  return body.every((b) => b === 9 || b === 10 || b === 13 || b > 31 && b < 127);
}

async function findPackedPickle(bytes) {
  for (let at = 0; at < 64 && at + 20 < bytes.length; at++) {
    if (bytes[at] !== 0x78 || (bytes[at] << 8 | bytes[at + 1]) % 31) continue;
    try {
      const content = await inflate(bytes.subarray(at), "deflate", 16 * 1024 * 1024);
      if (isPickle(content)) return content;
    } catch {}
  }
  return null;
}

const matches = (rule, text) => {
  const hit = (pattern) => { try { return text.match(pattern)?.[0]; } catch { return undefined; } };
  if (rule.all) {
    const hits = rule.all.map(hit);
    return hits.every(Boolean) ? hits : null;
  }
  const hits = [...new Set(rule.any.map(hit).filter(Boolean))];
  return hits.length >= (rule.count ?? 1) ? hits : null;
};

const clip = (text, size = 160) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > size ? clean.slice(0, size) + "…" : clean;
};
function isInsideBlocklist(lower, at) {
  const window = lower.slice(Math.max(0, at - 2000), at + 2000);
  const names = window.match(/[a-z0-9-]+(?:\.[a-z0-9-]+)+/g)?.filter((n) => !/\.(?:dll|exe|sys|class|js|json|html?|txt|\d+)$/.test(n)) ?? [];
  if (new Set(names).size >= 40 && names.reduce((sum, n) => sum + n.length, 0) > window.length * 0.5) return true;
  const lines = window.split("\n").slice(1, -1);
  return lines.length >= 20 && lines.filter((l) => /^(?:\|\||(?:0\.0\.0\.0|127\.0\.0\.1)\s|https?:\/\/)?[a-z0-9*-]+(?:\.[a-z0-9-]+)+/.test(l)).length >= lines.length * 0.8;
}

function mentionsHost(lower, host) {
  for (let at = lower.indexOf(host); at >= 0; at = lower.indexOf(host, at + 1)) {
    const before = lower[at - 1] ?? " ";
    const after = lower.slice(at + host.length, at + host.length + 2);
    if (!/[a-z0-9-]/.test(before) && !/^(?:[a-z0-9-]|\.[a-z0-9])/.test(after) && !isInsideBlocklist(lower, at)) return true;
  }
  return false;
}

const PROTECTORS = [
  ["Luraph", /luraph/i], ["MoonSec", /moonsec/i], ["IronBrew", /ironbrew/i], ["Prometheus", /prometheus obfuscator/i],
  ["WeAreDevs", /wearedevs\.net\/obfuscator/i], ["LuaObfuscator.com", /luaobfuscator\.com/i], ["PSU", /psu obfuscator|protected with psu/i],
  ["FiveM Asset Escrow", /^FXAP/], ["Obfuscator.io", /^(?=[\s\S]*_0x[0-9a-f]{4,6}\b)(?=[\s\S]*(?:parseInt|while\(!!\[\]\)))/],
];
function findProtector(text) {
  const start = text.slice(0, 20000);
  const named = PROTECTORS.find(([, pattern]) => pattern.test(start));
  if (named) return named[0];
  const lines = text.split("\n");
  const longest = lines.reduce((max, l) => Math.max(max, l.length), 0);
  return longest > 8000 && /string\.char\b|\bgetfenv\b|\bbit32\b|\\\d{2,3}\\\d{2,3}\\\d{2,3}/.test(text) ? "an obfuscator" : null;
}

const RULE_LINE = /^[ \t]*(?:- (?:\d+ or more|(?:sub)?string|api|bytes|regex|import|export|section|namespace)(?:\/\w+)?: .*|\$\w* ?= ?(?:"(?:[^"\\\r\n]|\\.)*"|\/(?:[^\/\\\r\n]|\\.)+\/\w*|\{[0-9A-Fa-f? ()|\[\]-]+\})(?: (?:ascii|wide|nocase|fullword|xor|private))+[ \t]*)\r?$/gm;
const withoutRuleLines = (bytes) => { const text = new TextDecoder().decode(bytes), rest = text.replace(RULE_LINE, ""); return rest.length === text.length ? bytes : new TextEncoder().encode(rest); };

export async function analyze(name, bytes, { onProgress = async () => {}, passwords = [], onFile = () => {}, memoryOf = null, withoutEngine = false } = {}) {
  if (bytes.length > MAX_SIZE) throw new Error("This file is larger than 200 MB");
  const state = { packages: new Set(), findings: new Map(), targets: new Map(), channels: new Map(), hosts: new Set(), decoded: [], limits: new Set(), writeUps: new Set(), files: 0, facts: [], unit: name, room: MAX_UNPACKED, deadline: performance.now() + MAX_TIME, items: new Map(), near: [], notes: [], passwords, opened: new Set(), partial: new Map(), onFile, opinions: emptyOpinions(name), memoryOf, withoutEngine };
  const report = { name, size: bytes.length, sha256: await sha256(bytes), type: detectType(name, bytes) };

  if (/[\u202a-\u202e\u2066-\u2069]/.test(name)) {
    addFinding(state, { id: "name-trick", weight: 60, title: "The file name is disguised", detail: "Invisible characters in the name make the file type look different from what it is." }, name, []);
  } else if (/\.(?:pdf|docx?|xlsx?|png|jpe?g|gif|mp4|mp3|txt)\s*\.(?:exe|scr|com|pif|bat|cmd|vbs|js)$/i.test(name)) {
    addFinding(state, { id: "double-extension", weight: 45, title: "It pretends to be a document or a picture", detail: "The name contains two file types, and the last one is a program." }, name, [name]);
  }
  await inspect(name, memoryOf ? withoutRuleLines(bytes) : bytes, state, 0, onProgress);
  const outcome = conclude(report, state);
  return { ...outcome, ...judgeItems(state, outcome), ...finishOpinions(state.opinions) };
}

async function askEngine(state, name, type, bytes, texts, sha256) {
  if (state.withoutEngine || performance.now() > state.deadline) return;
  try {
    const result = state.memoryOf ? await scanMemory({ ...state.memoryOf, memory: texts?.[0]?.text ?? "" }) : await scan({ name, bytes, type, texts: texts ?? [], sha256, listsOnly: texts === null, isInner: name !== state.opinions.name });
    for (const sign of result.signs) addFinding(state, sign, name, sign.evidence);
    addOpinions(state.opinions, name, result);
  } catch {
    state.limits.add(`${name} could not be compared with the rules and lists of known malware.`);
  }
}

const MAX_LISTED = 3000;

function judgeItems(state, outcome) {
  const paths = [...state.items.keys()];
  const limits = [...state.limits].slice(0, 400);
  for (const item of state.items.values()) item.limits = new Set();
  const longest = [...paths].sort((a, b) => b.length - a.length);
  for (const limit of limits) {
    const path = longest.find((p) => limit.startsWith(`${p} `) || limit.includes(` ${p} `));
    if (path) state.items.get(path).limits.add(limit);
  }
  const holders = new Set();
  for (const path of [...paths].reverse()) {
    const item = state.items.get(path);
    const cut = path.lastIndexOf(" > ");
    const holder = cut < 0 ? null : itemOf(state, path.slice(0, cut));
    if (!holder) continue;
    holders.add(holder.path);
    for (const kind of ["findings", "targets", "channels"]) {
      item[`own${kind}`] = new Set(item[kind].keys());
      for (const [id, value] of item[kind]) {
        const existing = holder[kind].get(id);
        if (existing) for (const unit of value.units) existing.units.add(unit); else holder[kind].set(id, { ...value, units: new Set(value.units), inside: path });
      }
    }
  }
  const files = paths.map((path) => {
    const item = state.items.get(path);
    const quiet = !item.findings.size && !item.targets.size && !item.channels.size;
    const judged = path === outcome.name ? outcome : quiet ? null : conclude({}, { ...EMPTY_STATE, findings: item.findings, targets: item.targets, channels: item.channels, limits: item.limits });
    const own = (list) => list.filter((entry) => !(item.findings.get(entry.id)?.inside ?? item.targets.get(entry.id)?.inside ?? item.channels.get(entry.id)?.inside));
    return {
      path, type: item.type, size: item.size, sha256: item.sha256,
      verdict: judged?.verdict ?? (item.locked || item.limits.size ? "unreadable" : "nothing"), score: judged?.score ?? 0,
      reasons: judged ? [...own(judged.findings).map((f) => f.title), ...own(judged.targets).map((t) => `Looks for: ${t.label}`), ...own(judged.channels).map((c) => `Can send data to: ${c.label}`)] : [],
      ...(item.limits.size ? { limits: [...item.limits] } : {}), ...(item.locked ? { locked: true } : {}), ...(item.needsPassword ? { needsPassword: true } : {}), ...(holders.has(path) ? { holder: true } : {}),
    };
  });
  const kept = files.length <= MAX_LISTED ? files : files.filter((f) => f.holder || f.verdict !== "nothing" || f.reasons.length).concat(files.filter((f) => !f.holder && f.verdict === "nothing" && !f.reasons.length)).slice(0, MAX_LISTED);
  return { files: kept, filesLeftOut: files.length - kept.length, passwordNeeded: files.some((f) => f.needsPassword) };
}

function itemOf(state, source) {
  for (let path = plainSource(source); path; path = path.includes(" > ") ? path.slice(0, path.lastIndexOf(" > ")) : "") if (state.items.has(path)) return state.items.get(path);
  return null;
}

function remember(state, kind, value, source) {
  const item = itemOf(state, source);
  if (item && !item[kind].has(value.id)) item[kind].set(value.id, { ...value, units: new Set([state.unit]) });
}

const newItem = (path, details) => ({ path, ...details, findings: new Map(), targets: new Map(), channels: new Map() });

function addFinding(state, rule, source, evidence) {
  remember(state, "findings", { id: rule.id, title: rule.title, detail: rule.detail, weight: rule.weight, sources: [source], evidence: evidence.map((e) => clip(e)).slice(0, 5) }, source);
  const existing = state.findings.get(rule.id);
  if (existing) {
    if (!existing.sources.includes(source) && existing.sources.length < 20) existing.sources.push(source);
    return;
  }
  state.findings.set(rule.id, { id: rule.id, title: rule.title, detail: rule.detail, weight: rule.weight, sources: [source], evidence: evidence.map((e) => clip(e)).slice(0, 5) });
}

function addSigns(state, signs, source) {
  for (const sign of signs) addFinding(state, { id: sign.id, ...FORMAT_RULES[sign.id] }, sign.source ? `${source} > ${sign.source}` : source, sign.evidence);
}

function addTarget(state, id, source, evidence) {
  const { label, detail } = TARGETS.find((t) => t.id === id);
  remember(state, "targets", { id, label, detail, source, evidence: evidence.map((e) => clip(e)).slice(0, 4) }, source);
  const existing = state.targets.get(id);
  if (existing) { existing.units.add(state.unit); return; }
  state.targets.set(id, { id, label, detail, source, evidence: evidence.map((e) => clip(e)).slice(0, 4), units: new Set([state.unit]) });
}

function addDecoded(state, texts, source, text, limit = 20000) {
  state.decoded.push({ source, text: text.slice(0, limit) });
  texts.push({ source, text });
}

async function inspect(name, bytes, state, depth, onProgress) {
  if (performance.now() > state.deadline) { state.limits.add("This file takes too long to check, so a part of it was skipped."); return; }
  const unit = state.unit;
  const type = detectType(name, bytes);
  if (["Windows program", "Java program", "Browser extension", "Android app"].includes(type)) state.unit = name;
  try {
    await inspectContent(name, type, bytes, state, depth, onProgress);
  } catch {
    state.limits.add(`${name} is damaged or built in an unusual way, so a part of it was not checked.`);
  } finally {
    state.unit = unit;
  }
}

async function inspectContent(name, type, bytes, state, depth, onProgress) {
  state.files++;
  await onProgress(name);
  const hash = await sha256(bytes);
  const fullSize = state.partial.get(name);
  state.items.set(name, newItem(name, { type, size: fullSize ?? bytes.length, sha256: fullSize ? null : hash }));
  state.onFile({ path: name, type, bytes, partial: Boolean(fullSize) });
  const known = KNOWN_FILES[hash];
  if (known) addFinding(state, { id: "known-file", weight: 100, title: `This exact file is known malware: ${known}`, detail: "Its fingerprint matches a sample that was analyzed by hand." }, name, []);

  if (isPacked(type) || ARCHIVES.has(type) || ["Compressed archive", "TAR archive", "Disk image"].includes(type)) await askEngine(state, name, type, bytes, null, hash);

  const children = async (files) => {
    for (const file of files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress);
  };
  const tooDeep = () => {
    if (depth < MAX_DEPTH) return false;
    state.limits.add(`${name} has too many archives inside each other.`);
    return true;
  };

  if (isAr(bytes)) {
    if (tooDeep()) return;
    await inspectArchive(name, readAr(bytes), state, children);
    return;
  }
  if (isPacked(type) && !ARCHIVES.has(type) || type === "Windows installer") {
    if (tooDeep()) return;
    const archive = await openArchive(name, bytes, state, type === "Windows installer" ? { kind: "Compound", type: "Installer" } : { type });
    const started = type === "Windows installer" ? readInstaller(archive.files)?.files ?? [] : [];
    if (started.length) state.facts.push({ name, kind: "Installer that starts its own commands", starts: started.map((file) => file.name) });
    await inspectArchive(name, [...archive.files, ...started], state, children);
    return;
  }
  if (ARCHIVES.has(type)) {
    if (tooDeep()) return;
    if (type === "Android app" && await inspectAndroid(name, bytes, state, children)) return;
    const data = extensionArchive(bytes) ?? bytes;
    const isJar = type === "Java program";
    if (!isJar) {
      const opened = await openArchive(name, data, state, { type: "ZIP archive" });
      await inspectArchive(name, opened.files, state, children);
      return;
    }
    const archive = await unzip(data, { room: state.room, ...(isJar ? { maxFiles: 60000, ignoreLocks: true } : {}) });
    state.room -= archive.size ?? 0;
    if (archive.encrypted) state.limits.add(`${name} is password protected, so its content could not be read. Malware is often sent this way to avoid antivirus checks.`);
    if (archive.damaged || archive.skipped) state.limits.add(`Some files inside ${name} could not be read.`);
    if (archive.fakeLocks) addSigns(state, [{ id: "fake-locks", evidence: [] }], name);
    if (isJar) { await inspectJar(name, archive.files, state, children); return; }
    await inspectArchive(name, archive.files, state, children, bytes);
    return;
  }
  if (type === "Compressed archive") {
    if (tooDeep()) return;
    let content;
    try { content = await inflate(bytes, "gzip", Math.min(state.room, 400 * 1024 * 1024)); }
    catch { content = inflatePartial(gzipBody(bytes)?.body ?? new Uint8Array(), Math.min(state.room, 64 * 1024 * 1024)).bytes; state.limits.add(`${name} is damaged or very large, so only a part of it was checked.`); }
    state.room -= content.length;
    const inner = name.split(" > ").pop().replace(/\.tgz$/i, ".tar").replace(/\.gz$/i, "");
    if (content.length) await children([{ name: inner, bytes: content }]);
    return;
  }
  if (type === "TAR archive" || type === "Disk image") {
    if (tooDeep()) return;
    const archive = type === "TAR archive" ? readTar(bytes) : readDiskImage(bytes);
    if (archive.damaged || archive.skipped) state.limits.add(`Some files inside ${name} could not be read.`);
    if (archive.empty) state.limits.add(`${name} uses a disk format that this check can't read.`);
    if (type === "Disk image") addSigns(state, judgeDiskImage(archive.files), name);
    await inspectArchive(name, nameUnityFiles(archive.files), state, children);
    return;
  }
  if (isRenpyArchive(bytes)) {
    if (tooDeep()) return;
    const archive = await readRenpyArchive(bytes, state.room);
    state.room -= archive.files.reduce((sum, file) => sum + file.bytes.length, 0);
    if (archive.skipped) state.limits.add(`${archive.skipped} files inside ${name} could not be read.`);
    await inspectArchive(name, archive.files, state, children, bytes);
    return;
  }
  if (isRenpyScript(bytes) && depth <= MAX_DEPTH) await children(await readRenpyScript(bytes));
  if (isRobloxModel(bytes)) {
    const model = readRobloxModel(bytes);
    if (model.skipped) state.limits.add(`Some scripts inside ${name} could not be read.`);
    if (depth <= MAX_DEPTH) await children(model.files);
  }

  const smuggled = isMedia(name) ? hasCodeInside(bytes) : null;
  if (smuggled) addSigns(state, [{ id: smuggled === "page" ? "page-in-media" : "code-in-media", evidence: [name.split(" > ").pop()] }], name);
  else if (isMedia(name) && textBehindPicture(bytes)) addSigns(state, [{ id: "text-behind-picture", evidence: [name.split(" > ").pop()] }], name);
  const texts = [];
  const isText = type === "Script or text" || type === "Text";
  if (isText) {
    const falseMark = isFalseMark(bytes);
    if (falseMark) addSigns(state, [{ id: "false-mark", evidence: [] }], name);
    texts.push({ source: name, text: falseMark ? toUtf8(bytes.subarray(2)) : bytes[0] >= 0xfe && bytes[1] >= 0xfe ? textFromBytes(bytes) : toUtf8(bytes) });
  } else {
    const strings = extractStrings(bytes);
    texts.push({ source: name, text: strings.join("\n") });
  }
  if (type === "Windows program") await inspectPe(name, bytes, state, depth, onProgress, texts);
  if (type === "Linux program" || type === "Unknown file type") {
    const packed = await unpackPyInstaller(bytes);
    if (packed) await children(packed.files);
  }

  const pickle = startsWith(bytes, 0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59) ? bytes.subarray(bytes[6] > 1 ? 12 + (bytes[8] | bytes[9] << 8 | bytes[10] << 16) : 10 + (bytes[8] | bytes[9] << 8)) : bytes;
  if (isPickle(pickle, name)) addSigns(state, readPickle(pickle), name);
  if (type === "Unknown file type" && bytes.length < 4 * 1024 * 1024) {
    const packed = await findPackedPickle(bytes);
    if (packed) addSigns(state, readPickle(packed), name);
  }
  if (/\.(?:pyc|pyo)$/i.test(name)) { const run = fetchAndRun(texts[0].text); if (run) addSigns(state, [{ id: "shell-fetches", evidence: [run] }], name); }
  if (/\.gguf$/i.test(name)) addSigns(state, judgeTriggers(name, texts[0].text), name);
  if (startsWith(bytes, 0x42, 0x4c, 0x45, 0x4e, 0x44, 0x45, 0x52)) addSigns(state, judgeBlend(texts[0].text), name);
  if (depth <= MAX_DEPTH) {
    if (type === "Java class") inspectClasses(name, [{ name, bytes }], state, texts);
    if (type === "Windows shortcut") await inspectShortcut(name, bytes, state, texts, children);
    if (type === "PDF document") await inspectPdf(name, bytes, state, texts, children);
    if (type === "Older Office document or installer") await inspectOle(name, bytes, state, texts, children);
    if (type === "RTF document") {
      const document = readRtf(bytes);
      addSigns(state, document.signs, name);
      await inspectAttachments(name, document.files, state, children);
    }
    if (type === "OneNote notebook") await inspectAttachments(name, readOneNote(bytes), state, children);
  }

  if (isText) {
    const text = texts[0].text;
    const protector = CODE_NAME.test(name) || depth === 0 ? findProtector(text) : null;
    if (protector) {
      state.facts.push({ name, kind: `Script locked with ${protector}`, protector });
      state.limits.add(`${name} is locked with ${protector}. Sellers do this to stop copying, so it is not a bad sign by itself, but this check can't read the code. Look at what it did in the fake PC.`);
    }
    const loader = CODE_NAME.test(name) || depth === 0 ? findMediaLoader(text) : null;
    if (loader?.file) addSigns(state, [{ id: isMedia(loader.file) ? "media-loader" : "data-loader", evidence: [loader.file] }], name);
    if (loader?.names.length && !protector) addSigns(state, [{ id: "hidden-names", evidence: loader.names }], name);
    const files = readCode(name, text, state, CODE_NAME.test(name), texts);
    if (depth <= MAX_DEPTH) await children(files);
    if (PAGE_NAME.test(name)) addSigns(state, inspectPasteLure(texts.map((t) => t.text)), name);
    if (/^\s*\[InternetShortcut\]/i.test(text.slice(0, 2000)) || /\.url$/i.test(name)) addSigns(state, judgeInternetShortcut(text).signs, name);
    addSigns(state, judgeAgentInstructions(name, text), name);
    addSigns(state, judgeTriggers(name, text), name);
    await askLists(state, name, () => judgeListedText(name.split(" > ").at(-1), text));
    if (depth <= MAX_DEPTH) {
      await children(codeInside(name, text));
      const built = PAGE_NAME.test(name) ? readBuiltFile(text) : null;
      if (built) {
        if (built.starts) addSigns(state, [{ id: "page-builds-file", evidence: [built.file.name] }], name);
        await children([built.file]);
      }
    }
    if (/(?:^|[\\/ ])setup\.py$/i.test(name)) addSigns(state, judgeSetupScript(text), name);
    if (/(?:^|[\\/ ])package\.json$/i.test(name)) {
      const { download, takes, elsewhere } = judgeNodePackage(text);
      if (elsewhere) addFinding(state, { id: "outside-part", weight: 40, title: "Takes a part from a private address", detail: "The part does not come from the npm registry. Its owner can swap it at any time, and scanners of the registry never see it." }, name, [elsewhere]);
      if (takes) addFinding(state, { id: "install-takes", weight: 100, title: "Installing this package sends your private files away", detail: "The command starts by itself during npm install." }, name, [`${takes.name}: ${takes.command}`]);
      if (download) addFinding(state, { id: "install-hook", weight: 50, title: "Installing this package runs a download command", detail: "The command starts by itself during npm install." }, name, [`${download.name}: ${download.command}`]);
    }
  }
  const engine = type === "Windows program" && bytes.length > 50 * 1024 * 1024 && isBrowserEngine(texts[0].text);
  if (engine) state.facts.push({ name, kind: "Contains the Chromium browser engine" });
  await askEngine(state, name, type, bytes, texts, hash);
  for (const { source, text } of texts) scanText(source, text, state, engine ? { targets: TARGETS.filter((t) => !BROWSER_TARGETS.has(t.id)) } : {});
}

const BROWSER_TARGETS = new Set(["passwords", "cookies"]);
const isBrowserEngine = (text) => [/third_party[\\/]blink[\\/]renderer/, /chrome-extension:\/\//, /content[\\/]browser[\\/]/, /\bV8\b/].every((sign) => sign.test(text));

const STARTS_PROGRAMS = /child_process|\b(?:execSync|execFile|execFileSync|spawnSync|spawn)\b|createTerminal|sendText|\bShellExecut|\bProcessExecution|WScript|ActiveXObject|process\s*[.[]\s*["']?(?:binding|dlopen)|\bBun\.|\bDeno\.|_linkedBinding/;

function inPackage(state, name, text, rule, hits) {
  if (![...state.packages].some((p) => name.startsWith(`${p} > `)) || !/\.(?:[cm]?[jt]s|[jt]sx|json|md)$/i.test(name)) return rule;
  if (rule.id === "download-run" && !STARTS_PROGRAMS.test(text)) return SHOWN_COMMAND;
  if (rule.id === "hidden-powershell" && hits.every((h) => !/\s-(?:enc|encodedcommand|ec|e)\s+[A-Za-z0-9+/=]{20,}/i.test(h) && /hidden/i.test(h))) return HIDDEN_WINDOW;
  return rule;
}

function readCode(name, text, state, isCode, texts) {
  const files = [];
  const queue = [{ source: name, text, level: 0 }];
  while (queue.length) {
    const current = queue.shift();
    if (isCode || current.level) {
      for (const rule of SCRIPT_RULES) {
        const hits = matches(rule, current.text);
        if (hits) addFinding(state, rule, current.source, hits);
      }
    }
    if (current.level >= 3) continue;
    const layers = decodeScript(current.text);
    if (isCode || current.level) {
      const commands = decodeCommands(current.source, current.text);
      layers.push(...commands.layers.filter((l) => !layers.some((x) => x.text === l.text)));
      if (commands.hiddenWords.length) addSigns(state, [{ id: "hidden-command", evidence: commands.hiddenWords }], current.source);
      if (commands.files.length) addSigns(state, [{ id: "script-program", evidence: [] }], current.source);
      files.push(...commands.files);
    }
    for (const layer of layers) {
      const source = `${name} (decoded: ${layer.method})`;
      if (texts.some((t) => t.text === layer.text) || texts.length > 400) continue;
      addDecoded(state, texts, source, layer.text);
      queue.push({ source, text: layer.text, level: current.level + 1 });
    }
  }
  return files.slice(0, 10);
}

async function openArchive(name, bytes, state, options) {
  const archive = await unpack(name, bytes, { ...options, room: state.room, deadline: state.deadline, passwords: { given: state.passwords, found: [...state.opened], files: state.near } });
  state.room -= archive.size;
  const locked = archive.files.filter((file) => !file.bytes);
  if (archive.password !== null) {
    state.opened.add(archive.password);
    state.facts.push({ name, kind: `Password-protected archive, opened with "${archive.password}"`, password: archive.password });
  }
  if (archive.encrypted) state.limits.add(`${name} is password protected, so its content could not be read. Malware is often sent this way to avoid antivirus checks. If you know the password, check the file again with it.`);
  if (archive.encrypted && state.items.has(name)) state.items.get(name).needsPassword = true;
  if (archive.missingParts) state.limits.add(`${name} is one part of a larger archive. The other parts are needed to read it.`);
  else if (archive.unsupported) state.limits.add(`${name} is an old kind of archive (${archive.type}) that this check can't open.`);
  else if (!archive.encrypted && (archive.damaged || archive.skipped || !archive.files.length)) state.limits.add(archive.skipped > 1 ? `${archive.skipped} files inside ${name} could not be read.` : `Some files inside ${name} could not be read.`);
  if (archive.escapes.length) addFinding(state, { id: "archive-escape", weight: 60, title: "The archive tries to put files outside its folder", detail: "Extracting it with an old version of WinRAR or a similar tool can place a program where Windows starts it by itself." }, name, archive.escapes);
  const tucked = archive.files.filter((file) => file.hiddenPart);
  if (tucked.length) {
    const program = archive.files.find((file) => RUNNABLE_NAME.test(file.name));
    addFinding(state, { id: "archive-in-archive", weight: program ? 45 : 10, title: "Two archives are glued together", detail: "Some tools show only one of them, so a part of the content stays hidden from you." }, name, [(program ?? tucked[0]).name]);
  }
  for (const file of archive.files) {
    if (!file.fullSize) continue;
    state.partial.set(`${name} > ${file.name}`, file.fullSize);
    state.limits.add(`${name} > ${file.name} is very large, so only its first part was checked.`);
  }
  for (const file of locked) state.items.set(`${name} > ${file.name}`, newItem(`${name} > ${file.name}`, { type: "Locked file", size: file.size ?? null, sha256: null, locked: true }));
  return archive;
}

const readingOrder = (files) => (files.length < 400 ? files : [...files].sort((a, b) => RUNNABLE_NAME.test(b.name) - RUNNABLE_NAME.test(a.name)));

async function inspectArchive(name, files, state, children, bytes) {
  const outside = state.near;
  state.near = files;
  try { await inspectInside(name, files, state, children, bytes); } finally { state.near = outside; }
}

const STARTER_FILE = /\.(?:bat|cmd|vbs|ps1|lnk)$/i;
const CODE_ENDING = /\.(?:lua|luau|js|mjs|cjs|py|pyw|rb|pl|php|bat|cmd|vbs|ps1|exe|dll)$/i;
function findDisguisedScript(files) {
  const last = (file) => file.name.split(/[\\/]/).pop().toLowerCase();
  for (const starter of files) {
    if (!starter.bytes || starter.bytes.length > 20000 || !STARTER_FILE.test(starter.name)) continue;
    const text = toLatin1(starter.bytes).replace(/\0/g, "").toLowerCase();
    const program = files.find((f) => /\.(?:exe|com|scr)$/i.test(f.name) && text.includes(last(f)) || /\.exe$/i.test(f.name) && new RegExp(`(?:^|[\\s"\\\\])${last(f).slice(0, -4).replace(/[^a-z0-9]/g, "\\$&")}\\s`, "m").test(text));
    if (!program) continue;
    for (const file of files) {
      if (!file.bytes || file.bytes.length < 8000 || CODE_ENDING.test(file.name) || last(file).length < 4 || !text.includes(last(file))) continue;
      const head = toLatin1(file.bytes.subarray(0, 500000));
      if (/^[^\n]{8000}/m.test(head) && (head.match(/\bfunction\b/g) ?? []).length > 5 && /\breturn\b/.test(head)) return { starter: starter.name, program: program.name, script: file.name };
    }
  }
  return null;
}

const OWN_NAME = /(?:^|\/)package\.json$|\.dist-info\/METADATA$|(?:^|\/)PKG-INFO$|\.nuspec$/i;
async function askLists(state, name, ask) {
  if (state.withoutEngine || state.memoryOf) return;
  try { for (const { source = name, evidence, ...sign } of await ask()) addFinding(state, sign, source, evidence); } catch { state.limits.add(`${name} could not be compared with the lists of harmful packages.`); }
}

async function inspectInside(name, files, state, children, bytes) {
  const manifests = files.filter((f) => f.bytes && f.bytes.length < 2000000 && OWN_NAME.test(f.name)).slice(0, 3000);
  if (manifests.length) await askLists(state, name, async () => (await Promise.all(manifests.map((f) => judgeListedPackage(f.name, toUtf8(f.bytes))))).flat());
  const disguised = findDisguisedScript(files);
  if (disguised) addSigns(state, [{ id: "disguised-script", source: disguised.script, evidence: [`${disguised.starter} starts ${disguised.program} with ${disguised.script}`] }], name);
  const extension = readManifest(files);
  const about = files.find((f) => f.bytes && f.name === "extension/package.json");
  if (extension || about) await askLists(state, name, () => judgeListedExtension({ name, bytes, manifest: extension?.manifest, about: about && readPackage(about.bytes) }));
  if (extension) {
    const scripts = files.filter((f) => f.bytes && /\.m?js$/i.test(f.name) && f.bytes.length < 8 * 1024 * 1024).map((f) => ({ source: f.name, text: toUtf8(f.bytes) }));
    const { signs, kind, abilities } = judgeExtension(extension, files, scripts);
    const reader = signs.find((s) => s.id === "extension-cookie-reader");
    if (reader) addTarget(state, "cookies", `${name} > ${reader.source}`, reader.evidence);
    addSigns(state, signs.filter((s) => s.id !== "extension-cookie-reader"), name);
    state.facts.push({ name, kind, ...(abilities.length ? { abilities } : {}) });
  }
  if (files.some((f) => f.name === "[Content_Types].xml")) {
    const { signs, notes } = inspectOfficeParts(files);
    addSigns(state, signs, name);
    if (notes.includes("old-macros")) state.limits.add(OLD_MACROS(name));
    for (const file of files) if (file.bytes && /\/embeddings\//i.test(file.name) && RUNNABLE.test(file.name)) addSigns(state, [{ id: "embedded-program", evidence: [file.name] }], name);
  }
  for (const manifest of files.filter((f) => f.bytes && /(?:^|\/)package\.json$/.test(f.name) && !/(?:^|\/)node_modules\//.test(f.name)).slice(0, 200)) {
    const folder = manifest.name.slice(0, -"package.json".length);
    addSigns(state, judgeCarrier(toUtf8(manifest.bytes), folder, files, (text) => findProtector(text) === "Obfuscator.io"), name);
    const about = readPackage(manifest.bytes);
    if (/^(?:package\/|extension\/|[^/]+\/)?$/.test(folder)) state.packages.add(name);
    for (const sign of about ? judgeParts(about, installScripts(about, folder, files)) : []) {
      const rule = FORMAT_RULES[sign.id];
      addFinding(state, { id: sign.id, ...rule, detail: rule.detail.replace("%part%", () => sign.part) }, sign.source ? `${name} > ${sign.source}` : name, sign.evidence);
    }
    for (const { hook, file } of judgeNodePackage(toUtf8(manifest.bytes)).started) {
      const script = files.find((f) => f.bytes && (f.name === `${folder}${file}` || f.name === `${folder}${file}.js`));
      if (script && findProtector(toUtf8(script.bytes)) === "Obfuscator.io") addSigns(state, [{ id: "install-hidden", source: script.name, evidence: [`${hook}: ${file}`] }], name);
    }
  }
  for (const file of readingOrder(files)) {
    if (file.bytes) await children([file]);
    else if (RUNNABLE_NAME.test(file.name)) addFinding(state, { id: "locked-program", weight: 30, title: "A program is locked inside a password-protected archive", detail: "This stops antivirus tools from looking at it before you open it." }, `${name} > ${file.name}`, [file.name]);
  }
}

async function inspectAndroid(name, bytes, state, children) {
  const app = await readAndroid(name, bytes, { room: state.room });
  if (!app) return false;
  state.room -= app.unpacked;
  state.files += app.checked;
  if (name.split(" > ").length < 3) state.advice ??= app.advice;
  if (app.family) addFinding(state, { id: `family-${app.family.name}`, weight: 100, title: `It matches the ${app.family.name} malware family`, detail: "Its code has the same names as this known spying tool." }, name, app.family.evidence);
  addSigns(state, app.signs, name);
  for (const { id, evidence } of app.targets) addTarget(state, id, name, evidence);
  state.facts.push(...app.facts);
  for (const limit of app.limits) state.limits.add(limit);
  const texts = [...app.texts];
  for (const { source, text } of app.decoded) addDecoded(state, texts, source, text, 200000);
  for (const { source, text } of texts) scanText(source, text, state, { targets: [], behaviours: [] });
  await children(app.files);
  return true;
}

async function inspectJar(name, files, state, children) {
  const isClass = (f) => f.bytes && startsWith(f.bytes, 0xca, 0xfe, 0xba, 0xbe) && f.bytes[7] >= 45;
  const classes = files.filter(isClass);
  const texts = [];
  state.files += classes.length;
  state.facts.push({ name, kind: describeJar(files) });
  inspectClasses(name, classes, state, texts);
  for (const { source, text } of texts) scanText(source, text, state);
  await children(files.filter((f) => f.bytes && !isClass(f) && (!JAR_MEDIA.test(f.name) || startsWith(f.bytes, 0x4d, 0x5a) || startsWith(f.bytes, 0x50, 0x4b, 3, 4))));
}

function inspectClasses(name, classes, state, texts) {
  const java = readClasses(classes);
  texts.push({ source: name, text: java.strings.join("\n") });
  if (java.decoded.length) addDecoded(state, texts, `${name} (decoded: hidden Java text)`, java.decoded.join("\n"), 200000);
  addSigns(state, java.signs.map((s) => (s.source === name ? { ...s, source: undefined } : s)), name);
  const reachesOut = java.session && (java.signs.length || texts.some(({ text }) => CHANNELS.some((c) => text.search(c.pattern) >= 0) || TARGETS.some((t) => ["discord", "telegram", "minecraft", "passwords"].includes(t.id) && matches(t, text))));
  if (java.session && !reachesOut) state.facts.push({ name, kind: "Reads the login of the running game, as skin and server mods do" });
  if (reachesOut) addTarget(state, "minecraft", java.session.source === name ? name : `${name} > ${java.session.source}`, java.session.evidence);
  if (java.protector) {
    state.facts.push({ name, kind: `Protected with ${java.protector}`, protector: java.protector });
    state.limits.add(`${name} is protected with ${java.protector}. Sellers do this to stop copying, so it is not a bad sign by itself, but some of its text can't be read.`);
  } else if (java.renamed) state.facts.push({ name, kind: "Names in the code were shortened" });
  if (java.damaged) state.limits.add(`Some Java code inside ${name} could not be read.`);
}

const OLD_MACROS = (name) => `${name} uses an old kind of Excel macro that this check can't read.`;

async function inspectAttachments(name, files, state, children) {
  for (const file of files) {
    if (RUNNABLE.test(file.name) || startsWith(file.bytes, 0x4d, 0x5a)) addSigns(state, [{ id: "embedded-program", evidence: [file.name] }], name);
  }
  await children(files);
}

async function inspectShortcut(name, bytes, state, texts, children) {
  const link = parseShortcut(bytes);
  if (!link) { state.limits.add(`${name} is a damaged shortcut.`); return; }
  const { signs, command, launcher } = judgeShortcut(name, link);
  addSigns(state, signs, name);
  if (command) state.facts.push({ name, kind: `Shortcut that opens: ${clip(command, 300)}` });
  if (launcher) {
    const layers = [];
    const files = readCode(`${name} (command)`, command, state, true, layers);
    texts.push({ source: name, text: command }, ...layers);
    const remote = [command, ...layers.map((l) => l.text)].map(findRemoteCommand).find(Boolean);
    if (remote) addSigns(state, [{ id: "shortcut-remote", evidence: [remote] }], name);
    await children(files);
  }
  if (link.appended) {
    if (startsWith(link.appended, 0x4d, 0x5a)) addSigns(state, [{ id: "script-program", evidence: [`${link.appended.length} bytes after the shortcut`] }], name);
    await children([{ name: "data after the shortcut", bytes: link.appended }]);
  }
}

async function inspectPdf(name, bytes, state, texts, children) {
  const pdf = readPdf(bytes);
  addSigns(state, pdf.signs, name);
  if (pdf.scripts.length) state.facts.push({ name, kind: "PDF with scripts" });
  if (pdf.encrypted) state.limits.add(`${name} is encrypted, so parts of it could not be read.`);
  const found = [];
  for (const [index, script] of pdf.scripts.entries()) {
    const source = `${name} > script ${index + 1}.js`;
    const layers = [{ source, text: script }];
    found.push(...readCode(source, script, state, true, layers));
    texts.push(...layers);
  }
  await inspectAttachments(name, pdf.files, state, children);
  await children(found);
}

async function inspectOle(name, bytes, state, texts, children) {
  const ole = openOle(bytes);
  if (!ole) { state.limits.add(`${name} is damaged, so it could not be read.`); return; }
  if (isInstaller(ole)) {
    const archive = await openArchive(name, bytes, state, { kind: "Compound", type: "Installer" });
    await inspectArchive(name, archive.files, state, children, bytes);
    return;
  }
  const { project, modules } = readMacros(ole);
  if (modules.length) {
    const layers = [];
    const files = [];
    for (const module of modules) {
      const source = `${name} > ${module.name}.vba`;
      layers.push({ source, text: module.text });
      files.push(...readCode(source, module.text, state, true, layers));
    }
    const code = modules.some((m) => /^[ \t]{0,40}(?:Public |Private |Static )?(?:Sub|Function)\b/im.test(m.text));
    if (code) state.facts.push({ name, kind: "Document with macros" });
    addSigns(state, judgeMacros(modules, layers.map((l) => l.text)), name);
    texts.push(...layers);
    await children(files);
  } else if (project) state.limits.add(`${name} contains macros, but their code could not be read.`);
  if (hasOldMacros(ole)) state.limits.add(OLD_MACROS(name));
  await inspectAttachments(name, readPackages(ole), state, children);
}

async function inspectPe(name, bytes, state, depth, onProgress, texts) {
  const pe = parsePe(bytes);
  if (!pe) { state.limits.add(`${name} is a damaged or very old Windows program.`); return; }
  state.facts.push({
    name, kind: `${pe.is64 ? "64" : "32"}-bit ${pe.isDll ? "library" : "program"}${pe.isDotNet ? " (.NET)" : ""}`,
    built: new Date(pe.timestamp * 1000).toISOString().slice(0, 10), signature: pe.hasSignature,
  });

  const xor = decodeInlineXor(pe);
  if (xor.length >= 3) {
    state.decoded.push({ source: `${name} (decoded: XOR)`, text: xor.join("\n") });
    texts.push({ source: `${name} (decoded: XOR)`, text: xor.join("\n") });
    if (xor.length >= 20 && xor.reduce((sum, s) => sum + s.length, 0) >= xor.length * 12 && new Set(xor.map((s) => s.length)).size >= 5) addFinding(state, { id: "hidden-strings", weight: 35, title: "It hides the text inside the program", detail: `${xor.length} pieces of text were scrambled one by one. This is done to avoid antivirus tools, and sometimes to stop copying.` }, name, xor.slice(0, 5));
  }
  if (pe.rcdata.length && [...pe.exports].some((e) => e.startsWith("PyInit_")) || pe.rcdata.some((r) => r.id === 3)) {
    const nuitka = decodeNuitka(pe);
    if (nuitka) {
      const text = extractStrings(nuitka.data, 4).join("\n");
      state.decoded.push({ source: `${name} (decoded: Nuitka)`, text: text.slice(0, 200000) });
      texts.push({ source: `${name} (decoded: Nuitka)`, text });
    }
  }
  for (const plain of decodeEncodedCommands(texts[0].text)) addDecoded(state, texts, `${name} (decoded: encoded command)`, plain);
  const net = pe.isDotNet ? readDotNet(pe) : null;
  if (net) {
    texts.push({ source: name, text: net.strings.join("\n") });
    const cracked = crackStrings(net.strings);
    if (cracked.length) addDecoded(state, texts, `${name} (decoded: hidden text)`, cracked.join("\n"), 200000);
    if (net.protector) {
      state.facts.push({ name, kind: `Protected with ${net.protector}`, protector: net.protector });
      state.limits.add(`${name} is protected with ${net.protector}. Sellers do this to stop copying, so it is not a bad sign by itself, but some of its text can't be read.`);
    }
    if (depth < MAX_DEPTH) for (const file of net.files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress);
  }
  const packed = await unpackPyInstaller(bytes);
  if (packed) {
    state.facts.push({ name, kind: "Python program packed with PyInstaller" });
    if (packed.damaged || packed.locked) state.limits.add(`The Python code inside ${name} could only be read in part.`);
    const carried = packed.parts.filter((file) => /\.(?:exe|scr|bat|cmd|ps1|vbs|vbe|js|hta|py|pyw|lnk|msi)$/i.test(file.name) && file.bytes.length).slice(0, 12);
    for (const file of packed.parts) if (!carried.includes(file)) state.onFile({ path: `${name} > ${file.name}`, type: "Part of a packed Python program", bytes: file.bytes });
    packed.files.push(...carried);
    for (const file of packed.files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress);
  }
  const node = packed || depth >= MAX_DEPTH ? null : await unpackNodeProgram(bytes);
  if (node) {
    state.facts.push({ name, kind: node.label, starts: [node.files[0].name] });
    if (node.skipped) state.limits.add(`${node.skipped} files inside ${name} could not be read.`);
    await inspectArchive(name, node.files, state, async (files) => { for (const file of files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress); });
  }
  const bundle = packed || node || pe.isDotNet || depth >= MAX_DEPTH ? null : readBundle(bytes);
  if (bundle) {
    state.facts.push({ name, kind: "Single-file .NET program", starts: [bundle.main.name] });
    const own = bundle.files.filter((file) => file === bundle.main || !file.framework && /^(?:assembly|native|other)$/.test(file.kind));
    await inspectArchive(name, own.map(({ name: part, bytes: data }) => ({ name: part, bytes: data })), state, async (files) => { for (const file of files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress); });
  }
  const attached = packed || node || bundle || depth >= MAX_DEPTH ? null : attachedArchive(bytes, pe.sections);
  if (attached) {
    const archive = await unpack(name, attached.bytes, { kind: attached.kind, ...(attached.kind ? { type: "Installer" } : {}), room: state.room, deadline: state.deadline, passwords: { given: state.passwords, found: [...state.opened], files: state.near } });
    if (archive.files.length) {
      const { programs } = startedBySetup(archive.comment, attached.script);
      state.room -= archive.size;
      state.facts.push({ name, kind: programs.length ? `${attached.label}, starts ${programs[0]}` : attached.label, ...(programs.length ? { starts: programs } : {}) });
      if (archive.encrypted) state.limits.add(`${name} holds files that are locked with a password, so they were not checked.`);
      await inspectArchive(name, archive.files, state, async (files) => { for (const file of files) await inspect(`${name} > ${file.name}`, file.bytes, state, depth + 1, onProgress); });
    }
  }
  const end = pe.sections.reduce((max, s) => Math.max(max, s.raw + s.rawSize), 0);
  if (isEmptyFilling(bytes, end)) addFinding(state, { id: "padding", weight: 40, title: "The program is blown up with empty data", detail: "Many megabytes at its end hold nothing. This is a known trick to make a file too large for antivirus checks." }, name, [`${Math.round((bytes.length - end) / 1048576)} MB of empty data`]);

  const has = (list) => list.find((api) => pe.imports.has(api));
  const chain = [has(INJECTION.open), has(INJECTION.write), has(INJECTION.run)];
  if (chain.every(Boolean)) addFinding(state, { id: "injection", weight: 20, title: "It can put code into other running programs", detail: "Malware does this to hide. Game cheats, overlays and debuggers do it too." }, name, chain);

  const dense = pe.sections.filter((s) => s.rawSize > 20000 && entropy(pe.read(s.rva, s.rawSize) ?? new Uint8Array()) > 7.6 && s.name !== ".rsrc" && s.name !== ".reloc");
  const packer = pe.sections.find((s) => /^(?:UPX\d|\.vmp\d|\.themida|\.winlice|\.enigma\d|\.aspack|\.MPRESS\d)/i.test(s.name));
  if (packer) state.limits.add(`${name} is protected with a packer (${packer.name}), so most of its code is hidden from this check.`);
  else if (dense.some((s) => s.executable) || dense.reduce((sum, s) => sum + s.rawSize, 0) > bytes.length * 0.5) state.limits.add(`A large part of ${name} is encrypted or compressed, so this check could not read all of it.`);
}

function isEmptyFilling(bytes, end) {
  const size = bytes.length - end;
  if (size < 20 * 1024 * 1024) return false;
  const step = Math.floor(size / 4096);
  const first = bytes[end + Math.floor(size / 2)];
  let same = 0;
  for (let i = 0; i < 4096; i++) if (bytes[end + i * step] === first) same++;
  return same > 4050;
}

const DOCUMENT = /\.(?:md|markdown|rst|csv|yar|yara|ioc)$|(?:\.(?:dist|egg)-info\/METADATA|(?:^|\/|> )PKG-INFO)$/i;
const isDocument = (source, text) => DOCUMENT.test(source) && !/[\x00-\x08\x0e-\x1f]|[A-Za-z0-9+/=]{1500}/.test(text) && hasCodeInside(new TextEncoder().encode(text)) !== "code";

function scanText(source, text, state, { targets = TARGETS, behaviours = BEHAVIOURS } = {}) {
  const lower = text.toLowerCase();
  if (isDocument(source, text)) {
    if (KNOWN_HOSTS.some(({ host }) => mentionsHost(lower, host)) || FAMILIES.some((f) => f.patterns.filter((p) => p.test(text)).length >= f.need)) state.writeUps.add(`${source.split(" > ").pop()} writes about known malware. It is a document that can't run, so we didn't count it as a bad sign.`);
    return;
  }
  for (const { host, family } of KNOWN_HOSTS) {
    if (mentionsHost(lower, host)) addFinding(state, { id: `host-${host}`, weight: 100, title: `It contacts a known malware server (${family})`, detail: "This address has been used by malware." }, source, [host]);
  }
  for (const family of FAMILIES) {
    const hits = family.patterns.map((p) => text.match(p)?.[0]).filter(Boolean);
    if (hits.length >= family.need) addFinding(state, { id: `family-${family.name}`, weight: 100, title: `It matches the ${family.name} malware family`, detail: `${hits.length} separate signs of this family were found.` }, source, hits);
  }
  for (const target of targets) {
    const hits = matches(target, text);
    if (hits) addTarget(state, target.id, source, hits);
  }
  for (const channel of CHANNELS) {
    const found = [...new Set(text.match(channel.pattern) ?? [])];
    if (!found.length) continue;
    remember(state, "channels", { id: channel.id, label: channel.label, source, evidence: found.slice(0, 3).map((u) => clip(u, 90)) }, source);
    const existing = state.channels.get(channel.id);
    if (existing) existing.units.add(state.unit);
    else state.channels.set(channel.id, { id: channel.id, label: channel.label, source, evidence: found.slice(0, 3).map((u) => clip(u, 90)), units: new Set([state.unit]) });
  }
  const active = withoutRemarks(source, text);
  for (const rule of behaviours) {
    const hits = matches(rule, active);
    if (hits) addFinding(state, inPackage(state, source.replace(/ \(decoded: [^)]*\)$/, ""), text, rule, hits), source, hits);
  }
  for (const match of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,24}|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?(?=[/\s"'<>)\\?#]|$)/gi)) {
    if (state.hosts.size < 200) state.hosts.add(match[1].toLowerCase());
  }
}

const ADVICE = {
  danger: [
    "Don't open the file. If it is still in your downloads, delete it.",
    "If you already ran it, disconnect that computer from the internet.",
    "From a different device, change your passwords and sign out of all sessions, starting with email and Discord.",
    "Move any crypto to a new wallet that you create on a clean device.",
  ],
  suspicious: [
    "Don't run it until you know why these signs are there.",
    "Ask where the file came from. A message from a friend is not proof, because hacked accounts send malware.",
    "Get a second opinion from a multi-engine scanner. Anything you upload there may be visible to others.",
  ],
  unreadable: [
    "Treat the file as unchecked. This result says nothing about whether it is safe.",
    "Only run it if you got it from the official site of its maker.",
  ],
  nothing: [
    "This is not proof that the file is safe. New or well-hidden malware can pass this check.",
    "Only run it if you trust where it came from.",
  ],
};

const EMPTY_STATE = { hosts: [], decoded: [], facts: [], files: 1 };
const withoutUnits = ({ units, inside, ...rest }) => rest;
const isWithin = (a, b) => a === b || a.startsWith(`${b} > `) || b.startsWith(`${a} > `);
const plainSource = (source) => source.replace(/ \((?:decoded: [^)]*|command)\)/g, "");
const sharesFile = (a, b) => a.sources.some((x) => b.sources.some((y) => isWithin(plainSource(x), plainSource(y))));

function stealsTogether(targets, channels) {
  const units = new Set([...targets, ...channels].flatMap((x) => [...x.units]));
  return [...units].some((unit) => {
    const near = (list) => list.filter((x) => [...x.units].some((u) => isWithin(u, unit)));
    const wanted = near(targets);
    const reachable = near(channels);
    return wanted.length && reachable.some((c) => c.id !== "file-drop") || wanted.length >= 2 && reachable.length || wanted.length >= 4;
  });
}

function conclude(report, state) {
  const findings = [...state.findings.values()].sort((a, b) => b.weight - a.weight);
  const targets = [...state.targets.values()];
  const channels = [...state.channels.values()];
  let score = findings.reduce((sum, f) => sum + f.weight, 0);
  score += Math.min(targets.length, 5) * 20;
  const directChannel = channels.some((c) => c.id !== "file-drop");
  if (targets.length && channels.length) score += directChannel ? 50 : 25;
  else if (channels.length) score += 10;
  if (targets.length >= 3) score += 20;

  const certain = findings.some((f) => f.weight >= 100);
  const strong = findings.filter((f) => f.weight >= 30);
  const steals = stealsTogether(targets, channels);
  const loads = strong.length >= 2 && strong.some((f) => f.id === "remote-eval" || REMOTE_CODE.has(f.id) && strong.some((other) => other !== f && sharesFile(f, other)));
  const verdict = certain || (score >= 90 && (steals || loads || (strong.length >= 2 && channels.length))) ? "danger" : score >= (state.memoryOf ? 45 : 30) ? "suspicious" : state.limits.size ? "unreadable" : "nothing";
  return {
    ...report, verdict, score, findings: findings.map(withoutUnits), targets: targets.map(withoutUnits), channels: channels.map(withoutUnits),
    hosts: [...state.hosts], decoded: state.decoded, limits: [...state.limits], notes: [...(state.writeUps ?? [])], facts: state.facts.slice(0, 20),
    filesChecked: state.files, advice: state.advice?.[verdict] ?? ADVICE[verdict], ...(state.advice ? { adviceFor: state.advice } : {}),
  };
}
