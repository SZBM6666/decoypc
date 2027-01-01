import { box, compare, decode, define, encode, entries, items, iterate, list, make, mapGet, mapPut, newMap, newSet, readAll, regex, same, show, unsigned } from "./phone-java.js";
import { native } from "./java-library.js";
import { JArray, JObject } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const K = (name) => `Lkotlin/${name};`;
const MAX_TEXT = 4e6;

const real = (value) => (value === 0 || value === undefined ? null : value);
const ask = (vm, block, ...args) => {
  if (!block) throw vm.error(J("lang/NullPointerException"), "Called invoke of nothing");
  return vm.invoke(block, "invoke", args);
};
const holds = (vm, block, ...args) => { const answer = ask(vm, block, ...args); return Boolean(answer?.kind === "box" ? answer.n : answer); };
const word = (vm, value) => (typeof value === "number" ? String.fromCharCode(value) : show(vm, value));
const fail = (vm, type, text) => { throw vm.error(J(type), text); };
const values = (vm, given) => (given?.kind === "map" ? entries(vm, given).map(([key, value]) => pair(key, value)) : given?.kind === "kotlinrange" ? numbers(given.n) : given?.kind === "stream" ? [...given.n] : typeof given === "string" ? Array.from(given, (letter) => box("C", letter.charCodeAt(0))) : wrapped(given) ?? items(vm, given));
const LETTERS = new Set(["I", "J", "Z", "B", "C", "S", "F", "D"]);
const wrapped = (given) => (given instanceof JArray && LETTERS.has(given.type[1]) ? Array.from(given.data, (one) => box(given.type[1], one)) : null);
const pair = (first, second) => { const made = make(K("Pair"), "kotlinpair", [real(first), real(second)]); made.set("first", real(first)); made.set("second", real(second)); return made; };
const numbers = ({ from, to, step }) => { const found = []; for (let at = from; (step > 0 ? at <= to : at >= to) && found.length < 200000; at += step) found.push(box("I", at)); return found; };
const range = (from, to, step = 1) => { const made = make(K("ranges/IntRange"), "kotlinrange", { from, to, step }); made.set("first", from); made.set("last", to); made.set("step", step); return made; };
const comparatorOf = (vm, order) => native(J("util/Comparator"), (name, [a, b]) => (name === "compare" ? order(a, b) : null));

const optional = (count, run) => (s, a, vm, ref) => {
  const mask = a[count] ?? 0, given = a.slice(0, count);
  for (let i = 1; i < count; i++) if (mask & (1 << (i - 1))) given[i] = undefined;
  return run(s, given, vm, ref);
};
const withDefaults = (methods) => Object.fromEntries(Object.entries(methods).flatMap(([name, [count, run]]) => [[name, run], [`${name}$default`, optional(count, run)]]));

