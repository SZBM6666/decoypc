import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkFiles } from "../core/files.js";
import { holds, readInstaller } from "../core/msi.js";
import { runInFakePc } from "../sandbox/run.js";

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.bin`, import.meta.url)));
const check = async (name) => {
  const { report, programs } = await checkFiles("setup.msi", fixture(name)), runs = [];
  for (const { name: label, bytes, files } of programs) runs.push({ name: label, ...(await runInFakePc(label, bytes, { files })) });
  return { report, runs };
};

test("the script that a Windows installer starts is run in the fake PC", async () => {
  const { runs } = await check("installer-thief");
  assert.deepEqual(runs.map((run) => run.name).sort(), ["Collect.vbs", "install actions.cmd"]);
  const thief = runs.find((run) => run.name === "Collect.vbs");
  assert.equal(thief.verdict, "danger");
  assert.ok(thief.leaks.some((leak) => leak.destination.includes("collect.example")));
});

test("an honest installer that writes a log and a greeting stays without a warning", async () => {
  const { report, runs } = await check("installer-honest");
  assert.equal(report.verdict, "nothing");
  assert.equal(runs.length, 2);
  for (const run of runs) assert.equal(run.verdict, "nothing");
  assert.ok(runs.some((run) => run.events.some((e) => e.detail.endsWith("\\greeting.txt"))));
  assert.ok(!runs.some((run) => /bye/.test(run.output)));
});

test("the conditions of a Windows installer are judged for a first installation", () => {
  const yes = ["", "NOT Installed", 'NOT REMOVE~="ALL" AND VersionNT64', "VersionNT >= 603 OR Other", "&Main=3 AND NOT (!Main=3)", "(((", 'ProductName >< "emo"'];
  const no = ["Installed", 'REMOVE="ALL"', "(NOT Installed) AND (NOT VersionNT64)", 'REMOVE><"ALL" OR UPGRADINGPRODUCTCODE'];
  const properties = new Map([["ProductName", "Demo"]]);
  for (const text of yes) assert.equal(holds(text, properties), true, text);
  for (const text of no) assert.equal(holds(text, properties), false, text);
  assert.equal(readInstaller([]), null);
});
