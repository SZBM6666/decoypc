import { doubleBits, floatBits, JArray, JObject } from "./phone-vm.js";
import { compare, define, entries, hash, items, keyOf, KINDS, list, make, mapGet, mapPut, newMap, newSet, same } from "./phone-java.js";

const J = (name) => `Ljava/${name};`;
const U = (name) => J(`util/${name}`);
const isRef = (value) => (value === 0 || value === undefined ? null : value);
const raw = (value) => value ?? 0;
const run = (vm, fn, name, ...args) => { if (!fn) throw vm.error(J("lang/NullPointerException"), `Called ${name} of nothing`); return vm.invoke(fn, name, args); };
const refuse = (vm) => vm.error(J("lang/UnsupportedOperationException"));
const none = (vm) => vm.error(U("NoSuchElementException"));
const beyond = (vm, index, size) => vm.error(J("lang/IndexOutOfBoundsException"), `Index ${index} out of bounds for length ${size}`);
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));

const FOREIGN = "\0outside";
function halve(rows, order, key) {
  let low = 0, high = rows.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1, side = order(rows[middle][0], key);
    if (side === 0) return [middle, true];
    if (side < 0) low = middle + 1; else high = middle - 1;
  }
  return [low, false];
}

class Sorted extends Map {
  constructor(vm, comparator = null, order = null) {
    super();
    this.vm = vm;
    this.comparator = comparator;
    this.given = order;
    this.rows = [];
    this.count = 0;
    this.place = null;
  }
  order(a, b) {
    if (this.given) return this.given(a, b);
    const side = compare(this.vm, a, b, this.comparator);
    return side === 0 && !this.comparator && !a?.cls && !same(this.vm, a, b) ? -1 : side;
  }
  spot(key) { return halve(this.rows, (a, b) => this.order(a, b), key); }
  seek(key) {
    if (key === null && !this.comparator) throw this.vm.error(J("lang/NullPointerException"));
    const [at, exact] = this.spot(key);
    if (exact) return this.rows[at].id;
    let id = typeof key === "string" ? key : key?.kind === "box" ? keyOf(this.vm, key) : null;
    if (id === null || super.has(id)) id = `\0t${this.count++}`;
    this.place = { id, at, size: this.rows.length };
    return id;
  }
  set(id, row) {
    const old = super.get(id);
    if (old) this.rows[this.rows.indexOf(old)] = row;
    else this.rows.splice(this.place?.id === id && this.place.size === this.rows.length ? this.place.at : this.spot(row[0])[0], 0, row);
    row.id = id;
    return super.set(id, row);
  }
  delete(id) {
    const row = super.get(id);
    if (!row) return false;
    this.rows.splice(this.rows.indexOf(row), 1);
    return super.delete(id);
  }
  clear() { super.clear(); this.rows = []; }
  values() { return this.rows.values(); }
  entries() { return this.rows.map((row) => [row.id, row]).values(); }
  [Symbol.iterator]() { return this.entries(); }
}

class Window extends Map {
  constructor(base) { super(); this.vm = base.vm; this.base = base; }
  get size() { return this.rows.length; }
  spot(key) { return halve(this.rows, (a, b) => this.order(a, b), key); }
  get(id) { return id === FOREIGN ? undefined : this.base.get(id); }
  has(id) { return id !== FOREIGN && this.base.has(id); }
  delete(id) { return id !== FOREIGN && this.base.delete(id); }
  set(id, row) { if (id === FOREIGN) throw this.vm.error(J("lang/IllegalArgumentException"), "key out of range"); this.base.set(id, row); return this; }
  clear() { for (const row of [...this.rows]) this.base.delete(row.id); }
  values() { return this.rows.values(); }
  entries() { return this.rows.map((row) => [row.id, row]).values(); }
  [Symbol.iterator]() { return this.entries(); }
}
class Backwards extends Window {
  get rows() { return [...this.base.rows].reverse(); }
  get comparator() { const { base } = this; return make(U("Collections$ReverseComparator"), "fn", (name, [a, b]) => base.order(b, a)); }
  order(a, b) { return this.base.order(b, a); }
  seek(key) { return this.base.seek(key); }
}
class Range extends Window {
  constructor(base, low, high) { super(base); this.low = low; this.high = high; }
  get comparator() { return this.base.comparator; }
  order(a, b) { return this.base.order(a, b); }
  get rows() {
    let from = 0, to = this.base.rows.length;
    if (this.low) { const [at, exact] = this.base.spot(this.low.key); from = exact && !this.low.open ? at : exact ? at + 1 : at; }
    if (this.high) { const [at, exact] = this.base.spot(this.high.key); to = exact && this.high.closed ? at + 1 : at; }
    return this.base.rows.slice(from, Math.max(from, to));
  }
  seek(key) {
    const low = this.low ? this.order(key, this.low.key) : 1, high = this.high ? this.order(key, this.high.key) : -1;
    return low < 0 || low === 0 && this.low.open || high > 0 || high === 0 && !this.high.closed ? FOREIGN : this.base.seek(key);
  }
}

