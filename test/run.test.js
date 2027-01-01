import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { analyze, detectType } from "../core/analyze.js";
import { decodeScript } from "../core/decoders.js";
import { EXAMPLES } from "../core/examples.js";

const bytes = (text) => new TextEncoder().encode(text);
const check = (name, text) => analyze(name, typeof text === "string" ? bytes(text) : text);

function zip(files, encrypted = false) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content), packed = deflateRawSync(raw), label = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(encrypted ? 1 : 0, 8); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42);
    locals.push(local, label, packed); central.push(entry, label);
    offset += 30 + label.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...central, end]));
}

test("a password stealer that posts to a webhook is dangerous", async () => {
  const report = await check(EXAMPLES.stealer.name, EXAMPLES.stealer.make());
  assert.equal(report.verdict, "danger");
  assert.deepEqual(report.targets.map((t) => t.id).sort(), ["discord", "passwords", "wallets"]);
  assert.equal(report.channels[0].id, "webhook");
});

test("a hidden remote code loader is decoded and found", async () => {
  const report = await check(EXAMPLES.backdoor.name, EXAMPLES.backdoor.make());
  assert.equal(report.verdict, "danger");
  assert.ok(report.findings.some((f) => f.id === "remote-eval"));
  assert.ok(report.decoded.some((d) => d.text.includes("example.invalid")));
});

test("an ordinary script has no findings", async () => {
  const report = await check(EXAMPLES.plain.name, EXAMPLES.plain.make());
  assert.equal(report.verdict, "nothing");
  assert.equal(report.findings.length, 0);
});

test("a webhook alone is not called malware", async () => {
  const report = await check("log.lua", `local url = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnop"`);
  assert.equal(report.verdict, "nothing");
});

test("known hosts match subdomains but not lookalikes", async () => {
  assert.equal((await check("a.txt", "https://v3.fivems.lt/x")).verdict, "danger");
  assert.equal((await check("a.txt", "https://fivems.lt")).verdict, "danger");
  assert.equal((await check("a.txt", "https://notfivems.lt/x")).verdict, "nothing");
  assert.equal((await check("a.txt", "https://fivems.lt.example.com/x")).verdict, "nothing");
});

test("files inside nested archives are checked", async () => {
  const inner = zip([["free_nitro.py", EXAMPLES.stealer.make()]]);
  const report = await check("game.zip", zip([["readme.txt", "hi"], ["data.zip", inner]]));
  assert.equal(report.verdict, "danger");
  assert.match(report.targets[0].source, /game\.zip > data\.zip > free_nitro\.py/);
});

test("a locked archive is never reported as clean", async () => {
  const report = await check("setup.zip", zip([["setup.exe", "MZ"]], true));
  assert.equal(report.verdict, "suspicious");
  assert.equal(report.limits.length, 1);
  assert.equal((await check("x.zip", zip([["notes.txt", "x"]], true))).verdict, "unreadable");
});

test("unsupported archives are never reported as clean", async () => {
  assert.equal((await check("a.rar", new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0]))).verdict, "unreadable");
});

test("disguised names are found", async () => {
  assert.equal((await check("invoice.pdf.exe", "x")).verdict, "suspicious");
  assert.equal((await check("photo\u202egnp.exe", "x")).verdict, "suspicious");
});

test("broken files do not crash the check", async () => {
  await check("empty.exe", new Uint8Array());
  for (let size = 1; size < 400; size += 13) {
    const data = new Uint8Array(size).fill(0xff);
    data.set([0x4d, 0x5a].slice(0, size));
    await check("broken.exe", data);
    data.set([0x50, 0x4b, 3, 4].slice(0, size));
    await check("broken.zip", data);
  }
});

test("script decoder reads common encodings", () => {
  const code = `require("https").get("https://example.invalid/a")`;
  const numbers = [...code].map((c) => c.charCodeAt(0));
  assert.ok(decodeScript(`"${btoa(code)}"`).some((l) => l.text === code));
  assert.ok(decodeScript(numbers.join(",")).some((l) => l.text === code));
  assert.ok(decodeScript(numbers.map((n) => "\\x" + n.toString(16).padStart(2, "0")).join("")).some((l) => l.text === code));
  assert.ok(decodeScript(numbers.map((n) => n ^ 77).join(",")).some((l) => l.text === code));
});

test("file types are detected from content", () => {
  assert.equal(detectType("cat.png", new Uint8Array([0x4d, 0x5a])), "Windows program");
  assert.equal(detectType("mod.jar", new Uint8Array([0x50, 0x4b, 3, 4])), "Java program");
});

test("the MCP server lists its tools and checks a file", async () => {
  const folder = await mkdtemp(join(tmpdir(), "decoypc-"));
  const path = join(folder, "webpack_builder.js");
  await writeFile(path, EXAMPLES.backdoor.make());
  const child = spawn(process.execPath, [new URL("../bin/decoypc.js", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"), "mcp"]);
  const answers = [];
  let buffer = "";
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      answers.push(...lines.map((l) => JSON.parse(l)));
      if (answers.length === 4) resolve();
    });
  });
  const ask = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  ask(1, "initialize", { protocolVersion: "2025-06-18" });
  ask(2, "tools/list");
  ask(3, "tools/call", { name: "check_file", arguments: { path } });
  ask(4, "tools/call", { name: "read_decoded", arguments: { path, layer: 0 } });
  await done;
  child.kill();
  await rm(folder, { recursive: true });
  const answer = (id) => answers.find((a) => a.id === id).result;
  assert.equal(answer(2).tools.length, 2);
  assert.equal(JSON.parse(answer(3).content[0].text).verdict, "danger");
  assert.match(JSON.parse(answer(4).content[0].text).text, /example\.invalid/);
});
