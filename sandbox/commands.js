import { fileFrom, readZip } from "./downloads.js";

const words = (line) => [...line.matchAll(/(?:"((?:\\"|[^"])*)"|'([^']*)'|[^\s"'])+/g)].map((m) => m[0].replace(/\\"/g, "\0").replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b).replace(/\0/g, '"'));
const nameOf = (word = "") => word.split(/[\\/]/).pop().toLowerCase().replace(/\.(?:exe|com)$/, "");
const WEB = /^(?:https?|ftp):\/\//i;
const lastName = (url) => url.replace(/[?#].*$/, "").split("/").pop() || "index.html";

const ALONE = "[^-HAuebcmrwEDCPQtyYzUodFTX]*";
const DETOUR = new RegExp(`^(?:-${ALONE}[xK]|--(?:prox|prepro|socks|reso|connect-to(?:=|$)|conf|unix-|abstract-|doh|dns-))`), HEADER = new RegExp(`^(?:-${ALONE}H|--header=?)([\\s\\S]*)$`);
export const isDetour = (args) => args.some((arg, i) => { const header = HEADER.exec(arg); return DETOUR.test(arg) || Boolean(header) && /^\s*(?:host\s*[:;]|@)/i.test(header[1] || (args[i + 1] ?? "")); });

function download(pc, url, to) {
  pc.send(`GET ${url}`);
  const known = pc.replies?.get(url);
  pc.write(to, known === undefined ? fileFrom(url, pc.trusts(url)) : typeof known === "string" ? new TextEncoder().encode(known) : known);
  if (!pc.trusts(url) && /\.(?:exe|dll|scr|com|bat|cmd|ps1|vbs|js|jar|py|pyw|pyd|msi)$/i.test(to)) pc.fetched.add(pc.normalize(to).split("\\").pop().toLowerCase());
}
function extract(pc, from, to) {
  const file = pc.lookup(from);
  if (!file) return;
  const list = readZip(file.data);
  if (list.length) pc.log("file", "Unpacked an archive", `${file.path} -> ${pc.normalize(to)}`);
  for (const [name, data] of list) pc.write(`${to}\\${name}`, data);
}
function sendFile(pc, url, value) {
  const path = value.match(/^(?:[\w.-]+=)?@(.+?)(?:;.*)?$/)?.[1], data = path ? pc.read(path) : null;
  return data ?? value;
}

function curl(pc, args) {
  let to = null, method = "GET";
  const urls = [], sent = [];
  if (isDetour(args)) pc.detour = true;
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (WEB.test(arg)) urls.push(arg);
    else if (/^(?:-o|--output)$/.test(arg)) to = args[++i];
    else if (/^-[a-zA-Z]*o$/.test(arg)) to = args[++i];
    else if (/^(?:-O|--remote-name|-[a-zA-Z]*O)$/.test(arg)) to = "";
    else if (/^(?:-d|--data(?:-\w+)*|-F|--form(?:-string)?)$/.test(arg)) sent.push(args[++i] ?? "");
    else if (/^(?:-T|--upload-file)$/.test(arg)) sent.push(`@${args[++i] ?? ""}`);
    else if (/^(?:-X|--request)$/.test(arg)) method = args[++i] ?? method;
    else if (/^(?:-H|--header|-A|--user-agent|-u|--user|-e|-b|-c|-m|--max-time|--connect-timeout|--retry|-x|--proxy)$/.test(arg)) i++;
  }
  for (const url of urls) {
    if (sent.length) for (const part of sent) pc.send(`${method === "GET" ? "POST" : method} ${url}`, sendFile(pc, url, part));
    else if (to !== null) download(pc, url, to || lastName(url));
    else pc.send(`${method} ${url}`);
  }
}

const quoted = "(?:\"([^\"]+)\"|'([^']+)'|([^\\s;|)]+))";
const pick = (code, expression) => { const m = code.match(new RegExp(expression, "i")); return m ? m.slice(1).filter((v) => v !== undefined) : null; };
function powershell(pc, code, depth) {
  const variables = new Map([...code.matchAll(/\$(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3]]));
  const full = code.replace(/\$env:(\w+)/gi, (whole, name) => pc.env(name) ?? whole).replace(/\$(\w+)/g, (whole, name) => variables.get(name.toLowerCase()) ?? whole);
  const files = pick(full, `DownloadFile\\(\\s*${quoted}\\s*,\\s*${quoted}`);
  if (files) download(pc, files[0], files[1]);
  const web = pick(full, `(?:Invoke-WebRequest|\\biwr|\\bwget|\\bcurl|Invoke-RestMethod|\\birm|Start-BitsTransfer)\\b[^;|]*?(https?://[^\\s"';|)]+)`), out = pick(full, `-(?:OutFile|Destination)\\s+${quoted}`);
  if (web && out) download(pc, web[0], out[0]); else if (web && !files) pc.send(`GET ${web[0]}`);
  if (/\b(?:iex|Invoke-Expression)\b/i.test(full) && /DownloadString|DownloadData|\birm\b|\biwr\b|Invoke-(?:WebRequest|RestMethod)/i.test(full)) pc.log("remote-code", "Downloaded code and ran it right away", full.slice(0, 600), 3);
  const archive = pick(full, `Expand-Archive\\s+(?:-(?:Literal)?Path\\s+)?${quoted}`), place = pick(full, `-DestinationPath\\s+${quoted}`) ?? pick(full, `Expand-Archive\\s+(?:"[^"]+"|'[^']+'|\\S+)\\s+${quoted.replace("[^\\\\s;|)]+", "[^-\\\\s;|)][^\\\\s;|)]*")}`);
  if (archive) extract(pc, archive[0], place?.[0] ?? archive[0].replace(/\.\w+$/, ""));
  const zip = pick(full, `ExtractToDirectory\\(\\s*${quoted}\\s*,\\s*${quoted}`);
  if (zip) extract(pc, zip[0], zip[1]);
  const start = pick(full, `(?:Start-Process|\\bsaps|\\bstart)\\s+(?:-FilePath\\s+)?${quoted}`);
  if (start && !/^-/.test(start[0]) && depth < 3) pc.run(`"${start[0]}" ${(pick(full, `-ArgumentList\\s+${quoted}`) ?? [""])[0]}`.trim(), depth + 1);
}

const PIP = /(?:^|[\\/"\s])(?:python\w*(?:\.exe)?"?\s+.*(?:"?-m"?\s+"?pip"?\s|get-pip\.py)|pip3?(?:\.exe)?"?\s+"?install)/i;
export const performsItself = (command) => PIP.test(command);
const plainName = (name) => name.toLowerCase().replace(/[-_.]+/g, "-");
function installPackages(pc, args) {
  const from = args.indexOf("install"), wanted = [];
  if (from < 0) return;
  for (let i = from + 1; i < args.length; i++) {
    if (/^(?:-r|--requirement)$/.test(args[i])) { const list = pc.lookup(args[++i] ?? ""); if (list) for (const line of new TextDecoder().decode(list.data).split(/\r?\n/)) if (/^[\w.-]+/.test(line.trim())) wanted.push(line.trim()); } else if (/^(?:-t|--target|-i|--index-url|--extra-index-url|--find-links|-f|--prefix)$/.test(args[i])) i++; else if (/^[\w.-]+/.test(args[i])) wanted.push(args[i]);
  }
  pc.log("process", "Installed Python add-ons", wanted.slice(0, 40).join(", "));
  const home = pc.normalize(args[0]).replace(/\\(?:Scripts\\)?[^\\]+$/i, ""), done = new Set();
  while (wanted.length) {
    const name = plainName(wanted.shift().match(/^[\w.-]+/)?.[0] ?? ""), wheel = pc.packages?.get(name);
    if (done.has(name) || !wheel) continue;
    done.add(name);
    for (const [path, data] of readZip(wheel)) {
      const place = path.replace(/^[^/]+\.data\/(?:platlib|purelib)\//, "");
      if (/^[^/]+\.data\//.test(place)) continue;
      const full = pc.normalize(`${home}\\Lib\\site-packages\\${place}`);
      pc.files.set(full.toLowerCase(), { path: full, data });
      if (/\.dist-info\/METADATA$/.test(path)) for (const [, need] of new TextDecoder().decode(data).matchAll(/^Requires-Dist: ([^;\r\n]+)$/gm)) wanted.push(need);
    }
  }
}

export function perform(pc, command, depth = 0) {
  if (depth > 3 || command.length > 40000) return;
  const args = words(pc.expand(command)), tool = nameOf(args[0]);
  if (performsItself(command)) { installPackages(pc, args); return; }
  if (/\.(?:bat|cmd)$/i.test(args[0] ?? "")) {
    const script = pc.lookup(args[0]), lines = script ? new TextDecoder().decode(script.data.subarray(0, 200000)).split(/\r?\n/) : [];
    for (const line of lines.slice(0, 400)) { const step = line.trim().replace(/^@/, "").replace(/%~?[0f]?1\b/g, args[1] ?? ""); if (step && !/^(?:rem\b|::|:|echo\b|setlocal|endlocal|if\b|goto\b|exit\b|set\b|pause|cls|title\b|color\b|mode\b|chcp\b|timeout\b|\))/i.test(step)) pc.run(step, depth + 1); }
  } else if (tool === "cmd") {
    const inside = pc.expand(command).match(/\/[ckr]\s*([\s\S]+)$/i)?.[1]?.trim().replace(/^"([\s\S]*)"$/, "$1");
    for (const part of inside?.split(/&&|\|\||&|\|/).slice(0, 20) ?? []) if (part.trim()) pc.run(part.trim(), depth + 1);
  } else if (tool === "powershell" || tool === "pwsh") {
    const encoded = command.match(/-e(?:nc|ncodedcommand|c)?\s+([A-Za-z0-9+/=]{16,})/i);
    let code = command;
    if (encoded) try { code = new TextDecoder("utf-16le").decode(Uint8Array.from(atob(encoded[1]), (c) => c.charCodeAt(0))); } catch {}
    const file = args[args.findIndex((a) => /^-f(?:ile)?$/i.test(a)) + 1], script = /\s-f(?:ile)?\s/i.test(command) && pc.lookup(file ?? "");
    powershell(pc, script ? new TextDecoder().decode(script.data.subarray(0, 200000)) : code, depth);
  } else if (tool === "curl" || tool === "wget") curl(pc, args);
  else if (tool === "certutil") {
    const rest = args.slice(1).filter((a) => !/^[-/]/.test(a)), url = rest.find((a) => WEB.test(a));
    if (url) download(pc, url, rest[rest.indexOf(url) + 1] ?? lastName(url));
    else if (/[-/]decode\b/i.test(command) && rest.length > 1) { const file = pc.lookup(rest[0]); if (file) try { pc.write(rest[1], Uint8Array.from(atob(new TextDecoder("latin1").decode(file.data).replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0))); } catch {} }
  } else if (tool === "bitsadmin") { const at = args.findIndex((a) => WEB.test(a)); if (at > 0 && args[at + 1]) download(pc, args[at], args[at + 1]); } else if (tool === "tar") {
    const file = args[args.findIndex((a) => /^-?[a-z]*x[a-z]*f$/.test(a)) + 1] ?? args[args.indexOf("-f") + 1], to = args[args.indexOf("-C") + 1];
    if (file && /\bx|-x/.test(args[1] ?? "")) extract(pc, file, args.includes("-C") ? to : pc.normalize("."));
  } else if (tool === "copy" || tool === "xcopy") { const rest = args.slice(1).filter((a) => !/^\//.test(a)); if (rest.length > 1) pc.copy(rest[0], pc.isDirectory(rest[1]) ? `${rest[1]}\\${rest[0].split("\\").pop()}` : rest[1]); } else if (tool === "move") { const rest = args.slice(1).filter((a) => !/^\//.test(a)); if (rest.length > 1 && pc.copy(rest[0], rest[1])) pc.remove(rest[0]); } else if (tool === "mkdir" || tool === "md") { if (args[1]) pc.makeDirectory(args[1]); } else if (tool === "del" || tool === "erase") { for (const path of args.slice(1)) if (!/^\/|\*/.test(path)) pc.remove(path); } else if (tool === "start") { const rest = args.slice(1).filter((a) => a && !/^\/\w+$/.test(a)); if (rest.length) pc.run(rest.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" "), depth + 1); } else if (tool === "reg" && /^add$/i.test(args[1] ?? "")) {
    const value = (flag) => { const at = args.findIndex((a) => a.toLowerCase() === flag); return at < 0 ? undefined : args[at + 1]; };
    pc.setRegistry(args[2] ?? "", value("/v") ?? "", value("/d") ?? "");
  }
}
