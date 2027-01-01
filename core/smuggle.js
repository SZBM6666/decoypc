import { toLatin1 } from "./bytes.js";

const MEDIA_ENDING = "(?:ttf|otf|woff2?|eot|png|jpe?g|gif|webp|ico|bmp|dds|ytd|mp3|ogg|wav|mp4|webm|flac)";
const MEDIA_NAME = new RegExp(`\\.${MEDIA_ENDING}$`, "i");
const FILE_STRING = /["'`][^"'`\n]{0,300}\.([a-z0-9]{1,8})["'`]/gi;
const SCRIPT_ENDING = /^(?:lua|luau|luac|js|mjs|cjs|ts|py|pyc|ps1|psm1|psd1|vbs|bat|cmd|php|rb|sh)$/i;
const READERS = /(?:Get-Content\s*\(?|(?<![\w$"'`])(?:LoadResourceFile|io\.open|io\.lines|readFileSync|readFile|readfile|getcustomasset|read_bytes|read_text|open|OpenTextFile|LoadFromFile|ReadAllText|ReadAllBytes)\s*\()[^;\n]{0,200}$/;
const RUNNERS = /(?:^|[^\w$.]|\b(?:_G|_ENV|marshal)\s*\.\s*)load$|(?:^|[^\w$])(?:loadstring|eval|Function|runInThisContext|runInNewContext|_compile|marshal\.loads|builtins(?:__)?\.exec|Invoke-Expression|iex)$|(?:^|[^\w$.])exec$/;
const NOT_RUNNERS = /(?:^|[^\w$.])(?:if|while|for|elseif|and|or|not|return|function|print|pcall|tonumber|tostring|json\.decode|JSON\.parse)$/;
const HIDDEN_NAMES = new Set(["load", "loadstring", "eval", "exec", "Function", "PerformHttpRequest", "LoadResourceFile", "SaveResourceFile", "getfenv", "setfenv", "child_process", "powershell", "os.execute", "io.popen"]);

