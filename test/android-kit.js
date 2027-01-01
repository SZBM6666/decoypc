import { deflateRawSync } from "node:zlib";

const OPS = new Map(Object.entries({
  nop: [0x00, "10x"], move: [0x01, "12x"], "move/from16": [0x02, "22x"], "move-wide": [0x04, "12x"], "move-object": [0x07, "12x"], "move-object/from16": [0x08, "22x"],
  "move-result": [0x0a, "11x"], "move-result-wide": [0x0b, "11x"], "move-result-object": [0x0c, "11x"], "move-exception": [0x0d, "11x"],
  "return-void": [0x0e, "10x"], return: [0x0f, "11x"], "return-wide": [0x10, "11x"], "return-object": [0x11, "11x"],
  "const/4": [0x12, "11n"], "const/16": [0x13, "21s"], const: [0x14, "31i"], "const/high16": [0x15, "21h"], "const-wide/16": [0x16, "21s"], "const-wide/32": [0x17, "31i"], "const-wide": [0x18, "51l"], "const-wide/high16": [0x19, "21h"],
  "const-string": [0x1a, "21c", "string"], "const-class": [0x1c, "21c", "type"], "monitor-enter": [0x1d, "11x"], "monitor-exit": [0x1e, "11x"], "check-cast": [0x1f, "21c", "type"], "instance-of": [0x20, "22c", "type"],
  "array-length": [0x21, "12x"], "new-instance": [0x22, "21c", "type"], "new-array": [0x23, "22c", "type"], "filled-new-array": [0x24, "35c", "type"], "fill-array-data": [0x26, "31t"], throw: [0x27, "11x"],
  goto: [0x29, "20t"], "packed-switch": [0x2b, "31t"], "sparse-switch": [0x2c, "31t"], "cmpl-float": [0x2d, "23x"], "cmpg-float": [0x2e, "23x"], "cmpl-double": [0x2f, "23x"], "cmpg-double": [0x30, "23x"], "cmp-long": [0x31, "23x"],
  "if-eq": [0x32, "22t"], "if-ne": [0x33, "22t"], "if-lt": [0x34, "22t"], "if-ge": [0x35, "22t"], "if-gt": [0x36, "22t"], "if-le": [0x37, "22t"],
  "if-eqz": [0x38, "21t"], "if-nez": [0x39, "21t"], "if-ltz": [0x3a, "21t"], "if-gez": [0x3b, "21t"], "if-gtz": [0x3c, "21t"], "if-lez": [0x3d, "21t"],
  "invoke-virtual": [0x6e, "35c", "method"], "invoke-super": [0x6f, "35c", "method"], "invoke-direct": [0x70, "35c", "method"], "invoke-static": [0x71, "35c", "method"], "invoke-interface": [0x72, "35c", "method"],
  "invoke-virtual/range": [0x74, "3rc", "method"], "invoke-static/range": [0x77, "3rc", "method"],
}));
for (const [base, kind] of [[0x44, "aget"], [0x4b, "aput"]]) ["", "-wide", "-object", "-boolean", "-byte", "-char", "-short"].forEach((s, i) => OPS.set(kind + s, [base + i, "23x"]));
for (const [base, kind, format] of [[0x52, "iget", "22c"], [0x59, "iput", "22c"], [0x60, "sget", "21c"], [0x67, "sput", "21c"]]) ["", "-wide", "-object", "-boolean", "-byte", "-char", "-short"].forEach((s, i) => OPS.set(kind + s, [base + i, format, "field"]));
["neg-int", "not-int", "neg-long", "not-long", "neg-float", "neg-double", "int-to-long", "int-to-float", "int-to-double", "long-to-int", "long-to-float", "long-to-double", "float-to-int", "float-to-long", "float-to-double", "double-to-int", "double-to-long", "double-to-float", "int-to-byte", "int-to-char", "int-to-short"].forEach((s, i) => OPS.set(s, [0x7b + i, "12x"]));
const MATH = ["add-int", "sub-int", "mul-int", "div-int", "rem-int", "and-int", "or-int", "xor-int", "shl-int", "shr-int", "ushr-int", "add-long", "sub-long", "mul-long", "div-long", "rem-long", "and-long", "or-long", "xor-long", "shl-long", "shr-long", "ushr-long", "add-float", "sub-float", "mul-float", "div-float", "rem-float", "add-double", "sub-double", "mul-double", "div-double", "rem-double"];
MATH.forEach((s, i) => { OPS.set(s, [0x90 + i, "23x"]); OPS.set(`${s}/2addr`, [0xb0 + i, "12x"]); });
["add", "rsub", "mul", "div", "rem", "and", "or", "xor", "shl", "shr", "ushr"].forEach((s, i) => { OPS.set(`${s}-int/lit8`, [0xd8 + i, "22b"]); if (i < 8) OPS.set(`${s}-int/lit16`, [0xd0 + i, "22s"]); });

