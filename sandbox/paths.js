import { APIS, INVALID_FILE, add, bytesOf, compare, latin, signed, wideOf, untilZero } from "./api.js";

const L = "shlwapi.dll", K = "kernel32.dll", U = "user32.dll", M = "msvcrt.dll", N = "ntdll.dll", C = "crypt32.dll", W = "ws2_32.dll";
const MAX_PATH = 260, BAD_ARGUMENT = 87, STOPPED = 80, RANGE = 34;
const crt = (names, handler) => add(M, names, 0, handler, "c");
const unitOf = (c) => (c.wide ? 2 : 1);
const read = (c, at) => { if (c.wide) return c.text(at, true); const text = latin(untilZero(c.m, at)); c.m.noteText(text); return text; };
const get = (c, i) => { const at = c.n(i); return at ? (at < 0x10000 ? c.s(i) : read(c, at)) : ""; };
const rawText = (text, wide) => { if (!wide) return bytesOf(text); const out = new Uint8Array(text.length * 2); for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); out[i * 2] = code & 255; out[i * 2 + 1] = code >> 8; } return out; };
const place = (c, at, text) => c.m.write(at, rawText(text, c.wide));
const put = (c, at, text) => place(c, at, `${text}\0`);
const spot = (c, base, i) => base + i * unitOf(c);
const cut = (c, base, i) => put(c, spot(c, base, i), "");
const found = (c, i, base = 0) => (i < 0 ? 0 : spot(c, c.n(base), i));
const letter = (c, i) => String.fromCharCode(c.d(i) & (c.wide ? 0xffff : 0xff));

const lowerOne = (ch) => { const out = ch.toLowerCase(); return out.length === 1 ? out : ch; };
const upperOne = (ch) => { const out = ch.toUpperCase(); return out.length === 1 && !(ch < "\u0100" && out >= "\u0100") ? out : ch; };
export const lower = (text) => (/^[\0-\x7f]*$/.test(text) ? text.toLowerCase() : text.replace(/[^]/g, lowerOne));
export const upper = (text) => (/^[\0-\x7f]*$/.test(text) ? text.toUpperCase() : text.replace(/[^]/g, upperOne));
const plainLower = (text) => text.replace(/[A-Z]+/g, (part) => part.toLowerCase());
const plainUpper = (text) => text.replace(/[a-z]+/g, (part) => part.toUpperCase());

const fileNameAt = (path) => { let at = 0; for (let i = 0; i < path.length - 1; i++) if (/[\\/:]/.test(path[i]) && !/[\\/]/.test(path[i + 1])) at = i + 1; return at; };
const extensionAt = (path) => { let at = -1; for (let i = 0; i < path.length; i++) if (path[i] === "." ) at = i; else if (path[i] === "\\" || path[i] === " ") at = -1; return at < 0 ? path.length : at; };
const isShare = (path) => path.startsWith("\\\\") && path[2] !== "?";
const isRootOnly = (path) => /^(?:\\|[a-z]:\\|\\\\[^\\?]*(?:\\[^\\]+)?)$/i.test(path);
const parentAt = (path) => {
  let i = 0, at = 0;
  if (path[i] === "\\") at = ++i;
  if (path[i] === "\\") at = ++i;
  for (; i < path.length; i++) {
    if (path[i] === "\\") at = i;
    else if (path[i] === ":") { at = i + 1; if (path[i + 1] === "\\") { at++; i++; } }
  }
  return at;
};
const tidy = (path) => {
  if (!path) return "\\";
  if (/^[^\\:]+(?:\\[^\\]+)*\\\.\.\\\.\.\\/.test(path) && relativeRises(path)) return tidy(`\\${path.split("\\").filter((part) => part !== "..").at(-1)}`);
  const parts = path.split("\\"), out = [];
  const least = /^\\\\/.test(path) ? 3 : /^(?:[a-z]:)?\\/i.test(path) ? 1 : 0;
  parts.forEach((part, i) => {
    if (part === "." && (i || parts.length > 1)) return;
    if (part === "..") { if (out.length > Math.max(least, 0)) out.pop(); else if (!least) out.length = 0; return; }
    out.push(part);
  });
  let text = out.join("\\");
  if (path === "." || path === "..") text = "";
  if (/^(?:[a-z]:)?$/i.test(text) && (text ? /\\/.test(path) || /^[a-z]:$/i.test(path) : true)) text += "\\";
  if (/[^.*]\.$/.test(text)) text = text.slice(0, -1);
  return text;
};
const relativeRises = (path) => { let depth = 0, rose = false; for (const part of path.split("\\")) { depth += part === ".." ? -1 : 1; if (depth < 0) rose = true; } return rose; };
const rootAt = (path) => {
  if (/^[a-z]:\\/i.test(path)) return 3;
  if (/^\\\\/.test(path)) { const share = /^\\\\[^\\]+(?:\\[^\\]*)?/.exec(path)?.[0] ?? path; return share.length; }
  return path[0] === "\\" ? 1 : 0;
};
const combined = (folder, name) => {
  if (folder === null && name === null) return null;
  if (!name) return tidy(folder ?? "");
  if (!folder || /^[a-z]:/i.test(name) || name.startsWith("\\\\")) return tidy(name);
  if (name[0] === "\\") return tidy(folder.slice(0, rootAt(folder)).replace(/\\$/, "") + name);
  return tidy(`${folder}${folder.endsWith("\\") ? "" : "\\"}${name}`);
};
const given = (c, i) => (c.n(i) ? get(c, i) : null);

