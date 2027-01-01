import { indexOf, toLatin1, toUtf8 } from "../bytes.js";

export const RUNNABLE = /\.(?:exe|scr|com|pif|bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta|msi|lnk|jar|chm|url|dll|iso|img)$/i;
const MICROSOFT = /^https?:\/\/(?:[\w.-]+\.)?(?:sharepoint\.com|officeapps\.live\.com|office\.com|office\.net|microsoft\.com|live\.com)\//i;

export function judgeMacros(modules, texts) {
  const text = texts.join("\n");
  const signs = [];
  const starts = text.match(/\bSub\s+(Auto_?Open|AutoExec|AutoNew|AutoClose|Auto_Close|Document_Open|Document_Close|Document_New|Workbook_Open|Workbook_Activate|Workbook_BeforeClose|\w{1,60}_(?:Layout|Painted|Painting))\b/i);
  const runs = text.match(/\bShell\s*\(?\s*["'\w]|\bWScript\.Shell\b|\bShell\.Application\b|\bWin32_Process\b|\bCreateProcess[AW]?\b|\bShellExecute[AW]?\b|\bCreateThread\b/i);
  const downloads = text.match(/\bURLDownloadToFile[AW]?\b|\b(?:MSXML2\.\w*XMLHTTP|Microsoft\.XMLHTTP|WinHttp\.WinHttpRequest|InternetOpenUrl|InternetReadFile)\b|\bDownload(?:String|File|Data)\b|\bInvoke-WebRequest\b|\bmshta\b[^\n]{0,40}https?:|\bcertutil\b[^\n]{0,80}https?:/i);
  if (starts && runs && downloads) signs.push({ id: "macro-remote", evidence: [starts[0], runs[0], downloads[0]] });
  else if (starts && runs) signs.push({ id: "macro-runs", evidence: [starts[0], runs[0]] });
  return signs;
}

export function inspectOfficeParts(files) {
  const signs = [];
  const notes = [];
  for (const file of files) {
    if (!file.bytes || file.bytes.length > 60 * 1024 * 1024) continue;
    const name = file.name;
    if (/\.rels$/i.test(name)) {
      for (const [tag] of toUtf8(file.bytes).matchAll(/<Relationship\b[^>]{1,4000}>/g)) {
        if (!/TargetMode\s*=\s*["']External/i.test(tag)) continue;
        const target = (tag.match(/\bTarget\s*=\s*["']([^"']{1,2000})/i)?.[1] ?? "").replaceAll("&amp;", "&");
        const kind = tag.match(/\bType\s*=\s*["'][^"']*\/(\w+)["']/i)?.[1] ?? "";
        const remote = /^(?:mhtml:|https?:)/i.test(target) && !MICROSOFT.test(target) || /^(?:file:)?[\\/]{2,5}[\w-]+(?:\.[\w-]+)+(?:@\w+)?[\\/]/i.test(target) && !/^file:\/\/\/\w:/i.test(target);
        if (/^(?:attachedTemplate|frame|subDocument)$/i.test(kind) && remote) signs.push({ id: "remote-template", source: name, evidence: [target] });
        if (/^oleObject$/i.test(kind) && remote) signs.push({ id: "remote-object", source: name, evidence: [target] });
        if (/^ms-msdt:|^search-ms:/i.test(target)) signs.push({ id: "remote-object", source: name, evidence: [target] });
      }
    } else if (/^word\/(?:document|header\d*|footer\d*|footnotes)\.xml$/i.test(name)) {
      const fields = [...toUtf8(file.bytes).matchAll(/<w:instrText[^>]{0,200}>([^<]{0,4000})</g)].map((m) => m[1]).join("");
      const command = fields.match(/\bDDE(?:AUTO)?\b[^\n]{0,300}/i)?.[0].replaceAll("&quot;", '"');
      if (command && /cmd|powershell|mshta|wscript|rundll32/i.test(command)) signs.push({ id: "document-command", source: name, evidence: [command] });
    } else if (/^xl\/externalLinks\/[^/]+\.xml$/i.test(name)) {
      const service = toUtf8(file.bytes).match(/ddeService\s*=\s*["'](cmd|powershell|mshta|wscript|cscript|rundll32|msexcel)[^"']{0,40}["'][^>]{0,2000}/i);
      if (service && !/^msexcel/i.test(service[1])) signs.push({ id: "document-command", source: name, evidence: [service[0]] });
    } else if (/^xl\/macrosheets\//i.test(name) && !notes.length) notes.push("old-macros");
  }
  return { signs, notes };
}

export function readRtf(bytes) {
  const text = toLatin1(bytes.subarray(0, 60 * 1024 * 1024));
  const signs = [];
  const files = [];
  const template = text.match(/\\\*\s{0,4}\\template\s{1,4}([^{}]{0,2000})/i)?.[1];
  if (template) {
    const plain = template.replace(/\\u(-?\d{1,6})\s?\??/g, (_, n) => String.fromCharCode(n & 0xffff)).replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (/^\s*(?:https?:|\\\\[\w-]+\.)/i.test(plain) && !MICROSOFT.test(plain.trim())) signs.push({ id: "remote-template", evidence: [plain.trim()] });
  }
  let next = 0;
  const updates = /\\objupdate\b/.test(text);
  for (let at = text.indexOf("\\objdata"); at >= 0 && files.length < 50; at = text.indexOf("\\objdata", next)) {
    let digits = "";
    let depth = 0;
    const end = Math.min(text.length, at + 40 * 1024 * 1024);
    const parts = [];
    let i = at + 8;
    for (; i < end; i++) {
      const c = text.charCodeAt(i);
      if (c === 123) depth++;
      else if (c === 125) { if (--depth < 0) break; }
      else if (c === 92) {
        while (i + 1 < end && /[a-z*]/i.test(text[i + 1])) i++;
        while (i + 1 < end && /[-\d]/.test(text[i + 1])) i++;
      } else if ((c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)) {
        digits += text[i];
        if (digits.length > 65536) { parts.push(digits); digits = ""; }
      }
    }
    parts.push(digits);
    next = i;
    const hex = parts.join("");
    const data = new Uint8Array(hex.length >> 1);
    for (let i = 0; i < data.length; i++) data[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const head = toLatin1(data.subarray(0, 200));
    if (updates && /Equation\.[23]/i.test(head + toLatin1(data.subarray(0, 4096)))) signs.push({ id: "equation-object", evidence: ["Equation.3", "\\objupdate"] });
    const compound = indexOf(data, [0xd0, 0xcf, 0x11, 0xe0]);
    if (compound >= 0) {
      const link = toLatin1(data.subarray(compound)).replace(/\0/g, "").match(/https?:\/\/[\x21-\x7e]{6,500}/)?.[0];
      if (/OLE2Link/i.test(head) && link) signs.push({ id: "remote-object", evidence: [link] });
      files.push({ name: "embedded object", bytes: data.subarray(compound) });
    } else if (/Package/i.test(head)) {
      const packaged = readLoosePackage(data);
      if (packaged) files.push(packaged);
    }
  }
  return { signs, files };
}

function readLoosePackage(data) {
  const marker = indexOf(data, [0x50, 0x61, 0x63, 0x6b, 0x61, 0x67, 0x65, 0]);
  if (marker < 0) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let at = marker + 8 + 8 + 4 + 2;
  const string = () => {
    const from = at;
    while (at < data.length && data[at]) at++;
    return toLatin1(data.subarray(from, at++));
  };
  const label = string();
  const path = string();
  at += 4;
  if (at + 4 > data.length) return null;
  at += 4 + view.getUint32(at, true);
  if (at + 4 > data.length) return null;
  const size = view.getUint32(at, true);
  return { name: (label || path || "object").split(/[\\/]/).pop().slice(0, 120), bytes: data.subarray(at + 4, at + 4 + size) };
}

const ONENOTE = [0xe4, 0x52, 0x5c, 0x7b, 0x8c, 0xd8, 0xa7, 0x4d];
const ONENOTE_FILE = [0xe7, 0x16, 0xe3, 0xbd, 0x65, 0x26, 0x11, 0x45, 0xa4, 0xc4, 0x8d, 0x4d, 0x0b, 0x7a, 0x9e, 0xac];

export const isOneNote = (bytes) => ONENOTE.every((b, i) => bytes[i] === b);

export function guessName(bytes) {
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return "program.exe";
  if (bytes[0] === 0x4c && bytes[1] === 0 && bytes[4] === 1 && bytes[5] === 0x14) return "shortcut.lnk";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "archive.zip";
  if (bytes[0] === 0x49 && bytes[1] === 0x54 && bytes[2] === 0x53 && bytes[3] === 0x46) return "help file.chm";
  const text = toLatin1(bytes.subarray(0, 4000));
  if (/\0{2}/.test(text)) return null;
  if (/<hta:application/i.test(text) || /<script[^>]{0,80}(?:vbscript|jscript)/i.test(text)) return "script.hta";
  if (/^\s*@?echo off|^\s*(?:start|set|powershell|cmd)\b/im.test(text)) return "script.bat";
  if (/\bWScript\.|\bCreateObject\s*\(/i.test(text)) return "script.vbs";
  if (/\$\w+\s*=|\bInvoke-|\bNew-Object\b/i.test(text)) return "script.ps1";
  return null;
}

export function readOneNote(bytes) {
  const files = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = indexOf(bytes, ONENOTE_FILE); at >= 0 && files.length < 200; at = indexOf(bytes, ONENOTE_FILE, at + 16)) {
    if (at + 36 > bytes.length) break;
    const size = Math.min(view.getUint32(at + 16, true), bytes.length - at - 36);
    const content = bytes.subarray(at + 36, at + 36 + size);
    const name = guessName(content);
    if (name) files.push({ name, bytes: content });
  }
  return files;
}
