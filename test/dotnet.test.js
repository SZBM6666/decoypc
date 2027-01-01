import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateRawSync, gzipSync } from "node:zlib";
import { analyze } from "../core/analyze.js";
import { readBundle } from "../core/formats/dotnet.js";
import { runInFakePc, runnerFor } from "../sandbox/run.js";

const load = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/dotnet/${name}.bin`, import.meta.url)));
const run = (name, options, as = `${name}.exe`) => runInFakePc(as, load(name), options);
const script = (text, options) => runInFakePc("start.ps1", new TextEncoder().encode(text), options);
const lines = (result) => (result.output ?? "").trim().split(/\r?\n/);
const has = (result, kind, title) => result.events.some((e) => e.kind === kind && title.test(`${e.title} ${e.detail}`));
const about = (result) => JSON.stringify([result.verdict, result.ended, result.error, result.output, result.events.slice(0, 15)]);
const stolen = (result) => { assert.equal(result.verdict, "danger", about(result)); assert.ok(result.leaks.some((l) => /browser passwords/.test(l.label)), about(result)); };
const inPowerShell = (name = "steal") => `$made = [Reflection.Assembly]::Load([Convert]::FromBase64String("${Buffer.from(load(name)).toString("base64")}"))\n`;

test("a .NET program gets its own runner", async () => {
  assert.equal(runnerFor("a.exe", load("language")), "dotnet");
  assert.equal(runnerFor("a.dll", load("tool")), "dotnet");
  const broken = await runInFakePc("a.exe", load("language").slice(0, 3000));
  assert.ok(broken.supported === false || broken.ended !== "finished", about(broken));
});

test("the C# language gives the same results as on Windows", async () => {
  const result = await run("language");
  assert.equal(result.ended, "finished", about(result));
  assert.equal(result.verdict, "nothing", about(result));
  assert.deepEqual(lines(result), ["shape:square 9", "0,4,16", "zz", "Attempted to divide by zero.", "3/4 7/4 3/4", "Green 6 late", "42", "thread 4", "9223372036854775807 18446744073709551615 -559038737", "11", "aMOpbGxv 01-02-03-04-05-06-07-08-09-0A", "f5029edff2ad3c471457fd6bb75b3c01 23", "awake True"]);
});

test("regular expressions give the same results as on Windows", async () => {
  const result = await run("patterns");
  assert.equal(result.ended, "finished", about(result));
  assert.deepEqual(lines(result), ["True|abc-12|12|abc|4|6|3|False|[12 abc]", "11", "223", "a<1>b<22>1a,22b,", "a/b/c|a/1/b/22/c", "v2", "w6", "False|True|1|a\\.b|acab"]);
});

test("ciphers, hashes and compression", async () => {
  const result = await run("crypto");
  assert.equal(result.ended, "finished", about(result));
  assert.deepEqual(lines(result), ["9E107D9D372BB6826BD81D3542A419D6", "Be+NJjLUFA23MIeP+wOgvZsy3gb7dN8Ecb3nd8uh7/c=", "vl/JV9RR+77t+aJKFhtIdLyU80ecdBvl7KDPehlyFEoB+4DCd/z56g5T9g6eIF4H", "The quick brown fox jumps over the lazy dog", "Vt19bfC5MacF0N1/Cg1AqA==", "43"]);
});

test("a program that sends saved passwords from a thread", async () => { stolen(await run("steal")); });

test("a packed program inside a packed program", async () => {
  const result = await run("packer");
  stolen(result);
  assert.ok(has(result, "remote-code", /hidden program and started it in memory/), about(result));
});

test("a remote control program gets commands and obeys them", async () => {
  const result = await run("remote");
  assert.equal(result.verdict, "danger", about(result));
  assert.ok(has(result, "startup", /helper\.exe/), about(result));
  assert.ok(has(result, "details", /name of your PC/), about(result));
  assert.ok(has(result, "remote-code", /received from the internet/), about(result));
  assert.ok(lines(result).includes("four"), about(result));
});

test("a server address that comes from a public page", async () => {
  const result = await run("page");
  assert.equal(result.verdict, "suspicious", about(result));
  assert.ok(has(result, "hidden-server", /t\.me/), about(result));
});

test("a missing part never ends as finished", async () => {
  const result = await run("gap");
  assert.equal(result.ended, "crash", about(result));
  assert.match(result.error, /NobodyKnowsThis/);
  assert.deepEqual(lines(result), ["before", "0", "after"]);
});

test("a tool that only wants command line words", async () => {
  const result = await run("words");
  assert.equal(result.verdict, "nothing", about(result));
  assert.ok(has(result, "info", /command line words/), about(result));
});

test("time and memory limits stop hostile programs", async () => {
  for (const [name, wanted] of [["endless", /time/], ["wide", /memory/], ["text", /memory/], ["deep", /too deep/]]) {
    const from = performance.now(), result = await run(name, { milliseconds: 2500 });
    assert.ok(performance.now() - from < 8000, name);
    assert.match(`${result.ended} ${result.error}`, wanted, `${name} ${about(result)}`);
  }
});

test("libraries: a plugin of a remote control program and a harmless one", async () => {
  const plugin = await run("plugin", {}, "plugin.dll");
  stolen(plugin);
  const tool = await run("tool", {}, "tool.dll");
  assert.equal(tool.verdict, "nothing", about(tool));
  assert.match(tool.error, /This is a library/);
});

test("PowerShell uses types of a .NET program from memory", async () => {
  const result = await script(`${inPowerShell()}$i = New-Object Demo.Item("cat", 3); $i.Size = 9; Write-Host $i.Name $i.Size $i.Tell(@("x", "y"), $true)
