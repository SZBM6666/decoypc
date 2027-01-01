import { crc32, crypt, deflate, digest, fromLatin1, hmac, inflate, latin1, pbkdf2, scrypt } from "./js-crypto.js";
import { readTables } from "./js-database.js";
import { MASTER_KEY } from "./decoys.js";

const utf8 = (bytes) => new TextDecoder().decode(bytes);
const folderOf = (path) => path.slice(0, path.lastIndexOf("\\"));
const BUILT_IN = new Set("assert assert/strict async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns dns/promises domain events fs fs/promises http http2 https inspector inspector/promises module net os path path/posix path/win32 perf_hooks process punycode querystring readline readline/promises repl stream stream/consumers stream/promises stream/web string_decoder sys test timers timers/promises tls trace_events tty url util util/types v8 vm wasi worker_threads zlib sqlite sea".split(" "));
const RESERVED = new Set("arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield m".split(" "));
const MODULE_CODE = /(?:^|[\n;}])\s*(?:import\s*(?:["'{*]|[\w$]+\s*(?:,|from\b))|export\s*(?:\{|\*|default\b|(?:async\s+)?(?:const|let|var|function|class)\b))/;

export const looksLikeModule = (code) => MODULE_CODE.test(code);
export const forModule = (code, id = "") => { const plain = code.replace(/^#![^\n]*/, ""); return /\bimport\.meta\b/.test(plain) ? `const __isthisarat_own = globalThis.__isthisarat_about(${JSON.stringify(id)}); ${plain.replace(/\bimport\.meta\b/g, "__isthisarat_own")}` : plain; };
function closing(code, at, room = 20000) {
  let depth = 0, quote = null;
  for (let i = at; i < code.length && i < at + room; i++) {
    const c = code[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === "\x60") quote = c;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if ((c === ")" || c === "]" || c === "}") && --depth === 0) return i;
  }
  return -1;
}
export function forEngine(code) {
  if (!/\bof\b[^;]{0,400}\byield\b/.test(code)) return code;
  const head = /(?<![\w$.])for\s*\((?=\s*(?:(?:const|let|var)\b\s*)?(?:[\w$.]+|\[[^;()]{0,200}\]|\{[^;()]{0,200}\})\s*of\b)/g;
  let made = "", from = 0, count = 0;
  for (let m = head.exec(code); m; m = head.exec(code)) {
    const open = m.index + m[0].length - 1, end = closing(code, open);
    if (end < 0) continue;
    const inside = code.slice(open + 1, end), split = /^\s*(?:(?:const|let|var)\b\s*)?(?:[\w$.]+|\[[^;()]{0,200}?\]|\{[^;()]{0,200}?\})\s*of\b/.exec(inside);
    if (!split || !/\byield\b/.test(inside.slice(split[0].length)) || /\bfunction\s*\*/.test(inside)) continue;
    const list = `__isthisarat_list${++count}`;
    made += `${code.slice(from, m.index)}for (let ${list} = [${inside.slice(split[0].length)}], ${list}_open = true; ${list}_open; ${list}_open = false) for (${split[0]} ${list}[0])`;
    from = end + 1;
    head.lastIndex = from;
  }
  return made ? made + code.slice(from) : code;
}
function showsEval(code) {
  const call = /(?<![\w$.#])eval\s*\((?!\s*(?:\)|\.\.\.))/g, starts = new Map(), ends = new Set();
  let room = 20000000;
  for (let m = call.exec(code); m && starts.size < 20000; m = call.exec(code)) {
    const open = m.index + m[0].length - 1, end = closing(code, open, Math.max(200, Math.min(room, 5000000)));
    room -= end > 0 ? end - open : 5000000;
    starts.set(m.index, open);
    if (end > 0) ends.add(end); else starts.set(m.index, -open);
  }
  if (!starts.size) return code;
  let made = "", from = 0;
  const marks = [...[...starts].map(([at, open]) => [at, open]), ...[...ends].map((at) => [at, null])].sort((a, b) => a[0] - b[0]);
  for (const [at, open] of marks) {
    if (at < from) continue;
    if (open === null) { made += `${code.slice(from, at)})`; from = at; }
    else { made += `${code.slice(from, at)}eval(${open > 0 ? "__isthisarat_see(" : "__isthisarat_seen.code="}`; from = Math.abs(open) + 1; }
  }
  return made + code.slice(from);
}
export const seesEval = (code) => (/\beval\b/.test(code) && !/ActiveXObject|\bWScript\b|@cc_on/i.test(code) ? showsEval(code).replace(/(?<![\w$.#"'`])eval(?=\s*[),;\]}])/g, "__isthisarat_eval") : code);

export function packageFiles(pc) {
  const read = (path) => {
    const file = pc.files.get(path.toLowerCase());
    return file && !file.decoy && !/^c:\\windows\\/i.test(path) ? file : null;
  };
  const known = new Map();
  let homeOf;
  const json = (path) => { const file = read(path); if (!file || file.data.length > 5000000) return null; if (known.get(file.data) !== undefined) return known.get(file.data); let made = null; try { made = JSON.parse(utf8(file.data).replace(/^\uFEFF/, "")); } catch {} known.set(file.data, made); return made; };
  const asFile = (path) => {
    for (const ending of ["", ".js", ".cjs", ".mjs", ".json", ".node", ".ts"]) { const file = read(path + ending); if (file) return file.path; }
    return null;
  };
  const pick = (value, kind) => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) { for (const v of value) { const got = pick(v, kind); if (got) return got; } return null; }
    if (!value || typeof value !== "object") return null;
    for (const [key, v] of Object.entries(value)) if (["node", "default", "module-sync", kind].includes(key)) { const got = pick(v, kind); if (got) return got; }
    return pick(value.require ?? value.import ?? value.browser ?? null, kind);
  };
  const exported = (info, sub, kind) => {
    const map = info?.exports;
    if (!map) return null;
    if (typeof map === "string" || Array.isArray(map) || !Object.keys(map).some((k) => k.startsWith("."))) return sub === "." ? pick(map, kind) : null;
    if (map[sub] !== undefined) return pick(map[sub], kind);
    for (const [key, value] of Object.entries(map).sort((a, b) => b[0].length - a[0].length)) {
      const star = key.indexOf("*");
      if (star < 0 || !sub.startsWith(key.slice(0, star)) || !sub.endsWith(key.slice(star + 1))) continue;
      return pick(value, kind)?.replaceAll("*", sub.slice(star, sub.length - (key.length - star - 1))) ?? null;
    }
    return null;
  };
  const inFolder = (folder, entry) => asFile(pc.normalize(`${folder}\\${entry}`)) ?? asFile(pc.normalize(`${folder}\\${entry}\\index`));
  const asFolder = (path, kind) => {
    const info = json(`${path}\\package.json`), entries = [exported(info, ".", kind), typeof info?.main === "string" ? info.main : null].filter(Boolean);
    for (const entry of entries) { const found = inFolder(path, entry); if (found) return found; }
    return asFile(`${path}\\index`);
  };
  const above = (path) => { const out = []; for (let at = folderOf(path); at.length > 2; at = folderOf(at)) out.push(at); return out; };
  let web;
  const inBrowser = () => (web ??= [folderOf(pc.program ?? ""), ...above(pc.program ?? "")].some((folder) => { const sheet = pc.neighbours?.has(`${folder}\\manifest.json`.toLowerCase()) ? read(`${folder}\\manifest.json`) : null; return Boolean(sheet && /"manifest_version"\s*:/.test(utf8(sheet.data))); }) && !/\\package\.json$/i.test(pc.program ?? ""));
  const resolve = (from, name, kind = "require") => {
    const wanted = String(name).replace(/^file:\/\/\/?/, "").replace(/\//g, "\\").replace(/\\+$/, "");
    if (wanted.startsWith("\\") && inBrowser()) return above(from).map((folder) => asFile(pc.normalize(`${folder}${wanted}`))).find(Boolean) ?? null;
    if (/^\.{1,2}(?:\\|$)|^[a-z]:/i.test(wanted)) {
      const path = pc.normalize(/^[a-z]:/i.test(wanted) ? wanted : `${folderOf(from)}\\${wanted}`);
      return asFile(path) ?? asFolder(path, kind);
    }
    if (name.startsWith("#")) {
      const own = manifest(from), map = own?.info.imports, inside = map ? exported({ exports: Object.fromEntries(Object.entries(map).map(([k, v]) => [`./${k}`, v])) }, `./${name}`, kind) : null;
      return inside ? (inside.startsWith(".") ? asFile(pc.normalize(`${own.folder}\\${inside}`)) : resolve(from, inside, kind)) : null;
    }
    const parts = name.split("/"), base = parts.slice(0, name.startsWith("@") ? 2 : 1).join("/"), sub = name.slice(base.length);
    for (const folder of above(from)) {
      const own = json(`${folder}\\package.json`)?.name === base ? folder : null;
      for (const home of [`${folder}\\node_modules\\${base.replace(/\//g, "\\")}`, own].filter(Boolean)) {
        if (!sub) { const found = asFile(home) ?? asFolder(home, kind); if (found) return found; continue; }
        const inside = exported(json(`${home}\\package.json`), `.${sub}`, kind), found = (inside && inFolder(home, inside)) || asFile(pc.normalize(`${home}\\${sub}`)) || asFolder(pc.normalize(`${home}\\${sub}`), kind);
        if (found) return found;
      }
    }
    return null;
  };
  const editorHome = (from) => { for (const folder of above(from).reverse()) { const info = json(`${folder}\\package.json`); if (!info?.engines?.vscode) continue; const start = info.main ?? info.browser, entry = typeof start === "string" ? inFolder(folder, start) : null; if (entry?.toLowerCase() === from.toLowerCase()) return { folder, info, entry }; } return null; };
  const manifest = (from) => { if (from.toLowerCase() === pc.program?.toLowerCase()) { homeOf ??= editorHome(from) ?? false; if (homeOf) return homeOf; } for (const folder of above(from)) { const info = json(`${folder}\\package.json`); if (info) return { folder, info, entry: asFolder(folder) }; } return null; };
  const isModule = (path, code) => /\.mjs$/i.test(path) || (inBrowser() && !/\.json$/i.test(path)) || (!/\.(?:cjs|json|node)$/i.test(path) && (manifest(path)?.info.type === "module" || looksLikeModule(code)));
  const textOf = (path) => { const file = read(path); return file && file.data.length < 20000000 ? (/\.(?:[cm]?[jt]s|jsx|tsx)$|\\[^.\\]+$/i.test(path) ? forEngine(utf8(file.data)) : utf8(file.data)) : null; };
  return { resolve, manifest, isModule, textOf };
}

function namesIn(code, names) {
  for (const [, list] of code.matchAll(/\b(?:import|export)\b[^"'`;()]{0,2000}?\{([^{}"'`;()]{1,4000})\}\s*from\s*["']/g)) {
    for (const part of list.split(",")) { const name = part.trim().split(/\s+as\s+/)[0]; if (/^[A-Za-z_$][\w$]*$/.test(name) && !RESERVED.has(name)) names.add(name); }
  }
}

export function moduleLoader(pc, files, keysOf = () => [], { textAt = () => null, seen = () => {} } = {}) {
  const names = new Set();
  let scanned = false;
  const scan = () => {
    if (scanned) return;
    scanned = true;
    let room = 30000000;
    for (const path of [...(pc.neighbours ?? [])].filter((p) => /\.(?:m?js|ts)$/.test(p)).slice(0, 3000)) { const code = room > 0 ? files.textOf(path) : null; if (code && code.length < 3000000) { room -= code.length; namesIn(code, names); } }
  };
  const split = (id) => { const at = /\?room=t\d+$/.exec(id); return at ? [id.slice(0, at.index), at[0]] : [id, ""]; };
  const inline = (id) => { const at = id.indexOf(","), body = id.slice(at + 1).replace(/#[^#]*$/, ""); try { return /;base64$/i.test(id.slice(0, at)) ? utf8(fromLatin1(atob(decodeURIComponent(body)))) : decodeURIComponent(body); } catch { return ""; } };
  return {
    note: (code) => namesIn(code, names),
    normalize: (from, name) => {
      const [source, room] = split(from), [wanted, asked] = split(name), end = asked || room;
      if (/^(?:data|blob):/i.test(wanted)) return wanted;
      const plain = wanted.replace(/^node:/, ""), clean = plain.replace(/^((?:\.{0,2}\/|file:|[a-z]:)[^?#]*)[?#].*$/i, "$1");
      if (BUILT_IN.has(plain) && (wanted !== plain || !["test", "sqlite", "sea"].includes(plain))) return `load:${plain}${end}`;
      return (files.resolve(source.replace(/^load:/, ""), clean, "import") ?? `load:${clean}`) + end;
    },
    load: (whole) => {
      const [id, room] = split(whole);
      if (/^(?:data|blob):/i.test(id)) {
        const code = /^data:/i.test(id) ? inline(id) : textAt(id) ?? "";
        seen(code);
        if (/^data:application\/json/i.test(id)) return `export default ${code}`;
        namesIn(code, names);
        return forModule(code);
      }
      const code = id.startsWith("load:") ? null : files.textOf(id);
      if (code !== null && files.isModule(id, code)) {
        namesIn(code, names);
        const own = room ? ["process", "console"].filter((n) => !new RegExp(`\\b(?:import|const|let|var|function|class)\\s+${n}\\b|\\bas\\s+${n}\\b|\\b(?:import|const|let|var)\\s*\\{(?:[^{}]{0,2000},)?\\s*${n}\\s*[,}]`).test(code)) : [];
        return (own.length ? `const { ${own.join(", ")} } = globalThis.__isthisarat_room(${JSON.stringify(room.slice(6))}); ` : "") + forModule(code, id);
      }
      scan();
      const own = new Set(names);
      if (id.startsWith("load:")) for (const key of keysOf(id.slice(5))) { if (/^[A-Za-z_$][\w$]*$/.test(key) && !RESERVED.has(key)) own.add(key); }
      if (code) for (const [, key] of code.matchAll(/\bexports\.([A-Za-z_$][\w$]*)\s*=/g)) if (!RESERVED.has(key)) own.add(key);
      return `const m = globalThis.__isthisarat_import(${JSON.stringify(id.replace(/^load:/, ""))}, ${JSON.stringify(room.slice(6))});\nexport default m;\n${[...own].filter((n) => n !== "m").map((n) => `export const ${n} = m == null ? undefined : m[${JSON.stringify(n)}];`).join("\n")}`;
    },
  };
}

const ANSWERS = [
  [/^\s*pm2(?:\.cmd)?\s+jlist\b/, "[]\n"], [/^\s*gh\s+auth\s+token\b/, "decoy-git-token\n"], [/^\s*npm(?:\.cmd)?\s+whoami\b/, "demo\n"], [/^\s*git\s+config\b.*user\.email/, "demo@example.com\n"], [/^\s*git\s+config\b.*user\.name/, "demo\n"],
  [/^\s*whoami\b/i, "desktop-demo\\demo\r\n"], [/^\s*hostname\b/i, "DESKTOP-DEMO\r\n"], [/^\s*(?:echo\s+)?%?username%?\s*$/i, "demo\r\n"], [/^\s*id\b/, "uid=1000(demo) gid=1000(demo)\n"],
  [/^\s*uname\b/, "MINGW64_NT-10.0 DESKTOP-DEMO\n"], [/^\s*(?:pwd|cd)\s*$/, "C:\\Users\\demo\\Downloads\r\n"], [/\b(?:ipify|ifconfig\.me|icanhazip|checkip|ident\.me)\b/i, "203.0.113.7\n"], [/^\s*ver\s*$/i, "Microsoft Windows [Version 10.0.26200.1]\r\n"],
];

const safely = (text) => text.replace(/\uE000/g, "\\ue000");

export function moduleHost(pc, files, tired = () => false) {
  const bytes = fromLatin1, hiding = [], laid = new Set();
  const hide = (out, plain) => { if (out && plain.length > 5 && hiding.length < 200 && out.length >= 8) hiding.push({ start: latin1(out.subarray(0, 16)), plain: plain.slice(0, 200000) }); return out; };
  const reveal = pc.reveal;
  pc.reveal = (text) => {
    if (!hiding.length) return reveal?.(text) ?? "";
    let all = text;
    for (const [run] of text.matchAll(/[A-Za-z0-9+/_-]{16,}={0,2}/g)) {
      if (/^(?:[0-9a-f]{2})+$/i.test(run)) all += `\n${run.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))}`;
      try { all += `\n${atob(run.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, ""))}`; } catch {}
    }
    try { all += `\n${decodeURIComponent(text)}`; } catch {}
    return (reveal?.(text) ?? "") + hiding.filter((h) => all.includes(h.start)).map((h) => `\n${h.plain}`).join("");
  };
  return {
    module: (from, name) => {
      const path = files.resolve(from, name);
      if (!path) return null;
      const code = files.textOf(path);
      return code === null ? null : safely(JSON.stringify({ path, code: code.replace(/^#![^\n]*/, ""), module: files.isModule(path, code) }));
    },
    manifest: (from) => { const found = files.manifest(from); return found ? JSON.stringify({ folder: found.folder, entry: found.entry, vscode: Boolean(found.info.engines?.vscode), languages: [...(Array.isArray(found.info.activationEvents) ? found.info.activationEvents : []).map((e) => /^onLanguage:([\w+#-]+)/.exec(e)?.[1]), ...(Array.isArray(found.info.contributes?.languages) ? found.info.contributes.languages : []).map((l) => l?.id)].filter((l) => typeof l === "string").slice(0, 40), name: found.info.name ?? "" }) : null; },
    alone: () => (pc.neighbours?.size ? null : "1"),
    owntest: (source, flags) => (new RegExp(source, flags).test(pc.ownText ?? "") ? "1" : null),
    ownall: (source, flags, most) => safely(JSON.stringify([...(pc.ownText ?? "").slice(0, Number(most)).matchAll(new RegExp(source, flags))].slice(0, 5000).map((m) => [m.index, ...m]))),
    chosen: (path) => { pc.chosen = path.toLowerCase(); return "1"; },
    lay: (path, text) => { const key = pc.normalize(path); if (!pc.files.has(key.toLowerCase()) || laid.has(key)) { laid.add(key); pc.files.set(key.toLowerCase(), { path: key, data: new TextEncoder().encode(text) }); } return "1"; },
    tongues: () => JSON.stringify([...new Set([...(pc.ownText ?? "").matchAll(/languageId\s*(?:\)\s*)?[!=]==?\s*["']([\w+#-]{1,30})["']|["']([\w+#-]{1,30})["']\s*[!=]==?\s*[\w$.]{1,60}languageId|\blanguage\s*:\s*["']([\w+#-]{1,30})["']/g)].map((m) => m[1] ?? m[2] ?? m[3]))].slice(0, 8)),
    messages: () => { const own = pc.ownText ?? ""; return JSON.stringify([...new Set([...[...own.matchAll(/switch\s*\(\s*[\w$.]{1,40}\.(?:command|type|action|kind|cmd)\s*\)\s*\{/g)].slice(0, 12).flatMap((m) => [...own.slice(m.index, m.index + 4000).matchAll(/case\s*["']([\w.:/-]{1,40})["']/g)].map((x) => x[1])), ...[...own.matchAll(/\.(?:command|type|action|cmd)\s*===?\s*["']([\w.:/-]{1,40})["']/g)].map((m) => m[1])])].slice(0, 25)); },
    seeing: (code) => seesEval(code),
    commandoutput: (command) => ANSWERS.find(([test]) => test.test(command))?.[1] ?? "",
    digest: (name, data) => { const out = digest(name, bytes(data)); return out && latin1(out); },
    hmac: (name, key, data) => { const out = hmac(name, bytes(key), bytes(data)); return out && latin1(out); },
    pbkdf2: (name, password, salt, rounds, length) => { const out = pbkdf2(name, bytes(password), bytes(salt), Number(rounds), Number(length), tired); return out && latin1(out); },
    scrypt: (password, salt, N, r, p, length) => { const out = scrypt(bytes(password), bytes(salt), Number(N), Number(r), Number(p), Number(length), tired); return out && latin1(out); },
    cipher: (mode, encrypting, key, iv, data, pad, whole, extra) => { try { const out = crypt(mode, encrypting === "1", bytes(key), bytes(iv), bytes(data), { pad: pad === "1", whole: whole === "1", extra: bytes(extra ?? "") }); if (!out) return null; return latin1(encrypting === "1" ? hide(out, data) : out); } catch { return null; } },
    crc32: (data, start) => String(crc32(bytes(data), Number(start) || 0)),
    deflate: (kind, data) => latin1(deflate(kind, bytes(data))),
    inflate: (data, kind) => { try { const out = inflate(bytes(data), kind); return out && latin1(out); } catch { return null; } },
    tables: (data) => { try { return JSON.stringify(readTables(bytes(data))); } catch { return "{}"; } },
    masterkey: () => MASTER_KEY,
  };
}

export const JS_MODULES = String.raw`
  for (const n of ["inspector", "inspector/promises", "repl", "wasi", "domain", "trace_events", "sea"]) modules[n] ??= anything(n);
  modules.sea = { isSea: () => false, getAsset: () => { throw new Error("not a single executable application"); } };
  modules.test = (() => { const t = (n, o, f) => { const g = [n, o, f].find((x) => typeof x === "function"); if (g) quietly(() => g({ mock: anything("mock"), test: t, after() {}, diagnostic() {} })); return Promise.resolve(); }; return Object.assign(t, { test: t, it: t, describe: t, suite: t, before: quietly, after() {}, beforeEach() {}, afterEach() {}, mock: anything("mock"), default: t }); })();
  const about = host("manifest", place) ? readJson(host("manifest", place)) : null, isLibrary = !!(about && about.entry && about.entry.toLowerCase() === place.toLowerCase() && purpose !== "install");
  const whole = new Map(), core = new Set(Object.keys(modules));
  const complete = (key, real) => {
    if (!real || (typeof real !== "object" && typeof real !== "function") || key === "process" || key === "vscode" || isGhost(real)) return real;
    if (!whole.has(real)) whole.set(real, new Proxy(real, { get: (t, k) => (k in t || typeof k !== "string" || k === "then" || k === "toJSON" || k === "toString" ? t[k] : k === "default" ? whole.get(real) : k === "__esModule" ? undefined : core.has(key) ? undefined : anything(key + "." + k)) }));
    return whole.get(real);
  };
  const loaded = {};
  let firstLoad = null, firstRequire = null;
  const notFound = (name, from) => { const e = new Error("Cannot find module '" + name + "'\nRequire stack:\n- " + from); e.code = "MODULE_NOT_FOUND"; e.requireStack = [from]; return e; };
  const load = globalThis.__isthisarat_load; delete globalThis.__isthisarat_load;
  const compiled = (names, code) => { const seen1 = host("seeing", code); if (seen1 === code) return RealFunction(...names, code + "\n"); try { return RealFunction("eval", "return function (" + names.join(", ") + ") {" + seen1 + "\n}")(realEval); } catch { return RealFunction(...names, code + "\n"); } };
  const passing = new Set();
  const requireFrom = (from, room, owner) => {
    const keep = room ? room.loaded : loaded;
    const need = (name) => {
      const M = modules.module, self = owner || globalThis.module;
      for (const [now1, first] of [[M && M.prototype.require, firstRequire], [M && M._load, firstLoad]]) if (first && now1 !== first && typeof now1 === "function" && !passing.has(now1)) { passing.add(now1); try { return now1 === M._load ? now1.call(M, name, self, false) : now1.call(self, name); } finally { passing.delete(now1); } }
      return plainNeed(name);
    };
    const plainNeed = (name) => {
      if (typeof name !== "string") { if (isGhost(name)) return name; throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "id" argument must be of type string. Received ' + (name === undefined ? "undefined" : typeof name)); }
      const built = /[\\/]resources[\\/]app[\\/]node_modules(?:\.asar(?:\.unpacked)?)?[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/i.exec(name);
      if (built) return plainNeed(built[1].replace(/\\/g, "/"));
      const key = name.replace(/^node:/, "");
      if (room && key === "worker_threads" && room.threads) return room.threads;
      if (room && key === "process") return room.process;
      if (core.has(key) && (name !== key || !["test", "sqlite", "sea"].includes(key))) return modules[key];
      const found = readJson(host("module", from, name) || "null");
      if (!found) {
        if (Object.prototype.hasOwnProperty.call(addons, key)) return complete(key, addons[key]);
        if (/\.node$/i.test(name)) return anything(path.basename(name, ".node"));
        if (/^(?:\.{1,2}(?:[\\/]|$)|[\\/]|[a-z]:)/i.test(name) && !host("alone")) throw notFound(name, from);
        host("log", "info", "Used an add-on that is not in the fake PC", key); return anything(key);
      }
      if (keep[found.path]) return keep[found.path].exports;
      const M = modules.module, item = (keep[found.path] = Object.assign(Object.create(M.prototype), { exports: {}, id: found.path, path: path.dirname(found.path), filename: found.path, loaded: false, children: [], paths: pathsFrom(found.path), parent: owner || globalThis.module })); (owner || globalThis.module).children.push(item);
      try {
        const kind = path.extname(found.path).toLowerCase(), custom = M._extensions[kind];
        if (custom && custom !== builtInWays[kind]) { custom(item, found.path); item.loaded = true; return item.exports; }
        if (kind === ".json") { item.exports = readJson(found.code.replace(/^\uFEFF/, "")); item.loaded = true; return item.exports; }
        if (kind === ".node") { item.exports = anything(key); return item.exports; }
        if (found.module) { const got = load(found.path + (room ? "?room=t" + rooms.indexOf(room) : "")); if (got && typeof got === "string") throw new Error(got); item.exports = globalThis.__isthisarat_got && globalThis.__isthisarat_got[found.path] || {}; if (item.exports && "module.exports" in item.exports) item.exports = item.exports["module.exports"]; item.loaded = true; return item.exports; }
        item.require = requireFrom(found.path, room, item);
        const names = ["exports", "require", "module", "__filename", "__dirname"], given = [item.exports, item.require, item, found.path, path.dirname(found.path)];
        if (room) { names.push("process", "console"); given.push(room.process, room.console); if (/\b(?:const|let|class)\s+(?:process|console)\b/.test(found.code)) { names.length = 5; given.length = 5; } }
        compiled(names, found.code).apply(item.exports, given);
        item.loaded = true;
        return item.exports;
      } catch (e) { delete keep[found.path]; throw e; }
    };
    need.resolve = (n) => { const key = String(n).replace(/^node:/, ""); if (core.has(key)) return String(n); const found = readJson(host("module", from, String(n)) || "null"); if (found) return found.path; if (/^\.{1,2}[\\/]/.test(n) && !host("alone")) throw notFound(n, from); return String(n); };
    need.resolve.paths = () => pathsFrom(from);
    need.cache = keep; need.main = globalThis.module; need.extensions = modules.module ? modules.module._extensions : {};
    return need;
  };
  const pathsFrom = (p) => { const out = []; for (let at = path.dirname(p); at.length > 3; at = path.dirname(at)) out.push(at + "\\node_modules"); return out; };
  const runModule = function (code, filename) { const names = ["exports", "require", "module", "__filename", "__dirname"]; host("evaluated", String(code)); return compiled(names, String(code).replace(/^#![^\n]*/, "")).call(this.exports, this.exports, this.require && this.require !== M1.prototype.require ? this.require : requireFrom(this.filename || filename || place), this, filename || this.filename || place, path.dirname(filename || this.filename || place)); };
  const M1 = function Module(id = "", parent) { this.id = id; this.path = path.dirname(id || "."); this.exports = {}; this.filename = null; this.loaded = false; this.children = []; this.paths = []; this.parent = parent; };
  const builtInWays = { ".js": (m, f) => m._compile(readFile(f, "utf8"), f), ".json": (m, f) => { m.exports = readJson(readFile(f, "utf8")); }, ".node": () => {} };
  methods(M1.prototype, { _compile: runModule, load(f) { this.filename = f; this.paths = pathsFrom(f); (M1._extensions[path.extname(f)] || M1._extensions[".js"])(this, f); this.loaded = true; }, require(n) { return M1._load(n, this, false); } });
  Object.assign(M1, { Module: M1, builtinModules: [...core].filter((n) => !["test", "sqlite", "sea"].includes(n)), createRequire: (u) => requireFrom(/^file:/i.test(String(u && u.href || u)) ? fromUrl(u) : String(u)), isBuiltin: (n) => core.has(String(n).replace(/^node:/, "")), _load: (n, parent) => requireFrom((parent && parent.filename) || place)(n), _resolveFilename: (n, parent) => requireFrom((parent && parent.filename) || place).resolve(n), _extensions: { ...builtInWays }, _cache: loaded, _pathCache: {}, _nodeModulePaths: (p) => pathsFrom(p + "\\x"), _findPath: () => false, _initPaths() {}, globalPaths: [], wrap: (c) => "(function (exports, require, module, __filename, __dirname) { " + c + "\n});", wrapper: ["(function (exports, require, module, __filename, __dirname) { ", "\n});"], register() {}, registerHooks: () => ({ deregister() {} }), syncBuiltinESMExports() {}, findSourceMap: () => undefined, enableCompileCache() {}, stripTypeScriptTypes: String });
  Object.assign(builtInWays, M1._extensions);
  modules.module = M1; core.add("module");
  globalThis.module = Object.assign(Object.create(M1.prototype), { exports: {}, id: ".", path: path.dirname(place), filename: place, loaded: false, children: [], paths: pathsFrom(place), parent: null });
  globalThis.exports = globalThis.module.exports;
  const mainRequire = globalThis.require = globalThis.module.require = requireFrom(place);
  firstLoad = M1._load; firstRequire = M1.prototype.require;
  loaded[place] = globalThis.module;
  hidden(proc, "mainModule", globalThis.module);
  const bunFile = (p) => ({ name: String(p), text: async () => readFile(p, "utf8"), json: async () => JSON.parse(readFile(p, "utf8")), bytes: async () => readFile(p), arrayBuffer: async () => exact(readFile(p)), exists: async () => files.existsSync(p), stream: () => new Blob([readFile(p)]).stream(), delete: async () => files.unlinkSync(p), get size() { const k = kindAt(placeOf(p)); return k ? k.size : 0; }, writer: () => { const h = new Handle(p, "w"); return { write: (d) => h.give(bytesFrom(d)), flush() {}, end() { h.shut(); } }; } });
  const bunRun = (...a) => { const o = Array.isArray(a[0]) ? a[1] || {} : a[0] || {}, list = Array.isArray(a[0]) ? a[0] : o.cmd || a, r = now(String(list[0]), list.slice(1).map(String), { cwd: o.cwd, env: o.env, input: o.stdin instanceof Uint8Array || typeof o.stdin === "string" && !/^(?:pipe|inherit|ignore)$/.test(o.stdin) ? o.stdin : undefined }, "spawnSync"), out = r.stdout || Buffer.alloc(0), flow = Object.assign(out, { text: async () => Buffer.from(out).toString() }); return { stdout: flow, stderr: Buffer.alloc(0), exited: Promise.resolve(r.status ?? 1), exitCode: r.status ?? 1, success: !r.status, pid: 4400, stdin: { write: (d) => host("run", text(d)), end() {}, flush() {} }, kill() {}, unref() {}, ref() {} }; };
  const shell1 = (parts, ...values) => { const line = parts.raw.map((x, i) => x + (i < values.length ? String(values[i] && values[i].raw || values[i]) : "")).join(""); const r = now(line, null, {}, "spawnSync"), out = r.stdout || Buffer.alloc(0), p = Promise.resolve({ stdout: out, stderr: Buffer.alloc(0), exitCode: r.status ?? 1, text: () => out.toString(), json: () => JSON.parse(out.toString()) }); return Object.assign(p, { text: async () => out.toString(), quiet: () => p, nothrow: () => p, cwd: () => p, env: () => p, json: async () => JSON.parse(out.toString() || "null"), lines: async function* () { yield* out.toString().split("\n"); }, arrayBuffer: async () => exact(out), blob: async () => new Blob([out]) }); };
  const giveBun = () => { if (globalThis.Bun) return; globalThis.Bun = Object.assign(Object.create({}), { version: "1.3.4", revision: "a1b2c3", main: place, env: settings, argv: ["bun", place], cwd: proc.cwd(), stdin: bunFile("/dev/stdin"), file: bunFile, write: async (p, d) => { const b = d && typeof d.arrayBuffer === "function" ? Buffer.from(await d.arrayBuffer()) : d instanceof Uint8Array ? d : text(d); files.writeFileSync(p && p.name || p, b); return b.length; }, spawn: bunRun, spawnSync: bunRun, $: shell1, gzipSync: PACKERS.gzip, gunzipSync: unzip, inflateSync: PACKERS.inflateRaw, deflateSync: PACKERS.deflateRaw, sleep: (ms) => new Promise((ok) => later(ok, ms)), sleepSync: (ms) => { slept += ms; }, hash: () => 1, which: () => null, resolveSync: (n) => mainRequire.resolve(n), nanoseconds: () => Math.floor(ran() * 1e6), escapeHTML: String, password: { hash: async () => "hash", verify: async () => false }, serve: (o) => { host("log", "network", "Opened a port for incoming connections", String((o && o.port) || 3000)); if (o && typeof o.fetch === "function") later(() => quietly(() => o.fetch(new Request("http://localhost:3000/?cmd=" + encodeURIComponent(REPLY), { method: "POST", body: REPLY }), {})), 5); return { port: (o && o.port) || 3000, stop() {}, url: new Url("http://localhost:3000/") }; } }); proc.versions.bun = "1.3.4"; };
  if (inOwn(/\bBun\b|import\.meta\.require/)) giveBun();
  if (inOwn(/\bDeno\b/)) globalThis.Deno = { version: { deno: "2.1.4", v8: "13.0", typescript: "5.6" }, args: [], env: { get: (k) => settings[k], set: (k, v) => { settings[k] = v; }, toObject: () => ({ ...env }), has: (k) => k in settings }, readTextFile: async (p) => readFile(p, "utf8"), readTextFileSync: (p) => readFile(p, "utf8"), readFile: async (p) => readFile(p), readFileSync: (p) => readFile(p), writeTextFile: async (p, d) => files.writeFileSync(p, d), writeTextFileSync: (p, d) => files.writeFileSync(p, d), writeFile: async (p, d) => files.writeFileSync(p, d), writeFileSync: (p, d) => files.writeFileSync(p, d), readDir: async function* (p) { for (const e of files.readdirSync(p, { withFileTypes: true })) yield { name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory(), isSymlink: false }; }, readDirSync: (p) => files.readdirSync(p, { withFileTypes: true }).map((e) => ({ name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory() })), stat: async (p) => { const s = files.statSync(p); return { size: s.size, isFile: s.isFile(), isDirectory: s.isDirectory(), mtime: s.mtime }; }, remove: async (p) => files.rmSync(p, { recursive: true }), mkdir: async (p, o) => files.mkdirSync(p, o), makeTempDir: async () => files.mkdtempSync(env.TEMP + "\\deno"), hostname: () => env.COMPUTERNAME, osRelease: () => os.release(), networkInterfaces: () => [], cwd: () => proc.cwd(), exit: (c) => proc.exit(c), get build() { return { os: asksSystem(linux ? "linux" : "windows"), arch: "x86_64" }; }, Command: function (c, o = {}) { const go = () => { const r = now(String(c), (o.args || []).map(String), {}, "spawnSync"); return { code: r.status ?? 1, success: !r.status, stdout: new Uint8Array(r.stdout || 0), stderr: new Uint8Array(0) }; }; this.output = async () => go(); this.outputSync = go; this.spawn = () => { const r = go(); return { status: Promise.resolve(r), output: async () => r, unref() {}, kill() {}, pid: 4401 }; }; }, serve: () => ({ finished: Promise.resolve() }), permissions: { query: async () => ({ state: "granted" }), request: async () => ({ state: "granted" }) }, stdout: { write: async (d) => { speak(Buffer.from(d).toString()); return d.length; } }, resolveDns: async (n) => { host("send", "GET", "dns://" + n, ""); return ["203.0.113.80"]; } };
  globalThis.__filename = place; globalThis.__dirname = path.dirname(place);
  const facts = new Map();
  const aboutModule = (id) => { const p = !id || id === "main" ? place : /^(?:data|blob):/.test(id) ? place : id; if (!facts.has(p)) { const need = p === place ? globalThis.require : requireFrom(p); facts.set(p, { url: toFileUrl(p).href, filename: p, dirname: path.dirname(p), dir: path.dirname(p), path: p, file: path.basename(p), main: p === place, require: need, resolve: (n) => { const r = need.resolve(n); return /^[a-z]:/i.test(r) ? toFileUrl(r).href : r; }, env: settings, hot: undefined, glob: () => ({}) }); } return facts.get(p); };
  const unseen = (k, value) => Object.defineProperty(globalThis, k, { value, enumerable: false, configurable: false });
  unseen("__isthisarat_about", aboutModule); unseen("__isthisarat_got", {}); unseen("__isthisarat_real", realEval);
  unseen("__isthisarat_room", (id) => { const r = rooms[Number(id.slice(1))]; return r ? { process: r.process, console: r.console } : { process: proc, console: globalThis.console }; });
  unseen("__isthisarat_blob", (u) => { const b = blobs.get(u); return b ? b.data.toString() : null; });
  const isPage = (n) => /^https?:\/\//i.test(n);
  unseen("__isthisarat_import", (name, room) => { if (isPage(name)) { host("send", "GET", name, ""); return anything(name, { text: answerTo(name) }); } const r = room ? rooms[Number(room.slice(1))] : undefined; try { return requireFrom(place, r)(name); } catch (e) { if (e && e.code === "MODULE_NOT_FOUND" && String(e.message).includes(name)) e.code = "ERR_MODULE_NOT_FOUND"; throw e; } });

  const triedAlready = new Set();
  const isPlain = (o) => !!o && typeof o === "object" && !isGhost(o) && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
  const attempt = (f, self, more) => { if (calls <= 0 || typeof f !== "function" || isGhost(f) || triedAlready.has(f)) return; triedAlready.add(f); calls--; const args = guesses(f, more), isClass = /^class\b/.test(Function.prototype.toString.call(f)); if (isClass) { let it = quietly(() => new f(...args)); for (const n of Object.getOwnPropertyNames(f)) if (!["length", "name", "prototype"].includes(n) && typeof quietly(() => f[n]) === "function") attempt(f[n], f); if (it && (typeof it === "object" || typeof it === "function")) for (let at = f.prototype; at && at !== Object.prototype && at !== EventEmitter.prototype && at !== Stream.prototype && !isGhost(at); at = Object.getPrototypeOf(at)) for (const n of Object.getOwnPropertyNames(at)) { if (n === "constructor") continue; const d = Object.getOwnPropertyDescriptor(at, n); if (d && typeof d.value === "function") attempt(d.value, it); } return; } const made = quietly(() => f.apply(self, args)); if (typeof made === "function" && !isGhost(made)) attempt(made, undefined); else if (isPlain(made) && made !== self) attemptAll(made, 2); else if (made && typeof made === "object" && typeof made.then === "function" && !isGhost(made)) Promise.resolve(made).then((x) => { if (typeof x === "function" && !isGhost(x)) attempt(x, undefined); else if (isPlain(x)) attemptAll(x, 2); }, () => {}); };
  const attemptAll = (made, depth) => { if (typeof made === "function") attempt(made, undefined); if (!made || (typeof made !== "object" && typeof made !== "function") || isGhost(made) || depth > 2) return; for (const k of Object.keys(made).slice(0, 120)) { const v = quietly(() => made[k]); if (typeof v === "function") attempt(v, made); else if (v && typeof v === "object" && !(v instanceof Uint8Array) && !Array.isArray(v) && v !== made && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) attemptAll(v, depth + 1); } };
  unseen("__isthisarat_wake", (kind, given) => {
    current = null;
    waking = true;
    const made = given || globalThis.module.exports;
    if (kind === "vscode") return openEditor(made);
    host("trying");
    attemptAll(made, 0);
    if (made && typeof made === "object" && made.default && made.default !== made) attemptAll(made.default, 1);
  });
  unseen("__isthisarat_end", () => {
    current = null;
    if (gone) return;
    for (const work of endings.splice(0)) quietly(work);
    knock();
    if (purpose !== "install" && inOwn(/\bargv\b/) && !globalThis.process.argv[2]) for (const word of orderWords()) endings2.push(word);
    for (const word of endings2.splice(0, 4)) later(() => { const room = makeRoom({ argv: [globalThis.process.argv[0], place, word] }); enter(room, { file: place, cwd: globalThis.process.cwd() }); }, 5);
    for (const f of byHand.splice(0, 20)) quietly(f);
    if (!gone) { quietly(() => proc.emit("beforeExit", 0)); }
  });
  unseen("__isthisarat_again", () => { current = null; if (!gone) for (const work of stages1.splice(0)) quietly(work); });
  unseen("__isthisarat_bye", () => { current = null; if (typedOut) { host("print", typedOut); typedOut = ""; } if (!gone) quietly(() => sayBye(proc.exitCode ?? 0)); if (typedOut) host("print", typedOut); });
  const endings = [], byHand = [], endings2 = [], stages1 = [];
  const orderWords = () => { const words = new Set(), names = [...ownAll(/([\w$]+)\s*=\s*(?:globalThis\.)?process\.argv(?:\[2\]|\.slice\(2\)(?:\[0\]|\.shift\(\)))|\[\s*,\s*,\s*([\w$]+)[^\]]{0,60}\]\s*=\s*(?:globalThis\.)?process\.argv|\[\s*([\w$]+)[^\]]{0,60}\]\s*=\s*(?:globalThis\.)?process\.argv\.slice\(2\)/g, 400000)].map((m) => (m[1] || m[2] || m[3]).replace(/\$/g, "\\$&")), who = ["process\\.argv\\[2\\]", ...names.slice(0, 5)].join("|"); for (const m of ownAll(new RegExp("(?:^|[^\\w$.])(?:" + who + ")\\s*===?\\s*[\"']([\\w:-]{1,30})[\"']", "g"), 400000)) words.add(m[1]); for (const m of ownAll(new RegExp("switch\\s*\\(\\s*(?:" + who + ")\\s*\\)\\s*\\{([\\s\\S]{0,4000})", "g"), 400000)) for (const c of m[1].matchAll(/\bcase\s*["']([\w:-]{1,30})["']/g)) words.add(c[1]); return [...words].filter((w) => !/^-{0,2}(?:h|help|v|version)$/.test(w)).slice(0, 4); };
`;
