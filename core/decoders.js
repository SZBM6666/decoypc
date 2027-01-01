import { toLatin1 } from "./bytes.js";

const printable = (b) => (b >= 32 && b < 127) || b === 9 || b === 10 || b === 13;

const mostlyText = (bytes) => bytes.filter(printable).length > bytes.length * 0.9;

export function decodeInlineXor(pe) {
  if (!pe.is64) return [];
  const found = [];
  for (const section of pe.sections.filter((s) => s.executable)) {
    const code = pe.read(section.rva, Math.min(section.virtualSize || section.rawSize, section.rawSize));
    if (!code) continue;
    const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
    const isLea = (i) => (code[i] === 0x48 || code[i] === 0x4c) && code[i + 1] === 0x8d && (code[i + 2] & 0xc7) === 0x05;
    for (let i = 0; i + 40 < code.length; i++) {
      if (!isLea(i)) continue;
      let second = -1;
      for (let j = i + 7; j <= i + 14; j++) if (isLea(j)) { second = j; break; }
      if (second < 0) continue;
      let length = 0;
      let mask = 0;
      let xor = false;
      for (let j = second + 7; j < Math.min(second + 48, code.length - 8); j++) {
        const rex = code[j] >= 0x48 && code[j] <= 0x4f;
        if (!length && rex && code[j + 1] === 0x83 && (code[j + 2] & 0xf8) === 0xf8) length = code[j + 3];
        else if (!length && rex && code[j + 1] === 0x81 && (code[j + 2] & 0xf8) === 0xf8) length = view.getUint32(j + 3, true);
        else if (!length && code[j] === 0x48 && code[j + 1] === 0x3d) length = view.getUint32(j + 2, true);
        if (!mask && code[j] === 0x83 && (code[j + 1] & 0xf8) === 0xe0) mask = code[j + 2];
        if (code[j] === 0x32 || code[j] === 0x30) xor = true;
      }
      if (!xor || length < 4 || length > 4096) continue;
      const data = pe.read(section.rva + i + 7 + view.getInt32(i + 3, true), length);
      const keyRva = section.rva + second + 7 + view.getInt32(second + 3, true);
      for (const keyLength of mask && mask + 1 < length ? [mask + 1, length] : [length]) {
        const key = pe.read(keyRva, keyLength);
        if (!data || !key || mostlyText(data)) continue;
        const plain = data.map((b, n) => b ^ key[n % keyLength]);
        if (plain.every(printable) && plain.filter((b, n) => b === data[n]).length < plain.length * 0.3) {
          found.push(toLatin1(plain));
          i = second + 6;
          break;
        }
      }
    }
  }
  return found;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function* permutationTables(bytes) {
  const counts = new Uint16Array(256);
  let distinct = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (counts[bytes[i]]++ === 0) distinct++;
    if (i >= 256 && --counts[bytes[i - 256]] === 0) distinct--;
    if (distinct === 256) yield bytes.subarray(i - 255, i + 1);
  }
}

function decryptNuitka(resource, table, add, skip, end) {
  const out = new Uint8Array(end - 8 - skip);
  let last = 0;
  for (let i = 8; i < end; i++) {
    last = table[((i - 8 + last) & 255) ^ resource[i]];
    if (i >= 8 + skip) out[i - 8 - skip] = last;
    last = (last + add[i % 8]) & 255;
  }
  return out;
}

export function decodeNuitka(pe) {
  const known = [".bytecode\0", "__main__\0"].map((s) => Uint8Array.from(s, (c) => c.charCodeAt(0)));
  for (const item of pe.rcdata.filter((r) => r.size > 64).sort((a, b) => (b.id === 3) - (a.id === 3) || b.size - a.size).slice(0, 3)) {
    const resource = pe.read(item.rva, item.size);
    if (!resource) continue;
    const view = new DataView(resource.buffer, resource.byteOffset, resource.byteLength);
    const crc = view.getUint32(0, true);
    const size = view.getUint32(4, true);
    if (!size || size > resource.length - 8) continue;
    const plain = resource.subarray(8, 8 + size);
    if (crc32(plain) === crc) return { data: plain, encrypted: false };
    for (const section of pe.sections) {
      const body = pe.read(section.rva, section.rawSize);
      if (!body || section.executable) continue;
      for (const table of permutationTables(body)) {
        const inverse = new Uint8Array(256);
        table.forEach((value, index) => (inverse[value] = index));
        for (const skip of [16, 0, 8, 24, 32]) {
          const end = 8 + skip + size;
          if (end > resource.length) continue;
          for (const start of known) {
            const add = new Array(8).fill(-1);
            let valid = true;
            for (let t = 0; t < start.length - 1 && valid; t++) {
              const i = 8 + skip + t;
              const value = ((inverse[start[t + 1]] ^ resource[i + 1]) - (i + 1 - 8) - start[t]) & 255;
              if (add[i % 8] >= 0 && add[i % 8] !== value) valid = false;
              add[i % 8] = value;
            }
            if (!valid || add.includes(-1)) continue;
            const data = decryptNuitka(resource, table, add, skip, end);
            if (crc32(data) === crc) return { data, encrypted: true };
          }
        }
      }
    }
  }
  return null;
}

