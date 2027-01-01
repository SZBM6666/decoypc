import { Arr, Obj } from "./dotnet-types.js";
import { LIBRARY, lib } from "./dotnet-core.js";
import { attributes, findType } from "./dotnet-reflect.js";
import { colorOf, shape } from "./dotnet-pictures.js";
import { restOf } from "./dotnet-io.js";
import { fromUtf8 } from "./shells.js";

const J = "System.Windows.Forms.", T = "System.ComponentModel.", X = "System.Xml.";
const m = (name) => LIBRARY.get(name).m;

const own = m(`${T}TypeConverter`), plain = { from: own.ConvertFrom, to: own.ConvertTo, fits: own.CanConvertFrom };
const PARTS = { "System.Drawing.Point": 2, "System.Drawing.PointF": 2, "System.Drawing.Size": 2, "System.Drawing.SizeF": 2, "System.Drawing.Rectangle": 4, "System.Drawing.RectangleF": 4 };
const drawn = (vm, t, words) => {
  const parts = words.split(",").map((word) => Number(word.trim()));
  if (t.name === "System.Drawing.Color") return words.includes(",") ? m(t.name).FromArgb(vm, ...parts) : /^#[\da-f]{6}$/i.test(words) ? colorOf((parseInt(words.slice(1), 16) | 0xff000000) >>> 0) : m(t.name).FromName(vm, words.trim());
  if (parts.length !== PARTS[t.name] || parts.some(Number.isNaN)) throw vm.fault("System.ArgumentException", `Text "${words}" cannot be parsed.`);
  return shape(vm, t.short, ...parts);
};
const words = (vm, v) => { const o = vm.raw(v); if (o?.f && PARTS[o.t?.name]) return o.f.join(", "); return o && typeof o === "object" && "a" in o && "r" in o ? o.name ?? (o.a === 255 ? [o.r, o.g, o.b] : [o.a, o.r, o.g, o.b]).join(", ") : null; };
const from = (vm, c, ...given) => {
  const v = given.at(-1), t = c.n?.of, raw = vm.raw(v);
  if (c.t.row && (vm.m.name !== "ConvertFrom" || given.length === 1)) return vm.send(c, "ConvertFrom", null, m("System.Globalization.CultureInfo").get_InvariantCulture(vm), v);
  if (typeof raw === "string" && (PARTS[t?.name] || t?.name === "System.Drawing.Color")) return vm.box(drawn(vm, t, raw), t);
  if (!t) throw vm.fault("System.NotSupportedException", `${c.t.short} cannot convert from ${raw === null ? "(null)" : vm.typeOf(v).name}.`);
  return plain.from(vm, c, ...given);
};
const to = (vm, c, ...given) => {
  const kind = vm.m.name;
  if (c.t.row && (kind !== "ConvertTo" || given.length === 2)) return vm.send(c, "ConvertTo", null, m("System.Globalization.CultureInfo").get_InvariantCulture(vm), kind === "ConvertTo" ? given[0] : given.at(-1), kind === "ConvertTo" ? given[1] : vm.typeObject(vm.types.basic(14)));
  const said = given.map((v) => (v === null ? null : words(vm, v))).find((v) => v !== null);
  return said ?? (kind === "ConvertTo" ? plain.to(vm, c, ...given) : own.written(vm, c, ...given));
};
own.written ??= own.ConvertToString;
Object.assign(own, { ConvertFrom: from, ConvertFromString: from, ConvertFromInvariantString: from, ConvertTo: to, ConvertToString: to, ConvertToInvariantString: to, CanConvertFrom: (vm, c, ...given) => (c.t.row && given.length === 1 ? vm.send(c, "CanConvertFrom", null, given[0]) : c.n?.of && given.at(-1)?.n?.code === 14 && (c.n.of.name in PARTS || c.n.of.name === "System.Drawing.Color") ? true : c.n?.of ? plain.fits(vm, c, ...given) : false) });
const converter = m(`${T}TypeDescriptor`).GetConverter;
m(`${T}TypeDescriptor`).GetConverter = (vm, v) => {
  const t = v instanceof Obj && v.t.name === "System.RuntimeType" ? v.n : vm.typeOf(v);
  if (t.row) for (const one of attributes(vm, vm.typeObject(t), vm.type(`${T}TypeConverterAttribute`))) {
    const named = one.n?.first, kind = named?.t?.name === "System.RuntimeType" ? named.n : typeof vm.raw(named) === "string" ? findType(vm, vm.raw(named), true) : null, type = kind?.n && !kind.row ? kind.n : kind;
    if (!type?.row) continue;
    const maker = vm.types.methods(type).filter((x) => x.name === ".ctor" && !x.still).sort((a, b) => a.sig.params.length - b.sig.params.length)[0];
    if (maker && maker.sig.params.length < 2) return vm.create(maker, type, maker.sig.params.length ? [vm.typeObject(t)] : []);
  }
  return converter(vm, v);
};

