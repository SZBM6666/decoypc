const LINE = "\\n\\r\\u0085\\u2028\\u2029", BREAK = `(?:\\r\\n|[\\n\\v\\f\\r\\u0085\\u2028\\u2029])`;
const NAMED = new Map(Object.entries({
  Lower: "a-z", Upper: "A-Z", ASCII: "\\x00-\\x7f", Alpha: "a-zA-Z", Digit: "0-9", Alnum: "a-zA-Z0-9", Punct: "!-\\/:-@\\[-`\\{-~", Graph: "!-~", Print: " -~", Blank: " \\t", Cntrl: "\\x00-\\x1f\\x7f", XDigit: "0-9a-fA-F", Space: " \\t\\n\\v\\f\\r",
  javaLowerCase: "\\p{Ll}", javaUpperCase: "\\p{Lu}", javaWhitespace: "\\s", javaMirrored: "()<>\\[\\]\\{\\}", javaLetter: "\\p{L}", javaDigit: "\\p{Nd}", javaLetterOrDigit: "\\p{L}\\p{Nd}", javaAlphabetic: "\\p{Alphabetic}", javaJavaIdentifierStart: "\\p{L}\\p{Nl}\\p{Sc}\\p{Pc}", javaJavaIdentifierPart: "\\p{L}\\p{Nl}\\p{Sc}\\p{Pc}\\p{Nd}\\p{Mn}\\p{Mc}", javaIdentifierIgnorable: "\\x00-\\x08\\p{Cf}",
  IsAlphabetic: "\\p{Alphabetic}", IsDigit: "\\p{Nd}", IsLetter: "\\p{L}", IsPunctuation: "\\p{P}", IsWhite_Space: "\\p{White_Space}", IsUppercase: "\\p{Uppercase}", IsLowercase: "\\p{Lowercase}", IsIdeographic: "\\p{Ideographic}", InGreek: "\\u0370-\\u03ff", InCyrillic: "\\u0400-\\u04ff", InBasicLatin: "\\x00-\\x7f", InBASIC_LATIN: "\\x00-\\x7f", InCombiningDiacriticalMarks: "\\u0300-\\u036f", InCombining_Diacritical_Marks: "\\u0300-\\u036f", L1: "\\x00-\\xff", all: "\\s\\S",
}));
const SETS = new Map(Object.entries({ d: "0-9", w: "a-zA-Z0-9_", s: " \\t\\n\\v\\f\\r", h: " \\t\\xa0\\u1680\\u180e\\u2000-\\u200a\\u202f\\u205f\\u3000", v: "\\n\\v\\f\\r\\u0085\\u2028\\u2029" }));
const KEPT = new Map([["t", "\\t"], ["n", "\\n"], ["r", "\\r"], ["f", "\\f"], ["a", "\\x07"], ["e", "\\x1b"]]);
const INDEXES = /^[\^$\\.*+?()[\]{}|/]$/;