const readable = (text) => {
  let good = 0;
  for (let i = 0; i < text.length; i++) if (printable(text.charCodeAt(i))) good++;
  return good / text.length > 0.95;
};
const looksLikeCode = (text) => /https?:\/\/|function|require\(|eval\(|PerformHttpRequest|local |import |powershell/i.test(text);

const isBase64 = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 47 && c <= 57) || c === 43;
const isQuote = (c) => c === 34 || c === 39 || c === 96;

export function* base64Runs(text) {
  for (let i = 0; i < text.length; i++) {
    if (!isBase64(text.charCodeAt(i))) continue;
    const from = i;
    while (i < text.length && isBase64(text.charCodeAt(i))) i++;
    if (i - from < 40 || !isQuote(text.charCodeAt(from - 1))) continue;
    while (text[i] === "=") i++;
    if (isQuote(text.charCodeAt(i))) yield text.slice(from, i);
  }
}

export function decodeScript(source) {
  const layers = [];
  const add = (method, text) => {
    if (text.length >= 6 && readable(text) && !layers.some((l) => l.text === text)) layers.push({ method, text });
  };
  for (const match of source.matchAll(/(?:\\+u00[0-9a-f]{2}|\\+x[0-9a-f]{2}){6,60000}/gi)) {
    const values = [...match[0].matchAll(/[ux](?:00)?([0-9a-f]{2})/gi)].map((m) => parseInt(m[1], 16));
    const plain = String.fromCharCode(...values.slice(0, 60000));
    if (readable(plain) && looksLikeCode(plain)) { add("escaped text", plain); continue; }
    if (values.length >= 24) {
      for (let key = 1; key < 256; key++) {
        const text = String.fromCharCode(...values.slice(0, 60000).map((v) => v ^ key));
        if (readable(text) && looksLikeCode(text)) { add(`XOR key ${key}`, text); break; }
      }
    }
    add("escaped text", plain);
  }
  for (const match of source.matchAll(/(?:\\\d{2,3}){8,60000}/g)) {
    const values = match[0].slice(1).split("\\").map(Number);
    if (values.every((v) => v < 256)) add("decimal escapes", String.fromCharCode(...values.slice(0, 60000)));
  }
  for (const match of source.matchAll(/(?:\b\d{2,3}\s{0,20},\s{0,20}){20,60000}\d{2,3}/g)) {
    const values = match[0].split(",").map(Number).slice(0, 60000);
    if (values.some((v) => v > 255)) continue;
    for (let key = 0; key < 256; key++) {
      const text = String.fromCharCode(...values.map((v) => v ^ key));
      if (readable(text) && looksLikeCode(text)) { add(key ? `XOR key ${key}` : "character codes", text); break; }
    }
  }
  for (const encoded of base64Runs(source)) {
    try {
      const raw = atob(encoded);
      const text = raw.includes("\0") ? raw.replace(/\0/g, "") : raw;
      if (looksLikeCode(text)) add("Base64", text);
    } catch {}
  }
  return layers;
}

const ADDRESS = /^https?:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,24}(?=[:/?#]|$)[\x21-\x7e]*$|^https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?=[:/?#]|$)[\x21-\x7e]*$/i;
const TELLING = /https?:\/\/|discord|powershell|launcher_accounts|leveldb|Login Data|\.exe\b|java\.(?:lang|net)\.|cmd(?:\.exe)? \/c/i;
const STARTS = ["https://", "http://"];

function repeatingKey(text) {
  for (const start of STARTS) {
    if (text.length < start.length + 4) continue;
    const lead = [...start].map((c, i) => text.charCodeAt(i) ^ c.charCodeAt(0));
    for (let period = 1; period <= start.length - 3; period++) {
      if (lead.every((value, i) => value === lead[i % period]) && lead.slice(0, period).some(Boolean)) {
        const key = lead.slice(0, period);
        if (ADDRESS.test(applyKey(text, key))) return key;
      }
    }
  }
  return null;
}
const applyKey = (text, key) => {
  let out = "";
  for (let i = 0; i < text.length; i++) out += String.fromCharCode(text.charCodeAt(i) ^ key[i % key.length]);
  return out;
};
const reverse = (text) => [...text].reverse().join("");

function fromEncoding(text) {
  try {
    if (/^(?:[0-9a-f]{2}){8,}$/i.test(text)) return text.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16)));
    if (/^[A-Za-z0-9+/_-]{12,}={0,2}$/.test(text)) return atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {}
  return null;
}

export function crackStrings(strings) {
  const found = new Set();
  const keys = new Map();
  const locked = [];
  for (const original of strings) {
    if (original.length < 8 || original.length > 20000 || /^https?:\/\//i.test(original)) continue;
    for (const text of [original, fromEncoding(original)]) {
      if (!text) continue;
      if (text !== original && readable(text) && TELLING.test(text)) { found.add(text); continue; }
      if (ADDRESS.test(reverse(text))) { found.add(reverse(text)); continue; }
      const key = repeatingKey(text);
      if (key) keys.set(key.join(), key);
      else if (!readable(text)) locked.push(text);
      if (key) found.add(applyKey(text, key));
    }
  }
  for (const key of [...keys.values()].slice(0, 4)) {
    for (const text of locked.slice(0, 5000)) {
      const plain = applyKey(text, key);
      if (readable(plain) && /[a-z]{3}/i.test(plain)) found.add(plain);
    }
  }
  return [...found];
}
