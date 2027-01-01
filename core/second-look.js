import { parsePe } from "./pe.js";
import { scan } from "./engine/index.js";
import { predict } from "../ai/predict.js";

const MAX_PROGRAMS = 6;
const MAX_COMPARED = 60;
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

const STARTS = /\.(?:exe|scr|com|pif)$/i;
const MEMORY = "a program that it unpacked in memory";
const isFirst = ({ name }) => name === MEMORY || STARTS.test(name);

export async function inspectCarried(programs, regions) {
  const until = performance.now() + MAX_TIME, found = [...regions.flatMap(findPrograms).map((bytes) => ({ name: MEMORY, bytes })), ...programs];
  const different = found.filter(({ bytes }, i) => !found.slice(0, i).some((other) => other.bytes.length === bytes.length && other.bytes.every((byte, n) => byte === bytes[n])));
  const list = different.sort((a, b) => isFirst(b) - isFirst(a) || b.bytes.length - a.bytes.length), small = list.filter(({ bytes }) => bytes.length <= MAX_BYTES);
  const out = [], unknown = [];
  let compared = 0, asked = 0;
  for (const { name, bytes } of small.slice(0, MAX_COMPARED)) {
    if (performance.now() > until) break;
    compared++;
    const { signs, trusted } = await scan({ name, bytes, type: "Windows program", isInner: true }), sign = signs.find((s) => s.weight >= 60);
    if (trusted) continue;
    if (sign) out.push({ title: "Unpacked a program that matches known malware", detail: `${name}. ${sign.title}. ${sign.detail}`, severity: signs.some((s) => s.weight >= 100) ? 4 : 3 });
    else unknown.push({ name, bytes });
  }
  for (const { name, bytes } of unknown.slice(0, MAX_PROGRAMS)) {
    if (performance.now() > until) break;
    asked++;
    if ((await predict(bytes))?.label === "malicious") out.push({ title: "Unpacked a program that resembles malware", detail: `${name}. The AI model compares it with programs that it learned from, and it can be wrong.`, severity: 3 });
  }
  const missed = list.length - compared + unknown.length - asked;
  return { found: out, missed };
}
