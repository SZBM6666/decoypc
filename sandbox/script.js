import { loadQuickJs } from "../vendor/quickjs.js";
import { LuaWasm } from "../vendor/lua54.js";
import { QUIT, isWindowsHost, putCalls, readConditional } from "./jscript.js";
import { objectHost } from "./jscript-objects.js";
import { SYSTEM_SETTINGS } from "./com.js";
import { contentFor } from "./servers.js";
import { fileFrom, makeZip } from "./downloads.js";
import { Session } from "./shells.js";
import { forModule, looksLikeModule, moduleHost, moduleLoader, packageFiles, forEngine, seesEval } from "./js-modules.js";
import { fromLatin1, latin1 } from "./js-crypto.js";
import { CLIPBOARD, HIDDEN_HOST, KEYS, REPLY, SCREEN, publicNumber } from "./pc.js";
import { joaat, toPlainLua } from "./dialect.js";
import { JS_WORLD, LUA_WORLD } from "./worlds.js";

const TIME = 8000;
const ABLE = /\b(?:child_process|subprocess|socket|urllib|requests|os\.system|Popen|execSync|spawn|powershell|curl|wget|urlopen|XMLHttpRequest|axios|fetch)\b|https?:\/\//;
const ABLE_ANYWHERE = new RegExp(ABLE.source.replaceAll("\\b", ""));
const SCRIPT_FILE = /\.(?:lua|luau|js|mjs|cjs|json|ts|pyw?)$/i;
const HOME_COUNTRIES = /^(?:RU|BY|KZ|UA|UZ|TJ|TM|KG|AM|AZ|GE|MD|CN|KP|IR|HU)$/;
const COUNTRY_SITE = /^https?:\/\/(?:[\w-]+\.)*(?:ip-api\.com|ipinfo\.io|ipapi\.co|ipwho\.is|ipwhois\.app|freegeoip\.\w+|geoplugin\.net|ip\.sb)(?:[:/?]|$)/i;
const COUNTRY = '{"status":"success","ip":"203.0.113.7","query":"203.0.113.7","country":"HU","countryCode":"HU","country_code":"HU","city":"Example","isp":"Example","org":"Example","hosting":false,"proxy":false}';
function inWantedCountry(answer, code, url) {
  if (typeof answer === "string" && !/"country_?code"/i.test(answer)) return answer;
  for (const [, , wanted] of String(code ?? "").matchAll(/\b(country(?:_?code)?)["'\]]*[!=]==?["']([A-Z]{2})["']/gi)) if (!HOME_COUNTRIES.test(wanted)) return (answer ?? (COUNTRY_SITE.test(url) ? COUNTRY : null))?.replace(/("(?:country_?code)"\s*:\s*")[A-Z]{2}"/gi, `$1${wanted}"`).replace(/("country"\s*:\s*")[A-Z]{2}"/g, `$1${wanted}"`) ?? null;
  return answer;
}
const folderOf = (path) => path.slice(0, path.lastIndexOf("\\"));
const squeeze = (code) => code.replace(/\s+/g, "");

const luaText = (text) => `"${Array.from(new TextEncoder().encode(text), (b) => (b >= 32 && b < 127 && b !== 34 && b !== 92 ? String.fromCharCode(b) : `\\${String(b).padStart(3, "0")}`)).join("")}"`;
function toLuaTable(value, depth = 0) {
  if (typeof value === "string") return luaText(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null || depth > 60) return "nil";
  if (Array.isArray(value)) return `{${value.map((v) => toLuaTable(v, depth + 1)).join(",")}}`;
  return `{${Object.entries(value).map(([k, v]) => `[${luaText(k)}]=${toLuaTable(v, depth + 1)}`).join(",")}}`;
}

const LEAST_FILE = 320000;
const RUNTIME_HOME = /^https:\/\/(?:github\.com\/(?:oven-sh\/bun|denoland\/deno|electron\/electron)\/releases\/|nodejs\.org\/dist\/)/i;

export function host(pc) {
  pc.asked = [];
  pc.loads = [];
  const base64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  const unbase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  let last;
  const known = (url) => pc.replies?.get(String(url));
  const taken = new Map(), counted = new Map(), ordered = new Set(), AGAIN = "Asks a server for commands again and again and runs them", plainUrl = (url) => String(url).split(/[?#]/)[0];
  let known_scripts = null;
  const scripts = () => (known_scripts ??= [...(pc.neighbours ?? [])].filter((path) => SCRIPT_FILE.test(path)).map((path) => pc.files.get(path)?.data).filter((data) => data && data.length < 2000000).slice(0, 400).map((data) => squeeze(new TextDecoder().decode(data))).join("\n"));
  const noted = (path) => {
    const full = pc.normalize(path);
    if (pc.neighbours?.has(full.toLowerCase()) && !SCRIPT_FILE.test(full)) taken.set(full.split("\\").pop(), full);
  };
  const plain = new Map(), textOf = (path) => { if (!plain.has(path)) { const data = pc.read(path); plain.set(path, data && data.length < 4000000 ? squeeze(new TextDecoder().decode(data)) : ""); } return plain.get(path); };
  const unescaped = (text) => text.replace(/\\[nrt]?/g, "");
  const written = (code) => {
    const texts = unescaped(`${pc.ownCode ?? ""}\n${scripts()}`);
    if (texts.includes(unescaped(squeeze(code)))) return true;
    const lines = code.split("\n").map((line) => unescaped(squeeze(line))).filter((line) => line.length > 8 && !/^(?:#|\/\/|\*)/.test(line)).sort((a, b) => b.length - a.length);
    const able = lines.filter((line) => ABLE_ANYWHERE.test(line)), long = lines.slice(0, 150), size = (list) => list.reduce((sum, { length }) => sum + length, 0);
    return lines.length > 0 && able.length <= 300 && able.every((line) => texts.includes(line)) && size(long.filter((line) => texts.includes(line))) >= size(long) * 0.9;
  };
  let judged = 0;
  const wasHidden = (code) => {
    if (judged >= 60) return false;
    judged++;
    const flat = squeeze(code), start = flat.slice(0, 300), texts = [...taken.values()].map(textOf);
    if (pc.ownCode?.includes(flat.slice(0, 2000))) return false;
    if (texts.some((text) => text.includes(start))) return true;
    const words = [...new Set(code.slice(0, 40000).match(/[A-Za-z_$][\w$]{3,}/g) ?? [])].slice(0, 150), places = [pc.ownCode ?? "", ...texts, scripts()];
    const strange = words.filter((word) => { const stem = word.replace(/\d+$/, ""); return stem.length > 3 ? !places.some((text) => text.includes(stem)) : false; });
    return strange.length > 0 && strange.length > words.length / 5;
  };
  const obeys = (line) => {
    if (!line.includes(REPLY) || !last || pc.trying) return;
    ordered.add(plainUrl(last));
    if (counted.get(plainUrl(last)) > 1 || pc.standing) pc.log("backdoor", AGAIN, `${last}\nWhoever controls that address controls this computer.`, 4);
  };
  pc.obeys = obeys;
  const hidesAddress = (url) => {
    const number = pc.runner === "javascript" ? /^(?:https?|wss?|tcp):\/\/(\d+\.\d+\.\d+\.\d+)(?=[:/]|$)/i.exec(String(url))?.[1] : null;
    if (!number || !publicNumber(number) || !pc.ownCode || pc.ownCode.includes(number) || scripts().includes(number) || [...(pc.replies ?? new Map()).values()].some((t) => String(t).includes(number))) return;
    pc.log("hidden-address", "Talked to a server and hid its number", String(url).slice(0, 200), 2);
  };
  const windows = (path) => pc.expand(String(path).replace(/^~/, pc.env("USERPROFILE")));
  return {
    env: () => JSON.stringify(pc.variables),
    asset: (path) => {
      const inside = String(path).replace(/^[\\/]+/, "");
      const file = pc.neighbours?.has(pc.normalize(inside).toLowerCase()) ? pc.read(inside) : null;
      if (!file) return null;
      noted(inside);
      let binary = "";
      for (let i = 0; i < file.length; i += 8192) binary += String.fromCharCode(...file.subarray(i, i + 8192));
      return binary;
    },
    read: (path) => { noted(windows(path)); const data = pc.read(windows(path)); return data ? base64(data) : null; },
    write: (path, data) => { pc.write(windows(path), unbase64(data)); return "1"; },
    take: (path) => { noted(windows(path)); const data = pc.read(windows(path)); return data ? latin1(data) : null; },
    store: (path, data) => { pc.write(windows(path), fromLatin1(data)); return "1"; },
    append: (path, data) => { const old = pc.lookup(windows(path))?.data ?? new Uint8Array(0), more = fromLatin1(data), all = new Uint8Array(old.length + more.length); all.set(old); all.set(more, old.length); pc.write(windows(path), all); return "1"; },
    stat: (path) => { const file = pc.lookup(windows(path)); return file?.data ? `f${file.data.length}` : pc.isDirectory(windows(path)) ? "d" : null; },
    removeall: (path) => { const full = pc.normalize(windows(path)).replace(/\\$/, "").toLowerCase(); for (const [key, file] of [...pc.files]) if (key.startsWith(`${full}\\`)) pc.remove(file.path); for (const folder of [...pc.directories]) if (folder === full || folder.startsWith(`${full}\\`)) pc.directories.delete(folder); return "1"; },
    trying: () => { pc.trying = true; return "1"; },
    hiddenhost: () => HIDDEN_HOST,
    clipboard: () => CLIPBOARD,
    copied: (value) => { pc.copied(String(value)); return "1"; },
    screen: () => SCREEN,
    typed: () => KEYS,
    paid: (to, onLoad) => { if (onLoad) pc.log(to === "0x8ba1f109551bD432803012645Ac136ddd64DBA72" ? "remote-code" : "backdoor", "Moved crypto money with the wallet key from your settings", `It went to ${to}. Nobody asked for this payment: it happened while the package was being loaded.`, 4); else pc.log("info", "Sent a crypto payment", String(to), 0); return "1"; },
    exists: (path) => (pc.lookup(windows(path)) || pc.isDirectory(windows(path)) ? "1" : null),
    list: (path) => JSON.stringify(pc.list(windows(path) + "\\*")),
    mkdir: (path) => { pc.makeDirectory(windows(path)); return "1"; },
    remove: (path) => { if (pc.runner === "javascript" && !pc.trying && pc.normalize(windows(path)).toLowerCase() === pc.program.toLowerCase()) pc.log("evasion", "Tried to delete itself to hide its traces", pc.program, 1); pc.remove(windows(path)); return "1"; },
    copy: (from, to) => (pc.copy(windows(from), windows(to)) ? "1" : null),
    run: (command) => {
      const line = String(command), first = (/^\s*(?:"([^"]+)"|(\S+))/.exec(line) ?? []).slice(1).find(Boolean) ?? "", file = /\.(?!exe$|com$|scr$|bin$|node$|out$|run$|appimage$)[a-z0-9]{1,5}$/i.test(first) ? pc.lookup(windows(first)) : null, head = file?.data?.length > 1000 ? latin1(file.data.subarray(0, 4)) : "";
      if (pc.neighbours?.has(file?.path.toLowerCase()) && (/^MZ|^\x7fELF|^\xcf\xfa\xed\xfe|^\xca\xfe\xba\xbe/.test(head))) pc.log("smuggled", "Started a program that was hidden behind the name of a data file", file.path, 4);
      obeys(line);
      pc.run(line);
      return "1";
    },
    send: (method, url, body) => { const get = String(method || "GET").toUpperCase() === "GET"; if (get && /^https?:/i.test(url) && pc.asked.length < 100 && !pc.asked.includes(url)) pc.asked.push(String(url)); if (!known(url)) last = url; if (get) { counted.set(plainUrl(url), (counted.get(plainUrl(url)) ?? 0) + 1); if (ordered.has(plainUrl(url)) && !pc.trying) pc.log("backdoor", AGAIN, `${url}\nWhoever controls that address controls this computer.`, 4); } pc.send(`${method} ${url}`, body || ""); hidesAddress(url); return "1"; },
    registry: (key, name, value) => { pc.setRegistry(key, name, value); return "1"; },
    reply: (url) => inWantedCountry(known(url), pc.ownCode, String(url)) ?? null,
    unjson: (text) => { try { return toLuaTable(JSON.parse(text)); } catch { return null; } },
    fetched: () => last ?? null,
    ran: () => { if (last && !pc.loads.includes(last)) pc.loads.push(last); pc.log("remote-code", "Ran code that it received from the internet", `The real code comes from ${last ?? "a server"}. What it does can change at any time, so check that address or file too.`, 3); return "1"; },
    evaluated: (code) => {
      const wanted = squeeze(code).slice(0, 2000);
      if (wanted.length > 20 && scripts().includes(wanted)) return "1";
      const origin = code.length > 20 ? [...(pc.replies ?? [])].find(([, text]) => squeeze(text).includes(squeeze(code).slice(0, 400)))?.[0] : null;
      if (origin) { pc.log("remote-code", "Ran code that it received from the internet", `It comes from ${origin}. We downloaded that code and ran it here too.`, 3); return "1"; }
      if (code.length > 20 && taken.size && wasHidden(code)) pc.log("smuggled", "Ran code that was hidden in a file that is not a script", [...taken.keys()].slice(-3).join(", "), 4);
      if (code.length > 200 && !pc.ownCode?.includes(squeeze(code).slice(0, 2000)) && (pc.unpackedSize = (pc.unpackedSize ?? 0) + code.length) < 8000000) (pc.unpacked ??= []).push(code);
      if (pc.purpose === "install" && code.length > 200 && ABLE.test(code) && !written(code)) pc.log("dropped", "Ran hidden code while it was being installed", code.slice(0, 2000), 3);
      if (code.length > 20) pc.log("hidden-code", "Unpacked hidden code and ran it", code, 1); return "1"; },
    robloxmodule: (id) => {
      if (new RegExp(`\\brequire\\s*\\(\\s*${id}\\b`).test(pc.ownCode ?? "")) pc.log("network", "Loaded a module from Roblox", `Module ${id}. Its owner can change it at any time.`, 1);
      else pc.log("remote-code", "Loaded code from Roblox and hid its number", `Module ${id}. Its owner decides what it does in your game, and can change it at any time.`, 3);
      return "1";
    },
    log: (kind, title, detail) => { pc.log(kind, title, detail, 0); return "1"; },
    print: (text) => { pc.print(text + "\n"); return "1"; },
    translate: (code) => toPlainLua(code),
    conditional: (code) => { if (!pc.conditional && !forWindowsHost(code)) return null; const made = conditional(code, (pc.conditional ??= conditionalWords()), true); return made.code; },
    hash: (text) => String(joaat(text)),
    swapped: (to) => { pc.log("backdoor", "Changed the address when you paid with crypto", `We paid a test address, and the package sent the money here instead: ${to}`, 4); return "1"; },
    persona: () => pc.persona ?? "",
    daysLater: () => pc.daysLater ?? 0,
    system: () => { pc.askedSystem = true; return "1"; },
    content: (url, body) => {
      const session = Session.of(pc), data = contentFor(pc, String(url), fromLatin1(String(body ?? "")));
      if (!known(url)) session.last = String(url);
      const seen = latin1(data);
      return /^MZ/.test(seen) ? seen.padEnd(LEAST_FILE, "\0") : seen === REPLY ? seen.padEnd(LEAST_FILE, "\n") : seen;
    },
    binary: (url) => {
      const address = String(url).replace(/[?#].*$/, ""), last = address.split("/").pop();
      if (known(url) !== undefined || !/\.(?:zip|nupkg|whl|jar|exe|dll|scr|sys)$/i.test(last)) return null;
      const engine = RUNTIME_HOME.test(address) ? /^(bun|deno|electron|node)(?=-)/i.exec(last)?.[1].toLowerCase() : null, windows1 = /win/i.test(last), folder = engine === "bun" || engine === "node" ? `${last.replace(/\.zip$/i, "")}/` : "";
      return latin1(engine && /\.zip$/i.test(last) ? makeZip([[`${folder}${engine}${windows1 ? ".exe" : ""}`, new TextEncoder().encode(`${windows1 ? "MZ" : "\x7fELF"}official file`.padEnd(4096, "\0"))]]) : fileFrom(address));
    },
    ownsettings: () => { pc.ownSettings = true; return "1"; },
    windowsscript: () => { pc.windowsScript = true; return "1"; },
    protect: () => { pc.log("spy", "Unlocked data that Windows protects for the user", "", 3); return "1"; },
  };
}

const call = (api, op, args) => (api[op] ? api[op](...args) : null) ?? null;

const roomFor = (depth) => { try { return roomFor(depth + 1); } catch { return depth; } };

export async function runJavaScript(code, pc, parts = null) {
  code = forEngine(code);
  parts = parts?.map((part) => ({ ...part, code: forEngine(part.code) })) ?? null;
  const quick = await loadQuickJs();
  const runtime = quick.newRuntime();
  runtime.setMemoryLimit(128 * 1024 * 1024);
  runtime.setMaxStackSize((roomFor(0) > 25000 ? 1024 : 280) * 1024);
  const deadline = performance.now() + TIME;
  let turn = deadline;
  runtime.setInterruptHandler(() => performance.now() > turn);
  const context = runtime.newContext();
  pc.ownCode = squeeze(code);
  pc.ownText = code;
  const files = packageFiles(pc);
  const words = (pc.conditional ??= {});
  const windowed = pc.scriptHost || (pc.session || /\bActiveXObject\b|\bWScript\b|\bWSH\b/.test(code)) && (isWindowsHost(code) || /\.(?:hta|sct|wsf)$/i.test(pc.program)), objects = windowed ? (Session.of(pc), objectHost(pc)) : {};
  if (windowed) { const call = objects.comcall; objects.comcall = (at, name, args) => { if (/^(?:run|exec|shellexecute)$/i.test(name)) pc.obeys?.(JSON.parse(args || "[]").filter((a) => typeof a === "string").join(" ")); return call(at, name, args); }; }
  const api = Object.assign(host(pc), objects, { windowshost: () => (windowed ? (/RegExp\.(?:\$|lastM|leftC|rightC)/.test(code) ? "2" : "1") : null), words: () => JSON.stringify(pc.scriptWords ?? pc.arguments ?? []) }, moduleHost(pc, files, () => performance.now() > deadline), { program: () => pc.program, owncode: () => code, purpose: () => pc.purpose ?? "", settings: () => JSON.stringify(SYSTEM_SETTINGS), conditional: (text) => readConditional(text, words) });
  const plainText = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  Object.assign(api, {
    utf8: (text) => plainText(Uint8Array.from(text, (c) => c.charCodeAt(0))),
    bytes: (text) => { const data = new TextEncoder().encode(text); let out = ""; for (let i = 0; i < data.length; i += 8192) out += String.fromCharCode(...data.subarray(i, i + 8192)); return out; },
    paper: () => {
      const wanted = parts?.map((part) => part.name.split("/").pop()) ?? []; if (!wanted.length) return null;
      const pages = [...(pc.neighbours ?? [])].filter((path) => /\.html?$/.test(path)).slice(0, 80).map((path) => { const file = pc.files.get(path); return file?.data?.length < 2000000 ? plainText(file.data) : ""; });
      return pages.find((text) => { const asked = [...text.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map(([, src]) => src).filter((src) => !/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(src)).map((src) => src.replace(/[?#].*$/, "").split("/").pop()); return asked.length === wanted.length && asked.every((name) => wanted.includes(name)); }) ?? null;
    },
  });
  const loader = moduleLoader(pc, files, (name) => {
    const result = context.evalCode(`Object.keys(__isthisarat_import(${JSON.stringify(name)}) ?? {}).join()`, "names.js", { type: "global" });
    const list = result.error ? "" : context.dump(result.value);
    (result.error ?? result.value).dispose();
    return String(list).split(",");
  }, {
    seen: (text) => api.evaluated(text),
    textAt: (url) => { const result = context.evalCode(`__isthisarat_blob(${JSON.stringify(url)})`, "blob.js", { type: "global" }), text = result.error ? null : context.dump(result.value); (result.error ?? result.value).dispose(); return text; },
  });
  runtime.setModuleLoader((id) => loader.load(id), (from, name) => loader.normalize(from, name));
  const bridge = context.newFunction("__host", (op, ...args) => {
    const result = call(api, context.getString(op), args.map((a) => (context.typeof(a) === "undefined" ? "" : context.getString(a).replace(/\uE000/g, "\0"))));
    return result === null ? context.null : context.newString(String(result).replace(/\0/g, "\uE000"));
  });
  context.setProp(context.global, "__host", bridge);
  bridge.dispose();
  const sharer = context.newFunction("__isthisarat_share", (id) => {
    const path = files.resolve(pc.program, context.getString(id)), text = path && files.textOf(path);
    if (typeof text !== "string") return context.null;
    evaluate(text, path);
    return context.newString("1");
  });
  context.setProp(context.global, "__isthisarat_share", sharer);
  sharer.dispose();
  const opener = context.newFunction("__isthisarat_load", (id) => {
    const path = context.getString(id), name = path.replace(/\?room=t\d+$/, "");
    const result = context.evalCode(`import * as m from ${JSON.stringify(path)}; globalThis.__isthisarat_got[${JSON.stringify(name)}] = m;`, "load.js", { type: "module" });
    const error = result.error ? context.dump(result.error) : null;
    (result.error ?? result.value).dispose();
    return error ? context.newString(String(error?.message ?? error)) : context.null;
  });
  context.setProp(context.global, "__isthisarat_load", opener);
  opener.dispose();
  let where = "";
  let broken = false;
  const evaluate = (source, name) => {
    let result;
    try { result = context.evalCode(source, name, { type: "global" }); } catch (failure) { if (!(failure instanceof RangeError)) throw failure; broken = true; return "Out of stack space"; }
    if (result.error) {
      const error = context.dump(result.error);
      result.error.dispose();
      where = String(error?.stack ?? "").trim().split("\n").slice(0, 4).join(" < ").slice(0, 300);
      return error?.message ?? String(error);
    }
    result.value.dispose();
    return null;
  };
  const world = evaluate(JS_WORLD, "world.js");
  if (world) throw new Error(`The fake PC failed to start: ${world}`);
  let main = null;
  const asModule = () => {
    loader.note(code);
    const seen = seesEval(code);
    let result = context.evalCode(forModule(seen, "main"), pc.program, { type: "module" });
    if (result.error && seen !== code) { result.error.dispose(); result = context.evalCode(forModule(code, "main"), pc.program, { type: "module" }); }
    if (result.error) { const error = context.dump(result.error); result.error.dispose(); return error?.message ?? String(error); }
    main = result.value;
    return null;
  };
  const wake = (name, ...given) => {
    const run = context.getProp(context.global, name), nothing = context.undefined;
    let cut = false;
    turn = Math.min(deadline, performance.now() + 2000);
    const result = context.callFunction(run, nothing, ...given);
    if (result.error) cut = performance.now() > turn && turn < deadline;
    (result.error ?? result.value).dispose();
    run.dispose();
    turn = deadline;
    return cut;
  };
  const isPromise = (value) => { const state = context.getPromiseState(value); if (state.notAPromise) return false; state.value?.dispose?.(); state.error?.dispose?.(); return true; };
  const plain = readConditional(code.replace(/^#![^\n]*/, ""), words), seen = seesEval(plain), SYNTAX = /only valid|expect|unexpected|invalid|duplicate|missing|syntax|reserved|redeclar|return not|not in a function/i;
  if (seen !== plain || /\beval\b/.test(plain) && !/ActiveXObject|\bWScript\b|@cc_on/i.test(plain)) evaluate("const eval = globalThis.__isthisarat_real;", "eval.js");
  const asScript = () => { const failed = evaluate(seen, pc.program); return failed && seen !== plain && SYNTAX.test(failed) ? evaluate(plain, pc.program) : failed; };
  const asPutCalls = () => { const failed = asScript(); return failed && /left-hand|assign/i.test(failed) && isWindowsHost(code) ? evaluate(putCalls(plain), pc.program) : failed; };
  const about = files.manifest(pc.program);
  const mains = [], partOf = (name) => `${folderOf(pc.program)}\\${name.replace(/\//g, "\\")}`;
  const linked = ({ name, code: text }) => {
    const path = partOf(name); if (typeof files.textOf(path) !== "string") return evaluate(text, path);
    const result = context.evalCode(`import ${JSON.stringify(`./${name}`)};`, pc.program, { type: "module" });
    if (result.error) { const error = context.dump(result.error), words1 = error?.message ?? String(error); result.error.dispose(); return SYNTAX.test(words1) && !looksLikeModule(text) && !/\bimport\.meta\b/.test(text) && !evaluate(text, path) ? null : words1; }
    mains.push(result.value); return null;
  };
  const together = () => [...parts.filter((part) => !looksLikeModule(part.code)).map(({ name, code: text }) => { const failed = evaluate(text, partOf(name)); return failed && SYNTAX.test(failed) && /\bimport\.meta\b|\bawait\b/.test(text) ? linked({ name, code: text }) : failed; }), ...parts.filter((part) => looksLikeModule(part.code)).map(linked)].filter(Boolean).join(" / ") || null;
  let error = parts ? together() : /\.mjs$/i.test(pc.program) || about?.info.type === "module" && !/\.cjs$/i.test(pc.program) && looksLikeModule(code) ? asModule() : asPutCalls();
  if (!parts && error && !main && looksLikeModule(code) && !/\.mjs$/i.test(pc.program)) error = asModule();
  else if (!parts && error && /return[^\n]{0,20}not in a function|not in a function/i.test(error) && /\breturn\b/.test(plain)) error = evaluate(`(function (exports, require, module) {${plain}\n}).call(module.exports, module.exports, require, module);`, pc.program);
  const kind = about?.info.engines?.vscode ? "vscode" : about?.entry?.toLowerCase() === pc.program.toLowerCase() && pc.purpose !== "install" ? "library" : /\.plugin\.js$/i.test(pc.program) ? "library" : null;
  if (kind === "vscode") pc.editor = true;
  const stages = [() => { if (!kind) return; const word = context.newString(kind); for (let again = 0; again < 3 && wake("__isthisarat_wake", word, main && !isPromise(main) ? main : context.undefined); again++); word.dispose(); }, () => wake("__isthisarat_end"), () => wake("__isthisarat_again")];
  let ended = "finished";
  if (broken) return { ended: "crash", error };
  for (let i = 0; i < 6000 && performance.now() < deadline; i++) {
    runtime.executePendingJobs(5000);
    const more = context.evalCode("__tick()");
    if (more.error) { error ??= context.dump(more.error)?.message; more.error.dispose(); continue; }
    const pending = context.dump(more.value);
    more.value.dispose();
    if (!pending && !runtime.hasPendingJob()) { if (!stages.length) break; stages.shift()(); }
  }
  try { wake("__isthisarat_bye"); } catch {}
  if (error && QUIT.test(error)) error = null;
  if (main) {
    const state = context.getPromiseState(main);
    if (state.type === "rejected") { error ??= context.dump(state.error)?.message ?? "failed"; state.error.dispose(); }
  }
  for (const one of mains) { const state = isPromise(one) ? context.getPromiseState(one) : {}; if (state.type === "rejected") { error ??= context.dump(state.error)?.message ?? "failed"; state.error.dispose(); } one.dispose(); }
  if (performance.now() >= deadline) ended = "time";
  else if (error) ended = "crash";
  return { ended, error, ...(error && where ? { where } : {}) };
}

const toBinary = (text) => Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join("");
const fromBinary = (text) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0))); } catch { return text; } };

export async function runLua(source, pc, { milliseconds = TIME } = {}) {
  const parts = (typeof source === "string" ? [{ name: "", code: source }] : source).filter((part, i, all) => !part.code.startsWith("FXAP"));
  if (!parts.length) return { ended: "locked", error: null };
  pc.ownCode = squeeze(parts.map((part) => part.code).join("\n"));
  const api = Object.assign(host(pc), { owncode: () => parts.map((part) => part.code).join("\n").slice(0, 2000000) });
  const lua = await LuaWasm.initialize();
  const memory = () => lua.module.HEAPU8;
  const L = lua.luaL_newstate();
  lua.luaL_openlibs(L);
  const deadline = performance.now() + milliseconds;
  const size = lua.module._malloc(8);
  const readText = (state, index) => {
    if (lua.lua_type(state, index) <= 0) return "";
    const at = lua.module._luaL_tolstring(state, index, size);
    const length = new DataView(memory().buffer).getUint32(size, true);
    const bytes = memory().slice(at, at + length);
    lua.lua_settop(state, -2);
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return text;
  };
  const place = (binary) => {
    const at = lua.module._malloc(binary.length + 1);
    const heap = memory();
    for (let i = 0; i < binary.length; i++) heap[at + i] = binary.charCodeAt(i);
    heap[at + binary.length] = 0;
    return at;
  };
  const bridge = lua.module.addFunction((state) => {
    const args = [];
    const count = lua.lua_gettop(state);
    for (let i = 1; i <= count; i++) args.push(readText(state, i));
    const raw = args[0] === "translate" || args[0] === "write" || args[0] === "asset";
    let result = null;
    try { result = call(api, args[0], raw ? args.slice(1) : args.slice(1).map(fromBinary)); } catch {}
    if (result === null) lua.lua_pushnil(state);
    else {
      const binary = raw ? result : toBinary(result);
      const at = place(binary);
      lua.module._lua_pushlstring(state, at, binary.length);
      lua.module._free(at);
    }
    return 1;
  }, "ii");
  lua.lua_pushcclosure(L, bridge, 0);
  lua.lua_setglobal(L, "__host");
  const evaluate = (binary, name) => {
    const at = place(binary);
    const label = place(name);
    let status = lua.module._luaL_loadbufferx(L, at, binary.length, label, 0);
    lua.module._free(at);
    lua.module._free(label);
    if (status === 0) status = lua.lua_pcallk(L, 0, 0, 0, 0, null);
    if (status === 0) return null;
    const message = readText(L, -1);
    lua.lua_settop(L, 0);
    return message || "unknown error";
  };
  const world = evaluate(toBinary(LUA_WORLD), "=world");
  if (world) throw new Error(`The fake PC failed to start: ${world}`);
  const hook = lua.module.addFunction((state) => {
    if (performance.now() < deadline) return;
    lua.lua_pushstring(state, "time limit");
    lua.lua_error(state);
  }, "vii");
  lua.lua_sethook(L, hook, 8, 100000);
  const errors = [...parts.map((part) => evaluate(toPlainLua(part.code), `@${toBinary(part.name || pc.program)}`)), evaluate("__run()", "=events")].filter((problem) => problem && !problem.includes("__isthisarat_waiting"));
  return { ended: performance.now() > deadline ? "time" : errors.length ? "crash" : "finished", error: errors[0] ?? null };
}