add(L, "PathFindFileName*", 1, (c) => found(c, fileNameAt(get(c, 0))));
add(L, "PathFindExtension*", 1, (c) => found(c, extensionAt(get(c, 0))));
add(L, "PathFindNextComponent*", 1, (c) => {
  const path = get(c, 0);
  if (!path) return 0;
  const at = path.indexOf("\\");
  return found(c, at < 0 ? path.length : path[at + 1] === "\\" ? at + 2 : at + 1);
});
add(L, "PathRemoveFileSpec*", 1, (c) => { if (!c.n(0)) return 0; const path = get(c, 0), at = parentAt(path); if (at >= path.length) return 0; cut(c, c.n(0), at); return 1; });
add(L, "PathRemoveExtension*", 1, (c) => { const path = get(c, 0), at = extensionAt(path); if (at < path.length) cut(c, c.n(0), at); return 0; });
add(L, "PathRenameExtension*", 2, (c) => { const at = extensionAt(get(c, 0)), ending = get(c, 1); if (at + ending.length >= MAX_PATH) return 0; put(c, spot(c, c.n(0), at), ending); return 1; });
add(L, "PathAddExtension*", 2, (c) => { const path = get(c, 0), ending = c.n(1) ? get(c, 1) : ".exe"; if (extensionAt(path) < path.length || path.length + ending.length >= MAX_PATH) return 0; put(c, spot(c, c.n(0), path.length), ending); return 1; });
add(L, "PathAddBackslash*", 1, (c) => {
  const path = get(c, 0);
  if (!c.n(0) || path.length >= MAX_PATH) return 0;
  if (!path || path.endsWith("\\")) return found(c, path.length);
  put(c, spot(c, c.n(0), path.length), "\\");
  return found(c, path.length + 1);
});
add(L, "PathRemoveBackslash*", 1, (c) => {
  const path = get(c, 0), last = Math.max(0, path.length - 1);
  if (path.endsWith("\\") && !isRootOnly(path)) cut(c, c.n(0), last);
  return found(c, last);
});
add(L, "PathStripPath*", 1, (c) => { const path = get(c, 0), at = fileNameAt(path); if (at) put(c, c.n(0), path.slice(at)); return 0; });
add(L, "PathQuoteSpaces*", 1, (c) => { const path = get(c, 0); if (!path.includes(" ") || path.length + 3 > MAX_PATH) return 0; put(c, c.n(0), `"${path}"`); return 1; });
add(L, "PathUnquoteSpaces*", 1, (c) => { const path = get(c, 0); if (path[0] !== '"' || !path.endsWith('"')) return 0; cut(c, c.n(0), path.length - 1); put(c, c.n(0), path.slice(1, -1)); return 1; });
add(L, "PathIsRelative*", 1, (c) => !/^(?:\\|[^]:)/.test(get(c, 0)));
add(L, "PathIsUNC*", 1, (c) => isShare(get(c, 0)));
add(L, "PathIsUNCServer*", 1, (c) => { const path = get(c, 0); return isShare(path) && !path.slice(2).includes("\\"); });
add(L, "PathIsUNCServerShare*", 1, (c) => { const path = get(c, 0); return isShare(path) && path.slice(2).split("\\").length === 2; });
add(L, "PathIsURL*", 1, (c) => /^\s*[a-z0-9+.-]{2,}:/i.test(get(c, 0)));
add(L, "PathIsFileSpec*", 1, (c) => Boolean(c.n(0)) && !/[\\:]/.test(get(c, 0)));
add(L, "PathIsLFNFileSpec*", 1, (c) => { const [name, ending = "", ...rest] = get(c, 0).split("."); return / /.test(get(c, 0)) || name.length > 8 || ending.length > 3 || rest.length > 0; });
add(L, "PathIsRoot*", 1, (c) => isRootOnly(get(c, 0)));
add(L, "PathIsPrefix*", 2, (c) => {
  const start = get(c, 0), path = get(c, 1), shared = sharedLength(start, path);
  return shared > 0 && shared === start.length;
});
add(L, "PathIsContentType*", 2, () => 0);
add(L, "PathSkipRoot*", 1, (c) => {
  const path = get(c, 0), found_ = /^\\\\\?\\(?:UNC\\[^\\]*\\[^\\]*\\?|[a-z]:\\?)/i.exec(path) ?? /^\\\\[^\\]*(?:\\[^\\]*\\?)?/.exec(path) ?? /^[a-z]:\\/i.exec(path) ?? /^\\/.exec(path);
  return found_ ? found(c, found_[0].length) : 0;
});
add(L, "PathStripToRoot*", 1, (c) => {
  const path = get(c, 0), size = /^[a-z]:[\\/]/i.test(path) ? 3 : rootAt(path);
  cut(c, c.n(0), size);
  return size ? 1 : 0;
});
add(L, "PathGetDriveNumber*", 1, (c) => { const drive = /^([a-z]):/i.exec(get(c, 0))?.[1]; return drive ? (drive.charCodeAt(0) | 32) - 97 : -1; });
const sharedLength = (a, b) => {
  const least = Math.min(a.length, b.length);
  let i = 0, kept = 0;
  if (a.startsWith("\\\\") !== b.startsWith("\\\\")) return 0;
  if (a.startsWith("\\\\")) i = 2;
  for (; i <= least; i++) {
    const [x, y] = [a[i] ?? "\\", b[i] ?? "\\"];
    if (x === "\\" && y === "\\" ) kept = i;
    if (lower(x) !== lower(y) || i === a.length || i === b.length) break;
  }
  return kept === 2 && a[1] === ":" ? (a[2] === "\\" && b[2] === "\\" ? 3 : 2) : kept;
};
add(L, "PathCommonPrefix*", 3, (c) => { const a = get(c, 0), size = sharedLength(a, get(c, 1)); if (c.n(2)) put(c, c.n(2), a.slice(0, size)); return size; });
add(L, "PathIsSameRoot*", 2, (c) => { const a = get(c, 0), b = get(c, 1), size = rootAt(a); return size > 0 && sharedLength(a, b) >= size - (a[size - 1] === "\\" && size > 3 ? 1 : 0); });
add(L, "PathCanonicalize*", 2, (c) => { if (!c.n(0) || !c.n(1)) return c.fail(BAD_ARGUMENT); const out = tidy(get(c, 1)); if (out.length >= MAX_PATH) { cut(c, c.n(0), 0); return c.fail(206); } put(c, c.n(0), out); return 1; });
add(L, "PathCombine*", 3, (c) => { const out = combined(given(c, 1), given(c, 2)); if (out === null || out.length >= MAX_PATH) { if (c.n(0)) cut(c, c.n(0), 0); return 0; } put(c, c.n(0), out); return c.n(0); });
add(L, "PathAppend*", 2, (c) => {
  if (!c.n(0) || !c.n(1)) return 0;
  const more = get(c, 1), out = combined(get(c, 0), more.startsWith("\\\\") ? more : more.replace(/^\\+/, ""));
  if (out.length >= MAX_PATH) { cut(c, c.n(0), 0); return 0; }
  put(c, c.n(0), out);
  return 1;
});
const argumentsAt = (text) => { let quoted = false; for (let i = 0; i < text.length; i++) { if (text[i] === '"') quoted = !quoted; else if (text[i] === " " && !quoted) return i + 1; } return text.length; };
add(L, "PathGetArgs*", 1, (c) => found(c, argumentsAt(get(c, 0))));
add(L, "PathRemoveArgs*", 1, (c) => { const text = get(c, 0), at = argumentsAt(text); if (at < text.length || text.endsWith(" ")) cut(c, c.n(0), Math.min(at, text.length) - 1); return 0; });
add(L, "PathRemoveBlanks*", 1, (c) => { const text = get(c, 0), out = text.replace(/^ +/, ""); if (out !== text) put(c, c.n(0), out); const end = out.replace(/ +$/, "").length; for (let i = out.length - 1; i >= end; i--) cut(c, c.n(0), i); return 0; });
add(L, "PathUndecorate*", 1, (c) => { const path = get(c, 0), end = extensionAt(path), found_ = /\[\d*\]$/.exec(path.slice(0, end)); if (found_ && found_.index > fileNameAt(path)) put(c, c.n(0), path.slice(0, found_.index) + path.slice(end)); return 0; });
add(L, "PathParseIconLocation*", 1, (c) => {
  const text = get(c, 0), at = text.lastIndexOf(",");
  if (at < 0) { put(c, c.n(0), text.trim().replace(/^"(.*)"$/, "$1")); return 0; }
  cut(c, c.n(0), at);
  put(c, c.n(0), text.slice(0, at).trim().replace(/^"(.*)"$/, "$1"));
  return number(text.slice(at + 1));
});
add(L, "PathMakePretty*", 1, (c) => { const path = get(c, 0); if (/[a-z]/.test(path)) return 0; const out = lower(path); put(c, c.n(0), out && out[0].toUpperCase() + out.slice(1)); return 1; });
const fitsMask = (name, mask) => {
  if (!mask) return !name;
  if (mask[0] === "*") { if (mask.length === 1) return true; for (let i = 0; i <= name.length; i++) if (fitsMask(name.slice(i), mask.slice(1))) return true; return false; }
  return Boolean(name) && (mask[0] === "?" || lower(mask[0]) === lower(name[0])) && fitsMask(name.slice(1), mask.slice(1));
};
add(L, "PathMatchSpec*", 2, (c) => { const name = get(c, 0), masks = get(c, 1); return !masks || masks === "*.*" || masks.split(";").some((mask) => fitsMask(name, mask.replace(/^ +/, "").replace(/\*+/g, "*"))); });
add(L, "PathCompactPathEx*", 4, (c) => {
  const path = get(c, 1), room = c.d(2);
  if (!room || !c.n(0)) return 0;
  let out = path;
  if (path.length >= room) {
    const name = path.slice(fileNameAt(path)), left = room - 1 - name.length - (name === path ? 0 : 4);
    out = name === path ? `${path.slice(0, Math.max(0, room - 4))}...`.slice(0, room - 1) : left >= 0 ? `${path.slice(0, left)}...\\${name}` : `...\\${name}`.length < room ? `...\\${name}` : `...\\${name.slice(0, Math.max(0, room - 8))}...`.slice(0, room - 1);
  }
  place(c, c.n(0), out.padEnd(room, "\0"));
  return 1;
});

