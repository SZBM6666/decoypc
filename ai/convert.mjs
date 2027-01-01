import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { deflateRawSync } from "node:zlib";

const [input, output, places] = process.argv.slice(2);
if (!output) {
  console.error("Usage: node ai/convert.mjs <LightGBM text model> <output.js> [positions.json]");
  process.exit(1);
}

const source = readFileSync(input);
const positions = places ? JSON.parse(readFileSync(places, "utf8")) : null;
const lines = source.toString("utf8").split(/\r?\n/);
const header = {};
const trees = [];
for (const line of lines) {
  if (line === "end of trees") break;
  const split = line.indexOf("=");
  if (split < 0) continue;
  const [key, value] = [line.slice(0, split), line.slice(split + 1)];
  if (key === "Tree") trees.push({});
  else (trees.at(-1) ?? header)[key] = value;
}
if (header.version !== "v4" || header.num_class !== "1" || header.objective !== "binary sigmoid:1") throw new Error("Unsupported model header");

const roundDown = (value) => {
  const single = Math.fround(value);
  if (single <= value) return single;
  const cell = new Float32Array([single]);
  const bits = new Int32Array(cell.buffer);
  if (single === 0) bits[0] = -2147483647;
  else bits[0] += single > 0 ? -1 : 1;
  return cell[0];
};

const columns = { leaves: [], features: [], thresholds: [], flags: [], left: [], right: [], values: [], cover: [], setOffsets: [0], setWords: [] };
for (const tree of trees) {
  const list = (key) => (tree[key] ? tree[key].split(" ").map(Number) : []);
  const leaves = Number(tree.num_leaves);
  if (tree.is_linear !== "0" || leaves < 2 || leaves > 128) throw new Error("Unsupported tree");
  const flags = list("decision_type");
  const setBoundaries = list("cat_boundaries");
  const setWords = list("cat_threshold");
  const firstSet = columns.setOffsets.length - 1;
  columns.leaves.push(leaves);
  columns.features.push(...list("split_feature").map((i) => (positions ? positions[i] : i)));
  columns.flags.push(...flags);
  columns.left.push(...list("left_child"));
  columns.right.push(...list("right_child"));
  columns.values.push(...list("leaf_value"));
  columns.cover.push(...list("leaf_count"));
  list("threshold").forEach((threshold, i) => columns.thresholds.push(flags[i] & 1 ? firstSet + threshold : roundDown(threshold)));
  for (let i = 0; i + 1 < setBoundaries.length; i++) {
    columns.setWords.push(...setWords.slice(setBoundaries[i], setBoundaries[i + 1]));
    columns.setOffsets.push(columns.setWords.length);
  }
}

const types = {
  leaves: Uint8Array, features: Uint16Array, thresholds: Float32Array, flags: Uint8Array, left: Int8Array,
  right: Int8Array, values: Float64Array, cover: Uint32Array, setOffsets: Uint32Array, setWords: Uint32Array,
};
const lengths = {};
const planes = [];
for (const [name, type] of Object.entries(types)) {
  const values = type.from(columns[name]);
  const bytes = new Uint8Array(values.buffer);
  const width = type.BYTES_PER_ELEMENT;
  lengths[name] = values.length;
  const shuffled = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) shuffled[(i % width) * values.length + Math.floor(i / width)] = bytes[i];
  planes.push(shuffled);
}
const packed = deflateRawSync(Buffer.concat(planes), { level: 9 });
const info = {
  name: basename(input),
  sha256: createHash("sha256").update(source).digest("hex"),
  featureCount: positions ? 2568 : Number(header.max_feature_idx) + 1,
  lengths,
};
writeFileSync(output, `export const info = ${JSON.stringify(info, null, 2)};\nexport const data = "${packed.toString("base64")}";\n`);
console.log(`${info.name}: ${trees.length} trees, ${lengths.features} splits, ${packed.length} bytes packed`);
