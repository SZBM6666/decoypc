import assert from "node:assert/strict";
import { test } from "node:test";
import { barelyRan, combine, lead } from "../web/words.js";

const report = { verdict: "nothing", facts: [], targets: [], findings: [], channels: [], limits: [], files: [], type: "Windows program" };
const run = (more, progress) => ({ supported: true, runner: "program", verdict: "nothing", ended: "waiting", events: [], leaks: [], opened: [], ...more, progress: { early: true, settled: true, ...progress } });

test("a program that started and waits gets an answer with an honest hint", () => {
  const waits = run();
  assert.equal(barelyRan(waits), false);
  assert.equal(combine(report, [waits], null).verdict, "nothing");
  const text = lead({ verdict: "nothing", report, run: waits, runs: [waits] });
  assert.match(text, /started in the fake PC and is now waiting/);
  assert.match(text, /not proof that it is safe/);
});

test("a program that needed something unknown, crashed or ran out of time stays unchecked", () => {
  for (const stopped of [run({}, { settled: false }), run({ ended: "crash" }, { settled: false }), run({ ended: "time" }, { settled: false })]) {
    assert.equal(barelyRan(stopped), true);
    assert.equal(combine(report, [stopped], null).verdict, "unreadable");
  }
});
