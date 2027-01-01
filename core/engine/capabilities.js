import { openImage, readImports, readManaged, readNativeFunctions } from "./code.js";

const WINSOCK = { 1: "accept", 2: "bind", 3: "closesocket", 4: "connect", 8: "htonl", 9: "htons", 10: "ioctlsocket", 11: "inet_addr", 12: "inet_ntoa", 13: "listen", 16: "recv", 17: "recvfrom", 18: "select", 19: "send", 20: "sendto", 21: "setsockopt", 22: "shutdown", 23: "socket", 51: "gethostbyaddr", 52: "gethostbyname", 57: "gethostname", 111: "wsagetlasterror", 115: "wsastartup", 116: "wsacleanup" };
const MAX_DISTINCT_TEXTS = 60000;
const MAX_TRIES = 200;
const WINDOW = 512;
const trigramOf = (a, b, c) => (Math.imul((a & 255) | ((b & 255) << 8) | ((c & 255) << 16), 0x9e3779b1) >>> 7) & 0xffffff;

function hasNumber(bytes, chunks, value, managed) {
  if (value === 0) return true;
  const little = [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255];
  const large = value > 0xffffffff;
  const high = large ? Math.floor(value / 4294967296) : 0;
  for (const [from, to] of chunks) {
    for (let at = from; at < to; at++) {
      if (bytes[at] !== little[0]) {
        if (managed && value <= 8 && bytes[at] === 0x16 + value) return true;
        continue;
      }
      if (bytes[at + 1] === little[1] && bytes[at + 2] === little[2] && bytes[at + 3] === little[3]) {
        if (!large) return true;
        if ((bytes[at + 4] | (bytes[at + 5] << 8) | (bytes[at + 6] << 16) | (bytes[at + 7] << 24)) >>> 0 === high) return true;
      }
      if (value < 256 && at > from + 1 && (managed ? bytes[at - 1] === 0x1f : bytes[at - 1] === 0x6a || (value >= 32 && (bytes[at - 2] === 0x83 || bytes[at - 2] === 0x80 || bytes[at - 1] === 0x3c)))) return true;
      if (value > 255 && value < 65536 && bytes[at + 1] === little[1] && at >= from + 3 && (bytes[at - 2] === 0x66 || bytes[at - 3] === 0x66)) return true;
    }
  }
  return false;
}

export class CapabilitySet {
  constructor({ features, rules }) {
    this.features = features;
    this.rules = rules;
    this.users = features.map(() => []);
    this.dependents = rules.map(() => []);
    this.queued = new Uint8Array(rules.length);
    this.isFileRule = rules.map((rule) => rule[3] === 0);
    this.byName = new Map();
    const collect = (node, index) => {
      if (node[0] === "feature") this.users[node[1]].push(index);
      else if (node[0] === "times") this.users[node[2]].push(index);
      else if (node[0] === "rule") for (const other of node.slice(1)) this.dependents[other].push(index);
      else for (const part of node.slice(1)) if (Array.isArray(part)) collect(part, index);
    };
    rules.forEach((rule, index) => collect(rule[4], index));
    this.tests = new Map();
    this.byTrigram = new Map();
    this.unindexed = [];
    this.busy = new Uint8Array(65536);
    const index = (id, literal, test) => {
      this.tests.set(id, test);
      if (literal.length < 3) { this.unindexed.push(id); return; }
      const trigram = trigramOf(literal.charCodeAt(0), literal.charCodeAt(1), literal.charCodeAt(2));
      this.busy[trigram & 65535] = 1;
      if (!this.byTrigram.has(trigram)) this.byTrigram.set(trigram, []);
      this.byTrigram.get(trigram).push([id, literal]);
    };
    features.forEach(([kind, value, options, literal], id) => {
      if (kind === "regex") { let expression = null; index(id, literal, (text) => (expression ??= new RegExp(value, `${options}m`)).test(text)); }
      else if (kind === "substring") index(id, value.toLowerCase(), (text) => text.includes(value));
      else this.byName.set(`${kind}|${value}`, id);
    });
  }

  searchText(text, wanted = () => true) {
    const lower = text.toLowerCase();
    const found = new Set();
    const tries = new Map();
    const isShort = text.length <= WINDOW * 2;
    const check = (id, at) => {
      const count = tries.get(id) ?? 0;
      if (count >= MAX_TRIES || found.has(id) || (!count && !wanted(id))) { tries.set(id, MAX_TRIES); return; }
      tries.set(id, isShort ? MAX_TRIES : count + 1);
      if (this.tests.get(id)(isShort ? text : text.slice(Math.max(0, at - WINDOW), at + WINDOW))) found.add(id);
    };
    let a = lower.charCodeAt(0);
    let b = lower.charCodeAt(1);
    for (let i = 2; i < lower.length; i++) {
      const c = lower.charCodeAt(i);
      const trigram = trigramOf(a, b, c);
      if (this.busy[trigram & 65535]) for (const [id, literal] of this.byTrigram.get(trigram) ?? []) if (lower.startsWith(literal, i - 2)) check(id, i - 2);
      a = b;
      b = c;
    }
    if (isShort) this.unindexed.forEach((id) => check(id, 0));
    return found;
  }

  idsOfText(text) {
    const ids = [];
    const exact = this.byName.get(`string|${text}`);
    if (exact !== undefined) ids.push(exact);
    ids.push(...this.searchText(text));
    return ids;
  }

