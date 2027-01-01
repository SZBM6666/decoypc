const ATTRIBUTES = new Map([
  [0x01010001, "label"], [0x01010003, "name"], [0x01010006, "permission"], [0x0101000b, "sharedUserId"], [0x0101000c, "hasCode"],
  [0x0101000e, "enabled"], [0x0101000f, "debuggable"], [0x01010010, "exported"], [0x01010011, "process"], [0x01010017, "excludeFromRecents"],
  [0x01010018, "authorities"], [0x0101001c, "priority"], [0x01010020, "description"], [0x01010024, "value"], [0x01010025, "resource"],
  [0x01010026, "mimeType"], [0x01010027, "scheme"], [0x01010028, "host"], [0x01010202, "targetActivity"], [0x0101020c, "minSdkVersion"],
  [0x0101021b, "versionCode"], [0x0101021c, "versionName"], [0x01010270, "targetSdkVersion"], [0x01010271, "maxSdkVersion"], [0x01010272, "testOnly"],
  [0x01010380, "accessibilityEventTypes"], [0x01010384, "accessibilityFlags"], [0x01010385, "canRetrieveWindowContent"],
  [0x010100d0, "id"], [0x010100d1, "tag"], [0x010100f2, "layout"], [0x0101014f, "text"], [0x01010150, "hint"], [0x01010220, "inputType"], [0x0101026f, "onClick"],
  [0x0101050d, "canPerformGestures"], [0x0101057a, "appComponentFactory"], [0x01010591, "isSplitRequired"], [0x0101060f, "canTakeScreenshot"],
]);
const MAX_NODES = 100000;
const utf8 = new TextDecoder("utf-8");
const utf16 = new TextDecoder("utf-16le");
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

class StringPool {
  constructor(bytes, view, at) {
    this.bytes = bytes;
    this.view = view;
    this.table = at + view.getUint16(at + 2, true);
    this.end = Math.min(bytes.length, at + view.getUint32(at + 4, true));
    this.data = at + view.getUint32(at + 20, true);
    this.count = Math.min(view.getUint32(at + 8, true), Math.max(0, (this.end - this.table) >> 2));
    this.wide = !(view.getUint32(at + 16, true) & 0x100);
    this.cache = new Map();
    this.overstated = view.getUint32(at + 8, true) > this.count || this.data > at + view.getUint32(at + 4, true);
  }

  get(index) {
    if (!(index >= 0 && index < this.count)) return "";
    let text = this.cache.get(index);
    if (text === undefined) {
      try { text = this.decode(index); } catch { text = ""; }
      this.cache.set(index, text);
    }
    return text;
  }

  decode(index) {
    const { bytes, view } = this;
    let at = this.data + view.getUint32(this.table + index * 4, true);
    if (this.wide) {
      let length = view.getUint16(at, true);
      at += 2;
      if (length & 0x8000) { length = ((length & 0x7fff) << 16) | view.getUint16(at, true); at += 2; }
      return utf16.decode(bytes.subarray(at, Math.min(this.end, at + length * 2)));
    }
    at += bytes[at] & 0x80 ? 2 : 1;
    let length = bytes[at++];
    if (length & 0x80) length = ((length & 0x7f) << 8) | bytes[at++];
    return utf8.decode(bytes.subarray(at, Math.min(this.end, at + length)));
  }
}

function plainValue(type, data, pool) {
  if (type === 3) return pool?.get(data) ?? "";
  if (type === 0x12) return data !== 0;
  if (type === 1 || type === 7) return { reference: data };
  if (type === 4) return new Float32Array(new Uint32Array([data]).buffer)[0];
  return data | 0;
}

