import { toHex, hash53 } from "./hash.js";
import { findKey, shortKey, unpackKeys } from "./keys.js";
import { fromBase64 } from "./packed.js";

export const pythonName = (name) => name.toLowerCase().replace(/[-_.]+/g, "-");
export const entryKey = (kind, name, version) => `${kind}|${name}${version ? `|${version}` : ""}`;

const open = ({ count, keys }) => unpackKeys(fromBase64(keys), count);
let packages = null, extensions = null;
const loadPackages = () => (packages ??= import("./data/listed-packages.js").then(({ DATA }) => open(DATA)));
const loadExtensions = () => (extensions ??= import("./data/listed-extensions.js").then(({ DATA }) => ({ harmful: open(DATA.harmful), unwanted: open(DATA.unwanted) })));
const isIn = (keys, text) => findKey(keys, shortKey(hash53(text))) >= 0;

const MAX_PARTS = 20000;
const plainVersion = (text) => /^[=v\s]*(\d+(?:\.[\w+-]+)*)\s*$/.exec(String(text ?? ""))?.[1] ?? "";
const isName = (name) => typeof name === "string" && name.length > 0 && name.length < 215;
const parse = (text) => { try { const value = JSON.parse(text.replace(/^\ufeff/, "")); return value && typeof value === "object" && !Array.isArray(value) ? value : null; } catch { return null; } };

function npmPart(name, from) {
  const wanted = String(from ?? "");
  const alias = /^npm:((?:@[^/@]+\/)?[^@]+)(?:@(.+))?$/.exec(wanted);
  if (alias) return { kind: "npm", name: alias[1], version: plainVersion(alias[2]) };
  if (/^(?:file|link|workspace|portal|git|git\+\w+|https?|github):|^[\w.-]+\/[\w.-]+/.test(wanted)) return null;
  return { kind: "npm", name, version: plainVersion(wanted) };
}

function fromManifest(info) {
  return Object.entries({ ...info.devDependencies, ...info.peerDependencies, ...info.optionalDependencies, ...info.dependencies }).map(([name, from]) => npmPart(name, from)).filter(Boolean);
}

function fromNpmLock(info) {
  const parts = [];
  for (const [path, entry] of Object.entries(info.packages ?? {})) {
    const name = entry?.name ?? path.split("node_modules/").at(-1);
    if (path && path.includes("node_modules/") && !entry?.link && !/^(?:file|git)/.test(entry?.resolved ?? "")) parts.push({ kind: "npm", name, version: plainVersion(entry?.version) });
  }
  const walk = (list, depth) => { for (const [name, entry] of Object.entries(list ?? {})) { const part = npmPart(name, entry?.version); if (part) parts.push(part); if (depth < 30 && parts.length < MAX_PARTS) walk(entry?.dependencies, depth + 1); } };
  if (!info.packages) walk(info.dependencies, 0);
  return parts;
}