const entryOf = (row, fixed = false) => make(U(fixed ? "AbstractMap$SimpleImmutableEntry" : "HashMap$Node"), "entry", { get k() { return isRef(row[0]); }, get v() { return isRef(row[1]); }, row: fixed ? null : row });
const fixedEntry = (row) => (row ? make(U("AbstractMap$SimpleImmutableEntry"), "entry", { k: row[0], v: isRef(row[1]) }) : null);
const pack = (s, base) => { const object = make(U(s.kind === "map" ? "TreeMap$AscendingSubMap" : "TreeSet"), s.kind, base); object.comparator = base.comparator; return object; };
const rowsOf = (vm, s) => s.n.rows ?? entries(vm, s);
const near = (s, key, step) => {
  const rows = s.n.rows;
  if (!rows) return null;
  const [at, exact] = s.n.spot(key);
  return rows[step === "floor" ? (exact ? at : at - 1) : step === "lower" ? at - 1 : step === "ceiling" ? at : exact ? at + 1 : at] ?? null;
};
const sortOf = (vm, s) => {
  if (s.n.spot) return s.n;
  const sorted = new Sorted(vm, s.comparator ?? null);
  for (const row of s.n.values()) sorted.set(sorted.seek(row[0]), row);
  return (s.n = sorted);
};
const bound = (key, inclusive) => ({ key, open: !inclusive, closed: inclusive });
const isMore = (value) => value === true || value === 1;
const views = (get) => ({
  headMap: (s, a, vm) => pack(s, new Range(sortOf(vm, s), null, bound(a[0], isMore(a[1])))), tailMap: (s, a, vm) => pack(s, new Range(sortOf(vm, s), bound(a[0], a.length < 2 || isMore(a[1])), null)),
  subMap: (s, a, vm) => pack(s, new Range(sortOf(vm, s), bound(a[0], a.length < 4 || isMore(a[1])), a.length < 4 ? bound(a[1], false) : bound(a[2], isMore(a[3])))),
  comparator: (s) => s.n.comparator ?? s.comparator ?? null, ...get,
});
const shown = (row) => (row ? isRef(row[0]) : null);
const drop = (s, row) => { if (row) s.n.delete(row.id ?? [...s.n].find(([, one]) => one === row)?.[0]); return row; };
const must = (vm, row) => { if (!row) throw none(vm); return row; };
const ends = (s, a, vm, last) => rowsOf(vm, s).at(last ? -1 : 0);
const sub = views({});

const ITERATOR = (vm, rows, project, remove) => make(U("Iterator"), "iterator", { list: rows.map(project), rows, at: 0, remove: (value, at) => remove(rows[at]) });

function viewOf(vm, map, part) {
  const project = part === "keys" ? (row) => isRef(row[0]) : part === "values" ? (row) => isRef(row[1]) : (row) => entryOf(row);
  const name = map.n.spot ? { keys: "TreeMap$KeySet", values: "TreeMap$Values", entries: "TreeMap$EntrySet" } : { keys: "HashMap$KeySet", values: "HashMap$Values", entries: "HashMap$EntrySet" };
  const view = new JObject(U(name[part]));
  view.kind = part === "values" ? "list" : "set";
  const rows = () => rowsOf(vm, map);
  Object.defineProperty(view, "n", { get() {
    if (part === "values") return rows().map((row) => raw(row[1]));
    const found = new Map(), all = [];
    for (const [id, row] of map.n) { const one = [project(row), true]; one.id = id; found.set(id, one); all.push(one); }
    if (map.n.rows) found.rows = all; else if (/Tree|Skip/.test(map.type)) found.rows = rows().map((row) => [project(row), true]);
    return found;
  } });
  const find = (value) => (part === "keys" ? map.n.get(keyOf(vm, value, map.n)) : part === "entries" ? (value?.kind === "entry" ? [map.n.get(keyOf(vm, value.n.k, map.n))].find((row) => row && same(vm, isRef(row[1]), value.n.v)) : undefined) : rows().find((row) => same(vm, isRef(row[1]), value)));
  const removeRow = (row) => { if (!row) return false; if (row.id !== undefined && map.n.get(row.id) === row) return map.n.delete(row.id); return map.n.delete(keyOf(vm, row[0], map.n)); };
  const sift = (keep) => { let any = false; for (const row of rows()) if (!keep(project(row))) any = removeRow(row) || any; return any; };
  view.view = new Map(Object.entries({
    size: () => map.n.size, isEmpty: () => map.n.size === 0, contains: (value) => Boolean(find(value)), remove: (value) => removeRow(find(value)), clear: () => { map.n.clear(); },
    iterator: () => ITERATOR(vm, rows(), project, removeRow), removeIf: (test) => sift((one) => !run(vm, test, "test", one)), removeAll: (given) => { const gone = holder(vm, given); return sift((one) => !gone(one)); }, retainAll: (given) => sift(holder(vm, given)),
    add: () => { throw refuse(vm); }, addAll: () => { throw refuse(vm); }, comparator: () => map.n.comparator ?? map.comparator ?? null, toArray: (given) => { const all = rows().map((row) => raw(project(row))), type = given instanceof JArray ? given.type : given ? run(vm, given, "apply", 0).type : "[Ljava/lang/Object;"; return new JArray(type, all); },
  }));
  if (part === "keys" && map.n.spot) { view.sorted = () => pack({ kind: "set" }, map.n); }
  return view;
}
const holder = (vm, given) => {
  if (given?.kind === "set" && !given.view) return (one) => given.n.has(keyOf(vm, one, given.n));
  if (given?.view) return (one) => given.view.get("contains")(one);
  if (given?.cls && !given.kind) return (one) => Boolean(vm.invoke(given, "contains", [one]));
  const all = items(vm, given);
  return (one) => all.some((other) => same(vm, one, other));
};

const sealed = (object, how = 2) => { object.fixed = how; return object; };
const mirrorOf = (vm, inner, type) => {
  if (!inner) throw vm.error(J("lang/NullPointerException"));
  if (!["list", "set", "map"].includes(inner.kind)) return inner;
  const object = new JObject(type);
  object.kind = inner.kind;
  Object.defineProperty(object, "n", { get: () => inner.n });
  Object.defineProperty(object, "comparator", { get: () => inner.comparator });
  if (inner.view) object.view = inner.view;
  return sealed(object);
};

