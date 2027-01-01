const utf8 = new TextEncoder();
const PLAIN = { aconst_null: 1, iconst_m1: 2, iconst_0: 3, iconst_1: 4, iconst_2: 5, iconst_3: 6, iconst_4: 7, iconst_5: 8, lconst_0: 9, lconst_1: 10, fconst_1: 12, dconst_1: 15, iaload: 46, laload: 47, aaload: 50, baload: 51, iastore: 79, lastore: 80, aastore: 83, bastore: 84, pop: 87, pop2: 88, dup: 89, dup_x1: 90, dup2: 92, swap: 95, iadd: 96, ladd: 97, dadd: 99, isub: 100, imul: 104, lmul: 105, idiv: 108, irem: 112, ineg: 116, ishl: 120, ishr: 122, iushr: 124, iand: 126, ior: 128, ixor: 130, lxor: 131, i2l: 133, i2d: 135, l2i: 136, d2i: 142, i2b: 145, i2c: 146, lcmp: 148, ireturn: 172, lreturn: 173, areturn: 176, return: 177, arraylength: 190, athrow: 191 };
const SLOTS = { iload: 21, lload: 22, aload: 25, istore: 54, lstore: 55, astore: 58 };
const JUMPS = { ifeq: 153, ifne: 154, iflt: 155, ifge: 156, if_icmpeq: 159, if_icmpne: 160, if_icmplt: 161, if_icmpge: 162, if_acmpeq: 165, goto: 167, ifnull: 198, ifnonnull: 199 };
const TYPES = { new: 187, anewarray: 189, checkcast: 192, instanceof: 193 };
const CALLS = { invokevirtual: 182, invokespecial: 183, invokestatic: 184, invokeinterface: 185 };
const FIELDS = { getstatic: 178, putstatic: 179, getfield: 180, putfield: 181 };
const LAMBDA = "java/lang/invoke/LambdaMetafactory.metafactory(Ljava/lang/invoke/MethodHandles$Lookup;Ljava/lang/String;Ljava/lang/invoke/MethodType;Ljava/lang/invoke/MethodType;Ljava/lang/invoke/MethodHandle;Ljava/lang/invoke/MethodType;)Ljava/lang/invoke/CallSite;";
const CONCAT = "java/lang/invoke/StringConcatFactory.makeConcatWithConstants(Ljava/lang/invoke/MethodHandles$Lookup;Ljava/lang/String;Ljava/lang/invoke/MethodType;Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/invoke/CallSite;";

const u2 = (n) => [(n >> 8) & 255, n & 255];
const u4 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const joined = (parts) => { const all = new Uint8Array(parts.reduce((n, part) => n + part.length, 0)); let at = 0; for (const part of parts) { all.set(part, at); at += part.length; } return all; };

