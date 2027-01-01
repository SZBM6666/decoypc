import { analyze } from "./analyze.js";
import { extensionScripts } from "./formats/extension.js";
import { isPythonPackage, isSideFile, pythonPlans, siteRoot } from "./formats/python-package.js";
import { toLatin1 } from "./bytes.js";
import { parsePe } from "./pe.js";
import { neighbours, planRuns } from "../sandbox/package.js";
import { runnerFor } from "../sandbox/run.js";

const RANK = { nothing: 0, unreadable: 1, suspicious: 2, danger: 3 };
const LAST = " > ";
const MAX_SHARED = 40 * 1024 * 1024;

const nameOf = (path) => path.split(LAST).pop();
const parentOf = (path) => (path.includes(LAST) ? path.slice(0, path.lastIndexOf(LAST)) : null);
const worseFirst = (a, b) => RANK[b.verdict] - RANK[a.verdict] || b.score - a.score || b.reasons.length - a.reasons.length || (a.path < b.path ? -1 : 1);

export function fileTree(report) {
  const nodes = new Map(report.files.map((file) => [file.path, { ...file, name: nameOf(file.path), children: [] }]));
  const root = nodes.get(report.name) ?? { path: report.name, name: report.name, type: report.type, size: report.size, sha256: report.sha256, verdict: report.verdict, score: report.score, reasons: [], children: [] };
  for (const node of nodes.values()) {
    if (node === root) continue;
    let holder = parentOf(node.path);
    while (holder && !nodes.has(holder)) holder = parentOf(holder);
    (nodes.get(holder) ?? root).children.push(node);
  }
  const finish = (node) => {
    node.counts = { danger: 0, suspicious: 0, unreadable: 0, nothing: 0 };
    for (const child of node.children) {
      finish(child);
      if (!child.children.length) node.counts[child.verdict]++;
      for (const key of Object.keys(node.counts)) node.counts[key] += child.counts[key];
    }
    node.children.sort(worseFirst);
  };
  finish(root);
  if (report.filesLeftOut) root.leftOut = report.filesLeftOut;
  return root;
}

export function worstFiles(report, limit = 10) {
  return report.files.filter((file) => file.verdict !== "nothing" && (!file.holder || file.reasons.length || file.needsPassword)).sort(worseFirst).slice(0, limit).map((file) => ({ ...file, name: nameOf(file.path) }));
}

const HELPER = /^(?:vc_?redist|dxsetup|dxwebsetup|directx|dotnet|ndp\d|windowsdesktop-runtime|unins\d*|uninst|uninstall|unitycrashhandler|crashpad_handler|crashreport|crashsender|notification_helper|elevate|cefsharp\.browsersubprocess|cefprocess|node|python\w*|ffmpeg|ffprobe|7z\w*|7za|curl|wget|aria2c|adb|fastboot|git|oalinst|physx|ue4prereqsetup|ueprereqsetup|squirrel|createdump)/i;
const SIDE_PROGRAM = /(?:^|[^a-z])(?:helper|test|tests|host|service|broker|crash\w*|report\w*|offsets\d*|mux|proxy|agent)(?:[^a-z]|\d|$)/i;
const LIBRARY = /(?:^|\/)node_modules\/|(?:^|\/)(?:jquery|vue|react|bootstrap|popper|three|gsap|chart|lodash|moment|tailwind)[^/]*\.js$|\.min\.js$/i;
const STARTER = /(?:^|[^a-z])(?:setup|install(?:er)?|launch(?:er)?|start|run|main|index|loader|load|boot(?:strap(?:per)?)?|init|autorun|update(?:r)?|crack|patch|keygen|activator|cheat|hack|inject(?:or)?|menu|executor|client|server|app)(?:[^a-z]|\d|$)/i;
const NAMES_FILES = /\.(?:bat|cmd|vbs|ps1|lnk|inf|nsi|json|wsf|hta|url)$/i;
const MANIFEST = /(?:^|\/)(?:fxmanifest|__resource)\.lua$/i;

