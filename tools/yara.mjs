const WORD = /[A-Za-z_]\w*/y;

export class UnsupportedRule extends Error {}
const unsupported = (what) => { throw new UnsupportedRule(what); };

function tokenize(source) {
  const tokens = [];
  let at = 0;
  const push = (type, value) => tokens.push({ type, value, at });
  const patterns = [
    ["space", /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\//y],
    ["size", /\d+(?:KB|MB)/y],
    ["hexNumber", /0x[0-9a-fA-F]+/y],
    ["number", /\d+(?:\.\d+)?/y],
    ["string", /"(?:\\.|[^"\\\n])*"/y],
    ["variable", /[$#@!][\w]*\*?/y],
    ["word", WORD],
    ["symbol", /\.\.|==|!=|<=|>=|<<|>>|[-+*\\%&|^~<>=(){}[\],.:/]/y],
  ];
  while (at < source.length) {
    let found = false;
    for (const [type, pattern] of patterns) {
      pattern.lastIndex = at;
      const match = pattern.exec(source);
      if (!match) continue;
      if (type !== "space") push(type, match[0]);
      at = pattern.lastIndex;
      found = true;
      break;
    }
    if (!found) unsupported(`character ${source[at]}`);
  }
  return tokens;
}

const ESCAPES = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\" };
const toLatin1Bytes = (text) => String.fromCharCode(...new TextEncoder().encode(text));
export const readString = (literal) => literal.slice(1, -1).replace(/\\x([0-9a-fA-F]{2})|\\(.)|([^\\]+)/g, (_, hex, escape, plain) => (hex ? String.fromCharCode(parseInt(hex, 16)) : escape ? ESCAPES[escape] ?? escape : toLatin1Bytes(plain)));

function readHex(body) {
  const text = body.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  let at = 0;
  const skip = () => { while (/\s/.test(text[at] ?? "")) at++; };
  const sequence = (ends) => {
    const nodes = [];
    let bytes = [];
    let masks = [];
    const flush = () => { if (bytes.length) nodes.push({ b: bytes, m: masks }); bytes = []; masks = []; };
    for (skip(); at < text.length && !ends.includes(text[at]); skip()) {
      if (text[at] === "[") {
        const jump = /^\[\s*(\d*)\s*(-?)\s*(\d*)\s*\]/.exec(text.slice(at)) ?? unsupported("jump");
        at += jump[0].length;
        const least = Number(jump[1] || 0);
        flush();
        nodes.push({ j: [least, jump[2] ? (jump[3] ? Number(jump[3]) : 4096) : least] });
      } else if (text[at] === "(") {
        const options = [];
        at++;
        do { options.push(sequence("|)")); } while (text[at++] === "|");
        flush();
        nodes.push({ a: options });
      } else {
        if (text[at] === "~") unsupported("negated byte");
        const pair = text.slice(at, at + 2);
        if (!/^[0-9a-fA-F?]{2}$/.test(pair)) unsupported(`hex ${pair}`);
        bytes.push(parseInt(pair.replaceAll("?", "0"), 16));
        masks.push((pair[0] === "?" ? 0 : 0xf0) | (pair[1] === "?" ? 0 : 0x0f));
        at += 2;
      }
    }
    flush();
    return nodes;
  };
  return sequence("");
}

const FLAG_BITS = { nocase: 1, wide: 2, ascii: 4, fullword: 8 };

function readStrings(section) {
  const strings = [];
  const pattern = /\s*(?:\/\/[^\n]*\s*|\/\*[\s\S]*?\*\/\s*)*(\$\w*)\s*=\s*/y;
  let at = 0;
  let nameless = 0;
  while (true) {
    pattern.lastIndex = at;
    const start = pattern.exec(section);
    if (!start) break;
    at = pattern.lastIndex;
    const id = start[1] === "$" ? `$_${nameless++}` : start[1];
    let entry;
    if (section[at] === '"') {
      const literal = /"(?:\\.|[^"\\\n])*"/y;
      literal.lastIndex = at;
      const match = literal.exec(section) ?? unsupported("text");
      at = literal.lastIndex;
      entry = { id, kind: "text", value: readString(match[0]) };
    } else if (section[at] === "{") {
      const plain = section.slice(at).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (comment) => " ".repeat(comment.length));
      const end = plain.indexOf("}");
      entry = { id, kind: "hex", value: readHex(plain.slice(1, end)) };
      at += end + 1;
    } else {
      const literal = /\/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+)\/([is]*)/y;
      literal.lastIndex = at;
      const match = literal.exec(section) ?? unsupported("expression");
      at = literal.lastIndex;
      entry = { id, kind: "regex", value: match[1], flags: match[2] };
    }
    const tail = /(?:[ \t]+(?:nocase|wide|ascii|fullword|private|xor(?:\([^)]*\))?|base64(?:wide)?(?:\([^)]*\))?)\b)*/y;
    tail.lastIndex = at;
    const modifiers = tail.exec(section)?.[0] ?? "";
    at += modifiers.length;
    if (/xor|base64/.test(modifiers)) entry.missing = true;
    entry.modifiers = Object.entries(FLAG_BITS).reduce((sum, [name, bit]) => sum | (modifiers.includes(name) ? bit : 0), 0);
    if (!(entry.modifiers & 6)) entry.modifiers |= 4;
    strings.push(entry);
  }
  if (section.slice(at).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "").trim()) unsupported(`strings near ${section.slice(at, at + 40)}`);
  return strings;
}