Write-Host ([Demo.Program]::Twice(21)) ([Demo.Program]::Twice("ab"))
try { [Demo.Program]::Fail() } catch { Write-Host $_.Exception.Message }
$t = $made.GetType("Demo.Program"); Write-Host $t.FullName $t.GetMethod("Main").Invoke($null, (, [string[]] ("a", "b")))`);
  assert.deepEqual(lines(result), ["cat 9 cat:9:x+y:True", "42 abab", 'Exception calling "Fail": "it failed"', "started 2", "Demo.Program"], about(result));
  stolen(result);
});

test("PowerShell starts a .NET program from memory", async () => {
  stolen(await script(`${inPowerShell()}$made.EntryPoint.Invoke($null, (, [string[]] @()))`));
  stolen(await script(`${inPowerShell()}[Demo.Program]::Main(@())`));
  const packed = gzipSync(load("steal")).toString("base64");
  stolen(await script(`$in = New-Object IO.MemoryStream(, [Convert]::FromBase64String("${packed}")); $gz = New-Object IO.Compression.GzipStream($in, [IO.Compression.CompressionMode]::Decompress); $out = New-Object IO.MemoryStream; $gz.CopyTo($out)
[Reflection.Assembly]::Load($out.ToArray()).EntryPoint.Invoke($null, (, [string[]] @())) | Out-Null`));
  const cut = await script(`try { [Reflection.Assembly]::Load([Convert]::FromBase64String("${Buffer.from(load("steal").slice(0, 2250)).toString("base64")}")) } catch { Write-Host $_.Exception.Message }`);
  assert.match(cut.output, /incorrect format/, about(cut));
  const odd = await script(`${inPowerShell("tool")}try { [Tool.Text]::Nope(1) } catch { Write-Host $_.Exception.Message }\nWrite-Host (New-Object Tool.Text).Turn("abc")`);
  assert.deepEqual([odd.ended, lines(odd).length, lines(odd)[1]], ["finished", 2, "cba"], about(odd));
  const long = await script(`${inPowerShell("endless")}$made.EntryPoint.Invoke($null, $null)`, { milliseconds: 1500 });
  assert.equal(long.ended, "time", about(long));
  const gap = await script(`${inPowerShell("gap")}$made.EntryPoint.Invoke($null, (, [string[]] @()))\nWrite-Host end`);
  assert.notEqual(gap.ended, "finished", about(gap));
});

const expected = (name) => readFileSync(new URL(`./fixtures/dotnet/${name}.txt`, import.meta.url), "utf8").trim().split("\n");
for (const [name, what] of [["calls", "direct Windows calls"], ["members", "looking up members by name"], ["identity", "types, order and parameters"], ["kinds", "boxed values, library types and XML"], ["settings", "saved settings, keyed lists and web addresses"], ["framework", "texts, errors, keys and tasks"], ["late", "attributes, own writers and JSON"], ["window", "lists in windows"], ["modern-1", "spans, new number types and JSON of new .NET"], ["modern-2", "asynchronous lists"], ["modern-3", "times with an offset and network addresses"], ["modern-4", "waiting, cancelling and flowing values"], ["modern-5", "errors of awaited work"]]) test(`${what} give the same results as on Windows`, async () => {
  const result = await run(name);
  assert.deepEqual(lines(result), expected(name));
  assert.equal(result.ended, "finished", about(result));
  assert.equal(result.verdict, "nothing", about(result));
});

const MARK = Buffer.from("8b1202b96a612038727b930214d7a03213f5b9e6efae3318ee3b2dce24b36aae", "hex");
const text = (value) => Buffer.concat([Buffer.from([Buffer.byteLength(value)]), Buffer.from(value)]);
const long = (value) => { const out = Buffer.alloc(8); out.writeBigInt64LE(BigInt(value)); return out; };
const number = (...values) => { const out = Buffer.alloc(values.length * 4); values.forEach((value, i) => out.writeUInt32LE(value, i * 4)); return out; };
function singleFile(main, bytes, { major = 6, others = [] } = {}) {
  const host = Buffer.from(readFileSync(new URL("./fixtures/parts64.bin", import.meta.url))), pieces = [host, Buffer.alloc(8), MARK], rows = [];
  let at = host.length + 40;
  for (const [name, kind, data] of [[`${main}.dll`, 1, bytes], [`${main}.runtimeconfig.json`, 4, Buffer.from("{}")], ...others]) {
    const small = major >= 6 && kind === 1 ? deflateRawSync(data) : null, stored = small ?? Buffer.from(data);
    rows.push(long(at), long(data.length), ...(major >= 6 ? [long(small?.length ?? 0)] : []), Buffer.from([kind]), text(name));
    pieces.push(stored);
    at += stored.length;
  }
  pieces[1] = long(at);
  return new Uint8Array(Buffer.concat([...pieces, number(major, 0, 2 + others.length), text("example"), ...(major >= 2 ? [Buffer.alloc(40)] : []), ...rows]));
}

test("a single-file program runs the .NET code inside it", async () => {
  for (const major of [1, 2, 6]) {
    const packed = singleFile("app", load("single"), { major });
    assert.equal(runnerFor("app.exe", packed), "dotnet");
    const result = await runInFakePc("app.exe", packed);
    stolen(result);
    assert.ok(result.leaks.some((leak) => /Discord/.test(leak.label)), about(result));
  }
  const clean = await runInFakePc("app.exe", singleFile("app", load("identity")));
  assert.deepEqual(lines(clean), expected("identity"));
  assert.equal(clean.verdict, "nothing", about(clean));
});

test("the parts of a single-file program are read", async () => {
  const packed = singleFile("app", load("packer"), { others: [["System.Text.Json.dll", 1, load("tool")], ["extra.dll", 1, load("tool")]] });
  assert.deepEqual(readBundle(packed).files.map((file) => [file.name, file.framework]), [["app.dll", false], ["app.runtimeconfig.json", false], ["System.Text.Json.dll", true], ["extra.dll", false]]);
  assert.deepEqual(readBundle(packed).main.bytes, load("packer"));
  assert.equal(readBundle(packed.slice(0, packed.length - 300)), null);
  assert.equal(readBundle(load("packer")), null);
  const { facts } = await analyze("app.exe", packed);
  assert.ok(facts.some((fact) => /Single-file/.test(fact.kind) && fact.starts[0] === "app.dll"), JSON.stringify(facts));
  assert.ok(facts.some((fact) => fact.name === "app.exe > extra.dll"), JSON.stringify(facts));
});

test("a program finds the libraries that are packed inside it", async () => {
  const result = await run("costura");
  assert.equal(lines(result)[0], "42[packed]", about(result));
  assert.equal(result.ended, "finished", about(result));
  assert.equal(result.verdict, "nothing", about(result));
});

test("a native library that the program unpacked runs too", async () => {
  const result = await run("carrier");
  assert.deepEqual(lines(result).slice(0, 2), ["loaded True True", "called collect"], about(result));
  assert.equal(result.verdict, "danger", about(result));
  assert.ok(result.leaks.length, about(result));
  const clean = await run("carrier-clean");
  assert.deepEqual(lines(clean).slice(0, 2), ["loaded True True", "called answer"], about(clean));
  assert.equal(clean.verdict, "nothing", about(clean));
  assert.notEqual(clean.ended, "finished", about(clean));
});

test("a program that asks before it installs a named part is not dangerous", async () => {
  const asked = await run("ask"), silent = await run("ask-silent");
  assert.match(asked.output, /done/, about(asked));
  assert.notEqual(asked.verdict, "danger", about(asked));
  assert.notEqual(asked.verdict, "suspicious", about(asked));
  assert.ok(!["nothing", "unreadable"].includes(silent.verdict), about(silent));
});
