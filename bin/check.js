import { readFile, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { analyze, MAX_SIZE } from "../core/analyze.js";
import { checkFiles } from "../core/files.js";
import { settle } from "../web/partial.js";
import { alreadyRan, combine } from "../web/words.js";

const RUN_TIME = 15000;

function work(task, name, bytes, limit, extra = {}) {
  return new Promise((done) => {
    const events = [];
    const worker = new Worker(new URL("./worker.js", import.meta.url), { workerData: { task, name, bytes, milliseconds: RUN_TIME, ...extra }, stdout: true, stderr: true, env: {} });
    let settled = false;
    const finish = (answer) => { if (settled) return; settled = true; clearTimeout(timer); worker.terminate(); done({ events, ...answer }); };
    let timer = setTimeout(() => finish({ stopped: "time" }), limit);
    worker.on("message", (message) => {
      if (message.event) events.push(message.event);
      else if (message.more) { clearTimeout(timer); timer = setTimeout(() => finish({ stopped: "time" }), message.more + 9000); } else finish(message);
    });
    worker.on("error", (error) => finish({ error: error.message }));
    worker.on("exit", () => finish({ error: "The fake PC stopped." }));
  });
}

async function run({ name, bytes, files, parts, purpose, place }) {
  const { result, events, stopped, error } = await work("run", name, bytes, RUN_TIME + 9000, { files, parts, purpose, place });
  return settle({ name, ...(result ?? { supported: true, partial: true, ended: stopped ?? "crash", events, error }) });
}

export async function checkFile(path, { passwords = [] } = {}) {
  const file = resolve(path);
  if ((await stat(file)).size > MAX_SIZE) throw new Error("This file is larger than 200 MB");
  const bytes = new Uint8Array(await readFile(file));
  const name = basename(file);
  const { report, programs: inside } = await checkFiles(name, bytes, { passwords, limit: 6 });
  const programs = inside.length ? inside : [{ name, bytes }];
  const runs = [];
  const opinions = [];
  for (const program of programs) {
    if (alreadyRan(runs, program)) continue;
    const result = await run(program);
    if (result.memory) result.memoryReport = await analyze("memory.txt", new TextEncoder().encode(result.memory), { memoryOf: { bytes: program.bytes, type: program.bytes[0] === 0x4d && program.bytes[1] === 0x5a ? "Windows program" : "" } });
    runs.push(result);
    const opinion = await work("model", program.name, program.bytes, 45000);
    if (opinion.result) opinions.push(opinion.result);
    if (result.verdict === "danger") break;
  }
  return combine(report, runs, opinions.sort((a, b) => (b.label === "malicious") - (a.label === "malicious") || b.score - a.score)[0] ?? null);
}
