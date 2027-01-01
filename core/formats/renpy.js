import { inflate, toLatin1 } from "../bytes.js";
import { pickleTexts, readPickleValue } from "./pickle.js";

const LOOKS_LIKE_CODE = /^\s*(?:import|from|def|class|with|for|if|try|exec|global)\b[^\n]*|\b(?:subprocess|ctypes|urllib|base64|zipfile|marshal|zlib|Popen|os\.system|os\.startfile|requests|socket)\b/m;
const WORTH_RUNNING = /\b(?:subprocess|ctypes|urllib|base64|marshal|Popen|os\.system|os\.startfile|os\.popen|requests|socket|winreg|exec\s*\(|eval\s*\()/;

export const isRenpyArchive = (bytes) => /^RPA-[23]\.\d /.test(toLatin1(bytes.subarray(0, 8)));
export const isRenpyScript = (bytes) => toLatin1(bytes.subarray(0, 10)) === "RENPY RPC2";

export async function readRenpyArchive(bytes, room) {
  const [, offset, mask] = toLatin1(bytes.subarray(0, 60)).split("\n")[0].split(/\s+/), at = parseInt(offset, 16), key = BigInt(parseInt(mask || "0", 16) || 0);
  const index = readPickleValue(await inflate(bytes.subarray(at), "deflate", 64 * 1024 * 1024));
  const files = [];
  let size = 0, skipped = 0;
  for (const [name, parts] of index instanceof Map ? index : []) {
    const [start, length] = parts?.[0] ?? [];
    if (start === undefined) continue;
    const from = Number(BigInt(start) ^ key), count = Number(BigInt(length) ^ key);
    size += count;
    if (size > room || files.length > 5000 || from + count > bytes.length) { skipped++; continue; }
    files.push({ name: String(name).replace(/\\/g, "/"), bytes: bytes.subarray(from, from + count) });
  }
  return { files, skipped };
}

export async function readRenpyScript(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 10; at + 12 <= bytes.length; at += 12) {
    const slot = view.getUint32(at, true), start = view.getUint32(at + 4, true), length = view.getUint32(at + 8, true);
    if (!slot) break;
    if (slot !== 1) continue;
    const code = pickleTexts(await inflate(bytes.subarray(start, start + length), "deflate", 64 * 1024 * 1024)).filter((text) => text.length > 8 && LOOKS_LIKE_CODE.test(text));
    const all = [...new Set(code)].join("\n\n");
    return all ? [{ name: WORTH_RUNNING.test(all) ? "game code.py" : "game code.txt", bytes: new TextEncoder().encode(all) }] : [];
  }
  return [];
}