export function parseXml(bytes) {
  if (bytes.length < 16) return null;
  const view = viewOf(bytes);
  const root = { name: "", attributes: new Map(), children: [] };
  const stack = [root];
  const oddities = new Set();
  let pool = null;
  let ids = [];
  let nodes = 0;
  if (view.getUint16(0, true) !== 3) oddities.add("The settings file starts with a wrong number");
  let at = view.getUint16(2, true);
  if (at < 8 || at > bytes.length) return null;
  try {
    while (at + 8 <= bytes.length && nodes < MAX_NODES) {
      const type = view.getUint16(at, true);
      const header = view.getUint16(at + 2, true);
      const size = view.getUint32(at + 4, true);
      if (size < 8 || at + size > bytes.length + 3) { oddities.add("A part of the settings file has a wrong size"); break; }
      if (type === 1 && !pool) {
        pool = new StringPool(bytes, view, at);
        if (pool.overstated) oddities.add("The settings file gives a wrong number of texts");
      } else if (type === 0x180) {
        ids = [];
        for (let i = at + header; i + 4 <= at + size; i += 4) ids.push(view.getUint32(i, true));
      } else if (type === 0x102) {
        const body = at + header;
        const node = { name: pool?.get(view.getUint32(body + 4, true)) ?? "", attributes: new Map(), children: [] };
        const start = body + view.getUint16(body + 8, true);
        const width = view.getUint16(body + 10, true);
        const count = view.getUint16(body + 12, true);
        for (let i = 0; i < count; i++) {
          const from = start + i * width;
          if (from + 20 > at + size) break;
          const index = view.getUint32(from + 4, true);
          const raw = view.getUint32(from + 8, true);
          const kind = bytes[from + 15];
          const id = ids[index];
          const key = ATTRIBUTES.get(id) ?? (id ? `#${id.toString(16)}` : pool?.get(index));
          const value = kind === 3 ? pool?.get(view.getUint32(from + 16, true)) || pool?.get(raw) || "" : plainValue(kind, view.getUint32(from + 16, true), pool);
          if (key && !node.attributes.has(key)) node.attributes.set(key, value);
        }
        stack.at(-1).children.push(node);
        if (stack.length < 200) stack.push(node);
        nodes++;
      } else if (type === 0x103) {
        if (stack.length > 1) stack.pop();
      } else if (![0x100, 0x101, 0x104, 1].includes(type)) oddities.add("The settings file contains junk between its parts");
      at += size;
    }
  } catch { oddities.add("A part of the settings file is damaged"); }
  return { root, oddities: [...oddities] };
}

export const childrenOf = (node, name) => (node ? node.children.filter((child) => child.name === name) : []);

