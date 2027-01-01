import { imphash, md5 } from "../details/hashes.js";
import { readSignatures } from "../details/signature.js";
import { CapabilitySet } from "./capabilities.js";
import { contextOf, readPe } from "./context.js";
import { fingerprints, shapeOfPe } from "./resemblance.js";
import { hash53, toHex } from "./hash.js";
import { findKey, keyOfHex, shortKey, unpackKeys } from "./keys.js";
import { METHODS } from "./methods.js";
import { fromBase64, unpack, unpackJson } from "./packed.js";
import { famousName, isKnownPublisher, organisationOf } from "./publishers.js";
import { RuleSet } from "./rules.js";
import { verifySigner } from "./trust.js";

const MAX_SMALL_HASHES = 64 * 1024 * 1024;
const MAX_CODE = 48 * 1024 * 1024;
const MAX_LAYER_TEXT = 24 * 1024 * 1024;
const TEXT_TYPES = new Set(["Script or text", "Text"]);
const PROGRAM = "Windows program";
const NORMAL_SCORE = -3;
const PYTHON_MARK = [0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e];
const HARMLESS_MARKS = /^(?:PACKED|RMM)/;
const STRENGTHS = [3, 5, 10, 50];
const KIND_NAMES = { build: "build details", imports: "the exact set of Windows functions it uses", layout: "the structure of the file", section: "a block of its content", exports: "the functions it offers", toolchain: "the tools that built it" };
let loading = null;
const load = () => (loading ??= (async () => {
  const [rules, capabilities, reputation, similarity] = await Promise.all([import("./data/rules.js"), import("./data/capabilities.js"), import("./data/reputation.js"), import("./data/similarity.js")]);
  const [ruleData, capabilityData] = await Promise.all([unpackJson(rules.DATA), unpackJson(capabilities.DATA)]);
  const table = async ({ count, keys, labels }) => ({ keys: unpackKeys(fromBase64(keys), count), labels: new Uint16Array((await unpack(labels)).buffer) });
  const { DATA: known } = reputation;
  const { DATA: alike } = similarity;
  return {
    credits: ruleData.credits,
    rules: new RuleSet({ strings: ruleData.strings, rules: ruleData.rules.map(([name, kind, label, source, evidence, strings, condition]) => ({ name, kind, label, source, evidence, strings, condition })) }),
    certificates: new Map(ruleData.certificates.map(([serial, subjects, from, source]) => [serial.replace(/^0+/, ""), { subjects, from, source }])),
    capabilities: new CapabilitySet(capabilityData),
    thresholds: capabilityData.thresholds, bias: capabilityData.bias,
    hashes: await table(known.hashes), hosts: await table(known.hosts), topics: known.topics, feeds: known.feeds, reputationBuilt: reputation.BUILT,
    alike: await table(alike), families: alike.families,
  };
})());

const labelOf = ({ keys, labels }, key) => { const at = findKey(keys, key); return at < 0 ? null : labels[at]; };
const isReadable = (text) => /^[\x20-\x7e]{4,}$/.test(text);
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "");

function addLayers(set, places, layers) {
  let left = MAX_LAYER_TEXT;
  const merged = new Map(places);
  for (const text of layers) {
    if (!text || left <= 0) continue;
    const bytes = Uint8Array.from(text.slice(0, left), (c) => (c.charCodeAt(0) > 255 ? 63 : c.charCodeAt(0)));
    left -= bytes.length;
    for (const [index, found] of set.find(bytes, { flattened: true })) if (!merged.has(index)) merged.set(index, found.map(() => NaN));
  }
  return merged;
}

