import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { hash53 } from "../core/engine/hash.js";
import { packKeys, shortKey } from "../core/engine/keys.js";
import { entryKey, pythonName } from "../core/engine/listed.js";

const [parsed, extensions, removed, popularNpm, popularPython, date] = process.argv.slice(2);
if (!date) throw new Error("Usage: node tools/build-listed.mjs <parsed OpenSSF entries jsonl> <malext detailed csv> <VS Marketplace RemovedPackages.md> <npm-high-impact tgz> <top PyPI packages json> <date of the lists>");

const popular = new Set([...gunzipSync(readFileSync(popularNpm)).toString("latin1").matchAll(/^\s+'([^'\n]+)',?$/gm)].map(([, name]) => `npm|${name}`));
for (const { project } of JSON.parse(readFileSync(popularPython, "utf8")).rows) popular.add(`pypi|${pythonName(project)}`);
const ECOSYSTEMS = { npm: "npm", PyPI: "pypi", NuGet: "nuget" };
const packages = new Set(), skipped = [];
for (const line of readFileSync(parsed, "utf8").split("\n")) {
  if (!line) continue;
  const entry = JSON.parse(line), kind = ECOSYSTEMS[entry.eco];
  if (!kind) continue;
  const name = kind === "npm" ? entry.name : kind === "pypi" ? pythonName(entry.name) : entry.name.toLowerCase();
  const every = entry.all && !popular.has(`${kind}|${name}`);
  if (entry.all && !every) skipped.push(name);
  if (every) packages.add(entryKey(kind, name));
  for (const version of entry.v) if (!/-security/.test(version)) packages.add(entryKey(kind, name, version));
}

const rows = (text) => text.replace(/^\ufeff/, "").split(/\r?\n/).map((line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]));
const LEVELS = { Malware: 0, Spyware: 0, "Search Hijacking": 1, Adware: 1, "Bundling Unwanted Software": 1 };
const groups = [new Set(), new Set()];
for (const [id, , reason] of rows(readFileSync(extensions, "utf8"))) if (/^[a-p]{32}$/.test(id ?? "") && reason in LEVELS) groups[LEVELS[reason]].add(entryKey("chrome", id));
for (const line of readFileSync(removed, "utf8").split("\n")) {
  const [, id, , type] = line.split("|").map((cell) => cell.trim());
  if (!/^[\w-]+\.[\w-]+$/.test(id ?? "")) continue;
  if (/malware|malicious/i.test(type)) groups[0].add(entryKey("vscode", id.toLowerCase()));
  else if (/impersonation|untrustworthy/i.test(type)) groups[1].add(entryKey("vscode", id.toLowerCase()));
}
for (const key of groups[0]) groups[1].delete(key);

const pack = (texts) => { const keys = [...new Set([...texts].map((text) => shortKey(hash53(text))))].sort((a, b) => a - b); return { count: keys.length, keys: Buffer.from(packKeys(keys)).toString("base64") }; };
writeFileSync(new URL("../core/engine/data/listed-packages.js", import.meta.url), `export const BUILT = "${date}";\nexport const DATA = ${JSON.stringify(pack(packages))};\n`);
writeFileSync(new URL("../core/engine/data/listed-extensions.js", import.meta.url), `export const BUILT = "${date}";\nexport const DATA = ${JSON.stringify({ harmful: pack(groups[0]), unwanted: pack(groups[1]) })};\n`);
console.log({ packages: packages.size, skipped, harmful: groups[0].size, unwanted: groups[1].size });
