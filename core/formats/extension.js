import { toUtf8 } from "../bytes.js";

export function extensionArchive(bytes, layers = 0) {
  if (bytes.length < 16 || bytes[0] !== 0x43 || bytes[1] !== 0x72 || bytes[2] !== 0x32 || bytes[3] !== 0x34) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(4, true);
  const start = version === 2 ? 16 + view.getUint32(8, true) + view.getUint32(12, true) : 12 + view.getUint32(8, true);
  if (start >= bytes.length || layers > 3) return null;
  const inner = bytes.subarray(start);
  return extensionArchive(inner, layers + 1) ?? inner;
}

const ALL_SITES = /^(?:<all_urls>|(?:\*|https?):\/\/\*\/.*)$/;
const PLAIN_WORDS = {
  cookies: "read login cookies", webRequest: "watch the pages you load", webRequestBlocking: "change the pages you load", debugger: "take full control of tabs",
  proxy: "redirect your internet traffic", management: "manage your other extensions", nativeMessaging: "talk to programs on your computer",
  history: "read your browsing history", clipboardRead: "read your clipboard", downloads: "download files", desktopCapture: "record your screen",
};
const RECEIVER = /https?:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{5,}|https?:\/\/api\.telegram\.org\/bot/i;

export function readManifest(files) {
  const root = files.filter((f) => f.bytes && /(?:^|\/)manifest\.json$/.test(f.name)).sort((a, b) => a.name.length - b.name.length)[0];
  if (!root || root.bytes.length > 2 * 1024 * 1024) return null;
  try {
    const manifest = JSON.parse(toUtf8(root.bytes).replace(/^\ufeff/, "").replace(/^\s*\/\/.*$/gm, ""));
    if (!manifest.manifest_version || !(manifest.permissions || manifest.background || manifest.content_scripts || manifest.action || manifest.browser_action || manifest.host_permissions)) return null;
    return { manifest, folder: root.name.slice(0, -"manifest.json".length), source: root.name };
  } catch {
    return null;
  }
}

const PROTECTIONS = ["content-security-policy", "x-frame-options"];
const ANY_ADDRESS = /^(?:\||\*|https?|:\/\/|\/)*$/;
export function opensEveryPage(rule) {
  if (rule?.action?.type !== "modifyHeaders" || !Array.isArray(rule.action.responseHeaders)) return false;
  const where = rule.condition ?? {}, types = where.resourceTypes;
  if (where.initiatorDomains?.length || where.requestDomains?.length || where.domains?.length || where.tabIds?.length || where.topDomains?.length) return false;
  if (!ANY_ADDRESS.test(where.urlFilter ?? "") || !/^[\^$.*]*$|^\^?https?\??:\/\/\.[*+]\$?$/.test(where.regexFilter ?? "")) return false;
  if (!Array.isArray(types) || !types.some((t) => t === "main_frame" || t === "sub_frame")) return false;
  const gone = new Set(rule.action.responseHeaders.filter((h) => h?.operation === "remove" || (h?.operation === "set" && !h.value)).map((h) => String(h.header).toLowerCase()));
  return PROTECTIONS.every((name) => gone.has(name));
}
const rulesIn = (text) => { try { const value = JSON.parse(text.replace(/^\ufeff/, "")); return Array.isArray(value) ? value.slice(0, 5000) : []; } catch { return []; } };

