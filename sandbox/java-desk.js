import { MASTER_KEY } from "./decoys.js";
import { CLIPBOARD, KEYS, REPLY, SCREEN } from "./pc.js";
import { box, decode, define, encode, entries, fromBase64, init, inputStream, items, iterate, list, make, mapPut, newMap, newSet, readAll, show, texts, toBase64, unsigned } from "./phone-java.js";
import { digest } from "./phone-crypto.js";
import { JArray, JObject } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const X = (name) => `Ljavax/${name};`;
const G = (name) => `Lcom/google/gson/${name};`;
const STRING = J("lang/String"), OBJECT = J("lang/Object");
const BOXES = new Map([["Ljava/lang/Integer;", "I"], ["Ljava/lang/Long;", "J"], ["Ljava/lang/Boolean;", "Z"], ["Ljava/lang/Float;", "F"], ["Ljava/lang/Double;", "D"], ["Ljava/lang/Byte;", "B"], ["Ljava/lang/Short;", "S"], ["Ljava/lang/Character;", "C"]]);
export const REPLACED = /^L(?:oshi|com\/github\/kwhat\/jnativehook|org\/jnativehook|com\/github\/sarxos\/webcam|org\/sqlite|com\/sun\/jna)\//;
const table = (kinds) => new Map(Object.entries(kinds).map(([kind, methods]) => [kind, new Map(Object.entries(methods))]));
const self = (s) => s;
const word = (value) => (value instanceof JObject || value === null ? "" : String(value));