const siftUp = (vm, s, at) => {
  const heap = s.n, value = heap[at];
  while (at > 0) { const up = (at - 1) >>> 1; if (compare(vm, isRef(value), isRef(heap[up]), s.comparator) >= 0) break; heap[at] = heap[up]; at = up; }
  heap[at] = value;
};
const siftDown = (vm, s, at) => {
  const heap = s.n, value = heap[at], half = heap.length >>> 1;
  while (at < half) { let child = 2 * at + 1; if (child + 1 < heap.length && compare(vm, isRef(heap[child]), isRef(heap[child + 1]), s.comparator) > 0) child++; if (compare(vm, isRef(value), isRef(heap[child]), s.comparator) <= 0) break; heap[at] = heap[child]; at = child; }
  heap[at] = value;
};
const heapTake = (vm, s, at = 0) => {
  if (!s.n.length) return null;
  const value = s.n[at], last = s.n.pop();
  if (at < s.n.length) { s.n[at] = last; siftDown(vm, s, at); if (s.n[at] === last) siftUp(vm, s, at); }
  return isRef(value);
};
const heapAdd = (vm, s, value) => { if (value === null) throw vm.error(J("lang/NullPointerException")); vm.charge(24); s.n.push(value); siftUp(vm, s, s.n.length - 1); return true; };
const span = (a) => Number(a[0]) * (a[1]?.n ?? 1);
const HEAP = new Map(Object.entries({
  add: (s, a, vm) => heapAdd(vm, s, a[0]), offer: (s, a, vm) => heapAdd(vm, s, a[0]), put: (s, a, vm) => { heapAdd(vm, s, a[0]); }, addAll: (s, a, vm) => { const all = items(vm, a[0]); for (const one of all) heapAdd(vm, s, one); return all.length > 0; },
  poll: (s, a, vm) => (s.n.length || !a.length ? heapTake(vm, s) : vm.wait(() => s.n.length > 0, span(a), () => heapTake(vm, s))), take: (s, a, vm) => (s.n.length ? heapTake(vm, s) : vm.wait(() => s.n.length > 0, Infinity, () => heapTake(vm, s))),
  remove: (s, a, vm) => { if (!a.length) { if (!s.n.length) throw none(vm); return heapTake(vm, s); } const at = s.n.findIndex((one) => same(vm, isRef(one), a[0])); if (at < 0) return false; heapTake(vm, s, at); return true; },
  drainTo: (s, a, vm) => { let count = 0; while (s.n.length && count < (a[1] ?? Infinity)) { vm.invoke(a[0], "add", [heapTake(vm, s)]); count++; } return count; }, comparator: (s) => s.comparator ?? null, removeIf: (s, a, vm) => { const kept = s.n.filter((one) => !run(vm, a[0], "test", isRef(one))), changed = kept.length !== s.n.length; s.n = []; for (const one of kept) heapAdd(vm, s, one); return changed; },
}));

const GROWS = new Set("add addAll remove removeAll retainAll removeIf clear addFirst push addLast offer offerLast offerFirst put addElement pop pollFirst pollLast poll take removeFirst removeLast drainTo setSize removeElementAt insertElementAt removeElement removeAllElements removeFirstOccurrence removeLastOccurrence putFirst putLast takeFirst takeLast putAll putIfAbsent merge compute computeIfAbsent computeIfPresent pollFirstEntry pollLastEntry".split(" "));
const CHANGES = new Set("set setElementAt sort replaceAll replace".split(" "));
const HELD = new Set(["list", "set", "map"]);

function subList(vm, s, from, to) {
  const size = s.n.length;
  if (from < 0 || to > size || from > to) throw vm.error(J(from > to ? "lang/IllegalArgumentException" : "lang/IndexOutOfBoundsException"), from > to ? `fromIndex(${from}) > toIndex(${to})` : from < 0 ? `fromIndex = ${from}` : `toIndex = ${to}`);
  const part = new JObject(U("ArrayList$SubList"));
  part.kind = "list";
  part.fixed = s.fixed;
  let length = to - from, held = null;
  Object.defineProperty(part, "n", { get: () => held ?? s.n.slice(from, from + length), set() {} });
  part.around = (action) => {
    if (held) return action();
    held = s.n.slice(from, from + length);
    try { return action(); } finally {
      const now = held;
      held = null;
      const write = () => s.n.splice(from, length, ...now);
      if (s.around) s.around(write); else write();
      length = now.length;
    }
  };
  return part;
}

const place = (vm, s, index, extra = 0) => { if (!(index >= 0 && index < s.n.length + extra)) throw beyond(vm, index, s.n.length); };
const SNAPSHOT = /CopyOnWrite|Concurrent|Blocking/;
function walker(vm, s, at = 0) {
  const state = make(U("ListIterator"), "iterator", { list: s.around || SNAPSHOT.test(s.type) ? [...s.n] : s.n, at, last: -1, owner: s });
  state.n.size = state.n.list.length;
  state.n.live = !SNAPSHOT.test(s.type);
  return state;
}
const edit = (s, action) => (s.around ? s.around(action) : action());
const same0 = (vm, s) => { const { n } = s; if (n.live && n.owner && n.list.length !== n.size) throw vm.error(U("ConcurrentModificationException")); };

const indexIn = (vm, s, value) => s.n.findIndex((one) => same(vm, isRef(one), value));
const cut = (vm, s, at) => { if (at < 0) return false; s.n.splice(at, 1); return true; };
const total = (s) => (s.kind === "list" ? s.n.length : s.n?.size ?? 0);

