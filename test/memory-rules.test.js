import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../core/analyze.js";

const judge = (text) => analyze("memory.txt", new TextEncoder().encode(text), { memoryOf: { bytes: new Uint8Array(0), type: "Windows program" } });
const NAMES = ["DisableRealtimeMonitoring", "DisableAntiSpyware"];

test("detection rules that a security tool holds in memory are not its own behaviour", async () => {
  const capa = NAMES.map((name) => `            - string: /${name}/i`).join("\r\n");
  const yara = NAMES.map((name, i) => `    $a${i} = "${name}" ascii wide`).join("\n");
  for (const text of [capa, yara]) assert.deepEqual((await judge(`rule list\n${text}\nend of list`)).findings, []);
});

test("the same names count when the program holds them for itself, also beside a rule", async () => {
  const own = NAMES.join("\n"), script = NAMES.map((name, i) => `$a${i} = "${name}"`).join("\n");
  const rule = NAMES.map((name) => `  - string: /${name}/i`).join("\n");
  for (const text of [own, script, `${rule}\n${own}`]) assert.ok((await judge(text)).findings.some((found) => found.id === "defender-off"), text);
});