export function judgeExtension({ manifest, folder }, files, scripts) {
  const list = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);
  const permissions = new Set([...list(manifest.permissions), ...list(manifest.optional_permissions)]);
  const required = new Set(list(manifest.permissions));
  const sites = [...list(manifest.permissions), ...list(manifest.host_permissions), ...(Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []).flatMap((s) => list(s?.matches))];
  const everywhere = sites.some((s) => ALL_SITES.test(s));
  const signs = [];
  const abilities = [...permissions].filter((p) => Object.hasOwn(PLAIN_WORDS, p)).map((p) => PLAIN_WORDS[p]);
  if (everywhere) abilities.unshift("work on every website");

  if (everywhere && required.has("cookies")) signs.push({ id: "extension-cookies", evidence: ["cookies", sites.find((s) => ALL_SITES.test(s))] });
  const policy = typeof manifest.content_security_policy === "string" ? manifest.content_security_policy.slice(0, 20000) : JSON.stringify(manifest.content_security_policy ?? "").slice(0, 20000);
  const remotePolicy = policy.match(/script-src[^;"]*?(https?:\/\/(?!localhost|127\.)[^\s;"']+)/i);
  if (remotePolicy) signs.push({ id: "extension-remote-code", evidence: [remotePolicy[1]] });

  for (const file of files) {
    if (!file.bytes || !file.name.startsWith(folder) || !file.name.endsWith(".json") || file.bytes.length > 4 * 1024 * 1024) continue;
    const text = toUtf8(file.bytes);
    if (/"modifyHeaders"/.test(text) && /"content-security-policy"[^{}]{0,80}"remove"|"remove"[^{}]{0,80}"content-security-policy"/i.test(text)) signs.push({ id: "extension-policy-off", evidence: [file.name.slice(folder.length)] });
  }
  const inEveryPage = (Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []).some((s) => list(s?.matches).some((m) => ALL_SITES.test(m)) && list(s?.js).length);
  const ruleFiles = new Set((Array.isArray(manifest.declarative_net_request?.rule_resources) ? manifest.declarative_net_request.rule_resources : []).filter((r) => r?.enabled !== false && typeof r?.path === "string").map((r) => join(folder, r.path)));
  if (inEveryPage) for (const file of files) {
    if (!file.bytes || !ruleFiles.has(file.name) || file.bytes.length > 4 * 1024 * 1024) continue;
    if (rulesIn(toUtf8(file.bytes)).some(opensEveryPage)) signs.push({ id: "extension-opens-every-page", evidence: [file.name.slice(folder.length)] });
  }
  for (const { source, text } of scripts) {
    const reads = text.match(/\bcookies\s{0,4}(?:\?\.|\.)\s{0,4}getAll\s{0,4}\(/);
    const receiver = text.match(RECEIVER);
    if (reads && receiver) signs.push({ id: "session-sent", source, evidence: [reads[0], receiver[0]] });
    if (reads && receiver) signs.push({ id: "extension-cookie-reader", source, evidence: [reads[0]] });
  }
  const name = typeof manifest.name === "string" && !manifest.name.startsWith("__MSG_") ? manifest.name.replace(/[^\p{L}\p{N} ._'()&+-]/gu, "").slice(0, 60) : "";
  return { signs, kind: name ? `Browser extension: ${name}` : "Browser extension", abilities };
}

const join = (folder, path) => { const out = []; for (const part of `${folder}${path}`.split("/")) { if (part === "..") out.pop(); else if (part && part !== ".") out.push(part); } return out.join("/"); };
const nameList = (value) => (Array.isArray(value) ? value : value ? [value] : []).filter((v) => typeof v === "string");

export function extensionScripts(files) {
  const found = readManifest(files);
  if (!found) return [];
  const { manifest, folder } = found, byName = new Map(files.map((f) => [f.name, f]));
  const at = (path, from = folder) => byName.get(path.startsWith("/") ? join(folder, path.slice(1)) : join(from, path));
  const ofPage = (path) => {
    const page = at(path.replace(/[?#].*$/, ""));
    if (!page || page.bytes.length > 2000000) return [];
    return [...toUtf8(page.bytes).matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map(([, src]) => at(src.replace(/[?#].*$/, ""), page.name.slice(0, page.name.lastIndexOf("/") + 1))).filter(Boolean);
  };
  const plans = [], background = manifest.background && typeof manifest.background === "object" ? manifest.background : {};
  const add = (name, scripts, score, why, module = false) => { const parts = [...new Set(scripts.filter(Boolean))]; if (parts.length) plans.push({ name, parts, score, why, module }); };
  add("background script.js", [...nameList(background.service_worker), ...nameList(background.scripts)].map((p) => at(p)), 62, "The browser starts it in the background", background.type === "module");
  if (typeof background.page === "string") add("background script.js", ofPage(background.page), 62, "The browser starts it in the background");
  const groups = (Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []).map((entry) => nameList(entry?.js).map((p) => at(p)).filter(Boolean)).filter((list) => list.length);
  const sizeOf = (list) => list.reduce((sum, f) => sum + f.bytes.length, 0);
  groups.sort((a, b) => sizeOf(b) - sizeOf(a)).slice(0, 2).forEach((list, i) => add(i ? `page script ${i + 1}.js` : "page script.js", list, 60 - i * 8, "It runs inside the pages that you open"));
  const popup = (manifest.action ?? manifest.browser_action ?? manifest.page_action)?.default_popup;
  if (typeof popup === "string") add("popup script.js", ofPage(popup), 44, "It runs when you click the extension");
  const used = new Set(plans.flatMap((plan) => plan.parts));
  const pages = files.filter((f) => f.name.startsWith(folder) && /\.html?$/i.test(f.name) && f.bytes?.length < 2000000).slice(0, 60).map((f) => [f, ofPage(`/${f.name.slice(folder.length)}`).filter((s) => !used.has(s))]).filter(([, list]) => list.length);
  pages.sort((a, b) => sizeOf(b[1]) - sizeOf(a[1])).slice(0, 2).forEach(([page], i) => add(i ? `inside page ${i + 1}.js` : "inside page.js", ofPage(`/${page.name.slice(folder.length)}`), 40 - i * 4, "One of its own pages starts it"));
  const reach = (list) => {
    const found = new Set(list);
    for (const part of found) {
      if (part.bytes.length > 3000000 || found.size > 200) continue;
      const base = part.name.slice(0, part.name.lastIndexOf("/") + 1);
      for (const [text] of toUtf8(part.bytes).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'][./][^"'\n]{1,200}["']|\bimportScripts\s*\([^)]{1,2000}\)/g)) for (const [, path] of text.matchAll(/["']([^"'\n]{1,200})["']/g)) { const next = at(path, base) ?? at(path); if (next) found.add(next); }
    }
    return [...found];
  };
  return plans.map((plan) => ({ ...plan, folder, reached: reach(plan.parts) }));
}
