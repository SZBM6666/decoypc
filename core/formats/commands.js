import { base64Runs } from "../decoders.js";
import { unpackAny } from "./inflate.js";

const MAX_CLEAN = 3 * 1024 * 1024;
const TELLTALE = [
  ["Invoke-Expression", /\bInvoke-Expression\b|\bIEX\b/i], ["DownloadString", /\bDownload(?:String|File|Data)\b/i], ["FromBase64String", /\bFromBase64String\b/i],
  ["AMSI", /\bamsi(?:Utils|InitFailed|ScanBuffer)\b/i], ["powershell", /\bpowershell\b/i], ["mshta", /\bmshta\b/i], ["WScript.Shell", /\bWScript\.Shell\b/i],
  ["MSXML2.XMLHTTP", /\bXMLHTTP\b/i], ["ADODB.Stream", /\bADODB\.Stream\b/i], ["VirtualAlloc", /\bVirtualAlloc\b/i],
];
const ADDRESS = /https?:\/\/[\w.-]+\.\w+/i;

const readable = (text) => {
  let good = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if ((c >= 32 && c < 127) || c === 9 || c === 10 || c === 13) good++;
  }
  return text.length > 3 && good / text.length > 0.9;
};
const toBytes = (binary) => Uint8Array.from(binary, (c) => c.charCodeAt(0));
const toBinary = (bytes) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};

export function textFromBytes(bytes) {
  let zeros = 0;
  const sample = Math.min(bytes.length, 400);
  for (let i = 1; i < sample; i += 2) if (!bytes[i]) zeros++;
  if (bytes[0] === 0xff && bytes[1] === 0xfe || (sample >= 6 && zeros > sample * 0.35)) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return toBinary(bytes);
}

function decodeBase64(text) {
  try {
    return toBytes(atob(text.replace(/\s+/g, "").replace(/=+$/, "")));
  } catch {
    return null;
  }
}

const number = (text) => (/^(?:0x|&h)/i.test(text) ? parseInt(text.slice(2), 16) : parseInt(text, 10));
const quoted = (text, quote = "'") => quote + text.replaceAll(quote, "") + quote;
const joinNumbers = (list) => {
  const values = (list.match(/(?:0x|&h)[0-9a-f]+|\d+/gi) ?? []).map(number);
  return values.length && values.every((v) => v < 65536) ? String.fromCharCode(...values.slice(0, 60000)) : null;
};

