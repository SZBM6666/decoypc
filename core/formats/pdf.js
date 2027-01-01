import { toLatin1 } from "../bytes.js";
import { inflatePartial } from "./inflate.js";

const MAX_OBJECTS = 200000;
const MAX_UNPACKED = 96 * 1024 * 1024;

const plainNames = (text) => (text.includes("#") ? text.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : text);

function readString(text, at, budget = { left: 4 * 1024 * 1024 }) {
  if (text[at] === "<") {
    const end = text.indexOf(">", at);
    const hex = text.slice(at + 1, end < 0 ? text.length : end).replace(/[^0-9a-f]/gi, "");
    return finish(hex.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16))));
  }
  let depth = 1;
  const out = [];
  for (let i = at + 1; i < text.length && budget.left-- > 0; i++) {
    const c = text[i];
    if (c === "\\") {
      const next = text[++i];
      const octal = text.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0];
      if (octal) { out.push(String.fromCharCode(parseInt(octal, 8) & 255)); i += octal.length - 1; }
      else if (next === "\r" || next === "\n") { if (next === "\r" && text[i + 1] === "\n") i++; }
      else out.push({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[next] ?? next ?? "");
      continue;
    }
    if (c === "(") depth++;
    if (c === ")" && --depth === 0) break;
    out.push(c);
  }
  return finish(out.join(""));
}
const finish = (raw) => {
  if (!raw.startsWith("\xfe\xff")) return raw;
  let out = "";
  for (let i = 2; i + 1 < raw.length; i += 2) out += String.fromCharCode((raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1));
  return out;
};