class Pool {
  constructor() { this.items = []; this.known = new Map(); this.count = 1; this.bootstraps = []; }
  add(key, bytes, wide = false) { if (this.known.has(key)) return this.known.get(key); const at = this.count; this.known.set(key, at); this.items.push(bytes); this.count += wide ? 2 : 1; return at; }
  text(value) { const data = utf8.encode(value); return this.add(`u${value}`, [1, ...u2(data.length), ...data]); }
  type(name) { return this.add(`c${name}`, [7, ...u2(this.text(name))]); }
  string(value) { return this.add(`s${value}`, [8, ...u2(this.text(value))]); }
  integer(value) { return this.add(`i${value}`, [3, ...u4(value)]); }
  long(value) { const n = BigInt.asUintN(64, BigInt(value)); return this.add(`l${n}`, [5, ...u4(Number(n >> 32n)), ...u4(Number(n & 0xffffffffn))], true); }
  pair(name, type) { return this.add(`n${name} ${type}`, [12, ...u2(this.text(name)), ...u2(this.text(type))]); }
  member(tag, text) { const [, owner, name, type] = /^(.+)\.([^.(:]+):?(.+)$/.exec(text); return this.add(`${tag}${text}`, [tag, ...u2(this.type(owner)), ...u2(this.pair(name, type))]); }
  handle(kind, text) { return this.add(`h${kind}${text}`, [15, kind, ...u2(this.member(kind === 9 ? 11 : 10, text))]); }
  shape(type) { return this.add(`t${type}`, [16, ...u2(this.text(type))]); }
  dynamic(name, type, maker, args) { this.bootstraps.push([...u2(this.handle(6, maker)), ...u2(args.length), ...args.flatMap(u2)]); return this.add(`d${this.bootstraps.length}`, [18, ...u2(this.bootstraps.length - 1), ...u2(this.pair(name, type))]); }
}

const wordsIn = (type) => { let n = 0; for (const [one] of type.slice(1, type.indexOf(")")).matchAll(/\[*(?:L[^;]+;|[A-Z])/g)) n += one === "J" || one === "D" ? 2 : 1; return n; };

function assemble(pool, source) {
  const out = [], labels = new Map(), jumps = [], handlers = [];
  for (const line of source.split("\n").map((one) => one.trim()).filter(Boolean)) {
    if (line.endsWith(":")) { labels.set(line.slice(0, -1), out.length); continue; }
    const [, op, rest = ""] = /^(\S+)\s*([\s\S]*)$/.exec(line);
    if (op === "catch") { handlers.push(rest.split(/\s+/)); continue; }
    if (Object.hasOwn(PLAIN, op)) out.push(PLAIN[op]);
    else if (Object.hasOwn(SLOTS, op)) out.push(SLOTS[op], Number(rest));
    else if (Object.hasOwn(JUMPS, op)) { jumps.push([out.length, rest]); out.push(JUMPS[op], 0, 0); }
    else if (Object.hasOwn(TYPES, op)) out.push(TYPES[op], ...u2(pool.type(rest)));
    else if (Object.hasOwn(FIELDS, op)) out.push(FIELDS[op], ...u2(pool.member(9, rest)));
    else if (Object.hasOwn(CALLS, op)) out.push(CALLS[op], ...u2(pool.member(op === "invokeinterface" ? 11 : 10, rest)), ...(op === "invokeinterface" ? [wordsIn(rest.slice(rest.indexOf("("))) + 1, 0] : []));
    else if (op === "ldc") out.push(19, ...u2(rest[0] === '"' ? pool.string(JSON.parse(rest)) : rest[0] === "L" ? pool.type(rest.slice(1, -1)) : pool.integer(Number(rest))));
    else if (op === "ldc2") out.push(20, ...u2(pool.long(rest)));
    else if (op === "bipush") out.push(16, Number(rest) & 255);
    else if (op === "sipush") out.push(17, ...u2(Number(rest)));
    else if (op === "newarray") out.push(188, Number(rest));
    else if (op === "iinc") out.push(132, ...rest.split(/\s+/).map((n) => Number(n) & 255));
    else if (op === "concat") { const [type, pattern] = rest.split(" | "); out.push(186, ...u2(pool.dynamic("makeConcatWithConstants", type, CONCAT, [pool.string(pattern.replaceAll("$", "\u0001"))])), 0, 0); }
    else if (op === "lambda") { const [call, face, target, exact] = rest.split(" | "); const at = call.indexOf("("), [kind, method] = target.split(" "); out.push(186, ...u2(pool.dynamic(call.slice(0, at), call.slice(at), LAMBDA, [pool.shape(face), pool.handle(Number(kind), method), pool.shape(exact ?? face)])), 0, 0); }
    else throw new Error(`Unknown instruction ${line}`);
  }
  for (const [at, label] of jumps) { const [high, low] = u2(labels.get(label) - at); out[at + 1] = high; out[at + 2] = low; }
  const table = handlers.flatMap(([from, to, target, type]) => [...u2(labels.get(from)), ...u2(labels.get(to)), ...u2(labels.get(target)), ...u2(type === "any" ? 0 : pool.type(type))]);
  return [...u2(20), ...u2(20), ...u4(out.length), ...out, ...u2(handlers.length), ...table, ...u2(0)];
}

export const INIT = (parent = "java/lang/Object") => ["<init>", "()V", 1, `aload 0\ninvokespecial ${parent}.<init>()V\nreturn`];

export function buildClass({ name, parent = "java/lang/Object", interfaces = [], access = 0x21, fields = [], methods = [], marks = [] }) {
  const pool = new Pool();
  const markBytes = (list) => { const data = [...u2(list.length), ...list.flatMap((mark) => { const [type, value] = [mark].flat(); return [...u2(pool.text(type)), ...(value ? [...u2(1), ...u2(pool.text("value")), 0x73, ...u2(pool.text(value))] : u2(0))]; })]; return [...u2(pool.text("RuntimeVisibleAnnotations")), ...u4(data.length), ...data]; };
  const head = [...u2(access), ...u2(pool.type(name)), ...u2(pool.type(parent)), ...u2(interfaces.length), ...interfaces.flatMap((one) => u2(pool.type(one)))];
  const fieldBytes = fields.flatMap(([id, type, flags = 0]) => [...u2(flags), ...u2(pool.text(id)), ...u2(pool.text(type)), ...u2(0)]);
  const methodBytes = [];
  for (const [id, type, flags, source, list = []] of methods) {
    const code = source === null ? null : assemble(pool, source);
    methodBytes.push(...u2(flags), ...u2(pool.text(id)), ...u2(pool.text(type)), ...u2((code ? 1 : 0) + (list.length ? 1 : 0)), ...(code ? [...u2(pool.text("Code")), ...u4(code.length), ...code] : []), ...(list.length ? markBytes(list) : []));
  }
  const extra = [];
  if (marks.length) extra.push(markBytes(marks));
  if (pool.bootstraps.length) { const data = [...u2(pool.bootstraps.length), ...pool.bootstraps.flat()]; extra.push([...u2(pool.text("BootstrapMethods")), ...u4(data.length), ...data]); }
  const constants = pool.items.flat();
  return joined([[0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 65, ...u2(pool.count)], constants, head, u2(fields.length), fieldBytes, u2(methods.length), methodBytes, u2(extra.length), extra.flat()]);
}

export function buildLibrary(functions) {
  const image = new Uint8Array(0x1000), view = new DataView(image.buffer), put = (at, bytes) => image.set(bytes, at), base = 0x1000;
  let at = 0x400;
  const text = (value) => { const from = at; put(at, utf8.encode(value)); at += value.length + 1; return base + from; };
  const sorted = [...functions].sort((a, b) => (a.name < b.name ? -1 : 1));
  let code = 0x10;
  put(0, [0xb8, 1, 0, 0, 0, 0xc3]);
  sorted.forEach((one, i) => {
    put(code, one.code);
    if (one.text) view.setInt32(code + one.patch, text(one.text) - (base + code + one.patch + 4), true);
    view.setUint32(0x240 + i * 4, base + code, true);
    view.setUint32(0x280 + i * 4, text(one.name), true);
    view.setUint16(0x2c0 + i * 2, i, true);
    code += 0x20;
  });
  const own = text("demo.dll");
  [[12, own], [16, 1], [20, sorted.length], [24, sorted.length], [28, base + 0x240], [32, base + 0x280], [36, base + 0x2c0]].forEach(([offset, value]) => view.setUint32(0x200 + offset, value, true));
  const file = new Uint8Array(0x1200), head = new DataView(file.buffer);
  file.set([0x4d, 0x5a]); head.setUint32(0x3c, 0x40, true); file.set([0x50, 0x45, 0, 0], 0x40);
  head.setUint16(0x44, 0x8664, true); head.setUint16(0x46, 1, true); head.setUint16(0x54, 240, true); head.setUint16(0x56, 0x2022, true);
  const more = 0x58;
  head.setUint16(more, 0x20b, true); head.setUint32(more + 4, 0x1000, true); head.setUint32(more + 16, base, true); head.setUint32(more + 20, base, true);
  head.setBigUint64(more + 24, 0x180000000n, true); head.setUint32(more + 32, 0x1000, true); head.setUint32(more + 36, 0x200, true); head.setUint16(more + 40, 6, true); head.setUint16(more + 48, 6, true);
  head.setUint32(more + 56, 0x2000, true); head.setUint32(more + 60, 0x200, true); head.setUint16(more + 68, 2, true);
  head.setBigUint64(more + 72, 0x100000n, true); head.setBigUint64(more + 80, 0x1000n, true); head.setBigUint64(more + 88, 0x100000n, true); head.setBigUint64(more + 96, 0x1000n, true);
  head.setUint32(more + 108, 16, true); head.setUint32(more + 112, base + 0x200, true); head.setUint32(more + 116, 0x200, true);
  const section = more + 240;
  file.set(utf8.encode(".text"), section); head.setUint32(section + 8, 0x1000, true); head.setUint32(section + 12, base, true); head.setUint32(section + 16, 0x1000, true); head.setUint32(section + 20, 0x200, true); head.setUint32(section + 36, 0xe0000060, true);
  file.set(image, 0x200);
  return file;
}
