import { readFileSync, writeFileSync } from "node:fs";
import { openSource, SOURCES } from "./sources.mjs";

const cache = process.argv[2];
if (!cache) throw new Error("Usage: node tools/build-notices.mjs <cache folder>");
const USES = {
  reversinglabs: "YARA rules and certificate blocklist (rules.js)", detection: "YARA rules and certificate blocklist (rules.js)", trellix: "YARA rules (rules.js)", elceef: "YARA rules (rules.js)",
  volexity: "YARA rules (rules.js), file fingerprints and hosts (reputation.js)", capa: "capability rules (capabilities.js)", eset: "file fingerprints and hosts (reputation.js)", talos: "file fingerprints and hosts (reputation.js)", unit42: "file fingerprints and hosts (reputation.js)",
};
const line = "=".repeat(78);
const parts = ["The data files in this folder were built from the public sources below.\nThe rules were translated into a compact form, and rules that did not fit were left out.\nFingerprints and hosts are stored as shortened hashes."];
let apache = null;
for (const [name, use] of Object.entries(USES)) {
  const { author, licence, archive } = SOURCES[name];
  const files = openSource(name, cache).filter(({ name: path }) => /^[^/]+\/(?:LICENSE|LICENCE|COPYING)(?:\.\w+)?$/i.test(path));
  if (!files.length) throw new Error(`No licence file in ${name}`);
  const text = files[0].body.toString("utf8").replaceAll("\r", "").trim();
  if (licence === "Apache-2.0") apache ??= text;
  const [, owner, repository] = /github\.com\/([^/]+)\/([^/]+)/.exec(archive);
  parts.push(`${line}\n${author}: https://github.com/${owner}/${repository}\nUsed for: ${use}\nLicence: ${licence}${licence === "Apache-2.0" ? " (full text at the end)" : `\n\n${text}`}`);
}
parts.push(`${line}\nEMBER2024: https://huggingface.co/datasets/joyce8/EMBER2024\nUsed for: similarity table (similarity.js) and capability weights (capabilities.js)\nLicence: Apache-2.0 (full text below)\nPaper: https://arxiv.org/abs/2506.05074`);
parts.push(readFileSync(new URL("./notices-listed.txt", import.meta.url), "utf8").trim());
parts.push(`${line}\nroots.js holds the public keys of certificate authorities.`);
parts.push(`${line}\nApache License 2.0\n\n${apache}`);
writeFileSync(new URL("../core/engine/data/LICENSE.txt", import.meta.url), `${parts.join("\n\n")}\n`);
console.log(parts.length, "notices");
