import test from "node:test";
import assert from "node:assert/strict";
import { archiveType, attachedArchive, collectPasswords, startedBySetup, unpack } from "../core/unpack.js";
import { analyze } from "../core/analyze.js";
import { archive } from "./archives-kit.js";
import { asar, fakeProgram, join, zip } from "./files-kit.js";

const names = (result) => result.files.map((file) => file.name).sort();
const read = (result, name) => new TextDecoder().decode(result.files.find((file) => file.name === name).bytes);

test("7z, RAR 5, RAR 4 and CAB files are opened", async () => {
  for (const name of ["plain.7z", "plain.rar", "tool.cab"]) assert.match(read(await unpack(name, archive(name)), "tool.py"), /hello/, name);
  const old = await unpack("old-solid.rar", archive("old-solid.rar"));
  assert.deepEqual(old.files.map((file) => file.bytes.length), [2048, 2048]);
});

test("common passwords open both kinds of locked ZIP, 7z and RAR", async () => {
  for (const [name, password] of [["zipcrypto.zip", "infected"], ["aes.zip", "infected"], ["hidden.7z", "1234"], ["hidden.rar", "infected"]]) {
    const result = await unpack(name, archive(name));
    assert.equal(result.password, password, name);
    assert.match(read(result, "tool.py"), /hello/, name);
  }
});

test("an unusual password is found in a note, in the name, or given by the user", async () => {
  const bytes = archive("secret.7z");
  const closed = await unpack("secret.7z", bytes);
  assert.equal(closed.encrypted, 1);
  assert.equal(closed.files[0].bytes, null);
  const note = { name: "readme.txt", bytes: new TextEncoder().encode("Password: Zz9kq77\nHave fun") };
  assert.equal((await unpack("secret.7z", bytes, { passwords: { files: [note] } })).password, "Zz9kq77");
  assert.equal((await unpack("Setup_Pswrd_Zz9kq77.7z", bytes)).password, "Zz9kq77");
  assert.equal((await unpack("secret.7z", bytes, { passwords: { given: ["wrong", "Zz9kq77"] } })).password, "Zz9kq77");
  assert.ok(collectPasswords("secret.7z", {}).length < 400);
});

test("a locked archive next to its password note is opened and is not blamed for the lock", async () => {
  const bytes = zip([["readme.txt", "password: Zz9kq77"], ["inner/secret.7z", archive("secret.7z")]]);
  const report = await analyze("download.zip", bytes);
  assert.equal(report.verdict, "nothing");
  assert.equal(report.limits.length, 0);
  assert.ok(report.files.some((file) => file.path === "download.zip > inner/secret.7z > tool.py"));
});

test("a password from the user is used by the full check", async () => {
  const closed = await analyze("secret.7z", archive("secret.7z"));
  assert.equal(closed.passwordNeeded, true);
  assert.notEqual(closed.verdict, "nothing");
  const open = await analyze("secret.7z", archive("secret.7z"), { passwords: ["Zz9kq77"] });
  assert.equal(open.passwordNeeded, false);
  assert.equal(open.verdict, "nothing");
});

test("a second ZIP glued to the first one is read too", async () => {
  const result = await unpack("two.zip", join(zip([["shown.txt", "a"]]), zip([["hidden.bat", "echo hi"]])));
  assert.deepEqual(names(result), ["hidden.bat", "shown.txt"]);
  assert.equal(result.files.filter((file) => file.hiddenPart).length, 1);
});

test("paths that leave the folder are reported", async () => {
  const report = await analyze("photos.zip", zip([["../../Start Menu/Programs/Startup/run.bat", "echo hi"]]));
  assert.ok(report.findings.some((finding) => finding.id === "archive-escape"));
  assert.equal(report.verdict, "suspicious");
});

test("archives inside programs are found and opened", async () => {
  const program = join(fakeProgram(), archive("plain.7z"));
  const attached = attachedArchive(program, [{ raw: 0, rawSize: fakeProgram().length }]);
  assert.equal(attached.label, "Self-extracting 7z archive");
  assert.deepEqual(names(await unpack("setup.exe", attached.bytes)), ["notes.txt", "tool.py"]);
  assert.deepEqual(startedBySetup("Path=%temp%\nSetup=run.exe\nSilent=1"), { programs: ["run.exe"], silent: true });
});

test("Electron app packages are read", async () => {
  const bytes = asar({ "main.js": "console.log(1)", "lib/a.js": "2" });
  assert.equal(archiveType(bytes), "Electron app package");
  assert.deepEqual(names(await unpack("app.asar", bytes)), ["lib/a.js", "main.js"]);
});

test("unsupported, cut and random archives give a limit and never a clean result", async () => {
  const ace = new Uint8Array(80);
  ace.set(new TextEncoder().encode("**ACE**"), 7);
  const cut = archive("plain.7z").slice(0, 120);
  const noise = archive("plain.rar").map((byte, index) => (index < 12 ? byte : byte ^ 0x5a));
  for (const [name, bytes] of [["old.ace", ace], ["cut.7z", cut], ["noise.rar", noise]]) {
    const report = await analyze(name, bytes);
    assert.equal(report.verdict, "unreadable", name);
    assert.equal(report.limits.length, 1, name);
  }
});

test("the total size is limited", async () => {
  const bytes = zip([["a.txt", "x".repeat(3e6)], ["b.txt", "y".repeat(3e6)]]);
  const result = await unpack("big.zip", bytes, { room: 4e6 });
  assert.ok(result.size <= 4e6);
  assert.ok(result.skipped >= 1 || result.files.some((file) => file.fullSize));
});