const number = (text) => { const m = /^(-?)(\d*)/.exec(text); return Number(BigInt.asIntN(32, BigInt(m[2] || 0) * (m[1] ? -1n : 1n))); };
const longNumber = (text, flags) => {
  const m = /^[ \t\n]*([-+]?)(.*)$/s.exec(text), hex = flags & 1 && /^0x([\da-f]*)/i.exec(m[2]);
  if (hex) return hex[1] ? BigInt(`0x${hex[1]}`) : null;
  const digits = /^\d+/.exec(m[2])?.[0];
  return digits ? BigInt(digits) * (m[1] === "-" ? -1n : 1n) : null;
};
add(L, "StrToInt*", 1, (c) => number(get(c, 0)));
add(L, "StrToIntEx*", 3, (c) => { const value = longNumber(get(c, 0), c.d(1)); if (c.n(2)) c.m.put32(c.n(2), Number(BigInt.asUintN(32, value ?? 0n))); return value !== null; });
add(L, "StrToInt64Ex*", 3, (c) => { const value = longNumber(get(c, 0), c.d(1)); if (c.n(2)) c.m.put64(c.n(2), BigInt.asUintN(64, value ?? 0n)); return value !== null; });
const until = (c) => (c.n(1) ? get(c, 0).slice(0, Math.max(0, (c.n(1) - c.n(0)) / unitOf(c))) : get(c, 0));
add(L, "StrChr*", 2, (c) => found(c, letter(c, 1) === "\0" ? -1 : get(c, 0).indexOf(letter(c, 1))));
add(L, "StrChrI*", 2, (c) => found(c, letter(c, 1) === "\0" ? -1 : lower(get(c, 0)).indexOf(lower(letter(c, 1)))));
add(L, "StrRChr*", 3, (c) => found(c, letter(c, 2) === "\0" ? -1 : until(c).lastIndexOf(letter(c, 2))));
add(L, "StrRChrI*", 3, (c) => found(c, letter(c, 2) === "\0" ? -1 : lower(until(c)).lastIndexOf(lower(letter(c, 2)))));
add(L, "StrStr*", 2, (c) => { const wanted = get(c, 1); return found(c, wanted ? get(c, 0).indexOf(wanted) : -1); });
add(L, "StrStrI*", 2, (c) => { const wanted = get(c, 1); return found(c, wanted ? lower(get(c, 0)).indexOf(lower(wanted)) : -1); });
add(L, "StrStrNW", 3, (c) => { const wanted = get(c, 1); return found(c, wanted ? get(c, 0).slice(0, c.d(2)).indexOf(wanted) : -1); });
add(L, "StrStrNIW", 3, (c) => { const wanted = get(c, 1); return found(c, wanted ? lower(get(c, 0).slice(0, c.d(2))).indexOf(lower(wanted)) : -1); });
const span = (text, inside) => { let i = 0; while (i < text.length && inside(text[i])) i++; return i; };
add(L, "StrSpn*", 2, (c) => { const set = get(c, 1); return span(get(c, 0), (ch) => set.includes(ch)); });
add(L, "StrCSpn*", 2, (c) => { const set = get(c, 1); return span(get(c, 0), (ch) => !set.includes(ch)); });
add(L, "StrCSpnI*", 2, (c) => { const set = lower(get(c, 1)); return span(get(c, 0), (ch) => !set.includes(lower(ch))); });
add(L, "StrPBrk*", 2, (c) => { const text = get(c, 0), set = get(c, 1), at = span(text, (ch) => !set.includes(ch)); return found(c, at < text.length ? at : -1); });
add(L, "StrTrim*", 2, (c) => {
  const set = get(c, 1), text = get(c, 0), start = span(text, (ch) => set.includes(ch));
  let end = text.length;
  while (end > start && set.includes(text[end - 1])) end--;
  if (!start && end === text.length) return 0;
  if (end < text.length) cut(c, c.n(0), end);
  if (start) put(c, c.n(0), text.slice(start, end));
  return 1;
});
add(L, "StrCatBuff*", 3, (c) => { const text = get(c, 0), room = signed(c.d(2)) - text.length; if (room > 0) put(c, spot(c, c.n(0), text.length), get(c, 1).slice(0, room - 1)); return c.n(0); });
add(L, "StrCpyNW", 3, (c) => { if (signed(c.d(2)) > 0) put(c, c.n(0), get(c, 1).slice(0, signed(c.d(2)) - 1)); return c.n(0); });
const UNITS = ["bytes", "KB", "MB", "GB", "TB", "PB", "EB"];
const sizeText = (value) => {
  if (value < 1024n) return `${value} bytes`;
  let power = 1;
  while (power < UNITS.length - 1 && value >= 1000n << BigInt(10 * power)) power++;
  const scale = 1n << BigInt(10 * power), whole = value / scale, places = whole < 10n ? 2 : whole < 100n ? 1 : 0;
  const part = (((value % scale) * 100n) / scale).toString().padStart(2, "0").slice(0, places);
  return `${whole}${places ? `.${part}` : ""} ${UNITS[power]}`;
};
export const givenSize = (c, value, at, room) => { if (!at || !room) return 0; put(c, at, sizeText(value).slice(0, room - 1)); return at; };
add(L, "StrFormatByteSizeA", 3, (c) => givenSize(c, BigInt(c.d(0)), c.n(1), c.d(2)));
for (const name of ["StrFormatByteSizeW", "StrFormatByteSize64A"]) add(L, name, 4, (c) => { const i = c.m.is64 ? 0 : 1; return givenSize(c, BigInt.asUintN(64, c.big(0)), c.n(1 + i), c.d(2 + i)); });
add(L, "StrFormatKBSize*", 4, (c) => { const i = c.m.is64 ? 0 : 1, value = BigInt.asIntN(64, c.big(0)), text = `${((value + 1023n) / 1024n).toString().replace(/\B(?=(\d{3})+$)/g, ",")} KB`; put(c, c.n(1 + i), text.slice(0, Math.max(0, c.d(2 + i) - 1))); return c.n(1 + i); });
add(L, "StrFromTimeInterval*", 4, (c) => {
  let rest = Math.floor((c.d(2) + 500) / 1000), digits = signed(c.d(3)), text = "";
  for (const [size, word] of [[3600, " hr"], [60, " min"], [1, " sec"]]) {
    const value = Math.floor(rest / size), scale = 10 ** Math.max(0, String(value).length - digits);
    if (value || (size === 1 && !text)) { text += digits > 0 ? ` ${Math.floor(value / scale) * scale}${word}` : ""; digits -= String(value).length; }
    rest %= size;
  }
  if (c.n(0) && c.d(1)) put(c, c.n(0), text.slice(0, c.d(1) - 1));
  return text.length;
});

