import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { analyze } from "../core/analyze.js";
import { CapabilitySet } from "../core/engine/capabilities.js";
import { DATA as CAPABILITIES } from "../core/engine/data/capabilities.js";
import { DATA as REPUTATION } from "../core/engine/data/reputation.js";
import { DATA as RULES } from "../core/engine/data/rules.js";
import { DATA as SIMILARITY } from "../core/engine/data/similarity.js";
import { isPythonStarter, scan, scanMemory } from "../core/engine/index.js";
import { findKey, KEY_SPACE, packKeys, unpackKeys } from "../core/engine/keys.js";
import { addOpinions, emptyOpinions, finishOpinions } from "../core/engine/opinions.js";
import { fromBase64, unpackJson } from "../core/engine/packed.js";
import { famousName, isKnownPublisher } from "../core/engine/publishers.js";
import { RuleSet } from "../core/engine/rules.js";
import { parsePe } from "../core/pe.js";
import { compileCapability } from "../tools/capa.mjs";
import { compileYara } from "../tools/yara.mjs";

const encode = (text) => new TextEncoder().encode(text);
const wide = (text) => [...text].map((c) => `${c}\0`).join("");

const onLines = (source) => source.replace(/ (strings|condition):/g, "\n$1:");

function ruleSet(source, anchors) {
  const { compiled, skipped } = compileYara(onLines(source));
  assert.deepEqual(skipped, []);
  const strings = [];
  const rules = compiled.map((rule) => ({
    name: rule.name, condition: rule.condition,
    strings: rule.strings.map((s) => {
      strings.push(s.kind === "text" ? [0, s.modifiers, s.value, 0, 0] : s.kind === "hex" ? [1, 0, s.value, 0, 0] : [2, s.modifiers, s.value, s.flags, anchors[s.id]]);
      return strings.length - 1;
    }),
  }));
  return new RuleSet({ strings, rules });
}
const namesIn = (set, text) => {
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return set.match(set.find(bytes), { size: bytes.length, header: bytes, pe: null }).map(({ rule }) => rule.name).sort();
};

function fakeProgram(...parts) {
  const bytes = new Uint8Array(4096 + parts.reduce((sum, p) => sum + p.length + 8, 0));
  const view = new DataView(bytes.buffer);
  bytes.set([0x4d, 0x5a]);
  view.setUint32(60, 128, true);
  view.setUint32(128, 0x4550, true);
  view.setUint16(132, 0x14c, true);
  view.setUint16(134, 1, true);
  view.setUint16(148, 224, true);
  view.setUint16(152, 0x10b, true);
  view.setUint32(180, 0x400000, true);
  view.setUint32(184, 0x1000, true);
  view.setUint32(188, 0x200, true);
  view.setUint32(208, 0x10000, true);
  view.setUint32(212, 0x400, true);
  view.setUint32(244, 16, true);
  bytes.set(encode(".rdata"), 376);
  view.setUint32(384, 0x1000, true);
  view.setUint32(388, 0x1000, true);
  view.setUint32(392, bytes.length - 0x400, true);
  view.setUint32(396, 0x400, true);
  view.setUint32(412, 0x40000040, true);
  let at = 4096;
  for (const part of parts) { bytes.set(part, at); at += part.length + 8; }
  return bytes;
}

const data = await unpackJson(RULES);
const markersOf = (rule) => rule[5].map((i) => Uint8Array.from(data.strings[i][2], (c) => c.charCodeAt(0)));
const familyRule = data.rules.find(([, kind, label, , evidence, strings, condition]) => kind === "family" && label && evidence >= 80 && condition[0] === "and" && condition[1][0] === "compare" && condition[1][3] === 0x5a4d && condition.length === 3 && condition[2][0] === "of" && strings.length < 20 && strings.every((i) => i >= 0 && data.strings[i][0] === 0 && data.strings[i][1] & 4));

test("Key tables survive packing", () => {
  const keys = [...new Set(Array.from({ length: 5000 }, () => Math.floor(Math.random() * KEY_SPACE)))].sort((a, b) => a - b);
  const back = unpackKeys(packKeys(keys), keys.length);
  assert.deepEqual([...back], keys);
  assert.equal(findKey(back, keys[1234]), 1234);
  assert.equal(findKey(back, keys[1234] + 0.5), -1);
});

