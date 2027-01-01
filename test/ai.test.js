import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { extractFeatures, FEATURE_COUNT } from "../ai/features.js";
import { murmur3 } from "../ai/hashing.js";
import { contributions, loadModel, probability, rawScore } from "../ai/model.js";
import { predict } from "../ai/predict.js";

const folder = new URL("./fixtures-ai/", import.meta.url);
const read = (name) => new Uint8Array(readFileSync(new URL(`${name}.bin`, folder)));
const expected = JSON.parse(readFileSync(new URL("expected.json", folder), "utf8"));
const encode = (text) => new TextEncoder().encode(text);

for (const [name, { model, score, features }] of Object.entries(expected)) {
  test(`${name}: every feature equals the Python reference`, () => {
    const { features: actual } = extractFeatures(read(name));
    assert.equal(actual.length, FEATURE_COUNT);
    const differences = [];
    actual.forEach((value, i) => {
      if (value !== (features[i] ?? 0)) differences.push({ i, value, expected: features[i] ?? 0 });
    });
    assert.deepEqual(differences, []);
  });

  test(`${name}: the score equals LightGBM`, async () => {
    const result = await predict(read(name));
    assert.ok(Math.abs(result.score - score) < 1e-12, `${result.score} instead of ${score}`);
    assert.equal(result.model, model === "pdf" ? "EMBER2024 PDF" : "EMBER2024 PE");
    assert.ok(["malicious", "unsure", "clean-looking"].includes(result.label));
    assert.ok(result.reasons.length <= 5);
    assert.equal(new Set(result.reasons).size, result.reasons.length);
  });
}

test("murmurhash3 gives the published values", () => {
  assert.equal(murmur3(encode("")), 0);
  assert.equal(murmur3(encode("hello")) >>> 0, 0x248bfa47);
  assert.equal(murmur3(encode("hello, world")) >>> 0, 0x149bbb7f);
  assert.equal(murmur3(encode("The quick brown fox jumps over the lazy dog")) >>> 0, 0x2e4ff723);
});

test("contributions add up to the raw score", async () => {
  const model = await loadModel("pe");
  const { features } = extractFeatures(read("console32"));
  const raw = rawScore(model, features);
  const average = raw - contributions(model, features).reduce((a, b) => a + b, 0);
  const other = extractFeatures(read("packed32")).features;
  const otherSum = contributions(model, other).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(average + otherSum - rawScore(model, other)) < 1e-9);
  assert.equal(probability(0), 0.5);
});

test("reasons match what is in the file", async () => {
  const packed = await predict(read("packed32"));
  assert.equal(packed.label, "malicious");
  assert.ok(packed.reasons.includes("Most of the file is encrypted or compressed"));
  const plain = await predict(read("console32"));
  assert.ok(!plain.reasons.includes("Most of the file is encrypted or compressed"));
  const signed = await predict(read("signed64"));
  assert.ok(!signed.reasons.includes("It has no digital signature"));
});

test("a PDF is never called malicious", async () => {
  const script = "%PDF-1.7\n1 0 obj\n<< /S /JavaScript /JS (app.alert\\(1\\)) /OpenAction 1 0 R >>\nendobj\n";
  const result = await predict(encode(script));
  assert.notEqual(result.label, "malicious");
});

test("files without a model give null", async () => {
  for (const bytes of [new Uint8Array(), encode("hello"), encode("MZ"), encode("MZ".padEnd(200, "x")), Uint8Array.of(0x50, 0x4b, 3, 4)]) {
    assert.equal(await predict(bytes), null);
  }
});

test("a program that cannot be parsed is not called clean", async () => {
  const bytes = read("console32").slice(0, 200);
  const result = await predict(bytes);
  assert.ok(result === null || result.label !== "clean-looking");
  const broken = read("console32");
  new DataView(broken.buffer).setUint32(60, broken.length - 4, true);
  broken.set([0x50, 0x45, 0, 0], broken.length - 4);
  assert.notEqual((await predict(broken)).label, "clean-looking");
});

test("damaged files never throw", async () => {
  let state = 12345;
  const random = (limit) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
  for (const name of ["console32", "signed64"]) {
    const original = read(name);
    for (let round = 0; round < 400; round++) {
      const bytes = original.slice(0, round % 4 ? original.length : 1 + random(original.length));
      for (let i = 0; i < 6; i++) bytes[random(round % 3 ? Math.min(700, bytes.length) : bytes.length)] = random(3) ? random(256) : 255;
      const { features } = extractFeatures(bytes);
      assert.ok(features.every(Number.isFinite));
    }
  }
});

test("input types and progress", async () => {
  const bytes = read("console32");
  const steps = [];
  const first = await predict(bytes, { onProgress: (value) => steps.push(value) });
  assert.deepEqual(await predict(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), first);
  const shifted = new Uint8Array(bytes.length + 3);
  shifted.set(bytes, 3);
  assert.deepEqual(await predict(shifted.subarray(3)), first);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  assert.equal(steps.at(-1), 1);
});
