const TOKEN = /\/\*[\s\S]*?\*\/|--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|0[xX][0-9a-fA-F_.]+(?:[pP][+-]?\d+)?|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\s+|\.\.\.|(?:\.\.|\/\/|<<|>>|[-+*/%^&|])=(?!=)|::|\/\/|<<|>>|[=~<>!]=|\.\.|\?\.|\?\[|[\s\S]/g;
const KEYWORDS = new Set("and break do else elseif end false for function goto if in local nil not or repeat return then true until while".split(" "));
const isName = (t) => /^[A-Za-z_]\w*$/.test(t) && !KEYWORDS.has(t);
const isBlank = (t) => /^\s+$/.test(t) || t.startsWith("--");
const endsOperand = (t) => isName(t) || /^(?:["'`\d]|\.\d|\[=*\[)/.test(t) || [")", "]", "}", "end", "nil", "true", "false", "..."].includes(t);

export function joaat(text) {
  let hash = 0;
  for (const c of text.toLowerCase()) {
    hash = (hash + c.charCodeAt(0)) >>> 0;
    hash = (hash + (hash << 10)) >>> 0;
    hash = (hash ^ (hash >>> 6)) >>> 0;
  }
  hash = (hash + (hash << 3)) >>> 0;
  hash = (hash ^ (hash >>> 11)) >>> 0;
  return (hash + (hash << 15)) >>> 0;
}