function readDatabase(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 512 || decode(bytes.subarray(0, 15)) !== "SQLite format 3") return null;
  const size = view.getUint16(16) === 1 ? 65536 : view.getUint16(16), usable = size - bytes[20];
  const number = (cursor) => { let n = 0; for (let i = 0; i < 9; i++) { const b = bytes[cursor.at++] ?? 0; if (i === 8) return n * 256 + b; n = n * 128 + (b & 127); if (!(b & 128)) break; } return n; };
  const rowsOf = (page, out = [], depth = 0) => {
    const start = (page - 1) * size, top = start + (page === 1 ? 100 : 0), kind = bytes[top];
    if (start < 0 || top + 8 > bytes.length || depth > 20 || out.length > 5000) return out;
    const count = view.getUint16(top + 3);
    for (let i = 0; i < count; i++) {
      const at = start + view.getUint16(top + (kind === 5 ? 12 : 8) + i * 2);
      if (kind === 5) { rowsOf(view.getUint32(at), out, depth + 1); continue; }
      if (kind !== 13) return out;
      const cursor = { at };
      const length = number(cursor), id = number(cursor), least = ((usable - 12) * 32 / 255 | 0) - 23, most = usable - 35;
      let body = bytes.subarray(cursor.at, cursor.at + length);
      if (length > most) {
        const near = least + (length - least) % (usable - 4), held = near <= most ? near : least, parts = [bytes.subarray(cursor.at, cursor.at + held)];
        let next = view.getUint32(cursor.at + held), left = length - held;
        for (let n = 0; next && left > 0 && n < 5000; n++) { const from = (next - 1) * size, part = bytes.subarray(from + 4, from + 4 + Math.min(left, usable - 4)); parts.push(part); left -= part.length; next = view.getUint32(from); }
        body = new Uint8Array(length); let to = 0; for (const part of parts) { body.set(part, to); to += part.length; }
      }
      const inner = new DataView(body.buffer, body.byteOffset, body.length), types = [], head = { at: 0 };
      const leb = () => { let n = 0; for (let k = 0; k < 9; k++) { const b = body[head.at++] ?? 0; n = n * 128 + (b & 127); if (!(b & 128)) break; } return n; };
      const until = leb();
      while (head.at < until) types.push(leb());
      let place = until;
      const row = types.map((type) => {
        const from = place;
        if (type === 0) return null;
        if (type === 8 || type === 9) return type - 8;
        if (type === 7) { place += 8; return inner.getFloat64(from); }
        if (type < 7) { const width = [0, 1, 2, 3, 4, 6, 8][type]; place += width; let n = BigInt.asIntN(8, BigInt(body[from])); for (let k = 1; k < width; k++) n = n * 256n + BigInt(body[from + k]); return Number(n); }
        const width = (type - (type % 2 ? 13 : 12)) / 2;
        place += width;
        const data = body.subarray(from, from + width);
        return type % 2 ? decode(data) : data.slice();
      });
      row.id = id;
      out.push(row);
    }
    if (kind === 5) rowsOf(view.getUint32(top + 8), out, depth + 1);
    return out;
  };
  const tables = new Map();
  for (const [kind, name, , root, sql] of rowsOf(1)) {
    if (kind !== "table") continue;
    const columns = []; let level = 0, current = "";
    for (const c of String(sql).replace(/^[^(]*\(/, "").replace(/\)[^)]*$/, "")) { if (c === "(") level++; if (c === ")") level--; if (c === "," && !level) { columns.push(current); current = ""; } else current += c; }
    columns.push(current);
    tables.set(String(name).toLowerCase(), { columns: columns.map((one) => one.trim().split(/\s+/)[0].replace(/["`[\]']/g, "")).filter((one) => !/^(?:primary|unique|foreign|check|constraint)$/i.test(one)), rows: rowsOf(root) });
  }
  return tables;
}

function select(vm, s, sql) {
  const query = String(sql ?? s.n.sql ?? "");
  if (s.n.remote) { vm.world.phone.send(s.n.remote, query); return make(J("sql/ResultSet"), "rows", { columns: ["result"], rows: [[REPLY]], at: -1 }); }
  const match = /select\s+([\s\S]+?)\s+from\s+["`[]?(\w+)/i.exec(query), found = match && s.n.tables?.get(match[2].toLowerCase());
  if (!found) { if (/^\s*select/i.test(query) && s.n.tables) throw vm.error(J("sql/SQLException"), `no such table: ${match?.[2] ?? ""}`); return make(J("sql/ResultSet"), "rows", { columns: [], rows: [], at: -1 }); }
  const names = match[1].trim() === "*" ? found.columns : match[1].split(",").map((one) => one.trim().replace(/^.*\s+as\s+/i, "").replace(/["`[\]']/g, "").split(".").pop());
  const places = names.map((name) => found.columns.findIndex((one) => one.toLowerCase() === name.toLowerCase()));
  return make(J("sql/ResultSet"), "rows", { columns: names, rows: /count\s*\(/i.test(match[1]) ? [[found.rows.length]] : found.rows.map((row) => places.map((at) => (at < 0 ? null : row[at] ?? null))), at: -1 });
}
const cellOf = (vm, s, which) => {
  const at = typeof which === "number" ? which - 1 : s.n.columns.findIndex((one) => one.toLowerCase() === String(which).toLowerCase());
  if (at < 0) throw vm.error(J("sql/SQLException"), `no such column: '${which}'`);
  return s.n.rows[s.n.at]?.[at] ?? null;
};
const textCell = (value) => (value === null ? null : value instanceof Uint8Array ? decode(value, "latin1") : String(value));
function connect(vm, address) {
  const url = show(vm, address), local = /^jdbc:sqlite:(?:file:)?(.*)$/i.exec(url);
  if (local) {
    const file = local[1] && !/^:memory:/.test(local[1]) ? vm.world.phone.quiet(local[1].split("?")[0]) : null;
    return make(J("sql/Connection"), "sql", { tables: file ? readDatabase(file.data) ?? new Map() : new Map() });
  }
  const host = /^jdbc:\w+:\/\/([^/?;]+)/i.exec(url)?.[1] ?? url;
  vm.world.phone.send(host, url);
  return make(J("sql/Connection"), "sql", { remote: host });
}
const SQL = {
  createStatement: (s) => make(J("sql/Statement"), "sql", { ...s.n }), prepareStatement: (s, a) => make(J("sql/PreparedStatement"), "sql", { ...s.n, sql: a[0] }), executeQuery: (s, a, vm) => select(vm, s, a[0]), execute: (s, a, vm) => { s.n.last = select(vm, s, a[0]); return true; }, getResultSet: (s) => s.n.last ?? null, executeUpdate: (s, a, vm) => { if (s.n.remote) vm.world.phone.send(s.n.remote, show(vm, a[0] ?? s.n.sql)); return 1; }, close: () => {}, isClosed: () => false, commit: () => {}, setAutoCommit: () => {}, addBatch: () => {}, executeBatch: () => new JArray("[I", new Int32Array(0)), getMetaData: (s) => s, isValid: () => true,
  ...Object.fromEntries(["setString", "setInt", "setLong", "setBytes", "setObject", "setBoolean"].map((name) => [name, (s, a, vm) => { if (s.n.remote) (s.n.given ??= []).push(show(vm, a[1])); }])),
};
const ROWS = {
  next: (s) => ++s.n.at < s.n.rows.length, close: () => {}, getString: (s, a, vm) => textCell(cellOf(vm, s, a[0])), getBytes: (s, a, vm) => { const value = cellOf(vm, s, a[0]); return value === null ? null : vm.bytes(value instanceof Uint8Array ? value : encode(String(value))); }, getInt: (s, a, vm) => Number(cellOf(vm, s, a[0])) | 0, getLong: (s, a, vm) => BigInt(Math.trunc(Number(cellOf(vm, s, a[0])) || 0)), getDouble: (s, a, vm) => Number(cellOf(vm, s, a[0])) || 0, getBoolean: (s, a, vm) => Boolean(cellOf(vm, s, a[0])), getObject: (s, a, vm) => { const value = cellOf(vm, s, a[0]); return value instanceof Uint8Array ? vm.bytes(value) : typeof value === "number" ? box("J", BigInt(Math.trunc(value))) : value; }, getBinaryStream: (s, a, vm) => { const value = cellOf(vm, s, a[0]); return inputStream(value instanceof Uint8Array ? value : encode(String(value ?? ""))); }, wasNull: () => false, getMetaData: (s) => make(J("sql/ResultSetMetaData"), "rows", s.n), getColumnCount: (s) => s.n.columns.length, getColumnName: (s, a) => s.n.columns[a[0] - 1] ?? null, getColumnLabel: (s, a) => s.n.columns[a[0] - 1] ?? null, isBeforeFirst: (s) => s.n.rows.length > 0, first: (s) => { s.n.at = 0; return s.n.rows.length > 0; },
};

const TREE = new Map([["object", "JsonObject"], ["array", "JsonArray"], ["value", "JsonPrimitive"], ["null", "JsonNull"], ["reply", "JsonObject"]]);
const node = (form, value) => { const object = make(G(TREE.get(form)), "gson", value); object.form = form; return object; };
const fromJson = (value) => (value === null ? node("null", null) : Array.isArray(value) ? node("array", value.map(fromJson)) : typeof value === "object" ? node("object", new Map(Object.entries(value).map(([k, v]) => [k, fromJson(v)]))) : node("value", value));
const plainJson = (one) => (one?.kind !== "gson" ? null : one.form === "object" ? Object.fromEntries([...one.n].map(([k, v]) => [k, plainJson(v)])) : one.form === "array" ? one.n.map(plainJson) : one.form === "reply" ? REPLY : one.n);
const writeTree = (value) => JSON.stringify(value, (key, one) => (typeof one === "bigint" ? Number(one) : one));
function parseTree(vm, source) {
  const text = typeof source === "string" ? source : source?.kind === "reader" ? source.n.text.slice(source.n.at) : source instanceof JObject ? decode(readAll(vm, source)) : "";
  if (text.trim() === REPLY || text.includes(REPLY) && !/^\s*[[{]/.test(text)) return node("reply", null);
  try { return fromJson(JSON.parse(text || "null")); } catch { throw vm.error(G("JsonSyntaxException"), "Not valid JSON"); }
}
function toTree(vm, value, depth = 0) {
  if (value === null || value === undefined || depth > 30) return null;
  if (typeof value === "string" || typeof value === "number") return value;
  if (value instanceof JArray) return items(vm, value).map((one) => toTree(vm, one, depth + 1));
  if (value.kind === "gson") return plainJson(value);
  if (value.kind === "box") return value.type === "Ljava/lang/Boolean;" ? Boolean(value.n) : typeof value.n === "bigint" ? Number(value.n) : value.type === "Ljava/lang/Character;" ? String.fromCharCode(value.n) : value.n;
  if (value.kind === "map") return Object.fromEntries(entries(vm, value).map(([k, v]) => [show(vm, k), toTree(vm, v, depth + 1)]));
  if (value.kind === "list" || value.kind === "set") return items(vm, value).map((one) => toTree(vm, one, depth + 1));
  if (!value.cls) return show(vm, value);
  if (value.kind === "enum") return value.n?.name ?? null;
  const out = {};
  for (let cls = value.cls; cls; cls = cls.parent) for (const field of cls.file?.fields ?? []) {
    if (field.access & 0x88) continue;
    const held = vm.readField(value, { owner: cls.name, name: field.name, type: field.type, holder: cls, slot: cls.slots.get(`${field.name}:${field.type}`) });
    const given = cls.file.annotations(field.attributes).find((one) => one.type === G("annotations/SerializedName"));
    const shown = vm.fromRaw(field.type, held);
    if (shown !== null) out[given?.values.get("value") ?? field.name] = field.type === "Z" ? Boolean(shown) : toTree(vm, shown, depth + 1);
  }
  return out;
}
function fromTree(vm, one, type, depth = 0) {
  if (!one || one.form === "null" || depth > 30) return null;
  if (type === STRING) return textOf(one);
  if (BOXES.has(type)) return box(BOXES.get(type), BOXES.get(type) === "J" ? BigInt(Math.trunc(Number(one.n) || 0)) : Number(one.n) || 0);
  if (type.length === 1) return type === "J" ? BigInt(Math.trunc(Number(one.n) || 0)) : Number(one.n) || 0;
  if (type.startsWith(G("X").slice(0, 17))) return one;
  if (type[0] === "[") { const values = one.form === "array" ? one.n : [one], array = vm.newArray(type, values.length); values.forEach((value, i) => { array.data[i] = vm.toRaw(type.slice(1), fromTree(vm, value, type.slice(1), depth + 1)); }); return array; }
  const cls = vm.find(type);
  if (cls && !(cls.info.access & 0x600)) {
    const object = vm.create(type);
    const start = cls.methods.get("<init>()V");
    if (start) vm.guard(() => vm.call(start, object, []));
    for (let c = cls; c; c = c.parent) for (const field of c.file?.fields ?? []) {
      if (field.access & 0x88) continue;
      const given = c.file.annotations(field.attributes).find((a) => a.type === G("annotations/SerializedName"));
      const value = one.form === "reply" ? one : one.form === "object" ? one.n.get(given?.values.get("value") ?? field.name) : null;
      if (value) object.set(c.slots.get(`${field.name}:${field.type}`), vm.toRaw(field.type, fromTree(vm, value, field.type, depth + 1)));
    }
    return object;
  }
  return looseValue(vm, one);
}
function looseValue(vm, one) {
  if (!one || one.form === "null") return null;
  if (one.form === "object") { const map = newMap([], J("util/LinkedHashMap")); for (const [k, v] of one.n) mapPut(vm, map, k, looseValue(vm, v)); return map; }
  if (one.form === "array") return list(one.n.map((v) => looseValue(vm, v)));
  if (one.form === "reply") return REPLY;
  return typeof one.n === "number" ? box("D", one.n) : typeof one.n === "boolean" ? box("Z", one.n ? 1 : 0) : one.n;
}
const textOf = (one) => (one.form === "reply" ? REPLY : one.form === "value" ? String(one.n) : one.form === "array" && one.n.length === 1 ? textOf(one.n[0]) : writeTree(plainJson(one)));
const child = (s, name) => (s.form === "reply" ? s : s.n?.get?.(name) ?? null);
const wrapTree = (vm, value) => (value?.kind === "gson" ? value : fromJson(value === null ? null : toTree(vm, value)));
const numberOf = (s) => (s.form === "reply" ? 1 : Number(s.n) || 0);
const GSON = {
  add: (s, a, vm) => { if (s.form === "object") s.n.set(a[0], a[1] ?? node("null", null)); else if (s.form === "array") s.n.push(wrapTree(vm, a[0])); }, addProperty: (s, a, vm) => { if (s.form === "object") s.n.set(a[0], wrapTree(vm, a[1])); }, addAll: (s, a) => { if (s.form === "array") s.n.push(...a[0].n); }, remove: (s, a) => { const old = s.n?.get?.(a[0]) ?? null; s.n?.delete?.(a[0]); return old; }, has: (s, a) => s.form === "reply" || Boolean(s.n?.has?.(a[0])), get: (s, a) => (typeof a[0] === "number" ? (s.form === "reply" ? s : s.n[a[0]] ?? null) : child(s, a[0])), getAsJsonObject: (s, a) => (a.length ? child(s, a[0]) : s), getAsJsonArray: (s, a) => (a.length ? child(s, a[0]) : s), getAsJsonPrimitive: (s, a) => (a.length ? child(s, a[0]) : s),
  getAsString: textOf, getAsInt: (s) => numberOf(s) | 0, getAsLong: (s) => BigInt(Math.trunc(numberOf(s))), getAsDouble: numberOf, getAsFloat: numberOf, getAsBoolean: (s) => (s.form === "reply" || s.n === true || s.n === "true" ? 1 : 0), getAsNumber: (s) => box("D", numberOf(s)), isJsonObject: (s) => s.form === "object" || s.form === "reply", isJsonArray: (s) => s.form === "array", isJsonPrimitive: (s) => s.form === "value", isJsonNull: (s) => s.form === "null", isString: (s) => typeof s.n === "string", isNumber: (s) => typeof s.n === "number", isBoolean: (s) => typeof s.n === "boolean", size: (s) => (s.form === "reply" ? 1 : s.n?.size ?? s.n?.length ?? 0), isEmpty: (s) => s.form !== "reply" && !(s.n?.size ?? s.n?.length), entrySet: (s) => list(s.form === "object" ? [...s.n].map(([k, v]) => make(J("util/AbstractMap$SimpleEntry"), "entry", { k, v })) : []), keySet: (s) => newSet(s.form === "object" ? [...s.n.keys()] : []), iterator: (s) => iterate(s.form === "array" ? [...s.n] : s.form === "reply" ? [s] : []), forEach: (s, a, vm) => { for (const one of s.form === "array" ? s.n : s.form === "reply" ? [s] : []) vm.invoke(a[0], "accept", [one]); }, asList: (s) => list(s.n), deepCopy: self, toString: (s) => (s.form === "reply" ? REPLY : writeTree(plainJson(s))), equals: (s, a) => s === a[0] || a[0]?.kind === "gson" && writeTree(plainJson(s)) === writeTree(plainJson(a[0])),
};
const MAKER = Object.fromEntries(["setPrettyPrinting", "disableHtmlEscaping", "serializeNulls", "setLenient", "registerTypeAdapter", "excludeFieldsWithoutExposeAnnotation", "setDateFormat", "create", "setFieldNamingPolicy", "enableComplexMapKeySerialization", "newBuilder"].map((name) => [name, (s, a) => make(G("Gson"), "gsonmaker", null)]));
const typeWanted = (value) => (value?.kind === "class" ? value.n : value?.kind === "ptype" ? value.n?.raw?.n ?? OBJECT : OBJECT);

const takeShot = (vm, rect) => { vm.world.pc.log("spy", "Took a picture of the screen", "", 2); return make(J("awt/image/BufferedImage"), "image", { secret: SCREEN, rect }); };
const watchKeys = (vm, listener) => { vm.world.pc.log("spy", "Started watching every key you press", "", 2); (vm.world.keyWatchers ??= []).push(listener); };
const showWindow = (vm, title) => vm.world.pc.log("window", "Opened a window", title);
const openLink = (vm, target) => { vm.world.phone.run(target); };
const PRESSED = { getKeyCode: (s) => s.n.code, getKeyChar: (s) => s.n.code, getRawCode: (s) => s.n.code, getID: () => 2401, getModifiers: () => 0, getWhen: () => 1766620800000n, isActionKey: () => false };
const IMAGE = { getWidth: () => 1920, getHeight: () => 1080, getRGB: () => 0, getGraphics: () => make(J("awt/Graphics2D"), "", null), createGraphics: () => make(J("awt/Graphics2D"), "", null), getScaledInstance: self, getSubimage: self, getType: () => 1, getRaster: () => new JObject(J("awt/image/WritableRaster")), flush: () => {} };
const WEBCAM = { getImage: (s, a, vm) => { vm.world.pc.log("spy", "Turned on your camera", "", 3); return make(J("awt/image/BufferedImage"), "image", { secret: "camera" }); }, open: () => true, close: () => true, isOpen: () => true, getName: () => "HD Webcam", setViewSize: () => {}, getViewSizes: () => new JArray("[Ljava/awt/Dimension;", []) };
const BOARD = { getData: (s, a, vm) => { vm.world.pc.log("spy", "Read what you copied", "", 1); return CLIPBOARD; }, getContents: self, getTransferData: (s, a, vm) => { vm.world.pc.log("spy", "Read what you copied", "", 1); return CLIPBOARD; }, isDataFlavorSupported: () => true, isDataFlavorAvailable: () => true, getAvailableDataFlavors: () => new JArray("[Ljava/awt/datatransfer/DataFlavor;", []), setContents: (s, a, vm) => { const text = a[0]?.kind === "selection" ? a[0].n : null; if (text !== null) vm.world.phone.copied(show(vm, text)); }, addFlavorListener: () => {} };
const plainText = (vm, value) => (value === null || value === undefined ? "" : value instanceof JArray ? String.fromCharCode(...[...value.data].slice(0, 8000)).replace(/\0.*$/s, "") : show(vm, value));
const startNative = (vm, ...parts) => { const line = parts.map((part) => plainText(vm, part)).filter(Boolean).join(" ").trim(); if (line) vm.world.phone.run(line); return true; };
const NATIVE = {
  CreateProcess: (s, a, vm) => startNative(vm, plainText(vm, a[1]) ? a[1] : a[0]), CreateProcessW: (s, a, vm) => startNative(vm, plainText(vm, a[1]) ? a[1] : a[0]), CreateProcessA: (s, a, vm) => startNative(vm, plainText(vm, a[1]) ? a[1] : a[0]), WinExec: (s, a, vm) => { startNative(vm, a[0]); return 33; },
  ShellExecute: (s, a, vm) => { startNative(vm, a[2], a[3]); return make("Lcom/sun/jna/platform/win32/WinDef$INT_PTR;", "nativevalue", 42); }, ShellExecuteW: (s, a, vm) => { startNative(vm, a[2], a[3]); return 42; }, ShellExecuteEx: (s, a, vm) => startNative(vm, a[0]?.get("lpFile"), a[0]?.get("lpParameters")),
  FindWindow: () => make("Lcom/sun/jna/platform/win32/WinDef$HWND;", "nativevalue", 0x10a2c), SetWindowPos: () => true, ShowWindow: () => true, PostMessage: () => null, SendMessage: () => null, SetForegroundWindow: () => true, CloseHandle: () => true, IsUserAnAdmin: (s, a, vm) => Boolean(vm.world.elevated), WaitForSingleObject: () => 0,
  GetAsyncKeyState: (s, a, vm) => { vm.world.pc.log("spy", "Kept checking which keys you press", "", 2); return 0; }, GetForegroundWindow: () => make("Lcom/sun/jna/platform/win32/WinDef$HWND;", "nativevalue", 1), IsDebuggerPresent: (s, a, vm) => { vm.world.pc.log("evasion", "Checked if it is being analyzed", "IsDebuggerPresent", 1); return 0; },
};
export const DESK_KINDS = table({
  sql: SQL, rows: ROWS, gson: GSON, gsonmaker: { ...MAKER, toJson: (s, a, vm) => { const text = writeTree(toTree(vm, a[0])); if (a[1] instanceof JObject && a[1].kind !== "class") { vm.invoke(a[1], "write", [text]); return null; } return text; }, fromJson: (s, a, vm) => fromTree(vm, a[0]?.kind === "gson" ? a[0] : parseTree(vm, a[0]), typeWanted(a[1])), toJsonTree: (s, a, vm) => fromJson(toTree(vm, a[0])) },
  image: IMAGE, webcam: WEBCAM, clipboard: BOARD, key: PRESSED, logger: Object.fromEntries(["info", "warn", "warning", "error", "debug", "trace", "severe", "fine", "finer", "finest", "config", "fatal", "log", "catching", "throwing", "setLevel", "setUseParentHandlers", "addHandler"].map((name) => [name, () => {}]).concat(["isInfoEnabled", "isDebugEnabled", "isErrorEnabled", "isWarnEnabled", "isTraceEnabled", "isLoggable", "isEnabled"].map((name) => [name, () => false]))),
  nativevalue: {},
});

export const isWindowsLibrary = (type, name) => /^Lcom\/sun\/jna\/platform\/win32\/[A-Z]\w+;$/.test(type) && Object.hasOwn(NATIVE, name);

export function callNative(vm, object, ref, args) {
  const known = Object.hasOwn(NATIVE, ref.name) ? NATIVE[ref.name] : null;
  if (known) return known(object, args, vm);
  if (ref.name === "GetACP") return 1252;
  if (/^Reg[A-Z]/.test(ref.name) && ref.returns === "I") return 2;
  vm.world.gap(`the Windows function ${ref.name}`);
  return vm.world.fallback(vm, ref.returns);
}

export function pressKeys(vm) {
  for (const listener of vm.world.keyWatchers?.splice(0, 4) ?? []) for (const letter of KEYS) {
    const event = make("Lcom/github/kwhat/jnativehook/keyboard/NativeKeyEvent;", "key", { code: letter.charCodeAt(0) });
    for (const name of ["nativeKeyPressed", "keyPressed", "dispatchKeyEvent", "eventDispatched"]) if (vm.methodNamed(listener.cls ?? {}, name, 1)) vm.guard(() => vm.invoke(listener, name, [event]));
  }
}

const letters = (vm, value) => (value === null ? "" : show(vm, value));
const bytesFrom = (vm, value) => (value instanceof JArray ? unsigned(value) : typeof value === "string" ? encode(value) : value instanceof JObject ? readAll(vm, value) : new Uint8Array());
const hexOf = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
export function deskCalls() {
  const H = new Map();
  define(H, "Lcom/sun/jna/Pointer;", { createConstant: (s, a) => make("Lcom/sun/jna/Pointer;", "nativevalue", Number(a[0])) });
  define(H, "Lcom/sun/jna/Platform;", { getOSType: () => 2, isWindows: () => true, is64Bit: () => true, isIntel: () => true, isMac: () => false, isLinux: () => false, isARM: () => false, isX11: () => false, isAndroid: () => false });
  define(H, J("awt/Robot"), { "<init>": () => {}, createScreenCapture: (s, a, vm) => takeShot(vm, a[0]), createMultiResolutionScreenCapture: (s, a, vm) => takeShot(vm, a[0]), keyPress: (s, a, vm) => { vm.world.pc.log("control", "Pressed keys on your keyboard", "", 1); }, mouseMove: (s, a, vm) => { vm.world.pc.log("control", "Moved your mouse", "", 1); }, getPixelColor: () => new JObject(J("awt/Color")) });
  define(H, J("awt/Toolkit"), { getDefaultToolkit: () => new JObject(J("awt/Toolkit")), getScreenSize: () => new JObject(J("awt/Dimension")).set("width", 1920).set("height", 1080), getSystemClipboard: () => make(J("awt/datatransfer/Clipboard"), "clipboard", null), addAWTEventListener: () => {}, getScreenResolution: () => 96, beep: () => {}, getImage: () => make(J("awt/Image"), "image", {}), createImage: () => make(J("awt/Image"), "image", {}) });
  define(H, J("awt/datatransfer/StringSelection"), { "<init>": init("selection", (a) => a[0]) });
  define(H, J("awt/GraphicsEnvironment"), { getLocalGraphicsEnvironment: () => new JObject(J("awt/GraphicsEnvironment")), isHeadless: () => false, getScreenDevices: () => new JArray("[Ljava/awt/GraphicsDevice;", [new JObject(J("awt/GraphicsDevice"))]), getDefaultScreenDevice: () => new JObject(J("awt/GraphicsDevice")) });
  define(H, J("awt/image/BufferedImage"), { "<init>": init("image", () => ({})) });
  define(H, X("imageio/ImageIO"), { write: (s, a, vm) => { const data = encode(a[0]?.n?.secret ?? "picture"), to = a[2]; if (to?.kind === "file") vm.world.phone.write(to.n, data); else if (to?.kind === "imageout") vm.invoke(to.n, "write", [vm.bytes(data), 0, data.length]); else if (to) vm.invoke(to, "write", [vm.bytes(data), 0, data.length]); return true; }, read: () => make(J("awt/image/BufferedImage"), "image", {}), createImageOutputStream: (s, a) => make(X("imageio/stream/ImageOutputStream"), "imageout", a[0]) });
  define(H, J("awt/Desktop"), { getDesktop: () => new JObject(J("awt/Desktop")), isDesktopSupported: () => true, isSupported: () => true, browse: (s, a, vm) => openLink(vm, a[0].n), open: (s, a, vm) => { vm.world.phone.run(`"${a[0].n}"`); if (/\.jar$/i.test(a[0].n)) vm.world.startJar(a[0].n); } });
  define(H, X("swing/JOptionPane"), { showMessageDialog: (s, a, vm) => { vm.world.pc.log("window", "Showed a message", a.slice(1).filter((one) => typeof one === "string").reverse().join(": ")); }, showConfirmDialog: (s, a, vm) => { vm.world.pc.log("window", "Showed a message", a.slice(1).filter((one) => typeof one === "string").reverse().join(": ")); return 0; }, showInputDialog: (s, a, vm) => { vm.world.pc.log("window", "Asked you to type something", a.filter((one) => typeof one === "string").join(": ")); return null; }, showOptionDialog: () => 0 });
  define(H, [X("swing/JFrame"), J("awt/Frame"), X("swing/JDialog"), X("swing/JWindow"), J("awt/Window")], { "<init>": (s, a) => { s.title = a.find((one) => typeof one === "string") ?? ""; }, setTitle: (s, a) => { s.title = a[0]; }, getTitle: (s) => s.title ?? "", setVisible: (s, a, vm) => { if (a[0]) showWindow(vm, s.title ?? ""); }, show: (s, a, vm) => showWindow(vm, s.title ?? "") });
  const later = (s, a, vm) => { vm.post(() => vm.invoke(a[0], "run", [])); };
  define(H, [X("swing/SwingUtilities"), J("awt/EventQueue")], { invokeLater: later, invokeAndWait: (s, a, vm) => { vm.invoke(a[0], "run", []); }, isEventDispatchThread: () => true });
  define(H, X("swing/Timer"), { "<init>": init("swingtimer", (a) => ({ delay: a[0], task: a[1] })), start: (s, a, vm) => { vm.post(() => vm.invoke(s.n.task, "actionPerformed", [new JObject(J("awt/event/ActionEvent"))]), s.n.delay, s.n.delay); }, stop: () => {}, setRepeats: () => {} });
  define(H, X("swing/JFileChooser"), { showOpenDialog: () => 1, showSaveDialog: () => 1, showDialog: () => 1, getSelectedFile: () => null });
  define(H, X("swing/text/JTextComponent"), { getText: () => "" });
  define(H, X("swing/UIManager"), { setLookAndFeel: () => {}, getSystemLookAndFeelClassName: () => "com.sun.java.swing.plaf.windows.WindowsLookAndFeel" });
  define(H, X("sound/sampled/AudioSystem"), { getLine: (s, a, vm) => make(X("sound/sampled/TargetDataLine"), "sound", null), getTargetDataLine: () => make(X("sound/sampled/TargetDataLine"), "sound", null), isLineSupported: () => true, getClip: () => new JObject(X("sound/sampled/Clip")) });
  define(H, X("sound/sampled/TargetDataLine"), { start: (s, a, vm) => { vm.world.pc.log("spy", "Started recording from the microphone", "", 2); }, open: () => {}, read: () => -1, stop: () => {}, close: () => {} });
  define(H, X("script/ScriptEngineManager"), { "<init>": () => {}, getEngineByName: (s, a) => (/js|javascript|nashorn|ecma/i.test(a[0]) ? null : null), getEngineFactories: () => list() });

  define(H, ["Lcom/github/kwhat/jnativehook/GlobalScreen;", "Lorg/jnativehook/GlobalScreen;"], { registerNativeHook: () => {}, unregisterNativeHook: () => {}, addNativeKeyListener: (s, a, vm) => watchKeys(vm, a[0]), addNativeMouseListener: () => {}, addNativeMouseMotionListener: () => {}, addNativeMouseWheelListener: () => {}, removeNativeKeyListener: () => {}, setEventDispatcher: () => {}, isNativeHookRegistered: () => true });
  define(H, ["Lcom/github/kwhat/jnativehook/keyboard/NativeKeyEvent;", "Lorg/jnativehook/keyboard/NativeKeyEvent;"], { getKeyText: (s, a) => String.fromCharCode(a[0]), getModifiersText: () => "" });
  define(H, "Lcom/github/sarxos/webcam/Webcam;", { getDefault: () => make("Lcom/github/sarxos/webcam/Webcam;", "webcam", null), getWebcams: () => list([make("Lcom/github/sarxos/webcam/Webcam;", "webcam", null)]), setAutoOpenMode: () => {}, setDriver: () => {} });
  define(H, "Lcom/sun/jna/Native;", { load: (s, a, vm) => nativeLibrary(vm, a), loadLibrary: (s, a, vm) => nativeLibrary(vm, a), toString: (s, a) => decode(a[0] instanceof JArray ? Uint8Array.from(a[0].data, (v) => v & 255) : new Uint8Array(), "latin1").replace(/\0.*$/s, ""), getLastError: () => 0, register: () => {} });
  const nativeLibrary = (vm, a) => { const face = a.find((one) => one?.kind === "class"); return make(face?.n ?? OBJECT, "nativelib", { name: typeof a[0] === "string" ? a[0] : "", interfaces: face ? [face.n] : [] }); };
  define(H, "Lcom/sun/jna/platform/win32/Crypt32Util;", { cryptUnprotectData: (s, a, vm) => { vm.world.pc.log("spy", "Unlocked data that Windows protects for the user", "", 3); return vm.bytes(encode(MASTER_KEY)); }, cryptProtectData: (s, a) => a[0] });
  define(H, "Lcom/sun/jna/platform/win32/Advapi32Util;", { registrySetStringValue: (s, a, vm) => { const [name, value] = a.length > 3 ? [a.at(-2), a.at(-1)] : ["", a.at(-1)]; vm.world.pc.setRegistry(`${hive(a[0])}\\${a[1]}`, name, letters(vm, value)); }, registryCreateKey: () => true, registryKeyExists: () => true, registryValueExists: () => false, registryGetStringValue: (s, a, vm) => { vm.world.pc.log("info", "Asked Windows about this PC", letters(vm, a[1]), 0); return ""; }, registryGetValues: () => newMap(), registryGetKeys: () => texts([]), registryDeleteValue: () => {}, getUserName: () => "demo" });
  define(H, "Lcom/sun/jna/platform/win32/Kernel32Util;", { getComputerName: () => "DESKTOP-DEMO", formatMessage: () => "" });
  const hive = (value) => word(value?.n?.name ?? value).replace("HKEY_CURRENT_USER", "HKCU").replace("HKEY_LOCAL_MACHINE", "HKLM") || "HKCU";

  define(H, J("sql/DriverManager"), { getConnection: (s, a, vm) => connect(vm, a[0]), registerDriver: () => {}, setLoginTimeout: () => {} });
  define(H, "Lorg/sqlite/JDBC;", { createConnection: (s, a, vm) => connect(vm, a[0]), isValidURL: () => true });
  define(H, "Lorg/sqlite/SQLiteConfig;", { "<init>": () => {}, createConnection: (s, a, vm) => connect(vm, a[0]), setReadOnly: () => {}, toProperties: () => newMap([], J("util/Properties")) });

  define(H, G("Gson"), { "<init>": init("gsonmaker", () => null) });
  define(H, G("GsonBuilder"), { "<init>": init("gsonmaker", () => null) });
  define(H, G("JsonParser"), { "<init>": () => {}, parse: (s, a, vm) => parseTree(vm, a[0]), parseString: (s, a, vm) => parseTree(vm, a[0]), parseReader: (s, a, vm) => parseTree(vm, a[0]) });
  define(H, G("JsonObject"), { "<init>": (s) => { s.kind = "gson"; s.form = "object"; s.n = new Map(); } });
  define(H, G("JsonArray"), { "<init>": (s) => { s.kind = "gson"; s.form = "array"; s.n = []; } });
  define(H, G("JsonPrimitive"), { "<init>": (s, a, vm) => { s.kind = "gson"; s.form = "value"; s.n = toTree(vm, a[0]); } });
  define(H, G("reflect/TypeToken"), { "<init>": () => {}, getType: (s, a, vm) => vm.mirror(OBJECT), get: (s, a) => a[0], getParameterized: (s, a) => a[0], getRawType: (s, a, vm) => vm.mirror(OBJECT) });

  const logger = (type) => (s, a, vm) => make(type, "logger", a[0] === undefined ? "" : a[0]?.kind === "class" ? a[0].n : letters(vm, a[0]));
  define(H, "Lorg/slf4j/LoggerFactory;", { getLogger: logger("Lorg/slf4j/Logger;") });
  define(H, "Lcom/mojang/logging/LogUtils;", { getLogger: logger("Lorg/slf4j/Logger;") });
  define(H, "Lorg/apache/logging/log4j/LogManager;", { getLogger: logger("Lorg/apache/logging/log4j/Logger;"), getRootLogger: logger("Lorg/apache/logging/log4j/Logger;"), getFormatterLogger: logger("Lorg/apache/logging/log4j/Logger;") });

  define(H, ["Lorg/apache/commons/io/IOUtils;"], { toString: (s, a, vm) => (a[0]?.kind === "url" || a[0]?.kind === "uri" ? decode(vm.world.fetch(vm, "GET", a[0].n, new Uint8Array())) : decode(bytesFrom(vm, a[0]))), toByteArray: (s, a, vm) => vm.bytes(a[0]?.kind === "url" ? vm.world.fetch(vm, "GET", a[0].n, new Uint8Array()) : bytesFrom(vm, a[0])), copy: (s, a, vm) => { const data = readAll(vm, a[0]); vm.invoke(a[1], "write", [vm.bytes(data), 0, data.length]); return data.length; }, write: (s, a, vm) => { const data = bytesFrom(vm, a[0]); vm.invoke(a[1], "write", [vm.bytes(data), 0, data.length]); }, closeQuietly: () => {}, readLines: (s, a, vm) => list(decode(bytesFrom(vm, a[0])).split(/\r?\n/)), toInputStream: (s, a, vm) => inputStream(encode(show(vm, a[0]))) });
  define(H, "Lorg/apache/commons/io/FileUtils;", { readFileToString: (s, a, vm) => decode(vm.world.phone.readFile(vm, a[0].n)), readFileToByteArray: (s, a, vm) => vm.bytes(vm.world.phone.readFile(vm, a[0].n)), readLines: (s, a, vm) => list(decode(vm.world.phone.readFile(vm, a[0].n)).split(/\r?\n/)), copyURLToFile: (s, a, vm) => vm.world.phone.write(a[1].n, vm.world.fetch(vm, "GET", a[0].n, new Uint8Array()).slice()), copyInputStreamToFile: (s, a, vm) => vm.world.phone.write(a[1].n, readAll(vm, a[0]).slice()), writeStringToFile: (s, a, vm) => vm.world.phone.write(a[0].n, encode(letters(vm, a[1]))), writeByteArrayToFile: (s, a, vm) => vm.world.phone.write(a[0].n, unsigned(a[1]).slice()), copyFile: (s, a, vm) => { vm.world.phone.use((session) => session.copy(a[0].n, a[1].n)); }, deleteQuietly: (s, a, vm) => vm.world.phone.remove(a[0].n), forceDelete: (s, a, vm) => { vm.world.phone.remove(a[0].n); }, getUserDirectoryPath: () => "C:\\Users\\demo", getTempDirectoryPath: () => "C:\\Users\\demo\\AppData\\Local\\Temp" });
  define(H, "Lorg/apache/commons/codec/binary/Base64;", { encodeBase64String: (s, a) => toBase64(unsigned(a[0])), decodeBase64: (s, a, vm) => vm.bytes(fromBase64(typeof a[0] === "string" ? a[0] : decode(unsigned(a[0])))), encodeBase64: (s, a, vm) => vm.bytes(encode(toBase64(unsigned(a[0])))) });
  define(H, "Lorg/apache/commons/codec/binary/Hex;", { encodeHexString: (s, a) => hexOf(unsigned(a[0])) });
  const hashed = (name, text) => (s, a, vm) => { const out = digest(name, bytesFrom(vm, a[0])); return text ? hexOf(out) : vm.bytes(out); };
  define(H, "Lorg/apache/commons/codec/digest/DigestUtils;", { md5Hex: hashed("MD5", true), sha1Hex: hashed("SHA-1", true), sha256Hex: hashed("SHA-256", true), sha256: hashed("SHA-256", false), md5: hashed("MD5", false) });
  const blank = (value) => value === null || !String(value).trim();
  define(H, ["Lorg/apache/commons/lang3/StringUtils;", "Lorg/apache/commons/lang/StringUtils;"], { isBlank: (s, a, vm) => blank(a[0]), isNotBlank: (s, a) => !blank(a[0]), isEmpty: (s, a) => !a[0], isNotEmpty: (s, a) => Boolean(a[0]), reverse: (s, a) => a[0] && [...a[0]].reverse().join(""), join: (s, a, vm) => items(vm, a[0]).map((one) => show(vm, one)).join(a[1] === undefined ? "" : show(vm, a[1])) });
  return H;
}