const splitTypes = (text) => text.match(/\[*(?:L[^;]+;|[A-Z])/g) ?? [];
const parseMethod = (text) => { const [, owner, name, parameters, returns] = text.match(/^(\[*L[^;]+;|\[+[A-Z])->([^(]+)\(([^)]*)\)(.+)$/); return { owner, name, parameters: splitTypes(parameters), returns }; };
const parseField = (text) => { const [, owner, name, type] = text.match(/^(L[^;]+;)->([^:]+):(.+)$/); return { owner, name, type }; };
const shorty = ({ parameters, returns }) => [returns, ...parameters].map((t) => (t[0] === "[" ? "L" : t[0])).join("");

function tokens(line) {
  return line.match(/"(?:[^"\\]|\\.)*"|\{[^}]*\}|[^\s,]+/g) ?? [];
}

export function buildDex(classes) {
  const strings = new Set(), types = new Set(), protos = new Map(), fields = new Map(), methods = new Map();
  const useType = (t) => { types.add(t); strings.add(t); };
  const protoKey = (m) => `(${m.parameters.join("")})${m.returns}`;
  const useMethod = (m) => { useType(m.owner); useType(m.returns); m.parameters.forEach(useType); strings.add(m.name); strings.add(shorty(m)); protos.set(protoKey(m), m); methods.set(`${m.owner}->${m.name}${protoKey(m)}`, m); };
  const useField = (f) => { useType(f.owner); useType(f.type); strings.add(f.name); fields.set(`${f.owner}->${f.name}:${f.type}`, f); };
  const listings = classes.map((c) => ({ ...c, parent: c.parent ?? "Ljava/lang/Object;", interfaces: c.interfaces ?? [], fields: c.fields ?? [], methods: (c.methods ?? []).map(([signature, access, registers, code]) => {
    const method = parseMethod(`${c.name}->${signature}`);
    useMethod(method);
    const lines = (code ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map(tokens);
    for (const parts of lines) {
      const kind = OPS.get(parts[0])?.[2];
      const operand = parts.at(-1);
      if (parts[0] === ".catch") useType(parts[1]);
      if (kind === "string") strings.add(JSON.parse(operand));
      if (kind === "type") useType(operand);
      if (kind === "method") useMethod(parseMethod(operand));
      if (kind === "field") useField(parseField(operand));
    }
    return { method, access: access ?? 1, registers, lines, code };
  }) }));
  for (const c of listings) {
    useType(c.name); useType(c.parent); c.interfaces.forEach(useType);
    for (const f of c.fields) { useField({ owner: c.name, name: f.name, type: f.type }); if (typeof f.value === "string") strings.add(f.value); }
  }
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const stringList = [...strings].sort(order);
  const stringId = new Map(stringList.map((s, i) => [s, i]));
  const typeList = [...types].sort((a, b) => stringId.get(a) - stringId.get(b));
  const typeId = new Map(typeList.map((t, i) => [t, i]));
  const compareTypes = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return typeId.get(a[i]) - typeId.get(b[i]); return a.length - b.length; };
  const protoList = [...protos].sort(([, a], [, b]) => typeId.get(a.returns) - typeId.get(b.returns) || compareTypes(a.parameters, b.parameters));
  const protoId = new Map(protoList.map(([k], i) => [k, i]));
  const fieldList = [...fields].sort(([, a], [, b]) => typeId.get(a.owner) - typeId.get(b.owner) || order(a.name, b.name) || typeId.get(a.type) - typeId.get(b.type));
  const fieldId = new Map(fieldList.map(([k], i) => [k, i]));
  const methodList = [...methods].sort(([, a], [, b]) => typeId.get(a.owner) - typeId.get(b.owner) || order(a.name, b.name) || protoId.get(protoKey(a)) - protoId.get(protoKey(b)));
  const methodId = new Map(methodList.map(([k], i) => [k, i]));

  const head = 0x70 + stringList.length * 4 + typeList.length * 4 + protoList.length * 12 + fieldList.length * 8 + methodList.length * 8 + listings.length * 32;
  const data = [];
  const position = () => head + data.length;
  const align = () => { while (data.length % 4) data.push(0); };
  const u16 = (v) => data.push(v & 255, (v >> 8) & 255);
  const u32 = (v) => data.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  const leb = (v) => { do { data.push((v & 127) | (v > 127 ? 128 : 0)); v >>>= 7; } while (v); };
  const sleb = (v) => { for (;;) { const b = v & 127; v >>= 7; if ((v === 0 && !(b & 64)) || (v === -1 && b & 64)) { data.push(b); return; } data.push(b | 128); } };
  const typeLists = new Map();
  const typeListAt = (list) => {
    if (!list.length) return 0;
    const key = list.join();
    if (!typeLists.has(key)) { align(); typeLists.set(key, position()); u32(list.length); list.forEach((t) => u16(typeId.get(t))); }
    return typeLists.get(key);
  };
  const ids = { string: (t) => stringId.get(JSON.parse(t)), type: (t) => typeId.get(t), method: (t) => { const m = parseMethod(t); return methodId.get(`${m.owner}->${m.name}${protoKey(m)}`); }, field: (t) => fieldId.get(t) };

  const assemble = ({ lines, registers, method, access }) => {
    const units = [];
    const labels = new Map(), fixes = [], catches = [], payloads = [];
    const register = (t) => (t[0] === "p" ? registers - method.parameters.reduce((n, p) => n + (/^[JD]$/.test(p) ? 2 : 1), access & 8 ? 0 : 1) + Number(t.slice(1)) : Number(t.slice(1)));
    for (const parts of lines) {
      const [name, ...args] = parts;
      if (name.startsWith(":")) { labels.set(name, units.length); continue; }
      if (name === ".catch") { catches.push(args); continue; }
      if (name === ".array") { payloads.push({ label: args[0], width: Number(args[1]), values: args.slice(2).map(Number) }); continue; }
      if (name === ".packed") { payloads.push({ label: args[0], first: Number(args[1]), targets: args.slice(2) }); continue; }
      if (name === ".sparse") { payloads.push({ label: args[0], keys: args.slice(1).map((a) => Number(a.split("=")[0])), targets: args.slice(1).map((a) => a.split("=")[1]) }); continue; }
      const spec = OPS.get(name);
      if (!spec) throw new Error(`Unknown instruction ${name}`);
      const [op, format, kind] = spec;
      const at = units.length;
      const index = kind ? ids[kind](args.at(-1)) : 0;
      if (index === undefined) throw new Error(`Unknown operand ${args.at(-1)}`);
      const r = (i) => register(args[i]);
      const branch = (i, slot, wide) => fixes.push({ at, slot, wide, label: args[i] });
      if (format === "10x") units.push(op);
      else if (format === "12x") units.push(op | (r(0) << 8) | (r(1) << 12));
      else if (format === "11x") units.push(op | (r(0) << 8));
      else if (format === "11n") units.push(op | (r(0) << 8) | ((Number(args[1]) & 15) << 12));
      else if (format === "22x") units.push(op | (r(0) << 8), r(1));
      else if (format === "21s") units.push(op | (r(0) << 8), Number(args[1]) & 0xffff);
      else if (format === "21h") units.push(op | (r(0) << 8), Number(args[1]) & 0xffff);
      else if (format === "31i") units.push(op | (r(0) << 8), Number(args[1]) & 0xffff, (Number(args[1]) >> 16) & 0xffff);
      else if (format === "51l") { const v = BigInt.asUintN(64, BigInt(args[1])); units.push(op | (r(0) << 8), ...[0n, 16n, 32n, 48n].map((s) => Number((v >> s) & 0xffffn))); }
      else if (format === "21c") units.push(op | (r(0) << 8), index);
      else if (format === "22c") units.push(op | (r(0) << 8) | (r(1) << 12), index);
      else if (format === "23x") units.push(op | (r(0) << 8), r(1) | (r(2) << 8));
      else if (format === "22b") units.push(op | (r(0) << 8), r(1) | ((Number(args[2]) & 255) << 8));
      else if (format === "22s") units.push(op | (r(0) << 8) | (r(1) << 12), Number(args[2]) & 0xffff);
      else if (format === "20t") { units.push(op, 0); branch(0, at + 1); }
      else if (format === "21t") { units.push(op | (r(0) << 8), 0); branch(1, at + 1); }
      else if (format === "22t") { units.push(op | (r(0) << 8) | (r(1) << 12), 0); branch(2, at + 1); }
      else if (format === "31t") { units.push(op | (r(0) << 8), 0, 0); branch(1, at + 1, true); }
      else {
        const list = args[0].slice(1, -1).split(/[\s,]+/).filter(Boolean).map(register);
        if (format === "3rc") units.push(op | (list.length << 8), index, list[0] ?? 0);
        else { const g = [...list, 0, 0, 0, 0, 0]; units.push(op | (list.length << 12) | (g[4] << 8), index, g[0] | (g[1] << 4) | (g[2] << 8) | (g[3] << 12)); }
      }
    }
    for (const payload of payloads) {
      if (units.length % 2) units.push(0);
      labels.set(payload.label, units.length);
      const base = fixes.find((f) => f.label === payload.label)?.at ?? 0;
      const word = (v) => units.push(v & 0xffff, (v >> 16) & 0xffff);
      if (payload.values) {
        const raw = payload.values.flatMap((v) => Array.from({ length: payload.width }, (_, i) => (v >> (i * 8)) & 255));
        if (raw.length % 2) raw.push(0);
        units.push(0x0300, payload.width); word(payload.values.length);
        for (let i = 0; i < raw.length; i += 2) units.push(raw[i] | (raw[i + 1] << 8));
      } else {
        units.push(payload.keys ? 0x0200 : 0x0100, payload.targets.length);
        if (payload.keys) payload.keys.forEach(word); else word(payload.first);
        payload.targets.forEach((t) => word(labels.get(t) - base));
      }
    }
    for (const { at, slot, wide, label } of fixes) {
      if (!labels.has(label)) throw new Error(`Unknown label ${label}`);
      const distance = labels.get(label) - at;
      units[slot] = distance & 0xffff;
      if (wide) units[slot + 1] = (distance >> 16) & 0xffff;
    }
    return { units, catches: catches.map(([type, from, to, target]) => ({ type, from: labels.get(from), to: labels.get(to), target: labels.get(target) })) };
  };

  const codeAt = (entry) => {
    if (entry.code === undefined) return 0;
    const { units, catches } = assemble(entry);
    align();
    const at = position();
    const ins = entry.method.parameters.reduce((n, p) => n + (/^[JD]$/.test(p) ? 2 : 1), entry.access & 8 ? 0 : 1);
    u16(entry.registers); u16(ins); u16(5); u16(catches.length); u32(0); u32(units.length);
    units.forEach(u16);
    if (catches.length) {
      if (units.length % 2) u16(0);
      const sizes = catches.map((c) => { const size = typeId.get(c.type); let n = 1; for (let v = size; v > 127; v >>= 7) n++; let m = 1; for (let v = c.target; v > 127; v >>= 7) m++; return 1 + n + m; });
      let offset = 1;
      catches.forEach((c, i) => { u32(c.from); u16(c.to - c.from); u16(offset); offset += sizes[i]; });
      leb(catches.length);
      catches.forEach((c) => { sleb(1); leb(typeId.get(c.type)); leb(c.target); });
    }
    return at;
  };

  const protoOffsets = protoList.map(([, p]) => typeListAt(p.parameters));
  const defs = listings.map((c) => {
    const interfaces = typeListAt(c.interfaces);
    const compiled = c.methods.map((m) => ({ id: methodId.get(`${c.name}->${m.method.name}${protoKey(m.method)}`), access: m.access, at: codeAt(m), direct: Boolean(m.access & 8) || m.method.name.startsWith("<") || Boolean(m.access & 2) })).sort((a, b) => a.id - b.id);
    const listed = c.fields.map((f) => ({ ...f, id: fieldId.get(`${c.name}->${f.name}:${f.type}`) })).sort((a, b) => a.id - b.id);
    const statics = listed.filter((f) => f.static), instance = listed.filter((f) => !f.static);
    let values = 0;
    if (statics.some((f) => f.value !== undefined)) {
      values = position();
      leb(statics.length);
      for (const f of statics) {
        if (typeof f.value === "string") { data.push(0x17 | (3 << 5)); u32(stringId.get(f.value)); }
        else if (typeof f.value === "number") { data.push(0x04 | (3 << 5)); u32(f.value); }
        else data.push(0x1e);
      }
    }
    const at = position();
    const direct = compiled.filter((m) => m.direct), virtual = compiled.filter((m) => !m.direct);
    [statics, instance, direct, virtual].forEach((l) => leb(l.length));
    for (const list of [statics, instance]) { let last = 0; for (const f of list) { leb(f.id - last); leb(f.static ? 9 : 1); last = f.id; } }
    for (const list of [direct, virtual]) { let last = 0; for (const m of list) { leb(m.id - last); leb(m.access); leb(m.at); last = m.id; } }
    return [typeId.get(c.name), c.access ?? 1, typeId.get(c.parent), interfaces, 0xffffffff, 0, at, values];
  });
  const stringOffsets = stringList.map((s) => {
    const at = position();
    leb(s.length);
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c && c < 128) data.push(c); else if (c < 0x800) data.push(0xc0 | (c >> 6), 0x80 | (c & 63)); else data.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    data.push(0);
    return at;
  });

  const out = Buffer.alloc(head + data.length);
  out.write("dex\n035\0", 0, "latin1");
  const put = (at, ...values) => values.forEach((v, i) => out.writeUInt32LE(v >>> 0, at + i * 4));
  put(0x20, out.length, 0x70, 0x12345678);
  let at = 0x70;
  const table = (slot, list, width, write) => { put(slot, list.length, list.length ? at : 0); list.forEach((item, i) => write(item, at + i * width, i)); at += list.length * width; };
  table(0x38, stringOffsets, 4, (v, p) => put(p, v));
  table(0x40, typeList, 4, (t, p) => put(p, stringId.get(t)));
  table(0x48, protoList, 12, ([, m], p, i) => put(p, stringId.get(shorty(m)), typeId.get(m.returns), protoOffsets[i]));
  table(0x50, fieldList, 8, ([, f], p) => { out.writeUInt16LE(typeId.get(f.owner), p); out.writeUInt16LE(typeId.get(f.type), p + 2); put(p + 4, stringId.get(f.name)); });
  table(0x58, methodList, 8, ([k, m], p) => { out.writeUInt16LE(typeId.get(m.owner), p); out.writeUInt16LE(protoId.get(protoKey(m)), p + 2); put(p + 4, stringId.get(m.name)); });
  table(0x60, defs, 32, (d, p) => put(p, ...d));
  put(0x68, data.length, head);
  Buffer.from(data).copy(out, head);
  return new Uint8Array(out);
}

const IDS = { label: 0x01010001, name: 0x01010003, permission: 0x01010006, hasCode: 0x0101000c, enabled: 0x0101000e, exported: 0x01010010, priority: 0x0101001c, value: 0x01010024, resource: 0x01010025, targetActivity: 0x01010202, canRetrieveWindowContent: 0x01010385, canPerformGestures: 0x0101050d };

function stringPool(list, utf8 = false) {
  const chunks = [], offsets = [];
  let size = 0;
  for (const text of list) {
    offsets.push(size);
    let body;
    if (utf8) { const raw = Buffer.from(text); body = Buffer.concat([Buffer.from([text.length, raw.length]), raw, Buffer.from([0])]); }
    else { body = Buffer.alloc(text.length * 2 + 4); body.writeUInt16LE(text.length, 0); body.write(text, 2, "utf16le"); }
    chunks.push(body); size += body.length;
  }
  while (size % 4) { chunks.push(Buffer.from([0])); size++; }
  const head = Buffer.alloc(28 + list.length * 4);
  head.writeUInt16LE(1, 0); head.writeUInt16LE(28, 2); head.writeUInt32LE(head.length + size, 4); head.writeUInt32LE(list.length, 8);
  head.writeUInt32LE(utf8 ? 0x100 : 0, 16); head.writeUInt32LE(head.length, 20);
  offsets.forEach((o, i) => head.writeUInt32LE(o, 28 + i * 4));
  return Buffer.concat([head, ...chunks]);
}

export function buildXml(tree, { scramble = false, magic = 3, junk = false } = {}) {
  const known = Object.keys(IDS);
  const list = known.map((name, i) => (scramble ? `x${i}` : name));
  const add = (text) => { let i = list.indexOf(text, known.length); if (i < 0) { list.push(text); i = list.length - 1; } return i; };
  const parts = [];
  const chunk = (type, body) => { const head = Buffer.alloc(16); head.writeUInt16LE(type, 0); head.writeUInt16LE(16, 2); head.writeUInt32LE(16 + body.length, 4); head.writeUInt32LE(0xffffffff, 12); parts.push(head, body); };
  const visit = ([name, attributes = {}, ...children]) => {
    const entries = Object.entries(attributes);
    const body = Buffer.alloc(20 + entries.length * 20);
    body.writeUInt32LE(0xffffffff, 0); body.writeUInt32LE(add(name), 4); body.writeUInt16LE(20, 8); body.writeUInt16LE(20, 10); body.writeUInt16LE(entries.length, 12);
    entries.forEach(([key, value], i) => {
      const at = 20 + i * 20;
      body.writeUInt32LE(0xffffffff, at); body.writeUInt32LE(IDS[key] ? known.indexOf(key) : add(key), at + 4); body.writeUInt32LE(0xffffffff, at + 8); body.writeUInt16LE(8, at + 12);
      const [type, data] = typeof value === "string" ? [3, add(value)] : typeof value === "boolean" ? [0x12, value ? 0xffffffff : 0] : typeof value === "object" ? [1, value.id] : [0x10, value];
      body[at + 15] = type; body.writeUInt32LE(data >>> 0, at + 16);
    });
    chunk(0x102, body);
    if (junk) { const extra = Buffer.alloc(24, 0x41); extra.writeUInt16LE(0x777, 0); extra.writeUInt16LE(8, 2); extra.writeUInt32LE(24, 4); parts.push(extra); }
    children.forEach(visit);
    const end = Buffer.alloc(8); end.writeUInt32LE(0xffffffff, 0); end.writeUInt32LE(add(name), 4);
    chunk(0x103, end);
  };
  visit(tree);
  const pool = stringPool(list);
  const map = Buffer.alloc(8 + known.length * 4);
  map.writeUInt16LE(0x180, 0); map.writeUInt16LE(8, 2); map.writeUInt32LE(map.length, 4);
  known.forEach((name, i) => map.writeUInt32LE(IDS[name], 8 + i * 4));
  const body = Buffer.concat([pool, map, ...parts]);
  const head = Buffer.alloc(8); head.writeUInt16LE(magic, 0); head.writeUInt16LE(8, 2); head.writeUInt32LE(8 + body.length, 4);
  return Buffer.concat([head, body]);
}

export function buildTable(values) {
  const strings = values.map((v) => (typeof v === "string" ? v : "")).filter(Boolean);
  const entries = values.map((v) => { const e = Buffer.alloc(16); e.writeUInt16LE(8, 0); e.writeUInt16LE(8, 8); e[11] = typeof v === "string" ? 3 : 1; e.writeUInt32LE(typeof v === "string" ? strings.indexOf(v) : v.id, 12); return e; });
  const type = Buffer.alloc(20 + 64 + values.length * 4);
  type.writeUInt16LE(0x201, 0); type.writeUInt16LE(84, 2); type.writeUInt32LE(type.length + values.length * 16, 4); type[8] = 1; type.writeUInt32LE(values.length, 12); type.writeUInt32LE(type.length, 16); type.writeUInt32LE(64, 20);
  values.forEach((_, i) => type.writeUInt32LE(i * 16, 84 + i * 4));
  const pack = Buffer.alloc(288); pack.writeUInt16LE(0x200, 0); pack.writeUInt16LE(288, 2); pack.writeUInt32LE(288 + type.length + values.length * 16, 4); pack.writeUInt32LE(0x7f, 8);
  const pool = stringPool(strings, true);
  const head = Buffer.alloc(12); head.writeUInt16LE(2, 0); head.writeUInt16LE(12, 2); head.writeUInt32LE(12 + pool.length + pack.length + type.length + values.length * 16, 4); head.writeUInt32LE(1, 8);
  return Buffer.concat([head, pool, pack, type, ...entries]);
}

export function buildZip(files, { signingBlock } = {}) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content, { method = 8, flags = 0, claim, packedSize } = {}] of files) {
    const raw = Buffer.from(content), packed = method === 8 ? deflateRawSync(raw) : raw, label = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(claim ?? method, 8); local.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(flags, 8); entry.writeUInt16LE(claim ?? method, 10);
    entry.writeUInt32LE(packedSize ?? packed.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42);
    locals.push(local, label, packed); central.push(entry, label);
    offset += 30 + label.length + packed.length;
  }
  if (signingBlock) { locals.push(signingBlock); offset += signingBlock.length; }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...central, end]));
}