  idsOfApi({ library, name }) {
    let plain = name.toLowerCase();
    if (name[0] === "#" && library === "ws2_32") plain = WINSOCK[name.slice(1)] ?? plain;
    const names = [`api|${plain}`];
    if (/[a-z0-9][AW]$/.test(name)) names.push(`api|${plain.slice(0, -1)}`);
    if (name[0] === "#") names.push(`api|${library}.${name}`);
    return names.map((key) => this.byName.get(key)).filter((id) => id !== undefined);
  }

  idsOfMember(member) {
    const plain = member.toLowerCase();
    const type = plain.slice(0, plain.indexOf("::"));
    const spaces = [];
    for (let at = type.lastIndexOf("."); at > 0; at = type.lastIndexOf(".", at - 1)) spaces.push(`namespace|${type.slice(0, at)}`);
    return [`member|${plain}`, `class|${type}`, ...spaces].map((key) => this.byName.get(key)).filter((id) => id !== undefined);
  }

  judge(present, counts, facts, known) {
    const { rules, users, dependents, features } = this;
    const queued = this.queued.fill(0);
    let first = rules.length;
    const queue = (index) => { queued[index] = 1; if (index < first) first = index; };
    for (const id of present) for (const index of users[id]) queue(index);
    for (const index of known) dependents[index].forEach(queue);
    const matched = new Set();
    const numbers = new Map();
    const test = (node) => {
      const [kind, first, ...rest] = node;
      if (kind === "feature") {
        if (features[first][0] !== "number") return present.has(first);
        if (!numbers.has(first)) numbers.set(first, facts.number?.(features[first][1]) ?? false);
        return numbers.get(first);
      }
      if (kind === "and") return test(first) && rest.every(test);
      if (kind === "or") return test(first) || rest.some(test);
      if (kind === "not") return !test(first);
      if (kind === "some") { let found = 0; for (const part of rest) if (test(part) && ++found >= first) return true; return false; }
      if (kind === "times") return (counts.get(rest[0]) ?? 0) >= first;
      if (kind === "rule") return [first, ...rest].some((index) => matched.has(index) || known.has(index));
      if (kind === "managed") return facts.managed;
      return kind === "arch" ? facts.bits === first : kind === "always";
    };
    for (let index = first; index < rules.length; index++) {
      if (!queued[index] || this.isFileRule[index] !== facts.wholeFile || known.has(index) || !test(rules[index][4])) continue;
      matched.add(index);
      dependents[index].forEach(queue);
    }
    return matched;
  }

  run(bytes, wholeText = "") {
    const image = openImage(bytes);
    if (!image) return [];
    let code = null;
    try { code = readManaged(image); } catch { code = null; }
    const managed = code !== null;
    let slots = new Map();
    try {
      if (managed) slots = readImports(image);
      else code = readNativeFunctions(image);
      slots = code.slots ?? slots;
    } catch { code = { functions: [] }; }
    const textIds = new Map();
    const apiIds = new Map();
    const memberIds = new Map();
    const lookup = (cache, key, find) => { if (!cache.has(key)) cache.set(key, find()); return cache.get(key); };
    const found = new Map();
    for (const method of code.functions) {
      const present = new Set();
      const counts = new Map();
      const add = (id) => { present.add(id); counts.set(id, (counts.get(id) ?? 0) + 1); };
      for (const api of method.apis) lookup(apiIds, api, () => this.idsOfApi(api)).forEach(add);
      for (const member of method.members ?? []) lookup(memberIds, member, () => this.idsOfMember(member)).forEach(add);
      for (const text of method.texts) if (textIds.size < MAX_DISTINCT_TEXTS || textIds.has(text)) lookup(textIds, text, () => this.idsOfText(text)).forEach(add);
      if (!present.size) continue;
      const facts = { managed, bits: image.wide ? 64 : 32, wholeFile: false, number: (value) => hasNumber(bytes, method.chunks, value, managed) };
      for (const index of this.judge(present, counts, facts, new Set())) found.set(index, (found.get(index) ?? 0) + 1);
    }
    const present = new Set();
    for (const slot of slots.values()) {
      this.idsOfApi(slot).forEach((id) => present.add(id));
      const imported = this.byName.get(`import|${slot.name.toLowerCase()}`);
      if (imported !== undefined) present.add(imported);
    }
    for (const section of image.sections) { const id = this.byName.get(`section|${section.name}`); if (id !== undefined) present.add(id); }
    const textual = new Set(this.rules.flatMap((rule, index) => (rule[3] === 0 ? [index] : [])));
    this.searchText(wholeText, (id) => this.users[id].some((index) => textual.has(index))).forEach((id) => present.add(id));
const wholeLines = new Map(this.features.flatMap(([kind, value], id) => (kind === "string" && this.users[id].some((index) => textual.has(index)) ? [[value, id]] : [])));
    for (const line of wholeText.split("\n")) { const id = wholeLines.get(line); if (id !== undefined) present.add(id); }
    for (const index of this.judge(present, new Map(), { managed, bits: image.wide ? 64 : 32, wholeFile: true }, new Set(found.keys()))) found.set(index, 1);
    return [...found].filter(([index]) => !this.rules[index][2]).map(([index, places]) => ({ name: this.rules[index][0], namespace: this.rules[index][1], places }));
  }
}
