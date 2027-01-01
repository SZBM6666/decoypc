import { numberText as plainNumber } from "./powershell-values.js";

const pieces = (format) => { const out = [""]; for (const one of format.match(/"[^"]*"?|'[^']*'?|\\[^]|[^"'\\]/g) ?? []) if (one === ";") out.push(""); else out[out.length - 1] += one; return out; };
const grouped = (text) => text.replace(/\B(?=(?:\d{3})+(?!\d))/g, ",");
const flat = (v, digits) => { if (typeof v === "bigint") return digits ? `${v}.${"0".repeat(digits)}` : String(v); const text = v.toFixed(Math.min(100, digits)); return /e/.test(text) ? BigInt(v).toString() : text; };
function customNumber(value, format) {
  const parts = pieces(format), below = value < 0; let part = parts[0], sign = below ? "-" : "";
  if (below && parts[1]) { part = parts[1]; sign = ""; } else if (Number(value) === 0 && parts[2] !== undefined) part = parts[2];
  const tokens = part.match(/"[^"]*"?|'[^']*'?|\\[^]|E[+-]?0+|e[+-]?0+|[^"'\\]/g) ?? [], isPlace = (one) => one === "0" || one === "#", isPower = (one) => /^e[+-]?0+$/i.test(one);
  const dot = tokens.indexOf("."), front = tokens.slice(0, dot < 0 ? undefined : dot).filter(isPlace), back = dot < 0 ? [] : tokens.slice(dot).filter(isPlace), lastFront = tokens.reduce((last, one, i) => (isPlace(one) && (dot < 0 || i < dot) ? i : last), -1);
  if (!front.length && !back.length) return sign + tokens.map((one) => (/^["']/.test(one) ? one.slice(1).replace(/["']$/, "") : one[0] === "\\" ? one[1] : one)).join("");
  let scale = tokens.filter((one) => one === "%").length * 2 + tokens.filter((one) => one === "‰").length * 3;
  for (let i = lastFront + 1; tokens[i] === ","; i++) scale -= 3;
  const thousands = tokens.slice(0, lastFront).includes(",");
  let size = typeof value === "bigint" ? (value < 0n ? -value : value) : Math.abs(value), power = 0;
  if (tokens.some(isPower)) { const n = Number(size), exponent = n ? Number(n.toExponential(front.length + back.length - 1).split("e")[1]) - front.length + 1 : 0; power = exponent; size = n / 10 ** exponent; } else if (scale) size = Number(size) * 10 ** scale;
  let [whole, rest = ""] = flat(size, back.length).split(".");
  if (sign && !/[1-9]/.test(whole + rest)) sign = "";
  const least = front.includes("0") ? front.length - front.indexOf("0") : 0, keep = back.lastIndexOf("0") + 1;
  while (rest.length > keep && rest.endsWith("0")) rest = rest.slice(0, -1);
  if (whole === "0" && !least) whole = "";
  whole = whole.padStart(least, "0");
  const total = whole.length; let given = 0, seen = 0, out = "";
  const digitAt = (i) => (thousands && i && (total - i) % 3 === 0 ? "," : "") + whole[i];
  tokens.forEach((one, i) => {
    if (isPlace(one) && (dot < 0 || i < dot)) { const until = total - (front.length - 1 - seen); if (seen === 0 && until > 1 || until > given) while (given < until) out += digitAt(given++); seen++; }
    else if (isPlace(one)) { const at = tokens.slice(dot, i).filter(isPlace).length; out += rest[at] ?? ""; }
    else if (one === ".") { if (i === dot && rest) out += "."; }
    else if (one === ",") return;
    else if (isPower(one)) { const least1 = one.replace(/\D/g, "").length; out += `${one[0]}${power < 0 ? "-" : one[1] === "+" ? "+" : ""}${String(Math.abs(power)).padStart(least1, "0")}`; }
    else out += /^["']/.test(one) ? one.slice(1).replace(/["']$/, "") : one[0] === "\\" ? one[1] : one;
  });
  return sign + out;
}
export function numberText(value, format = "") {
  if (!format) return plainNumber(value, format);
  const known = /^([a-z])(\d{0,2})$/i.exec(format), kind = known?.[1].toLowerCase();
  if (!known) return customNumber(value, format);
  if (kind === "e") { const [head, power] = Number(value).toExponential(known[2] ? Number(known[2]) : 6).split("e"); return `${head}${known[1]}${power[0]}${power.slice(1).padStart(3, "0")}`; }
  if (kind === "n" || kind === "f" || kind === "c" || kind === "p") { const text = plainNumber(value, format); return /^-[^1-9]*$/.test(text) ? text.slice(1) : text; }
  return plainNumber(value, format);
}
export { grouped };

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const STANDARD = { d: "M/d/yyyy", D: "dddd, MMMM d, yyyy", t: "h:mm tt", T: "h:mm:ss tt", f: "dddd, MMMM d, yyyy h:mm tt", F: "dddd, MMMM d, yyyy h:mm:ss tt", g: "M/d/yyyy h:mm tt", G: "M/d/yyyy h:mm:ss tt", s: "yyyy'-'MM'-'dd'T'HH':'mm':'ss", u: "yyyy'-'MM'-'dd HH':'mm':'ss'Z'", r: "ddd, dd MMM yyyy HH':'mm':'ss 'GMT'", R: "ddd, dd MMM yyyy HH':'mm':'ss 'GMT'", o: "yyyy'-'MM'-'dd'T'HH':'mm':'ss'.'fffffffK", O: "yyyy'-'MM'-'dd'T'HH':'mm':'ss'.'fffffffK", M: "MMMM d", m: "MMMM d", y: "MMMM yyyy", Y: "MMMM yyyy" };
export function readDate(text, format, style = 0) {
  if (typeof text !== "string" || !format) return null;
  if (style & 1) text = text.trimStart(); if (style & 2) text = text.trimEnd();
  const got = { y: null, M: 1, d: 1, H: 0, m: 0, s: 0, part: 0, shift: null, half: null }; let at = 0;
  const digits = (least, most) => { let end = at; while (end < text.length && end - at < most && text[end] >= "0" && text[end] <= "9") end++; if (end - at < least) return null; const n = Number(text.slice(at, end)); at = end; return n; };
  const word = (list, short) => { const rest = text.slice(at).toLowerCase(), found = list.findIndex((one) => rest.startsWith(short ? one.slice(0, 3) : one)); if (found < 0) return null; at += short ? 3 : list[found].length; return found; };
  for (const one of (STANDARD[format] ?? format).match(/"[^"]*"?|'[^']*'?|\\[^]|%|([dfFghHKmMstyz])\1*|[^]/g) ?? []) {
    const n = one.length; let v = 0;
    if (one === "%") continue;
    switch (/^["'\\]/.test(one) ? "" : one[0]) {
      case "y": v = n <= 2 ? digits(n, 2) : digits(n, n === 3 ? 5 : Math.max(4, n)); if (v !== null) got.y = n <= 2 ? v + (v < 50 ? 2000 : 1900) : v; break;
      case "M": v = n < 3 ? digits(n, 2) : word(MONTHS, n === 3); if (v !== null) got.M = n < 3 ? v : v + 1; break;
      case "d": if (n > 2) v = word(WEEK, n === 3); else { v = digits(n, 2); got.d = v; } break;
      case "H": got.H = v = digits(Math.min(n, 2), 2); break;
      case "h": got.H = v = digits(Math.min(n, 2), 2); got.half ??= ""; break;
      case "m": got.m = v = digits(Math.min(n, 2), 2); break;
      case "s": got.s = v = digits(Math.min(n, 2), 2); break;
      case "f": case "F": { const from = at; v = digits(one[0] === "f" ? n : 0, n); if (v !== null) got.part = Number(text.slice(from, at).padEnd(7, "0")); break; }
      case "t": { const rest = text.slice(at, at + Math.min(n, 2)).toLowerCase(); if (!/^[ap]m?$/.test(rest)) return null; got.half = rest[0]; at += rest.length; break; }
      case "K": case "z": { if (one === "K" && text[at] === "Z") { got.shift = 0; at++; break; } const zone = /^([+-])(\d\d?)(?::?(\d\d))?/.exec(text.slice(at)); if (!zone) { if (one === "K") break; return null; } got.shift = (zone[1] === "-" ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3] ?? 0)); at += zone[0].length; break; }
      default: { const literal = /^["']/.test(one) ? one.slice(1).replace(/["']$/, "") : one[0] === "\\" ? one[1] : one; if (text.startsWith(literal, at)) at += literal.length; else return null; }
    }
    if (v === null) return null;
  }
  if (at !== text.length) return null;
  if (got.half === "p" && got.H < 12) got.H += 12; else if (got.half === "a" && got.H === 12) got.H = 0;
  if (got.M < 1 || got.M > 12 || got.H > 23 || got.m > 59 || got.s > 59 || got.d < 1 || got.d > new Date(Date.UTC(got.y ?? 2000, got.M, 0)).getUTCDate()) return null;
  return got;
}
