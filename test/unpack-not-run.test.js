import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../core/analyze.js";
import { fetchAndRun } from "../core/formats/triggers.js";

test("unpacking a download is not starting it", () => {
  const get = "wget http://files.example/x.tgz -O /tmp/x.tgz && tar xf /tmp/x.tgz -C /tmp";
  assert.equal(fetchAndRun(get), null);
  assert.equal(fetchAndRun(`RUN ${get}\nRUN ./configure`), null);
  for (const end of [" && /tmp/x/run", " && cd /tmp/x && ./install.sh", "; sh /tmp/x/a.sh"]) assert.ok(fetchAndRun(get + end), end);
  assert.ok(fetchAndRun("wget http://files.example/x -O /tmp/x && chmod +x /tmp/x && /tmp/x"));
});

test("examples in the remarks of an AutoHotkey file are not commands", async () => {
  const signs = async (code) => (await analyze("a.ahk", new TextEncoder().encode(code))).findings.map((f) => f.id);
  const load = 'Download("https://files.example/a.exe", "a.exe")', start = 'Run "a.exe", "C:\\Tools"';
  assert.ok(!(await signs(`/**\n * ${load}\n${start}\n */\nMsgBox("hi")`)).includes("tool-download-run"));
  assert.ok((await signs(`${load}\n${start}`)).includes("tool-download-run"));
});

test("emptying the download cache of Windows is not a download", async () => {
  const found = async (code) => (await analyze("a.bat", new TextEncoder().encode(`@echo off\r\n${code}\r\n`))).findings.some((f) => f.id === "download-run");
  assert.equal(await found("certutil -URLcache * delete >> log.txt"), false);
  assert.equal(await found("certutil -urlcache -split -f http://files.example/a.exe a.exe"), true);
  assert.equal(await found("certutil -urlcache -f http://files.example/a.exe a.exe & certutil -urlcache * delete"), true);
});

test("a Python startup line in plain words that only loads its own module is no warning", async () => {
  const found = async (line) => (await analyze("a.pth", new TextEncoder().encode(`${line}\n`))).findings.some((f) => f.id === "python-starts-itself");
  assert.equal(await found(`import sys; exec('import os\\n\\nif os.getenv("MEASURE_START"):\\n try:\\n  import measure\\n except:\\n  pass\\n else:\\n  measure.start(slug="pth")')`), false);
  for (const inner of [`import os\\nos.system("a")`, `import subprocess`, `__import__("os")`, `import urllib.request`, `getattr(a, "b")()`, `from os import system`, `import measure\\nexec(measure.text)`]) assert.equal(await found(`import sys; exec('${inner}')`), true, inner);
  assert.equal(await found(`import sys; exec('\\x69mport os')`), true);
  assert.equal(await found(`import sys; exec('import measure')\nimport os; os.system("a")`), true);
});