const quote = (text) => '"' + text.replace(/\\`/g, "`").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
function backtick(token) {
  const body = token.slice(1, -1);
  if (!/(^|[^\\])\{/.test(body)) return /^\w+$/.test(body) ? String(joaat(body) | 0) : quote(body);
  const parts = body.split(/\{((?:[^{}]|\{[^{}]*\})*)\}/);
  return "(" + parts.map((p, i) => (i % 2 ? `tostring(${p})` : quote(p))).join(" .. ") + ")";
}

const BINARY = new Set(["+", "-", "*", "/", "%", "^", "..", "//", "<<", ">>", "&", "|", "~", "==", "~=", "!=", "<=", ">=", "<", ">", "and", "or"]);
const BEFORE_VALUE = new Set([...BINARY, "=", "(", ",", "{", "[", "return", "not", "#", "?["]);
function plainConditions(t) {
  if (!t.includes("if")) return t;
  const next = (i) => { do i++; while (i < t.length && isBlank(t[i])); return i; };
  const back = (i) => { do i--; while (i >= 0 && isBlank(t[i])); return i; };
  const isValue = (i) => { const before = t[back(i)] ?? ""; return BEFORE_VALUE.has(before) || /^(?:\.\.|\/\/|<<|>>|[-+*/%^&|])=$/.test(before); };
  const edits = [];
  const bracket = (i) => {
    let depth = 0;
    for (let j = i; j < t.length; j++) {
      if (["(", "[", "{", "?["].includes(t[j])) depth++;
      else if ([")", "]", "}"].includes(t[j]) && --depth === 0) return j;
      else if (t[j] === "if" && isValue(j)) j = condition(j);
    }
    throw new Error("open bracket");
  };
  const body = (i) => {
    let depth = 0;
    for (let j = i; j < t.length; j++) {
      if (t[j] === "if" && isValue(j)) j = condition(j);
      else if (["function", "if", "do", "repeat"].includes(t[j])) depth++;
      else if ((t[j] === "end" || t[j] === "until") && --depth === 0) return j;
    }
    throw new Error("open function");
  };
  const value = (i) => {
    for (;;) {
      while (["-", "not", "#", "~"].includes(t[i])) i = next(i);
      let end = t[i] === "if" ? condition(i) : t[i] === "function" ? body(i) : ["(", "{"].includes(t[i]) ? bracket(i) : i;
      for (let at = next(end); at < t.length; at = next(end)) {
        if (["(", "{", "[", "?["].includes(t[at])) end = bracket(at);
        else if (t[at] === "." || t[at] === "?." || t[at] === ":") end = next(at);
        else if (/^(?:["'`]|\[=*\[)/.test(t[at]) && t[at].length > 1) end = at;
        else break;
      }
      const operator = next(end);
      if (!BINARY.has(t[operator])) return end;
      i = next(operator);
    }
  };
  const condition = (start) => {
    const mine = [[start, "(function(...) if"]];
    let i = start;
    for (;;) {
      const then = next(value(next(i)));
      if (t[then] !== "then") throw new Error("not a condition");
      mine.push([then, "then return"]);
      const branch = next(value(next(then)));
      if (t[branch] === "elseif") { i = branch; continue; }
      if (t[branch] !== "else") throw new Error("not a condition");
      mine.push([branch, "else return"]);
      const end = value(next(branch));
      const varied = t.slice(start, end + 1).includes("...");
      if (!varied) mine[0][1] = "(function() if";
      edits.push(...mine, [end, varied ? " end end)(...)" : " end end)()", true]);
      return end;
    }
  };
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "if" || !isValue(i)) continue;
    const kept = edits.length;
    try { i = condition(i); } catch { edits.length = kept; }
  }
  if (!edits.length) return t;
  const out = [...t];
  for (const [i, text, after] of edits) out[i] = after ? out[i] + text : text;
  return out.join("").match(TOKEN) ?? [];
}

function plainToken(token) {
  if (/^\d.*_/.test(token) || /^0b/i.test(token)) {
    const plain = token.replace(/_/g, "");
    return /^0b/i.test(plain) ? String(parseInt(plain.slice(2), 2) || 0) : plain;
  }
  if ((token[0] === '"' || token[0] === "'") && token.length > 1 && token.includes("\\")) return token.replace(/\\([\s\S])/g, (all, c) => (/[abfnrtvxzu\d\\"'\r\n]/.test(c) ? all : c));
  if (token === "!=") return "~=";
  if (token === "?.") return ".";
  return token === "?[" ? "[" : token;
}

const GARRY = /\bhook\.Add\b|\bconcommand\.|\bAddNetworkString\b|\bRunString\b|\bCompileString\b|\bAddCSLuaFile\b|\btimer\.(?:Simple|Create)\b|\bhttp\.(?:Fetch|Post)\b|\bnet\.Receive\b|\butil\.(?:TableToJSON|JSONToTable)\b|\bfile\.CreateDir\b/;
const GARRY_PART = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\/|&&|\|\||!=|!/g;
const garry = (source) => source.replace(GARRY_PART, (part) => (part === "&&" ? " and " : part === "||" ? " or " : part === "!=" ? "~=" : part === "!" ? " not " : part.startsWith("//") ? "" : part));

export function toPlainLua(given) {
  if (given.startsWith("\x1bLua")) return given;
  const source = GARRY.test(given) ? garry(given) : given;
  const words = source.replace(/^\uFEFF/, "").replace(/^#[^\n]*/, "").match(TOKEN) ?? [];
  const plain = words.map(plainToken);
  const t = plainConditions(plain);
  const next = (i) => { do i++; while (i < t.length && isBlank(t[i])); return i; };
  const back = (i) => { do i--; while (i >= 0 && isBlank(t[i])); return i; };
  const open = { "(": ")", "[": "]", "{": "}", "?[": "]" };
  const arrow = (i) => (t[i] === "->" ? next(i) : t[i] === "-" && t[i + 1] === ">" ? next(i + 1) : -1);
  const closes = (i) => {
    let depth = 0;
    for (let j = i; j < t.length; j++) {
      const x = t[j];
      if (x === "-" && t[j + 1] === ">") { j++; continue; }
      if (["(", "{", "[", "<", "?["].includes(x)) depth++;
      else if ([")", "}", "]", ">", ">="].includes(x)) depth--;
      else if (x === ">>") depth -= 2;
      if (depth <= 0) return j;
    }
    return t.length - 1;
  };
  const typeStop = (i, pack = false) => {
    let at = i, last = i;
    const after = (j) => { last = j + 1; return next(j); };
    while (isBlank(t[at] ?? "x")) at = next(at);
    if (t[at] === "|" || t[at] === "&") at = next(at);
    for (;;) {
      if (t[at] === "...") { at = after(at); if (!isName(t[at] ?? "") && !["(", "{"].includes(t[at]) && !["nil", "true", "false"].includes(t[at])) return last; }
      if (t[at] === "<") at = after(closes(at));
      if (t[at] === "(") {
        at = after(closes(at));
        const to = arrow(at);
        if (to >= 0) return typeStop(to, true);
      } else if (t[at] === "{") at = after(closes(at));
      else if (isName(t[at] ?? "") || ["nil", "true", "false"].includes(t[at]) || /^["']/.test(t[at] ?? "")) {
        const word = t[at];
        at = after(at);
        while (t[at] === "." && isName(t[next(at)] ?? "")) at = after(next(at));
        if (word === "typeof" && t[at] === "(") at = after(closes(at));
        else if (t[at] === "<") at = after(closes(at));
        else if (t[at] === "...") at = after(at);
      } else return last;
      while (t[at] === "?") at = after(at);
      if (t[at] !== "|" && t[at] !== "&") return last;
      at = next(at);
    }
  };
  const erase = (from, to) => { for (let i = from; i < to; i++) if (!t[i].includes("\n")) t[i] = ""; else t[i] = t[i].replace(/[^\n]/g, ""); };

  const blocks = [];
  let changed = t !== plain || plain.some((token, i) => token !== words[i]);
  for (let i = 0; i < t.length; i++) {
    const token = t[i];
    if (!token || isBlank(token)) continue;
    if (token.startsWith("/*")) { t[i] = token.replace(/[^\n]/g, " "); changed = true; continue; }
    if (token[0] === "`" && token.length > 1) { t[i] = backtick(token); changed = true; continue; }
    if (token === "local" && isName(t[next(i)] ?? "")) {
      let at = next(i);
      for (;;) {
        let after = next(at);
        if (t[after] === "<" && t[next(next(after))] === ">") { const close = next(next(after)); erase(after, close + 1); after = next(close); changed = true; }
        if (t[after] === ":" && t[after + 1] !== ":") { const stop = typeStop(after + 1); erase(after, stop); after = stop < t.length && isBlank(t[stop] || " ") ? next(stop) : stop; if (t[after] === "=") erase(stop, after); changed = true; }
        if (t[after] !== "," || !isName(t[next(after)] ?? "")) break;
        at = next(after);
      }
      continue;
    }
    if (token === "@" && isName(t[i + 1] ?? "") || token === "@" && t[i + 1] === "[") { erase(i, (t[i + 1] === "[" ? closes(i + 1) : i + 1) + 1); changed = true; continue; }
    if (token === "type" || (token === "export" && t[next(i)] === "type")) {
      const word = token === "type" ? i : next(i), name = next(word), beside = !t.slice(word + 1, name).some((x) => x.includes("\n"));
      if (beside && t[name] === "function" && isName(t[next(name)] ?? "")) { erase(i, name); t[i] = "local "; changed = true; continue; }
      if (beside && isName(t[name] ?? "")) {
        let at = next(name);
        if (t[at] === "<") at = next(closes(at));
        if (t[at] === "=") { const stop = typeStop(next(at)); erase(i, stop); t[i] = ";"; changed = true; i = stop - 1; continue; }
      }
    }
    if (token === "::" && endsOperand(t[back(i)] ?? ";") && !(isName(t[next(i)] ?? "") && t[next(next(i))] === "::")) { const stop = typeStop(i + 1); erase(i, stop); changed = true; i = stop - 1; continue; }
    if (token === "function") {
      blocks.push({ kind: "function" });
      let at = next(i);
      while (at < t.length && t[at] !== "(" && t[at] !== "<") at = next(at);
      if (t[at] === "<") { const close = closes(at); erase(at, close + 1); at = next(close); changed = true; }
      let depth = 0;
      for (let j = at; j < t.length; j++) {
        if (t[j] === "(") depth++;
        if (t[j] === ")" && --depth === 0) {
          const after = next(j);
          if (t[after] === ":" && !t.slice(j + 1, after).some((x) => x.includes("\n"))) { erase(after, typeStop(after + 1, true)); changed = true; }
          break;
        }
        if (t[j] === ":" && depth === 1) { const stop = typeStop(j + 1); erase(j, stop); changed = true; j = stop - 1; }
      }
      continue;
    }
    if (token === "for" || token === "while") {
      blocks.push({ kind: "loop", waiting: true });
      for (let at = next(i); token === "for" && isName(t[at] ?? "");) {
        let after = next(at);
        if (t[after] === ":") { const stop = typeStop(after + 1); erase(after, stop); changed = true; after = next(stop - 1); }
        if (t[after] !== ",") break;
        at = next(after);
      }
      continue;
    }
    if (token === "in" && blocks.at(-1)?.waiting) {
      let depth = 0;
      for (let j = i + 1; j < t.length; j++) {
        if (t[j] === "function") depth++;
        if (t[j] === "end") depth--;
        if (t[j] === "do" && depth <= 0) { t[i] = "in __iter("; t[j] = ") do"; blocks.at(-1).body = j; blocks.at(-1).waiting = false; i = j; break; }
      }
      continue;
    }
    if (token === "do") {
      const top = blocks.at(-1);
      if (top?.waiting) { top.waiting = false; top.body = i; } else blocks.push({ kind: "do" });
      continue;
    }
    if (token === "if") { blocks.push({ kind: "if" }); continue; }
    if (token === "repeat") { blocks.push({ kind: "loop", body: i }); continue; }
    if (token === "end" || token === "until") {
      const block = blocks.pop();
      if (block?.label) { t[block.body] += " do "; t[i] = ` end ::${block.label}:: ${t[i]}`; }
      continue;
    }
    if (token === "continue") {
      const after = t[next(i)] ?? "end";
      const before = t[back(i)] ?? ";";
      if ([".", ":", "=", ",", "(", "local", "function", "goto", "::"].includes(before) || ["=", ".", ",", "(", "[", ":", "::"].includes(after)) continue;
      const loop = blocks.findLast((b) => b.kind === "loop");
      if (!loop) continue;
      loop.label ??= `__continue${i}`;
      t[i] = `goto ${loop.label}`;
      changed = true;
      continue;
    }
    if (/^(?:\.\.|\/\/|<<|>>|[-+*/%^&|])=$/.test(token)) {
      let start = back(i);
      for (;;) {
        if (t[start] === "]" || t[start] === ")") {
          let depth = 0;
          for (; start >= 0; start--) { if (t[start] === "]" || t[start] === ")") depth++; if ((t[start] === "[" || t[start] === "(") && --depth === 0) break; }
          start = back(start);
          continue;
        }
        const before = back(start);
        if (t[before] === "." || t[before] === ":") { start = back(before); continue; }
        break;
      }
      const target = t.slice(start, i).join("");
      let depth = 0, functions = 0, previous = null, end = next(i);
      for (let j = next(i); j < t.length; j = next(j)) {
        const x = t[j];
        if (functions === 0 && depth === 0 && previous !== null) {
          if ([";", ",", ")", "}", "]"].includes(x)) break;
          if (endsOperand(previous) && (isName(x) || (KEYWORDS.has(x) && x !== "and" && x !== "or") || /^::/.test(x))) break;
        }
        if (open[x]) depth++;
        if ([")", "]", "}"].includes(x)) depth--;
        if (x === "function") functions++;
        else if (functions && (x === "if" || x === "do" || x === "repeat")) functions++;
        else if (functions && (x === "end" || x === "until")) functions--;
        previous = x;
        end = j;
      }
      t[i] = `= ${target} ${token.slice(0, -1)} (`;
      t[end] += ")";
      changed = true;
    }
  }
  return changed || t.some((x) => x.startsWith("in __iter(")) ? t.join("") : source;
}