function readCondition(source, strings) {
  const tokens = tokenize(source);
  let at = 0;
  const peek = (value) => tokens[at]?.value === value;
  const take = (value) => (peek(value) ? tokens[at++] : null);
  const need = (value) => take(value) ?? unsupported(`expected ${value} but found ${tokens[at]?.value}`);
  const indexOf = (id) => { const index = strings.findIndex((s) => s.id === id); return index >= 0 ? index : unsupported(`string ${id}`); };

  const group = (word) => {
    if (word.endsWith("*")) return strings.flatMap((s, i) => (s.id.startsWith(word.slice(0, -1)) ? [i] : []));
    return [indexOf(word)];
  };
  const stringSet = () => {
    if (take("them")) return strings.map((_, i) => i);
    need("(");
    const set = [];
    do {
      const token = tokens[at++];
      if (token?.type !== "variable") unsupported("rule set");
      set.push(...group(token.value));
    } while (take(","));
    need(")");
    return set;
  };

  const number = () => {
    let left = term();
    while (peek("+") || peek("-")) { const sign = tokens[at++].value; left = [sign, left, term()]; }
    return left;
  };
  const term = () => {
    const token = tokens[at++];
    if (!token) unsupported("unfinished condition");
    if (token.type === "size") return parseInt(token.value, 10) * (token.value.endsWith("KB") ? 1024 : 1048576);
    if (token.type === "number" || token.type === "hexNumber") return Number(token.value);
    if (token.type === "variable" && token.value[0] === "#") return ["count", indexOf(`$${token.value.slice(1)}`)];
    if (token.type === "variable" && token.value[0] === "@") return ["place", indexOf(`$${token.value.slice(1)}`)];
    if (token.value === "(") { const inner = number(); need(")"); return inner; }
    if (token.value === "filesize") return ["size"];
    const read = /^u?int(8|16|32)(be)?$/.exec(token.value);
    if (read) { need("("); const offset = number(); need(")"); return ["read", Number(read[1]), read[2] ? 1 : 0, offset]; }
    if (token.value === "pe") {
      need(".");
      const property = tokens[at++].value;
      if (["entry_point", "number_of_sections", "number_of_exports", "number_of_imports", "number_of_resources", "timestamp", "characteristics"].includes(property)) return ["pe", property];
      unsupported(`pe.${property}`);
    }
    return unsupported(token.value);
  };

  const primary = () => {
    const start = at;
    const token = tokens[at];
    if (!token) unsupported("empty condition");
    if (take("not")) return ["not", primary()];
    if (take("true")) return ["true"];
    if (take("false")) return ["false"];
    if (["any", "all", "none"].includes(token.value) || ((token.type === "number" || token.type === "size") && tokens[at + 1]?.value === "of")) {
      at++;
      need("of");
      const amount = token.type === "number" ? Number(token.value) : token.value;
      const set = stringSet();
      if (peek("in") || peek("at")) unsupported("set at place");
      const wanted = amount === "all" ? set.length : amount === "any" ? 1 : amount === "none" ? 0 : amount;
      return amount === "none" ? ["not", ["of", 1, set]] : ["of", wanted, set];
    }
    if (token.type === "variable" && token.value[0] === "$") {
      at++;
      const index = indexOf(token.value);
      if (take("at")) return ["at", index, number()];
      if (take("in")) { need("("); const from = number(); need(".."); const to = number(); need(")"); return ["in", index, from, to]; }
      return ["has", index];
    }
    if (token.value === "for") return loop();
    if (token.value === "pe") {
      const property = tokens[at + 2]?.value;
      if (property === "exports") { at += 3; need("("); const name = tokens[at++]; if (name.type !== "string") unsupported("exports"); need(")"); return ["exports", readString(name.value)]; }
      if (property === "is_dll") { at += 3; need("("); need(")"); return ["dll"]; }
      if (property === "imphash") { at += 3; need("("); need(")"); need("=="); return ["imphash", readString(tokens[at++].value).toLowerCase()]; }
      if (property === "imports") {
        at += 3; need("(");
        const names = [];
        do { const name = tokens[at++]; if (name.type !== "string") unsupported("imports"); names.push(readString(name.value)); } while (take(","));
        need(")");
        return ["imports", ...names];
      }
    }
    if (token.value === "(") {
      at++;
      try {
        const inner = either();
        if (take(")") && !/^(?:[-+<>]|[<>=!]=)$/.test(tokens[at]?.value ?? "")) return inner;
      } catch (error) { if (!(error instanceof UnsupportedRule)) throw error; }
      at = start;
    }
    const left = number();
    const operator = tokens[at]?.value;
    if (!["==", "!=", "<", ">", "<=", ">="].includes(operator)) unsupported(`operator ${operator}`);
    at++;
    return ["compare", operator, left, number()];
  };

  const loop = () => {
    need("for");
    const amount = tokens[at++].value;
    if (amount !== "any") unsupported("for");
    const variable = tokens[at++].value;
    need("in"); need("(");
    if (Number(tokens[at++].value) !== 0) unsupported("for range");
    need("..");
    need("pe"); need(".");
    const list = tokens[at++].value;
    if (take("-")) at++;
    need(")"); need(":"); need("(");
    if (list === "number_of_sections") {
      const names = [];
      const anyOf = () => {
        do {
          const open = take("(");
          need("pe"); need("."); need("sections"); need("["); need(variable); need("]"); need("."); need("name");
          const operator = tokens[at++].value;
          if (!["contains", "=="].includes(operator)) unsupported(`section ${operator}`);
          names.push([operator === "==" ? 1 : 0, readString(tokens[at++].value)]);
          if (open) need(")");
        } while (take("or"));
      };
      anyOf();
      need(")");
      return ["sectionName", names];
    }
    if (list !== "number_of_signatures") unsupported(`for ${list}`);
    const inner = [];
    for (let depth = 1; at < tokens.length;) {
      if (peek("(")) depth++;
      if (peek(")") && --depth === 0) break;
      inner.push(tokens[at++]);
    }
    need(")");
    const text = inner.map((t) => t.value).join(" ");
    const fields = (name) => [...text.matchAll(new RegExp(`\\. ${name} (?:==|contains) ("(?:\\\\.|[^"\\\\])*")`, "g"))].map((m) => readString(m[1]));
    const certificate = { subjects: fields("subject"), serials: fields("serial").map((s) => s.toLowerCase().replace(/[^0-9a-f]/g, "")), issuers: fields("issuer"), prints: fields("thumbprint") };
    const from = /(\d{9,}) <= pe \. signatures \[ \w+ \] \. not_after/.exec(text);
    if (from) certificate.from = Number(from[1]);
    return ["certificate", certificate];
  };

  const every = () => {
    const list = [primary()];
    while (take("and")) list.push(primary());
    return list.length > 1 ? ["and", ...list] : list[0];
  };
  const either = () => {
    const list = [every()];
    while (take("or")) list.push(every());
    return list.length > 1 ? ["or", ...list] : list[0];
  };
  const result = either();
  if (at < tokens.length) unsupported(`left over ${tokens[at].value}`);
  return result;
}

