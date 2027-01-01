import { readString } from "./yara.mjs";

const NEVER = ["never"];
const IGNORED = ["ignore"];

function readTree(lines) {
  const root = { indent: -1, children: [] };
  const stack = [root];
  for (const line of lines) {
    const match = /^(\s*)- (.*)$/.exec(line);
    if (!match) continue;
    const indent = match[1].length;
    while (stack.at(-1).indent >= indent) stack.pop();
    const node = { indent, text: match[2].trim(), children: [] };
    stack.at(-1).children.push(node);
    stack.push(node);
  }
  return root.children;
}

function splitValue(text) {
  const quoted = /^("(?:\\.|[^"\\])*"|'(?:''|[^'])*')/.exec(text);
  if (quoted) return quoted[1][0] === '"' ? JSON.parse(quoted[1].replace(/\\x([0-9a-fA-F]{2})/g, "\\u00$1")) : quoted[1].slice(1, -1).replaceAll("''", "'");
  return text.replace(/\s+#.*$/, "").trim();
}
const withoutNote = (value) => value.replace(/\s+=\s+.*$/, "").trim();

const apiName = (name) => {
  const plain = withoutNote(name);
  if (plain.includes("::")) return ["member", plain.toLowerCase()];
  const [library, symbol] = plain.includes(".") ? [plain.slice(0, plain.lastIndexOf(".")).toLowerCase(), plain.slice(plain.lastIndexOf(".") + 1)] : ["", plain];
  if (library.includes(".")) return NEVER;
  if (symbol.startsWith("#")) return ["api", `${library}.${symbol}`];
  return ["api", symbol.toLowerCase()];
};

function readNode(node) {
  const match = /^(\d+ or more|count\(.*\)|[\w /&-]+?)\s*:\s*(.*)$/.exec(node.text);
  if (!match) return IGNORED;
  const [, key, rest] = match;
  const children = () => node.children.map(readNode).filter((child) => child !== IGNORED);
  const wanted = /^(\d+) or more$/.exec(key);
  if (wanted) {
    const list = children().filter((child) => child !== NEVER);
    return list.length < Number(wanted[1]) ? NEVER : ["some", Number(wanted[1]), ...list];
  }
  if (["and", "basic block", "function", "instruction", "call", "span of calls", "thread", "process"].includes(key)) {
    const list = children();
    if (!list.length || list.includes(NEVER)) return NEVER;
    return list.length === 1 ? list[0] : ["and", ...list];
  }
  if (key === "or") {
    const list = children().filter((child) => child !== NEVER);
    return list.length ? (list.length === 1 ? list[0] : ["or", ...list]) : NEVER;
  }
  if (key === "not") { const [child] = children(); return !child || child === NEVER ? IGNORED : ["not", child]; }
  if (key === "optional" || key === "description") return IGNORED;
  const value = splitValue(rest);
  if (key === "api") return apiName(value);
  if (key === "import") return apiName(value) === NEVER ? NEVER : ["import", apiName(value)[1]];
  if (key === "export") return ["export", withoutNote(value)];
  if (key === "section") return ["section", withoutNote(value)];
  if (key === "substring") return ["substring", value];
  if (key === "string") {
    const expression = /^\/([\s\S]*)\/(i?)/.exec(value);
    if (!expression) return ["string", value];
    try { new RegExp(expression[1], expression[2]); } catch { return NEVER; }
    return ["regex", expression[1].replace(/^(?:\.\*)+|(?:\.\*)+$/g, ""), expression[2]];
  }
  if (key === "number") { const number = Number(withoutNote(value)); return Number.isSafeInteger(number) && number >= 0 ? ["number", number] : NEVER; }
  if (key === "match") return ["match", withoutNote(value)];
  if (key === "class" || key === "namespace") return [key, withoutNote(value).toLowerCase()];
  if (key === "property/read" || key === "property/write") { const at = value.lastIndexOf("::"); return ["member", `${value.slice(0, at)}::${key.endsWith("read") ? "get" : "set"}_${withoutNote(value.slice(at + 2))}`.toLowerCase()]; }
  if (key === "os") return value === "windows" || value === "any" ? IGNORED : NEVER;
  if (key === "format") return value === "pe" ? ["not", ["managed"]] : value === "dotnet" ? ["managed"] : NEVER;
  if (key === "arch") return ["arch", withoutNote(value) === "amd64" ? 64 : 32];
  const count = /^count\((api|string)\((.*)\)\)$/.exec(key);
  if (count) {
    const amount = /^(\d+)( or more)?$/.exec(value) ?? /^\((\d+), \d+\)$/.exec(value);
    return amount && apiName(count[2]) !== NEVER ? ["times", Number(amount[1]), count[1] === "api" ? apiName(count[2]) : ["string", splitValue(count[2])]] : NEVER;
  }
  if (key === "mnemonic" || key === "characteristic") return ["code", withoutNote(value)];
  return NEVER;
}

export const LOOSE = new Set(["loop", "tight loop", "cmp", "calls to", "add", "sub", "mov", "imul", "call", "movzx", "and", "or", "shl", "shr", "rep movsb"]);

function settleCode(node) {
  const [name, ...rest] = node;
  if (name === "code") return LOOSE.has(rest[0]) ? IGNORED : NEVER;
  if (!["and", "or", "some", "not"].includes(name)) return node;
  const amount = name === "some" ? [rest.shift()] : [];
  const parts = rest.map(settleCode);
  if (name === "not") return parts[0] === IGNORED || parts[0] === NEVER ? IGNORED : ["not", parts[0]];
  if (name === "and") {
    const kept = parts.filter((p) => p !== IGNORED);
    if (kept.includes(NEVER) || !kept.length) return NEVER;
    return kept.length === 1 ? kept[0] : ["and", ...kept];
  }
  if (name === "or" && parts.includes(IGNORED)) return IGNORED;
  const kept = parts.filter((p) => p !== NEVER && p !== IGNORED);
  if (name === "some") return kept.length < amount[0] ? NEVER : ["some", amount[0], ...kept];
  return kept.length ? (kept.length === 1 ? kept[0] : ["or", ...kept]) : NEVER;
}

export function compileCapability(source) {
  const [head, features] = source.replaceAll("\r", "").split(/\n {2}features:\n/);
  if (!features) return null;
  const field = (name) => new RegExp(`^ {4}${name}:\\s*(.+)$`, "m").exec(head)?.[1].replace(/\s+#.*$/, "").replace(/^(["'])(.*)\1$/, "$2");
  const tree = readTree(features.split("\n")).map(readNode).filter((n) => n !== IGNORED);
  const condition = tree.length === 1 ? settleCode(tree[0]) : NEVER;
  return { name: field("name"), namespace: field("namespace") ?? "", library: /^ {4}lib:\s*true/m.test(head), scope: /static:\s*([\w ]+?)\s*(?:#.*)?$/m.exec(head)?.[1] ?? "function", condition: condition === IGNORED ? NEVER : condition };
}
export { NEVER, readString };
