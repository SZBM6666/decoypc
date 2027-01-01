import { pieceReader, sha, spread } from "./hashes.js";

const TYPES = {
  1: "RT_CURSOR", 2: "RT_BITMAP", 3: "RT_ICON", 4: "RT_MENU", 5: "RT_DIALOG", 6: "RT_STRING", 7: "RT_FONTDIR", 8: "RT_FONT", 9: "RT_ACCELERATOR",
  10: "RT_RCDATA", 11: "RT_MESSAGETABLE", 12: "RT_GROUP_CURSOR", 14: "RT_GROUP_ICON", 16: "RT_VERSION", 17: "RT_DLGINCLUDE", 19: "RT_PLUGPLAY",
  20: "RT_VXD", 21: "RT_ANICURSOR", 22: "RT_ANIICON", 23: "RT_HTML", 24: "RT_MANIFEST",
};
const LANGUAGES = {
  0: "NEUTRAL", 1: "ARABIC", 2: "BULGARIAN", 3: "CATALAN", 4: "CHINESE", 5: "CZECH", 6: "DANISH", 7: "GERMAN", 8: "GREEK", 9: "ENGLISH", 10: "SPANISH",
  11: "FINNISH", 12: "FRENCH", 13: "HEBREW", 14: "HUNGARIAN", 15: "ICELANDIC", 16: "ITALIAN", 17: "JAPANESE", 18: "KOREAN", 19: "DUTCH", 20: "NORWEGIAN",
  21: "POLISH", 22: "PORTUGUESE", 24: "ROMANIAN", 25: "RUSSIAN", 26: "SERBIAN OR CROATIAN", 27: "SLOVAK", 28: "ALBANIAN", 29: "SWEDISH", 30: "THAI",
  31: "TURKISH", 32: "URDU", 33: "INDONESIAN", 34: "UKRAINIAN", 35: "BELARUSIAN", 36: "SLOVENIAN", 37: "ESTONIAN", 38: "LATVIAN", 39: "LITHUANIAN",
  41: "FARSI", 42: "VIETNAMESE", 43: "ARMENIAN", 44: "AZERI", 45: "BASQUE", 47: "MACEDONIAN", 54: "AFRIKAANS", 55: "GEORGIAN", 57: "HINDI", 62: "MALAY", 63: "KAZAK",
};
const MAX_ENTRIES = 5000;
const MAX_LISTED = 500;
const VERSION_FIELDS = 200;

const u16 = (bytes, at) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes, at) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;
const wide = new TextDecoder("utf-16le", { ignoreBOM: true });

function kindOf(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 16));
  const known = [["MZ", "Windows program"], ["\x89PNG", "PNG image"], ["PK\x03\x04", "ZIP archive"], ["7z\xbc\xaf", "7z archive"], ["Rar!", "RAR archive"], ["%PDF", "PDF"], ["MSCF", "CAB archive"], ["\x1f\x8b", "gzip data"], ["GIF8", "GIF image"], ["\xff\xd8\xff", "JPEG image"], ["RIFF", "RIFF data"], ["TPF0", "Delphi form"], ["BSJB", ".NET metadata"], ["\x7fELF", "ELF program"]];
  const hit = known.find(([start]) => head.startsWith(start));
  if (hit) return hit[1];
  if (/^(?:\xef\xbb\xbf)?\s*<(?:\?xml|assembly)/i.test(head)) return "XML text";
  return "data";
}

