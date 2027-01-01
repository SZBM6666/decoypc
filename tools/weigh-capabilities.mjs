import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { DATA } from "../core/engine/data/capabilities.js";
import { unpackJson } from "../core/engine/packed.js";

os.setPriority(19);
const [dataset, split = "2024-09-01"] = process.argv.slice(2);
if (!dataset) throw new Error("Usage: node tools/weigh-capabilities.mjs <dataset folder> [first test week]");
const NEUTRAL = /^(?:compiler|runtime|linking|executable|internal|lib|doc)(?:\/|$)|anti-analysis\/(?:packer|obfuscation)|^$/;
const usable = new Set((await unpackJson(DATA)).rules.filter(([, namespace, library]) => !library && !NEUTRAL.test(namespace)).map(([name]) => name.toLowerCase()));
const names = JSON.parse(readFileSync(join(dataset, "capabilities.json"), "utf8")).map((name) => name.toLowerCase());
const allowed = names.map((name) => usable.has(name));
const training = [];
const testing = [];
for (const file of readdirSync(dataset)) {
  if (!/^\d{4}.*(?:Win32|Win64|Dot_Net)_\w+\.jsonl\.gz$/.test(file)) continue;
  for (const line of gunzipSync(readFileSync(join(dataset, file))).toString().split("\n")) {
    if (!line) continue;
    const { y, a = [] } = JSON.parse(line);
    const list = a.filter((id) => allowed[id]);
    if (file.slice(0, 10) >= split) testing.push([y, list]);
    else if (list.length) training.push([y, list]);
  }
}
let seed = 3;
const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let i = training.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [training[i], training[j]] = [training[j], training[i]]; }
const weights = new Float64Array(names.length);
let bias = 0;
for (let round = 0; round < 10; round++) {
  const rate = 0.05 / (1 + round);
  for (const [label, list] of training) {
    let sum = bias;
    for (const id of list) sum += weights[id];
    const gap = label - 1 / (1 + Math.exp(-sum));
    bias += rate * gap * 0.1;
    for (const id of list) weights[id] += rate * (gap - 0.0005 * weights[id]);
  }
}
const scoreOf = (list) => list.reduce((sum, id) => sum + weights[id], bias);
const scores = [0, 1].map((label) => testing.filter(([y]) => y === label).map(([, list]) => (list.length ? scoreOf(list) : -99)).sort((x, y) => y - x));
const thresholds = {};
for (const rate of [0.0001, 0.0005, 0.001, 0.005]) {
  const limit = scores[0][Math.floor(scores[0].length * rate)];
  thresholds[rate] = Number(limit.toFixed(2));
  console.log(`${rate * 100}% of clean files above ${limit.toFixed(2)}, with ${((scores[1].filter((s) => s > limit).length / scores[1].length) * 100).toFixed(1)}% of malware`);
}
const kept = Object.fromEntries([...weights.keys()].filter((id) => allowed[id] && Math.abs(weights[id]) >= 0.05).map((id) => [names[id], Number(weights[id].toFixed(2))]));
writeFileSync(new URL("./capability-weights.json", import.meta.url), JSON.stringify({ bias: Number(bias.toFixed(2)), thresholds, weights: kept }));
console.log({ training: training.length, testing: testing.length, bias, weights: Object.keys(kept).length });
console.log(Object.entries(kept).sort((a, b) => b[1] - a[1]).slice(0, 25).map((e) => e.join(" ")).join("; "));
