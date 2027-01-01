import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { deflateRawSync, gunzipSync } from "node:zlib";
import { cleanFiles } from "./clean-files.mjs";
import { parsePeFile } from "../ai/pefile.js";
import { fingerprints, shapeOfPe } from "../core/engine/resemblance.js";
import { packKeys, shortKey } from "../core/engine/keys.js";

os.setPriority(19);
const [dataset, target = new URL("../core/engine/data/similarity.js", import.meta.url), until = "9999", limit = "170000", ...cleanLists] = process.argv.slice(2);
if (!dataset) throw new Error("Usage: node tools/build-similarity.mjs <dataset folder> [target] [only weeks before] [most keys] [lists of clean files...]");
const LEAST_FILES = 3;
const WANTED_PER_FILE = 3;
const INFECTORS = new Set(["virut", "sality", "expiro", "xpiro", "floxif", "neshta", "ramnit", "jeefo", "parite", "mofksys", "triusor", "mabezat", "chir", "jadtre", "wapomi", "tempedreve", "nimnul", "viking", "lamer", "polip", "alman", "elkern", "virlock", "puce", "sinowal"]);
const isInfected = (row) => row.y === 1 && ((row.b?.includes("virus") ?? false) || INFECTORS.has(row.f?.toLowerCase()));
const files = readdirSync(dataset).filter((name) => /^\d{4}.*(?:Win32|Win64|Dot_Net)_\w+\.jsonl\.gz$/.test(name) && name.slice(0, 10) < until);
const rowsOf = function* (name) { for (const line of gunzipSync(readFileSync(join(dataset, name))).toString().split("\n")) if (line) yield JSON.parse(line); };

const support = new Map();
const totals = [0, 0];
for await (const bytes of cleanFiles(cleanLists)) {
  let shape;
  try { shape = shapeOfPe(parsePeFile(bytes), bytes.length); } catch { continue; }
  totals[0]++;
  for (const { kind, key } of fingerprints(shape)) support.set(kind[0] + key.toString(36), -1);
}
for (const name of files) for (const row of rowsOf(name)) {
  if (isInfected(row)) continue;
  totals[row.y]++;
  for (const key of new Set(row.k)) {
    const known = support.get(key) ?? 0;
    if (known >= 0) support.set(key, row.y ? known + 1 : -1);
  }
}
for (const [key, count] of support) if (count < LEAST_FILES) support.delete(key);

const samples = [];
const families = new Map();
const familyNames = [""];
const familyOf = [];
for (const name of files) for (const row of rowsOf(name)) {
  if (!row.y || isInfected(row)) continue;
  const keys = [...new Set(row.k)].filter((key) => support.has(key));
  if (!keys.length) continue;
  const family = row.f ? row.f.toLowerCase() : "";
  if (!families.has(family)) { families.set(family, family ? familyNames.push(family) - 1 : 0); }
  samples.push(keys);
  familyOf.push(families.get(family));
}
const members = new Map([...support.keys()].map((key) => [key, []]));
samples.forEach((keys, index) => { for (const key of keys) members.get(key).push(index); });
const covered = new Uint8Array(samples.length);
const chosen = [];
for (const key of [...support.keys()].sort((a, b) => support.get(b) - support.get(a))) {
  if (chosen.length >= Number(limit)) break;
  const helped = members.get(key).filter((index) => covered[index] < WANTED_PER_FILE);
  if (helped.length < LEAST_FILES) continue;
  helped.forEach((index) => covered[index]++);
  const counts = new Map();
  for (const index of members.get(key)) counts.set(familyOf[index], (counts.get(familyOf[index]) ?? 0) + 1);
  const [family, most] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const size = support.get(key);
  chosen.push({ key: shortKey(parseInt(key.slice(1), 36)), family: most / size >= 0.7 ? family : 0, strength: size >= 50 ? 3 : size >= 10 ? 2 : size >= 5 ? 1 : 0 });
}
const unique = [...new Map(chosen.map((entry) => [entry.key, entry])).values()].sort((a, b) => a.key - b.key);
const used = new Map([[0, 0]]);
const names = [""];
const labels = Uint16Array.from(unique, ({ family, strength }) => {
  if (!used.has(family)) used.set(family, names.push(familyNames[family]) - 1);
  return used.get(family) * 4 + strength;
});
const data = { count: unique.length, keys: Buffer.from(packKeys(unique.map((e) => e.key))).toString("base64"), labels: deflateRawSync(Buffer.from(labels.buffer), { level: 9 }).toString("base64"), families: names, trained: { malicious: totals[1], clean: totals[0] } };
const built = new Date().toISOString().slice(0, 10);
const source = `export const BUILT = "${built}";\nexport const DATA = ${JSON.stringify(data)};\n`;
writeFileSync(target, source);
console.log({ weeks: files.length, totals, candidates: support.size, keys: unique.length, families: names.length, kilobytes: Math.round(source.length / 1024), coveredTwice: covered.filter((c) => c >= 2).length / totals[1] });
