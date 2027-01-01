import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hash53 } from "../core/engine/hash.js";
import { longestLiteral } from "./literal.mjs";
import { openSource, packJson, SOURCES } from "./sources.mjs";
import { compileYara } from "./yara.mjs";

const cache = process.argv[2];
if (!cache) throw new Error("Usage: node tools/build-rules.mjs <cache folder>");
const settingsPath = new URL("./rule-settings.json", import.meta.url);
const settings = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, "utf8")) : { drop: {}, common: [] };
const common = new Set(settings.common);

const OUTSIDE_AUTHORS = /SpiderLabs|yara-signator|Florian Roth|Elastic/i;
const NAMES = /^(?:MALWARE|MALWWARE|INDICATOR|PUA)_(?:(?:Win|WIN|Multi|Linux|Osx|DOC|BAT|JS|Java)_)?/;
const plainName = (text) => text.replace(/^(?:ID|GoBuildID|LNK)_/, "").replace(/^Ransomware_/, "").replaceAll("_", " ").trim();

const PLANS = {
  reversinglabs: (path, rule) => {
    if (/\/(?:virus|backdoor|downloader|exploit|infostealer|ransomware|rootkit|trojan)\//.test(path) && !/Linux\./.test(path)) return { kind: "family", label: rule.meta.tc_detection_name ?? rule.meta.malware };
    return null;
  },
  detection: (path, rule) => {
    const name = rule.name;
    if (/^MALWARE_(?:Linux|Osx)/.test(name) || /HUNT_/.test(name)) return null;
    if (/^MALWW?ARE_/.test(name)) return { kind: "family", label: /(?:UNK|GENERIC|DLAgent|DLInjector|CoinMiner|ClipBanker|DllHijacker|GEN)[A-Z]*\d*|DLLLoader|Loader_|_PWSH/.test(name) ? null : plainName(name.replace(NAMES, "")) };
    if (/indicator_knownbad_id/.test(path)) return { kind: "family", label: /UNK|Infostealer|PowerShell|BOI/.test(name) ? null : plainName(name.replace(/^INDICATOR_KB_/, "")) };
    if (/indicator_office/.test(path)) return { kind: "document", label: null };
    if (/indicator_tools/.test(path)) return { kind: "tool", label: plainName(name.replace(/^INDICATOR_(?:TOOLS?|Tool)_(?:[A-Z]{2,5}_)?/, "")) };
    if (/indicator_rmm/.test(path)) return /_CERT$/.test(name) ? null : { kind: "remote", label: plainName(name.replace(/^INDICATOR_RMM_/, "")) };
    if (/indicator_suspicious/.test(path)) return { kind: "trick", label: name.replace(/^INDICATOR_SUSPI?CI?O?I?O?US_/, "") };
    return null;
  },
  trellix: (path, rule) => (/\/(?:APT|malware|miners|ransomware|stealer)\//i.test(path) ? { kind: "family", label: rule.meta.malware_family ? rule.meta.malware_family.split(":").at(-1).split("/").at(-1) : null } : null),
  elceef: () => ({ kind: "document", label: null }),
  volexity: (path, rule) => (/webshell|_phish|exploit/i.test(rule.name) ? null : { kind: "family", label: rule.name.split("_").at(-1).length > 3 ? rule.name.split("_").slice(-1)[0] : null }),
};

const HISTOGRAM_BITS = 22;
const histogram = new Uint32Array(1 << HISTOGRAM_BITS);
const fold = (b) => (b >= 65 && b <= 90 ? b + 32 : b);
const slotOf = (gram) => Math.imul(gram, 0x9e3779b1) >>> (32 - HISTOGRAM_BITS);
const samples = process.argv.includes("--sample") ? readFileSync(process.argv[process.argv.indexOf("--sample") + 1], "utf8").split(/\r?\n/).filter(Boolean).slice(0, 500) : [];
for (const path of samples) {
  let bytes;
  try { bytes = readFileSync(path); } catch { continue; }
  let gram = 0;
  for (let i = 0; i < Math.min(bytes.length, 4e6); i++) { gram = (gram << 8) | fold(bytes[i]); if (i >= 3) histogram[slotOf(gram)]++; }
}
function anchorScore(bytes) {
  const [a, b, c, d] = bytes.map(fold);
  const plain = new Set(bytes).size + bytes.filter((x) => x !== 0 && x !== 0xff && x !== 0xcc && x !== 0x90).length;
  return plain - 8 * Math.log2(1 + histogram[slotOf((a << 24) | (b << 16) | (c << 8) | d)]);
}

const bestAnchor = (bytes, usable = () => true) => {
  let best = null;
  for (let i = 0; i + 4 <= bytes.length; i++) {
    if (!usable(i)) continue;
    const score = anchorScore(bytes.slice(i, i + 4));
    if (!best || score > best.score) best = { score, offset: i };
  }
  return best;
};

function anchorOf(source) {
  const literal = longestLiteral(source);
  if (!literal || literal.length < 4) return null;
  const { offset } = bestAnchor([...literal].map((c) => c.charCodeAt(0)));
  return literal.slice(offset, offset + 4);
}

function packString(string) {
  if (string.missing) return null;
  if (string.kind === "text") {
    const bytes = [...string.value].map((c) => c.charCodeAt(0));
    const anchor = bestAnchor(bytes);
    return anchor && [0, string.modifiers, string.value, 0, anchor.offset];
  }
  if (string.kind === "hex") {
    const nodes = string.value.map((node) => node);
    let best = null;
    nodes.forEach((node, index) => {
      if (!node.b) return;
      const anchor = bestAnchor(node.b, (i) => node.m.slice(i, i + 4).every((m) => m === 255));
      if (anchor && (!best || anchor.score > best.score)) best = { ...anchor, index };
    });
    return best && [1, 0, nodes, best.index, best.offset];
  }
  try { new RegExp(string.value); } catch { return null; }
  const literal = anchorOf(string.value);
  return literal && [2, string.modifiers, string.value, string.flags, literal];
}

const solidBytes = (nodes) => nodes.reduce((sum, node) => sum + (node.b ? node.m.filter((m) => m === 255).length : node.a ? Math.min(...node.a.map(solidBytes)) : 0), 0);
const worth = (packed) => (!packed || common.has(hash53(JSON.stringify(packed[2]))) ? 0 : packed[0] === 0 ? Math.min(packed[2].length, 24) : packed[0] === 1 ? Math.min(solidBytes(packed[2]), 64) : 10);

function leastEvidence(condition, values) {
  const [name, ...args] = condition;
  if (name === "and") return args.reduce((sum, c) => sum + leastEvidence(c, values), 0);
  if (name === "or") return Math.min(...args.map((c) => leastEvidence(c, values)));
  if (name === "has" || name === "at" || name === "in") return values[args[0]];
  if (name === "of") return args[1].map((i) => values[i]).sort((a, b) => a - b).slice(0, args[0]).reduce((sum, v) => sum + v, 0);
  if (name === "exports" || name === "sectionName") return 6;
  if (name === "imphash") return 64;
  return 0;
}

const negates = (condition, strings) => condition[0] === "not"
  ? [...JSON.stringify(condition).matchAll(/\["(?:has|at|in)",(\d+)|\["of",\d+,\[([\d,]*)\]/g)].some((m) => (m[2] ? m[2].split(",") : [m[1]]).some((i) => !strings[i]))
  : condition.slice(1).some((part) => Array.isArray(part) && typeof part[0] === "string" && negates(part, strings));

const LEAST_EVIDENCE = { family: 24, document: 8, tool: 24, remote: 16, trick: 16 };

const certificates = new Map();
const strings = [];
const stringIds = new Map();
const rules = [];
const skipped = [];
const used = {};
for (const [source, plan] of Object.entries(PLANS)) {
  for (const { name: path, body } of openSource(source, cache)) {
    if (!/\.yara?$/.test(path)) continue;
    const { compiled, skipped: failed } = compileYara(body.toString("utf8"));
    skipped.push(...failed.map((f) => `${source}/${f.name}: ${f.reason}`));
    for (const rule of compiled) {
      const certificate = JSON.stringify(rule.condition).includes('["certificate"') && [rule.condition].flat(9).find((part) => part?.subjects);
      if (certificate) {
        if (/^(?:cert_blocklist|INDICATOR_KB_CERT)/.test(rule.name)) for (const serial of certificate.serials) {
          const known = certificates.get(serial) ?? { subjects: new Set(), from: 0, source };
          certificate.subjects.forEach((s) => known.subjects.add(s));
          known.from = Math.max(known.from, certificate.from ?? 0);
          certificates.set(serial, known);
        }
        continue;
      }
      if (!rule.meta.author || OUTSIDE_AUTHORS.test(rule.meta.author)) continue;
      const chosen = plan(path, rule);
      if (!chosen || rule.name in settings.drop || !rule.strings.length) continue;
      const packed = rule.strings.map(packString);
      if (negates(rule.condition, packed)) { skipped.push(`${source}/${rule.name}: excludes a string that can't be searched`); continue; }
      const evidence = leastEvidence(rule.condition, packed.map(worth));
      if (evidence < LEAST_EVIDENCE[chosen.kind]) { skipped.push(`${source}/${rule.name}: weak, only ${Math.round(evidence)} of its evidence is rare`); continue; }
      const local = packed.map((value) => {
        if (!value) return -1;
        const key = JSON.stringify(value);
        if (!stringIds.has(key)) { stringIds.set(key, strings.length); strings.push(value); }
        return stringIds.get(key);
      });
      used[source] = (used[source] ?? 0) + 1;
      rules.push([rule.name, chosen.kind, chosen.label ?? "", source, Math.round(evidence), local, rule.condition]);
    }
  }
}

const credits = Object.fromEntries(Object.keys(PLANS).map((name) => [name, { author: SOURCES[name].author, licence: SOURCES[name].licence }]));
const data = { strings, rules, certificates: [...certificates].map(([serial, { subjects, from, source }]) => [serial, [...subjects], from, source]), credits };
const packed = packJson(data);
const built = new Date().toISOString().slice(0, 10);
writeFileSync(new URL("../core/engine/data/rules.js", import.meta.url), `export const BUILT = "${built}";\nexport const DATA = "${packed}";\n`);
console.log({ rules: rules.length, strings: strings.length, certificates: certificates.size, kilobytes: Math.round(packed.length / 1024), used });
if (process.argv.includes("--skipped")) console.log(skipped.join("\n"));