function judgeRules({ rules, credits }, { bytes, pe, type, layers, onlyNew }) {
  const context = contextOf(bytes, pe);
  const inFile = rules.find(bytes);
  const places = layers.length ? addLayers(rules, inFile, layers) : inFile;
  let matched = rules.match(places, context);
  if (onlyNew) { const before = new Set(rules.match(inFile, context).map(({ rule }) => rule)); matched = matched.filter(({ rule }) => !before.has(rule)); }
  matched.sort((a, b) => b.rule.evidence - a.rule.evidence);
  const signs = [];
  const evidenceOf = ({ strings }) => strings.map((index) => rules.textOf(index)).filter(isReadable).slice(0, 5);
  const source = (rule) => `The public YARA rule "${rule.name}" by ${credits[rule.source].author} matches`;
  const isText = TEXT_TYPES.has(type);
  const families = matched.filter(({ rule }) => rule.kind === "family");
  for (const match of families.slice(0, 3)) {
    const { rule } = match;
    const weight = isText ? 45 : rule.source === "reversinglabs" || rule.evidence >= 60 ? 100 : 60;
    signs.push({ id: `rule-${rule.name}`, title: rule.label ? `It matches a rule for ${rule.label}, a known malware family` : "It matches a rule for known malware", detail: `${source(rule)}.`, weight, evidence: evidenceOf(match) });
  }
  for (const match of matched.filter(({ rule }) => rule.kind === "document").slice(0, 2)) signs.push({ id: `rule-${match.rule.name}`, title: "It is built like a document that attacks", detail: `${source(match.rule)}.`, weight: 45, evidence: evidenceOf(match) });
  for (const match of matched.filter(({ rule }) => rule.kind === "tool").slice(0, 1)) signs.push({ id: "rule-tool", title: `It contains a hacking tool${match.rule.label ? ` (${match.rule.label})` : ""}`, detail: `${source(match.rule)}. Security testers use such tools too.`, weight: 45, evidence: evidenceOf(match) });
  const tricks = matched.filter(({ rule }) => rule.kind === "trick" && !HARMLESS_MARKS.test(rule.label));
  if (tricks.length) signs.push({ id: "rule-tricks", title: "It uses tricks that are common in malware", detail: `${tricks.length === 1 ? source(tricks[0].rule) : `${tricks.length} public YARA rules match`}. Some normal programs do this too.`, weight: Math.min(25, 10 + tricks.length * 5), evidence: tricks.flatMap(evidenceOf).slice(0, 5) });
  const remote = matched.filter(({ rule }) => rule.kind === "remote");
  const strongest = Math.max(0, ...signs.map((s) => s.weight));
  return {
    signs, family: families.find(({ rule }) => rule.label)?.rule.label ?? null, remote: remote.map(({ rule }) => rule.label),
    opinion: strongest >= 100 ? ["malicious", families[0].rule.label || "Known malware", `Rule: ${families[0].rule.name}, by ${credits[families[0].rule.source].author}`]
      : strongest >= 30 ? ["suspicious", signs[0].title, `${matched.length === 1 ? "1 rule matches" : `${matched.length} rules match`}`]
      : strongest ? ["none", "Only weak hints", "The matching rules also fit many normal programs"]
      : ["none", "No rule matches", "No match does not prove that a file is safe"],
  };
}

function judgeReputation({ hashes, hosts, topics, feeds }, digests, texts) {
  const signs = [];
  for (const digest of digests) {
    const topic = labelOf(hashes, keyOfHex(digest));
    if (topic === null) continue;
    const [feed, about] = topics[topic];
    const where = `${feeds[feed]}${about ? ` (${about})` : ""}`;
    signs.push({ id: "listed-file", title: "This exact file is on a public list of malware", detail: `${feeds[feed]} published its fingerprint${about ? ` in a report about: ${about}` : ""}.`, weight: 120, evidence: [digest] });
    return { signs, opinion: ["malicious", "Listed file", where] };
  }
  const found = new Map();
  for (const text of texts) {
    for (const [name] of text.toLowerCase().matchAll(/(?<![\w.@-])(?:[a-z0-9_](?:[a-z0-9_-]{0,62})\.){1,6}[a-z][a-z0-9-]{1,20}(?![\w-])/g)) {
      const parts = name.split(".");
      for (let i = 0; i < parts.length - 1; i++) {
        const host = parts.slice(i).join(".");
        if (found.has(host)) break;
        const topic = labelOf(hosts, shortKey(hash53(host)));
        if (topic !== null) { found.set(host, topic); break; }
      }
      if (found.size >= 20) break;
    }
  }
  if (!found.size) return { signs, opinion: ["none", "Not on the lists", "Most malware is not on these lists, so this proves nothing"] };
  const names = [...new Set([...found.values()].map((topic) => feeds[topics[topic][0]]))];
  signs.push({ id: "listed-host", title: "It mentions an address from a malware report", detail: `${listed(names)} named ${found.size === 1 ? "this address" : "these addresses"} in a report about malware. The address may have a new owner by now.`, weight: 35, evidence: [...found.keys()].slice(0, 5) });
  return { signs, opinion: ["suspicious", "Listed address", listed([...found.keys()].slice(0, 3))] };
}