export const COLLECTION_KINDS = table({
  list: {
    iterator: (s, a, vm) => (s.heap ? ITERATOR(vm, s.n.map((one) => [isRef(one)]), (row) => row[0], (row) => HEAP.get("remove")(s, [row[0]], vm)) : walker(vm, s)), listIterator: (s, a, vm) => { const at = a[0] ?? 0; place(vm, s, at, 1); return walker(vm, s, at); }, subList: (s, a, vm) => subList(vm, s, a[0], a[1]),
    equals: (s, a, vm) => { const other = a[0]; if (s === other) return true; if (!(other instanceof JObject) || other.kind !== "list" && !(other.cls && vm.isInstance(other, U("List")))) return false; const mine = s.n, theirs = other.kind === "list" ? other.n : items(vm, other); return mine.length === theirs.length && mine.every((one, i) => same(vm, isRef(one), isRef(theirs[i]))); },
    hashCode: (s, a, vm) => s.n.reduce((h, one) => (Math.imul(h, 31) + hash(vm, isRef(one))) | 0, 1), removeElementAt: (s, a, vm) => { place(vm, s, a[0]); s.n.splice(a[0], 1); }, insertElementAt: (s, a, vm) => { place(vm, s, a[1], 1); s.n.splice(a[1], 0, a[0]); }, setElementAt: (s, a, vm) => { place(vm, s, a[1]); s.n[a[1]] = a[0]; }, removeElement: (s, a, vm) => cut(vm, s, indexIn(vm, s, a[0])), removeAllElements: (s) => { s.n.length = 0; },
    removeFirstOccurrence: (s, a, vm) => cut(vm, s, indexIn(vm, s, a[0])), removeLastOccurrence: (s, a, vm) => cut(vm, s, s.n.findLastIndex((one) => same(vm, isRef(one), a[0]))), search: (s, a, vm) => { const at = s.n.findLastIndex((one) => same(vm, isRef(one), a[0])); return at < 0 ? -1 : s.n.length - at; },
    putFirst: (s, a) => { s.n.unshift(a[0]); }, putLast: (s, a) => { s.n.push(a[0]); }, takeFirst: (s, a, vm) => (s.n.length ? isRef(s.n.shift()) : vm.wait(() => s.n.length > 0, Infinity, () => isRef(s.n.shift()))), takeLast: (s, a, vm) => (s.n.length ? isRef(s.n.pop()) : vm.wait(() => s.n.length > 0, Infinity, () => isRef(s.n.pop()))),
    descendingIterator: (s, a, vm) => ITERATOR(vm, s.n.map((one) => [isRef(one)]).reverse(), (row) => row[0], (row) => cut(vm, s, s.n.findLastIndex((one) => isRef(one) === row[0]))), removeAll: (s, a, vm) => { const gone = holder(vm, a[0]), kept = s.n.filter((one) => !gone(isRef(one))), changed = kept.length !== s.n.length; s.n.splice(0, s.n.length, ...kept); return changed; }, retainAll: (s, a, vm) => { const kept = s.n.filter(((keep) => (one) => keep(isRef(one)))(holder(vm, a[0]))), changed = kept.length !== s.n.length; s.n.splice(0, s.n.length, ...kept); return changed; },
    removeIf: (s, a, vm) => { const kept = s.n.filter((one) => !run(vm, a[0], "test", isRef(one))), changed = kept.length !== s.n.length; if (changed) s.n.splice(0, s.n.length, ...kept); return changed; }, forEach: (s, a, vm) => { const { length } = s.n; for (let i = 0; i < s.n.length; i++) { run(vm, a[0], "accept", isRef(s.n[i])); if (s.n.length !== length && !SNAPSHOT.test(s.type)) throw vm.error(U("ConcurrentModificationException")); } },
    offer: (s, a, vm) => { if (s.room && s.n.length >= s.room) return a.length > 1 ? vm.wait(() => s.n.length < s.room, Number(a[1]) * (a[2]?.n ?? 1), () => { if (s.n.length >= s.room) return false; s.n.push(a[0]); return true; }) : false; vm.charge(24); s.n.push(a[0]); return true; }, put: (s, a, vm) => { if (s.room && s.n.length >= s.room) return vm.wait(() => s.n.length < s.room, Infinity, () => { s.n.push(a[0]); }); vm.charge(24); s.n.push(a[0]); return undefined; }, remainingCapacity: (s) => (s.room ? s.room - s.n.length : 2147483647),
    toString: (s, a, vm) => vm.world.show(vm, s), contains: (s, a, vm) => indexIn(vm, s, a[0]) >= 0,
    drainTo: (s, a, vm) => { const all = s.n.splice(0, a[1] ?? s.n.length); for (const one of all) vm.invoke(a[0], "add", [isRef(one)]); return all.length; },
  },
  set: {
    iterator: (s, a, vm) => ITERATOR(vm, rowsOf(vm, s), shown, (row) => (row.id !== undefined ? s.n.delete(row.id) : s.n.delete(keyOf(vm, row[0], s.n)))),
    equals: (s, a, vm) => { const other = a[0]; if (s === other) return true; if (!(other instanceof JObject) || other.kind !== "set" && !(other.cls && vm.isInstance(other, U("Set")))) return false; const mine = items(vm, s); if (mine.length !== (other.kind === "set" ? other.n.size : items(vm, other).length)) return false; const has = holder(vm, other); return mine.every(has); },
    hashCode: (s, a, vm) => items(vm, s).reduce((h, one) => (h + hash(vm, one)) | 0, 0), retainAll: (s, a, vm) => { const keep = holder(vm, a[0]); let any = false; for (const one of items(vm, s)) if (!keep(one)) any = s.n.delete(keyOf(vm, one, s.n)) || any; return any; }, addAll: (s, a, vm) => { let any = false; for (const one of items(vm, a[0])) any = vm.invoke(s, "add", [one]) === true || any; return Boolean(any); },
    headSet: (s, a, vm) => sub.headMap(s, a, vm), tailSet: (s, a, vm) => sub.tailMap(s, a, vm), subSet: (s, a, vm) => sub.subMap(s, a, vm), descendingSet: (s, a, vm) => pack(s, new Backwards(sortOf(vm, s))), comparator: sub.comparator, descendingIterator: (s, a, vm) => ITERATOR(vm, [...rowsOf(vm, s)].reverse(), shown, (row) => drop(s, row)),
    first: (s, a, vm) => shown(must(vm, ends(s, a, vm))), last: (s, a, vm) => shown(must(vm, ends(s, a, vm, true))), getFirst: (s, a, vm) => shown(must(vm, ends(s, a, vm))), getLast: (s, a, vm) => shown(must(vm, ends(s, a, vm, true))), pollFirst: (s, a, vm) => shown(drop(s, ends(s, a, vm))), pollLast: (s, a, vm) => shown(drop(s, ends(s, a, vm, true))), removeFirst: (s, a, vm) => shown(drop(s, must(vm, ends(s, a, vm)))), removeLast: (s, a, vm) => shown(drop(s, must(vm, ends(s, a, vm, true)))),
    ...Object.fromEntries(["floor", "lower", "ceiling", "higher"].map((step) => [step, (s, a, vm) => { sortOf(vm, s); return shown(near(s, a[0], step)); }])), toString: (s, a, vm) => vm.world.show(vm, s), clone: (s, a, vm) => copied(vm, s),
  },
  map: {
    keySet: (s, a, vm) => viewOf(vm, s, "keys"), values: (s, a, vm) => viewOf(vm, s, "values"), entrySet: (s, a, vm) => viewOf(vm, s, "entries"), sequencedKeySet: (s, a, vm) => viewOf(vm, s, "keys"), sequencedValues: (s, a, vm) => viewOf(vm, s, "values"), sequencedEntrySet: (s, a, vm) => viewOf(vm, s, "entries"),
    navigableKeySet: (s, a, vm) => pack({ kind: "set" }, sortOf(vm, s)), descendingKeySet: (s, a, vm) => pack({ kind: "set" }, new Backwards(sortOf(vm, s))), descendingMap: (s, a, vm) => pack(s, new Backwards(sortOf(vm, s))), headMap: sub.headMap, tailMap: sub.tailMap, subMap: sub.subMap, comparator: sub.comparator,
    get: (s, a, vm) => { const row = s.n.get(keyOf(vm, a[0], s.n)); if (!row) return null; if (s.recent) { const id = keyOf(vm, a[0], s.n); s.n.delete(id); s.n.set(id, row); } return isRef(row[1]); },
    put: (s, a, vm) => { const before = s.n.size, old = mapPut(vm, s, a[0], a[1]); if (s.n.size > before) eldest(vm, s); else if (s.recent) KINDS_GET(s, a, vm); return isRef(old); }, putAll: (s, a, vm) => { for (const [k, v] of pairsOf(vm, a[0])) if (s.cls) vm.invoke(s, "put", [k, v]); else mapPut(vm, s, k, v); }, putIfAbsent: (s, a, vm) => { const old = mapGet(vm, s, a[0]); if (isRef(old) === null) { mapPut(vm, s, a[0], a[1]); eldest(vm, s); return null; } return old; },
    remove: (s, a, vm) => { const id = keyOf(vm, a[0], s.n), row = s.n.get(id); if (a.length > 1) { if (!row || !same(vm, isRef(row[1]), a[1])) return false; return s.n.delete(id); } if (!row) return null; s.n.delete(id); return isRef(row[1]); }, replace: (s, a, vm) => { const row = s.n.get(keyOf(vm, a[0], s.n)); if (a.length > 2) { if (!row || !same(vm, isRef(row[1]), a[1])) return false; row[1] = a[2]; return true; } if (!row) return null; const old = row[1]; row[1] = a[1]; return isRef(old); },
    containsValue: (s, a, vm) => rowsOf(vm, s).some((row) => same(vm, isRef(row[1]), a[0])), equals: (s, a, vm) => { const other = a[0]; if (s === other) return true; if (!(other instanceof JObject) || other.kind !== "map" && !(other.cls && vm.isInstance(other, U("Map")))) return false; const theirs = pairsOf(vm, other), held = other.kind === "map" ? other : newMap(); if (held !== other) for (const [k, v] of theirs) mapPut(vm, held, k, v); return theirs.length === s.n.size && rowsOf(vm, s).every((row) => { const match = held.n.get(keyOf(vm, row[0], held.n)); return Boolean(match) && same(vm, isRef(row[1]), isRef(match[1])); }); }, hashCode: (s, a, vm) => rowsOf(vm, s).reduce((h, row) => (h + (hash(vm, isRef(row[0])) ^ hash(vm, isRef(row[1])))) | 0, 0),
    firstKey: (s, a, vm) => shown(must(vm, ends(s, a, vm))), lastKey: (s, a, vm) => shown(must(vm, ends(s, a, vm, true))), firstEntry: (s, a, vm) => fixedEntry(ends(s, a, vm)), lastEntry: (s, a, vm) => fixedEntry(ends(s, a, vm, true)), pollFirstEntry: (s, a, vm) => fixedEntry(drop(s, ends(s, a, vm))), pollLastEntry: (s, a, vm) => fixedEntry(drop(s, ends(s, a, vm, true))),
    ...Object.fromEntries(["floor", "lower", "ceiling", "higher"].flatMap((step) => [[`${step}Key`, (s, a, vm) => { sortOf(vm, s); return shown(near(s, a[0], step)); }], [`${step}Entry`, (s, a, vm) => { sortOf(vm, s); return fixedEntry(near(s, a[0], step)); }]])),
    toString: (s, a, vm) => vm.world.show(vm, s), clone: (s, a, vm) => copied(vm, s), propertyNames: (s, a, vm) => ITERATOR(vm, [...rowsOf(vm, s), ...(s.defaults ? rowsOf(vm, s.defaults) : [])], shown, () => {}), containsKey: (s, a, vm) => s.n.has(keyOf(vm, a[0], s.n)),
  },
  entry: { setValue: (s, a, vm) => { if (!s.n.row && /Immutable/.test(s.type)) throw refuse(vm); const old = s.n.v; if (s.n.row) s.n.row[1] = a[0]; else { s.n.v = a[0]; if (s.n.map) mapPut(vm, s.n.map, s.n.k, a[0]); } return old; }, equals: (s, a, vm) => { const other = a[0]; if (!(other instanceof JObject)) return false; const [k, v] = other.kind === "entry" ? [other.n.k, other.n.v] : other.cls && vm.isInstance(other, U("Map$Entry")) ? [vm.invoke(other, "getKey"), vm.invoke(other, "getValue")] : []; return k !== undefined && same(vm, s.n.k, k) && same(vm, s.n.v, v); } },
  iterator: {
    hasNext: (s) => s.n.at !== s.n.list.length, next: (s, a, vm) => { const { n } = s; same0(vm, s); if (n.at >= n.list.length) throw none(vm); n.last = n.at; return isRef(n.list[n.at++]); }, previous: (s, a, vm) => { const { n } = s; same0(vm, s); if (n.at <= 0) throw none(vm); n.last = --n.at; return isRef(n.list[n.at]); }, previousIndex: (s) => s.n.at - 1, nextIndex: (s) => s.n.at,
    remove: (s, a, vm) => {
      const { n } = s;
      if (n.owner) {
        if (n.last < 0 || n.last === undefined) throw vm.error(J("lang/IllegalStateException"));
        if (!n.live || n.owner.fixed) throw refuse(vm);
        edit(n.owner, () => { n.owner.n.splice(n.last, 1); });
        if (n.owner.around) n.list.splice(n.last, 1);
        n.at = n.last;
        n.last = -1;
        n.size = n.list.length;
      } else if (n.remove) n.remove(isRef(n.list[n.at - 1]), n.at - 1);
      else throw refuse(vm);
    },
    set: (s, a, vm) => { const { n } = s; if (n.last < 0 || !n.owner) throw vm.error(J("lang/IllegalStateException")); if (n.owner.fixed > 1) throw refuse(vm); edit(n.owner, () => { n.owner.n[n.last] = a[0]; }); n.list[n.last] = a[0]; }, add: (s, a, vm) => { const { n } = s; if (!n.owner || n.owner.fixed) throw refuse(vm); edit(n.owner, () => { n.owner.n.splice(n.at, 0, a[0]); }); if (n.owner.around) n.list.splice(n.at, 0, a[0]); n.at++; n.last = -1; n.size = n.list.length; },
  },
});
const KINDS_GET = (s, a, vm) => COLLECTION_KINDS.get("map").get("get")(s, a, vm);
const pairsOf = (vm, map) => { if (!map) throw vm.error(J("lang/NullPointerException")); return map.kind === "map" ? entries(vm, map).map((row) => [isRef(row[0]), isRef(row[1])]) : items(vm, vm.invoke(map, "entrySet")).map((one) => (one?.kind === "entry" ? [one.n.k, one.n.v] : [vm.invoke(one, "getKey"), vm.invoke(one, "getValue")])); };
const eldest = (vm, s) => {
  if (!s.cls) return;
  const own = vm.findVirtual(s.cls, "removeEldestEntry(Ljava/util/Map$Entry;)Z");
  if (!own?.offset) return;
  const first = s.n.entries().next().value;
  if (first && vm.call(own, s, [entryOf(first[1])])) s.n.delete(first[0]);
};
const ordered = (type) => /Tree|Skip/.test(type);
const copied = (vm, s) => {
  const copy = make(s.type, s.kind, ordered(s.type) || s.n.spot ? new Sorted(vm, s.comparator ?? null, s.n.given) : new Map());
  copy.comparator = s.comparator;
  for (const row of rowsOf(vm, s)) copy.n.set(keyOf(vm, row[0], copy.n), [...row]);
  return copy;
};

