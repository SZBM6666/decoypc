import { toLatin1 } from "../bytes.js";

const MAX_PARTS = 200;
const encode = (text) => new TextEncoder().encode(text);

function fromBase64(text) {
  try { return Uint8Array.from(atob(text.replace(/[^A-Za-z0-9+/]/g, "")), (c) => c.charCodeAt(0)); } catch { return null; }
}
const fromQuoted = (text) => Uint8Array.from(text.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), (c) => c.charCodeAt(0) & 255);

export function isMail(name, text) {
  const head = text.slice(0, 6000);
  return /\.(?:eml|mht|mhtml)$/i.test(name) || /^(?:[\w-]{2,40}:[^\n]*\r?\n(?:[ \t][^\n]*\r?\n)*){2,80}/.test(head) && /^MIME-Version:/im.test(head) && /^Content-Type:\s*multipart\//im.test(head);
}

export function readMail(text) {
  const files = [];
  const walk = (part, depth) => {
    if (depth > 8 || files.length >= MAX_PARTS) return;
    const gap = /\r?\n\r?\n/.exec(part);
    if (!gap) return;
    const head = part.slice(0, gap.index).replace(/\r?\n[ \t]+/g, " "), body = part.slice(gap.index + gap[0].length);
    const field = (key) => new RegExp(`^${key}:\\s*([^\\r\\n]*)`, "im").exec(head)?.[1] ?? "";
    const type = field("Content-Type"), boundary = /boundary\s*=\s*(?:"([^"]{1,200})"|([^\s;]{1,200}))/i.exec(type);
    if (/^multipart\//i.test(type) && boundary) {
      const mark = `--${boundary[1] ?? boundary[2]}`;
      for (const piece of body.split(mark).slice(1)) if (!piece.startsWith("--")) walk(piece.replace(/^[^\n]*\n/, ""), depth + 1);
      return;
    }
    const coding = field("Content-Transfer-Encoding").trim().toLowerCase();
    const bytes = coding === "base64" ? fromBase64(body) : coding === "quoted-printable" ? fromQuoted(body) : Uint8Array.from(body, (c) => c.charCodeAt(0) & 255);
    if (!bytes?.length) return;
    const named = /(?:file)?name\*?\s*=\s*(?:UTF-8'[^']*')?(?:"([^"]{1,300})"|([^\s;]{1,300}))/i.exec(`${field("Content-Disposition")}; ${type}`);
    let name = named?.[1] ?? named?.[2] ?? "";
    try { name = decodeURIComponent(name); } catch {}
    name = name.replace(/=\?[\w-]+\?B\?([^?]*)\?=/gi, (_, b) => new TextDecoder().decode(fromBase64(b) ?? new Uint8Array())).split(/[\\/]/).pop().replace(/[\x00-\x1f]/g, "");
    if (/^message\/rfc822/i.test(type)) { walk(toLatin1(bytes), depth + 1); return; }
    files.push({ name: name || (/^text\/html/i.test(type) ? `page ${files.length + 1}.html` : /^text\//i.test(type) ? `message ${files.length + 1}.txt` : `attachment ${files.length + 1}`), bytes });
  };
  walk(text, 0);
  return files;
}

export const isAr = (bytes) => toLatin1(bytes.subarray(0, 8)) === "!<arch>\n";
export function readAr(bytes) {
  const files = [];
  for (let at = 8; at + 60 <= bytes.length && files.length < 2000;) {
    const head = toLatin1(bytes.subarray(at, at + 60)), size = parseInt(head.slice(48, 58), 10);
    if (!Number.isFinite(size) || size < 0) break;
    const name = head.slice(0, 16).trim().replace(/\/$/, "");
    if (name && name !== "/") files.push({ name, bytes: bytes.subarray(at + 60, at + 60 + size) });
    at += 60 + size + (size & 1);
  }
  return files;
}

export function nameUnityFiles(files) {
  const paths = new Map();
  for (const file of files) if (/(?:^|\/)pathname$/.test(file.name)) paths.set(file.name.slice(0, -8), new TextDecoder().decode(file.bytes).split("\n")[0].trim());
  if (!paths.size) return files;
  return files.filter((f) => /(?:^|\/)asset$/.test(f.name) && paths.get(f.name.slice(0, -5))).map((f) => ({ ...f, name: paths.get(f.name.slice(0, -5)) }));
}

function lz4(input, size) {
  const out = new Uint8Array(size);
  let at = 0, to = 0;
  while (at < input.length) {
    const token = input[at++];
    let count = token >> 4;
    if (count === 15) { let more; do { more = input[at++]; count += more; } while (more === 255); }
    out.set(input.subarray(at, at + count).subarray(0, size - to), to);
    at += count; to += count;
    if (at >= input.length || to >= size) break;
    const back = input[at] | input[at + 1] << 8;
    at += 2;
    if (!back || back > to) return null;
    let length = (token & 15) + 4;
    if (length === 19) { let more; do { more = input[at++]; length += more; } while (more === 255); }
    for (let i = 0; i < length && to < size; i++, to++) out[to] = out[to - back];
  }
  return out;
}

export const isRobloxModel = (bytes) => toLatin1(bytes.subarray(0, 8)) === "<roblox!";
export function readRobloxModel(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = [];
  let skipped = 0;
  for (let at = 32; at + 16 <= bytes.length && files.length < 500;) {
    const kind = toLatin1(bytes.subarray(at, at + 4)), packed = view.getUint32(at + 4, true), size = view.getUint32(at + 8, true);
    const body = bytes.subarray(at + 16, at + 16 + (packed || size));
    at += 16 + (packed || size);
    if (kind === "END\0") break;
    if (kind !== "PROP" || size > 100 * 1024 * 1024) continue;
    if (packed && body[0] === 0x28 && body[1] === 0xb5) { skipped++; continue; }
    const data = packed ? lz4(body, size) : body;
    if (!data || data.length < 13) continue;
    const inner = new DataView(data.buffer, data.byteOffset, data.byteLength), length = inner.getUint32(4, true);
    if (length !== 6 || toLatin1(data.subarray(8, 14)) !== "Source" || data[14] !== 1) continue;
    for (let i = 15; i + 4 <= data.length;) {
      const count = inner.getUint32(i, true);
      const code = data.subarray(i + 4, i + 4 + count);
      if (code.length) files.push({ name: `script ${files.length + 1}.lua`, bytes: code.slice() });
      i += 4 + count;
    }
  }
  return { files, skipped };
}

const plainXml = (text) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, "&");
export function readRobloxText(text) {
  const files = [];
  for (const match of text.matchAll(/<(?:ProtectedString|string) name="Source">(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\//g)) {
    const code = match[1] ?? plainXml(match[2]);
    if (code.trim() && files.length < 500) files.push({ name: `script ${files.length + 1}.lua`, bytes: encode(code) });
  }
  return files;
}

const MAGIC = [[/^UEsDB/, "zip"], [/^TV[opqr]/, "exe"], [/^UmFyIR/, "rar"], [/^N3q8ry/, "7z"], [/^0M8R4KGx/, "msi"], [/^TAAAAAEUAg/, "lnk"]];
export function readBuiltFile(text) {
  if (!/createObjectURL|msSaveOrOpenBlob|msSaveBlob|data:application\//i.test(text) || !/\batob\b|Uint8Array|data:application\//i.test(text)) return null;
  const starts = /\.click\s*\(\s*\)|msSave(?:OrOpen)?Blob|dispatchEvent|location(?:\.href)?\s*=/i.test(text);
  const name = /\.download\s*=\s*["'`]([^"'`]{1,200})|setAttribute\s*\(\s*["']download["']\s*,\s*["'`]([^"'`]{1,200})|msSave(?:OrOpen)?Blob\s*\([^,]{1,80},\s*["'`]([^"'`]{1,200})|\bdownload\s*=\s*["']([^"'>]{1,200})/i.exec(text);
  for (const match of text.matchAll(/["'`,]((?:UEsDB|TV[opqr]|UmFyIR|N3q8ry|0M8R4KGx|TAAAAAEUAg)[A-Za-z0-9+/]{100,}={0,2})/g)) {
    const bytes = fromBase64(match[1]);
    if (!bytes) continue;
    const label = name?.slice(1).find(Boolean)?.split(/[\\/]/).pop() ?? `file.${MAGIC.find(([test]) => test.test(match[1]))[1]}`;
    return { file: { name: label, bytes }, starts };
  }
  return null;
}