export function listResources(pe) {
  const root = pe.directories[2]?.virtualAddress;
  const found = [];
  if (!root) return found;
  let left = MAX_ENTRIES;
  const nameAt = (offset) => {
    const size = pe.dataAt(root + offset, 2);
    const length = size?.length === 2 ? u16(size, 0) : 0;
    return wide.decode(pe.dataAt(root + offset + 2, Math.min(length, 256) * 2) ?? new Uint8Array());
  };
  const visit = (offset, path) => {
    const head = pe.dataAt(root + offset, 16);
    if (head?.length !== 16) return;
    const count = u16(head, 12) + u16(head, 14);
    for (let i = 0; i < count && left > 0; i++) {
      const entry = pe.dataAt(root + offset + 16 + i * 8, 8);
      if (entry?.length !== 8) return;
      left--;
      const [name, target] = [u32(entry, 0), u32(entry, 4)];
      const next = [...path, name & 0x80000000 ? nameAt(name & 0x7fffffff) : name];
      if (target & 0x80000000) {
        if (path.length < 2) visit(target & 0x7fffffff, next);
        continue;
      }
      const leaf = pe.dataAt(root + target, 16);
      if (leaf?.length !== 16) continue;
      const [type, id = 0, language = 0] = next;
      const [rva, size] = [u32(leaf, 0), u32(leaf, 4)];
      found.push({ type, id, language, rva, size, bytes: pe.dataAt(rva, size) ?? new Uint8Array() });
    }
  };
  visit(0, []);
  return found;
}

export const typeName = (type) => (typeof type === "string" ? type : TYPES[type] ?? String(type));

function languageName(id) {
  if (typeof id !== "number") return id;
  const main = LANGUAGES[id & 1023];
  if (!main) return String(id);
  if (id === 1033) return "ENGLISH US";
  if (id === 2057) return "ENGLISH UK";
  return main;
}

export async function describeResources(list) {
  const measured = pieceReader();
  const measure = async (data) => ({ sha256: await sha(data), entropy: spread(data).entropy });
  const described = await Promise.all(list.slice(0, MAX_LISTED).map(async ({ type, id, language, size, bytes }) => ({
    type: typeName(type), name: String(id), language: languageName(language), languageId: typeof language === "number" ? language : null,
    size, ...((await measured(bytes, measure)) ?? { sha256: null, entropy: null }), content: kindOf(bytes),
  })));
  const tally = (pick) => {
    const counts = {};
    for (const item of list) counts[pick(item)] = (counts[pick(item)] ?? 0) + 1;
    return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]));
  };
  return { count: list.length, byType: tally(({ type }) => typeName(type)), byLanguage: tally(({ language }) => languageName(language)), items: described };
}

export function readVersion(bytes) {
  const strings = {};
  let translation = null;
  let fixed = null;
  let left = VERSION_FIELDS;
  const align = (at) => (at + 3) & ~3;
  const block = (at, limit) => {
    const length = u16(bytes, at);
    const valueLength = u16(bytes, at + 2);
    const isText = u16(bytes, at + 4) === 1;
    let end = at + 6;
    while (end + 1 < limit && u16(bytes, end)) end += 2;
    return { length, valueLength, isText, key: wide.decode(bytes.subarray(at + 6, end)), value: align(end + 2), end: Math.min(limit, at + length) };
  };
  const visit = (at, limit, depth) => {
    while (at + 6 < limit && left-- > 0) {
      const item = block(at, limit);
      if (item.length < 6) return;
      if (depth === 0) {
        if (item.valueLength >= 52 && u32(bytes, item.value) === 0xfeef04bd) {
          const pair = (offset) => [u16(bytes, item.value + offset + 2), u16(bytes, item.value + offset), u16(bytes, item.value + offset + 6), u16(bytes, item.value + offset + 4)].join(".");
          fixed = { fileVersion: pair(8), productVersion: pair(16) };
        }
        visit(align(item.value + item.valueLength), item.end, 1);
        return;
      }
      if (depth === 1) visit(item.value, item.end, item.key === "VarFileInfo" ? 4 : 2);
      else if (depth === 2) {
        translation ??= item.key;
        visit(item.value, item.end, 3);
      } else if (depth === 3 && item.key) strings[item.key.slice(0, 100)] ??= wide.decode(bytes.subarray(item.value, Math.min(item.end, item.value + 4096))).replace(/\0[^]*$/, "").trim();
      at = align(at + item.length);
    }
  };
  visit(0, bytes.length, 0);
  if (!fixed && !Object.keys(strings).length) return null;
  return { ...(fixed ?? { fileVersion: null, productVersion: null }), codePage: translation, strings };
}