export function guarded(name, kind, action) {
  if (!HELD.has(kind)) return action;
  const grows = GROWS.has(name), changes = CHANGES.has(name), heap = kind === "list" ? HEAP.get(name) : null;
  return (s, a, vm, ref) => {
    if (s.fixed && (grows || changes && s.fixed > 1)) throw refuse(vm);
    if (s.view) { const own = s.view.get(name); if (own) return own(...a); if (s.sorted && NAVIGATES.has(name)) return action(s.sorted(), a, vm, ref); }
    if (heap && s.heap) return heap(s, a, vm, ref);
    return s.around && (grows || changes) ? s.around(() => action(s, a, vm, ref)) : action(s, a, vm, ref);
  };
}
const NAVIGATES = new Set("headSet tailSet subSet descendingSet descendingIterator floor lower ceiling higher pollFirst pollLast".split(" "));

const HASHED = new Set(["list", "set", "map", "entry", "decimal", "optional", "duration", "period", "yearmonth"]);
const EXACT = new Set(["list", "set", "map", "entry", "decimal", "optional", "duration", "period", "yearmonth", "time"]);
const guard = new Set();
const once = (value, action) => { if (guard.has(value)) return undefined; guard.add(value); try { return action(); } finally { guard.delete(value); } };
const lineOf = (vm, value, name) => { const found = vm.world.route(value.type, value.type, "", value.kind, name); return found && found !== vm.world.route("", "", "", "", name) ? found : null; };