const CODE_WORDS = [
  /\bfunction\s*\w*\s*\(/, /\blocal\s+\w+\s*=/, /\bPerformHttpRequest\b/, /\bload(?:string)?\s*\(/, /\beval\s*\(/, /\brequire\s*\(/, /\bstring\.char\b/,
  /\bCitizen\.\w/, /\bpcall\s*\(/, /\bexec\s*\(/, /\bthen\b[\s\S]{1,2000}\bend\b/, /\bfromCharCode\b/, /\b(?:const|let|var)\s+\w+\s*=/, /\bpowershell\b/i, /\bimport\s+(?:os|sys|requests|base64)\b/,
  /\bRegisterNetEvent\b/, /\bAddEventHandler\b/, /\bio\.popen\b/, /\bos\.execute\b/,
];

export const isMedia = (name) => MEDIA_NAME.test(name);

function matchParens(text) {
  const partner = new Map();
  const open = [];
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote || c === "\n" && quote !== "`") quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(") open.push(i);
    else if (c === ")" && open.length) partner.set(open.pop(), i);
  }
  return partner;
}

export function revealNames(text) {
  const names = new Set();
  const note = (codes) => {
    const word = String.fromCharCode(...codes);
    if (HIDDEN_NAMES.has(word)) names.add(word);
    return word;
  };
  const safe = (word) => (/^[\w ./:\\-]*$/.test(word) ? word.replace(/\\/g, "\\\\") : null);
  const plain = text
    .replace(/(["'])((?:\\(?:\d{3}|\d{1,2}(?!\d))|\\x[0-9a-f]{2}|\\u00[0-9a-f]{2}|[\w ./-]){2,300})\1/gi, (whole, quote, body) => {
      if ((body.match(/\\/g) ?? []).length < 2) return whole;
      const codes = [...body.matchAll(/\\(\d{1,3})|\\x([0-9a-f]{2})|\\u00([0-9a-f]{2})|([\s\S])/gi)].map((m) => (m[1] ? Number(m[1]) : m[2] || m[3] ? parseInt(m[2] ?? m[3], 16) : m[4].charCodeAt(0)));
      const word = codes.every((c) => c < 256) ? safe(note(codes)) : null;
      return word === null ? whole : quote + word + quote;
    })
    .replace(/(?:string\.char|(?<!\w)\w{1,60}\.fromCharCode|\bchar)\s*\(\s*((?:(?:0x[0-9a-f]+|\d{2,3})\s*,\s*){1,300}(?:0x[0-9a-f]+|\d{2,3}))\s*\)/gi, (whole, list) => {
      const codes = list.split(",").map(Number);
      const word = codes.every((c) => c < 256) ? safe(note(codes)) : null;
      return word === null ? whole : `"${word}"`;
    });
  for (const match of plain.matchAll(/\{\s*((?:\d{2,3}\s*,\s*){2,30}\d{2,3})\s*,?\s*\}/g)) note(match[1].split(",").map(Number));
  return { plain, names: [...names] };
}

function runsResult(text, at, partner, opens) {
  let steps = 0;
  for (let k = opens.length - 1; k >= 0 && steps < 40; k--) {
    const open = opens[k];
    if (open >= at) continue;
    const close = partner.get(open);
    if (close === undefined || close < at) continue;
    if (at - open > 3000) return false;
    steps++;
    const callee = text.slice(Math.max(0, open - 80), open).trimEnd();
    if (RUNNERS.test(callee)) return true;
    const calledAgain = /^\s*\(/.test(text.slice(close + 1, close + 20));
    if (calledAgain && /[\w$\])]$/.test(callee) && !NOT_RUNNERS.test(callee) && !/function\s*[\w.:]*$/.test(callee)) return true;
  }
  return false;
}

export function findMediaLoader(source) {
  if (source.length > 3000000) return null;
  const { plain, names } = revealNames(source);
  const media = [...plain.matchAll(FILE_STRING)].filter((m) => !SCRIPT_ENDING.test(m[1])).slice(0, 2000).filter((m) => READERS.test(plain.slice(Math.max(0, m.index - 220), m.index)));
  if (!media.length) return { names, file: null };
  const partner = matchParens(plain);
  const opens = [...partner.keys()].sort((a, b) => a - b);
  for (const match of media) {
    const file = match[0].slice(1, -1);
    if (runsResult(plain, match.index, partner, opens)) return { names, file };
    const lineStart = plain.lastIndexOf("\n", match.index) + 1;
    const holder = plain.slice(lineStart, match.index).match(/(?:local\s+|const\s+|let\s+|var\s+)?([A-Za-z_$][\w$]*)\s*=\s*[^=]/)?.[1];
    if (!holder) continue;
    const uses = new RegExp(`(?<![\\w$.])${holder.replace(/\$/g, "\\$")}(?![\\w$])`, "g");
    uses.lastIndex = match.index + match[0].length;
    for (let use = uses.exec(plain), n = 0; use && n < 50; use = uses.exec(plain), n++) {
      if (runsResult(plain, use.index, partner, opens)) return { names, file };
    }
  }
  return { names, file: null };
}

export function hasCodeInside(bytes) {
  const size = 16384;
  for (let from = 0; from < bytes.length; from += size - 2048) {
    const piece = bytes.subarray(from, from + size);
    const text = toLatin1(piece).replace(/\0|\\|\.\+/g, "");
    if (CODE_WORDS.filter((word) => word.test(text)).length >= 3) return /<\/?(?:html|script|body|head|div)\b/i.test(toLatin1(bytes.subarray(Math.max(0, from - 100000), from + 100000))) ? "page" : "code";
    if (from > 64 * 1024 * 1024) break;
  }
  return null;
}

function endOfPicture(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 8; at + 12 <= bytes.length;) {
      const next = at + 12 + view.getUint32(at);
      if (view.getUint32(at + 4) === 0x49454e44) return next;
      at = next;
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) for (let at = bytes.length - 2; at > 1; at--) if (bytes[at] === 0xff && bytes[at + 1] === 0xd9) return at + 2;
  return -1;
}

export function textBehindPicture(bytes) {
  const end = endOfPicture(bytes);
  if (end < 0 || bytes.length - end < 1000) return 0;
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(end, end + 200000), { stream: true }); } catch { return 0; }
  const odd = text.match(/[\0-\x08\x0b\x0c\x0e-\x1f]/g)?.length ?? 0, gaps = text.match(/\s/g)?.length ?? 0;
  return odd > text.length / 100 || gaps > text.length / 30 || /^\s*<[?!a-z]/i.test(text) || new Set(text.slice(0, 4000)).size < 12 ? 0 : bytes.length - end;
}