export function isPythonStarter(pe, bytes) {
  const from = Math.max(0, bytes.length - 65536), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const programEnd = Math.max(0, ...pe.sections.map((s) => s.raw + s.rawSize));
  for (let at = bytes.length - 24; at >= from; at--) {
    if (!PYTHON_MARK.every((byte, i) => bytes[at + i] === byte)) continue;
    const [size, list, listSize, version] = [8, 12, 16, 20].map((offset) => view.getUint32(at + offset));
    if (version < 20 || version > 400 || listSize < 18 || list + listSize > size) continue;
    for (const cookie of [88, 24]) {
      const start = at + cookie - size, entry = start + list;
      if (start < programEnd || entry + 18 > at) continue;
      const entrySize = view.getUint32(entry);
      if (entrySize >= 18 && entrySize <= listSize && /[a-zA-Z]/.test(String.fromCharCode(bytes[entry + 17]))) return true;
    }
  }
  return false;
}

function judgeSimilarity({ alike, families }, pe, bytes) {
  const size = bytes.length;
  if (!pe) return { signs: [], similar: [], family: null, opinion: ["none", "Not a Windows program", "This check compares Windows programs only"] };
  const best = new Map();
  for (const { kind, key } of fingerprints(shapeOfPe(pe, size))) {
    const label = labelOf(alike, shortKey(key));
    if (label === null) continue;
    const entry = { kind, family: families[label >> 2] || null, files: STRENGTHS[label & 3] };
    if (!best.has(kind) || best.get(kind).files < entry.files) best.set(kind, entry);
  }
  const similar = [...best.values()].sort((a, b) => b.files - a.files);
  if (!similar.length) return { signs: [], similar, family: null, opinion: ["none", "Nothing similar", "New malware is often not similar to older malware"] };
  const votes = new Map();
  for (const { family } of similar) if (family) votes.set(family, (votes.get(family) ?? 0) + 1);
  const family = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const solid = similar.filter(({ files }) => files >= 10).length;
  const wide = similar.filter(({ files }) => files >= 50).length;
  const isSure = solid >= 3 || wide >= 2;
  const starter = isPythonStarter(pe, bytes), full = isSure ? 100 : solid >= 2 ? 75 : similar.length > 1 ? 60 : solid ? 25 : 15;
  const weight = starter && !isSure ? Math.min(full, 25) : full;
  const reason = `It shares ${listed(similar.map(({ kind }) => KIND_NAMES[kind]))} with at least ${similar[0].files} known malware files, and with no known clean file in our data.`;
  return {
    similar, family,
    signs: [{ id: "similar-malware", title: `It is built like known malware${family ? ` (${family})` : ""}`, detail: reason, weight, evidence: similar.map(({ kind, files, family: name }) => `${kind}: ${files}+ files${name ? `, ${name}` : ""}`) }],
    opinion: starter && !isSure ? ["none", "Only a starter for Python", "Programs packed with PyInstaller share the same outer part, so this match is only a weak hint"] : [isSure ? "malicious" : weight >= 30 ? "suspicious" : "none", weight < 30 ? "One weak match" : family ?? "Similar to known malware", reason],
  };
}