export const contents = {
  tell(vm, value) { const own = lineOf(vm, value, "toString"); if (!own) return null; const text = once(value, () => own(value, [], vm, { owner: value.type, name: "toString", parameters: [], returns: J("lang/String") })); return typeof text === "string" ? text : null; },
  contentHash(vm, value) {
    const { kind, n, type } = value;
    if (kind === "box") return type === J("lang/Double") ? (() => { const bits = doubleBits(n); return Number(BigInt.asIntN(32, bits ^ (BigInt.asUintN(64, bits) >> 32n))); })() : type === J("lang/Float") ? floatBits(n) | 0 : typeof n === "bigint" ? Number(BigInt.asIntN(32, n ^ (BigInt.asUintN(64, n) >> 32n))) : undefined;
    if (kind === "uuid") { const bits = BigInt(`0x${String(n).replaceAll("-", "")}`), mixed = (bits >> 64n) ^ (bits & 0xffffffffffffffffn); return Number(BigInt.asIntN(32, (mixed >> 32n) ^ mixed)); }
    if (kind === "optional") return hash(vm, n);
    if (kind === "decimal") return (Math.imul(31, hashBig(n.u < 0n ? -n.u : n.u)) * (n.u < 0n ? -1 : n.u > 0n ? 1 : 0) + n.d) | 0;
    if (kind === "big") return hashBig(n);
    if (!HASHED.has(kind)) return undefined;
    const own = lineOf(vm, value, "hashCode");
    return own ? once(value, () => own(value, [], vm, {})) : undefined;
  },
  matches(vm, a, b) {
    if (a.kind === "decimal") return b.kind === "decimal" && a.n.u === b.n.u && a.n.d === b.n.d;
    if (a.kind === "optional") return b.kind === "optional" && same(vm, isRef(a.n), isRef(b.n));
    if (a.kind === "box") return b.kind === "box" && a.type === b.type && Object.is(a.n, b.n);
    if (!EXACT.has(a.kind)) return undefined;
    const own = lineOf(vm, a, "equals");
    return own ? Boolean(own(a, [b], vm, {})) : undefined;
  },
  order(vm, a, b) {
    if (a?.kind === "big" && b?.kind === "big") return a.n < b.n ? -1 : a.n > b.n ? 1 : 0;
    if (typeof a === "string" || !(a instanceof JObject)) return 0;
    const own = lineOf(vm, a, "compareTo");
    return own ? Number(own(a, [b], vm, {})) || 0 : a.kind === "file" || a.kind === "uuid" || a.kind === "uri" ? (String(a.n) < String(b?.n) ? -1 : String(a.n) > String(b?.n) ? 1 : 0) : 0;
  },
};
function hashBig(value) {
  let size = value < 0n ? -value : value, h = 0;
  const words = [];
  while (size) { words.push(Number(size & 0xffffffffn)); size >>= 32n; }
  for (const word of words.reverse()) h = (Math.imul(31, h) + word) | 0;
  return value < 0n ? Math.imul(h, -1) : h;
}