lib(`${T}TypeConverterAttribute`, { base: "System.Attribute" });
lib("System.Threading.ThreadExceptionEventArgs", { base: "System.EventArgs", m: { ".ctor": (vm, o, error) => { o.n = { error }; }, get_Exception: (vm, o) => o.n?.error ?? null } });
const sized = (...sides) => (vm) => shape(vm, "Size", ...sides);
lib(`${J}SystemInformation`, { m: { get_MenuCheckSize: sized(19, 19), get_SmallIconSize: sized(16, 16), get_IconSize: sized(32, 32), get_CursorSize: sized(32, 32), get_BorderSize: sized(1, 1), get_Border3DSize: sized(2, 2), get_FixedFrameBorderSize: sized(3, 3), get_FrameBorderSize: sized(4, 4), get_MenuButtonSize: sized(19, 19), get_CaptionButtonSize: sized(36, 22), get_DoubleClickSize: sized(4, 4), get_DragSize: sized(4, 4), get_IconSpacingSize: sized(75, 75), get_MinimumWindowSize: sized(136, 39), get_MinWindowTrackSize: sized(136, 39), get_MaxWindowTrackSize: sized(1940, 1100), get_PrimaryMonitorMaximizedWindowSize: sized(1936, 1056), get_SmallCaptionButtonSize: sized(22, 22), get_CaptionHeight: () => 23, get_MenuHeight: () => 20, get_DoubleClickTime: () => 500, get_VerticalScrollBarWidth: () => 17, get_HorizontalScrollBarHeight: () => 17, get_VerticalScrollBarArrowHeight: () => 17, get_MouseWheelScrollLines: () => 3, get_MouseWheelScrollDelta: () => 120, get_MouseButtons: () => 3, get_MouseWheelPresent: () => true, get_KeyboardSpeed: () => 31, get_KeyboardDelay: () => 1, get_CaretBlinkTime: () => 530, get_HighContrast: () => false, get_MonitorsSameDisplayFormat: () => true, get_UserInteractive: () => true, get_UserDomainName: () => "DESKTOP-DEMO", get_IsDropShadowEnabled: () => true, get_DragFullWindows: () => true, get_Secure: () => false, get_RightAlignedMenus: () => false } });

const TEXTS = ["System.String", "UnicodeText", "Text"], isText = (name) => /^(?:System\.String|UnicodeText|Text)$/.test(name);
const nameOf = (vm, format) => (typeof format === "string" ? format : format?.n?.name ?? "");
const held = (o) => (o.n.kinds ??= new Map());
const keep = (vm, o, given) => {
  const list = given.filter((v) => typeof v !== "boolean" && typeof v !== "number"), v = list.at(-1) ?? null, raw = vm.raw(v), named = list.length > 1 ? nameOf(vm, list[0]) : typeof raw === "string" ? "System.String" : raw === null ? "" : vm.typeOf(v).name;
  if (isText(named)) { for (const one of TEXTS) held(o).set(one, raw); o.n.v = raw; } else held(o).set(named, v);
};
const look = (vm, o, format) => { const name = nameOf(vm, format); if (o.n.kinds) return held(o).get(name) ?? null; return isText(name) ? o.n.v ?? null : null; };
Object.assign(m(`${J}DataObject`), { ".ctor": (vm, o, ...given) => { o.n = { v: null, kinds: new Map() }; if (given.length) keep(vm, o, given); }, SetData: (vm, o, ...given) => keep(vm, o, given), GetData: (vm, o, format) => look(vm, o, format), GetDataPresent: (vm, o, format) => look(vm, o, format) !== null, GetFormats: (vm, o) => vm.strings(o.n.kinds ? [...held(o).keys()] : TEXTS), SetText: (vm, o, text) => keep(vm, o, [text]), GetText: (vm, o) => look(vm, o, "Text") ?? "", ContainsText: (vm, o) => look(vm, o, "Text") !== null, SetImage: (vm, o, image) => { held(o).set("Bitmap", image); }, GetImage: (vm, o) => look(vm, o, "Bitmap"), ContainsImage: (vm, o) => look(vm, o, "Bitmap") !== null });

