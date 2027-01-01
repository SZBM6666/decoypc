import assert from "node:assert/strict";
import { test } from "node:test";
import { looksOf } from "../ai/looks.js";
import { parsePeFile } from "../ai/pefile.js";
import { weigh } from "../core/evidence.js";
import { combine } from "../web/words.js";
import { buildProgram } from "./program-kit.js";

const opinion = (score, second, looks = {}) => ({ score, second, label: "unsure", reasons: [], looks: { anonymous: false, packedOpenly: false, ...looks } });
const run = (...events) => ({ supported: true, runner: "program", verdict: "nothing", ended: "finished", files: [], leaks: [], opened: [], events: events.map(([kind, title]) => ({ kind, title, detail: "", severity: 1 })) });
const copies = ["write", "Copied itself to another folder"], starts = ["startup", "Set itself to start with Windows"], unpacks = ["unpacked", "Unpacked hidden code in memory and ran it"];
const report = { verdict: "nothing", type: "Windows program", facts: [], findings: [], targets: [], channels: [], limits: [], notes: [] };

test("one doubtful score is no proof, but a doubtful score together with other signs is a warning", () => {
  assert.equal(weigh(opinion(0.97, 0.9), run()), null);
  assert.equal(weigh(opinion(0.97, 0.9, { anonymous: true }), run()).length, 1);
  assert.equal(weigh(opinion(0.95, 0.8), run(copies, starts)).length, 2);
  assert.equal(combine(report, [run(copies, starts)], opinion(0.95, 0.8)).verdict, "suspicious");
  assert.equal(combine(report, [run()], opinion(0.97, 0.9)).verdict, "nothing");
});

test("a normal installer or an unsigned tool stays quiet when the models find it normal", () => {
  assert.equal(weigh(opinion(0.6, 0.5, { anonymous: true }), run(copies, starts)), null);
  assert.equal(weigh(opinion(0.1, 0.1, { anonymous: true }), run(copies, starts, unpacks)), null);
});

test("good programs are packed too, so unpacking is no sign and UPX lowers the doubt", () => {
  assert.equal(weigh(opinion(0.98, 0.93), run(unpacks)), null);
  assert.equal(weigh(opinion(0.97, 0.95, { anonymous: true }), run()).length, 1);
  assert.equal(weigh(opinion(0.97, 0.95, { anonymous: true, packedOpenly: true }), run()), null);
});

test("without the second model nothing is added up", () => {
  assert.equal(weigh(null, run(copies)), null);
  assert.equal(weigh({ ...opinion(0.9, null), looks: null }, run(copies)), null);
});

test("a program that says nothing about itself is recognised", () => {
  const program = buildProgram({ code: ({ call }) => call("ExitProcess", 0) });
  assert.deepEqual(looksOf(parsePeFile(program), program), { anonymous: true, packedOpenly: false });
  const upx = buildProgram({ code: ({ call }) => call("ExitProcess", 0), sections: [{ name: "UPX1", rva: 0x3000, bytes: [1, 2, 3] }] });
  assert.equal(looksOf(parsePeFile(upx), upx).packedOpenly, true);
  const console = program.slice();
  console[0x80 + 24 + 68] = 3;
  assert.equal(looksOf(parsePeFile(console), console).anonymous, false);
});
