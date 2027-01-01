import { Blank, Com, createCom, getObject, Trouble } from "./com.js";
import { latin1 } from "./shells.js";

const bytesFrom = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

export function objectHost(pc) {
  const things = [];
  const shown = (value, depth = 0) => {
    if (value === undefined || value === null || value instanceof Blank) return null;
    if (value instanceof Com) { let at = things.indexOf(value); if (at < 0) at = things.push(value) - 1; return { com: at, call: Boolean(value.item || value.loose || value.members.has("item")) }; }
    if (value instanceof Uint8Array) return { bytes: latin1(value) };
    if (value instanceof Date) return { date: value.getTime() };
    if (Array.isArray(value?.data)) return { list: value.data.slice(0, 20000).map((v) => shown(v, depth + 1)) };
    if (Array.isArray(value)) return depth > 4 ? null : { list: value.slice(0, 20000).map((v) => shown(v, depth + 1)) };
    return ["string", "number", "boolean"].includes(typeof value) ? value : String(value);
  };
  const taken = (value) => (value === null || typeof value !== "object" ? value ?? undefined : "com" in value ? things[value.com] : "bytes" in value ? bytesFrom(value.bytes) : "date" in value ? new Date(value.date) : value.list.map(taken));
  const attempt = (work) => { try { return JSON.stringify({ v: shown(work()) }); } catch (error) { if (error instanceof Trouble) return JSON.stringify({ trouble: error.message, number: error.number | 0 }); throw error; } };
  const process = () => pc.session.proc();
  const list = (given) => JSON.parse(given || "[]").map(taken);
  const kept = (thing, name, args) => (thing.name === "ADODB.Stream" && /^write$/i.test(name) && typeof args[0] === "string" && !/[^\0-\xff]/.test(args[0]) ? [bytesFrom(args[0]), ...args.slice(1)] : args);
  return {
    comnew: (name) => attempt(() => createCom(pc.session, process(), name)),
    comobject: (name) => attempt(() => getObject(pc.session, process(), name)),
    comget: (at, name) => { const thing = things[at]; return thing.members.get(name.toLowerCase())?.call ? JSON.stringify({ method: 1 }) : attempt(() => thing.get(name)); },
    comcall: (at, name, args) => attempt(() => { const thing = things[at], given = kept(thing, name, list(args)); return name ? thing.call(name, given) : thing.item?.get ? thing.item.get(...given) : thing.get("Item", given); }),
    comset: (at, name, value, args) => attempt(() => { const thing = things[at], given = list(args); if (/^item$/i.test(name) && given.length && thing.item?.set) thing.item.set(...given, list(value)[0]); else thing.set(name, list(value)[0], given); }),
    comitems: (at) => JSON.stringify({ v: { list: (things[at].items ?? []).map((v) => shown(v)) } }),
    comtext: (at) => String(things[at]),
    comecho: (text) => { pc.print(text); },
  };
}