function splitRules(source) {
  const rules = [];
  const start = /(?:^|\n)\s*((?:private\s+|global\s+)*)rule\s+(\w+)\s*(?::([\w\s]*))?\{/g;
  let match;
  while ((match = start.exec(source))) {
    let at = start.lastIndex;
    let depth = 1;
    while (depth && at < source.length) {
      const c = source[at];
      if (c === '"') { at++; while (at < source.length && source[at] !== '"' && source[at] !== "\n") at += source[at] === "\\" ? 2 : 1; }
      else if (c === "/" && source[at + 1] === "/") { while (at < source.length && source[at] !== "\n") at++; }
      else if (c === "/" && source[at + 1] === "*") at = source.indexOf("*/", at) + 1;
      else if (c === "/" && /=\s*$/.test(source.slice(Math.max(0, at - 6), at))) { at++; let inside = false; while (at < source.length && source[at] !== "\n" && (inside || source[at] !== "/")) { if (source[at] === "\\") at++; else if (source[at] === "[") inside = true; else if (source[at] === "]") inside = false; at++; } }
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      at++;
    }
    rules.push({ name: match[2], hidden: /private/.test(match[1]), body: source.slice(start.lastIndex, at - 1) });
    start.lastIndex = at;
  }
  return rules;
}

export function compileYara(source) {
  const compiled = [];
  const skipped = [];
  for (const { name, body } of splitRules(source.replaceAll("\r", ""))) {
    try {
      const conditionAt = body.search(/(?:^|\n)\s*condition\s*:/);
      if (conditionAt < 0) unsupported("no condition");
      const stringsAt = body.search(/(?:^|\n)\s*strings\s*:/);
      const meta = Object.fromEntries([...body.slice(0, stringsAt < 0 ? conditionAt : stringsAt).matchAll(/^\s*(\w+)\s*=\s*"((?:\\.|[^"\\\n])*)"/gm)].map((m) => [m[1], m[2]]));
      const strings = stringsAt < 0 ? [] : readStrings(body.slice(stringsAt, conditionAt).replace(/^\s*strings\s*:/, ""));
      const condition = readCondition(body.slice(conditionAt).replace(/^\s*condition\s*:/, ""), strings);
      compiled.push({ name, meta, strings, condition });
    } catch (error) {
      if (!(error instanceof UnsupportedRule)) throw error;
      skipped.push({ name, reason: error.message });
    }
  }
  return { compiled, skipped };
}
