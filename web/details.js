const make = (tag, text, attributes = {}) => {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};
const MOST = 300;
const HASH = /^(?:MD5|SHA-1|SHA-256|SSDEEP|TLSH|Authentihash|Imphash|Rich header hash|Magic|Build ID|UUID)$/;
const number = (value) => value.toLocaleString("en-US");
const amount = (value) => `${number(value)} bytes`;
const hex = (value) => `0x${value.toString(16)}`;
const decimals = (value) => (Number.isFinite(value) ? value.toFixed(2) : "");
const day = (value) => (typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) ? `${value.slice(0, 10)} ${value.slice(11, 19)} UTC` : value);
const fileSize = (value) => (value >= 1e6 ? `${(value / 1e6).toFixed(2)} MB (${amount(value)})` : value >= 1000 ? `${(value / 1000).toFixed(2)} KB (${amount(value)})` : amount(value));
const words = (key) => { const text = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); return text[0].toUpperCase() + text.slice(1); };
const empty = (value) => value === null || value === undefined || value === "" || value === false || (Array.isArray(value) && !value.length);
const plain = (value) => (value === true ? "Yes" : typeof value === "number" ? number(value) : String(day(value)));

function rows(entries) {
  const list = make("dl");
  for (const [label, value] of entries) {
    if (empty(value)) continue;
    list.append(make("dt", label), make("dd", plain(value), HASH.test(label) ? { class: "code" } : {}));
  }
  return list;
}

function table(heads, lines) {
  const wrap = make("div", null, { class: "wide", tabindex: "0" });
  const node = make("table");
  const top = make("tr");
  top.append(...heads.map((head) => make("th", head, { scope: "col" })));
  const head = make("thead");
  head.append(top);
  const body = make("tbody");
  body.append(...lines.slice(0, MOST).map((line) => { const row = make("tr"); row.append(...line.map((cell) => make("td", cell ?? ""))); return row; }));
  node.append(head, body);
  wrap.append(node);
  if (lines.length > MOST) wrap.append(make("p", `The first ${MOST} of ${number(lines.length)} are shown.`));
  return wrap;
}

function fold(title, ...children) {
  const node = make("details");
  const inside = make("div");
  inside.append(...children);
  node.append(make("summary", title), inside);
  return node;
}

const names = (values) => { const list = make("ul", null, { class: "code" }); list.append(...values.slice(0, MOST).map((v) => make("li", typeof v === "string" ? v : v.name ?? JSON.stringify(v)))); if (values.length > MOST) list.append(make("li", `and ${number(values.length - MOST)} more`)); return list; };
const libraries = (list) => list.slice(0, MOST).map(({ library, count, functions }) => { const node = fold(`${library} (${number(count)})`, names(functions)); node.className = "inner"; return node; });
const people = (chain) => table(["Name", "Issued by", "Valid from", "Valid to", "Algorithm", "SHA-1"], chain.map((c) => [c.name, c.issuerName, day(c.validFrom), day(c.validTo), c.algorithm, c.sha1]));