function judgeCapabilities({ capabilities, thresholds, bias }, bytes, pe, wholeText) {
  if (!pe || bytes.length > MAX_CODE) return { signs: [], capabilities: [], level: 0, opinion: ["none", pe ? "File too large" : "Not a Windows program", "This check reads the code of Windows programs only"] };
  const found = capabilities.run(bytes, wholeText);
  const weights = new Map(capabilities.rules.map((rule) => [rule[0], rule[5]]));
  const counted = found.filter(({ name }) => weights.get(name));
  const list = found.map(({ name, namespace, places }) => ({ name, namespace, places }));
  if (!counted.length) return { signs: [], capabilities: list, level: 0, opinion: ["none", "Too little to read", "The code is packed, very small, or in a form this check can't read"] };
  const score = counted.reduce((sum, { name }) => sum + weights.get(name), bias);
  const level = score > thresholds["0.0001"] ? 2 : score > thresholds["0.001"] ? 1 : 0;
  const telling = counted.filter(({ name }) => weights.get(name) > 0.5).sort((a, b) => weights.get(b.name) - weights.get(a.name)).slice(0, 5).map(({ name }) => name);
  if (level >= 2) return {
    capabilities: list, level,
    signs: [{ id: "harmful-abilities", title: "Its abilities look more like malware than normal software", detail: "About 1 in 10,000 clean programs in our test data had such a mix. This is a hint, not proof.", weight: 15, evidence: telling }],
    opinion: ["suspicious", "Unusual mix of abilities", listed(telling)],
  };
  return { signs: [], capabilities: list, level, opinion: score < NORMAL_SCORE ? ["clean", "Abilities of normal software", `${found.length} abilities found`] : ["none", "No clear picture", `${found.length} abilities found`] };
}

async function judgeSigner({ certificates, credits }, bytes, pe) {
  const nothing = (label, detail) => ({ signs: [], trusted: null, signature: ["none", label, detail], blocked: ["none", "No certificate to check", detail] });
  if (!pe) return nothing("Not a Windows program", "Only Windows programs carry this kind of signature");
  const read = await readSignatures(bytes).catch(() => null);
  const main = read?.signatures[0];
  if (!main) return nothing("Not signed", "Many good programs are not signed");
  const signs = [];
  let blocked = ["none", "Not on the list", "The signer is not among the blocked certificates"];
  for (const certificate of read.signatures.flatMap(({ chain }) => chain.slice(0, 1))) {
    const entry = certificates.get(certificate.serial.replace(/^0+/, ""));
    if (!entry || isKnownPublisher(certificate) || !entry.subjects.some((subject) => certificate.subject.includes(subject)) || Date.parse(certificate.validTo) / 1000 < entry.from) continue;
    const { author } = credits[entry.source];
    signs.push({ id: "blocked-certificate", title: "It is signed with a certificate that was used for malware", detail: `The certificate of ${certificate.name} is on the public blocklist of ${author}. It may have been stolen from an honest company.`, weight: 70, evidence: [certificate.name, certificate.serial] });
    blocked = ["malicious", certificate.name, `On the blocklist of ${author}`];
    break;
  }
  const leaf = main.chain[0];
  const { genuine } = await verifySigner(bytes) ?? { genuine: false };
  const organisation = organisationOf(leaf) || leaf?.name || "";
  if (main.matchesFile === false) {
    signs.push({ id: "broken-signature", title: "The file was changed after it was signed", detail: `The signature of ${organisation || "its publisher"} does not fit this file any more.`, weight: 40, evidence: [organisation].filter(Boolean) });
    return { signs, trusted: null, blocked, signature: ["suspicious", "Changed after signing", `The signature of ${organisation} does not fit the file`] };
  }
  if (!genuine) {
    const famous = famousName(organisation) ?? famousName(leaf?.name);
    if (famous && leaf?.selfSigned) {
      signs.push({ id: "fake-publisher", title: `It pretends to be signed by ${famous}`, detail: "Anyone can make a certificate with this name. This one was not issued by a real certificate authority.", weight: 60, evidence: [leaf.subject] });
      return { signs, trusted: null, blocked, signature: ["suspicious", `Fake ${famous} signature`, "The certificate signed itself"] };
    }
    return { signs, trusted: null, blocked, signature: ["none", "Signature not confirmed", "It does not lead to a certificate authority that this check knows"] };
  }
  if (isKnownPublisher(leaf) && blocked[0] === "none") return { signs, trusted: organisation, blocked, signature: ["clean", organisation, "A genuine signature of a well-known publisher, and the file is unchanged"] };
  return { signs, trusted: null, blocked, signature: ["none", `Signed by ${organisation || leaf.name}`, "The signature is genuine, but that alone does not make a program safe"] };
}

