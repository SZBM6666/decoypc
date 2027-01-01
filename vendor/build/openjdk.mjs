import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { ClassFile } from "../../sandbox/java-class.js";

const [from, to] = process.argv.slice(2);
const util = (names) => names.split(" ").map((name) => `java/util/${name}`);
const SHOWN = [
  ...util("AbstractCollection AbstractList AbstractMap AbstractQueue AbstractSequentialList AbstractSet Dictionary Observable EventObject EventListenerProxy"),
  "java/io/StreamTokenizer", "java/beans/PropertyChangeSupport", "java/beans/PropertyChangeEvent", "java/beans/IndexedPropertyChangeEvent", "java/beans/PropertyChangeListenerProxy", "java/beans/ChangeListenerMap", "java/beans/VetoableChangeSupport", "java/beans/VetoableChangeListenerProxy",
];
const FACES = [
  "java/lang/Iterable", "java/lang/CharSequence", "java/lang/reflect/AnnotatedElement", "java/lang/reflect/Type", "java/security/Principal", "java/util/zip/Checksum", "java/net/http/WebSocket$Listener",
  ...util("Spliterator Spliterator$OfPrimitive Spliterator$OfInt Spliterator$OfLong Spliterator$OfDouble PrimitiveIterator PrimitiveIterator$OfInt PrimitiveIterator$OfLong PrimitiveIterator$OfDouble"),
  ...util("Collection Comparator Deque Enumeration Iterator List ListIterator Map Map$Entry NavigableMap NavigableSet Queue SequencedCollection SequencedMap SequencedSet Set SortedMap SortedSet concurrent/ConcurrentMap"),
  ...util("BiConsumer BiFunction BiPredicate BinaryOperator Consumer DoubleConsumer DoublePredicate DoubleUnaryOperator Function IntConsumer IntPredicate IntUnaryOperator LongConsumer LongPredicate LongUnaryOperator Predicate UnaryOperator".split(" ").map((name) => `function/${name}`).join(" ")),
];
const HELPERS = util("Comparators Comparators$NullComparator ReverseOrderListView ReverseOrderListView$Rand ReverseOrderListView$DescendingIterator ReverseOrderListView$DescendingListIterator");
const DEBUG = new Set(["LineNumberTable", "LocalVariableTable", "LocalVariableTypeTable", "StackMapTable", "SourceFile", "RuntimeVisibleAnnotations", "RuntimeInvisibleAnnotations", "Deprecated"]);

const modules = readdirSync(from), found = new Map();
const walk = (home, folder) => { for (const entry of readdirSync(`${home}/${folder}`, { withFileTypes: true })) { const path = folder ? `${folder}/${entry.name}` : entry.name; if (entry.isDirectory()) walk(home, path); else if (path.endsWith(".class")) found.set(path.slice(0, -6), `${home}/${path}`); } };
for (const name of modules) walk(`${from}/${name}`, "");

function slim(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), out = [];
  const names = [];
  let at = 10;
  const copy = (start, end) => out.push(bytes.subarray(start, end));
  const count = view.getUint16(8);
  for (let i = 1; i < count; i++) {
    const tag = bytes[at];
    if (tag === 1) { const size = view.getUint16(at + 1); names[i] = Buffer.from(bytes.subarray(at + 3, at + 3 + size)).toString("latin1"); at += 3 + size; } else at += { 3: 5, 4: 5, 5: 9, 6: 9, 7: 3, 8: 3, 15: 4, 16: 3, 19: 3, 20: 3 }[tag] ?? 5;
    if (tag === 5 || tag === 6) i++;
  }
  at += 6;
  at += 2 + view.getUint16(at) * 2;
  copy(0, at);
  const attributes = (start) => {
    const kept = [], many = view.getUint16(start);
    let next = start + 2;
    for (let i = 0; i < many; i++) {
      const name = names[view.getUint16(next)], size = view.getUint32(next + 2), body = next + 6;
      if (name === "Code") {
        const length = view.getUint32(body + 4), handlers = body + 8 + length, inner = handlers + 2 + view.getUint16(handlers) * 8, rest = attributes(inner), head = Buffer.alloc(6);
        head.writeUInt16BE(view.getUint16(next), 0);
        head.writeUInt32BE(inner - body + rest.bytes.length, 2);
        kept.push(Buffer.concat([head, bytes.subarray(body, inner), rest.bytes]));
      } else if (!DEBUG.has(name)) kept.push(Buffer.from(bytes.subarray(next, body + size)));
      next = body + size;
    }
    const head = Buffer.alloc(2);
    head.writeUInt16BE(kept.length, 0);
    return { bytes: Buffer.concat([head, ...kept]), end: next };
  };
  for (let table = 0; table < 2; table++) {
    const many = view.getUint16(at);
    copy(at, at + 2);
    at += 2;
    for (let i = 0; i < many; i++) { copy(at, at + 6); const rest = attributes(at + 6); out.push(rest.bytes); at = rest.end; }
  }
  out.push(attributes(at).bytes);
  return Buffer.concat(out);
}

