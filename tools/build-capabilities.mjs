import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { compileCapability, NEVER } from "./capa.mjs";
import { longestLiteral } from "./literal.mjs";
import { openSource, packJson } from "./sources.mjs";

const cache = process.argv[2];
if (!cache) throw new Error("Usage: node tools/build-capabilities.mjs <cache folder>");
let rules = openSource("capa", cache).filter(({ name }) => /\.yml$/.test(name) && !/\/\.github\//.test(name)).map(({ body }) => compileCapability(body.toString("utf8"))).filter((rule) => rule?.name && !/^(?:internal|nursery)$/.test(rule.namespace));
const total = rules.length;

const targetsOf = (text) => rules.map((r, i) => (r.name === text || r.namespace === text || r.namespace.startsWith(`${text}/`) ? i : -1)).filter((i) => i >= 0);
const settle = (node) => {
  const [name, ...rest] = node;
  if (name === "match") return targetsOf(rest[0]).length ? node : NEVER;
  if (name === "and") { const parts = rest.map(settle); return parts.some((p) => p[0] === "never") ? NEVER : ["and", ...parts]; }
  if (name === "or" || name === "some") {
    const amount = name === "some" ? rest.shift() : 1;
    const parts = rest.map(settle).filter((p) => p[0] !== "never");
    return parts.length < amount ? NEVER : name === "or" ? ["or", ...parts] : ["some", amount, ...parts];
  }
  if (name === "not") { const part = settle(rest[0]); return part[0] === "never" ? ["always"] : ["not", part]; }
  return node;
};
for (let before = -1; before !== rules.length;) {
  before = rules.length;
  for (const rule of rules) rule.condition = settle(rule.condition);
  rules = rules.filter((rule) => rule.condition[0] !== "never");
}

const usesMatch = (node) => (node[0] === "match" ? targetsOf(node[1]) : node.slice(1).flatMap((part) => (Array.isArray(part) ? usesMatch(part) : [])));
const order = [];
const state = new Map();
const visit = (index) => {
  if (state.has(index)) return;
  state.set(index, 1);
  usesMatch(rules[index].condition).forEach(visit);
  order.push(index);
};
rules.forEach((_, index) => visit(index));
rules = order.map((index) => rules[index]);

const features = [];
const featureIds = new Map();
const link = (node) => {
  const [name, ...rest] = node;
  if (name === "match") return ["rule", ...targetsOf(rest[0])];
  if (["and", "or", "not"].includes(name)) return [name, ...rest.map(link)];
  if (name === "some") return [name, rest[0], ...rest.slice(1).map(link)];
  if (name === "times") return [name, rest[0], link(rest[1])[1]];
  if (["always", "managed", "arch"].includes(name)) return node;
  const key = JSON.stringify(node);
  if (!featureIds.has(key)) { featureIds.set(key, features.length); features.push(name === "regex" ? [...node, (longestLiteral(rest[0]) ?? "").toLowerCase()] : node); }
  return ["feature", featureIds.get(key)];
};
const measuredPath = new URL("./capability-weights.json", import.meta.url);
const measured = existsSync(measuredPath) ? JSON.parse(readFileSync(measuredPath, "utf8")) : { bias: 0, thresholds: {}, weights: {} };
const SCOPES = { file: 0 };
const linked = rules.map((rule) => [rule.name, rule.namespace, rule.library ? 1 : 0, SCOPES[rule.scope] ?? 1, link(rule.condition), rule.library ? 0 : measured.weights[rule.name.toLowerCase()] ?? 0]);
const packed = packJson({ features, rules: linked, bias: measured.bias, thresholds: measured.thresholds });
writeFileSync(new URL("../core/engine/data/capabilities.js", import.meta.url), `export const DATA = "${packed}";\n`);
console.log({ total, kept: rules.length, features: features.length, kilobytes: Math.round(packed.length / 1024) });