const opinionList = (opinions) => METHODS.map(([id, name]) => ({ id, name, verdict: opinions[id][0], label: opinions[id][1], detail: opinions[id][2] }));
const unread = ["none", "Not checked", "This check does not apply to this kind of file"];

export async function scan({ name, bytes, type, texts = [], memory = "", sha256 = null, listsOnly = false, isInner = false }) {
  const data = await load();
  const digests = [sha256 ?? toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))];
  if (bytes.length <= MAX_SMALL_HASHES) digests.push(toHex(new Uint8Array(await crypto.subtle.digest("SHA-1", bytes))), md5(bytes));
  const allTexts = [...texts.map(({ text }) => text), memory].filter(Boolean);
  const reputation = judgeReputation(data, digests, allTexts);
  const opinions = Object.fromEntries(METHODS.map(([id]) => [id, unread]));
  opinions.reputation = reputation.opinion;
  if (listsOnly) return { signs: reputation.signs, capabilities: [], family: null, reputation: reputation.opinion[1], similar: [], trusted: null, imphash: null, remote: [], engines: opinionList(opinions) };

  const pe = type === PROGRAM ? readPe(bytes) : null;
  const ownText = texts.find(({ source }) => source === name)?.text ?? "";
  const layers = [...texts.filter(({ source }) => source !== name).map(({ text }) => text), memory].filter(Boolean);
  const signer = await judgeSigner(data, bytes, pe);
  Object.assign(opinions, { signature: signer.signature, certificates: signer.blocked });
  if (isInner && signer.trusted) return { signs: reputation.signs, capabilities: [], family: null, reputation: reputation.opinion[1], similar: [], trusted: signer.trusted, imphash: null, remote: [], engines: opinionList(opinions) };
  const rules = judgeRules(data, { bytes, pe, type, layers, onlyNew: false });
  const similarity = judgeSimilarity(data, pe, bytes);
  const abilities = judgeCapabilities(data, bytes, pe, ownText);
  Object.assign(opinions, { rules: rules.opinion, similarity: similarity.opinion, capabilities: abilities.opinion });

  let signs = [...reputation.signs, ...rules.signs, ...signer.signs, ...similarity.signs, ...abilities.signs];
  const agreeing = [rules.signs.some((s) => s.weight >= 25), similarity.signs.some((s) => s.weight >= 25), signer.signs.some((s) => s.weight >= 40), abilities.level >= 1, reputation.signs.length > 0].filter(Boolean).length;
  if (agreeing >= 3 && !signs.some((s) => s.weight >= 100)) signs.push({ id: "checks-agree", title: "Several independent checks point the same way", detail: `${agreeing} checks that work in different ways found signs of malware.`, weight: 100, evidence: opinionList(opinions).filter(({ verdict }) => verdict === "malicious" || verdict === "suspicious").map((o) => o.name) });
  if (signer.trusted) signs = signs.filter((s) => s.weight >= 45).map((s) => (s.weight >= 100 ? s : { ...s, weight: Math.round(s.weight / 2) }));
  return {
    signs, capabilities: abilities.capabilities, family: rules.family ?? similarity.family, reputation: reputation.opinion[1], similar: similarity.similar,
    trusted: signer.trusted, imphash: pe ? imphash(pe.imports) : null, remote: rules.remote, engines: opinionList(opinions),
  };
}

export async function scanMemory({ bytes, type, memory }) {
  const data = await load();
  const pe = type === PROGRAM ? readPe(bytes) : null;
  const { signs: ruleSigns, family } = judgeRules(data, { bytes, pe, type, layers: [memory], onlyNew: true });
  const { signs: listSigns } = judgeReputation(data, [], [memory]);
  return { signs: [...ruleSigns, ...listSigns].map((sign) => ({ ...sign, id: `memory-${sign.id}`, detail: `${sign.detail.replace(/\.$/, "")} in the memory of the running program.` })), family };
}