function decodeStream(dictionary, body, room) {
  const filters = [...(dictionary.match(/\/(?:Filter|F)\s*(\[[^\]]{0,300}\]|\/\w+)/)?.[1] ?? "").matchAll(/\/(\w+)/g)].map((m) => m[1]);
  let data = body;
  for (const filter of filters) {
    if (/^(?:FlateDecode|Fl)$/.test(filter)) {
      const zlib = (data[0] & 15) === 8 && ((data[0] << 8) | data[1]) % 31 === 0;
      data = inflatePartial(zlib ? data.subarray(2) : data, room).bytes;
    } else if (/^(?:ASCIIHexDecode|AHx)$/.test(filter)) {
      const hex = toLatin1(data).split(">")[0].replace(/[^0-9a-f]/gi, "");
      data = Uint8Array.from({ length: hex.length >> 1 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
    } else if (/^(?:ASCII85Decode|A85)$/.test(filter)) {
      const out = [];
      let group = [];
      for (const b of data) {
        if (b === 0x7e) break;
        if (b === 0x7a && !group.length) { out.push(0, 0, 0, 0); continue; }
        if (b < 33 || b > 117) continue;
        group.push(b - 33);
        if (group.length === 5) {
          const value = group.reduce((sum, d) => sum * 85 + d, 0);
          out.push((value / 0x1000000) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
          group = [];
        }
      }
      if (group.length > 1) {
        const keep = group.length - 1;
        while (group.length < 5) group.push(84);
        const value = group.reduce((sum, d) => sum * 85 + d, 0);
        out.push(...[(value / 0x1000000) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].slice(0, keep));
      }
      data = Uint8Array.from(out);
    } else return null;
  }
  return data;
}

export function readPdf(bytes) {
  const text = toLatin1(bytes);
  const result = { scripts: [], files: [], signs: [], encrypted: false, automatic: false };
  const pieces = [];
  const streams = new Map();
  let unpacked = 0;
  const budget = { left: 8 * 1024 * 1024 };
  const positions = {};
  const nextOf = (word, from) => {
    if (!(positions[word] >= from)) {
      const found = text.indexOf(word, from);
      positions[word] = found < 0 ? Infinity : found;
    }
    return positions[word];
  };
  const marker = /(\d{1,10})\s{1,8}\d{1,5}\s{1,8}obj\b/g;
  let match = marker.exec(text);
  for (let count = 0; match && count < MAX_OBJECTS; count++) {
    const from = marker.lastIndex;
    const id = match[1];
    match = marker.exec(text);
    const end = Math.min(nextOf("endobj", from), match?.index ?? Infinity, text.length);
    const streamAt = nextOf("stream", from);
    if (streamAt >= end) { pieces.push([id, text.slice(from, Math.min(end, from + 4 * 1024 * 1024))]); continue; }
    const dictionary = plainNames(text.slice(from, Math.min(streamAt, from + 100000)));
    pieces.push([id, dictionary]);
    let start = streamAt + 6;
    if (text[start] === "\r") start++;
    if (text[start] === "\n") start++;
    const length = Number(dictionary.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1] ?? 0);
    const stop = length && /^\s{0,4}endstream/.test(text.slice(start + length, start + length + 14)) ? start + length : Math.min(nextOf("endstream", start), text.length);
    if (match && match.index < stop) { marker.lastIndex = stop; match = marker.exec(text); }
    if (/\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType)\b|\/FontFile|\/Length1\b/.test(dictionary)) continue;
    const entry = { dictionary, body: bytes.subarray(start, stop) };
    streams.set(id, entry);
    if (/\/Type\s*\/ObjStm\b/.test(dictionary) && unpacked < MAX_UNPACKED) {
      const data = decodeStream(dictionary, entry.body, MAX_UNPACKED - unpacked);
      if (data) { unpacked += data.length; pieces.push(["", toLatin1(data)]); }
    }
  }
  for (let at = text.indexOf("trailer"); at >= 0; at = text.indexOf("trailer", at + 7)) pieces.push(["", text.slice(at, at + 2000)]);
  const readStream = (id) => {
    const entry = streams.get(id);
    if (!entry || unpacked >= MAX_UNPACKED) return null;
    const data = decodeStream(entry.dictionary, entry.body, MAX_UNPACKED - unpacked);
    unpacked += data?.length ?? 0;
    return data;
  };

  const names = new Map();
  for (const [, raw] of pieces) {
    const piece = plainNames(raw);
    if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(piece)) result.encrypted = true;
    if (/\/OpenAction\b|\/AA\s*<</.test(piece)) result.automatic = true;
    for (const match of piece.matchAll(/\/JS\s{0,8}(?:(\d+)\s+\d+\s+R|(?=[(<]))/g)) {
      if (result.scripts.length >= 500) break;
      if (match[1]) { const data = readStream(match[1]); if (data) result.scripts.push(finish(toLatin1(data))); }
      else result.scripts.push(readString(raw.length === piece.length ? raw : piece, match.index + match[0].length, budget));
    }
    if (/\/S\s*\/Launch\b/.test(piece)) {
      const strings = [...piece.matchAll(/\/(?:F|P|D|UF)\s{0,8}(?=[(<](?!<))/g)].slice(0, 20).map((m) => readString(piece, m.index + m[0].length, budget));
      const command = strings.join(" ").trim();
      if (/\b(?:cmd|powershell|mshta|wscript|cscript|rundll32|regsvr32|certutil)\b|\.(?:exe|bat|cmd|vbs|js|hta|ps1|scr|lnk|jar)\b/i.test(command)) result.signs.push({ id: "pdf-launch", evidence: [command] });
    }
    for (const match of piece.matchAll(/\/EF\s{0,8}<<[^>]{0,200}?\/(?:UF|F)\s+(\d+)\s+\d+\s+R/g)) {
      const near = piece.slice(Math.max(0, match.index - 1500), match.index + 1500);
      const label = near.match(/\/(?:UF|F)\s{0,8}(?=[(<](?!<))/);
      names.set(match[1], label ? readString(near, label.index + label[0].length, budget) : "attachment");
    }
  }
  for (const [id, { dictionary }] of streams) if (/\/Type\s*\/EmbeddedFile\b/.test(dictionary) && !names.has(id)) names.set(id, "attachment");
  for (const [id, name] of [...names].slice(0, 100)) {
    const data = readStream(id);
    if (data?.length) result.files.push({ name: name.split(/[\\/]/).pop().replace(/[\x00-\x1f]/g, "").slice(0, 120) || "attachment", bytes: data });
  }
  const web = result.automatic && result.scripts.map((s) => s.match(/\b(?:launchURL|getURL|submitForm)\s{0,4}\(\s{0,4}(?:\{\s{0,4}cURL\s{0,4}:\s{0,4})?["'](https?:[^"']{4,400})/i)?.[1]).find(Boolean);
  if (web) result.signs.push({ id: "pdf-opens-web", evidence: [web] });
  const opens = result.scripts.find((s) => /exportDataObject\s{0,4}\([^)]{0,300}nLaunch\s{0,4}["']?\s{0,4}:\s{0,4}["']?[12]/.test(s));
  if (opens && result.files.length) result.signs.push({ id: "pdf-opens-file", evidence: [opens.match(/exportDataObject[^;]{0,200}/)[0]] });
  return result;
}