const wanted = new Set([...SHOWN, ...FACES, ...HELPERS]);
for (const name of found.keys()) if ([...SHOWN].some((one) => name.startsWith(`${one}$`)) && !/SimpleEntry|SimpleImmutableEntry|Spliterator/.test(name) || /^java\/util\/Comparators\$/.test(name)) wanted.add(name);
const parts = [];
for (const name of [...wanted].sort()) {
  if (!found.has(name)) throw new Error(`${name} is missing`);
  const body = slim(new Uint8Array(readFileSync(found.get(name)))), title = Buffer.from(name), head = Buffer.alloc(6);
  head.writeUInt16BE(title.length, 0);
  head.writeUInt32BE(body.length, 2);
  parts.push(head, title, body);
}

const lines = [];
for (const [name, path] of [...found].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  if (/\$\d|\$\$/.test(name)) continue;
  const file = new ClassFile(new Uint8Array(readFileSync(path)));
  if (!(file.access & 1) && !name.includes("$")) continue;
  const signature = file.attributes.get("Signature"), text = signature ? file.text(file.view.getUint16(signature.at)) : "";
  let depth = 0, generic = 0;
  if (text[0] === "<") for (let i = 0; i < text.length; i++) { if (text[i] === "<") depth++; else if (text[i] === ">") { if (!--depth) break; } else if (depth === 1 && /^\w+:/.test(text.slice(i)) && /[<;]/.test(text[i - 1])) { generic++; i = text.indexOf(":", i); } }
  let access = file.access & 0x7611;
  const inner = file.attributes.get("InnerClasses");
  if (inner && name.includes("$")) { const { view } = file, many = view.getUint16(inner.at); for (let i = 0; i < many; i++) { const at = inner.at + 2 + i * 8; if (file.type(view.getUint16(at)) === `L${name};`) access = view.getUint16(at + 6) & 0x761f; } }
  const starts = file.methods.filter((one) => one.name === "<init>" && one.type === "()V")[0]?.access;
  lines.push([name, `${access.toString(16)}${starts === undefined ? "" : starts & 1 ? "p" : "q"}${generic ? `,${generic}` : ""}`, (file.parent ?? "").slice(1, -1), ...file.interfaces.map((one) => one.slice(1, -1))].join(" ") + (text && /^(?:java|javax)\//.test(name) ? `|${text}` : ""));
}

const packed = (bytes) => deflateRawSync(bytes, { level: 9 }).toString("base64");
writeFileSync(to, `export const VERSION = "OpenJDK 21.0.13.1+2 (Temurin)";\nexport const SHOWN = ${JSON.stringify([...wanted].filter((name) => !FACES.includes(name)).sort().join(" "))}.split(" ");\nexport const CLASSES = ${JSON.stringify(packed(Buffer.concat(parts)))};\nexport const TYPES = ${JSON.stringify(packed(Buffer.from(lines.join("\n"))))};\n`);
console.log(wanted.size, "classes", Buffer.concat(parts).length, "bytes;", lines.length, "types;", readFileSync(to).length, "bytes written");
