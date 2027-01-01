import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { contextOf } from "../core/engine/context.js";
import { DATA } from "../core/engine/data/rules.js";
import { cleanFiles } from "./clean-files.mjs";
import { extractStrings } from "../core/bytes.js";
import { hash53 } from "../core/engine/hash.js";
import { unpackJson } from "../core/engine/packed.js";
import { RuleSet } from "../core/engine/rules.js";

os.setPriority(19);
const lists = process.argv.slice(2);
if (!lists.length) throw new Error("Usage: node tools/tune-rules.mjs <list of clean files>...");
const data = await unpackJson(DATA);
const set = new RuleSet({ strings: data.strings, rules: data.rules.map(([name, , , , , strings, condition]) => ({ name, strings, condition })) });
const seen = new Map();
const fired = new Map();
let files = 0;
for await (const bytes of cleanFiles(lists)) {
  files++;
  const places = set.find(bytes);
  const flat = Uint8Array.from(extractStrings(bytes).join("\n"), (c) => (c.charCodeAt(0) > 255 ? 63 : c.charCodeAt(0)));
  for (const [index, found] of set.find(flat, { flattened: true })) if (!places.has(index)) places.set(index, found.map(() => NaN));
  for (const index of places.keys()) seen.set(index, (seen.get(index) ?? 0) + 1);
  for (const { rule } of set.match(places, contextOf(bytes))) fired.set(rule.name, (fired.get(rule.name) ?? 0) + 1);
}
const target = new URL("./rule-settings.json", import.meta.url);
let known = { drop: {}, common: [] };
try { known = JSON.parse(readFileSync(target, "utf8")); } catch {}
const common = new Set(known.common);
for (const index of seen.keys()) common.add(hash53(JSON.stringify(data.strings[index][2])));
const drop = { ...known.drop };
for (const [name, count] of fired) drop[name] = Math.max(drop[name] ?? 0, count);
writeFileSync(target, JSON.stringify({ drop, common: [...common].sort((a, b) => a - b) }));
console.log({ files, commonStrings: common.size, droppedRules: Object.keys(drop).length });
