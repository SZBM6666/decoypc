import test from "node:test";
import assert from "node:assert/strict";
import { checkFiles, fileTree, flatten, worstFiles } from "../core/files.js";
import { runInFakePc } from "../sandbox/run.js";
import { archive } from "./archives-kit.js";
import { fakeProgram, join, zip } from "./files-kit.js";

const STEALER = `const hook = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz"; read("Local Storage/leveldb"); read("discord/Local Storage/leveldb"); read("Login Data", "encrypted_key"); read("exodus.wallet", "Exodus/exodus.wallet", "nkbihfbeogaeaoehlefnkodbefgpgknn");`;

test("every file has its own result and the worst one comes first", async () => {
  const inner = zip([["bad.js", STEALER], ["ok.txt", "fine"]]);
  const { report, tree } = await checkFiles("pack.zip", zip([["a.txt", "hello"], ["mods/inner.zip", inner], ["z.txt", "bye"]]));
  assert.equal(report.verdict, "danger");
  assert.equal(tree.children[0].name, "mods/inner.zip");
  assert.equal(tree.children[0].children[0].name, "bad.js");
  assert.equal(tree.children[0].children[0].verdict, "danger");
  assert.ok(tree.children[0].children[0].reasons.length >= 2);
  assert.equal(tree.children.find((file) => file.name === "a.txt").verdict, "nothing");
  assert.deepEqual(tree.counts, { danger: 1, suspicious: 0, unreadable: 0, nothing: 3 });
  assert.match(flatten(tree).find((file) => file.name === "bad.js").sha256, /^[0-9a-f]{64}$/);
  assert.equal(worstFiles(report)[0].name, "bad.js");
});

test("a locked file is shown as locked, not as clean", async () => {
  const { tree } = await checkFiles("pack.zip", zip([["secret.7z", archive("secret.7z")]]));
  const locked = flatten(tree).find((file) => file.name === "tool.py");
  assert.equal(locked.locked, true);
  assert.notEqual(locked.verdict, "nothing");
});

test("the program is run with the files beside it, and helpers come last", async () => {
  const files = [["Game/vc_redist.exe", fakeProgram()], ["Game/setup.exe", join(fakeProgram(), new Uint8Array(8))], ["Game/engine.dll", fakeProgram({ library: true })], ["Game/config.ini", "a=1"], ["Game/data/tool.py", "print(1)"], ["readme.txt", "hi"]];
  const { programs } = await checkFiles("Game.zip", zip(files));
  assert.equal(programs[0].name, "setup.exe");
  assert.equal(programs[0].path, "Game.zip > Game/setup.exe");
  assert.ok(programs[0].why);
  const near = programs[0].files.map((file) => file.name);
  for (const name of ["engine.dll", "config.ini", "data/tool.py", "../readme.txt"]) assert.ok(near.includes(name), name);
  assert.ok(!programs.some((program) => program.name === "engine.dll"));
  assert.ok(programs.findIndex((program) => program.name === "vc_redist.exe") !== 0);
});

test("a file named in a start script is chosen first", async () => {
  const { programs } = await checkFiles("pack.zip", zip([["aaa.js", "console.log(1)"], ["zz_core.js", "console.log(2)"], ["start.bat", "node zz_core.js"]]));
  assert.equal(programs[0].name, "zz_core.js");
  assert.match(programs[0].why, /start\.bat/);
});

test("a chosen script can read its neighbour in the fake PC", async () => {
  const { programs } = await checkFiles("pack.zip", zip([["main.js", `console.log(require("fs").readFileSync("settings.cfg", "utf8"))`], ["settings.cfg", "neighbour-text"]]));
  const result = await runInFakePc(programs[0].name, programs[0].bytes, { files: programs[0].files, parts: programs[0].parts });
  assert.match(result.output, /neighbour-text/);
});

test("the server scripts of a FiveM resource run together", async () => {
  const { programs } = await checkFiles("res.zip", zip([["shop/fxmanifest.lua", `fx_version 'cerulean'\nserver_scripts { 'a.lua', 'b.lua' }`], ["shop/a.lua", "x = 1"], ["shop/b.lua", "print(x)"]]));
  assert.deepEqual(programs[0].parts.map((part) => part.name), ["a.lua", "b.lua"]);
  assert.equal(programs.length, 1);
});

test("a single file gives a tree with one node", async () => {
  const { report, tree, programs } = await checkFiles("hello.js", new TextEncoder().encode("console.log(1)"));
  assert.equal(tree.children.length, 0);
  assert.equal(programs.length, 1);
  assert.equal(fileTree(report).verdict, "nothing");
});