const joined = (vm, given, [separator, prefix, postfix, limit, cut, block]) => {
  const all = values(vm, given), shown = limit >= 0 && limit !== undefined ? all.slice(0, limit) : all;
  const parts = shown.map((one) => show(vm, block ? ask(vm, block, one) : one));
  if (shown.length < all.length) parts.push(show(vm, cut ?? "..."));
  return `${show(vm, prefix ?? "")}${parts.join(show(vm, separator ?? ", "))}${show(vm, postfix ?? "")}`;
};
const sameText = (a, b, loose) => (loose ? a.toLowerCase() === b.toLowerCase() : a === b);
const place = (vm, text, wanted, from, loose, last) => {
  const [whole, part] = [show(vm, text), word(vm, wanted)].map((one) => (loose ? one.toLowerCase() : one));
  return last ? whole.lastIndexOf(part, from ?? Infinity) : whole.indexOf(part, from ?? 0);
};
const beside = (after, last) => [3, (s, a, vm) => {
  const text = show(vm, a[0]), wanted = word(vm, a[1]), at = last ? text.lastIndexOf(wanted) : text.indexOf(wanted);
  return at < 0 ? a[2] ?? text : after ? text.slice(at + wanted.length) : text.slice(0, at);
}];
const splitAt = (vm, a) => {
  const text = show(vm, a[0]), limit = a[3] ?? 0;
  const marks = a[1] instanceof JArray ? Array.from(a[1].data, (one) => word(vm, one)) : a[1]?.kind === "kotlinregex" ? null : [word(vm, a[1])];
  const pattern = marks ? new RegExp(marks.filter(Boolean).map((mark) => mark.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "(?!)", a[2] ? "gi" : "g") : regex(vm, a[1].n.text, a[1].n.flags, "g");
  const found = []; let from = 0;
  for (const match of text.matchAll(pattern)) {
    if (limit > 0 && found.length >= limit - 1 || found.length > 100000) break;
    if (!match[0] && (!match.index || match.index >= text.length)) continue;
    found.push(text.slice(from, match.index)); from = match.index + match[0].length;
  }
  return [...found, text.slice(from)];
};
const trimmed = (start, end) => (s, a, vm) => {
  const letters = a[1] instanceof JArray ? new Set(Array.from(a[1].data, (one) => String.fromCharCode(one))) : null;
  const drop = (letter) => (a[1] instanceof JObject ? holds(vm, a[1], box("C", letter.charCodeAt(0))) : letters ? letters.has(letter) : /\s/.test(letter));
  const text = show(vm, a[0]); let from = 0, to = text.length;
  while (start && from < to && drop(text[from])) from++;
  while (end && to > from && drop(text[to - 1])) to--;
  return text.slice(from, to);
};
const marginless = (vm, given, mark) => {
  const lines = show(vm, given).split(/\r?\n/);
  const kept = lines.filter((line, i) => (i && i < lines.length - 1) || line.trim());
  if (mark !== undefined) return kept.map((line) => { const at = line.search(/\S/); return at >= 0 && line.startsWith(mark, at) ? line.slice(at + mark.length) : line; }).join("\n");
  const indent = Math.min(...kept.filter((line) => line.trim()).map((line) => line.search(/\S/)));
  return kept.map((line) => line.slice(Number.isFinite(indent) ? indent : 0)).join("\n");
};
const parsed = (letter, pattern, low, high) => (s, a, vm) => {
  const text = show(vm, a[0]), base = a[1] ?? 10;
  if (base !== 10) { const value = parseInt(text, base); return Number.isNaN(value) || value.toString(base) !== text.toLowerCase().replace(/^0+(?=.)/, "") ? null : box(letter, letter === "J" ? BigInt(value) : value); }
  if (!pattern.test(text)) return null;
  if (letter === "D" || letter === "F") return box(letter, Number(text));
  const value = BigInt(text);
  return value < low || value > high ? null : box(letter, letter === "J" ? value : Number(value));
};
const matchOf = (vm, match) => (match ? make(K("text/MatchResult"), "kotlinmatch", match) : null);
const groupsOf = (match) => list(match.map((one) => one ?? ""));

const TEXT = {
  ...withDefaults({
    split: [4, (s, a, vm) => list(splitAt(vm, a))],
    contains: [3, (s, a, vm) => (a[1]?.kind === "kotlinregex" ? regex(vm, a[1].n.text, a[1].n.flags).test(show(vm, a[0])) : place(vm, a[0], a[1], 0, a[2]) >= 0)],
    startsWith: [3, (s, a, vm) => place(vm, show(vm, a[0]).slice(0, word(vm, a[1]).length), a[1], 0, a[2]) === 0],
    endsWith: [3, (s, a, vm) => sameText(show(vm, a[0]).slice(Math.max(0, show(vm, a[0]).length - word(vm, a[1]).length)), word(vm, a[1]), a[2])],
    equals: [3, (s, a, vm) => (a[0] && a[1] ? sameText(show(vm, a[0]), show(vm, a[1]), a[2]) : !a[0] && !a[1])],
    replace: [4, (s, a, vm) => { const text = show(vm, a[0]), from = word(vm, a[1]), to = word(vm, a[2]); vm.charge(text.length); const done = a[3] ? text.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), () => to) : text.split(from).join(to); if (done.length > MAX_TEXT) fail(vm, "lang/OutOfMemoryError"); return done; }],
    replaceFirst: [4, (s, a, vm) => show(vm, a[0]).replace(word(vm, a[1]), () => word(vm, a[2]))],
    indexOf: [4, (s, a, vm) => place(vm, a[0], a[1], a[2], a[3])], lastIndexOf: [4, (s, a, vm) => place(vm, a[0], a[1], a[2], a[3], true)],
    substringBefore: beside(false, false), substringAfter: beside(true, false), substringBeforeLast: beside(false, true), substringAfterLast: beside(true, true),
    trimMargin: [2, (s, a, vm) => marginless(vm, a[0], a[1] ?? "|")], prependIndent: [2, (s, a, vm) => show(vm, a[0]).split("\n").map((line) => (a[1] ?? "    ") + line).join("\n")],
    padStart: [3, (s, a, vm) => show(vm, a[0]).padStart(Math.min(a[1], 1e6), word(vm, a[2] ?? 32))], padEnd: [3, (s, a, vm) => show(vm, a[0]).padEnd(Math.min(a[1], 1e6), word(vm, a[2] ?? 32))],
    encodeToByteArray: [4, (s, a, vm) => vm.bytes(encode(show(vm, a[0])))], decodeToString: [4, (s, a) => decode(unsigned(a[0]).subarray(a[1] ?? 0, a[2]))],
  }),
  substring: (s, a, vm) => (a[1] instanceof JObject ? show(vm, a[0]).slice(a[1].n.from, a[1].n.to + 1) : show(vm, a[0]).slice(a[1], a[2])),
  trim: trimmed(true, true), trimStart: trimmed(true, false), trimEnd: trimmed(false, true), trimIndent: (s, a, vm) => marginless(vm, a[0]),
  repeat: (s, a, vm) => { const text = show(vm, a[0]); if (text.length * a[1] > MAX_TEXT) fail(vm, "lang/OutOfMemoryError"); return text.repeat(Math.max(0, a[1])); },
  isBlank: (s, a, vm) => !show(vm, a[0]).trim(), lines: (s, a, vm) => list(show(vm, a[0]).split(/\r\n|\r|\n/)), reversed: (s, a, vm) => [...show(vm, a[0])].reverse().join(""),
  removePrefix: (s, a, vm) => { const text = show(vm, a[0]), part = show(vm, a[1]); return text.startsWith(part) ? text.slice(part.length) : text; }, removeSuffix: (s, a, vm) => { const text = show(vm, a[0]), part = show(vm, a[1]); return part && text.endsWith(part) ? text.slice(0, -part.length) : text; },
  removeSurrounding: (s, a, vm) => { const text = show(vm, a[0]), first = show(vm, a[1]), last = show(vm, a[2] ?? a[1]); return text.length >= first.length + last.length && text.startsWith(first) && text.endsWith(last) ? text.slice(first.length, text.length - last.length) : text; },
  drop: (s, a, vm) => show(vm, a[0]).slice(a[1]), dropLast: (s, a, vm) => show(vm, a[0]).slice(0, Math.max(0, show(vm, a[0]).length - a[1])), take: (s, a, vm) => show(vm, a[0]).slice(0, a[1]), takeLast: (s, a, vm) => show(vm, a[0]).slice(Math.max(0, show(vm, a[0]).length - a[1])),
  chunked: (s, a, vm) => list(show(vm, a[0]).match(new RegExp(`[\\s\\S]{1,${Math.max(1, a[1] | 0)}}`, "g")) ?? []), getLastIndex: (s, a, vm) => show(vm, a[0]).length - 1, getIndices: (s, a, vm) => range(0, show(vm, a[0]).length - 1),
  capitalize: (s, a, vm) => show(vm, a[0]).replace(/^./, (one) => one.toUpperCase()), decapitalize: (s, a, vm) => show(vm, a[0]).replace(/^./, (one) => one.toLowerCase()),
  toIntOrNull: parsed("I", /^[+-]?\d+$/, -2147483648n, 2147483647n), toLongOrNull: parsed("J", /^[+-]?\d+$/, -(2n ** 63n), 2n ** 63n - 1n), toDoubleOrNull: parsed("D", /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i), toFloatOrNull: parsed("F", /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i),
  first: (s, a, vm) => show(vm, a[0]).charCodeAt(0) || 0, last: (s, a, vm) => show(vm, a[0]).charCodeAt(show(vm, a[0]).length - 1) || 0, firstOrNull: (s, a, vm) => { const text = show(vm, a[0]); return text ? box("C", text.charCodeAt(0)) : null; },
  toByteArray: (s, a, vm) => vm.bytes(encode(show(vm, a[0]))), getCASE_INSENSITIVE_ORDER: (s, a, vm) => comparatorOf(vm, (x, y) => { const [one, two] = [show(vm, x).toLowerCase(), show(vm, y).toLowerCase()]; return one < two ? -1 : one > two ? 1 : 0; }), isWhitespace: (s, a) => /\s/.test(String.fromCharCode(a[0])), checkRadix: (s, a) => a[0],
};