const safe = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const element = (name, v) => {
  const plainly = /^[A-Za-z_][\w.-]*$/.test(name), open = plainly ? name : "a:item", more = plainly ? "" : ` xmlns:a="item" item="${safe(name).replace(/"/g, "&quot;")}"`, put = (type, body) => `<${open}${more} type="${type}">${body}</${open}>`;
  if (v === null) return put("null", "");
  if (Array.isArray(v)) return put("array", v.map((one) => element("item", one)).join(""));
  if (v instanceof Map) return put("object", [...v].map(([key, one]) => element(key, one)).join(""));
  return typeof v === "string" ? put("string", safe(v)) : typeof v === "boolean" ? put("boolean", v) : put("number", v.text);
};
const readJson = (vm, text) => {
  const token = /\s*(?:([{}[\]:,])|"((?:[^"\\]|\\.)*)"|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(true|false|null))/y;
  const broken = () => vm.fault(`${X}XmlException`, `Encountered unexpected character '${text[token.lastIndex] ?? ""}'.`);
  let at = 0;
  const next = () => { token.lastIndex = at; const found = token.exec(text); if (!found) throw broken(); at = token.lastIndex; vm.tick(); return found; };
  const value = (found, deep) => {
    if (deep > 200) throw broken();
    if (found[2] !== undefined) return JSON.parse(`"${found[2].replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}"`);
    if (found[3] !== undefined) return { text: found[3] };
    if (found[4]) return found[4] === "null" ? null : found[4] === "true";
    if (found[1] !== "{" && found[1] !== "[") throw broken();
    const isList = found[1] === "[", end = isList ? "]" : "}", out = isList ? [] : new Map();
    for (let one = next(); one[1] !== end; one = next()) {
      if (one[1] === ",") continue;
      if (isList) out.push(value(one, deep + 1)); else { if (one[2] === undefined || next()[1] !== ":") throw broken(); out.set(value(one, deep), value(next(), deep + 1)); }
    }
    return out;
  };
  vm.spend(text.length * 2);
  return value(next(), 0);
};
const jsonReader = (vm, given, from0, count) => {
  const bytes = given instanceof Arr ? Uint8Array.from(typeof from0 === "number" ? given.a.subarray(from0, from0 + count) : given.a) : restOf(vm, given);
  const text = fromUtf8(bytes).replace(/^\ufeff/, "");
  return m(`${X}XmlReader`).Create(vm, vm.native("System.IO.StringReader", { s: element("root", readJson(vm, text)), at: 0 }));
};
lib("System.Runtime.Serialization.Json.JsonReaderWriterFactory", { m: { CreateJsonReader: jsonReader } });
const QUOTAS = ["MaxArrayLength", "MaxBytesPerRead", "MaxDepth", "MaxNameTableCharCount", "MaxStringContentLength"], LIMITS = [16384, 4096, 32, 16384, 8192];
lib(`${X}XmlDictionaryReaderQuotas`, { m: { ".ctor": (vm, o) => { o.n = Object.fromEntries(QUOTAS.map((name, i) => [name, LIMITS[i]])); }, get_Max: (vm) => vm.native(`${X}XmlDictionaryReaderQuotas`, Object.fromEntries(QUOTAS.map((name) => [name, 2147483647]))), CopyTo: (vm, o, other) => { Object.assign(other.n, o.n); }, ...Object.fromEntries(QUOTAS.flatMap((name) => [[`get_${name}`, (vm, o) => o.n[name]], [`set_${name}`, (vm, o, v) => { o.n[name] = v; }]])) } });