const derNode = (tag, ...parts) => { const body = Buffer.concat(parts); const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255]; return Buffer.concat([Buffer.from([tag, ...size]), body]); };
export function buildCertificate(commonName) {
  const name = derNode(0x30, derNode(0x31, derNode(0x30, derNode(6, Buffer.from([0x55, 4, 3])), derNode(12, Buffer.from(commonName)))));
  const body = derNode(0x30, derNode(0xa0, derNode(2, Buffer.from([2]))), derNode(2, Buffer.from([7])), derNode(0x30), name, derNode(0x30), name, derNode(0x30));
  return derNode(0x30, body, derNode(0x30), derNode(3, Buffer.from([0])));
}
export function buildSignature(certificate, id = 0x7109871a) {
  const sized = (...parts) => { const body = Buffer.concat(parts); const size = Buffer.alloc(4); size.writeUInt32LE(body.length); return Buffer.concat([size, body]); };
  const value = sized(sized(sized(sized(Buffer.alloc(0)), sized(sized(certificate)), sized(Buffer.alloc(0)))));
  const size = 8 + 4 + value.length + 24;
  const out = Buffer.alloc(8 + size);
  out.writeBigUInt64LE(BigInt(size), 0); out.writeBigUInt64LE(BigInt(4 + value.length), 8); out.writeUInt32LE(id, 16); value.copy(out, 20);
  out.writeBigUInt64LE(BigInt(size), out.length - 24); out.write("APK Sig Block 42", out.length - 16, "latin1");
  return out;
}

export const permission = (name) => ["uses-permission", { name: `android.permission.${name}` }];
export const LAUNCHER = ["intent-filter", {}, ["action", { name: "android.intent.action.MAIN" }], ["category", { name: "android.intent.category.LAUNCHER" }]];
export const SMS_FILTER = ["intent-filter", { priority: 999 }, ["action", { name: "android.provider.Telephony.SMS_RECEIVED" }]];
export const START = ["<init>()V", 1, 1, "return-void"];

export function buildApk({ packageName = "com.example.demo", label = "Demo", permissions = [], components = [["activity", { name: ".Main" }, LAUNCHER]], application = {}, classes = [], dex, files = [], xml = {}, manifestZip, signer = "Demo", table = [] }) {
  const manifest = buildXml(["manifest", { package: packageName }, ...permissions.map(permission), ["application", { label: { id: 0x7f010000 }, ...application }, ...components]], xml);
  const code = dex === null ? [] : [["classes.dex", dex ?? buildDex(classes)]];
  return buildZip([["AndroidManifest.xml", manifest, manifestZip], ...code, ["resources.arsc", buildTable([label, ...table])], ...files], { signingBlock: signer ? buildSignature(buildCertificate(signer)) : undefined });
}