const found = (vm, a, last) => { const all = values(vm, a[0]), kept = a[1] ? all.filter((one) => holds(vm, a[1], one)) : all; return last ? kept.at(-1) ?? null : kept[0] ?? null; };
const strict = (last) => (s, a, vm) => { const one = found(vm, a, last); if (one === null && !values(vm, a[0]).length) fail(vm, "util/NoSuchElementException", "List is empty."); return one; };
const distinct = (vm, given) => { const kept = []; const seen = newSet([]); for (const one of given) if (!mapGet(vm, seen, one)) { mapPut(vm, seen, one, true); kept.push(one); } return kept; };
const setOf = (vm, given) => { const made = newSet([], J("util/LinkedHashSet")); for (const one of given) mapPut(vm, made, one, true); return made; };
const without = (vm, a) => { const drop = a[1] instanceof JObject && !["", "box"].includes(a[1].kind ?? "") && a[1].kind !== "enum" ? setOf(vm, values(vm, a[1])) : setOf(vm, [a[1]]); return values(vm, a[0]).filter((one) => !mapGet(vm, drop, one)); };
const withMore = (vm, a, ref) => [...values(vm, a[0]), ...(/Iterable|Collection|\[|Sequence/.test(ref.parameters?.[1] ?? "") ? values(vm, a[1]) : [a[1]])];
const given = (vm, a) => (a.length === 1 && a[0] instanceof JArray ? values(vm, a[0]) : a);
const best = (vm, all, sign, by) => all.reduce((top, one) => (top === null || sign * compare(vm, by ? ask(vm, by, one) : one, by ? ask(vm, by, top) : top) > 0 ? one : top), null);
const count = (letter) => (s, a, vm) => { const all = values(vm, a[0]).map((one) => one?.n ?? 0); return letter === "J" ? BigInt.asIntN(64, all.reduce((sum, one) => sum + BigInt(one), 0n)) : letter === "I" ? all.reduce((sum, one) => (sum + Number(one)) | 0, 0) : all.reduce((sum, one) => sum + Number(one), 0); };
const inPlace = (vm, target, all) => { if (target?.kind === "list" && Array.isArray(target.n)) target.n.splice(0, target.n.length, ...all); };
const filtered = (vm, target, keep) => {
  if (target?.kind === "list") { const kept = target.n.filter((one) => keep(real(one))), changed = kept.length !== target.n.length; inPlace(vm, target, kept); return changed; }
  let changed = false;
  if (target?.n instanceof Map) for (const [key, [one]] of [...target.n]) if (!keep(one)) { target.n.delete(key); changed = true; }
  return changed;
};

const GROUPS = {
  ...withDefaults({ joinToString: [7, (s, a, vm) => joined(vm, a[0], a.slice(1))], binarySearch: [4, (s, a, vm) => values(vm, a[0]).findIndex((one) => same(vm, one, a[1]))] }),
  listOf: (s, a, vm) => list(given(vm, a)), mutableListOf: (s, a, vm) => list(given(vm, a)), arrayListOf: (s, a, vm) => list(given(vm, a)), emptyList: () => list([]), listOfNotNull: (s, a, vm) => list(given(vm, a).filter((one) => real(one) !== null)),
  toList: (s, a, vm) => list(values(vm, a[0])), toMutableList: (s, a, vm) => list(values(vm, a[0])), toSet: (s, a, vm) => setOf(vm, values(vm, a[0])), toMutableSet: (s, a, vm) => setOf(vm, values(vm, a[0])), toHashSet: (s, a, vm) => setOf(vm, values(vm, a[0])), asList: (s, a, vm) => list(values(vm, a[0])), asIterable: (s, a, vm) => list(values(vm, a[0])),
  collectionSizeOrDefault: (s, a, vm) => (a[0]?.kind === "list" ? a[0].n.length : a[0]?.n instanceof Map ? a[0].n.size : a[1]), getIndices: (s, a, vm) => range(0, values(vm, a[0]).length - 1), getLastIndex: (s, a, vm) => values(vm, a[0]).length - 1, count: (s, a, vm) => values(vm, a[0]).length,
  first: strict(false), last: strict(true), firstOrNull: (s, a, vm) => found(vm, a, false), lastOrNull: (s, a, vm) => found(vm, a, true), single: strict(false), singleOrNull: (s, a, vm) => { const all = values(vm, a[0]); return all.length === 1 ? all[0] : null; },
  getOrNull: (s, a, vm) => values(vm, a[0])[a[1]] ?? null, elementAt: (s, a, vm) => { const all = values(vm, a[0]); if (a[1] < 0 || a[1] >= all.length) fail(vm, "lang/IndexOutOfBoundsException", String(a[1])); return all[a[1]]; }, elementAtOrNull: (s, a, vm) => values(vm, a[0])[a[1]] ?? null,
  contains: (s, a, vm, ref) => { const type = ref.parameters?.[1] ?? "", wanted = LETTERS.has(type) ? box(type, a[1]) : real(a[1]); return values(vm, a[0]).some((one) => one === wanted || same(vm, one, wanted)); }, indexOf: (s, a, vm) => values(vm, a[0]).findIndex((one) => same(vm, one, real(a[1]))),
  drop: (s, a, vm) => list(values(vm, a[0]).slice(a[1])), dropLast: (s, a, vm) => { const all = values(vm, a[0]); return list(all.slice(0, Math.max(0, all.length - a[1]))); }, take: (s, a, vm) => list(values(vm, a[0]).slice(0, a[1])), takeLast: (s, a, vm) => { const all = values(vm, a[0]); return list(all.slice(Math.max(0, all.length - a[1]))); },
  distinct: (s, a, vm) => list(distinct(vm, values(vm, a[0]))), reversed: (s, a, vm) => list(values(vm, a[0]).reverse()), asReversed: (s, a, vm) => list(values(vm, a[0]).reverse()), asReversedMutable: (s, a, vm) => list(values(vm, a[0]).reverse()), reverse: (s, a, vm) => inPlace(vm, a[0], values(vm, a[0]).reverse()), shuffled: (s, a, vm) => list(values(vm, a[0])),
  sorted: (s, a, vm) => list(values(vm, a[0]).sort((x, y) => compare(vm, x, y))), sortedDescending: (s, a, vm) => list(values(vm, a[0]).sort((x, y) => compare(vm, y, x))), sortedWith: (s, a, vm) => list(values(vm, a[0]).sort((x, y) => compare(vm, x, y, a[1]))), sort: (s, a, vm) => inPlace(vm, a[0], values(vm, a[0]).sort((x, y) => compare(vm, x, y))), sortWith: (s, a, vm) => inPlace(vm, a[0], values(vm, a[0]).sort((x, y) => compare(vm, x, y, a[1]))),
  plus: (s, a, vm, ref) => { const all = withMore(vm, a, ref); return a[0] instanceof JArray ? new JArray(a[0].type, LETTERS.has(a[0].type[1]) ? a[0].data.constructor.from(all.map((one) => one?.kind === "box" ? one.n : one)) : all.map((one) => one ?? 0)) : list(all); }, minus: (s, a, vm) => list(without(vm, a)), intersect: (s, a, vm) => { const other = setOf(vm, values(vm, a[1])); return setOf(vm, values(vm, a[0]).filter((one) => mapGet(vm, other, one))); }, union: (s, a, vm) => setOf(vm, [...values(vm, a[0]), ...values(vm, a[1])]),
  addAll: (s, a, vm) => { const more = values(vm, a[1]); for (const one of more) vm.invoke(a[0], "add", [one]); return more.length > 0; }, removeAll: (s, a, vm) => { if (a[1]?.cls || a[1]?.kind === "fn") return filtered(vm, a[0], (one) => !holds(vm, a[1], one)); const drop = setOf(vm, values(vm, a[1])); return filtered(vm, a[0], (one) => !mapGet(vm, drop, one)); }, retainAll: (s, a, vm) => { if (a[1]?.cls || a[1]?.kind === "fn") return filtered(vm, a[0], (one) => holds(vm, a[1], one)); const keep = setOf(vm, values(vm, a[1])); return filtered(vm, a[0], (one) => Boolean(mapGet(vm, keep, one))); },
  zip: (s, a, vm) => { const other = values(vm, a[1]); return list(values(vm, a[0]).slice(0, other.length).map((one, i) => pair(one, other[i]))); }, flatten: (s, a, vm) => list(values(vm, a[0]).flatMap((one) => values(vm, one))), withIndex: (s, a, vm) => list(values(vm, a[0]).map((one, i) => { const made = make(K("collections/IndexedValue"), "kotlinpair", [box("I", i), one]); made.indexed = true; made.set("index", i); made.set("value", one); return made; })), chunked: (s, a, vm) => { const all = values(vm, a[0]), parts = []; for (let i = 0; i < all.length; i += Math.max(1, a[1])) parts.push(list(all.slice(i, i + Math.max(1, a[1])))); return list(parts); },
  maxOrNull: (s, a, vm) => best(vm, values(vm, a[0]), 1), minOrNull: (s, a, vm) => best(vm, values(vm, a[0]), -1), sumOfInt: count("I"), sumOfLong: count("J"), sumOfDouble: count("D"), sum: (s, a, vm, ref) => count(ref.returns)(s, a, vm), average: (s, a, vm) => { const all = values(vm, a[0]); return all.reduce((sum, one) => sum + Number(one.n), 0) / all.length; },
  filterNotNull: (s, a, vm) => list(values(vm, a[0]).filter((one) => real(one) !== null)), toIntArray: (s, a, vm) => new JArray("[I", Int32Array.from(values(vm, a[0]), (one) => one.n)), toByteArray: (s, a, vm) => vm.bytes(Uint8Array.from(values(vm, a[0]), (one) => one.n)), toLongArray: (s, a, vm) => new JArray("[J", BigInt64Array.from(values(vm, a[0]), (one) => one.n)), toCharArray: (s, a, vm) => new JArray("[C", Uint16Array.from(values(vm, a[0]), (one) => one.n)),
  throwIndexOverflow: (s, a, vm) => fail(vm, "lang/ArithmeticException", "Index overflow has happened."), throwCountOverflow: (s, a, vm) => fail(vm, "lang/ArithmeticException", "Count overflow has happened."), asSequence: (s, a, vm) => list(values(vm, a[0])),
  copyOfRange: (s, a) => new JArray(a[0].type, a[0].data.slice(a[1], a[2])), sliceArray: (s, a) => new JArray(a[0].type, a[0].data.slice(a[1].n.from, a[1].n.to + 1)), slice: (s, a, vm) => list(values(vm, a[0]).slice(a[1].n.from, a[1].n.to + 1)), reversedArray: (s, a) => new JArray(a[0].type, a[0].data.slice().reverse()),
};
const LAZY = {
  map: (s, a, vm) => list(values(vm, a[0]).map((one) => ask(vm, a[1], one))), mapNotNull: (s, a, vm) => list(values(vm, a[0]).map((one) => ask(vm, a[1], one)).filter((one) => real(one) !== null)), filter: (s, a, vm) => list(values(vm, a[0]).filter((one) => holds(vm, a[1], one))), filterNot: (s, a, vm) => list(values(vm, a[0]).filter((one) => !holds(vm, a[1], one))), flatMap: (s, a, vm) => list(values(vm, a[0]).flatMap((one) => values(vm, ask(vm, a[1], one)))), any: (s, a, vm) => values(vm, a[0]).some((one) => !a[1] || holds(vm, a[1], one)), emptySequence: () => list([]), sequenceOf: (s, a, vm) => list(given(vm, a)),
  takeWhile: (s, a, vm) => { const kept = []; for (const one of values(vm, a[0])) { if (!holds(vm, a[1], one)) break; kept.push(one); } return list(kept); }, onEach: (s, a, vm) => { for (const one of values(vm, a[0])) ask(vm, a[1], one); return a[0]; },
};
const pairsInto = (vm, map, all) => { for (const one of all) { const [key, value] = one?.kind === "kotlinpair" ? one.n : Array.isArray(one) ? one : [null, null]; mapPut(vm, map, key, value); } return map; };
const mapFrom = (vm, a) => pairsInto(vm, newMap([], J("util/LinkedHashMap")), a.flatMap((one) => values(vm, one?.kind === "kotlinpair" ? list([one]) : one)));
const MAPS = {
  mapOf: (s, a, vm) => mapFrom(vm, a), mutableMapOf: (s, a, vm) => mapFrom(vm, a), hashMapOf: (s, a, vm) => mapFrom(vm, a), linkedMapOf: (s, a, vm) => mapFrom(vm, a), emptyMap: () => newMap([]), toMap: (s, a, vm) => (a[1]?.kind === "map" ? pairsInto(vm, a[1], values(vm, a[0])) : mapFrom(vm, a)), toMutableMap: (s, a, vm) => mapFrom(vm, a),
  sortedMapOf: (s, a, vm) => { const map = mapFrom(vm, a); map.type = J("util/TreeMap"); return map; }, toSortedMap: (s, a, vm) => { const map = mapFrom(vm, [a[0]]); map.type = J("util/TreeMap"); if (a[1]) map.comparator = a[1]; return map; }, toList: (s, a, vm) => list(values(vm, a[0])), mapCapacity: (s, a) => (a[0] < 3 ? a[0] + 1 : Math.min(2147483647, Math.trunc(a[0] / 0.75 + 1))),
  plus: (s, a, vm) => mapFrom(vm, a), minus: (s, a, vm) => { const map = mapFrom(vm, [a[0]]); for (const key of a[1]?.kind === "list" || a[1]?.kind === "set" ? values(vm, a[1]) : [a[1]]) vm.invoke(map, "remove", [key]); return map; }, putAll: (s, a, vm) => { pairsInto(vm, a[0], values(vm, a[1])); }, getValue: (s, a, vm) => { const value = mapGet(vm, a[0], a[1]); if (value === null) fail(vm, "util/NoSuchElementException", `Key ${show(vm, a[1])} is missing in the map.`); return value; },
};
const numeric = (ref) => (LETTERS.has(ref.parameters?.[0]) ? (x, y) => (x < y ? -1 : x > y ? 1 : 0) : null);
const bounded = (low, high) => (s, a, vm, ref) => {
  const order = numeric(ref) ?? ((x, y) => compare(vm, x, y)), limits = a[1]?.kind === "kotlinrange" ? [a[1].n.from, a[1].n.to] : [low ? a[1] : null, high ? a[low ? 2 : 1] : null];
  if (limits[0] !== null && order(a[0], limits[0]) < 0) return limits[0];
  return limits[1] !== null && order(a[0], limits[1]) > 0 ? limits[1] : a[0];
};
const kindOf = (ref, last) => { const type = ref.parameters?.[last] ?? ""; return /^Ljava\/net\/URL;/.test(type) ? "url" : "file"; };
const contentOf = (vm, source, ref) => (kindOf(ref, 0) === "url" ? readAll(vm, vm.invoke(source, "openStream", [])) : vm.world.phone.readFile(vm, source.n));
const FILES = {
  ...withDefaults({
    readText: [2, (s, a, vm, ref) => decode(contentOf(vm, a[0], ref), a[1]?.n ?? "utf-8")], writeText: [3, (s, a, vm) => { vm.world.phone.write(a[0].n, encode(show(vm, a[1]), a[2]?.n ?? "utf-8")); }], appendText: [3, (s, a, vm) => { vm.world.phone.append(a[0].n, encode(show(vm, a[1]), a[2]?.n ?? "utf-8")); }],
    readLines: [2, (s, a, vm, ref) => { const lines = decode(contentOf(vm, a[0], ref), a[1]?.n ?? "utf-8").split(/\r?\n/); if (lines.at(-1) === "") lines.pop(); return list(lines); }],
    copyTo: [4, (s, a, vm) => { vm.world.phone.write(a[1].n, vm.world.phone.readFile(vm, a[0].n).slice()); return a[1]; }],
  }),
  readBytes: (s, a, vm, ref) => vm.bytes(contentOf(vm, a[0], ref)), writeBytes: (s, a, vm) => { vm.world.phone.write(a[0].n, unsigned(a[1]).slice()); }, appendBytes: (s, a, vm) => { vm.world.phone.append(a[0].n, unsigned(a[1]).slice()); },
  getExtension: (s, a) => /\.([^.\\/]*)$/.exec(a[0].n)?.[1] ?? "", getNameWithoutExtension: (s, a) => a[0].n.split(/[\\/]/).at(-1).replace(/\.[^.]*$/, ""), getName: (s, a) => a[0].n.split(/[\\/]/).at(-1), resolve: (s, a, vm) => vm.construct?.(J("io/File"), [a[0], show(vm, a[1])]) ?? make(J("io/File"), "file", `${a[0].n.replace(/[\\/]$/, "")}\\${show(vm, a[1])}`),
  deleteRecursively: (s, a, vm) => vm.invoke(a[0], "delete", []) !== false,
};
const started = (s, a, vm) => {
  const [start, , , name, , block] = a, thread = make(J("lang/Thread"), "thread", { name: name ? show(vm, name) : "Thread-1", target: native(J("lang/Runnable"), () => { ask(vm, block); return null; }) });
  if (start !== 0) vm.invoke(thread, "start", []);
  return thread;
};
const lazy = (s, a) => make(K("Lazy"), "kotlinlazy", { block: a.at(-1), ready: false, value: null });
const unlazy = (vm, s) => { if (!s.n.ready) { s.n.value = ask(vm, s.n.block); s.n.ready = true; } return s.n.value; };
const picked = (vm, a, ref) => { const range = a.find((one) => one?.kind === "kotlinrange"), numbersGiven = a.filter((one) => typeof one === "number" || typeof one === "bigint"); const [low, high] = range ? [range.n.from, range.n.to + 1] : numbersGiven.length > 1 ? numbersGiven : [0, numbersGiven[0] ?? 2147483647]; return ref.returns === "J" ? BigInt(low) : Math.trunc(Number(low) + (Number(high) - Number(low)) * 0.37); };

export const KOTLIN_KINDS = new Map(Object.entries({
  kotlinpair: { getFirst: (s) => s.n[0], getSecond: (s) => s.n[1], component1: (s) => (s.indexed ? s.n[0].n : s.n[0]), component2: (s) => s.n[1], getIndex: (s) => s.n[0].n, getValue: (s) => s.n[1], copy: (s, a) => pair(a[0], a[1]), toString: (s, a, vm) => `(${show(vm, s.n[0])}, ${show(vm, s.n[1])})`, equals: (s, a, vm) => a[0]?.kind === "kotlinpair" && s.n.every((one, i) => one === a[0].n[i] || same(vm, one, a[0].n[i])) },
  kotlinrange: { getFirst: (s) => s.n.from, getLast: (s) => s.n.to, getStep: (s) => s.n.step, getStart: (s) => box("I", s.n.from), getEndInclusive: (s) => box("I", s.n.to), contains: (s, a) => { const value = Number(a[0]?.n ?? a[0]); return value >= s.n.from && value <= s.n.to; }, isEmpty: (s) => s.n.from > s.n.to, iterator: (s) => iterate(numbers(s.n)), toString: (s) => `${s.n.from}..${s.n.to}` },
  kotlinlazy: { getValue: (s, a, vm) => unlazy(vm, s), isInitialized: (s) => s.n.ready },
  kotlinregex: {
    matches: (s, a, vm) => { const text = show(vm, a[0]), match = regex(vm, s.n.text, s.n.flags).exec(text); return regex(vm, `^(?:${s.n.text})$`, s.n.flags).test(text) && Boolean(match); }, containsMatchIn: (s, a, vm) => regex(vm, s.n.text, s.n.flags).test(show(vm, a[0])), matchEntire: (s, a, vm) => matchOf(vm, regex(vm, `^(?:${s.n.text})$`, s.n.flags).exec(show(vm, a[0]))),
    find: (s, a, vm) => matchOf(vm, regex(vm, s.n.text, s.n.flags).exec(show(vm, a[0]).slice(a[1] ?? 0))), findAll: (s, a, vm) => list([...show(vm, a[0]).matchAll(regex(vm, s.n.text, s.n.flags, "g"))].slice(0, 50000).map((one) => matchOf(vm, one))),
    replace: (s, a, vm) => show(vm, a[0]).replace(regex(vm, s.n.text, s.n.flags, "g"), typeof a[1] === "string" ? a[1].replace(/\$(\d)/g, "$$$1") : (...found) => { const at = found.findIndex((one) => typeof one === "number"), match = found.slice(0, at); match.index = found[at]; return show(vm, ask(vm, a[1], matchOf(vm, match))); }), split: (s, a, vm) => list(splitAt(vm, [a[0], s, 0, a[1]])), getPattern: (s) => s.n.text, toString: (s) => s.n.text,
  },
  kotlinmatch: { getValue: (s) => s.n[0], getGroupValues: (s) => groupsOf(s.n), getRange: (s) => range(s.n.index ?? 0, (s.n.index ?? 0) + s.n[0].length - 1), getGroups: (s) => list(s.n.map((one) => (one === undefined ? null : make(K("text/MatchGroup"), "kotlinmatch", [one])))), getDestructured: (s) => make(K("text/MatchResult$Destructured"), "kotlinmatch", s.n), ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`component${i + 1}`, (s) => s.n[i + 1] ?? ""])) },
}).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));

