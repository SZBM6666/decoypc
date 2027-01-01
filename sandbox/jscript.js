const KNOWN = { _win32: true, _x86: true, _jscript: true, _jscript_version: 5.8, _jscript_build: 16384 };
const TOKEN = /\s*(?:(@[\w$]+)|(0x[\da-f]+|\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|(true|false)\b|(===|!==|==|!=|<=|>=|<<|>>>|>>|&&|\|\||[-+*/%<>&|^!~()]))/iy;
const RANK = { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "===": 6, "!==": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, ">>>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
const WORK = { "||": (a, b) => a || b, "&&": (a, b) => a && b, "|": (a, b) => a | b, "^": (a, b) => a ^ b, "&": (a, b) => a & b, "==": (a, b) => a == b, "!=": (a, b) => a != b, "===": (a, b) => a === b, "!==": (a, b) => a !== b, "<": (a, b) => a < b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, ">=": (a, b) => a >= b, "<<": (a, b) => a << b, ">>": (a, b) => a >> b, ">>>": (a, b) => a >>> b, "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b };
const WINDOWS = /\bWScript\b|\bActiveXObject\b|\bWSH\b|\bScripting\.|\bMSXML2\b/i, ELSEWHERE = /\brequire\s*\(|\bmodule\.exports\b|\bdocument\b|\bwindow\b|\bnavigator\b|^\s*(?:import|export)\s/m;

export const conditionalWords = () => new Map(Object.entries(KNOWN));
export const forWindowsHost = (code) => /@cc_on\b/i.test(code) && (WINDOWS.test(code) || !ELSEWHERE.test(code));

class Reader {
  constructor(text, at, words) { this.text = text; this.at = at; this.words = words; }
  next() { TOKEN.lastIndex = this.at; const m = TOKEN.exec(this.text); if (m) this.end = TOKEN.lastIndex; return m; }
  term(depth) {
    const m = depth > 100 ? null : this.next();
    if (!m) return NaN;
    this.at = this.end;
    if (m[1]) return this.words.get(m[1].slice(1).toLowerCase()) ?? NaN;
    if (m[2]) return Number(m[2]);
    if (m[3]) return m[3].toLowerCase() === "true";
    switch (m[4]) {
      case "!": return !this.term(depth + 1); case "~": return ~this.term(depth + 1); case "-": return -this.term(depth + 1); case "+": return +this.term(depth + 1);
      case "(": { const value = this.value(1, depth + 1), close = this.next(); if (close?.[4] === ")") this.at = this.end; return value; }
      default: return NaN;
    }
  }
  value(least = 1, depth = 0) {
    let left = this.term(depth);
    for (;;) { const m = this.next(), rank = m?.[4] ? RANK[m[4]] : 0; if (!rank || rank < least) return left; this.at = this.end; left = WORK[m[4]](left, this.value(rank + 1, depth + 1)); }
  }
}

export function conditional(code, words = conditionalWords(), started = false) {
  const branches = [], size = code.length, out = [];
  let on = started, at = 0, open = false, before = "";
  const live = () => branches.every((b) => b.live);
  const put = (text) => { if (live()) { out.push(text); if (text.trim()) before = text.trim().at(-1); } else if (text.includes("\n")) out.push("\n"); };
  const closing = (from, end) => { const to = code.indexOf(end, from); return to < 0 ? size : to + end.length; };
  while (at < size) {
    const c = code[at], two = code.slice(at, at + 2);
    if (two === "/*" || two === "//") {
      const word = /^@(\w+)/.exec(code.slice(at + 2, at + 40))?.[1];
      if (word && (on || /^cc_on$/i.test(word))) { at += 2; open = two === "/*"; continue; }
      const end = two === "/*" ? closing(at + 2, "*/") : code.indexOf("\n", at) < 0 ? size : code.indexOf("\n", at);
      put(code.slice(at, end)); at = end; continue;
    }
    if (on && code.startsWith("@*/", at)) { at += 3; open = false; put(" "); continue; }
    if (on && open && two === "*/") { at += 2; open = false; put(" "); continue; }
    if (c === '"' || c === "'" || c === "`") {
      let end = at + 1;
      while (end < size && code[end] !== c && (c === "`" || code[end] !== "\n")) end += code[end] === "\\" ? 2 : 1;
      put(code.slice(at, end + 1)); at = end + 1; continue;
    }
    if (c === "/" && (!before || /[=(,;:!&|?{}[+\-*%~^<>]/.test(before))) {
      let end = at + 1, set = false;
      while (end < size && code[end] !== "\n" && (set || code[end] !== "/")) { if (code[end] === "\\") end++; else if (code[end] === "[") set = true; else if (code[end] === "]") set = false; end++; }
      if (code[end] === "/") { put(code.slice(at, end + 1)); at = end + 1; continue; }
    }
    const word = c === "@" ? /^@([\w$]+)/.exec(code.slice(at, at + 60))?.[1].toLowerCase() : null;
    if (!word) { put(c); at++; continue; }
    if (word === "cc_on") { on = true; at += 6; continue; }
    if (!on) { put(c); at++; continue; }
    at += word.length + 1;
    const reader = new Reader(code, at, words), top = branches.at(-1);
    switch (word) {
      case "if": { const yes = Boolean(reader.term(0)); at = reader.at; branches.push({ live: yes, done: yes }); break; }
      case "elif": { const yes = Boolean(reader.term(0)); at = reader.at; if (top) { top.live = !top.done && yes; top.done ||= yes; } break; }
      case "else": if (top) { top.live = !top.done; top.done = true; } break;
      case "end": branches.pop(); break;
      case "set": { const m = /^\s*@([\w$]+)\s*=/.exec(code.slice(at, at + 200)); if (m) { reader.at = at + m[0].length; const value = reader.term(0); at = reader.at; if (live()) words.set(m[1].toLowerCase(), value); } break; }
      default: put(` ${String(words.get(word) ?? NaN)} `);
    }
  }
  return { code: out.join(""), on };
}

export function readConditional(source, state = {}) {
  if (!state.words && !forWindowsHost(source)) return source;
  const started = Boolean(state.words);
  state.words ??= conditionalWords();
  return conditional(source, state.words, started).code;
}

const CALL_TARGET = /(^|[;{}\n]\s*|\)\s+|\belse\s+)((?:[A-Za-z_$][\w$]*\.)*[A-Za-z_$][\w$]*)\(((?:[^()\n]|\([^()\n]*\))*)\)(\s*)=(?![=>])/g;
export const QUIT = /The script ended itself/;
const PAGE_WORDS = /\brequire\s*\(|\bmodule\.exports\b|\bdocument\s*\.|\bwindow\s*\.|\bnavigator\s*\.|^\s*(?:import|export)\s/m;
export const isWindowsHost = (code) => !PAGE_WORDS.test(code);
export const putCalls = (code) => code.replace(CALL_TARGET, (whole, before, path, inside, space) => { const at = path.lastIndexOf("."); return /^(?:if|while|for|switch|with|return|typeof|function)$/.test(path) ? whole : `${before}__put(${at < 0 ? path : path.slice(0, at)}, ${JSON.stringify(at < 0 ? "Item" : path.slice(at + 1))}, [${inside}]).v${space}=`; });