const startMap = (type) => (s, a, vm) => {
  const given = a[0] instanceof JObject && a[0].kind !== "class" ? a[0] : null, isMap = given && (given.kind === "map" || vm.isInstance(given, U("Map")));
  s.kind = "map";
  if (type === "tree") { s.comparator = given && !isMap ? given : given?.comparator ?? given?.n?.comparator ?? null; s.n = new Sorted(vm, s.comparator); }
  else if (type === "enum") s.n = new Sorted(vm, null, (x, y) => ordinal(vm, x) - ordinal(vm, y));
  else s.n = new Map();
  if (type === "linked" && a[2]) s.recent = true;
  if (type === "properties" && isMap) { s.defaults = given; return; }
  if (isMap) for (const [k, v] of pairsOf(vm, given)) mapPut(vm, s, k, v);
};
const ordinal = (vm, value) => value?.n?.ordinal ?? (value?.cls ? Number(vm.invoke(value, "ordinal")) : 0);
const startSet = (type) => (s, a, vm) => {
  const given = a[0] instanceof JObject ? a[0] : null, isOrder = given && type === "tree" && !["list", "set", "map"].includes(given.kind) && !vm.isInstance(given, U("Collection"));
  s.kind = "set";
  if (type === "tree") { s.comparator = isOrder ? given : given?.comparator ?? given?.n?.comparator ?? null; s.n = new Sorted(vm, s.comparator); } else s.n = new Map();
  if (given && !isOrder) for (const one of items(vm, given)) { const id = keyOf(vm, one, s.n); if (!s.n.has(id)) s.n.set(id, [one, true]); }
};
const startHeap = (s, a, vm) => {
  const given = a.find((one) => one instanceof JObject) ?? null, isFull = given && (["list", "set"].includes(given.kind) || vm.isInstance(given, U("Collection")));
  Object.assign(s, { kind: "list", n: [], heap: true, comparator: isFull ? given.comparator ?? null : given });
  if (isFull) for (const one of items(vm, given)) heapAdd(vm, s, one);
};
const startQueue = (s, a, vm) => { s.kind = "list"; s.n = a[0] instanceof JObject ? items(vm, a[0]) : []; if (typeof a[0] === "number") s.room = a[0]; };
const enumSet = (vm, values) => { const set = make(U("EnumSet"), "set", new Sorted(vm, null, (x, y) => ordinal(vm, x) - ordinal(vm, y))); for (const one of values) { const id = keyOf(vm, one, set.n); if (!set.n.has(id)) set.n.set(id, [one, true]); } return set; };
const fresh = (vm, type, values) => { const set = make(U(type), "set", new Map()); for (const one of values) { const id = keyOf(vm, one, set.n); if (!set.n.has(id)) set.n.set(id, [one, true]); } return set; };
const noNulls = (vm, values) => { if (values.includes(null)) throw vm.error(J("lang/NullPointerException")); return values; };
const givenTo = (vm, a) => (a.length === 1 && a[0] instanceof JArray ? items(vm, a[0]) : a);

