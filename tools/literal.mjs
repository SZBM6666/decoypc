export function longestLiteral(source) {
  const runs = [];
  let run = "";
  const end = () => { runs.push(run); run = ""; };
  for (let i = 0, depth = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") {
      const next = source[++i];
      if (/[^\w]/.test(next) && !depth) run += next; else end();
      if (next === "x") i += 2;
    } else if (c === "[") { end(); while (source[i] !== "]") i += source[i] === "\\" ? 2 : 1; }
    else if (c === "(") { depth++; end(); }
    else if (c === ")") { depth--; end(); }
    else if (c === "|" && !depth) return null;
    else if ("?*{".includes(c)) { run = run.slice(0, -1); end(); if (c === "{") i = source.indexOf("}", i); }
    else if ("+.^$|".includes(c)) end();
    else if (!depth) run += c;
  }
  end();
  return runs.sort((a, b) => b.length - a.length)[0] ?? null;
}