const point = (code) => `\\u{${code.toString(16)}}`;
const quoted = (one) => (INDEXES.test(one) ? `\\${one}` : one);
const inClass = (one) => (/^[\^$\\.*+?()[\]{}|/\-&!#%,:;<=>@`~]$/.test(one) ? point(one.codePointAt(0)) : one);

function property(text, start) {
  if (text[start] !== "{") return [text[start], start + 1];
  const end = text.indexOf("}", start);
  return end < 0 ? null : [text.slice(start + 1, end), end + 1];
}
function propertySet(name) {
  if (NAMED.has(name)) return NAMED.get(name);
  const pair = /^(?:sc|script)=(.+)$/i.exec(name), general = /^(?:gc|general_category)=(.+)$/i.exec(name);
  for (const one of pair ? [`Script=${pair[1]}`] : [general?.[1] ?? name, name.replace(/^Is/, ""), `Script=${name.replace(/^Is/, "")}`]) try { new RegExp(`\\p{${one}}`, "u"); return `\\p{${one}}`; } catch {}
  return null;
}

export function translate(source, flags = 0) {
  let at = 0, sets = false;
  const chars = Array.from(source);
  const fail = () => { throw new SyntaxError(source); };
  const rest = (count) => chars.slice(at, at + count).join("");
  const escape = (within) => {
    const one = chars[at++];
    if (one === undefined) fail();
    if (SETS.has(one)) return { set: SETS.get(one) };
    if (SETS.has(one.toLowerCase()) && /[DWSHV]/.test(one)) return { set: SETS.get(one.toLowerCase()), not: true };
    if (KEPT.has(one)) return { text: KEPT.get(one), char: true };
    if (one === "p" || one === "P") { const found = property(source_(), 0); if (!found) fail(); at += Array.from(source_().slice(0, found[1])).length; const negative = found[0][0] === "^", set = propertySet(negative ? found[0].slice(1) : found[0]); if (set === null) fail(); return { set, not: (one === "P") !== negative }; }
    if (one === "x") { if (chars[at] === "{") { const end = chars.indexOf("}", at), code = parseInt(chars.slice(at + 1, end).join(""), 16); at = end + 1; return { text: point(code), char: true }; } const code = parseInt(rest(2), 16); at += 2; return { text: point(code), char: true }; }
    if (one === "u") { const code = parseInt(rest(4), 16); at += 4; return { text: point(code), char: true }; }
    if (one === "0") { let digits = ""; while (digits.length < 3 && /[0-7]/.test(chars[at] ?? "") && parseInt(digits + chars[at], 8) < 256) digits += chars[at++]; return { text: point(parseInt(digits || "0", 8)), char: true }; }
    if (one === "c") return { text: point((chars[at++] ?? "@").charCodeAt(0) ^ 64), char: true };
    if (!within) {
      if (/[1-9]/.test(one)) return { text: `(?:\\${one})` };
      if (one === "b" && rest(3) === "{g}") { at += 3; return { text: "" }; }
      if (one === "b" || one === "B") return { text: `\\${one}` };
      if (one === "A") return { text: "(?<![\\s\\S])" };
      if (one === "z") return { text: "(?![\\s\\S])" };
      if (one === "Z") return { text: `(?=(?:\\r\\n|[${LINE}])?(?![\\s\\S]))` };
      if (one === "G") return { text: "" };
      if (one === "R") return { text: BREAK };
      if (one === "X") return { text: "(?:\\P{M}\\p{M}*)" };
      if (one === "k") { const name = property(source_().replace("<", "{").replace(">", "}"), 0); if (!name) fail(); at += name[1]; return { text: `\\k<${name[0]}>` }; }
    }
    if (/[a-zA-Z]/.test(one)) fail();
    return { text: within ? inClass(one) : quoted(one), char: true };
  };
  const source_ = () => chars.slice(at, at + 80).join("");
  const literal = (within) => { let out = ""; at++; while (at < chars.length && !(chars[at] === "\\" && chars[at + 1] === "E")) { out += within ? inClass(chars[at]) : quoted(chars[at]); at++; } at += 2; return out; };
  const group = () => {
    let negative = false;
    if (chars[at] === "^") { negative = true; at++; }
    const sides = [];
    let parts = [], first = true;
    for (;; first = false) {
      const one = chars[at];
      if (one === undefined) fail();
      if (one === "]" && !(first && !parts.length)) { at++; break; }
      if (one === "[") { at++; sets = true; parts.push(group()); continue; }
      if (one === "&" && chars[at + 1] === "&") { at += 2; sets = true; sides.push(parts); parts = []; continue; }
      at++;
      if (one === "\\") {
        if (chars[at] === "Q") { parts.push(literal(true)); continue; }
        const found = escape(true);
        if (!found.set) parts.push(found.text);
        else if (!found.not) parts.push(found.set);
        else { if (/^\\p\{[^}]*\}$/.test(found.set)) parts.push(`\\P${found.set.slice(2)}`); else { sets = true; parts.push(`[^${found.set}]`); } }
        continue;
      }
      if (flags & 4 && /\s/.test(one)) continue;
      const range = one === "-" && parts.length && chars[at] !== "]" && chars[at] !== "[" && chars[at] !== undefined;
      parts.push(range ? "-" : inClass(one));
    }
    sides.push(parts);
    const texts = sides.map((side) => side.join(""));
    if (texts.length === 1) return `[${negative ? "^" : ""}${texts[0]}]`;
    return `[${negative ? "^" : ""}${texts.filter(Boolean).map((text) => (/^\[[^[\]]*\]$/.test(text) ? text : `[${text}]`)).join("&&")}]`;
  };
  const sequence = () => {
    let out = "", closing = "";
    for (;;) {
      const one = chars[at];
      if (one === undefined || one === ")") return out + closing;
      at++;
      if (flags & 4) { if (/\s/.test(one)) continue; if (one === "#") { while (at < chars.length && chars[at] !== "\n") at++; continue; } }
      if (one === "\\") { if (chars[at] === "Q") { out += literal(false); continue; } const found = escape(false); out += found.set ? `[${found.not ? "^" : ""}${found.set}]` : found.text; continue; }
      if (one === "[") { out += group(); continue; }
      if (one === "(") {
        const mark = /^\?(?:(<?[=!]|:|>|<[a-zA-Z][a-zA-Z0-9]*>)|([a-zA-Z]*)(?:-([a-zA-Z]*))?([:)]))/.exec(source_());
        if (source_()[0] === "?" && !mark) fail();
        if (mark?.[4] !== undefined) {
          at += mark[0].length;
          const on = [...mark[2]].filter((x) => "ims".includes(x)).join(""), off = [...(mark[3] ?? "")].filter((x) => "ims".includes(x)).join(""), change = on || off ? `(?${on}${off ? `-${off}` : ""}:` : "(?:";
          const outer = flags;
          if (mark[2].includes("x")) flags |= 4;
          if (mark[2].includes("m")) flags |= 8;
          if (mark[3]?.includes("m")) flags &= ~8;
          if (mark[4] === ")") { out += change; closing += ")"; continue; }
          out += change + sequence();
          flags = outer;
        } else { if (mark) at += mark[0].length; out += (mark ? `(?${mark[1] === ">" ? ":" : mark[1]}` : "(") + sequence(); }
        if (chars[at++] !== ")") fail();
        out += ")";
        continue;
      }
      if (one === "|") { if (closing) { out += "|"; continue; } out += "|"; continue; }
      if (one === "$") { out += flags & 8 ? "$" : `(?=(?:\\r\\n|[${LINE}])?(?![\\s\\S]))`; continue; }
      if (one === "^" || one === ".") { out += one; continue; }
      if (one === "*" || one === "+" || one === "?") { if (!out && !closing) fail(); out += one; if (chars[at] === "+") at++; else if (chars[at] === "?") { out += "?"; at++; } continue; }
      if (one === "{") { const counts = /^\d+(?:,\d*)?\}/.exec(source_()); if (!counts) fail(); at += counts[0].length; out += `{${counts[0]}`; if (chars[at] === "+") at++; else if (chars[at] === "?") { out += "?"; at++; } continue; }
      out += quoted(one);
    }
  };
  if (flags & 16) return { text: chars.map(quoted).join(""), sets: false };
  const text = sequence();
  if (at < chars.length) fail();
  return { text, sets, flags };
}

const known = new Map();
export function javaRegex(source, flags = 0, extra = "") {
  const id = `${flags}/${extra}/${source}`;
  let found = known.get(id);
  if (!found) {
    const made = translate(source, flags), mode = `${flags & 2 ? "i" : ""}${flags & 8 ? "m" : ""}${flags & 32 ? "s" : ""}${made.sets ? "v" : "u"}${extra}`;
    found = new RegExp(made.text, mode);
    if (known.size > 500) known.clear();
    known.set(id, found);
  }
  found.lastIndex = 0;
  return found;
}