function cleanCommon(text) {
  return text
    .replace(/(["'])[ \t]{0,20}(?:_[ \t]*\r?\n[ \t]{0,40})?[+&][ \t]{0,20}(?:_?[ \t]*\r?\n[ \t]{0,40})?(["'])/g, "");
}

function cleanPowerShell(text) {
  return cleanCommon(text
    .replace(/`(?=[a-z])/gi, "")
    .replace(/((?:\[char\]\s{0,4}(?:0x[0-9a-f]{1,4}|\d{1,5})\s{0,4}\+?\s{0,4}){2,})/gi, (all) => { const out = joinNumbers(all.replace(/\[char\]/gi, "")); return out === null ? all : quoted(out); })
    .replace(/\[char\[\]\]\s{0,4}\(([\d\s,xa-f]{5,60000})\)/gi, (all, list) => { const out = joinNumbers(list); return out === null ? all : quoted(out); })
    .replace(/\(([\d\s,]{5,60000})\)\s{0,4}\|\s{0,4}(?:%|foreach(?:-object)?)\s{0,4}\{\s{0,4}\[char\]/gi, (all, list) => { const out = joinNumbers(list); return out === null ? all : `${quoted(out)} | % {`; })
    .replace(/["']((?:\{\d{1,3}\}){2,400})["']\s{0,4}-f\s{0,4}((?:["'][^"'\r\n]{0,400}["']\s{0,4},?\s{0,4}){2,400})/gi, (all, layout, list) => {
      const parts = [...list.matchAll(/(["'])([^"'\r\n]{0,400})\1/g)].map((m) => m[2]);
      return quoted(layout.replace(/\{(\d+)\}/g, (_, n) => parts[n] ?? ""));
    }))
    .replace(/(["'])([^"'\r\n]{4,20000})\1\s{0,4}\.\s{0,4}ToCharArray\(\)/gi, "'$2'")
    .replace(/(["'])([^"'\r\n]{4,20000})\1\s{0,4}\[\s{0,4}-\s{0,4}1\s{0,4}\.\.\s{0,4}-\s{0,4}\(?[^\]\r\n]{1,60}\]/g, (_, q, body) => quoted([...body].reverse().join("")))
    .replace(/(["'])([^"'\r\n]{2,20000})\1((?:\s{0,4}(?:\.replace\s{0,4}\(\s{0,4}["'][^"'\r\n]{1,40}["']\s{0,4},\s{0,4}["'][^"'\r\n]{0,40}["']\s{0,4}\)|-c?replace\s{0,4}["'][^"'\r\n]{1,40}["']\s{0,4},\s{0,4}["'][^"'\r\n]{0,40}["'])){1,20})/gi, (_, q, body, steps) => {
      for (const step of steps.matchAll(/["']([^"'\r\n]{1,40})["']\s{0,4},\s{0,4}["']([^"'\r\n]{0,40})["']/g)) body = body.replaceAll(step[1], step[2]);
      return quoted(body);
    });
}

function cleanVisualBasic(text) {
  return cleanCommon(cleanCommon(text)
    .replace(/\bchrw?\$?\s{0,4}\(\s{0,4}(&h[0-9a-f]{1,4}|\d{1,5})&?\s{0,4}\)/gi, (_, n) => `"${String.fromCharCode(number(n)).replace(/["\r\n]/g, "")}"`)
    .replace(/\bchrw?\$?\s{0,4}\(\s{0,4}(\d{1,5})\s{0,4}([-+])\s{0,4}(\d{1,5})\s{0,4}\)/gi, (_, a, sign, b) => `"${String.fromCharCode(sign === "+" ? +a + +b : +a - +b).replace(/["\r\n]/g, "")}"`))
    .replace(/\bStrReverse\s{0,4}\(\s{0,4}"([^"\r\n]{2,20000})"\s{0,4}\)/gi, (_, body) => quoted([...body].reverse().join(""), '"'))
    .replace(/\bReplace\s{0,4}\(\s{0,4}"([^"\r\n]{2,20000})"\s{0,4},\s{0,4}"([^"\r\n]{1,40})"\s{0,4},\s{0,4}"([^"\r\n]{0,40})"\s{0,4}\)/gi, (_, body, a, b) => quoted(body.replaceAll(a, b), '"'));
}

function cleanBatch(text) {
  const values = new Map([["comspec", "C:\\Windows\\system32\\cmd.exe"], ["systemroot", "C:\\Windows"], ["windir", "C:\\Windows"], ["public", "C:\\Users\\Public"], ["programdata", "C:\\ProgramData"], ["pathext", ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC"], ["os", "Windows_NT"]]);
  let produced = 0;
  const limited = (value) => ((produced += value.length) > MAX_CLEAN * 2 ? "" : value);
  const expand = (line) => line.replace(/([%!])([^%!:\s=][^%!:=\r\n]{0,60})(?::(~-?\d{1,4}(?:,-?\d{1,4})?|[^%!=\r\n]{1,60}=[^%!\r\n]{0,60}))?\1/g, (all, _, name, change) => {
    const value = values.get(name.toLowerCase());
    if (value === undefined) return all;
    if (!change) return limited(value);
    if (change[0] !== "~") { const cut = change.indexOf("="); return limited(value.replaceAll(change.slice(0, cut), change.slice(cut + 1)).slice(0, 20000)); }
    const [from, length] = change.slice(1).split(",").map(Number);
    const start = from < 0 ? Math.max(0, value.length + from) : from;
    return limited(value.slice(start, length === undefined ? undefined : length < 0 ? length : start + length));
  });
  let budget = MAX_CLEAN * 2;
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.includes("^") ? raw.replace(/\^(.)/g, "$1") : raw;
    for (let round = 0; round < 3 && /[%!]/.test(line); round++) {
      const next = expand(line).slice(0, 200000);
      if (next === line) break;
      line = next;
    }
    for (const part of line.split(/&{1,2}/)) {
      const set = part.match(/^\s*@?\s*\(?\s*set\s+"?([^=\s"/][^="]{0,60})=([^"]*)"?/i);
      if (set && values.size < 5000) values.set(set[1].trim().toLowerCase(), set[2].slice(0, 20000));
    }
    budget -= line.length;
    if (budget < 0) break;
    out.push(line);
  }
  return out.join("\n");
}

const VBE_TABLE = "576e7b4a4c410b0b0b0c0c0c4a4c410e0e0e0f0f0f1010101111111212121313131414141515151616161717171818181919191a1a1a1b1b1b1c1c1c1d1d1d1e1e1e1f1f1f2e2d324775307a522156602942715b6a5e382f4933265c3d496258417d3a3429353236655b2039767c5c727a56437f73386b6639634e703345452b6b6868627151594f667809765e62317d44644a23546d7543714a4c417e3a604a4c415e7e53404c407745424a2c27612a485d74722227754b37316f44374e794d3b59524c2f22506f5467266a2a72477d6a6474392d547b202b3f7f2d382e2c774c30675d6e537e6b476c66346f357879255d742130436423264d5a76525b25636c243f482b7b5528787023296941282e34734c0959212a3324447f4e3f6d507755093b5356557c73693a35615f6163654b50465867583b5131574969224f6c6d465a4d6848257c2728365c46703d4a6e24327a79412f373d5f605f4b514f5a20422c366557";
const VBE_ORDER = "0120121221210212021200122102122100212120200120210212001220012021";

function decodeScriptEncoder(text) {
  const layers = [];
  for (let from = text.indexOf("#@~^"); from >= 0 && layers.length < 50; from = text.indexOf("#@~^", from)) {
    const end = text.indexOf("==^#~@", from + 12);
    if (end < 0) break;
    const start = from + 12;
    from = end;
    if (text.slice(start - 2, start) !== "==") continue;
    const body = text.slice(start, Math.max(start, end - 6)).replaceAll("@&", "\n").replaceAll("@#", "\r").replaceAll("@*", ">").replaceAll("@!", "<").replaceAll("@$", "@");
    let index = -1;
    let out = "";
    for (let i = 0; i < body.length; i++) {
      const c = body.charCodeAt(i);
      if (c < 128) index++;
      if ((c === 9 || (c > 31 && c < 128)) && c !== 60 && c !== 62 && c !== 64) {
        const cell = ((c - 9) * 3 + Number(VBE_ORDER[index % 64])) * 2;
        out += String.fromCharCode(parseInt(VBE_TABLE.slice(cell, cell + 2), 16));
      } else out += body[i];
    }
    layers.push(out);
  }
  return layers;
}

const ENCODED_SWITCH = /(?:^|[\s"'])[-/\u2013\u2014]e(?:c|n|nc|nco|ncod|ncode|ncoded|ncodedc|ncodedco|ncodedcom|ncodedcomm|ncodedcomma|ncodedcomman|ncodedcommand)?["']?\s{1,20}["']?([A-Za-z0-9+/]{16,2000000}={0,2})/gi;

export function decodeEncodedCommands(text) {
  const out = [];
  if (!/\be(?:c|nc?|nco[a-z]{0,11})\b/i.test(text) && !/[-/]e\s/i.test(text)) return out;
  for (const match of text.matchAll(ENCODED_SWITCH)) {
    const bytes = decodeBase64(match[1]);
    if (!bytes) continue;
    const plain = new TextDecoder("utf-16le").decode(bytes);
    if (readable(plain)) out.push(plain);
    if (out.length >= 50) break;
  }
  return out;
}

export function decodeCommands(name, text) {
  const result = { layers: [], files: [], hiddenWords: [] };
  const add = (method, plain) => {
    if (plain && plain !== text && plain.length > 3 && !result.layers.some((l) => l.text === plain)) result.layers.push({ method, text: plain });
  };
  if (text.length > 40 * 1024 * 1024) return result;
  for (const plain of decodeEncodedCommands(text)) add("encoded command", plain);
  for (const plain of decodeScriptEncoder(text)) add("encoded script", plain);

  const kind = name.replace(/ \(decoded: [^)]*\)$/, "").match(/\.(\w+)$/)?.[1].toLowerCase() ?? "";
  const isForeign = /^(?:m?js|cjs|ts|py|pyw|lua|luau|php|rb|cs|sh|pth)$/.test(kind) && !/ \(decoded: /.test(name);
  const isBatch = !isForeign && (/^(?:bat|cmd)$/.test(kind) || /^\s*@?echo off/i.test(text) || /\bcmd(?:\.exe)?["']?\s+(?:\/\w\s+)*\/[ck]\b/i.test(text.slice(0, 20000)));
  const isVisualBasic = !isForeign && (/^(?:vbs|vbe|vba|hta|wsf)$/.test(kind) || /\bChrW?\$?\s?\(|\bStrReverse\s?\(|\bCreateObject\s?\(/i.test(text.slice(0, 200000)));
  const isPowerShell = !isForeign && (/^psm?1$/.test(kind) || /\[char|-join|\biex\b|FromBase64String|\bInvoke-|powershell|\$\w+\s?=/i.test(text.slice(0, 200000)));
  if (text.length <= MAX_CLEAN && (isBatch || isVisualBasic || isPowerShell || isForeign)) {
    let clean = isForeign ? cleanCommon(text) : text;
    if (isBatch) clean = cleanBatch(clean);
    if (isVisualBasic) clean = cleanVisualBasic(clean);
    if (isPowerShell) clean = cleanPowerShell(clean);
    if (clean !== text) {
      result.hiddenWords = TELLTALE.filter(([, pattern]) => pattern.test(clean) && !pattern.test(text)).map(([word]) => word);
      if (isForeign && result.hiddenWords.length < 2) result.hiddenWords = [];
      const reveals = result.hiddenWords.length || (ADDRESS.test(clean) && !ADDRESS.test(text));
      if (reveals) add("cleaned-up commands", clean.slice(0, MAX_CLEAN));
      for (const plain of decodeEncodedCommands(clean)) add("encoded command", plain);
    }
    const variables = new Map();
    let calls = 0;
    for (const match of clean.matchAll(/FromBase64String\s{0,4}\(\s{0,4}\(?\s{0,4}(?:["']([A-Za-z0-9+/=\s]{16,3000000})["']|\$(\w{1,60}))/gi)) {
      if (++calls > 2000) break;
      let encoded = match[1];
      if (!encoded) {
        if (!variables.has(match[2]) && variables.size < 40) {
          const start = clean.search(new RegExp(`\\$${match[2]}\\s{0,4}=\\s{0,4}["'][A-Za-z0-9+/]{16}`, "i"));
          variables.set(match[2], start < 0 ? null : clean.slice(start).match(/["']([A-Za-z0-9+/=\s]{16,3000000})["']/)?.[1]);
        }
        encoded = variables.get(match[2]);
      }
      const bytes = encoded && decodeBase64(encoded);
      if (!bytes) continue;
      const around = clean.slice(Math.max(0, match.index - 400), match.index + match[0].length + 400);
      const unpacked = /Gzip|Deflate|Compress/i.test(around) || (bytes[0] === 0x1f && bytes[1] === 0x8b) ? unpackAny(bytes, 16 * 1024 * 1024) : null;
      const content = unpacked ?? bytes;
      if (content[0] === 0x4d && content[1] === 0x5a && content.length > 256) result.files.push({ name: "hidden program.exe", bytes: content });
      else {
        const plain = textFromBytes(content);
        if (readable(plain)) add(unpacked ? "Base64 and compression" : "Base64", plain);
      }
      if (result.layers.length + result.files.length > 60) break;
    }
  }
  if (!result.files.length && /["'`]TV[opqr][A-Za-z0-9+/]{37}/.test(text)) {
    for (const run of base64Runs(text)) {
      if (!/^TV[opqr]/.test(run)) continue;
      const bytes = decodeBase64(run);
      if (!bytes || bytes.length < 256) continue;
      const header = new DataView(bytes.buffer).getUint32(60, true);
      if (header > 0 && header + 4 < bytes.length && bytes[header] === 0x50 && bytes[header + 1] === 0x45) result.files.push({ name: "hidden program.exe", bytes });
      if (result.files.length >= 5) break;
    }
  }
  return result;
}

const REMOTE_COMMAND = /(?:powershell|pwsh|\biex\b|\biwr\b|\birm\b|Invoke-(?:WebRequest|RestMethod|Expression)|curl|wget|certutil|bitsadmin|msiexec|rundll32|regsvr32)[^\n]{0,400}?https?:|mshta(?:\.exe)?["'\s]{1,4}(?:https?:|(?:java|vb)script:|[\w-]+(?:\.[\w-]+)*\.[a-z]{2,10}\/)|(?:DownloadString|\birm\b|\biwr\b|\bcurl\b|\bwget\b)[^\n]{0,400}\|\s{0,4}(?:iex|Invoke-Expression|bash|sh|zsh|cmd)\b/i;

const LURE_COMMAND = /\bnet\s{1,4}use\s{1,4}[^\n]{0,40}(?:https?:|\\\\[\w.-]+@)[^\n]{0,200}|\bfinger(?:\.exe)?\s[^\n|]{0,80}@[^\n|]{3,80}\|\s{0,4}cmd|\bnslookup\b[^\n]{0,160}\|[^\n]{0,200}|conhost(?:\.exe)?\s{1,4}--headless[^\n]{0,200}|\bCache_Data\b[^\n]{0,300}(?:iex|Invoke-Expression|\bstart\b|findstr)|\bmsiexec(?:\.exe)?\s[^\n]{0,60}\/i\s{1,4}["']?(?:https?:|\\\\)?[\w-]+(?:\.[\w-]+)+[/\\][^\n]{0,120}|\brundll32(?:\.exe)?\s{1,4}["']?\\\\[^\n]{3,200}|ProxyCommand=[^\n]{0,200}|SyncAppvPublishingServer[^\n]{0,200}|\\\\[\w.-]+@(?:ssl|\d{2,5})\\[^\s"'<>]{3,200}|\\\\\d{1,3}(?:\.\d{1,3}){3}\\[^\s"'<>]{3,200}\.(?:exe|dll|bat|cmd|vbs|js|hta|msi|ps1)/i;
export const findRemoteCommand = (text) => text.match(REMOTE_COMMAND)?.[0] ?? text.match(LURE_COMMAND)?.[0] ?? decodeEncodedCommands(text).map((t) => t.match(REMOTE_COMMAND)?.[0]).find(Boolean) ?? null;

export function inspectPasteLure(texts) {
  const all = texts.join("\n").slice(0, 8 * 1024 * 1024);
  if (!/clipboard(?:Data)?\s{0,4}(?:\?\.|\.)\s{0,4}(?:writeText|write|setData)|execCommand\s{0,4}\(\s{0,4}["'`]copy/i.test(all)) return [];
  const written = all.match(/clipboard\s{0,4}(?:\?\.|\.)\s{0,4}writeText\s{0,4}\(\s{0,4}(["'`])((?:\\.|(?!\1)[^\\]){1,4000})/)?.[2]?.replace(/\\(.)/g, "$1");
  const command = findRemoteCommand(all) ?? (written && findRemoteCommand(written));
  const words = all.replace(/<[^<>]{1,400}>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\s+/g, " ");
  const opensRun = words.match(/(?:win(?:dows)?(?: key| button| logo key)?|⊞|❖)\s{0,3}(?:key\s{0,3})?(?:["'(]\s{0,2}\W{0,4}\s{0,2}["')])?\s{0,3}(?:\+|and|then|&)\s{0,3}["'“]?\s?[RXrx]\b|(?:Command|⌘|Cmd)\s{0,3}\+\s{0,3}Space|\bopen (?:the )?(?:run dialog|terminal|powershell|command prompt)\b|(?:ctrl|control)\s{0,3}\+\s{0,3}(?:l|e)\b[^.]{0,60}explorer|explorer[^.]{0,60}(?:address bar|(?:ctrl|control)\s{0,3}\+\s{0,3}l\b)/i);
  const pastes = words.match(/(?:ctrl|control|⌘|cmd|command)\s{0,3}(?:\+|and)\s{0,3}["'“]?\s?V\b/i);
  if (!opensRun || !pastes) return [];
  const pretends = words.match(/(?:verify|confirm|prove)[^.!?]{0,40}(?:human|robot)|not a robot|captcha|human verification|verification steps|cloudflare/i);
  const install = /^open/i.test(opensRun[0]) && !pretends;
  if (!command && !pretends || install) return [];
  const signs = [{ id: "paste-lure", evidence: [opensRun[0], pastes[0], command ?? written ?? "It fills your clipboard by itself"] }];
  if (pretends) signs.push({ id: "fake-check", evidence: [pretends[0]] });
  return signs;
}

const REMARKS = [[/\.psm?1$/i, /<#[\s\S]*?#>|^[ \t]*#[^\r\n]*/gm], [/\.(?:bat|cmd)$/i, /^[ \t]*(?:rem\b|::)[^\r\n]*/gim], [/\.vbs$/i, /^[ \t]*(?:'|rem\b)[^\r\n]*/gim], [/\.pyw?$/i, /^[ \t]*#[^\r\n]*/gm]];
export function withoutRemarks(name, text) {
  const kind = REMARKS.find(([ending]) => ending.test(name));
  return kind ? text.replace(kind[1], "") : text;
}