test("The rule matcher follows YARA's meaning", () => {
  const set = ruleSet(String.raw`
rule words { strings: $a = "Secret" fullword condition: $a }
rule any_case { strings: $a = "PassWord" nocase wide ascii condition: $a }
rule only_wide { strings: $a = "Hidden" wide condition: $a }
rule pattern { strings: $a = { 41 42 43 44 4? [2-4] ( 58 59 | 5A ) 21 } condition: $a }
rule expression { strings: $a = /token=[a-f0-9]{8}/ condition: $a }
rule counted { strings: $a = "tick" condition: #a >= 3 }
rule placed { strings: $a = "MARK" condition: $a at 4 and uint16(0) == 0x5a4d }
rule small { strings: $a = "size" condition: $a and filesize < 1KB }
rule several { strings: $x1 = "alpha" $x2 = "bravo" $x3 = "charlie" $no = "excluded" condition: 2 of ($x*) and not $no }`, { $a: "toke" });
  assert.deepEqual(namesIn(set, "a Secret b"), ["words"]);
  assert.deepEqual(namesIn(set, "aSecretb"), []);
  assert.deepEqual(namesIn(set, "xx pASSwORD"), ["any_case"]);
  assert.deepEqual(namesIn(set, `....${wide("password")}`), ["any_case"]);
  assert.deepEqual(namesIn(set, `Hidden ....${wide("Hidden")}`), ["only_wide"]);
  assert.deepEqual(namesIn(set, "Hidden"), []);
  assert.deepEqual(namesIn(set, "ABCDE..XY!"), ["pattern"]);
  assert.deepEqual(namesIn(set, "ABCDE.....Z!"), []);
  assert.deepEqual(namesIn(set, "token=0badf00d"), ["expression"]);
  assert.deepEqual(namesIn(set, "token=nothexxx"), []);
  assert.deepEqual(namesIn(set, "tick tick"), []);
  assert.deepEqual(namesIn(set, "tick tick tick"), ["counted"]);
  assert.deepEqual(namesIn(set, "MZ..MARK"), ["placed"]);
  assert.deepEqual(namesIn(set, "MZ...MARK"), []);
  assert.deepEqual(namesIn(set, "size"), ["small"]);
  assert.deepEqual(namesIn(set, `size${" ".repeat(2000)}`), []);
  assert.deepEqual(namesIn(set, "alpha charlie"), ["several"]);
  assert.deepEqual(namesIn(set, "alpha charlie excluded"), []);
});

test("Rules that can't be translated are skipped, not guessed", () => {
  const { compiled, skipped } = compileYara(onLines('rule a { strings: $a = "abcd" condition: math.entropy(0, filesize) > 7 and $a }\nrule b { strings: $b = "abcd" condition: $b }'));
  assert.deepEqual(compiled.map((r) => r.name), ["b"]);
  assert.deepEqual(skipped.map((r) => r.name), ["a"]);
});

test("A family rule needs a program, or it stays a hint", async () => {
  assert.ok(familyRule);
  const markers = markersOf(familyRule);
  const program = await analyze("setup.exe", fakeProgram(...markers));
  assert.equal(program.verdict, "danger");
  assert.ok(program.findings.some((f) => f.id === `rule-${familyRule[0]}`));
  assert.equal(program.engines.find((e) => e.id === "rules").verdict, "malicious");
  const article = await analyze("notes.txt", encode(markers.map((m) => String.fromCharCode(...m)).join("\n")));
  assert.notEqual(article.verdict, "danger");
});

test("Rules also see decoded text and the memory of the fake PC", async () => {
  const markers = markersOf(familyRule).map((m) => String.fromCharCode(...m));
  const bytes = fakeProgram();
  const quiet = await scan({ name: "a.exe", bytes, type: "Windows program" });
  assert.equal(quiet.signs.length, 0);
  const decoded = await scan({ name: "a.exe", bytes, type: "Windows program", texts: [{ source: "a.exe > decoded", text: markers.join("\n") }] });
  assert.ok(decoded.signs.some((s) => s.weight >= 100));
  const remembered = await scanMemory({ bytes, type: "Windows program", memory: markers.join("\n") });
  assert.ok(remembered.signs.some((s) => s.id === `memory-rule-${familyRule[0]}`));
  const report = await analyze("memory.txt", encode(markers.join("\n")), { memoryOf: { bytes, type: "Windows program" } });
  assert.equal(report.verdict, "danger");
});

test("Every method gives its own opinion, and unknown is never clean", async () => {
  const { engines } = await analyze("a.exe", fakeProgram());
  assert.deepEqual(engines.map((e) => e.id), ["rules", "certificates", "reputation", "similarity", "capabilities", "signature"]);
  for (const engine of engines) {
    assert.equal(engine.verdict, "none");
    assert.ok(engine.label && engine.detail);
    assert.doesNotMatch(engine.name, /kaspersky|eset|bitdefender|defender|clamav|avast|sophos/i);
  }
});

