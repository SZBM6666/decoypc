const sources = {
  pe: () => import("./models/pe.js"),
  older: () => import("./models/older.js"),
  pdf: () => import("./models/pdf.js"),
};
const types = {
  leaves: Uint8Array, features: Uint16Array, thresholds: Float32Array, flags: Uint8Array, left: Int8Array,
  right: Int8Array, values: Float64Array, cover: Uint32Array, setOffsets: Uint32Array, setWords: Uint32Array,
};
const loaded = new Map();

export function loadModel(name) {
  if (!loaded.has(name)) {
    const pending = sources[name]().then(unpackModel);
    pending.catch(() => loaded.delete(name));
    loaded.set(name, pending);
  }
  return loaded.get(name);
}

export async function unpackModel({ info, data }) {
  const packed = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const model = { info };
  let offset = 0;
  for (const [name, type] of Object.entries(types)) {
    const length = info.lengths[name];
    const width = type.BYTES_PER_ELEMENT;
    const plain = new Uint8Array(length * width);
    for (let i = 0; i < length; i++) for (let j = 0; j < width; j++) plain[i * width + j] = bytes[offset + j * length + i];
    model[name] = new type(plain.buffer);
    offset += plain.length;
  }
  model.firstSplit = new Uint32Array(length(model) + 1);
  model.firstLeaf = new Uint32Array(length(model) + 1);
  model.leaves.forEach((count, tree) => {
    model.firstSplit[tree + 1] = model.firstSplit[tree] + count - 1;
    model.firstLeaf[tree + 1] = model.firstLeaf[tree] + count;
  });
  model.splitCover = coverOfSplits(model);
  return model;
}

const length = (model) => model.leaves.length;

function coverOfSplits(model) {
  const cover = new Float64Array(model.features.length);
  for (let tree = 0; tree < length(model); tree++) {
    const [split, leaf] = [model.firstSplit[tree], model.firstLeaf[tree]];
    const visit = (node) => {
      if (node < 0) return model.cover[leaf + ~node];
      return (cover[split + node] = visit(model.left[split + node]) + visit(model.right[split + node]));
    };
    visit(0);
  }
  return cover;
}

function goesLeft(model, node, features) {
  const flags = model.flags[node];
  let value = features[model.features[node]];
  if (flags & 1) {
    const category = Math.trunc(value);
    if (!(category >= 0)) return false;
    const set = model.thresholds[node];
    const word = model.setOffsets[set] + Math.floor(category / 32);
    return word < model.setOffsets[set + 1] && ((model.setWords[word] >>> (category % 32)) & 1) === 1;
  }
  const missing = (flags >> 2) & 3;
  if (Number.isNaN(value)) {
    if (missing === 2) return (flags & 2) !== 0;
    value = 0;
  }
  if (missing === 1 && Math.abs(value) <= 1e-35) return (flags & 2) !== 0;
  return value <= model.thresholds[node];
}

export function rawScore(model, features) {
  let sum = 0;
  for (let tree = 0; tree < length(model); tree++) {
    const split = model.firstSplit[tree];
    let node = 0;
    while (node >= 0) node = goesLeft(model, split + node, features) ? model.left[split + node] : model.right[split + node];
    sum += model.values[model.firstLeaf[tree] + ~node];
  }
  return sum;
}

export const probability = (raw) => 1 / (1 + Math.exp(-raw));

export function contributions(model, features) {
  const result = new Float64Array(model.info.featureCount);
  const depthLimit = 130;
  const storage = Array.from({ length: depthLimit }, () => ({
    feature: new Int32Array(depthLimit), zero: new Float64Array(depthLimit), one: new Float64Array(depthLimit), weight: new Float64Array(depthLimit),
  }));

  const extend = (path, size, zero, one, feature) => {
    path.feature[size] = feature;
    path.zero[size] = zero;
    path.one[size] = one;
    path.weight[size] = size === 0 ? 1 : 0;
    for (let i = size - 1; i >= 0; i--) {
      path.weight[i + 1] += (one * path.weight[i] * (i + 1)) / (size + 1);
      path.weight[i] = (zero * path.weight[i] * (size - i)) / (size + 1);
    }
  };
  const unwind = (path, last, index) => {
    const [zero, one] = [path.zero[index], path.one[index]];
    let next = path.weight[last];
    for (let i = last - 1; i >= 0; i--) {
      if (one !== 0) {
        const kept = path.weight[i];
        path.weight[i] = (next * (last + 1)) / ((i + 1) * one);
        next = kept - (path.weight[i] * zero * (last - i)) / (last + 1);
      } else path.weight[i] = (path.weight[i] * (last + 1)) / (zero * (last - i));
    }
    for (let i = index; i < last; i++) {
      path.feature[i] = path.feature[i + 1];
      path.zero[i] = path.zero[i + 1];
      path.one[i] = path.one[i + 1];
    }
  };
  const unwoundSum = (path, last, index) => {
    const [zero, one] = [path.zero[index], path.one[index]];
    let next = path.weight[last];
    let total = 0;
    for (let i = last - 1; i >= 0; i--) {
      if (one !== 0) {
        const part = (next * (last + 1)) / ((i + 1) * one);
        total += part;
        next = path.weight[i] - (part * zero * (last - i)) / (last + 1);
      } else total += (path.weight[i] * (last + 1)) / (zero * (last - i));
    }
    return total;
  };

  for (let tree = 0; tree < length(model); tree++) {
    const [split, leaf] = [model.firstSplit[tree], model.firstLeaf[tree]];
    const coverOf = (node) => (node < 0 ? model.cover[leaf + ~node] : model.splitCover[split + node]);
    const visit = (node, depth, parentSize, parentZero, parentOne, parentFeature) => {
      const path = storage[depth];
      if (depth > 0) {
        const parent = storage[depth - 1];
        for (const key of ["feature", "zero", "one", "weight"]) path[key].set(parent[key].subarray(0, parentSize));
      }
      let last = parentSize;
      extend(path, last, parentZero, parentOne, parentFeature);
      if (node < 0) {
        const value = model.values[leaf + ~node];
        for (let i = 1; i <= last; i++) result[path.feature[i]] += unwoundSum(path, last, i) * (path.one[i] - path.zero[i]) * value;
        return;
      }
      const at = split + node;
      const feature = model.features[at];
      const [hot, cold] = goesLeft(model, at, features) ? [model.left[at], model.right[at]] : [model.right[at], model.left[at]];
      let zero = 1;
      let one = 1;
      let index = 1;
      while (index <= last && path.feature[index] !== feature) index++;
      if (index <= last) {
        zero = path.zero[index];
        one = path.one[index];
        unwind(path, last, index);
        last--;
      }
      const cover = coverOf(node);
      visit(hot, depth + 1, last + 1, (zero * coverOf(hot)) / cover, one, feature);
      visit(cold, depth + 1, last + 1, (zero * coverOf(cold)) / cover, 0, feature);
    };
    visit(0, 0, 0, 1, 1, -1);
  }
  return result;
}