export class ResourceTable {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = viewOf(bytes);
    this.packages = [];
    this.pool = null;
    this.steps = 200000;
    try { this.index(); } catch {}
  }

  index() {
    const { view, bytes } = this;
    for (let at = view.getUint16(2, true); at + 8 <= bytes.length;) {
      const type = view.getUint16(at, true);
      const size = view.getUint32(at + 4, true);
      if (size < 8) break;
      if (type === 1 && !this.pool) this.pool = new StringPool(bytes, view, at);
      else if (type === 0x200) this.packages.push({ id: view.getUint32(at + 8, true), at, types: this.indexTypes(at, Math.min(bytes.length, at + size)) });
      at += size;
    }
  }

  indexTypes(from, end) {
    const { view } = this;
    const types = new Map();
    for (let at = from + view.getUint16(from + 2, true); at + 8 <= end;) {
      const size = view.getUint32(at + 4, true);
      if (size < 8) break;
      if (view.getUint16(at, true) === 0x201) {
        const id = this.bytes[at + 8];
        if (!types.has(id)) types.set(id, []);
        types.get(id).push(at);
      }
      at += size;
    }
    return types;
  }

  language(at) {
    const [a, b] = [this.bytes[at + 28], this.bytes[at + 29]];
    return a && !(a & 0x80) ? String.fromCharCode(a, b) : a ? "??" : "";
  }

  start(at, wanted) {
    const { view, bytes } = this;
    const flags = bytes[at + 9];
    const count = view.getUint32(at + 12, true);
    const table = at + view.getUint16(at + 2, true);
    let offset = -1;
    if (flags & 1) {
      for (let i = 0; i < count; i++) if (view.getUint16(table + i * 4, true) === wanted) { offset = view.getUint16(table + i * 4 + 2, true) * 4; break; }
    } else if (wanted < count) {
      const value = flags & 2 ? view.getUint16(table + wanted * 2, true) : view.getUint32(table + wanted * 4, true);
      offset = value === (flags & 2 ? 0xffff : 0xffffffff) ? -1 : flags & 2 ? value * 4 : value;
    }
    return offset < 0 ? -1 : at + view.getUint32(at + 16, true) + offset;
  }

  entry(at, wanted) {
    const { view, bytes } = this;
    const start = this.start(at, wanted);
    if (start < 0) return null;
    const mark = view.getUint16(start + 2, true);
    if (mark & 8) return { type: mark >> 8, data: view.getUint32(start + 4, true) };
    if (mark & 1) return null;
    const value = start + view.getUint16(start, true);
    return { type: bytes[value + 3], data: view.getUint32(value + 4, true) };
  }

  values(id, depth = 0) {
    const found = [];
    const types = this.packages.find((p) => p.id === id >>> 24)?.types.get((id >>> 16) & 255) ?? [];
    for (const at of types.slice(0, 400)) {
      try {
        if (--this.steps < 0) return found;
        const entry = this.entry(at, id & 0xffff);
        if (!entry) continue;
        const language = this.language(at);
        if ((entry.type === 1 || entry.type === 7) && depth < 6) {
          if (entry.data !== id) for (const inner of this.values(entry.data, depth + 1)) found.push({ language: language || inner.language, value: inner.value });
        } else found.push({ language, value: plainValue(entry.type, entry.data, this.pool) });
      } catch {}
    }
    return found.sort((a, b) => (a.language !== "") - (b.language !== ""));
  }

  labels(pack) {
    if (!pack.names) {
      const { view, bytes } = this, pool = (field) => { try { return new StringPool(bytes, view, pack.at + view.getUint32(pack.at + field, true)); } catch { return null; } };
      pack.names = { types: pool(268), keys: pool(276) };
    }
    return pack.names;
  }

  keyAt(pack, at, wanted) {
    const start = this.start(at, wanted);
    if (start < 0) return "";
    const compact = this.view.getUint16(start + 2, true) & 8;
    return this.labels(pack).keys?.get(compact ? this.view.getUint16(start, true) : this.view.getUint32(start + 4, true)) ?? "";
  }

  find(type, name) {
    this.places ??= new Map();
    if (!this.places.has(type)) {
      const known = new Map();
      this.places.set(type, known);
      for (const pack of this.packages) for (const [id, spots] of pack.types) {
        if (this.labels(pack).types?.get(id - 1) !== type) continue;
        for (const at of spots.slice(0, 60)) {
          let count = 0;
          try { count = Math.min(65536, this.view.getUint32(at + 12, true)); } catch {}
          if (this.bytes[at + 9] & 1) continue;
          for (let i = 0; i < count && --this.steps > 0; i++) { let key = ""; try { key = this.keyAt(pack, at, i); } catch {} if (key && !known.has(key)) known.set(key, pack.id * 0x1000000 + id * 0x10000 + i); }
        }
      }
    }
    return this.places.get(type).get(name) ?? 0;
  }

  nameOf(id) {
    const pack = this.packages.find((p) => p.id === id >>> 24), type = (id >>> 16) & 255;
    if (!pack) return null;
    for (const at of pack.types.get(type) ?? []) { try { const name = this.keyAt(pack, at, id & 0xffff); if (name) return { type: this.labels(pack).types?.get(type - 1) ?? "", name }; } catch {} }
    return null;
  }

  list(id) {
    const spots = this.packages.find((p) => p.id === id >>> 24)?.types.get((id >>> 16) & 255) ?? [];
    const { view, bytes } = this;
    for (const at of [...spots].sort((a, b) => (this.language(a) !== "") - (this.language(b) !== ""))) {
      try {
        const start = this.start(at, id & 0xffff);
        if (start < 0 || !(view.getUint16(start + 2, true) & 1)) continue;
        const found = [];
        for (let i = 0, from = start + view.getUint16(start, true); i < Math.min(5000, view.getUint32(start + 12, true)); i++, from += 12) found.push(plainValue(bytes[from + 7], view.getUint32(from + 8, true), this.pool));
        return found.map((value) => (value?.reference ? this.values(value.reference)[0]?.value ?? value : value));
      } catch {}
    }
    return [];
  }

  text(value) {
    if (typeof value === "string") return value;
    if (!value?.reference) return value === undefined || typeof value === "object" ? "" : String(value);
    const found = this.values(value.reference).filter((v) => typeof v.value === "string" && v.value);
    return (found.find((v) => !v.language) ?? found.find((v) => v.language === "en") ?? found[0])?.value ?? "";
  }

  texts(value) {
    if (typeof value === "string") return [value];
    return value?.reference ? [...new Set(this.values(value.reference).map((v) => v.value).filter((v) => typeof v === "string" && v))] : [];
  }
}
