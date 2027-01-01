import { inflatePartial } from "../core/formats/inflate.js";
import { CLASSES, SHOWN, TYPES } from "../vendor/openjdk.js";

const unpack = (text) => { const raw = atob(text), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i); return inflatePartial(bytes, 8e6).bytes; };
const shown = new Set(SHOWN.map((name) => `L${name};`));
let bodies = null, types = null;

function readBodies() {
  const all = unpack(CLASSES), view = new DataView(all.buffer, all.byteOffset, all.length), found = new Map();
  for (let at = 0; at + 6 <= all.length;) {
    const title = view.getUint16(at), size = view.getUint32(at + 2), start = at + 6 + title;
    found.set(`L${new TextDecoder().decode(all.subarray(at + 6, start))};`, all.subarray(start, start + size));
    at = start + size;
  }
  return found;
}

function readTypes() {
  const found = new Map();
  for (const line of new TextDecoder().decode(unpack(TYPES)).split("\n")) {
    const [plain, signature = ""] = line.split("|"), [name, mark, parent, ...faces] = plain.split(" ");
    found.set(`L${name};`, { access: parseInt(mark, 16), face: Boolean(parseInt(mark, 16) & 0x200), abstract: Boolean(parseInt(mark, 16) & 0x400), plain: /p/.test(mark) ? 1 : /q/.test(mark) ? 2 : 0, generic: Number(mark.split(",")[1] ?? 0), signature, parent: parent ? `L${parent};` : null, faces: faces.map((one) => `L${one};`) });
  }
  return found;
}

export const isShown = (type) => shown.has(type);
export const realBytes = (type) => (bodies ??= readBodies()).get(type) ?? null;
export const typeFacts = (type) => (types ??= readTypes()).get(type) ?? null;

export function ancestors(type) {
  const found = new Set([type]);
  for (const one of found) { const facts = typeFacts(one); if (!facts) continue; if (facts.parent) found.add(facts.parent); for (const face of facts.faces) found.add(face); }
  return found;
}
