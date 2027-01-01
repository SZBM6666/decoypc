import { LAYOUT, STRING_PATTERNS } from "./features.js";
import { contributions } from "./model.js";

const at = (block, offset) => LAYOUT[block] + offset;
const range = (start, end) => ({ start, end });
const patterns = (...names) => names.map((name) => range(at("strings", 100 + STRING_PATTERNS.indexOf(name)), at("strings", 101 + STRING_PATTERNS.indexOf(name))));

const sizeInWords = (bytes) =>
  bytes < 1024 ? `${bytes} bytes` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

const sum = (features, ranges) => ranges.reduce((total, { start, end }) => {
  for (let i = start; i < end; i++) total += features[i];
  return total;
}, 0);

const ENTROPY = 1;
const HIGH_ENTROPY = 7.2;
const ORDINARY_ENTROPY = 6.8;

const PROGRAM_GROUPS = [
  {
    ranges: [range(1, 2), range(LAYOUT.histogram, LAYOUT.strings), range(at("section", 5), at("section", 7)), range(at("section", 111), at("section", 161))],
    bad: (v) => (v[ENTROPY] >= HIGH_ENTROPY ? "Most of the file is encrypted or compressed" : "The mix of bytes in it looks like malware"),
    good: (v) => (v[ENTROPY] < ORDINARY_ENTROPY ? "Its contents are readable, not encrypted" : "The mix of bytes in it looks like ordinary software"),
  },
  {
    ranges: [range(0, 1)],
    bad: (v) => `Its size (${sizeInWords(v[0])}) is common among malware`,
    good: (v) => `Its size (${sizeInWords(v[0])}) is common among ordinary programs`,
  },
  {
    ranges: [range(LAYOUT.imports, LAYOUT.exports)],
    bad: (v) => (v[LAYOUT.imports] ? "Its list of Windows functions looks like malware" : "It hides which Windows functions it uses"),
    good: (v) => (v[LAYOUT.imports] ? "Its list of Windows functions looks like ordinary software" : null),
  },
  {
    ranges: [range(LAYOUT.authenticode, LAYOUT.warnings)],
    bad: (v) => (v[at("authenticode", 4)] ? "Its digital signature is damaged" : v[LAYOUT.authenticode] ? "Something about its digital signature is unusual" : "It has no digital signature"),
    good: (v) => (v[LAYOUT.authenticode] ? "It carries a digital signature (not checked here)" : null),
  },
  {
    ranges: patterns("http", "http://", "https://", "url", "useragent", "download", "internet", "ftp", "ipv4_addr", "hostname", "connect"),
    bad: (v, ranges) => (sum(v, ranges) ? "Text about web addresses or downloads in it looks like malware" : null),
    good: () => null,
  },
  {
    ranges: patterns("password", "cookie", "wallet", "btc_wallet", "clipboard", "keyboard"),
    bad: (v, ranges) => (sum(v, ranges) ? "It mentions passwords, cookies, wallets, the clipboard or the keyboard" : null),
    good: () => null,
  },
  {
    ranges: patterns("powershell", "Invoke-Command", "Invoke-Expression", "Start-process", "command", "shell"),
    bad: (v, ranges) => (sum(v, ranges) ? "It mentions running commands or scripts" : null),
    good: () => null,
  },
  {
    ranges: [range(LAYOUT.strings, LAYOUT.header)],
    bad: () => "The readable text in it looks like malware",
    good: () => "The readable text in it looks like ordinary software",
  },
  {
    ranges: [range(at("section", 221), at("section", 224))],
    bad: (v) => (v[at("section", 221)] && !v[LAYOUT.authenticode] ? `Extra data (${sizeInWords(v[at("section", 221)])}) is attached to its end` : null),
    good: () => null,
  },
  {
    ranges: [range(LAYOUT.section, LAYOUT.imports)],
    bad: () => "Its internal sections are arranged like malware",
    good: () => "Its internal sections are arranged like ordinary software",
  },
  {
    ranges: [range(LAYOUT.header, LAYOUT.section), range(LAYOUT.directories, LAYOUT.rich), range(LAYOUT.rich, LAYOUT.authenticode)],
    bad: () => "The way it was built looks like malware",
    good: () => "The way it was built looks like ordinary software",
  },
  {
    ranges: [range(LAYOUT.exports, LAYOUT.directories)],
    bad: (v) => (v[LAYOUT.exports] ? "The functions it offers to other programs look like malware" : null),
    good: (v) => (v[LAYOUT.exports] ? "The functions it offers to other programs look ordinary" : null),
  },
  {
    ranges: [range(LAYOUT.warnings, LAYOUT.warnings + 88)],
    bad: (v) => (v[LAYOUT.warnings + 87] ? "Parts of its structure are unusual or damaged" : null),
    good: (v) => (v[LAYOUT.warnings + 87] ? null : "Its structure has no errors"),
  },
];

const DOCUMENT_GROUPS = [
  {
    ranges: [range(1, 2), range(3, LAYOUT.strings)],
    bad: () => "The mix of bytes in it looks like a malicious document",
    good: () => "The mix of bytes in it looks like an ordinary document",
  },
  {
    ranges: [range(0, 1)],
    bad: (v) => `Its size (${sizeInWords(v[0])}) is common among malicious documents`,
    good: (v) => `Its size (${sizeInWords(v[0])}) is common among ordinary documents`,
  },
  {
    ranges: patterns("/URI", "http", "http://", "https://", "url"),
    bad: (v, ranges) => (sum(v, ranges) ? "The web links in it look like a malicious document" : null),
    good: () => null,
  },
  {
    ranges: patterns("javascript", "/EmbeddedFile"),
    bad: (v, ranges) => (sum(v, ranges) ? "It contains a script or an attached file" : null),
    good: (v, ranges) => (sum(v, ranges) ? null : "No script or attached file is visible in it"),
  },
  {
    ranges: [range(LAYOUT.strings, LAYOUT.header)],
    bad: () => "The text inside the file looks like a malicious document",
    good: () => "The text inside the file looks like an ordinary document",
  },
];

const MINIMUM_PUSH = 0.1;

export function explain(model, features, { document, towardsMalicious }) {
  const pushes = contributions(model, features);
  const taken = new Uint8Array(pushes.length);
  const direction = towardsMalicious ? 1 : -1;
  return (document ? DOCUMENT_GROUPS : PROGRAM_GROUPS)
    .map(({ ranges, bad, good }) => {
      let push = 0;
      for (const { start, end } of ranges) {
        for (let i = start; i < Math.min(end, pushes.length); i++) {
          if (!taken[i]) push += pushes[i];
          taken[i] = 1;
        }
      }
      return { push: push * direction, text: (towardsMalicious ? bad : good)(features, ranges) };
    })
    .filter(({ push, text }) => text && push >= MINIMUM_PUSH)
    .sort((a, b) => b.push - a.push)
    .slice(0, 5)
    .map(({ text }) => text);
}