const TEXT_LISTS = [
  [/(?:^|[\\/])yarn\.lock$/i, (text) => [...text.matchAll(/^"?((?:@[^/@\s"]+\/)?[^@\s",]+)@(?!workspace|link|file|patch)[^\n]*:\n\s+version:? "?([^"\s]+)/gm)].map(([, name, version]) => ({ kind: "npm", name, version }))],
  [/(?:^|[\\/])pnpm-lock\.yaml$/i, (text) => [...text.matchAll(/^ {2}'?\/?((?:@[^/@\s']+\/)?[^@/\s'(]+)[@/](\d[^:'(\s]*)[^\n]*:\s*$/gm)].map(([, name, version]) => ({ kind: "npm", name, version }))],
  [/(?:^|[\\/])bun\.lock$/i, (text) => [...text.matchAll(/^\s+"[^"\n]+": \["((?:@[^/@\s"]+\/)?[^@\s"]+)@(\d[^"]*)"/gm)].map(([, name, version]) => ({ kind: "npm", name, version }))],
  [/(?:^|[\\/])(?:poetry|uv|pdm)\.lock$/i, (text) => [...text.matchAll(/^\[\[package\]\]\r?\nname = "([^"\n]+)"\r?\nversion = "([^"\n]+)"/gm)].map(([, name, version]) => ({ kind: "pypi", name: pythonName(name), version }))],
  [/(?:^|[\\/])[\w.-]*requirements[\w.-]*\.(?:txt|in)$/i, (text) => [...text.matchAll(/^[ \t]*([A-Za-z0-9][\w.-]*)(?:\[[^\]\n]*\])?[ \t]*(?:===?[ \t]*([\w.+!-]+)|(?=[<>~!;#\s]|$))/gm)].map(([, name, version]) => ({ kind: "pypi", name: pythonName(name), version: version ?? "" }))],
];

const partText = ({ name, version }) => (version ? `${name} ${version}` : name);
async function listedParts(parts) {
  const known = parts.filter(({ name }) => isName(name)).slice(0, MAX_PARTS);
  if (!known.length) return [];
  const keys = await loadPackages();
  const seen = new Set();
  return known.filter((part) => {
    if (/-security/.test(part.version ?? "") || seen.has(partText(part))) return false;
    seen.add(partText(part));
    part.exact = !!part.version && isIn(keys, entryKey(part.kind, part.name, part.version));
    return part.exact || isIn(keys, entryKey(part.kind, part.name));
  }).sort((a, b) => b.exact - a.exact);
}

const OWN = { id: "listed-package", weight: 120, title: "This package is on a public list of harmful packages" };
const NEEDS = { id: "listed-part", weight: 120, title: "It installs a package that is on a public list of harmful packages" };
const MAYBE = { id: "listed-part", weight: 60, title: "It uses a package name that is on a public list of harmful packages" };
const ofParts = (found) => (found[0].exact ? { ...NEEDS, ...describe(found.filter((part) => part.exact)) } : { ...MAYBE, detail: `The OpenSSF lists a package called ${found[0].name} as malicious. Check that yours comes from the source you expect.`, evidence: found.slice(0, 8).map(partText) });
const describe = (found) => ({ detail: `The OpenSSF lists ${found.length > 3 ? `${found.slice(0, 3).map(partText).join(", ")} and ${found.length - 3} more` : found.map(partText).join(", ")} as malicious. If you already installed it, treat this computer as infected.`, evidence: found.slice(0, 8).map(partText) });
const ofPackage = (own) => ({ ...OWN, detail: `The OpenSSF lists ${partText(own)} as malicious. If you already installed it, treat this computer as infected.`, evidence: [partText(own)] });

export async function judgeListedText(path, text) {
  if (/(?:^|[\\/])node_modules[\\/]/.test(path)) return [];
  let parts = [];
  if (/(?:^|[\\/])(?:package-lock|npm-shrinkwrap)\.json$/i.test(path)) { const info = parse(text); parts = info ? fromNpmLock(info) : []; }
  else if (/(?:^|[\\/])package\.json$/i.test(path)) { const info = parse(text); parts = info ? fromManifest(info) : []; }
  else parts = TEXT_LISTS.find(([test]) => test.test(path))?.[1](text) ?? [];
  const found = await listedParts(parts);
  return found.length ? [ofParts(found)] : [];
}

export async function judgeListedPackage(path, text) {
  let own = null;
  if (/^package\/package\.json$|(?:^|[\\/])node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+[\\/]package\.json$/.test(path)) { const info = parse(text); own = info && { kind: "npm", name: info.name, version: plainVersion(info.version) }; }
  else if (/^[^\\/]+\.dist-info\/METADATA$|^(?:[^\\/]+\/)?PKG-INFO$/.test(path)) {
    const field = (name) => new RegExp(`^${name}: *([^\\r\\n]+)`, "mi").exec(text)?.[1].trim() ?? "";
    own = { kind: "pypi", name: pythonName(field("Name")), version: field("Version") };
  } else if (/^[^\\/]+\.nuspec$/i.test(path)) own = { kind: "nuget", name: (/<id>\s*([^<\s]+)/i.exec(text)?.[1] ?? "").toLowerCase(), version: /<version>\s*([^<\s]+)/i.exec(text)?.[1] ?? "" };
  const [found] = own ? await listedParts([own]) : [];
  return found && (found.exact || !/(?:^|[\\/])node_modules[\\/]/.test(path)) ? [ofPackage(found)] : [];
}

async function chromeIdOf(key) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", key));
  return [...toHex(digest.subarray(0, 16))].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}

function crxKeys(bytes) {
  if (bytes.length < 16 || bytes[0] !== 0x43 || bytes[1] !== 0x72 || bytes[2] !== 0x32 || bytes[3] !== 0x34) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), version = view.getUint32(4, true);
  if (version === 2) return [bytes.subarray(16, 16 + view.getUint32(8, true))];
  const keys = [];
  const read = (at, end, visit) => {
    const number = () => { let value = 0, shift = 1, byte; do { byte = bytes[at++]; value += (byte & 127) * shift; shift *= 128; } while (byte & 128 && at < end); return value; };
    while (at < end) { const tag = number(); if ((tag & 7) !== 2) return; const size = number(); if (at + size > end) return; visit(tag >>> 3, at, at + size); at += size; }
  };
  read(12, Math.min(bytes.length, 12 + view.getUint32(8, true)), (field, from, to) => { if (field === 2 || field === 3) read(from, to, (inner, a, b) => { if (inner === 1) keys.push(bytes.subarray(a, b)); }); });
  return keys.slice(0, 8);
}

export async function judgeListedExtension({ name, bytes, manifest, about }) {
  const ids = [];
  if (manifest) {
    const keys = bytes ? crxKeys(bytes) : [];
    if (typeof manifest.key === "string") { try { keys.push(fromBase64(manifest.key.replace(/\s+/g, ""))); } catch {} }
    for (const key of keys) ids.push(["chrome", await chromeIdOf(key)]);
    const named = /(?<![a-z])[a-p]{32}(?![a-z])/.exec(name.split(/ > |[\\/]/).at(-1))?.[0];
    if (named) ids.push(["chrome", named]);
  }
  if (about && typeof about.publisher === "string" && typeof about.name === "string" && about.engines?.vscode) ids.push(["vscode", `${about.publisher}.${about.name}`.toLowerCase()]);
  if (!ids.length) return [];
  const { harmful, unwanted } = await loadExtensions();
  for (const [kind, id] of ids) {
    const by = kind === "vscode" ? "Microsoft removed it from the VS Code Marketplace" : "malext.io lists it";
    if (isIn(harmful, entryKey(kind, id))) return [{ id: "listed-extension", weight: 120, title: "This extension is on a public list of harmful extensions", detail: `${by} as malware. Remove it if you have it installed.`, evidence: [id] }];
    if (isIn(unwanted, entryKey(kind, id))) return [{ id: "listed-extension", weight: 60, title: "This extension is on a public list of unwanted extensions", detail: `${by} ${kind === "vscode" ? "because it copied another extension or could not be trusted" : "as adware or as an extension that changes your search"}.`, evidence: [id] }];
  }
  return [];
}