export function kotlinCalls() {
  const H = new Map();
  const needed = (kind) => (s, a, vm) => { if (real(a[0]) === null) fail(vm, "lang/NullPointerException", `${show(vm, a[1] ?? "value")} ${kind}`); };
  define(H, K("jvm/internal/Intrinsics"), {
    areEqual: (s, a, vm) => real(a[0]) === real(a[1]) || same(vm, real(a[0]), real(a[1])), compare: (s, a) => (a[0] < a[1] ? -1 : a[0] > a[1] ? 1 : 0), checkNotNull: needed("must not be null"), checkNotNullParameter: () => {}, checkParameterIsNotNull: () => {}, checkNotNullExpressionValue: () => {}, checkExpressionValueIsNotNull: () => {}, reifiedOperationMarker: () => {}, needClassReification: () => {}, stringPlus: (s, a, vm) => show(vm, a[0]) + show(vm, a[1]),
    throwUninitializedPropertyAccessException: (s, a, vm) => { throw vm.error("Lkotlin/UninitializedPropertyAccessException;", `lateinit property ${show(vm, a[0])} has not been initialized`); }, throwNpe: (s, a, vm) => fail(vm, "lang/NullPointerException", show(vm, a[0] ?? "")),
  });
  define(H, [K("text/StringsKt"), K("text/StringsKt__StringsKt"), K("text/StringsKt__StringsJVMKt"), K("text/CharsKt")], TEXT);
  define(H, [K("collections/CollectionsKt"), K("collections/ArraysKt")], GROUPS);
  define(H, K("sequences/SequencesKt"), { ...GROUPS, ...LAZY });
  define(H, K("collections/SetsKt"), { ...GROUPS, setOf: (s, a, vm) => setOf(vm, given(vm, a)), mutableSetOf: (s, a, vm) => setOf(vm, given(vm, a)), hashSetOf: (s, a, vm) => setOf(vm, given(vm, a)), linkedSetOf: (s, a, vm) => setOf(vm, given(vm, a)), emptySet: () => newSet([]), plus: (s, a, vm, ref) => setOf(vm, withMore(vm, a, ref)), minus: (s, a, vm) => setOf(vm, without(vm, a)) });
  define(H, K("collections/MapsKt"), MAPS);
  define(H, K("sequences/Sequence"), { iterator: (s, a, vm) => iterate(values(vm, s)) });
  define(H, K("ranges/RangesKt"), { coerceAtLeast: bounded(true, false), coerceAtMost: bounded(false, true), coerceIn: bounded(true, true), until: (s, a) => range(Number(a[0]), Number(a[1]) - 1), rangeTo: (s, a) => range(Number(a[0]?.n ?? a[0]), Number(a[1]?.n ?? a[1])), downTo: (s, a) => range(Number(a[0]), Number(a[1]), -1), step: (s, a) => range(a[0].n.from, a[0].n.to, Math.sign(a[0].n.step) * Number(a[1])) });
  define(H, [K("ranges/IntRange"), K("ranges/LongRange"), K("ranges/CharRange")], { "<init>": (s, a) => { const made = range(Number(a[0]), Number(a[1])); s.kind = made.kind; s.n = made.n; for (const [name, value] of [["first", made.n.from], ["last", made.n.to], ["step", 1]]) s.set(name, value); } });
  define(H, K("internal/ProgressionUtilKt"), { getProgressionLastElement: (s, a) => { const [from, to, step] = a.map(Number); const last = step > 0 ? (from >= to ? to : to - ((to - from) % step)) : from <= to ? to : to + ((from - to) % -step); return typeof a[0] === "bigint" ? BigInt(last) : last; } });
  define(H, K("TuplesKt"), { to: (s, a) => pair(a[0], a[1]) });
  define(H, K("Pair"), { "<init>": (s, a) => { const made = pair(a[0], a[1]); s.kind = made.kind; s.n = made.n; s.set("first", made.n[0]); s.set("second", made.n[1]); } });
  define(H, [K("LazyKt"), K("LazyKt__LazyJVMKt")], { lazy, lazyOf: (s, a) => make(K("Lazy"), "kotlinlazy", { ready: true, value: a[0] }) });
  define(H, K("comparisons/ComparisonsKt"), { compareValues: (s, a, vm) => compare(vm, a[0], a[1]), naturalOrder: (s, a, vm) => comparatorOf(vm, (x, y) => compare(vm, x, y)), reverseOrder: (s, a, vm) => comparatorOf(vm, (x, y) => compare(vm, y, x)), maxOf: (s, a) => (a[0] > a[1] ? a[0] : a[1]), minOf: (s, a) => (a[0] < a[1] ? a[0] : a[1]) });
  define(H, [K("io/FilesKt"), K("io/path/PathsKt"), K("io/TextStreamsKt")], FILES);
  define(H, K("io/TextStreamsKt"), { readText: (s, a, vm, ref) => (kindOf(ref, 0) === "url" ? decode(contentOf(vm, a[0], ref), a[1]?.n ?? "utf-8") : (() => { const { text, at } = a[0]?.n ?? {}; if (typeof text !== "string") return ""; a[0].n.at = text.length; return text.slice(at); })()), readLines: (s, a) => list((a[0]?.n?.text ?? "").slice(a[0]?.n?.at ?? 0).split(/\r?\n/)), "readText$default": (s, a, vm, ref) => decode(contentOf(vm, a[0], ref)) });
  const copied = (s, a, vm) => { const data = readAll(vm, a[0]); vm.invoke(a[1], "write", [vm.bytes(data), 0, data.length]); return BigInt(data.length); };
  define(H, K("io/ByteStreamsKt"), { readBytes: (s, a, vm) => vm.bytes(readAll(vm, a[0])), copyTo: copied, "copyTo$default": copied });
  define(H, K("io/CloseableKt"), { closeFinally: (s, a, vm) => { if (a[0]) vm.invoke(a[0], "close", []); } });
  define(H, K("concurrent/ThreadsKt"), { thread: started, "thread$default": optional(6, (s, a, vm) => started(s, a, vm)) });
  define(H, [K("random/RandomKt"), K("random/Random"), K("random/Random$Default")], { nextInt: (s, a, vm, ref) => picked(vm, a, ref), nextLong: (s, a, vm, ref) => picked(vm, a, ref) });
  define(H, K("math/MathKt"), { roundToInt: (s, a) => Math.round(a[0]) | 0, roundToLong: (s, a) => BigInt(Math.round(a[0])), log: (s, a) => Math.log(a[0]) / Math.log(a[1]) });
  define(H, K("text/Regex"), { "<init>": (s, a, vm) => { s.kind = "kotlinregex"; s.n = { text: show(vm, a[0]), flags: a[1]?.kind === "enum" && /IGNORE_CASE/.test(a[1].n.name) ? 2 : 0 }; }, "find$default": (s, a, vm) => vm.invoke(a[0], "find", [a[1], 0]), "findAll$default": (s, a, vm) => vm.invoke(a[0], "findAll", [a[1], 0]) });
  return H;
}