function windows(pe) {
  const parts = [];
  parts.push(fold("Program header", rows([
    ["Made for", `${pe.machine}, ${pe.subsystem}`], ["Built", pe.compiled], ["Build time", pe.compiledIsHash && "Not a date. The compiler put a checksum there."],
    ["Entry point", pe.entryPoint ? `${hex(pe.entryPoint)}${pe.entrySection ? ` in ${pe.entrySection}` : ""}` : ""], ["Loads at", hex(pe.imageBase)], [".NET", pe.dotNet && (pe.dotNet.version ?? "Yes")], ["Debug file", pe.pdb],
  ])));
  if (pe.sections.length) parts.push(fold(`Sections (${pe.sections.length})`, table(["Name", "Address", "Size in memory", "Size in file", "Entropy", "chi2", "MD5", "Rights"], pe.sections.map((s) => [s.name, hex(s.virtualAddress), number(s.virtualSize), number(s.rawSize), decimals(s.entropy), decimals(s.chi2), s.md5, s.flags.join(", ")])), make("p", "Entropy goes from 0 to 8. Above 7 usually means packed or encrypted.")));
  if (pe.imports.length) parts.push(fold(`Imports (${pe.imports.length} libraries)`, ...libraries(pe.imports)));
  if (pe.delayImports.length) parts.push(fold(`Imports loaded later (${pe.delayImports.length} libraries)`, ...libraries(pe.delayImports)));
  if (pe.exports.count) parts.push(fold(`Exports (${number(pe.exports.count)})`, names(pe.exports.functions)));
  if (pe.resources?.count) parts.push(fold(`Resources (${number(pe.resources.count)})`, rows(Object.entries(pe.resources.byType)), table(["Type", "Name", "Language", "Size", "Entropy", "Content", "SHA-256"], pe.resources.items.map((r) => [r.type, r.name, r.language, number(r.size), decimals(r.entropy), r.content, r.sha256]))));
  if (pe.version) parts.push(fold("Version text", make("p", "The author can write anything here."), rows(Object.entries(pe.version.strings ?? {}))));
  if (pe.signature) {
    parts.push(fold("Signature", make("p", "We read the signature, but we don't check whether its certificate can be trusted."), ...(pe.signature.signatures ?? []).flatMap((s) => [
      rows([["Signed by", s.signer], ["Matches this file", s.matchesFile ? "Yes" : "No. The file was changed, or the signature belongs to another file."], ["Program name", s.programName], ["Website", s.programUrl], ["Signed on", s.signedAt]]),
      ...(s.chain?.length ? [people(s.chain)] : []),
    ]), ...(pe.signature.damaged ? [make("p", "The signature is damaged.")] : [])));
  } else parts.push(fold("Signature", make("p", "This program is not signed. Many honest small programs aren't either.")));
  if (pe.overlay && !pe.overlay.isSignature) parts.push(fold("Data after the program", rows([["Starts at", hex(pe.overlay.offset)], ["Size", fileSize(pe.overlay.size)], ["Entropy", decimals(pe.overlay.entropy)]])));
  if (pe.tools.length) parts.push(fold("Made with", make("p", "These are our best guesses."), table(["Kind", "Name", "Version", "Why"], pe.tools.map((t) => [t.kind, t.name, t.version, t.evidence]))));
  return parts;
}

function general(title, value) {
  const simple = [];
  const parts = [];
  for (const [key, entry] of Object.entries(value)) {
    if (empty(entry)) continue;
    if (Array.isArray(entry)) {
      if (typeof entry[0] !== "object") parts.push([`${words(key)} (${number(entry.length)})`, names(entry.map(String))]);
      else { const heads = Object.keys(entry[0]); parts.push([`${words(key)} (${number(entry.length)})`, table(heads.map(words), entry.map((line) => heads.map((h) => { const v = line[h]; return Array.isArray(v) ? v.join(", ") : empty(v) ? "" : typeof v === "object" ? JSON.stringify(v) : h === "entropy" ? decimals(v) : plain(v); })))]); }
    } else if (typeof entry === "object") parts.push([words(key), rows(Object.entries(entry).filter(([, v]) => typeof v !== "object").map(([k, v]) => [/^\.?[a-z]+[A-Z]/.test(k) ? words(k) : k, v]))]);
    else simple.push([words(key), entry]);
  }
  return [...(simple.length ? [fold(title, rows(simple))] : []), ...parts.map(([name, node]) => fold(name, node))];
}

const TITLES = { elf: "Linux program", macho: "macOS program", apk: "Android app", jar: "Java program", pdf: "PDF", office: "Office document", shortcut: "Shortcut", archive: "Archive" };

export function drawDetails(details, similar) {
  const { pe } = details;
  const wait = similar ? "This file is too small or too uniform for one" : "Working on it";
  const basic = rows([
    ["Name", details.name], ["Size", fileSize(details.size)], ["Type", details.type], ["Magic", details.magic],
    ["MD5", details.md5], ["SHA-1", details.sha1], ["SHA-256", details.sha256],
    ["Authentihash", pe?.authentihash], ["Imphash", pe?.imphash], ["Rich header hash", pe?.richHeader?.hash],
    ["SSDEEP", similar?.ssdeep ?? wait], ["TLSH", similar?.tlsh ?? wait], ["Entropy", decimals(details.entropy)],
  ]);
  const parts = pe ? windows(pe) : [];
  for (const [key, title] of Object.entries(TITLES)) if (details[key]) parts.push(...general(title, details[key]));
  if (details.unread.length) parts.push(fold("What we couldn't read", names(details.unread)));
  return { basic, parts };
}