const isLibraryFile = (bytes) => {
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a || bytes.length < 64) return false;
  const header = bytes[60] | (bytes[61] << 8) | (bytes[62] << 16);
  return header + 24 < bytes.length && (bytes[header + 23] & 0x20) !== 0;
};

function mentionedNames(group, facts) {
  const mentioned = new Map();
  const texts = group.filter((file) => NAMES_FILES.test(file.name) && file.bytes.length < 300000).slice(0, 60).map((file) => ({ from: file.name, text: toLatin1(file.bytes).replace(/\0/g, "").toLowerCase() }));
  for (const fact of facts) if (fact.starts) texts.push({ from: fact.name, text: fact.starts.join("\n").toLowerCase() });
  const sources = new Map();
  for (const { from, text } of texts) {
    for (const [found] of text.matchAll(/[^\\/"'`<>|:*?=,;()\r\n\t]{1,120}\.[a-z0-9]{1,5}(?![a-z0-9])/g)) {
      const words = found.split(" ");
      for (let i = 0; i < words.length; i++) {
        const label = words.slice(i).join(" ");
        if (!sources.has(label)) sources.set(label, new Set());
        sources.get(label).add(from);
      }
    }
  }
  for (const file of group) {
    const label = file.name.split("/").pop().toLowerCase();
    const from = label.length < 4 ? null : [...(sources.get(label) ?? [])].find((name) => name !== file.name);
    if (from) mentioned.set(file.name, from);
  }
  return mentioned;
}

function siblingsOf(group, chosen) {
  const folder = chosen.name.slice(0, chosen.name.lastIndexOf("/") + 1);
  const others = group.filter((file) => file !== chosen);
  const needed = new Set([...(parsePe(chosen.bytes)?.importedDlls ?? [])]);
  const beside = others.filter((file) => file.name.startsWith(folder) && needed.has(file.name.slice(folder.length).toLowerCase()) && file.bytes.length < MAX_SHARED);
  const near = beside.map((file) => ({ name: file.name.slice(folder.length), bytes: file.bytes })).concat(neighbours(others.filter((file) => !beside.includes(file)), folder));
  let used = near.reduce((sum, file) => sum + file.bytes.length, 0);
  const parts = folder.split("/").filter(Boolean);
  for (let up = 1; up <= Math.min(parts.length, 3); up++) {
    const inner = parts.slice(0, parts.length - up + 1).join("/") + "/";
    const outer = parts.slice(0, parts.length - up).map((part) => `${part}/`).join("");
    for (const file of neighbours(others.filter((f) => f.name.startsWith(outer) && !f.name.startsWith(inner)), outer)) {
      if (used + file.bytes.length > MAX_SHARED || near.length >= 1500) break;
      used += file.bytes.length;
      near.push({ name: "../".repeat(up) + file.name, bytes: file.bytes });
    }
  }
  return near;
}

const own = (bytes) => (bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice());

const forWindows = (command) => command
  .replace(/(^|[\s;|&(])\/(?:usr\/(?:local\/)?)?bin\//g, "$1").replace(/\$\(\s*hostname\s*\)|`hostname`|\$HOSTNAME\b/g, "%COMPUTERNAME%").replace(/\$\(\s*whoami\s*\)|`whoami`|\$\{?USER\}?\b/g, "%USERNAME%")
  .replace(/\$\{?HOME\}?|(^|[\s"'@=])~(?=\/)/g, "$1%USERPROFILE%").replace(/\$\(\s*pwd\s*\)|\$PWD\b/g, "%CD%").replace(/\/dev\/null/g, "nul").replace(/\\"/g, '"').replace(/'/g, '"').replace(/;(?=\s)/g, " &");

function installers(group) {
  const files = new Set();
  const mains = new Set();
  const editors = new Map();
  const commands = [];
  for (const file of group) {
    const label = file.name.split("/").pop();
    if (label === "setup.py") files.add(file);
    if (label === "pyproject.toml" && file.bytes.length < 500000) for (const found of ownBuilder(group, file)) files.add(found);
    if (label !== "package.json" || file.bytes.length > 5000000 || /(?:^|\/)node_modules\//.test(file.name)) continue;
    let scripts, main, engines, browser;
    try { ({ scripts, main, engines, browser } = JSON.parse(new TextDecoder().decode(file.bytes))); } catch { continue; }
    const folder = file.name.slice(0, -label.length);
    if (engines?.vscode && main === undefined) main = browser;
    if (typeof main === "string") { const at = folder + main.replace(/^\.\//, "").replace(/\/$/, ""); const start = group.find((f) => [at, `${at}.js`, `${at}.cjs`, `${at}.mjs`, `${at}/index.js`].includes(f.name)); if (start) { mains.add(start); if (engines?.vscode) editors.set(start, folder); } }
    for (const hook of ["preinstall", "install", "postinstall"]) {
      const command = scripts?.[hook];
      if (typeof command !== "string") continue;
      const wanted = [...command.matchAll(/\bnode\s+(?:--?[\w-]+(?:=\S+)?\s+)*["']?(?:\.\/)?([\w@./-]+)/g)].map(([, path]) => folder + path);
      const found = group.filter((f) => wanted.some((path) => f.name === path || f.name === `${path}.js` || f.name === `${path.replace(/\/$/, "")}/index.js`));
      for (const f of found) files.add(f);
      if (!found.length || /\bnode\s+(?:-e|--eval|-p)\b|curl|wget|powershell/i.test(command)) commands.push({ file, command: command.slice(0, 5000) });
    }
  }
  return { files, mains, editors, imports: importedFirst(group), commands: commands.slice(0, 3) };
}

function ownBuilder(group, file) {
  const text = new TextDecoder().decode(file.bytes), folder = file.name.slice(0, -"pyproject.toml".length);
  const builder = /^\s*build-backend\s*=\s*["']([\w.]+)/m.exec(text)?.[1], places = /^\s*backend-path\s*=\s*\[([^\]]*)\]/m.exec(text)?.[1];
  if (!builder || places === undefined) return [];
  const wanted = [...places.matchAll(/["']([^"']*)["']/g)].flatMap(([, place]) => { const at = folder + (/^\.?\/?$/.test(place) ? "" : `${place.replace(/^\.\//, "").replace(/\/$/, "")}/`) + builder.replace(/\./g, "/"); return [`${at}.py`, `${at}/__init__.py`]; });
  return group.filter((f) => wanted.includes(f.name));
}

function importedFirst(group) {
  const names = new Set(group.map((f) => f.name));
  if (!group.some((f) => /(?:^|\/)(?:setup\.py|pyproject\.toml|PKG-INFO|[^/]+\.dist-info\/METADATA)$/.test(f.name))) return new Set();
  return new Set(group.filter((f) => {
    const folders = f.name.split("/").slice(0, -1);
    return /(?:^|\/)__init__\.py$/.test(f.name) && folders.length && !names.has([...folders.slice(0, -1), "__init__.py"].join("/")) && !folders.some((part) => /^(?:tests?|testing|docs?|examples?|benchmarks?|scripts|tools)$/i.test(part));
  }));
}

const MOST_BESIDE = 40 * 1024 * 1024;

function packageRoot(group, file) {
  const folders = file.name.split("/").slice(0, -1);
  const has = (depth, label) => group.some((f) => f.name === [...folders.slice(0, depth), label].join("/"));
  if (/\.(?:[cm]?js|ts)$/i.test(file.name)) {
    for (let depth = folders.length; depth >= 0; depth--) if (has(depth, "package.json")) return depth;
  } else if (/\.pyw?$/i.test(file.name) && has(folders.length, "__init__.py")) {
    let depth = folders.length;
    while (depth > 0 && has(depth, "__init__.py")) depth--;
    const site = isPythonPackage(group) ? siteRoot(group, `${folders.join("/")}/`) : null, sited = site === null ? depth : site.split("/").length - 1;
    return sited < depth && folders.slice(sited).every((part) => /^[A-Za-z_]\w*$/.test(part)) ? sited : depth;
  }
  return -1;
}

function firstCode(group, root) {
  const inside = group.filter((f) => f.bytes && f.name.startsWith(root) && !(f.bytes.length > 1000000 && /\.map$/i.test(f.name))), code = inside.filter((f) => /\.(?:[cm]?js|json|node|wasm|pyw?|pth)$|^[^.]+$/i.test(f.name.slice(root.length).split("/").pop()));
  const manifest = code.filter((f) => f.name === `${root}package.json`), picked = [];
  let total = 0;
  for (const list of [manifest, neighbours(code.filter((f) => !manifest.includes(f)), root), neighbours(inside.filter((f) => !code.includes(f)), root)]) {
    for (const f of list) {
      if (picked.length >= 1500 || total + f.bytes.length > MOST_BESIDE) return picked;
      total += f.bytes.length;
      picked.push({ name: list === manifest ? "package.json" : f.name, bytes: f.bytes });
    }
  }
  return picked;
}

function placed(group, file, home) {
  const depth = home === undefined ? packageRoot(group, file) : home.split("/").length - 1;
  if (depth < 0) return null;
  const root = file.name.split("/").slice(0, depth).map((part) => `${part}/`).join("");
  return { place: file.name.slice(root.length), files: firstCode(group.filter((f) => f !== file), root) };
}

function besideGame(path, groups) {
  for (let at = parentOf(path); at !== null; at = parentOf(at)) {
    const name = nameOf(at).replace(/\\/g, "/"), folder = name.split("/").slice(0, -1).join("/");
    const group = groups.get(parentOf(at) ?? "");
    if (group && /(?:^|\/)game$/i.test(folder)) return { place: "game code.py", files: neighbours(group, folder.slice(0, -4)) };
  }
  return null;
}

const UNPACKED = "C:\\Users\\demo\\AppData\\Local\\Temp\\_MEI41202\\";

export function chooseToRun(report, contents, { limit = 4 } = {}) {
  const judged = new Map(report.files.map((file) => [file.path, file]));
  const groups = new Map();
  for (const [path, { bytes }] of contents) {
    const holder = parentOf(path) ?? "";
    if (!groups.has(holder)) groups.set(holder, []);
    groups.get(holder).push({ path, name: nameOf(path).replace(/\\/g, "/"), bytes });
  }
  const archiveWords = report.name.toLowerCase().replace(/\.[a-z0-9]{1,5}$/, "").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !/^(?:win|windows|x64|x86|setup|the|new|for|free|full)$/.test(word));
  const candidates = [];
  const isApp = (path) => path !== null && (["Android app", "Java program"].includes(judged.get(path)?.type) || isApp(parentOf(path)));
  for (const [holder, group] of groups) {
    if (holder && isApp(holder)) continue;
    const facts = (report.facts ?? []).filter((fact) => fact.name === holder);
    const mentioned = mentionedNames(group, facts);
    const installs = installers(group);
    const covered = new Set();
    const launchers = new Set(group.filter((file) => /\.(?:bat|cmd|ps1|vbs)$/i.test(file.name) && group.some((other) => /\.exe$/i.test(other.name) && mentioned.get(other.name) === file.name)));
    if (group.some((file) => MANIFEST.test(file.name))) {
      for (const plan of planRuns(group).programs) {
        if (!plan.parts) continue;
        for (const part of plan.parts) covered.add(part.bytes);
        candidates.push({ ...plan, path: holder ? `${holder}${LAST}${plan.name}` : plan.name, score: 45, why: "It is the script that the server starts" });
      }
    }
    for (const { name, parts, folder, score, why, module, reached } of extensionScripts(group)) {
      const near = neighbours(group, folder);
      for (const part of reached) covered.add(part.bytes);
      if (module && parts.length === 1) { candidates.push({ name: parts[0].name.split("/").pop(), path: parts[0].path, bytes: parts[0].bytes, place: parts[0].name.slice(folder.length), files: near.filter((f) => f.bytes !== parts[0].bytes), score, why }); covered.add(parts[0].bytes); continue; }
      for (const part of parts) covered.add(part.bytes);
      candidates.push({ name, path: holder ? `${holder}${LAST}${name}` : name, bytes: parts[0].bytes, parts: parts.map((part) => ({ name: part.name.slice(folder.length), bytes: part.bytes })), place: name, files: near, score, why });
    }
    const ofPython = isPythonPackage(group), plansOfPython = ofPython ? pythonPlans(group) : [];
    for (const { kind, root, covers, ...plan } of plansOfPython) candidates.push({ ...plan, path: holder ? `${holder}${LAST}${root}${plan.name}` : `${root}${plan.name}`, files: neighbours(group, root), score: kind === "startup" ? 80 : 60, ...(kind === "startup" ? { purpose: "install" } : {}), why: kind === "startup" ? "Python runs it by itself at every start" : "It uses every part of the package and starts its commands" });
    if (facts.some((fact) => fact.kind === "Python program packed with PyInstaller")) {
      const label = nameOf(holder).replace(/\\/g, "/").split("/").pop();
      const own = groups.get(parentOf(holder) ?? "")?.find((file) => file.path === holder);
      const around = own ? siblingsOf(groups.get(parentOf(holder) ?? ""), own) : [];
      const parts = group.map((file) => ({ name: `${UNPACKED}${file.name.replaceAll("/", "\\")}`, bytes: file.bytes }));
      for (const file of group.filter((f) => /^[^/]+\.pyc$/.test(f.name) && judged.has(f.path))) {
        covered.add(file.bytes);
        candidates.push({ name: file.name, path: file.path, bytes: file.bytes, place: label, files: [...parts.filter((part) => part.bytes !== file.bytes), ...around], score: 95, why: "It is the Python code inside the program" });
      }
      for (const file of group) if (/\.pyc$/.test(file.name)) covered.add(file.bytes);
    }
    const sources = new Set(group.map((file) => file.name));
    const largest = group.filter((file) => /\.exe$/i.test(file.name)).reduce((max, file) => (file.bytes.length > (max?.bytes.length ?? 0) ? file : max), null);
    for (const file of group) {
      if (covered.has(file.bytes) || MANIFEST.test(file.name) || !runnerFor(file.name, file.bytes) || isLibraryFile(file.bytes)) continue;
      const verdict = judged.get(file.path)?.verdict ?? "nothing";
      const label = file.name.split("/").pop();
      if (/\.py[co]$/i.test(label) && RANK[verdict] < 2 && holder && (ofPython || sources.has(file.name.replace(/__pycache__\//, "").replace(/(?:\.cpython-\d+(?:\.opt-\d)?)?\.py[co]$/i, ".py")))) continue;
      const program = file.bytes[0] === 0x4d && file.bytes[1] === 0x5a;
      if (LIBRARY.test(file.name) && RANK[verdict] < 2) continue;
      if (ofPython && RANK[verdict] < 2 && /\.pyw?$/i.test(label) && !installs.files.has(file) && !installs.imports.has(file) && (isSideFile(file.name) || plansOfPython.some(({ covers }) => covers.has(file.name)))) continue;
      if (/^(?:PKG-INFO|METADATA|README|LICEN[CS]E|CHANGE(?:S|LOG)|AUTHORS|COPYING|NEWS|HISTORY|MANIFEST)(?:\.\w+)?$/i.test(label) && holder && RANK[verdict] < 2) continue;
      if (/\.txt$/i.test(label) && RANK[verdict] < 2 && holder) continue;
      const signs = [
        [!holder, 100, "It is the file you gave"],
        [verdict === "danger", 60, "It has malware signs"],
        [verdict === "suspicious", 35, "It has some bad signs"],
        [installs.files.has(file), 70, "It runs by itself when you install the package"],
        [installs.editors.has(file), 100, "The editor starts it by itself"],
        [installs.mains.has(file), 45, "It is the start of the package"],
        [installs.imports.has(file), 40, "It runs by itself as soon as a program uses the package"],
        [launchers.has(file) && !HELPER.test(label), 75, "It starts a program in the archive"],
        [mentioned.has(file.name), 40, `${mentioned.get(file.name)?.split("/").pop() ?? "Another file"} starts it`],
        [/\.(?:pdf|docx?|xlsx?|png|jpe?g|mp4|txt)\s*\.\w{2,4}$/i.test(label), 35, "Its name pretends to be a document"],
        [STARTER.test(label.replace(/\.\w+$/, "")), 20, "Its name says that people start it"],
        [archiveWords.some((word) => label.toLowerCase().includes(word)), 15, "It has the same name as the archive"],
        [program, 30, "It is a Windows program"],
        [file === largest, 12, "It is the largest program in the archive"],
        [/\.(?:scr|com|pif)$/i.test(label), 20, "It is a program with an unusual file type"],
      ].filter(([applies]) => applies);
      const score = signs.reduce((sum, [, points]) => sum + points, 0) - (file.name.split("/").length - 1) * 3 - (file.path.split(LAST).length - 1) * 4 - (RANK[verdict] > 1 ? 0 : HELPER.test(label) ? 60 : SIDE_PROGRAM.test(label) ? 25 : 0);
      candidates.push({ name: label, path: file.path, bytes: file.bytes, file, group, home: installs.editors.get(file), score, ...(installs.files.has(file) || installs.imports.has(file) ? { purpose: "install" } : {}), why: signs[0]?.[2] ?? "It can run by itself" });
    }
  }
  for (const [holder, group] of groups) if (!(holder && isApp(holder))) for (const { file, command } of installers(group).commands) candidates.push({ name: "install command.cmd", path: `${file.path}${LAST}install command.cmd`, bytes: new TextEncoder().encode(`@echo off\r\n${forWindows(command)}\r\n`), file, group, score: 75, purpose: "install", why: "It runs by itself when you install the package" });
  const seen = new Set();
  const chosen = [];
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    const hash = judged.get(candidate.path)?.sha256 ?? candidate.path;
    if (seen.has(hash)) continue;
    seen.add(hash);
    if (chosen.length < limit) chosen.push(candidate);
  }
  return {
    programs: chosen.map(({ file, group, score, order, root, home, ...plan }) => ({ ...plan, ...(file && !plan.files && plan.name !== "install command.cmd" ? plan.name === "game code.py" ? besideGame(plan.path, groups) : placed(group, file, home) : null) })).map((plan, i) => ({ ...plan, bytes: own(plan.bytes), files: (plan.files ?? siblingsOf(chosen[i].group, chosen[i].file)).map((near) => ({ name: near.name, bytes: own(near.bytes) })) })),
    left: seen.size - chosen.length,
  };
}

export async function checkFiles(name, bytes, { passwords = [], onProgress, limit = 4 } = {}) {
  const contents = new Map();
  const report = await analyze(name, bytes, { passwords, ...(onProgress ? { onProgress } : {}), onFile: ({ path, type, bytes: content }) => contents.set(path, { type, bytes: content }) });
  const { programs, left } = chooseToRun(report, contents, { limit });
  return { report, tree: fileTree(report), programs, programsLeft: left };
}

export function flatten(tree) {
  return [tree, ...tree.children.flatMap(flatten)];
}
