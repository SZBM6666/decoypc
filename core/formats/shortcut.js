const LAUNCHERS = /(?:^|[\\/"\s])(powershell|pwsh|cmd|mshta|wscript|cscript|rundll32|regsvr32|certutil|bitsadmin|curl|forfiles|conhost|msiexec|wmic|hh|installutil|msbuild|scriptrunner|ssh|explorer)(?:\.exe)?["]?$/i;
const DOCUMENT_ICON = /\.(?:pdf|docx?|xlsx?|pptx?|txt|jpe?g|png|mp4|zip)$|(?:acrord32|acrobat|winword|excel|powerpnt|notepad|wordpad|msedge|chrome|firefox|foxit\w*|photoviewer|wordicon|xlicons)\.(?:exe|dll)$/i;
const DOCUMENT_NAME = /\.(?:pdf|docx?|xlsx?|pptx?|txt|jpe?g|png|gif|mp4|mp3|zip)\s*\.lnk$/i;

const ansi = (bytes) => {
  const end = bytes.indexOf(0);
  return new TextDecoder("windows-1252").decode(end < 0 ? bytes : bytes.subarray(0, end));
};
const wide = (bytes) => new TextDecoder("utf-16le").decode(bytes.subarray(0, bytes.length & ~1)).replace(/\0[\s\S]*$/, "");

function readItemList(bytes) {
  const parts = [];
  for (let at = 0; at + 2 <= bytes.length && parts.length < 64;) {
    const size = bytes[at] | (bytes[at + 1] << 8);
    if (size < 3 || at + size > bytes.length) break;
    const item = bytes.subarray(at + 2, at + size);
    const kind = item[0] & 0x70;
    if (kind === 0x20) parts.push(ansi(item.subarray(1, 4)).replace(/\\$/, ""));
    else if (kind === 0x30 || kind === 0x40) {
      const unicode = item[0] & 4;
      let name = unicode ? wide(item.subarray(12)) : ansi(item.subarray(12));
      for (let i = 14; i + 20 < item.length; i++) {
        if (item[i] === 4 && item[i + 1] === 0 && item[i + 2] === 0xef && item[i + 3] === 0xbe) {
          const version = item[i - 2] | (item[i - 1] << 8);
          const long = wide(item.subarray(i - 4 + (version >= 9 ? 46 : version >= 8 ? 42 : version >= 7 ? 38 : 20)));
          if (/^[^\x00-\x1f"<>|]{2,260}$/.test(long)) name = long;
          break;
        }
      }
      if (name) parts.push(name);
    }
    at += size;
  }
  return parts.join("\\");
}

export function parseShortcut(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 76) return null;
  const flags = view.getUint32(20, true);
  const result = { target: "", name: "", relativePath: "", workingFolder: "", arguments: "", icon: "", window: view.getUint32(60, true), appended: null };
  try {
    let at = 76;
    if (flags & 1) {
      const size = view.getUint16(at, true);
      result.target = readItemList(bytes.subarray(at + 2, at + 2 + size));
      at += 2 + size;
    }
    if (flags & 2) {
      const size = view.getUint32(at, true);
      const info = bytes.subarray(at, at + size);
      if (size >= 28 && info.length >= 28) {
        const field = (offset) => view.getUint32(at + offset, true);
        const base = field(8) & 1 ? ansi(info.subarray(field(16))) : "";
        const network = field(8) & 2 && field(20) + 20 < info.length ? ansi(info.subarray(field(20) + view.getUint32(at + field(20) + 8, true))) : "";
        const suffix = ansi(info.subarray(field(24)));
        const path = base ? base + suffix : network ? `${network}\\${suffix}` : "";
        if (path) result.target = path;
      }
      at += Math.max(4, size);
    }
    for (const [bit, key] of [[4, "name"], [8, "relativePath"], [16, "workingFolder"], [32, "arguments"], [64, "icon"]]) {
      if (!(flags & bit)) continue;
      const count = view.getUint16(at, true);
      const length = flags & 128 ? count * 2 : count;
      const raw = bytes.subarray(at + 2, at + 2 + length);
      result[key] = flags & 128 ? new TextDecoder("utf-16le").decode(raw) : new TextDecoder("windows-1252").decode(raw);
      at += 2 + length;
    }
    while (at + 4 <= bytes.length) {
      const size = view.getUint32(at, true);
      if (size < 4) { at += 4; break; }
      if (size >= 0x314 && at + size <= bytes.length) {
        const signature = view.getUint32(at + 4, true);
        const path = wide(bytes.subarray(at + 268, at + 788)) || ansi(bytes.subarray(at + 8, at + 268));
        if (signature === 0xa0000001 && path && (!result.target || flags & 0x200)) result.target = path;
        if (signature === 0xa0000007 && path && !result.icon) result.icon = path;
      }
      at += size;
    }
    if (at < bytes.length && bytes.length - at > 512) result.appended = bytes.subarray(at);
  } catch {
    result.damaged = true;
  }
  if (!result.target && result.relativePath) result.target = result.relativePath;
  return result;
}

export function judgeShortcut(name, link) {
  const signs = [];
  const launcher = link.target.match(LAUNCHERS)?.[1]?.toLowerCase();
  const padding = link.arguments.trimEnd().match(/[\s\u00a0\u2000-\u200f\u3000]{60,}(?=\S)/);
  if (padding) signs.push({ id: "shortcut-padding", evidence: [`${padding[0].length} blank characters before the command`] });
  const runs = launcher && launcher !== "explorer" && link.arguments.trim();
  if (runs && (DOCUMENT_ICON.test(link.icon.trim()) || DOCUMENT_NAME.test(name))) signs.push({ id: "shortcut-disguise", evidence: [link.icon || name, link.target] });
  const command = `${link.target} ${link.arguments}`.replace(/[\s\u00a0\u2000-\u200f\u3000]+/g, " ").trim();
  if (/\\\\[\w.-]+@(?:ssl|\d{2,5})\b|\\DavWWWRoot\\/i.test(command)) signs.push({ id: "remote-share", evidence: [command] });
  return { signs, command, launcher: runs ? launcher : null };
}

export function judgeInternetShortcut(text) {
  const field = (key) => text.match(new RegExp(`^[ \\t]{0,20}${key}[ \\t]{0,20}=[ \\t]{0,20}(.{1,4000})`, "im"))?.[1].trim().slice(0, 2000) ?? "";
  const url = field("URL");
  const signs = [];
  if (/^file:(?:\/\/|\\\\)[^/\\]*(?:\.[^/\\]+|@[^/\\]+)[/\\]/i.test(url) || /^(?:file:)?[/\\]{2,5}[\w.-]+(?:@\w+)?[/\\].*\.(?:exe|scr|bat|cmd|vbs|js|jse|wsf|hta|lnk|url|jar|msi|zip|ps1)$/i.test(url)) signs.push({ id: "remote-share", evidence: [url] });
  else if (/^https?:\/\/[^\s]+\.(?:exe|scr|bat|cmd|vbs|hta|msi|jar|ps1)(?:[?#]|$)/i.test(url)) signs.push({ id: "link-to-program", evidence: [url] });
  return { signs, url };
}
