import assert from "node:assert/strict";
import { test } from "node:test";
import { isWebPage, linkInside, nameInHeader, nameOfDownload, readAddress } from "../web/address.js";

const bytes = (text) => new TextEncoder().encode(text);

test("links to pages become links to files", () => {
  const cases = {
    "https://github.com/a/b/blob/main/src/x.lua?raw=1": "https://raw.githubusercontent.com/a/b/main/src/x.lua",
    "https://github.com/a/b": "https://codeload.github.com/a/b/zip/HEAD",
    "https://github.com/a/b/releases/download/v1/x.zip": "https://github.com/a/b/releases/download/v1/x.zip",
    "https://pastebin.com/AbCd1234": "https://pastebin.com/raw/AbCd1234",
    "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing": "https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOpQrStUv&export=download&confirm=t",
    "https://www.dropbox.com/s/abc/x.zip?dl=0": "https://www.dropbox.com/s/abc/x.zip?dl=1",
    "cdn.example.com/x.exe": "https://cdn.example.com/x.exe",
    " <https://example.com/x.exe> ": "https://example.com/x.exe",
  };
  for (const [given, wanted] of Object.entries(cases)) assert.equal(readAddress(given), wanted);
});

test("text that is not a web address is refused", () => {
  for (const text of ["", "hello", "two words.com/x", "file:///C:/x.exe", "javascript:alert(1)", "https://name:pass@example.com/x", "notes.txt", "data:text/html,x"]) assert.equal(readAddress(text), null, text);
});

test("file names come out clean", () => {
  assert.equal(nameInHeader("attachment; filename=\"a.zip\"; filename*=UTF-8''%C3%A1rv%C3%ADz.zip"), "\u00e1rv\u00edz.zip");
  assert.equal(nameInHeader("attachment; filename=a.exe"), "a.exe");
  assert.equal(nameOfDownload({ url: "https://example.com/a%20b.exe?x=1", name: "" }), "a b.exe");
  assert.equal(nameOfDownload({ url: "https://example.com/", name: "..\\..\\photo\u202egnp.exe" }), ".._.._photognp.exe");
  assert.equal(nameOfDownload({ url: "https://example.com/%zz", name: "" }), "%zz");
});

test("a web page is told apart from a file", () => {
  assert.ok(isWebPage(bytes("\n<!-- x --><!DOCTYPE html><html>"), "download"));
  assert.ok(!isWebPage(bytes("print('<html>')"), "x.lua"));
  assert.ok(!isWebPage(bytes("<!doctype html>"), "page.html"));
  const hidden = btoa("https://download12.mediafire.com/abc/x.zip");
  assert.equal(linkInside(bytes(`<a data-scrambled-url="${hidden}">`), "https://www.mediafire.com/file/x"), "https://download12.mediafire.com/abc/x.zip");
  assert.equal(linkInside(bytes(`<a data-scrambled-url="${btoa("https://evil.example/x")}">`), "https://www.mediafire.com/file/x"), null);
});
