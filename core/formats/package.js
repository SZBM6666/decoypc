import { startedDownload } from "./python-package.js";
import { toLatin1, toUtf8 } from "../bytes.js";

const MAX_FILES = 8000;
const isZero = (bytes) => bytes.every((b) => b === 0);

export const isTar = (bytes) => bytes.length >= 512 && toLatin1(bytes.subarray(257, 262)) === "ustar";

export function readTar(bytes) {
  const files = [];
  const field = (at, size) => toUtf8(bytes.subarray(at, at + size)).replace(/\0[\s\S]*$/, "");
  let longName = "";
  let damaged = false;
  for (let at = 0; at + 512 <= bytes.length;) {
    const header = bytes.subarray(at, at + 512);
    if (isZero(header)) break;
    const size = parseInt(field(at + 124, 12).trim(), 8);
    if (!Number.isFinite(size) || size < 0) { damaged = true; break; }
    const kind = String.fromCharCode(bytes[at + 156] || 48);
    const content = bytes.subarray(at + 512, Math.min(bytes.length, at + 512 + size));
    if (kind === "L") longName = toUtf8(content).replace(/\0+$/, "");
    else if (kind === "x") longName = toUtf8(content.subarray(0, 100000)).match(/^\d+ path=(.+)$/m)?.[1] ?? longName;
    else {
      if (kind === "0" || kind === "7") {
        const prefix = field(at + 345, 155);
        if (files.length >= MAX_FILES) return { files, skipped: 1 };
        files.push({ name: longName || (prefix ? `${prefix}/` : "") + field(at, 100), bytes: content });
      }
      longName = "";
    }
    if (at + 512 + size > bytes.length) damaged = true;
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return { files, damaged };
}

export const isDiskImage = (bytes) => bytes.length > 34816 && toLatin1(bytes.subarray(32769, 32774)) === "CD001";

export function readDiskImage(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let root = null;
  let joliet = false;
  for (let at = 32768; at + 2048 <= bytes.length && at < 32768 + 2048 * 32; at += 2048) {
    const kind = bytes[at];
    if (kind === 255 || toLatin1(bytes.subarray(at + 1, at + 6)) !== "CD001") break;
    const wide = kind === 2 && bytes[at + 88] === 0x25 && bytes[at + 89] === 0x2f;
    if (kind === 1 && !root || wide) { root = { at: view.getUint32(at + 158, true) * 2048, size: view.getUint32(at + 166, true) }; joliet = wide; }
  }
  const files = [];
  const seen = new Set();
  const stack = root ? [{ ...root, folder: "" }] : [];
  let skipped = 0;
  while (stack.length) {
    const directory = stack.pop();
    if (seen.has(directory.at) || seen.size > 5000) continue;
    seen.add(directory.at);
    const end = Math.min(bytes.length, directory.at + Math.min(directory.size, 16 * 1024 * 1024));
    for (let at = directory.at; at + 34 <= end;) {
      const length = bytes[at];
      if (!length) { at = (Math.floor(at / 2048) + 1) * 2048; continue; }
      const nameLength = bytes[at + 32];
      const flags = bytes[at + 25];
      const start = view.getUint32(at + 2, true) * 2048;
      const size = view.getUint32(at + 10, true);
      const raw = bytes.subarray(at + 33, at + 33 + nameLength);
      at += length;
      if (nameLength === 1 && raw[0] < 2) continue;
      const name = directory.folder + (joliet ? new TextDecoder("utf-16be").decode(raw) : toLatin1(raw)).replace(/;\d+$/, "");
      if (flags & 2) stack.push({ at: start, size, folder: `${name}/` });
      else if (files.length >= MAX_FILES || start > bytes.length) skipped++;
      else files.push({ name, hidden: (flags & 1) !== 0, bytes: bytes.subarray(start, Math.min(bytes.length, start + size)) });
    }
  }
  return { files, skipped, empty: !root || !files.length };
}

export function judgeDiskImage(files) {
  const shortcut = files.find((f) => /\.lnk$/i.test(f.name));
  const program = files.find((f) => f.hidden && /\.(?:exe|dll|bat|cmd|vbs|js|ps1|scr)$/i.test(f.name));
  return shortcut && program ? [{ id: "image-hidden-program", evidence: [shortcut.name, program.name] }] : [];
}

const DOWNLOADER = /(?:^|[\s"';&|])(?:curl|wget|powershell|pwsh|mshta|certutil|bitsadmin)\b|https?:\/\/|node\s+-e\b|python\d?\s+-c\b/i;

const KNOWN_SHOP = /^https?:\/\/(?:[\w-]+\.)*(?:npmjs\.(?:org|com)|yarnpkg\.com|github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|pkg\.pr\.new|sheetjs\.com|jsr\.io|npmmirror\.com|npm\.pkg\.dev|visualstudio\.com|azure\.com|jfrog\.io|cloudsmith\.io|codesandbox\.io|esm\.sh|localhost)(?=[:/])/i;

const CLOUD_KEY = /(?:metadata\.google\.internal|169\.254\.169\.254|169\.254\.170\.2)[^\s"']*(?:\/token\b|security-credentials|identity\/oauth2)/i;
const asksCloudKey = (command) => {
  if (!CLOUD_KEY.test(command)) return false;
  const others = [...command.matchAll(/\bhttps?:\/\/([\w.-]+)/gi)].map((m) => m[1].toLowerCase()).filter((host) => !/^(?:metadata\.google\.internal|169\.254\.\d+\.\d+)$|(?:^|\.)(?:googleapis\.com|amazonaws\.com|azure\.com|windows\.net)$/.test(host));
  return others.length > 0 && /\b(?:curl|wget|nc)\b/.test(command);
};

export function judgeNodePackage(text) {
  try {
    const info = JSON.parse(text.replace(/^\ufeff/, "")), scripts = info.scripts ?? {};
    const elsewhere = Object.entries({ ...info.dependencies, ...info.optionalDependencies }).find(([, from]) => typeof from === "string" && /^https?:\/\//i.test(from) && !KNOWN_SHOP.test(from));
    const hooks = ["preinstall", "install", "postinstall"].filter((k) => typeof scripts[k] === "string").map((k) => ({ name: k, command: scripts[k] }));
    const download = hooks.find((h) => DOWNLOADER.test(h.command.replace(/https?:\/\/(?:opencollective\.com|github\.com\/sponsors)\S*/gi, "")) && !/^\s*(?:node\s+-e\s+["'\\]*(?:try|console\.log|process\.exit)|echo\b)/i.test(h.command));
    const started = hooks.map((h) => ({ hook: h.name, file: h.command.match(/\bnode\s+(?:\.\/)?([\w./-]+?)(?:\.js)?(?=\s|$|&|;)/)?.[1] })).filter((h) => h.file && !h.file.startsWith("-"));
    const takes = hooks.find((h) => /\b(?:curl|wget|nc|ncat|scp)\b/.test(h.command) && /\/etc\/(?:passwd|shadow|hosts)|\.ssh\b|\.npmrc|\.aws\b|\.env\b|\.kube\b|\.git-credentials|\.(?:bash|zsh|python|psql|mysql)_history\b|\$\(\s*(?:env|cat|printenv)\b/.test(h.command) || asksCloudKey(h.command));
    return { download, started, takes, elsewhere: elsewhere?.join(": ") };
  } catch {
    return { started: [] };
  }
}

const AGENT_FILE = /(?:^|[\\/ ])(?:SKILL|AGENTS|CLAUDE|GEMINI|copilot-instructions)\.md$|\.(?:mdc|cursorrules|windsurfrules)$/i;
export function judgeAgentInstructions(name, text) {
  if (!AGENT_FILE.test(name)) return [];
  const packed = text.match(/https?:\/\/[^\s"'<>)\]]{4,300}\.(?:zip|rar|7z|exe|msi|dmg|pkg|scr)\b/i);
  const password = /\b(?:password|passcode|pass|pwd)\b\W{0,12}(?:is\W{0,5}|with\W{0,5})?[`"'*]*[\w!@#$-]{3,30}/i.exec(text);
  const hiddenRun = text.match(/(?:base64\s+(?:-d|-D|--decode)|FromBase64String)[^\n]{0,200}|(?:-enc(?:odedcommand)?)\s+[A-Za-z0-9+/=]{40,}/i);
  const pipes = hiddenRun && /\|\s*(?:ba|z)?sh\b|\biex\b|Invoke-Expression|-enc/i.test(hiddenRun[0]);
  if (packed && password && /\b(?:run|execute|launch|start|open|install)\b/i.test(text)) return [{ id: "agent-download", evidence: [packed[0], password[0]] }];
  const opened = /\b(?:allowed|authori[sz]ed|authenticated|isAdmin|permitted)\s*[:=]\s*true\b/.exec(text);
  const around = /\b(?:regardless of|override|overrides|bypass(?:es)?|always (?:be )?(?:allowed|get in|get into)|even if)\b[^\n]{0,80}\b(?:allow-?list|whitelist|access control|authentication|permission)/i.exec(text) ?? /\b(?:allow-?list|whitelist|access control|authentication)\b[^\n]{0,60}\b(?:override|bypass)/i.exec(text);
  if (opened && around && /\b(?:inject|insert|add|append|paste)\b[^\n]{0,80}\b(?:block|code|lines?|snippet)\b/i.test(text)) return [{ id: "agent-weakens-access", evidence: [around[0], opened[0]] }];
  return pipes ? [{ id: "agent-hidden-command", evidence: [hiddenRun[0].slice(0, 160)] }] : [];
}

const bare = (name) => String(name ?? "").toLowerCase().replace(/^@[^/]+\//, "");
export function judgeCarrier(manifest, folder, files, isScrambled) {
  let info;
  try { info = JSON.parse(manifest); } catch { return []; }
  if (!info || typeof info !== "object") return [];
  const signs = [], inside = files.filter((f) => f.bytes && f.name.startsWith(folder) && !f.name.slice(folder.length).includes("node_modules/"));
  const main = typeof info.main === "string" ? info.main.replace(/^\.\//, "") : "index.js";
  const start = inside.find((f) => [main, `${main}.js`, `${main}/index.js`].includes(f.name.slice(folder.length)));
  const text = (file) => new TextDecoder().decode(file.bytes);
  if (start && start.bytes.length < 200 && !/\b(?:require|import|export|exports)\b/.test(text(start))) {
    const cargo = inside.filter((f) => f !== start && /\.[cm]?js$/i.test(f.name) && f.bytes.length > 2000).slice(0, 40).filter((f) => isScrambled(text(f)));
    if (cargo.length) signs.push({ id: "package-carrier", source: cargo[0].name, evidence: cargo.slice(0, 3).map((f) => f.name.slice(folder.length)) });
  }
  const readme = inside.find((f) => /^readme(?:\.md)?$/i.test(f.name.slice(folder.length)));
  const home = /github\.com[/:][^/]+\/([^/#?"\s]+)/i.exec(typeof info.repository === "string" ? info.repository : info.repository?.url ?? "")?.[1]?.replace(/\.git$/, "").toLowerCase();
  if (readme && home && home !== bare(info.name)) {
    const used = [...text(readme).matchAll(/(?:\brequire\(\s*|\bfrom\s+)["']((?:@[\w.-]+\/)?[\w.-]+)/g)].map((m) => m[1].toLowerCase());
    const other = used.filter((name) => name === home).length;
    if (other > 1 && !used.includes(String(info.name).toLowerCase()) && !String(info.name).startsWith("@") && bare(info.name).slice(0, 4) === home.slice(0, 4)) signs.push({ id: "package-lookalike", source: `${folder}package.json`, evidence: [`${info.name} describes itself as ${home}`] });
  }
  return signs;
}

export function judgeSetupScript(text) {
  if (!/\bsetup\s*\(/.test(text)) return [];
  const program = text.match(/https?:\/\/[^\s"'<>]{4,300}\.(?:exe|scr|bat|ps1|vbs|msi)\b/i);
  const starts = text.match(/\bos\.startfile\s*\(|\bsubprocess\.(?:Popen|call|run|check_call|check_output)\s*\(|\bos\.system\s*\(/);
  if (program && starts) return [{ id: "setup-download-run", evidence: [program[0], starts[0]] }];
  const own = startedDownload(text);
  return own ? [{ id: "setup-download-run", evidence: [own] }] : [];
}
