const TABLE_BITS = 20;
const QUICK_BITS = 18;
const NOCASE = 1;
const WIDE = 2;
const ASCII = 4;
const FULLWORD = 8;
const MAX_PLACES = 256;
const WINDOW = 512;

const FOLD = Uint8Array.from({ length: 256 }, (_, b) => (b >= 65 && b <= 90 ? b + 32 : b));
const isWordByte = (b) => (b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
const latin1 = new TextDecoder("latin1");
const slot = (gram) => Math.imul(gram, 0x9e3779b1) >>> (32 - TABLE_BITS);

function matchNodes(bytes, nodes, index, at, step) {
  if (index < 0 || index >= nodes.length) return at;
  const node = nodes[index];
  if (node.b) {
    const from = step > 0 ? at : at - node.b.length;
    if (from < 0 || from + node.b.length > bytes.length) return -1;
    for (let i = 0; i < node.b.length; i++) if ((bytes[from + i] & node.m[i]) !== node.b[i]) return -1;
    return matchNodes(bytes, nodes, index + step, step > 0 ? from + node.b.length : from, step);
  }
  if (node.j) {
    for (let size = node.j[0]; size <= node.j[1]; size++) {
      const next = at + size * step;
      if (next < 0 || next > bytes.length) return -1;
      const end = matchNodes(bytes, nodes, index + step, next, step);
      if (end >= 0) return end;
    }
    return -1;
  }
  for (const option of node.a) {
    const middle = matchNodes(bytes, option, step > 0 ? 0 : option.length - 1, at, step);
    if (middle < 0) continue;
    const end = matchNodes(bytes, nodes, index + step, middle, step);
    if (end >= 0) return end;
  }
  return -1;
}

function prepareString([kind, flags, value, extra, atom]) {
  if (kind === 0) {
    const plain = Uint8Array.from(value, (c) => c.charCodeAt(0));
    return { kind, flags, plain, folded: plain.map((b) => FOLD[b]), offset: atom };
  }
  if (kind === 1) return { kind, flags: ASCII, nodes: value, node: extra, offset: atom };
  return { kind, flags, source: value, options: `g${extra.includes("s") ? "s" : ""}${flags & NOCASE || extra.includes("i") ? "i" : ""}`, atom };
}

const atomBytes = (string) => {
  if (string.kind === 0) return string.folded.subarray(string.offset, string.offset + 4);
  if (string.kind === 1) return string.nodes[string.node].b.slice(string.offset, string.offset + 4).map((b) => FOLD[b]);
  return Uint8Array.from(string.atom, (c) => FOLD[c.charCodeAt(0)]);
};

function verify(bytes, string, at, wide) {
  const step = wide ? 2 : 1;
  if (string.kind === 0) {
    const from = at - string.offset * step;
    const size = string.plain.length;
    if (from < 0 || from + size * step > bytes.length + (wide ? 1 : 0)) return -1;
    const wanted = string.flags & NOCASE ? string.folded : string.plain;
    for (let i = 0; i < size; i++) {
      const byte = bytes[from + i * step];
      if ((string.flags & NOCASE ? FOLD[byte] : byte) !== wanted[i]) return -1;
      if (wide && i + 1 < size && bytes[from + i * 2 + 1] !== 0) return -1;
    }
    if (string.flags & FULLWORD) {
      const end = from + size * step;
      if (wide ? from >= 2 && bytes[from - 1] === 0 && isWordByte(bytes[from - 2]) : from >= 1 && isWordByte(bytes[from - 1])) return -1;
      if (wide ? bytes[end + 1] === 0 && isWordByte(bytes[end]) : isWordByte(bytes[end])) return -1;
    }
    return from;
  }
  if (string.kind === 1) {
    if (wide) return -1;
    const from = at - string.offset;
    if (matchNodes(bytes, string.nodes, string.node, from, 1) < 0) return -1;
    return matchNodes(bytes, string.nodes, string.node - 1, from, -1);
  }
  const from = Math.max(0, at - WINDOW * step);
  let text = latin1.decode(bytes.subarray(from, at + WINDOW * step));
  if (wide) text = text.slice((at - from) % 2).replace(/([\s\S])\0/g, "$1");
  string.expression ??= new RegExp(string.source, string.options);
  string.expression.lastIndex = 0;
  const match = string.expression.exec(text);
  return match ? from + match.index * step : -1;
}

export class RuleSet {
  constructor({ strings, rules }) {
    this.strings = strings.map(prepareString);
    this.rules = rules;
    this.table = new Uint8Array(1 << TABLE_BITS);
    this.quick = new Uint32Array(1 << (QUICK_BITS - 5));
    this.byGram = new Map();
    this.owners = this.strings.map(() => []);
    this.standalone = [];
    this.strings.forEach((string, index) => {
      const [a, b, c, d] = atomBytes(string);
      const gram = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
      this.table[slot(gram)] = 1;
      const bit = Math.imul(gram, 0x9e3779b1) >>> (32 - QUICK_BITS);
      this.quick[bit >>> 5] |= 1 << (bit & 31);
      if (!this.byGram.has(gram)) this.byGram.set(gram, []);
      this.byGram.get(gram).push(index);
    });
    rules.forEach((rule, index) => {
      if (!rule.strings.length) this.standalone.push(index);
      for (const string of rule.strings) if (string >= 0) this.owners[string].push(index);
    });
  }

  find(bytes, { flattened = false } = {}) {
    const { table, quick, byGram, strings } = this;
    const places = new Map();
    const test = (gram, end, wide) => {
      const candidates = byGram.get(gram);
      if (!candidates) return;
      const at = wide ? end - 7 : end - 3;
      for (const index of candidates) {
        const string = strings[index];
        if (wide ? !(string.flags & WIDE) : !(string.flags & ASCII) && !flattened) continue;
        const known = places.get(index);
        if (known && known.length >= MAX_PLACES) continue;
        const from = verify(bytes, string, at, wide);
        if (from < 0) continue;
        if (!known) places.set(index, [from]);
        else if (known.at(-1) !== from) known.push(from);
      }
    };
    const { length } = bytes;
    let gram = 0;
    let zeros = 0;
    let wide = 0;
    for (let i = 0; i < length; i++) {
      const byte = FOLD[bytes[i]];
      gram = (gram << 8) | byte;
      const mixed = Math.imul(gram, 0x9e3779b1);
      const bit = mixed >>> (32 - QUICK_BITS);
      if ((quick[bit >>> 5] >>> (bit & 31)) & 1 && table[mixed >>> (32 - TABLE_BITS)] && i >= 3) test(gram >>> 0, i, false);
      if (byte === 0 && (gram & 0xff00ff) === 0 && (gram & 0xff00) !== 0) {
        zeros++;
        wide = (wide << 8) | ((gram >>> 8) & 255);
        if (zeros >= 4 && bytes[i - 7] !== 0) {
          const mixedWide = Math.imul(wide, 0x9e3779b1);
          if (table[mixedWide >>> (32 - TABLE_BITS)] && bytes[i - 4] === 0 && bytes[i - 6] === 0) test(((FOLD[bytes[i - 7]] << 24) | (FOLD[bytes[i - 5]] << 16) | (FOLD[bytes[i - 3]] << 8) | FOLD[bytes[i - 1]]) >>> 0, i, true);
        }
      } else if (byte === 0) { zeros = 0; if ((gram & 0xff00) !== 0) { zeros = 1; wide = (gram >>> 8) & 255; } }
    }
    return places;
  }

  match(places, context) {
    const candidates = new Set(this.standalone);
    for (const index of places.keys()) for (const rule of this.owners[index]) candidates.add(rule);
    const matched = [];
    for (const index of candidates) {
      const rule = this.rules[index];
      if (judge(rule.condition, rule.strings, places, context)) matched.push({ rule, strings: rule.strings.filter((s) => places.has(s)) });
    }
    return matched;
  }

  textOf(index) {
    const string = this.strings[index];
    if (string.kind === 0) return latin1.decode(string.plain);
    return string.kind === 1 ? "code pattern" : string.atom;
  }
}

function judge(node, strings, places, context) {
  const value = (item) => {
    if (typeof item === "number") return item;
    const [name, first, second, third] = item;
    if (name === "size") return context.size;
    if (name === "count") return places.get(strings[first])?.length ?? 0;
    if (name === "place") return places.get(strings[first])?.[0] ?? NaN;
    if (name === "pe") return context.pe?.[first] ?? NaN;
    if (name === "read") {
      const at = value(third);
      const { header } = context;
      const size = first / 8;
      if (!(at >= 0) || at + size > header.length) return NaN;
      let sum = 0;
      for (let i = 0; i < size; i++) sum = sum * 256 + header[second ? at + i : at + size - 1 - i];
      return sum;
    }
    return name === "+" ? value(first) + value(second) : value(first) - value(second);
  };
  const visit = (condition) => {
    const [name, ...args] = condition;
    switch (name) {
      case "and": return args.every(visit);
      case "or": return args.some(visit);
      case "not": return !visit(args[0]);
      case "true": return true;
      case "has": return places.has(strings[args[0]]);
      case "of": {
        let found = 0;
        for (const index of args[1]) if (places.has(strings[index]) && ++found >= args[0]) return true;
        return found >= args[0];
      }
      case "at": return places.get(strings[args[0]])?.includes(value(args[1])) ?? false;
      case "in": {
        const [from, to] = [value(args[1]), value(args[2])];
        return places.get(strings[args[0]])?.some((at) => at >= from && at <= to) ?? false;
      }
      case "compare": {
        const [operator, left, right] = [args[0], value(args[1]), value(args[2])];
        if (Number.isNaN(left) || Number.isNaN(right)) return false;
        return operator === "==" ? left === right : operator === "!=" ? left !== right : operator === "<" ? left < right : operator === ">" ? left > right : operator === "<=" ? left <= right : left >= right;
      }
      case "exports": return context.pe?.exports.includes(args[0]) ?? false;
      case "imphash": return context.pe?.imphash === args[0];
      case "dll": return context.pe?.isDll ?? false;
      case "sectionName": return args[0].some(([exact, text]) => context.pe?.sectionNames.some((s) => (exact ? s === text : s.includes(text))));
      default: return false;
    }
  };
  return visit(node);
}
