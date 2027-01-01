import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { deflateRawSync, gunzipSync } from "node:zlib";
import { hash53 } from "../core/engine/hash.js";
import { keyOfHex, packKeys, shortKey } from "../core/engine/keys.js";
import { openSource, SOURCES } from "./sources.mjs";

const [cache, popularList, dataset] = process.argv.slice(2);
if (!cache || !popularList) throw new Error("Usage: node tools/build-reputation.mjs <cache folder> <popular domains csv> [dataset folder]");

const FEEDS = ["eset", "talos", "unit42", "volexity"];
const SKIP = /cryptocurrency_miners\/samples\.csv|luminositylink\/LL Hashes|\/LICENSE|\.py$|\.7z$|\.DS_Store|README\.md$|psencmds\//;
const SHARED = /(?:^|\.)(?:duckdns\.org|ddns\.net|no-ip\.\w+|hopto\.org|zapto\.org|sytes\.net|serveo\.net|ngrok\.io|serveusers\.com|dyndns\.\w+|myftp\.\w+|servebeer\.com|redirectme\.net|freedynamicdns\.\w+|000webhostapp\.com|workers\.dev|pages\.dev|web\.app|firebaseapp\.com|netlify\.app|vercel\.app|herokuapp\.com|github\.io|blogspot\.com|weebly\.com|wixsite\.com|trycloudflare\.com)$/;
const NOT_HOST = /\.(?:exe|dll|js|vbs|ps1|bat|doc|docx|docm|xls|xlsm|zip|rar|php|txt|html|png|jpg|bin|dat|lnk|sys|py|sh|apk|jar|so|gz|asp|aspx|jsp|json|xml|tmp|log|pdf|local|lan|onion|scr|hta|iso|msi|cab|rtf|class|cpp|cs)$/;

const popular = new Set(readFileSync(popularList, "utf8").split(/\r?\n/).map((line) => line.split(",").at(-1)).filter(Boolean));
const endings = new Set([...popular].map((host) => host.split(".").at(-1)));
const children = new Map();
for (const host of popular) { const parts = host.split("."); if (parts.length >= 3) { const parent = parts.slice(-2).join("."); children.set(parent, (children.get(parent) ?? 0) + 1); } }
const isEnding = (host) => host.split(".").length === 2 && (children.get(host) ?? 0) >= 5 && !popular.has(host) || /^(?:com?|net|org|gov|edu|ac)\.[a-z]{2}$/.test(host);
const isPopular = (host) => { const parts = host.split("."); return parts.some((_, i) => i < parts.length - 1 && popular.has(parts.slice(i).join("."))); };

const topicOf = (feed, path) => {
  const parts = path.split("/").slice(1);
  const name = feed === "eset" ? parts[0] : feed === "volexity" ? parts.find((p) => /^\d{4}-\d\d-\d\d/.test(p)) ?? parts.at(-1) : parts.at(-1);
  return name.replace(/\.\w{2,5}$/, "").replace(/^\d{4}[-_]\d\d(?:[-_]\d\d)?[-_ ]*/, "").replace(/[-_]+/g, " ").replace(/\bIOCs?\b(?: (?:for|from))?/gi, "").replace(/\s+/g, " ").trim().slice(0, 60);
};

const topics = [];
const topicIds = new Map();
const idOf = (feed, topic) => {
  const key = `${feed}|${topic}`;
  if (!topicIds.has(key)) { topicIds.set(key, topics.length); topics.push([FEEDS.indexOf(feed), topic]); }
  return topicIds.get(key);
};
const hashes = new Map();
const hosts = new Map();
const EMPTY = new Set(["md5", "sha1", "sha256"].map((kind) => createHash(kind).digest("hex")));
let popularHosts = 0;
for (const feed of FEEDS) {
  for (const { name, body } of openSource(feed, cache)) {
    if (SKIP.test(name) || body.length > 3e7) continue;
    const text = body.toString("utf8");
    const topic = topicOf(feed, name);
    for (const [found] of text.matchAll(/(?<![0-9a-zA-Z])(?:[0-9a-fA-F]{64}|[0-9a-fA-F]{40}|[0-9a-fA-F]{32})(?![0-9a-zA-Z])/g)) {
      const hash = found.toLowerCase();
      if (/^(.)\1+$/.test(hash) || EMPTY.has(hash) || /^0{12}/.test(hash) || !/[a-f]/.test(hash) || !/\d/.test(hash)) continue;
      if (hash.length < 64 && feed !== "eset" && !/(?:md5|sha-?1)/i.test(text)) continue;
      if (!hashes.has(hash)) hashes.set(hash, idOf(feed, topic));
    }
    for (const [found] of text.matchAll(/(?<![\w.@-])(?:[a-z0-9-]+(?:\[\.\]|\.))+(?:\[\.\])?[a-z]{2,}\b/gi)) {
      if (!found.includes("[.]")) continue;
      const host = found.replaceAll("[.]", ".").toLowerCase();
      if (NOT_HOST.test(host) || !endings.has(host.split(".").at(-1)) || isEnding(host) || host.length < 6 || hosts.has(host)) continue;
      if (isPopular(host) && !SHARED.test(host)) { popularHosts++; continue; }
      if (SHARED.test(host) && host.split(".").length < 3) continue;
      hosts.set(host, idOf(feed, topic));
    }
  }
}

let cleanFiles = 0;
let removed = 0;
if (dataset) for (const file of readdirSync(dataset)) {
  if (!file.endsWith(".jsonl.gz") || !existsSync(join(dataset, file))) continue;
  let text;
  try { text = gunzipSync(readFileSync(join(dataset, file))).toString(); } catch { continue; }
  for (const line of text.split("\n")) if (line[76] === "0") { cleanFiles++; if (hashes.delete(line.slice(6, 70))) removed++; }
}

const table = (entries) => {
  const labels = new Map(entries.sort((a, b) => a[0] - b[0]));
  const keys = [...labels.keys()];
  const ids = new Uint16Array(labels.values());
  return { count: keys.length, keys: Buffer.from(packKeys(keys)).toString("base64"), labels: deflateRawSync(Buffer.from(ids.buffer), { level: 9 }).toString("base64") };
};
const data = { hashes: table([...hashes].map(([hash, topic]) => [keyOfHex(hash), topic])), hosts: table([...hosts].map(([host, topic]) => [shortKey(hash53(host)), topic])), topics, feeds: FEEDS.map((feed) => SOURCES[feed].author) };
const built = new Date().toISOString().slice(0, 10);
const source = `export const BUILT = "${built}";\nexport const DATA = ${JSON.stringify(data)};\n`;
writeFileSync(new URL("../core/engine/data/reputation.js", import.meta.url), source);
console.log({ hashes: hashes.size, hosts: hosts.size, popularHosts, topics: topics.length, cleanFiles, removed, kilobytes: Math.round(source.length / 1024) });