export const JSCRIPT_OBJECTS = String.raw`
    if (host("windowshost")) {
      const older = globalThis.WScript, known = new Map(), ENDED = "The script ended itself";
      let over = false;
      const ask = (...args) => { if (over) throw new Error(ENDED); return take(readJson(host(...args.map(String)))); };
      const take = (answer) => { if (answer.trouble) throw Object.assign(new Error(answer.trouble), { number: answer.number, description: answer.trouble }); return take1(answer.v); };
      const take1 = (v) => (v === null || typeof v !== "object" ? v : "com" in v ? thing(v) : "bytes" in v ? { __bytes: v.bytes, toString() { return v.bytes; } } : "date" in v ? new Date(v.date) : v.list.map(take1));
      const give = (v) => (v === undefined || v === null || typeof v === "function" && v.__com === undefined ? null : v.__com !== undefined ? { com: v.__com } : v.__bytes !== undefined ? { bytes: v.__bytes } : typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : v instanceof Date ? { date: v.getTime() } : Array.isArray(v) ? { list: v.map(give) } : String(v));
      const pack = (args) => JSON.stringify(args.map(give));
      const thing = ({ com, call }) => {
        if (known.has(com)) return known.get(com);
        const made = new Proxy(call ? function () {} : {}, {
          get: (t, k) => {
            if (k === "__com") return com;
            if (k === Symbol.toPrimitive || k === "toString" || k === "valueOf") return () => host("comtext", String(com));
            if (typeof k !== "string" || k === "then" || k === "constructor" || k === "prototype" || k === "hasOwnProperty" || k === "__bytes") return undefined;
            const raw = host("comget", String(com), k);
            return raw === '{"method":1}' ? (...args) => ask("comcall", com, k, pack(args)) : take(readJson(raw)) ?? undefined;
          },
          set: (t, k, v) => { ask("comset", com, String(k), pack([v]), "[]"); return true; },
          has: () => true,
          apply: (t, self, args) => ask("comcall", com, "", pack(args)),
        });
        known.set(com, made);
        return made;
      };
      const make = (name) => { host("windowsscript"); return /xmlhttp|winhttprequest/i.test(name) ? older.CreateObject(name) : ask("comnew", name); };
      const stream = (write) => ({ Write: (t) => { write(text(t)); }, WriteLine: (t) => { write(text(t) + "\n"); }, WriteBlankLines: (n) => { write("\n".repeat(Math.min(Number(n) || 0, 100))); }, Close() {}, Column: 1, Line: 1 });
      const input = { ReadLine: () => "", ReadAll: () => "", Read: () => "", Skip() {}, SkipLine() {}, Close() {}, AtEndOfStream: true, AtEndOfLine: true };
      const wordsOf = (words) => { const f = (i) => words[i], named = words.filter((w) => w[0] === "/"), nameOf = (w) => w.slice(1).split(":")[0].toLowerCase(), sub = (list, find) => { const g = (k) => find(k); g.Item = g.item = g; g.Exists = (k) => named.some((w) => nameOf(w) === String(k).toLowerCase()); Object.defineProperty(g, "length", { value: list.length }); g.Count = g.count = () => list.length; g.Length = list.length; g.__list = list; return g; }; const plain = words.filter((w) => w[0] !== "/"), all = sub(words, f); all.Named = all.named = sub(named, (k) => (named.find((w) => nameOf(w) === String(k).toLowerCase()) || "").replace(/^\/[^:]*:?/, "")); all.Unnamed = all.unnamed = sub(plain, (i) => plain[i]); all.ShowUsage = () => {}; return all; };
      const folder = globalThis.__filename || place, parts = {
        CreateObject: (n) => make(String(n)), GetObject: (n) => ask("comobject", String(n)), ConnectObject() {}, DisconnectObject() {}, Sleep: older.Sleep, Echo: (...a) => { host("comecho", a.map((x) => (x === true ? "-1" : x === false ? "0" : text(x))).join(" ") + "\n"); }, Quit: () => { over = true; throw new Error(ENDED); },
        StdOut: stream((t) => host("comecho", t)), StdErr: stream((t) => host("comecho", t)), StdIn: input, Arguments: wordsOf(readJson(host("words"))), ScriptFullName: folder, ScriptName: folder.slice(folder.lastIndexOf("\\") + 1), FullName: "C:\\Windows\\System32\\cscript.exe", Path: "C:\\Windows\\System32", Name: "Windows Script Host", Version: "5.812", BuildVersion: 26200, Interactive: true, Timeout: 0, Application: null,
      };
      const names = new Map(Object.keys(parts).map((k) => [k.toLowerCase(), k]));
      globalThis.WScript = globalThis.WSH = new Proxy(parts, { get: (t, k) => (typeof k !== "string" ? k === Symbol.toPrimitive ? () => "Windows Script Host" : t[k] : t[names.get(k.toLowerCase()) ?? k]), has: () => true, set: (t, k, v) => { t[names.get(String(k).toLowerCase()) ?? k] = v; return true; } });
      parts.Application = globalThis.WScript;
      globalThis.ActiveXObject = function (n) { return make(String(n)); };
      globalThis.GetObject = (n) => { host("windowsscript"); return ask("comobject", String(n || "")); };
      globalThis.Enumerator = function (list) {
        const items = list === undefined || list === null ? [] : list.__com !== undefined ? ask("comitems", list.__com) : list.__list || Array.from(list);
        let at = 0;
        this.atEnd = () => at >= items.length; this.item = () => items[at]; this.moveNext = () => { at++; }; this.moveFirst = () => { at = 0; };
      };
      globalThis.VBArray = function (list) { const items = Array.isArray(list) ? list : list === undefined || list === null ? [] : [list]; this.toArray = () => items.slice(); this.getItem = (i) => items[i]; this.lbound = () => 0; this.ubound = () => items.length - 1; this.dimensions = () => 1; };
      for (const [k, v] of Object.entries({ ScriptEngine: "JScript", ScriptEngineMajorVersion: 5, ScriptEngineMinorVersion: 8, ScriptEngineBuildVersion: 16384 })) globalThis[k] = () => v;
      globalThis.CollectGarbage = () => {};
      Object.defineProperty(Error.prototype, "description", { get() { return this.message; }, set(v) { Object.defineProperty(this, "description", { value: v, writable: true, configurable: true }); }, configurable: true });
      Object.defineProperty(Error.prototype, "number", { get() { return this instanceof TypeError ? -2146823281 : this instanceof ReferenceError ? (inOwn(new RegExp("\\b" + (/'([\w$]+)'/.exec(this.message) || ["", "\\d"])[1].replace(/\$/g, "\\$") + "\\s*\\(")) ? -2146823281 : -2146823279) : this instanceof SyntaxError ? -2146827286 : 0; }, set(v) { Object.defineProperty(this, "number", { value: v, writable: true, configurable: true }); }, configurable: true });
      if (host("windowshost") === "2") {
        const find = RegExp.prototype.exec;
        RegExp.prototype.exec = function (s) {
          const found = find.call(this, s);
          if (found) { for (let i = 1; i < 10; i++) RegExp["$" + i] = found[i] || ""; RegExp.lastMatch = RegExp["$&"] = found[0]; RegExp.leftContext = found.input.slice(0, found.index); RegExp.rightContext = found.input.slice(found.index + found[0].length); }
          return found;
        };
      }
      Object.defineProperty(Date.prototype, "getVarDate", { value() { return new Date(this.getTime()); }, configurable: true, enumerable: false });
      globalThis.__put = (owner, name, args) => ({ set v(value) { if (owner && owner.__com !== undefined) ask("comset", owner.__com, name, pack([value]), pack(args)); else if (owner && Array.isArray(owner[name])) owner[name][args[0]] = value; else if (owner && /^item$/i.test(name) && owner.Add) { try { owner.Remove(args[0]); } catch (e) {} owner.Add(args[0], value); } } });
    }
`;
