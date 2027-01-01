import { extractFeatures } from "./features.js";
import { loadModel, probability, rawScore } from "./model.js";
import { explain } from "./reasons.js";
import { looksOf } from "./looks.js";

const BOTH = 0.975;
export const THRESHOLDS = {
  pe: { malicious: 0.999, unsure: 0.8 },
  pdf: { malicious: Infinity, unsure: 0.95 },
};

const MODEL_NAMES = { pe: "EMBER2024 PE", pdf: "EMBER2024 PDF" };

function modelFor(bytes) {
  if (bytes.length >= 64 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(60, true);
    const signature = [0x50, 0x45, 0, 0];
    return signature.every((byte, i) => bytes[header + i] === byte) ? "pe" : null;
  }
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  return start.includes("%PDF-") ? "pdf" : null;
}

export async function predict(input, { onProgress = () => {} } = {}) {
  const bytes = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
  const kind = modelFor(bytes);
  if (!kind) return null;
  onProgress(0);
  const model = await loadModel(kind);
  const { features, pe } = extractFeatures(bytes, { basicOnly: kind === "pdf", onProgress });
  const score = probability(rawScore(model, features));
  const { malicious, unsure } = THRESHOLDS[kind];
  const damaged = kind === "pe" && !pe;
  const older = kind === "pe" && pe ? await loadModel("older") : null;
  const second = older ? probability(rawScore(older, features)) : null;
  const both = second >= BOTH && score >= BOTH;
  const label = score >= malicious || both ? "malicious" : score >= unsure || damaged ? "unsure" : "clean-looking";
  const reasons = explain(both && score < malicious ? older : model, features, { document: kind === "pdf", towardsMalicious: label !== "clean-looking" });
  if (damaged) reasons.unshift("It is damaged, so only part of it could be read");
  onProgress(1);
  return { score, second, label, reasons: reasons.slice(0, 5), model: MODEL_NAMES[kind], looks: older ? looksOf(pe, bytes) : null };
}