const collators = new Map();
const wordOrder = (a, b, ignore) => {
  if (a === b) return 0;
  const sensitivity = ignore ? "accent" : "variant";
  if (!collators.has(sensitivity)) collators.set(sensitivity, new Intl.Collator("en-US", { sensitivity }));
  const strip = (text) => text.replace(/[-']/g, "");
  return Math.sign(collators.get(sensitivity).compare(strip(a), strip(b)) || collators.get(sensitivity).compare(a, b));
};
add(L, "StrIsIntlEqual*", 4, (c) => { const size = signed(c.d(3)), [a, b] = [get(c, 1), get(c, 2)].map((text) => (size < 0 ? text : text.slice(0, size))); return wordOrder(a, b, !c.d(0)) === 0; });
add(L, "StrCmpN*", 3, (c) => wordOrder(get(c, 0).slice(0, c.d(2)), get(c, 1).slice(0, c.d(2)), false));
add(L, "StrCmpNI*", 3, (c) => wordOrder(get(c, 0).slice(0, c.d(2)), get(c, 1).slice(0, c.d(2)), true));
add(L, "StrCmpW", 2, (c) => wordOrder(get(c, 0), get(c, 1), false));
add(L, "StrCmpIW", 2, (c) => wordOrder(get(c, 0), get(c, 1), true));
add(K, "lstrcmp*", 2, (c) => wordOrder(get(c, 0), get(c, 1), false));
add(K, "lstrcmpi*", 2, (c) => wordOrder(get(c, 0), get(c, 1), true));
add(K, "lstrlen*", 1, (c) => get(c, 0).length);
add(K, "lstrcpy*", 2, (c) => { put(c, c.n(0), get(c, 1)); return c.n(0); });
add(K, "lstrcpyn*", 3, (c) => { if (signed(c.d(2)) > 0) put(c, c.n(0), get(c, 1).slice(0, signed(c.d(2)) - 1)); return c.n(0); });
add(K, "lstrcat*", 2, (c) => { const text = get(c, 0); put(c, spot(c, c.n(0), text.length), get(c, 1)); return c.n(0); });
const sized = (c, i, wide) => {
  const at = c.n(i), size = signed(c.d(i + 1));
  if (!at) return null;
  if (size < 0) return wide ? c.text(at, true) : read(Object.assign(Object.create(c), { wide: false }), at);
  return wide ? wideOf(c.data(at, size * 2)) : latin(c.data(at, size));
};
const compared = (wide, at, flags) => (c) => { const a = sized(c, at, wide), b = sized(c, at + 2, wide); if (a === null || b === null || c.d(flags) & ~0x3003100f & ~0x8000000) return c.fail(BAD_ARGUMENT); return wordOrder(a.split("\0")[0], b.split("\0")[0], c.d(flags) & 0x10000001) + 2; };
add(K, "CompareStringW", 6, compared(true, 2, 1));
add(K, "CompareStringA", 6, compared(false, 2, 1));
add(K, "CompareStringEx", 9, compared(true, 2, 1));
add(K, "CompareStringOrdinal", 5, (c) => { const [a, b] = [sized(c, 0, true), sized(c, 2, true)]; if (a === null || b === null) return c.fail(BAD_ARGUMENT); return (c.d(4) ? compare(upper(a), upper(b)) : compare(a, b)) + 2; });
add(K, "MulDiv", 3, (c) => { const [a, b, d] = [0, 1, 2].map((i) => BigInt(signed(c.d(i)))); if (!d) return -1; const top = a * b, size = (top < 0n ? -top : top) + (d < 0n ? -d : d) / 2n, out = size / (d < 0n ? -d : d); return out > 0x7fffffffn ? -1 : Number((top < 0n) !== (d < 0n) ? -out : out); });
export const kindOf = (ch) => (/\p{L}/u.test(ch) ? 1 : /\d/.test(ch) ? 3 : /[+\-#$%\u00a2-\u00a5]/.test(ch) ? 4 : /[,.:/]/.test(ch) ? 6 : /[\t]/.test(ch) ? 9 : /[\n\r]/.test(ch) ? 8 : /\s/.test(ch) ? 10 : ch < " " ? 0 : 11);

const casedText = (change) => (c) => { const at = c.n(0); if (at < 0x10000) return change(String.fromCharCode(at & (c.wide ? 0xffff : 0xff))).charCodeAt(0); place(c, at, change(get(c, 0))); return at; };
add(U, "CharUpper*", 1, casedText(upper));
add(U, "CharLower*", 1, casedText(lower));
const LETTERS_437 = "\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0";
const toConsole = (text) => text.replace(/[^\0-\x7f]/g, (ch) => { const at = LETTERS_437.indexOf(ch); return at < 0 ? "?" : String.fromCharCode(128 + at); });
const fromConsole = (text) => text.replace(/[\x80-\xff]/g, (ch) => LETTERS_437[ch.charCodeAt(0) - 128]);
const narrow = (text) => text.replace(/[^\0-\xff]/g, "?");
add(U, "CharToOem*", 2, (c) => { c.m.write(c.n(1), bytesOf(`${toConsole(get(c, 0))}\0`)); return 1; });
add(U, "OemToCharA", 2, (c) => { put(c, c.n(1), narrow(fromConsole(latin(untilZero(c.m, c.n(0)))))); return 1; });
add(U, "OemToCharW", 2, (c) => { c.m.write(c.n(1), rawText(`${fromConsole(latin(untilZero(c.m, c.n(0))))}\0`, true)); return 1; });

const same = (names, change) => crt(names, (c) => { if (/^_wcs/.test(c.name)) c.wide = true; const text = get(c, 0), safe = c.name.endsWith("_s"); if (safe && c.n(1) <= text.length) { if (c.n(1)) cut(c, c.n(0), 0); return 22; } place(c, c.n(0), change(text)); return safe ? 0 : c.n(0); });
same("_strlwr _wcslwr _strlwr_s _wcslwr_s _mbslwr _mbslwr_s", plainLower);
same("_strupr _wcsupr _strupr_s _wcsupr_s _mbsupr _mbsupr_s", plainUpper);
const plainCompare = (c, i, j, size) => { const [a, b] = [i, j].map((at) => plainLower(c.wide ? c.m.string(c.n(at), true, size) : latin(untilZero(c.m, c.n(at), size)))); return compare(a, b); };
crt("_stricmp _wcsicmp _strcmpi stricmp strcasecmp _mbsicmp", (c) => plainCompare(c, 0, 1, 1 << 24));
crt("_strnicmp _wcsnicmp strnicmp _mbsnicmp", (c) => (c.n(2) ? plainCompare(c, 0, 1, c.n(2)) : 0));
crt("_memicmp", (c) => compare(plainLower(latin(c.data(c.n(0), c.n(2)))), plainLower(latin(c.data(c.n(1), c.n(2))))));
crt("_mbsnbicmp", (c) => (c.n(2) ? plainCompare(c, 0, 1, c.n(2)) : 0));
crt("_strset _wcsset _mbsset", (c) => { place(c, c.n(0), letter(c, 1).repeat(get(c, 0).length)); return c.n(0); });
crt("_strnset _wcsnset _mbsnset", (c) => { place(c, c.n(0), letter(c, 1).repeat(Math.min(c.n(2), get(c, 0).length))); return c.n(0); });
for (const [name, from] of [["_mbschr", "strchr"], ["_mbsnbcat", "strncat"], ["_mbsncat", "strncat"], ["_mbsnbcmp", "strncmp"], ["_mbscspn", "strcspn"], ["_mbsspn", "strspn"], ["_mbsrchr", "strrchr"], ["_mbscmp", "strcmp"], ["_mbscat", "strcat"], ["_mbsncpy", "strncpy"], ["_mbspbrk", "strpbrk"], ["_mbstok", "strtok"], ["_mbsrev", "_strrev"], ["_mbsdup", "_strdup"], ["_mbsncmp", "strncmp"]]) if (APIS[from]) crt(name, (c) => APIS[from][1](c));
const safely = (c, text, at, room, start = 0) => {
  if (!at || !room) return 22;
  if (start + text.length < room) { put(c, spot(c, at, start), text); return 0; }
  cut(c, at, 0);
  if (room - start > 1) place(c, spot(c, at, Math.max(1, start)), text.slice(start ? 0 : 1, room - start));
  return RANGE;
};
const upTo = (c, i, size) => (c.wide ? c.m.string(c.n(i), true, size) : latin(untilZero(c.m, c.n(i), size)));
crt("strcpy_s wcscpy_s _mbscpy_s", (c) => safely(c, upTo(c, 2, 1 << 24), c.n(0), c.n(1)));
crt("strcat_s wcscat_s _mbscat_s", (c) => safely(c, upTo(c, 2, 1 << 24), c.n(0), c.n(1), upTo(c, 0, 1 << 24).length));
const truncated = (c, start) => {
  const room = c.n(1), count = c.n(3), all = count < 0 || count === 0xffffffff || count > 1e15, text = count ? upTo(c, 2, all ? 1 << 24 : count) : "";
  if (all && c.n(0) && start + text.length >= room) { put(c, spot(c, c.n(0), start), text.slice(0, room - start - 1)); return STOPPED; }
  return safely(c, text, c.n(0), room, start);
};
crt("strncpy_s wcsncpy_s", (c) => truncated(c, 0));
crt("strncat_s wcsncat_s", (c) => truncated(c, upTo(c, 0, 1 << 24).length));
const inBase = (c, value, base, at, room = Infinity) => {
  const text = value.toString(base);
  if (text.length < room) { put(c, at, text); return 0; }
  if (room > 0) { const back = [...text].reverse().join("").slice(0, room); put(c, at, ""); if (room > 1) place(c, spot(c, at, 1), back.slice(1)); }
  return RANGE;
};
crt("_itoa_s _itow_s _ltoa_s _ltow_s", (c) => { c.wide = /ow/.test(c.name); return inBase(c, c.d(3) === 10 ? signed(c.d(0)) : c.d(0), c.d(3), c.n(1), c.n(2)); });
crt("_i64toa _i64tow _ui64toa _ui64tow", (c) => { const i = c.m.is64 ? 0 : 1, base = c.d(2 + i); c.wide = c.name.endsWith("w"); inBase(c, base === 10 && !c.name.startsWith("_u") ? BigInt.asIntN(64, c.big(0)) : BigInt.asUintN(64, c.big(0)), base, c.n(1 + i)); return c.n(1 + i); });
crt("tolower _tolower_l _tolower towlower _towlower_l", (c) => { const code = c.d(0); return code >= 65 && code <= 90 ? code + 32 : signed(code); });
crt("toupper _toupper_l _toupper towupper _towupper_l", (c) => { const code = c.d(0); return code >= 97 && code <= 122 ? code - 32 : signed(code); });
const LONG_MOST = (1n << 31n) - 1n, HUGE_MOST = (1n << 63n) - 1n;
const held = (text, most) => { const value = BigInt(/^\s*([-+]?\d+)/.exec(text)?.[1] ?? 0); return value > most ? most : value < -most - 1n ? -most - 1n : value; };
crt("_atoi64 atoll _wtoi64 _wtoll", (c) => { if (c.name.startsWith("_w")) c.wide = true; return c.long(BigInt.asUintN(64, held(get(c, 0), HUGE_MOST))); });
crt("atoi atol _wtoi _wtol", (c) => { if (c.name.startsWith("_w")) c.wide = true; return Number(c.m.oldRuntime?.has(c.name) ? BigInt.asIntN(32, held(get(c, 0), HUGE_MOST)) : held(get(c, 0), LONG_MOST)); });

const DENSE = ",31,1,87,24,998,999,1454,6,1001,193,87,541,87,433,2,1,38,34,21,1785,27,234,8,487,487,87,87,1,3221225501,5,5,193,5,5,122,6,3221225509,3221225510,542,543,544,158,3221225515,487,487,545,546,87,547,1393,123,2,183,1834,6,548,161,3,161,1117,1117,23,23,8,5,6,32,1816,87,288,298,87,87,156,5,87,87,87,282,255,1392,1392,1392,33,33,5,50,1305,1306,1307,1308,1309,1310,1311,1312,1313,1314,1315,1316,1317,1318,1319,1320,1321,1322,86,1324,1325,1326,1327,1328,1329,1330,1331,1332,1333,1334,1335,1336,1337,1338,127,193,1008,1340,158,112,1341,1342,68,259,1343,259,154,14,487,1812,1813,1814,3221225612,3221225613,3221225614,3221225615,3221225616,3221225617,3221225618,3221225619,3221225620,534,3221225622,8,1006,1344,1450,3,23,1167,21,487,487,1453,19,21,1345,1346,1347,1348,1349,87,549,231,231,230,231,1,233,232,535,536,230,121,38,550,551,552,5,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,88,553,17,5,240,1350,554,232,1351,555,1352,1353,1354,1355,1356,1357,300,301,1358,1359,1360,1361,1784,1117,556,557,558,1362,1363,87,87,87,87,87,87,87,87,87,87,87,87,3,1056,1001,1364,559,203,145,1392,267,1365,1366,206,2401,2404,,5,1367,560,1368,1056,538,538,538,538,538,538,538,538,1444,561,563,564,193,1369,1370,1006,4,995,5,1210,5,1371,1372,1373,1374,6,565,566,1375,567,1455,193,193,193,193,568,1398,569,126,570,571,182,127,572,64,64,51,59,59,59,59,1114,573,574,575,576,578,124,86,579,109,1009,1016,580,1005,1118,1376,1377,1378,1379,1380,1381,1382,1383,1007,1384,1385,1017,1386,581,1117,1243,582,1113,583,584,1122,1123,1124,1125,1126,1127,1128,1119,1117,585,,,,1105,1106,1107,1108,1109,1129,1112,,1387,1388,1018,1019,1389,1390,1020,1021,87,1117,22,1117,1117,586,1502,19,1786,1787,1788,1789,1500,1501,1790,587,1792,1793,1131,1219,1220,1503,1807,1808,1809,1810,588,1056,304,305,306,307,805,308,309,310,311,313,6843,50,15700,809,1656,8,759,813,13,13,998,8651,816,817.11.5.65.65,1394,59,1815,1130,1784,1214,1214,68,52,64,64,64,68,59,59,59,59,59,59,59,50,50,589,590,591,592,6118,593,594,595,1132,193,596,597,1907,1168,598,1279,599,87,5010,5010,600,1237,601,602,1170,603,604,1908,1909,6,1225,1226,1227,1228,1229,1230,1231,1232,1233,1234,1235,1236,605,1224,606,607,1238,1239,1240,193,,,,,,,608,609,610,1236,611,612,613,1232,614,1395,615,616,617,,1058,618,619,620,182,127,288,1142,621,4350,622,623,7054,624,2001,1201,21,540,540,625,1169,626,,4390,4393,4394,4392,1920,657,1359,1359,,,,1921,161,627,1160,1161,1162,1163,1164,,,5,5,644,5,5,5,5,6007,6008,6002,,4200,4201,4202,4203,8218,8219,8220,1,4351,4352,1172,628,8202,8203,8204,8205,8206,8207,8208,8209,8210,8211,8212,8213,8214,8215,8216,8217,8478,4391,629,630,631,1617,1178,1179,632,8263,,,,,,,8228,633,1397,634,998,4213,4214,635,1261,4328,8504,1251,8505,636,1181,8506,637,638,21,8513,8514,8515,8516,8517,8518,8519,8520,8521,50,639,8529,8530,8531,8532,8541,8547,8548,8549,8557,640,1399,82,641,8561,8562,2148074291,2148074292,2,2148074293,2148074294,2148074295,2148074296,2148074297,2148074298,2148074299,2148074300,2148074301,2148074302,2148074304,2148074305,2148074306,1115,1255,1254,4207,4212,4206,302,2147681029,2147681030,2147681031,2147681032,2147681033,2147681034,2147681035,1938,1939.19.1263,1264,2148074312.46.1256,2148074307,6013,642,1284,643,3221815297,8572,8578,193,193,2148074310,1394,1259,3221815298,646,,1260,1260,1260,1260,647,648,,649,650,651,1275,1275,652,653,1276,,8620,786,8,1359".replace(/\.(\d+)\./g, (_, count) => ",".repeat(count)).split(",");
const OTHERS = new Map("1:731 2:732 3:733 3f:734 bf:736 c0:737 ff:0 100:738 101:739 102:1460 103:997 104:741 105:234 106:1300 107:1301 108:742 109:743 10a:744 10b:745 10c:1022 10d:1302 10e:746 110:747 111:748 112:749 113:750 114:751 115:752 116:753 117:754 118:755 119:756 120:757 121:8201 122:758 123:759 124:760 125:761 126:762 127:763 128:764 129:0 12a:0 12b:0 12c:0 12d:0 12e:0 12f:0 40000000:698 4000000e:706 80000002:998 80000005:234 80000006:18 80000007:675 8000000a:676 8000000b:1391 8000000c:680 8000000d:299 8000000e:28 8000000f:21 80000010:21 80000011:170 80000012:259 80000013:254 80000014:255 80000015:255 80000016:1110 80000017:677 80000018:678 8000001a:259 8000001b:1101 8000001c:1110 8000001d:1111 8000001e:1100 8000001f:1102 80000020:679 80000021:1103 80000022:1104 80000023:1794 80000024:1811 80000025:2402 80000026:682 80000027:4340 80000028:683 80000029:684 8000002a:685 8000002b:686 8000002c:687 8000002d:681 8000002e:801 8000002f:804".split(" ").map((pair) => pair.split(":")).map(([status, code]) => [parseInt(status, 16), Number(code)]));
export const errorOf = (status) => {
  if (status >>> 28 === 0xd) status = (status & 0xcfffffff) >>> 0;
  if (status >>> 16 === 0x8007) return status & 0xffff;
  const near = status - 0xc0000000;
  if (near >= 0 && near < DENSE.length) return Number(DENSE[near] || 317);
  return OTHERS.get(status) ?? (status < 0x100 ? status : 317);
};
add(N, "RtlNtStatusToDosError RtlNtStatusToDosErrorNoTeb", 1, (c) => errorOf(c.d(0)));
add(N, "RtlUpcaseUnicodeChar RtlUpcaseUnicodeCharEx", 1, (c) => upper(String.fromCharCode(c.d(0) & 0xffff)).charCodeAt(0));
add(N, "RtlDowncaseUnicodeChar", 1, (c) => lower(String.fromCharCode(c.d(0) & 0xffff)).charCodeAt(0));
add(N, "RtlUpperChar", 1, (c) => { const code = c.d(0) & 255; return code >= 97 && code <= 122 ? code - 32 : code; });
add(N, "RtlGetCompressionWorkSpaceSize", 3, (c) => {
  const sizes = { 2: [0x100020, 0x1000], 258: [0x20, 0x1000] }[c.d(0) & 0xffff] ?? { 3: [0x60000, 0x10000], 4: [0x40000, 0x10000] }[c.d(0) & 0xff];
  if (!sizes) return (c.d(0) & 0xff) < 2 ? 0xc000000d : 0xc000025f;
  sizes.forEach((size, i) => c.m.put32(c.n(i + 1), size));
  return 0;
});
add(N, "RtlCharToInteger", 3, (c) => {
  const text = get(c, 0), m = /^[\0-\x20]*([-+]?)(0[xob])?/.exec(text);
  let base = c.d(1), from = m[0].length;
  if (!base) base = { "0x": 16, "0o": 8, "0b": 2 }[m[2]] ?? 10; else from -= m[2]?.length ?? 0;
  if (![2, 8, 10, 16].includes(base)) return 0xc000000d;
  let value = 0;
  for (; from < text.length; from++) { const digit = parseInt(text[from], base); if (Number.isNaN(digit)) break; value = Number(BigInt.asUintN(32, BigInt(value) * BigInt(base) + BigInt(digit))); }
  c.m.put32(c.n(2), m[1] === "-" ? -value >>> 0 : value);
  return 0;
});
add(N, "RtlIntegerToChar", 4, (c) => {
  const base = c.d(1) || 10, room = signed(c.d(2));
  if (![2, 8, 10, 16].includes(base)) return 0xc000000d;
  const text = c.d(0).toString(base).toUpperCase();
  if (text.length > Math.abs(room)) return 0x80000005;
  c.m.write(c.n(3), bytesOf(room < 0 ? text.padStart(-room, "0") : text.length < room ? `${text}\0` : text));
  return 0;
});
add(N, "RtlUniform", 1, (c) => { const next = Number((BigInt(c.m.u32(c.n(0))) * 0x7fffffedn + 0x7fffffc3n) % 0x7fffffffn); c.m.put32(c.n(0), next); return next; });
const addressOf = (text) => {
  const parts = /^[^\s]*/.exec(text)[0].split("."), values = parts.map((part) => (/^0x[\da-f]+$/i.test(part) ? parseInt(part, 16) : /^0[0-7]*$/.test(part) ? parseInt(part, 8) : /^[1-9]\d*$/.test(part) ? Number(part) : NaN));
  if (parts.length > 4 || values.some(Number.isNaN) || values.slice(0, -1).some((value) => value > 255) || values.at(-1) >= 256 ** (5 - parts.length)) return null;
  return values.slice(0, -1).reduce((sum, value, i) => sum + value * 256 ** (3 - i), 0) + values.at(-1);
};
add(W, "inet_addr", 1, (c) => {
  const text = latin(untilZero(c.m, c.n(0)));
  if (text === " ") return 0;
  const value = addressOf(text);
  return value === null || !text ? INVALID_FILE : ((value & 255) * 16777216 + ((value >>> 8) & 255) * 65536 + ((value >>> 16) & 255) * 256 + Math.floor(value / 16777216)) >>> 0;
});
const hexPairs = (data, between, end) => [...data].map((b) => b.toString(16).padStart(2, "0")).join(between) + end;
const dumped = (data, addresses, letters) => {
  const lines = [];
  for (let at = 0; at < data.length; at += 16) {
    const row = [...data.subarray(at, at + 16)], half = (part) => part.map((b) => b.toString(16).padStart(2, "0")).join(" ");
    let line = row.length > 8 ? `${half(row.slice(0, 8))}  ${half(row.slice(8))}` : half(row);
    if (letters) line = `${line.padEnd(48)}  ${row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("")}`;
    lines.push((addresses ? `${at.toString(16).padStart(4, "0")}${letters || addresses ? "    " : ""}` : "\t") + line);
  }
  return lines;
};
const LABELS = { 0: "CERTIFICATE", 3: "NEW CERTIFICATE REQUEST", 9: "X509 CRL" };
const asText = (data, flags) => {
  const kind = flags & 0xfffffff, line = flags & 0x40000000 ? "" : flags & 0x80000000 ? "\n" : "\r\n";
  if (kind === 2) return latin(data);
  if (kind === 12) return hexPairs(data, "", line);
  if (kind === 4) { const rows = []; for (let at = 0; at < data.length; at += 16) { const row = data.subarray(at, at + 16); rows.push(row.length > 8 ? `${hexPairs(row.subarray(0, 8), " ", "")}  ${hexPairs(row.subarray(8), " ", "")}` : hexPairs(row, " ", "")); } return rows.join(line || " ") + line; }
  if ([5, 10, 11].includes(kind)) return dumped(data, kind !== 5, kind !== 10).map((row) => row + (line || " ")).join("");
  const all = btoa(latin(data)), rows = line ? all.match(/.{1,64}/g) ?? [] : [all];
  if (kind === 1) return rows.map((row) => row + line).join("");
  return LABELS[kind] ? [`-----BEGIN ${LABELS[kind]}-----`, ...rows, `-----END ${LABELS[kind]}-----`].map((row) => row + line).join("") : null;
};
add(C, "CryptBinaryToString*", 5, (c) => {
  const text = asText(c.data(c.n(0), c.d(1)), c.d(2)), room = c.m.u32(c.n(4));
  if (text === null || !c.d(1)) return c.fail(BAD_ARGUMENT);
  if (!c.n(3)) { c.m.put32(c.n(4), text.length + 1); return 1; }
  if (room <= text.length) { c.m.put32(c.n(4), text.length + 1); return c.fail(234); }
  put(c, c.n(3), text);
  c.m.put32(c.n(4), text.length);
  return 1;
});
const SCHEMES = /^[a-z][a-z0-9+.-]*:/i;
add(L, "UrlIs*", 2, (c) => { const url = get(c, 0), kind = c.d(1), scheme = SCHEMES.exec(url)?.[0].toLowerCase() ?? ""; const real = scheme.length > 2; return Boolean({ 0: real, 1: real && !/^[^:]*:\//.test(url), 2: /^(?:about|javascript|mailto|vbscript|res|shell):$/.test(scheme), 3: scheme === "file:" || (/^(?:[a-z]:|\\\\)/i.test(url)), 4: false, 5: real && /\/$/.test(url), 6: real && !/[?]/.test(url) && !/\/$/.test(url), 7: real && url.includes("?") }[kind]); });
add(L, "UrlGetLocation*", 1, (c) => { const url = get(c, 0), at = SCHEMES.exec(url)?.[0].length > 2 ? url.indexOf("#") : -1; return found(c, at); });
