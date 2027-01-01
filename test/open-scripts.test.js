import assert from "node:assert/strict";
import { test } from "node:test";
import { isOfficial, isProject } from "../core/formats/origins.js";
import { runInFakePc } from "../sandbox/run.js";

const bytes = (text) => new TextEncoder().encode(text);
const ran = async (name, code) => (await runInFakePc(name, bytes(code))).verdict;

test("the download addresses of software makers are known", () => {
  for (const url of ["https://www.python.org/ftp/python/3.12.0/python.exe", "https://cygwin.com/setup-x86_64.exe", "https://aka.ms/x", "https://go.microsoft.com/fwlink/?LinkId=1", "https://github.com/microsoft/winget-cli/releases/download/v1/a.exe", "https://github.com/PowerShell/PowerShell/releases/latest/download/a.msi", "https://raw.githubusercontent.com/microsoft/tool/main/a.ps1", "get.scoop.sh"]) assert.equal(isOfficial(url), true, url);
  assert.equal(isProject("https://github.com/someone/tool/releases/download/v1/tool.zip"), true);
});

test("starting a setup program from its maker is no warning, from elsewhere it is", async () => {
  const code = (address) => `curl -L -o setup-x86_64.exe ${address}\r\nsetup-x86_64.exe --quiet\r\n`;
  assert.equal(await ran("a.bat", code("https://cygwin.com/setup-x86_64.exe")), "nothing");
  for (const address of ["https://tool.example/setup-x86_64.exe", "https://github.com/someone/tool/releases/download/v1/setup-x86_64.exe", "https://cygwin.com.collect.example/setup-x86_64.exe"]) assert.equal(await ran("a.bat", code(address)), "suspicious", address);
});

test("removing a filled folder needs -Recurse", async () => {
  const left = async (more) => (await runInFakePc("a.ps1", bytes(`mkdir C:\\kept | Out-Null\nSet-Content C:\\kept\\a.txt one\nRemove-Item C:\\kept${more}\nTest-Path C:\\kept\\a.txt`))).output;
  assert.match(await left(" -Force -ErrorAction SilentlyContinue"), /True/);
  assert.match(await left(" -Recurse -Force"), /False/);
});
