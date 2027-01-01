import { Obj } from "./dotnet-types.js";
import { lib } from "./dotnet-core.js";

const W = "System.Windows.";
const state = (o) => (o.n ??= {});
const nothing = () => undefined;
const keyOf = (key) => (typeof key === "string" ? key : key?.n?.name && key.n.owner ? `${key.n.owner.name}.${key.n.name}` : key?.n?.name ?? String(key));
const property = (vm, name, type, owner, meta, more = {}) => vm.native(`${W}DependencyProperty`, { name, type: type?.n ?? null, owner: owner?.n ?? null, meta: meta ?? null, over: [], ...more });
const metaOf = (vm, p, o) => { const t = o && vm.typeOf(o); for (const [type, meta] of p.n.over ?? []) if (t && vm.types.fits(t, type)) return meta; return p.n.meta; };
const standard = (vm, p, o) => { const given = p.n.meta?.n?.first ?? null, own = metaOf(vm, p, o)?.n?.first; if (own !== undefined && own !== null) return own; if (given !== null) return given; const { type } = p.n; return type?.value ? vm.box(vm.types.zero(type), type) : null; };
const kept = (o) => (state(o).values ??= new Map());
const read = (vm, o, p) => { const from = p?.n?.name ? p : p?.n?.property; if (!from?.n) return null; const values = kept(o), key = keyOf(from); return values.has(key) ? values.get(key) : from.n.name && o.n[from.n.name] !== undefined && !from.n.type ? vm.object(o.n[from.n.name]) : standard(vm, from, o); };
function write(vm, o, p, v) {
  const to = p?.n?.name ? p : p?.n?.property;
  if (!to?.n) return;
  const before = read(vm, o, to), key = keyOf(to);
  if (v?.n?.unset) kept(o).delete(key); else kept(o).set(key, v);
  const meta = metaOf(vm, to, o), told = meta?.n?.changed;
  if (told && !vm.sameValue?.(before, v) && before !== v) vm.call(told, o, vm.native(`${W}DependencyPropertyChangedEventArgs`, { Property: to, OldValue: before, NewValue: v }));
}
const register = (vm, name, type, owner, meta) => property(vm, name, type, owner, meta);
const readOnly = (vm, name, type, owner, meta) => vm.native(`${W}DependencyPropertyKey`, { property: property(vm, name, type, owner, meta) });
lib(`${W}DependencyProperty`, { statics: (vm) => ({ UnsetValue: (vm.unset ??= vm.native("MS.Internal.NamedObject", { unset: true })) }), m: { Register: register, RegisterAttached: register, RegisterReadOnly: readOnly, RegisterAttachedReadOnly: readOnly, AddOwner: (vm, p, owner, meta) => { if (meta) p.n.over.unshift([owner.n, meta]); return p; }, OverrideMetadata: (vm, p, owner, meta) => { p.n.over?.unshift([owner.n, meta]); }, GetMetadata: (vm, p) => p.n.meta ?? vm.native(`${W}PropertyMetadata`, { first: null }), get_DefaultMetadata: (vm, p) => p.n.meta ?? vm.native(`${W}PropertyMetadata`, { first: null }), get_Name: (vm, p) => p.n.name ?? "", get_PropertyType: (vm, p) => vm.typeObject(p.n.type ?? vm.types.basic(28)), get_OwnerType: (vm, p) => vm.typeObject(p.n.owner ?? vm.types.basic(28)), get_ReadOnly: () => false, get_GlobalIndex: (vm, p) => p.n.name?.length ?? 0, IsValidType: () => true, IsValidValue: () => true, ToString: (vm, p) => p.n.name ?? "" } });
lib(`${W}DependencyPropertyKey`, { m: { get_DependencyProperty: (vm, k) => k.n.property, OverrideMetadata: (vm, k, owner, meta) => { k.n.property.n.over.unshift([owner.n, meta]); } } });
const META = { ".ctor": (vm, o, ...a) => { const { params } = vm.m.sig, s = state(o); params.forEach((type, i) => { if (i === 0 && type.code === 28) [s.first] = a; else if (/PropertyChangedCallback$/.test(type.name)) s.changed = a[i]; else if (/CoerceValueCallback$/.test(type.name)) s.coerce = a[i]; }); }, get_DefaultValue: (vm, o) => o.n.first ?? null, set_DefaultValue: (vm, o, v) => { state(o).first = v; }, get_PropertyChangedCallback: (vm, o) => o.n.changed ?? null, set_PropertyChangedCallback: (vm, o, d) => { state(o).changed = d; }, get_CoerceValueCallback: (vm, o) => o.n.coerce ?? null, set_CoerceValueCallback: (vm, o, d) => { state(o).coerce = d; } };
lib(`${W}PropertyMetadata`, { m: META });
lib(`${W}UIPropertyMetadata`, { base: `${W}PropertyMetadata`, m: META });
lib(`${W}FrameworkPropertyMetadata`, { base: `${W}UIPropertyMetadata`, m: META });
lib(`${W}DependencyPropertyChangedEventArgs`, { m: { get_Property: (vm, e) => e.n.Property, get_OldValue: (vm, e) => e.n.OldValue, get_NewValue: (vm, e) => e.n.NewValue } });
const dispatcher = (vm) => (vm.dispatcher ??= vm.native(`${W}Threading.Dispatcher`, {}));
lib(`${W}Threading.DispatcherObject`, { m: { ".ctor": (vm, o) => { state(o); }, get_Dispatcher: dispatcher, CheckAccess: () => true, VerifyAccess: nothing } });
lib(`${W}DependencyObject`, { base: `${W}Threading.DispatcherObject`, m: { ".ctor": (vm, o) => { state(o); }, GetValue: read, SetValue: write, SetCurrentValue: write, ReadLocalValue: (vm, o, p) => kept(o).get(keyOf(p)) ?? vm.nativeStatics(vm.type(`${W}DependencyProperty`)).UnsetValue, ClearValue: (vm, o, p) => { kept(o).delete(keyOf(p?.n?.property ?? p)); }, CoerceValue: (vm, o, p) => { const work = metaOf(vm, p, o)?.n?.coerce; if (work) write(vm, o, p, vm.call(work, o, read(vm, o, p))); }, InvalidateProperty: nothing, OnPropertyChanged: nothing, get_IsSealed: () => false, get_DependencyObjectType: (vm, o) => vm.native(`${W}DependencyObjectType`, { type: vm.typeOf(o) }) } });
for (const [name, base] of Object.entries({ "Media.Visual": "DependencyObject", UIElement: "Media.Visual", FrameworkElement: "UIElement", ContentElement: "DependencyObject", FrameworkContentElement: "ContentElement", Freezable: "DependencyObject", "Controls.Control": "FrameworkElement", "Controls.ContentControl": "Controls.Control", "Controls.ItemsControl": "Controls.Control", "Controls.UserControl": "Controls.ContentControl", "Controls.Panel": "FrameworkElement", "Controls.Grid": "Controls.Panel", "Controls.StackPanel": "Controls.Panel", "Controls.Canvas": "Controls.Panel", "Controls.DockPanel": "Controls.Panel", "Controls.Primitives.ButtonBase": "Controls.ContentControl", "Controls.Button": "Controls.Primitives.ButtonBase", "Controls.Primitives.ToggleButton": "Controls.Primitives.ButtonBase", "Controls.CheckBox": "Controls.Primitives.ToggleButton", "Controls.RadioButton": "Controls.Primitives.ToggleButton", "Controls.Label": "Controls.ContentControl", "Controls.TextBlock": "FrameworkElement", "Controls.Primitives.TextBoxBase": "Controls.Control", "Controls.TextBox": "Controls.Primitives.TextBoxBase", "Controls.PasswordBox": "Controls.Control", "Controls.Primitives.Selector": "Controls.ItemsControl", "Controls.ComboBox": "Controls.Primitives.Selector", "Controls.ListBox": "Controls.Primitives.Selector", "Controls.ListView": "Controls.ListBox", "Controls.TabControl": "Controls.Primitives.Selector", "Controls.Image": "FrameworkElement", "Controls.Border": "Controls.Decorator", "Controls.Decorator": "FrameworkElement", "Controls.Primitives.RangeBase": "Controls.Control", "Controls.ProgressBar": "Controls.Primitives.RangeBase", "Controls.Slider": "Controls.Primitives.RangeBase", "Controls.Page": "FrameworkElement", "Controls.Primitives.Thumb": "Controls.Control", "Media.Brush": "Freezable", "Media.SolidColorBrush": "Media.Brush" })) lib(W + name, { base: W + base, m: { ".ctor": (vm, o) => { state(o); } } });
const resources = (vm, o) => (state(o).Resources ??= vm.native(`${W}ResourceDictionary`, {}));
const found = (vm, o, key) => { const name = keyOf(key); for (const from of [o, vm.appObject]) { const held = from?.n?.Resources?.n; if (held?.items?.has(name)) return held.items.get(name)[1]; } return null; };
const ELEMENT = { get_Resources: resources, set_Resources: (vm, o, v) => { state(o).Resources = v; }, FindResource: found, TryFindResource: found, FindName: (vm, o, name) => { const field = o.t.row ? vm.types.layout(o.t).find((one) => one.name === name && one.slot !== undefined) : null; return field ? o.f[field.slot] : null; }, SetResourceReference: nothing, SetBinding: (vm) => vm.native(`${W}Data.BindingExpression`, {}), GetBindingExpression: () => null, BeginInit: nothing, EndInit: nothing, ApplyTemplate: () => false, OnApplyTemplate: nothing, get_IsLoaded: () => true, get_IsInitialized: () => true, get_DataContext: (vm, o) => state(o).DataContext ?? null, set_DataContext: (vm, o, v) => { state(o).DataContext = v; }, get_Parent: () => null, get_TemplatedParent: () => null, UpdateLayout: nothing, BringIntoView: nothing, OnInitialized: nothing };
lib(`${W}FrameworkElement`, { base: `${W}UIElement`, m: ELEMENT });
const foundIn = (d, key, deep = 0) => { const own = state(d).items?.get(keyOf(key)); if (own) return own[1]; if (deep < 8) for (const one of state(d).merged?.n?.items ?? []) { const inner = one && foundIn(one, key, deep + 1); if (inner !== undefined && inner !== null) return inner; } return undefined; };
const drawn = (vm) => (vm.hasXaml ??= vm.assemblies.some((one) => one.resources?.().some((r) => /\.g\.resources$/.test(r.name))));
const unseen = (vm) => { const o = new Obj(vm.types.basic(28), []); o.n = { wild: "xaml" }; return o; };
lib(`${W}ResourceDictionary`, { faces: ["System.Collections.IDictionary"], m: { ".ctor": (vm, d) => { state(d); }, get_Source: (vm, d) => (state(d).Source ??= vm.native("System.Uri", { url: "pack://application:,,,/", parsed: null })), set_Source: (vm, d, v) => { state(d).Source = v; }, get_Item: (vm, d, key) => foundIn(d, key) ?? (drawn(vm) ? unseen(vm) : null), set_Item: (vm, d, key, v) => { (state(d).items ??= new Map()).set(keyOf(key), [key, v]); }, Add: (vm, d, key, v) => { (state(d).items ??= new Map()).set(keyOf(key), [key, v]); }, Remove: (vm, d, key) => { state(d).items?.delete(keyOf(key)); }, Contains: (vm, d, key) => foundIn(d, key) !== undefined, Clear: (vm, d) => { state(d).items = new Map(); }, get_Count: (vm, d) => state(d).items?.size ?? 0, get_MergedDictionaries: (vm, d) => (state(d).merged ??= vm.collection("System.Collections.ObjectModel.Collection`1", [vm.type(`${W}ResourceDictionary`)], [])), BeginInit: nothing, EndInit: nothing } });

export function connected(vm, o) {
  const work = o instanceof Obj && o.t.row ? vm.types.methods(o.t).find((one) => /(?:^|\.)Connect$/.test(one.name) && one.sig.params.length === 2 && one.sig.params[1].code === 28) ?? null : null;
  if (!work) return;
  const loaded = vm.types.layout(o.t).find((one) => one.name === "_contentLoaded"), before = loaded ? o.f[loaded.slot] : 0;
  for (let id = 1; id <= 200; id++) {
    const target = new Obj(vm.types.basic(28), []);
    target.n = { wild: "xaml" };
    if (loaded) o.f[loaded.slot] = 0;
    try { vm.invoke(work, [o, id, target]); } catch (error) { if (!error?.value) throw error; }
    if (loaded && o.f[loaded.slot]) break;
  }
  if (loaded) o.f[loaded.slot] = before;
}