test("A good file inside an archive does not make the archive clean", () => {
  const state = emptyOpinions("all.zip");
  const opinions = (verdict) => state.engines.map(({ id, name }) => ({ id, name, verdict, label: verdict, detail: verdict }));
  addOpinions(state, "all.zip > good.exe", { engines: opinions("clean") });
  assert.ok(finishOpinions(state).engines.every((e) => e.verdict === "none"));
  addOpinions(state, "all.zip > bad.exe", { engines: opinions("malicious") });
  addOpinions(state, "all.zip", { engines: opinions("clean") });
  assert.ok(finishOpinions(state).engines.every((e) => e.verdict === "malicious" && e.detail.startsWith("bad.exe")));
});

test("Capability rules are translated and measured", async () => {
  const rule = compileCapability("rule:\n  meta:\n    name: start program\n    namespace: host-interaction\n    scopes:\n      static: function\n  features:\n    - and:\n      - api: kernel32.CreateProcess\n      - or:\n        - number: 0x4 = SUSPENDED\n        - string: /cmd\\.exe/i\n");
  assert.deepEqual(rule.condition, ["and", ["api", "createprocess"], ["or", ["number", 4], ["regex", "cmd\\.exe", "i"]]]);
  const set = new CapabilitySet(await unpackJson(CAPABILITIES));
  assert.ok(set.rules.length > 800);
  assert.deepEqual(set.idsOfApi({ library: "kernel32", name: "CreateProcessW" }), set.idsOfApi({ library: "kernel32", name: "CreateProcessA" }));
  assert.deepEqual(set.run(new Uint8Array(20)), []);
});

test("Lists are complete, sorted and small", () => {
  for (const { keys, count, labels } of [REPUTATION.hashes, REPUTATION.hosts, SIMILARITY]) {
    const table = unpackKeys(fromBase64(keys), count);
    assert.ok(table.every((key, i) => key < KEY_SPACE && (!i || key > table[i - 1])));
    assert.ok(labels.length > 0);
  }
  const files = ["rules", "capabilities", "reputation", "similarity", "roots"].map((n) => readFileSync(new URL(`../core/engine/data/${n}.js`, import.meta.url)).length);
  assert.ok(files.reduce((a, b) => a + b, 0) < 4 * 1024 * 1024);
});

test("A name alone does not make a publisher known", () => {
  assert.equal(isKnownPublisher({ name: "Microsoft Corporation", subject: "C=US, O=Microsoft Corporation, CN=Microsoft Corporation" }), true);
  assert.equal(isKnownPublisher({ name: "Microsoft Windows Hardware Compatibility Publisher", subject: "C=US, O=Microsoft Corporation, CN=Microsoft Windows Hardware Compatibility Publisher" }), false);
  assert.equal(isKnownPublisher({ name: "Microsoft Corporation Ltd Services", subject: "O=Microsoft Corporation Ltd Services" }), false);
  assert.match(famousName("google llc"), /^Google/);
  assert.equal(famousName("Some Company"), null);
});

const SIGNED = "C:/Windows/System32/kernel32.dll";
test("A changed file loses its signature", { skip: !existsSync(SIGNED) }, async () => {
  const bytes = new Uint8Array(readFileSync(SIGNED));
  const good = await scan({ name: "k.dll", bytes, type: "Windows program" });
  assert.equal(good.engines.find((e) => e.id === "signature").verdict, "clean");
  assert.equal(good.trusted, "Microsoft Corporation");
  bytes[0x1000] ^= 1;
  const changed = await scan({ name: "k.dll", bytes, type: "Windows program" });
  assert.equal(changed.engines.find((e) => e.id === "signature").verdict, "suspicious");
  assert.equal(changed.trusted, null);
});

test("a shared outer part is only a weak hint for a real packed Python program, and a bare mark changes nothing", async () => {
  const bytes = fakeProgram(), number = (value) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255], mark = [0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e];
  const list = [...number(32), ...number(0), ...number(4), ...number(4), 0, 0x73, ...new Array(14).fill(0)];
  const packed = new Uint8Array([...bytes, 1, 2, 3, 4, ...list, ...mark, ...number(4 + list.length + 88), ...number(4), ...number(list.length), ...number(312), ...new Array(64).fill(0)]);
  const label = async (program) => (await scan({ name: "a.exe", bytes: program, type: "Windows program" })).engines.find((e) => e.id === "similarity").label;
  const plain = await label(bytes);
  assert.ok([plain, "Only a starter for Python"].includes(await label(packed)));
  for (const tail of [new Array(80).fill(0), [...number(5000), ...number(1), ...number(2), ...number(312), ...new Array(64).fill(0)]]) assert.equal(await label(new Uint8Array([...bytes, ...mark, ...tail])), plain);
  assert.equal(isPythonStarter(parsePe(packed), packed), true);
  for (const tail of [new Array(80).fill(0), [...number(5000), ...number(1), ...number(20), ...number(312), ...new Array(64).fill(0)]]) { const made = new Uint8Array([...bytes, ...mark, ...tail]); assert.equal(isPythonStarter(parsePe(made), made), false); }
});
