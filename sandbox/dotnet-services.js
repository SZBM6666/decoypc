import { Obj } from "./dotnet-types.js";
import { Wait } from "./dotnet-vm.js";
import { LIBRARY, Moment, Period, enumOf, equal, lib, show } from "./dotnet-core.js";

const typed = (vm, name, n) => vm.native(name, n);
const V = "System.Diagnostics.", T = "System.Threading.";
lib("System.Collections.Generic.ReferenceEqualityComparer", { faces: ["System.Collections.Generic.IEqualityComparer`1<System.Object>", "System.Collections.IEqualityComparer"], m: { get_Instance: (vm) => (vm.identity ??= typed(vm, "System.Collections.Generic.ReferenceEqualityComparer", { identity: true })), Equals: (vm, c, a, b) => a === b, GetHashCode: (vm, c, v) => (v === null ? 0 : LIBRARY.get("System.Runtime.CompilerServices.RuntimeHelpers").m.GetHashCode(vm, v)) } });
lib("System.Console", { m: { get_IsErrorRedirected: () => false } });
lib(`${T}CancellationToken`, { m: { UnsafeRegister: (vm, ...a) => LIBRARY.get(`${T}CancellationToken`).m.Register(vm, ...a) } });
lib("System.TimeProvider", { m: { get_System: (vm) => typed(vm, "System.TimeProvider", {}), GetUtcNow: (vm) => LIBRARY.get("System.DateTimeOffset").m.get_UtcNow(vm), GetLocalNow: (vm) => LIBRARY.get("System.DateTimeOffset").m.get_Now(vm), GetTimestamp: (vm) => LIBRARY.get(`${V}Stopwatch`).m.GetTimestamp(vm), get_TimestampFrequency: () => 10000000n } });
const idle = (names) => Object.fromEntries(names.map((name) => [name, () => undefined]));
const METRICS = `${V}Metrics.`, METERS = ["Counter`1", "Histogram`1", "UpDownCounter`1", "ObservableGauge`1", "ObservableCounter`1", "Gauge`1"];
const meterOf = (kind) => (vm, meter, name) => { const made = new Obj(vm.types.native(`${METRICS}${kind}`, vm.m.margs), []); made.n = { name }; return made; };
lib(`${METRICS}Meter`, { m: { ".ctor": (vm, self, name) => { self.n = { name }; }, get_Name: (vm, m) => m.n.name, Dispose: () => undefined, ...Object.fromEntries(METERS.map((kind) => [`Create${kind.slice(0, -2)}`, meterOf(kind)])) } });
lib(METERS.map((kind) => `${METRICS}${kind}`), { base: `${METRICS}Instrument`, m: { Add: () => undefined, Record: () => undefined } });
lib(`${METRICS}Instrument`, { m: { get_Name: (vm, o) => o.n.name, get_Enabled: () => false } });
lib([`${V}DiagnosticSource`, `${V}DiagnosticListener`], { m: { ".ctor": (vm, self, name) => { self.n = { name }; }, IsEnabled: () => false, get_Name: (vm, o) => o.n.name, ...idle(["Write", "Dispose"]) } });
lib("System.IO.FileSystemWatcher", { m: { ".ctor": (vm, self, path = "", filter = "*") => { self.n = { path, filter, on: 0, deep: 0 }; }, get_Path: (vm, o) => o.n.path, set_Path: (vm, o, v) => { o.n.path = v; }, get_Filter: (vm, o) => o.n.filter, set_Filter: (vm, o, v) => { o.n.filter = v; }, get_EnableRaisingEvents: (vm, o) => o.n.on, set_EnableRaisingEvents: (vm, o, v) => { o.n.on = v; }, get_IncludeSubdirectories: (vm, o) => o.n.deep, set_IncludeSubdirectories: (vm, o, v) => { o.n.deep = v; } } });
lib(`${T}Interlocked`, { m: idle(["MemoryBarrierProcessWide", "MemoryBarrier"]) });
lib("System.Text.CompositeFormat", { m: { Parse: (vm, text) => { if (text === null) throw vm.fault("System.ArgumentNullException", "Value cannot be null. (Parameter 'format')"); return typed(vm, "System.Text.CompositeFormat", { composite: text }); }, get_Format: (vm, o) => o.n.composite, get_MinimumArgumentCount: (vm, o) => Math.max(0, ...[...o.n.composite.matchAll(/\{(\d+)/g)].map((m) => Number(m[1]) + 1)) } });
const MONITOR = LIBRARY.get(`${T}Monitor`).m;
lib(`${T}Lock`, { m: { ".ctor": (vm, self) => { self.n = {}; }, Enter: (vm, o) => MONITOR["Enter/1"](vm, o), TryEnter: (vm, o) => MONITOR["TryEnter/1"](vm, o), Exit: (vm, o) => MONITOR.Exit(vm, o), EnterScope: (vm, o) => { const scope = typed(vm, `${T}Lock+Scope`, { lock: o }), got = MONITOR["Enter/1"](vm, o); return got instanceof Wait ? new Wait(() => (got.ready() ? [scope] : null)) : scope; }, get_IsHeldByCurrentThread: (vm, o) => MONITOR.IsEntered?.(vm, o) ?? 1 } });
lib(`${T}Lock+Scope`, { base: "System.ValueType", value: true, m: { Dispose: (vm, s) => { if (s?.n?.lock) MONITOR.Exit(vm, s.n.lock); } } });
const DAY = 864000000000n, day = (vm, ticks) => typed(vm, "System.DateOnly", { v: [Number(ticks / DAY)] }), whole = (o) => new Moment(BigInt(o.n.v[0]) * DAY);
const calendar = (name) => (vm, o, ...a) => { const out = LIBRARY.get("System.DateTime").m[name](vm, whole(o), ...a); return out instanceof Moment ? day(vm, out.ticks) : out; };
lib("System.DateOnly", { base: "System.ValueType", value: true, m: { ".new": (vm, y, m, d) => day(vm, LIBRARY.get("System.DateTime").m[".new"](vm, y, m, d).ticks), FromDateTime: (vm, v) => day(vm, v.ticks), FromDayNumber: (vm, n) => day(vm, BigInt(n) * DAY), get_DayNumber: (vm, o) => o.n.v[0], ToString: (vm, o, f) => show(vm, whole(o), null, typeof f === "string" ? f : "d"), ToDateTime: (vm, o, time) => new Moment(whole(o).ticks + (time?.n?.ticks ?? 0n)), CompareTo: (vm, a, b) => Math.sign(a.n.v[0] - b.n.v[0]), op_Equality: (vm, a, b) => a.n.v[0] === b.n.v[0], op_Inequality: (vm, a, b) => a.n.v[0] !== b.n.v[0], op_LessThan: (vm, a, b) => a.n.v[0] < b.n.v[0], op_GreaterThan: (vm, a, b) => a.n.v[0] > b.n.v[0], op_LessThanOrEqual: (vm, a, b) => a.n.v[0] <= b.n.v[0], op_GreaterThanOrEqual: (vm, a, b) => a.n.v[0] >= b.n.v[0], Parse: (vm, s) => day(vm, LIBRARY.get("System.DateTime").m.Parse(vm, s).ticks), ...Object.fromEntries(["get_Year", "get_Month", "get_Day", "get_DayOfWeek", "get_DayOfYear", "AddDays", "AddMonths", "AddYears"].map((name) => [name, calendar(name)])) } });
const clock = (vm, ticks) => typed(vm, "System.TimeOnly", { v: [Number(ticks)], ticks });
lib("System.TimeOnly", { base: "System.ValueType", value: true, m: { ".new": (vm, h = 0, m = 0, s = 0) => clock(vm, typeof h === "bigint" ? h : BigInt(h * 3600 + m * 60 + s) * 10000000n), FromDateTime: (vm, v) => clock(vm, v.ticks % DAY), FromTimeSpan: (vm, v) => clock(vm, v.ticks), ToTimeSpan: (vm, o) => new Period(o.n.ticks), ToString: (vm, o, f) => show(vm, new Moment(o.n.ticks), null, typeof f === "string" ? f : "t"), get_Hour: (vm, o) => Number(o.n.ticks / 36000000000n), get_Minute: (vm, o) => Number(o.n.ticks / 600000000n % 60n), get_Second: (vm, o) => Number(o.n.ticks / 10000000n % 60n), get_Ticks: (vm, o) => o.n.ticks } });
enumOf("System.Reflection.AssemblyNameFlags", { None: 0, PublicKey: 1, Retargetable: 256, EnableJITcompileOptimizer: 16384, EnableJITcompileTracking: 32768 }, { flags: true });
const NAMES = "System.Xml.XmlNamespaceManager", scopes = (o) => (o.n.scopes ??= [new Map([["xml", "http://www.w3.org/XML/1998/namespace"], ["xmlns", "http://www.w3.org/2000/xmlns/"]])]);
const spaceOf = (o, prefix) => { for (const scope of scopes(o)) if (scope.has(prefix)) return scope.get(prefix); return prefix === "" ? "" : null; };
lib(NAMES, { m: { PushScope: (vm, o) => { scopes(o).unshift(new Map()); }, PopScope: (vm, o) => { if (scopes(o).length < 2) return 0; scopes(o).shift(); return 1; }, AddNamespace: (vm, o, prefix, uri) => { scopes(o)[0].set(prefix, uri); }, RemoveNamespace: (vm, o, prefix, uri) => { if (scopes(o)[0].get(prefix) === uri) scopes(o)[0].delete(prefix); }, LookupNamespace: (vm, o, prefix) => spaceOf(o, prefix), LookupPrefix: (vm, o, uri) => { for (const scope of scopes(o)) for (const [prefix, held] of scope) if (held === uri && spaceOf(o, prefix) === uri) return prefix; return null; }, HasNamespace: (vm, o, prefix) => scopes(o)[0].has(prefix), get_DefaultNamespace: (vm, o) => spaceOf(o, "") } });
lib(["GetMemberBinder", "SetMemberBinder", "DeleteMemberBinder", "InvokeMemberBinder"].map((name) => `System.Dynamic.${name}`), { m: { get_Name: (vm, o) => o.n.Name, get_IgnoreCase: () => false, get_ReturnType: (vm, o) => o.n.ReturnType, get_CallInfo: (vm, o) => o.n.CallInfo } });
lib("System.Dynamic.CallInfo", { m: { get_ArgumentCount: (vm, o) => o.n.ArgumentCount, get_ArgumentNames: (vm, o) => o.n.ArgumentNames } });
const PORTS = { http: 80, https: 443, ftp: 21, ws: 80, wss: 443 };
const partsOf = (url) => { const scheme = url.protocol.slice(0, -1); return { scheme, host: url.hostname, port: url.port ? Number(url.port) : PORTS[scheme] ?? -1, path: url.pathname, query: url.search, fragment: url.hash, user: url.username, word: url.password }; };
const written = ({ scheme, host, port, path, query, fragment, user, word }) => `${scheme}://${user ? `${user}${word ? `:${word}` : ""}@` : ""}${host}${port >= 0 ? `:${port}` : ""}${path.startsWith("/") ? "" : "/"}${path}${query}${fragment}`;
const marked = (mark) => (vm, value) => (value ? value.startsWith(mark) ? value : mark + value : "");
const PART = { Scheme: ["scheme"], Host: ["host"], Port: ["port"], Path: ["path", (vm, v) => (v || "/").replace(/\\/g, "/").replace(/ /g, "%20")], Query: ["query", marked("?")], Fragment: ["fragment", marked("#")], UserName: ["user"], Password: ["word"] };
lib("System.UriBuilder", { m: {
  ".ctor": (vm, self, ...a) => {
    const first = a[0];
    if (a.length > 1) self.n = { scheme: first, host: a[1], port: a[2] ?? -1, path: a[3] ?? "/", query: marked("?")(vm, a[4]?.startsWith?.("?") ? a[4] : ""), fragment: "", user: "", word: "" };
    else { let url; try { url = first?.n?.url ? new URL(String(first.n.url)) : new URL(typeof first === "string" ? (/:\/\//.test(first) ? first : `http://${first}`) : "http://localhost"); } catch { throw vm.fault("System.UriFormatException", "Invalid URI: The hostname could not be parsed."); } self.n = partsOf(url); if (first === undefined) self.n.port = -1; }
  },
  get_Uri: (vm, b) => { const url = new URL(written(b.n)); Object.assign(b.n, partsOf(url)); return vm.native("System.Uri", { url: url.href, parsed: null }); }, ToString: (vm, b) => written(b.n),
  ...Object.fromEntries(Object.entries(PART).flatMap(([name, [key, clean = (vm, v) => v ?? ""]]) => [[`get_${name}`, (vm, b) => b.n[key]], [`set_${name}`, (vm, b, v) => { b.n[key] = clean(vm, v); }]])),
} });
lib(["System.Net.WebResponse", "System.Net.HttpWebResponse"], { m: { get_IsFromCache: () => false, get_IsMutuallyAuthenticated: () => false } });

const KEYED = "System.Collections.ObjectModel.KeyedCollection`2", PLAIN = { ...LIBRARY.get(KEYED).m };
const keyedType = (vm, c) => { for (let t = c.t; t; t = vm.types.base(t)) if (t.name === KEYED) return t; return c.t; };
const keyOf = (vm, c, item) => vm.raw(vm.send(c, "GetKeyForItem", item));
const indexIn = (vm, c, item) => c.n.items.findIndex((held) => { vm.tick(); return equal(vm, held, item); });
const refuseNull = (vm, key) => { if (key === null) throw vm.fault("System.ArgumentNullException", "Value cannot be null.\r\nParameter name: key"); };
const byName = (vm, c, key) => { refuseNull(vm, key); return c.n.index && vm.raw(vm.send(c.n.index, "ContainsKey", key)) ? vm.send(c.n.index, "get_Item", key) : undefined; };
const wantsKey = (vm) => { const at = vm.m.origin ?? vm.m.t, wanted = vm.m.sig.params[0], [key, item] = at.args ?? []; return at.name === KEYED && !(wanted && item && wanted === item && wanted !== key); };
const act = (vm, c, name, ...a) => (c.t.row && vm.managed(c, name, a.length) ? vm.send(c, name, ...a) : SHELF[name](vm, c, ...a));
const SHELF = {
  ".ctor": (vm, c, ...a) => { c.n = { items: [], comparer: a.find((x) => x instanceof Obj) ?? null, index: null }; },
  InsertItem: (vm, c, i, v) => { const key = keyOf(vm, c, v); if (key !== null) { if (!c.n.index) { c.n.index = vm.native("System.Collections.Generic.Dictionary`2", null, [], keyedType(vm, c).args); if (c.n.comparer) c.n.index.n.how = c.n.comparer; } vm.send(c.n.index, "Add", key, v); } c.n.items.splice(i, 0, v); },
  RemoveItem: (vm, c, i) => { const key = keyOf(vm, c, c.n.items[i]); if (key !== null && c.n.index) vm.send(c.n.index, "Remove", key); c.n.items.splice(i, 1); },
  SetItem: (vm, c, i, v) => { const old = keyOf(vm, c, c.n.items[i]), key = keyOf(vm, c, v); if (c.n.index) { if (old !== null) vm.send(c.n.index, "Remove", old); if (key !== null) vm.send(c.n.index, "Add", key, v); } c.n.items[i] = v; },
  ClearItems: (vm, c) => { c.n.items.length = 0; if (c.n.index) vm.send(c.n.index, "Clear"); },
  Add: (vm, c, v) => { act(vm, c, "InsertItem", c.n.items.length, v); }, Insert: (vm, c, i, v) => { act(vm, c, "InsertItem", i, v); }, Clear: (vm, c) => { act(vm, c, "ClearItems"); },
  RemoveAt: (vm, c, i) => { if (i < 0 || i >= c.n.items.length) throw vm.fault("System.ArgumentOutOfRangeException", "Index was out of range. Must be non-negative and less than the size of the collection.\r\nParameter name: index"); act(vm, c, "RemoveItem", i); },
  Remove: (vm, c, v) => { const item = wantsKey(vm) ? byName(vm, c, v) : v, at = item === undefined ? -1 : indexIn(vm, c, item); if (at < 0) return false; act(vm, c, "RemoveItem", at); return true; },
  Contains: (vm, c, v) => (wantsKey(vm) ? byName(vm, c, v) !== undefined : indexIn(vm, c, v) >= 0),
  get_Item: (vm, c, key) => { if (typeof key === "number" && (vm.m.origin ?? vm.m.t).args?.[0]?.code !== 8) return PLAIN.get_Item(vm, c, key); const found = byName(vm, c, key); if (found === undefined) throw vm.fault("System.Collections.Generic.KeyNotFoundException", "The given key was not present in the dictionary."); return found; },
  set_Item: (vm, c, i, v) => { act(vm, c, "SetItem", i, v); },
  TryGetValue: (vm, c, key, out) => { const found = byName(vm, c, key); out.set(found ?? null); return found !== undefined; },
  get_Dictionary: (vm, c) => c.n.index, get_Comparer: (vm, c) => c.n.comparer,
  ChangeItemKey: (vm, c, item, key) => { const old = keyOf(vm, c, item); if (!c.n.index) return; if (old !== null) vm.send(c.n.index, "Remove", old); if (key !== null) vm.send(c.n.index, "Add", key, item); },
};
lib(KEYED, { m: SHELF });

const CONFIG = "System.Configuration.", SETTINGS = LIBRARY.get(`${CONFIG}ApplicationSettingsBase`).m, settingOf = SETTINGS.get_Item;
const rowOf = (vm, t, name) => { const row = t.row && t.mod.md.find(21, "parent", t.row.id)[0]; if (!row) return []; const [from, to] = t.mod.md.range(21, row.id, "properties", 23); for (let id = from; id < to; id++) if (t.mod.md.row(23, id).name === name) return t.mod.md.find(12, "parent", id | 0x17000000).map((one) => ({ name: vm.attributeName(t.mod, one), blob: t.mod.md.blob(one.value) })); return []; };
const firstText = (blob) => { const [size, at] = blob[2] < 128 ? [blob[2], 3] : [((blob[2] & 63) << 8) | blob[3], 4]; return new TextDecoder().decode(blob.subarray(at, at + size)); };
const settingsIn = (vm, s) => {
  if (s.n?.list) return s.n.list;
  const t = vm.typeOf(s), found = [];
  for (const property of vm.look(vm.type("System.Type"), "GetProperties")(vm, vm.typeObject(t), 28).a) {
    const marks = rowOf(vm, t, property.n.name), first = marks.find((mark) => /DefaultSettingValue/.test(mark.name));
    if (!marks.some((mark) => /ScopedSetting/.test(mark.name))) continue;
    found.push(typed(vm, `${CONFIG}SettingsProperty`, { name: property.n.name, first: first ? firstText(first.blob) : null, type: property.n.get?.sig.returns, fixed: !property.n.set, marks: marks.filter((mark) => /ScopedSetting|Special|Roaming/.test(mark.name)).length }));
  }
  return ((s.n ??= {}).list = found);
};
const converted = (vm, type, value) => {
  if (type.name === "System.Globalization.CultureInfo") return vm.fallback.culture(vm, value === "(Default)" ? "" : value);
  if (/^System\.Drawing\.(?:Point|Size|Rectangle)F?$/.test(type.name)) { const made = vm.types.fresh(type); value.split(",").forEach((one, i) => { if (i < made.f.length) made.f[i] = Number(one) || 0; }); return vm.box(made, type); }
  try { const made = vm.raw(vm.send(LIBRARY.get("System.ComponentModel.TypeDescriptor").m.GetConverter(vm, vm.typeObject(type)), "ConvertFromInvariantString", value)); if (typeof made !== "string") return vm.box(made, type); } catch (error) { if (error.reason) throw error; }
  return type.value ? vm.box(vm.types.zero(type), type) : null;
};
const named = (list, name) => list.find((one) => one.n.name === name) ?? null;
lib(`${CONFIG}SettingsProperty`, { m: { get_Name: (vm, p) => p.n.name, get_DefaultValue: (vm, p) => p.n.first, get_PropertyType: (vm, p) => vm.typeObject(p.n.type), get_IsReadOnly: (vm, p) => p.n.fixed, get_Attributes: (vm, p) => { const table = vm.native("System.Collections.Hashtable", null, []); for (let i = 0; i < p.n.marks; i++) vm.send(table, "Add", i, p); return table; }, get_SerializeAs: () => 0, get_Provider: (vm, p) => p.n.provider ?? null, set_Provider: (vm, p, v) => { p.n.provider = v; }, set_DefaultValue: (vm, p, v) => { p.n.first = v; }, set_SerializeAs: () => undefined, set_IsReadOnly: (vm, p, v) => { p.n.fixed = v; } } });
lib(`${CONFIG}SettingsPropertyValue`, { m: { get_Name: (vm, v) => v.n.p.n.name, get_Property: (vm, v) => v.n.p, get_PropertyValue: (vm, v) => settingOf(vm, v.n.s, v.n.p.n.name), get_UsingDefaultValue: (vm, v) => !v.n.s.n.values?.has(v.n.p.n.name), get_IsDirty: () => false } });
for (const name of ["SettingsPropertyCollection", "SettingsPropertyValueCollection"]) lib(`${CONFIG}${name}`, { faces: ["System.Collections.ICollection", "System.Collections.IEnumerable"], m: { get_Count: (vm, c) => c.n.items.length, get_Item: (vm, c, key) => c.n.items.find((one) => (one.n.p ?? one).n.name === key) ?? null, GetEnumerator: (vm, c) => vm.walker(c.n.items), Add: (vm, c, one) => { c.n.items.push(one); }, Remove: (vm, c, key) => { const at = c.n.items.findIndex((one) => (one.n.p ?? one).n.name === key); if (at >= 0) c.n.items.splice(at, 1); }, get_SyncRoot: (vm, c) => c, get_IsSynchronized: () => false } });
lib([`${CONFIG}ApplicationSettingsBase`, `${CONFIG}SettingsBase`], { m: {
  get_Item: (vm, s, name) => { if (vm.typeOf(s).row && !named(settingsIn(vm, s), name) && !s.n?.values?.has(name)) throw vm.fault(`${CONFIG}SettingsPropertyNotFoundException`, `The settings property '${name}' was not found.`); const type = named(s.n?.list ?? [], name)?.n.type; let value; try { value = settingOf(vm, s, name); } catch (error) { if (error.reason || !type?.value) throw error; value = vm.box(vm.types.zero(type), type); s.n.values.set(name, value); } const text = vm.raw(value); if (typeof text !== "string" || !type || type.code === 14 || type.code === 28) return value; const made = converted(vm, type, text); s.n.values.set(name, made); return made; },
  get_Properties: (vm, s) => typed(vm, `${CONFIG}SettingsPropertyCollection`, { items: settingsIn(vm, s) }),
  get_PropertyValues: (vm, s) => typed(vm, `${CONFIG}SettingsPropertyValueCollection`, { items: settingsIn(vm, s).map((p) => typed(vm, `${CONFIG}SettingsPropertyValue`, { p, s })) }),
  Reset: (vm, s) => { s.n?.values?.clear(); },
} });
lib("System.Xml.XmlReader", { m: { get_BaseURI: () => "" } });
lib(["SettingsPropertyNotFoundException", "SettingsPropertyIsReadOnlyException", "SettingsPropertyWrongTypeException", "ConfigurationException"].map((name) => `${CONFIG}${name}`), { base: "System.SystemException" });

const FORMS = "System.Windows.Forms.", BRANCHES = {
  Control: "Splitter MonthCalendar ScrollBar PrintPreviewControl WebBrowserBase AxHost StatusBar ToolBar DataGrid MdiClient ScrollableControl", ScrollBar: "HScrollBar VScrollBar", WebBrowserBase: "WebBrowser", Panel: "SplitterPanel ToolStripContentPanel", ContainerControl: "UpDownBase PropertyGrid ToolStripContainer ToolStripPanel", UpDownBase: "NumericUpDown DomainUpDown", ToolStrip: "ToolStripDropDown BindingNavigator", ToolStripDropDown: "ToolStripDropDownMenu", ToolStripDropDownMenu: "ContextMenuStrip",
  ToolStripItem: "ToolStripButton ToolStripLabel ToolStripSeparator ToolStripDropDownItem ToolStripControlHost", ToolStripLabel: "ToolStripStatusLabel", ToolStripDropDownItem: "ToolStripMenuItem ToolStripDropDownButton ToolStripSplitButton", ToolStripControlHost: "ToolStripTextBox ToolStripComboBox ToolStripProgressBar", CommonDialog: "FileDialog ColorDialog FontDialog FolderBrowserDialog PrintDialog PageSetupDialog", FileDialog: "OpenFileDialog SaveFileDialog", DataGridViewBand: "DataGridViewColumn DataGridViewRow", DataGridViewColumn: "DataGridViewTextBoxColumn DataGridViewButtonColumn DataGridViewCheckBoxColumn DataGridViewComboBoxColumn DataGridViewImageColumn DataGridViewLinkColumn", DataGridViewCell: "DataGridViewTextBoxCell DataGridViewButtonCell DataGridViewCheckBoxCell DataGridViewComboBoxCell DataGridViewImageCell",
};
for (const [base, names] of Object.entries(BRANCHES)) for (const name of names.split(" ")) lib(FORMS + name, { base: FORMS + base });
for (const name of ["Control", "ToolStripItem", "CommonDialog", "Timer", "NotifyIcon", "ImageList", "ToolTip", "ErrorProvider", "BindingSource"]) if (!LIBRARY.get(FORMS + name)?.base) lib(FORMS + name, { base: "System.ComponentModel.Component" });
enumOf(`${FORMS}FormWindowState`, ["Normal", "Minimized", "Maximized"]); enumOf(`${FORMS}FormStartPosition`, ["Manual", "CenterScreen", "WindowsDefaultLocation", "WindowsDefaultBounds", "CenterParent"]); enumOf(`${FORMS}FormBorderStyle`, ["None", "FixedSingle", "Fixed3D", "FixedDialog", "Sizable", "FixedToolWindow", "SizableToolWindow"]); enumOf(`${FORMS}View`, ["LargeIcon", "Details", "SmallIcon", "List", "Tile"]); enumOf(`${FORMS}Orientation`, ["Horizontal", "Vertical"]);
lib([`${CONFIG}SettingsProviderCollection`, `${CONFIG}SettingsContext`, `${CONFIG}Provider.ProviderCollection`], { faces: ["System.Collections.ICollection", "System.Collections.IEnumerable"], m: { get_Count: () => 0, get_Item: () => null, GetEnumerator: (vm) => vm.walker([]), Add: () => undefined, Clear: () => undefined, Remove: () => undefined } });
lib([`${CONFIG}ApplicationSettingsBase`, `${CONFIG}SettingsBase`], { m: { get_Providers: (vm) => typed(vm, `${CONFIG}SettingsProviderCollection`, {}), get_Context: (vm) => typed(vm, `${CONFIG}SettingsContext`, {}), get_SettingsKey: () => "", set_SettingsKey: () => undefined } });
