import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { analyze } from "../core/analyze.js";
import { judgeListedText } from "../core/engine/listed.js";

const bytes = (text) => new TextEncoder().encode(text);
const ids = async (name, data) => (await analyze(name, typeof data === "string" ? bytes(data) : data)).findings.map((f) => f.id);
function tgz(files) {
  const blocks = [];
  for (const [name, text] of Object.entries(files)) {
    const head = Buffer.alloc(512), body = Buffer.from(text);
    head.write(name, 0); head.write("0000644\0", 100); head.write(body.length.toString(8).padStart(11, "0") + "\0", 124); head.write("ustar\0" + "00", 257); head.write("0", 156);
    head.write("        ", 148); head.write([...head].reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return new Uint8Array(gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)])));
}

test("a published package on the list is named, a safe version of it is not", async () => {
  const pack = (version) => tgz({ "package/package.json": JSON.stringify({ name: "axios", version }), "package/index.js": "module.exports = 1;" });
  const bad = await analyze("axios.tgz", pack("1.14.1"));
  assert.equal(bad.verdict, "danger");
  assert.ok(bad.findings.some((f) => f.id === "listed-package" && f.detail.includes("axios 1.14.1")));
  assert.equal((await analyze("axios.tgz", pack("1.14.0"))).verdict, "nothing");
});

test("a project that installs a listed package is reported", async () => {
  assert.ok((await ids("package.json", JSON.stringify({ name: "my-app", dependencies: { "plain-crypto-js": "^4.2.0" } }))).includes("listed-part"));
  assert.ok((await ids("package.json", JSON.stringify({ name: "my-app", dependencies: { chalk: "5.6.1" } }))).includes("listed-part"));
  const byName = await analyze("package.json", bytes(JSON.stringify({ name: "my-app", dependencies: { "plain-crypto-js": "^9.0.0" } })));
  assert.equal(byName.verdict, "suspicious");
  assert.equal((await analyze("package.json", bytes(JSON.stringify({ name: "my-app", dependencies: { "plain-crypto-js": "4.2.1" } })))).verdict, "danger");
  assert.deepEqual(await ids("package.json", JSON.stringify({ name: "my-app", dependencies: { chalk: "^5.6.0", fs: "0.0.1-security", http: "*" } })), []);
});

test("lock files of all common tools are read", async () => {
  const cases = {
    "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "x" }, "node_modules/a/node_modules/chalk": { version: "5.6.1" } } }),
    "npm-shrinkwrap.json": JSON.stringify({ dependencies: { a: { version: "1.0.0", dependencies: { chalk: { version: "5.6.1" } } } } }),
    "yarn.lock": '# yarn lockfile v1\n\nchalk@^5.0.0, chalk@^5.6.0:\n  version "5.6.1"\n  resolved "x"\n',
    "pnpm-lock.yaml": "packages:\n\n  chalk@5.6.1:\n    resolution: {integrity: x}\n",
    "bun.lock": '{\n  "packages": {\n    "chalk": ["chalk@5.6.1", "", {}, "x"],\n  }\n}\n',
  };
  for (const [name, text] of Object.entries(cases)) {
    assert.equal((await judgeListedText(name, text)).length, 1, name);
    assert.equal((await judgeListedText(name, text.replaceAll("5.6.1", "5.6.0"))).length, 0, name);
  }
});

test("names in other places do not count", async () => {
  assert.deepEqual(await judgeListedText("notes.txt", "chalk==5.6.1\nplain-crypto-js"), []);
  assert.deepEqual(await judgeListedText("package.json", '{"dependencies":{"mine":"file:../plain-crypto-js","other":"someone/plain-crypto-js"}}'), []);
  assert.deepEqual(await judgeListedText("package.json", "not json"), []);
});

test("a project of your own with the name of a listed package is not blamed", async () => {
  assert.deepEqual(await ids("package.json", JSON.stringify({ name: "plain-crypto-js", version: "1.0.0" })), []);
});

test("a listed VS Code extension is named", async () => {
  const pack = (name) => tgz({ "extension/package.json": JSON.stringify({ name, publisher: "RobertJyn", version: "1.0.0", engines: { vscode: "^1.0.0" } }), "extension/extension.js": "exports.activate = () => {};" });
  assert.ok((await ids("a.tgz", pack("Shdgugd7315"))).includes("listed-extension"));
  assert.deepEqual(await ids("a.tgz", pack("something-else")), []);
});

test("each check row says the same as its label", async () => {
  const { opinions } = await import("../web/words.js");
  const row = (list, name) => list.find((item) => item.name === name).verdict;
  const report = (weight, verdict) => ({ verdict, findings: [{ id: "listed-part", weight, title: "On a list" }], targets: [], engines: [] });
  const maybe = opinions({ report: report(60, "suspicious"), run: null, opinion: null, trail: [] });
  assert.equal(row(maybe, "Known malware lists"), "suspicious");
  assert.equal(row(maybe, "Reading the content"), "clean");
  const sure = opinions({ report: report(120, "danger"), run: null, opinion: null, trail: [] });
  assert.equal(row(sure, "Known malware lists"), "malicious");
  assert.equal(row(sure, "Reading the content"), "clean");
});
