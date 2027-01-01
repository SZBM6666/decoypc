import { parsePe } from "./pe.js";
import { scan } from "./engine/index.js";
import { predict } from "../ai/predict.js";

const MAX_PROGRAMS = 6;
const MAX_BYTES = 24 * 1024 * 1024;
const MAX_TIME = 12000;

const isProgram = (bytes, at) => {
  if (bytes[at] !== 0x4d || bytes[at + 1] !== 0x5a || at + 64 > bytes.length) return false;
  const header = at + new DataView(bytes.buffer, bytes.byteOffset + at + 60, 4).getUint32(0, true);
  return header > at && header + 24 < bytes.length && header - at < 4096 && bytes[header] === 0x50 && bytes[header + 1] === 0x45 && !bytes[header + 2] && !bytes[header + 3];
};

export function findPrograms(region) {
  const found = [];
  for (let at = region.indexOf(0x4d); at >= 0 && found.length < 4; at = region.indexOf(0x4d, at + 1)) if (isProgram(region, at)) {
    const pe = parsePe(region.subarray(at));
    if (!pe?.sections.length) continue;
    const size = Math.max(...pe.sections.map((s) => s.raw + s.rawSize));
    if (size < 1024 || size > region.length - at || !(pe.imports.size || pe.isDotNet)) continue;
    found.push(region.slice(at, at + size));
    at += size - 1;
  }
  return found;
}

export async function judgeCarried(name, bytes) {
  const [{ signs, trusted }, opinion] = await Promise.all([scan({ name, bytes, type: "Windows program", isInner: true }), predict(bytes)]);
  return { name, trusted, sign: signs.find((s) => s.weight >= 60) ?? null, sure: signs.some((s) => s.weight >= 100), opinion };
}

export async function inspectCarried(programs, regions) {
  const list = [...programs, ...regions.flatMap(findPrograms).map((bytes) => ({ name: "a program that it unpacked in memory", bytes }))];
  const until = performance.now() + MAX_TIME, seen = [], out = [];
  for (const { name, bytes } of list.sort((a, b) => a.bytes.length - b.bytes.length)) {
    if (seen.length >= MAX_PROGRAMS || performance.now() > until) break;
    if (bytes.length > MAX_BYTES || seen.some((other) => other.length === bytes.length && other.every((byte, i) => byte === bytes[i]))) continue;
    seen.push(bytes);
    const { trusted, sign, sure, opinion } = await judgeCarried(name, bytes);
    if (trusted) continue;
    if (sign) out.push({ title: "Unpacked a program that matches known malware", detail: `${name}. ${sign.title}. ${sign.detail}`, severity: sure ? 4 : 3 });
    else if (opinion?.label === "malicious") out.push({ title: "Unpacked a program that resembles malware", detail: `${name}. The AI model compares it with programs that it learned from, and it can be wrong.`, severity: 3 });
  }
  return out;
}
