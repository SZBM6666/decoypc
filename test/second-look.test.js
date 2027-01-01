import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { findPrograms, inspectCarried } from "../core/second-look.js";
import { lookInside } from "../sandbox/run.js";
import { fileFrom } from "../sandbox/downloads.js";
import { FakePc, judge } from "../sandbox/pc.js";
import { buildProgram } from "./program-kit.js";

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.bin`, import.meta.url)));
const plain = buildProgram({ code: ({ call }) => call("ExitProcess", 0) });

test("a program inside unpacked memory is found, random bytes that start alike are not", () => {
  const region = new Uint8Array(9000);
  region.set([0x4d, 0x5a, 1, 2, 3], 40);
  region.set(plain, 3000);
  const found = findPrograms(region);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0], plain);
  assert.deepEqual(findPrograms(new Uint8Array(5000).fill(0x4d)), []);
});

test("an ordinary program that another one unpacks is no bad sign", async () => {
  assert.deepEqual(await inspectCarried([{ name: "C:\\a.exe", bytes: fixture("parent64") }], []), { found: [], missed: 0 });
});

test("a program remembers the programs that it wrote, also when it deletes them", () => {
  const pc = new FakePc("a.exe");
  pc.write("C:\\Users\\demo\\AppData\\Local\\Temp\\b.exe", plain);
  pc.write("C:\\Users\\demo\\AppData\\Local\\Temp\\c.txt", new Uint8Array(4000));
  pc.remove("C:\\Users\\demo\\AppData\\Local\\Temp\\b.exe");
  assert.equal(pc.carried.length, 1);
  const other = plain.slice(); other[other.length - 1] ^= 1;
  const longer = new Uint8Array(plain.length + 100); longer.set(plain);
  const changing = plain.slice();
  pc.write("C:\\Users\\demo\\AppData\\Local\\Temp\\d.exe", changing);
  changing.fill(0, 2);
  pc.write("C:\\Users\\demo\\AppData\\Local\\Temp\\d.exe", changing);
  assert.deepEqual(pc.carried.slice(1).map(({ data }) => data), [plain, changing]);
  pc.carried.length = 1;
  for (const data of [longer, other]) pc.write("C:\\Users\\demo\\AppData\\Local\\Temp\\b.exe", data);
  assert.deepEqual(pc.carried.map(({ data }) => data), [longer, other]);
});

test("unpacked malware decides the verdict", () => {
  const verdict = (severity) => { const pc = new FakePc("a.exe"); pc.log("hidden-program", "Unpacked a program", "", severity); return judge(pc); };
  assert.equal(verdict(3), "suspicious");
  assert.equal(verdict(4), "danger");
});

test("many small programs do not hide the ones that were left out", async () => {
  const many = Array.from({ length: 70 }, (_, i) => { const bytes = new Uint8Array(plain.length + i); bytes.set(plain); return { name: `C:\\${i}.dll`, bytes }; });
  assert.ok((await inspectCarried(many, [])).missed >= 10);
});

test("a stand-in for a download is not taken for malware", async () => {
  const bytes = fileFrom("https://tool.example/a.exe");
  assert.deepEqual(await inspectCarried([{ name: "C:\\a.exe", bytes }], []), { found: [], missed: 0 });
});

test("programs that are too large to check do not use up the room for the others", () => {
  const pc = new FakePc("a.exe"), large = new Uint8Array(26000000);
  large.set(plain);
  for (let i = 0; i < 12; i++) pc.carry(`C:\\${i}.exe`, large);
  pc.carry("C:\\b.exe", plain);
  assert.deepEqual([pc.carried.length, pc.uncarried], [1, 12]);
});

test("a single program that is too large to check is still mentioned", async () => {
  const pc = new FakePc("a.exe"), large = new Uint8Array(26000000);
  large.set(plain);
  assert.equal(await lookInside(pc, plain, []), "");
  pc.carry("C:\\a.exe", large);
  assert.match(await lookInside(pc, plain, []), /could not fully check 1 of them/);
});