export function collectionCalls(calls) {
  const H = new Map();
  define(H, [U("HashMap"), U("Hashtable"), U("WeakHashMap"), U("IdentityHashMap"), U("concurrent/ConcurrentHashMap")], { "<init>": startMap("hash") });
  define(H, U("LinkedHashMap"), { "<init>": startMap("linked") });
  define(H, U("Properties"), { "<init>": startMap("properties"), getProperty: (s, a, vm) => isRef(mapGet(vm, s, a[0])) ?? (s.defaults ? isRef(vm.invoke(s.defaults, "getProperty", [a[0]])) : null) ?? a[1] ?? null });
  define(H, [U("TreeMap"), U("concurrent/ConcurrentSkipListMap")], { "<init>": startMap("tree") });
  define(H, U("EnumMap"), { "<init>": startMap("enum") });
  define(H, [U("HashSet"), U("LinkedHashSet"), U("concurrent/CopyOnWriteArraySet")], { "<init>": startSet("hash") });
  define(H, [U("TreeSet"), U("concurrent/ConcurrentSkipListSet")], { "<init>": startSet("tree") });
  define(H, [U("PriorityQueue"), U("concurrent/PriorityBlockingQueue"), U("concurrent/DelayQueue")], { "<init>": startHeap });
  define(H, [U("concurrent/ArrayBlockingQueue"), U("concurrent/LinkedBlockingQueue"), U("concurrent/LinkedBlockingDeque")], { "<init>": startQueue });
  define(H, U("List"), { of: (s, a, vm) => sealed(list(noNulls(vm, givenTo(vm, a)).map(raw))), copyOf: (s, a, vm) => sealed(list(noNulls(vm, items(vm, a[0])).map(raw))) });
  define(H, U("Set"), { of: (s, a, vm) => { const values = noNulls(vm, givenTo(vm, a)), set = fresh(vm, "HashSet", values); if (set.n.size !== values.length) throw vm.error(J("lang/IllegalArgumentException"), "duplicate element"); return sealed(set); }, copyOf: (s, a, vm) => sealed(fresh(vm, "HashSet", noNulls(vm, items(vm, a[0])))) });
  for (const name of ["of", "ofEntries", "copyOf"]) { const old = calls.get(`${U("Map")}.${name}`); if (old) define(H, U("Map"), { [name]: (s, a, vm, ref) => { if (name === "of") noNulls(vm, a); return sealed(old(s, a, vm, ref)); } }); }
  define(H, U("Arrays"), { asList: (s, a, vm) => { if (!a[0]) throw vm.error(J("lang/NullPointerException")); if (!Array.isArray(a[0].data)) return list(items(vm, a[0]), U("Arrays$ArrayList")); return sealed(list(a[0].data, U("Arrays$ArrayList")), 1); } });
  const twins = {}, frozen = { Collection: "UnmodifiableCollection", List: "UnmodifiableRandomAccessList", Set: "UnmodifiableSet", Map: "UnmodifiableMap", SortedSet: "UnmodifiableSortedSet", SortedMap: "UnmodifiableSortedMap", NavigableSet: "UnmodifiableNavigableSet", NavigableMap: "UnmodifiableNavigableMap", SequencedCollection: "UnmodifiableCollection", SequencedSet: "UnmodifiableSet", SequencedMap: "UnmodifiableMap" };
  for (const [name, type] of Object.entries(frozen)) { twins[`unmodifiable${name}`] = (s, a, vm) => mirrorOf(vm, a[0], U(`Collections$${type}`)); twins[`synchronized${name}`] = (s, a) => a[0]; twins[`checked${name}`] = (s, a) => a[0]; }
  define(H, U("Collections"), {
    ...twins, emptyList: () => sealed(list()), emptyMap: () => sealed(newMap()), emptySet: () => sealed(newSet([])), emptySortedMap: (s, a, vm) => sealed(make(U("TreeMap"), "map", new Sorted(vm))), emptyNavigableMap: (s, a, vm) => sealed(make(U("TreeMap"), "map", new Sorted(vm))), emptySortedSet: (s, a, vm) => sealed(make(U("TreeSet"), "set", new Sorted(vm))), emptyNavigableSet: (s, a, vm) => sealed(make(U("TreeSet"), "set", new Sorted(vm))), emptyListIterator: (s, a, vm) => walker(vm, sealed(list())),
    singletonList: (s, a) => sealed(list([raw(a[0])])), singleton: (s, a, vm) => sealed(fresh(vm, "HashSet", [a[0]])), singletonMap: (s, a, vm) => { const map = newMap(); mapPut(vm, map, a[0], a[1]); return sealed(map); }, nCopies: (s, a) => sealed(list(new Array(Math.max(0, Math.min(a[0], 1e6))).fill(raw(a[1])))),
    sort: (s, a, vm) => { vm.invoke(a[0], "sort", [a[1] ?? null]); }, reverse: (s, a) => { if (a[0]?.kind === "list") edit(a[0], () => { a[0].n.reverse(); }); }, swap: (s, a) => { if (a[0]?.kind === "list") edit(a[0], () => { const { n } = a[0]; [n[a[1]], n[a[2]]] = [n[a[2]], n[a[1]]]; }); }, shuffle: (s, a, vm) => { if (a[0]?.kind !== "list" || a[0].fixed > 1) return; edit(a[0], () => { const { n } = a[0]; for (let i = n.length; i > 1; i--) { const at = Number(a[1] ? vm.invoke(a[1], "nextInt", [i]) : Math.floor(vm.world.random?.() ?? 0)) || 0; [n[i - 1], n[at]] = [n[at], n[i - 1]]; } }); },
    rotate: (s, a) => { if (a[0]?.kind !== "list" || !a[0].n.length) return; edit(a[0], () => { const { n } = a[0], by = ((a[1] % n.length) + n.length) % n.length; n.unshift(...n.splice(n.length - by, by)); }); }, fill: (s, a) => { if (a[0]?.kind === "list") edit(a[0], () => { a[0].n.fill(raw(a[1])); }); }, copy: (s, a, vm) => { const from = items(vm, a[1]); if (a[0].n.length < from.length) throw vm.error(J("lang/IndexOutOfBoundsException"), "Source does not fit in dest"); edit(a[0], () => { from.forEach((one, i) => { a[0].n[i] = raw(one); }); }); },
    disjoint: (s, a, vm) => { const has = holder(vm, a[1]); return !items(vm, a[0]).some(has); }, frequency: (s, a, vm) => items(vm, a[0]).filter((one) => same(vm, a[1], one)).length, addAll: (s, a, vm) => { let any = false; for (const one of items(vm, a[1])) any = vm.invoke(a[0], "add", [one]) !== false || any; return any; }, replaceAll: (s, a, vm) => { let any = false; if (a[0]?.kind === "list") edit(a[0], () => { a[0].n.forEach((one, i) => { if (same(vm, isRef(one), a[1])) { a[0].n[i] = raw(a[2]); any = true; } }); }); return any; },
    indexOfSubList: (s, a, vm) => { const all = items(vm, a[0]), part = items(vm, a[1]); for (let i = 0; i + part.length <= all.length; i++) if (part.every((one, k) => same(vm, one, all[i + k]))) return i; return -1; }, lastIndexOfSubList: (s, a, vm) => { const all = items(vm, a[0]), part = items(vm, a[1]); for (let i = all.length - part.length; i >= 0; i--) if (part.every((one, k) => same(vm, one, all[i + k]))) return i; return -1; },
    newSetFromMap: (s, a, vm) => make(U("Collections$SetFromMap"), "set", /Skip|Tree/.test(a[0]?.type ?? "") ? new Sorted(vm, a[0].comparator ?? null) : new Map()), asLifoQueue: (s, a) => { const stack = list([], U("ArrayDeque")); if (a[0]?.kind === "list") stack.n = a[0].n; return stack; },
  });
  const every = calls.get(`${U("EnumSet")}.allOf`), whole = (vm, type) => items(vm, every(null, [vm.mirror(type)], vm, {})), typeOf = (value) => value?.type;
  define(H, U("EnumSet"), {
    allOf: (s, a, vm) => { const set = enumSet(vm, whole(vm, a[0].n)); set.of = a[0].n; return set; }, noneOf: (s, a, vm) => { const set = enumSet(vm, []); set.of = a[0]?.n; return set; }, of: (s, a, vm) => { const set = enumSet(vm, a.flatMap((one) => (one instanceof JArray ? items(vm, one) : [one]))); set.of = typeOf(a[0]); return set; }, copyOf: (s, a, vm) => { const values = items(vm, a[0]), set = enumSet(vm, values); set.of = a[0]?.of ?? typeOf(values[0]); return set; },
    complementOf: (s, a, vm) => { const held = items(vm, a[0]), type = a[0]?.of ?? typeOf(held[0]), set = enumSet(vm, type ? whole(vm, type).filter((one) => !held.includes(one)) : []); set.of = type; return set; }, range: (s, a, vm) => { const all = whole(vm, typeOf(a[0])), set = enumSet(vm, all.slice(all.indexOf(a[0]), all.indexOf(a[1]) + 1)); set.of = typeOf(a[0]); return set; },
  });
  return H;
}
export { sealed };
