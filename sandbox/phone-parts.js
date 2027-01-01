import { parseXml } from "../core/formats/android-resources.js";
import { baseOf, JArray, JObject } from "./phone-vm.js";
import { box, items, KINDS, list, make, show, typeFrom } from "./phone-java.js";
import { TYPED } from "./phone-state.js";

const A = (name) => `Landroid/${name};`;
const X = (name) => `Landroidx/${name};`;
const COMPOSER = X("compose/runtime/Composer");
const SCREENS = /^Landroidx\/(?:compose\/|navigation\/compose\/|activity\/compose\/|hilt\/navigation\/compose\/|lifecycle\/(?:compose|viewmodel\/compose)\/|constraintlayout\/compose\/)|^L(?:coil3?|com\/google\/accompanist)\//;
const SCREEN_PARTS = /^Landroidx\/compose\/(?:foundation|material|material3|ui|animation)\//;
const FUNCTION = /^Lkotlin\/jvm\/functions\/Function(\d+);$/;
const ROWS = 3, MAX_ROWS = 60, MAX_PARTS = 400, MAX_REPAINTS = 6;

const enumValue = (vm, type, name) => {
  const cls = vm.find(type);
  if (!cls) return make(type, "enum", { name, ordinal: 0 });
  vm.initialize(cls);
  return [...cls.statics].find(([slot]) => slot.startsWith(`${type}${name}:`))?.[1] ?? null;
};
const classOf = (vm, value) => (value?.kind === "class" ? value.n : value instanceof JObject && value.cls ? (vm.invoke(value, "getJClass")?.n ?? null) : null);

export function makeModel(vm, type, factory) {
  const { world } = vm, cls = type && vm.find(type);
  if (!cls) return null;
  world.models ??= new Map();
  if (world.models.has(type)) return world.models.get(type);
  let object = null;
  if (factory?.cls) {
    const makers = [...new Set([...parentsOf(factory.cls)].flatMap((c) => [...c.methods.values()].filter((m) => m.name === "create" && m.offset && !(m.access & 0x1000) && m.proto.parameters[0] === "Ljava/lang/Class;")))];
    for (const maker of makers) {
      object = vm.guard(() => vm.call(maker, factory, maker.proto.parameters.map((p, i) => (i ? extrasOf(vm) : p === "Ljava/lang/Class;" ? vm.mirror(type) : null))));
      if (object) break;
    }
  }
  if (!object) {
    object = vm.create(type);
    world.models.set(type, object);
    const start = [...cls.methods.values()].filter((m) => m.name === "<init>" && !(m.access & 0x1000)).sort((a, b) => a.proto.parameters.length - b.proto.parameters.length).at(-1);
    if (start) vm.guard(() => vm.call(start, object, start.proto.parameters.map((p) => (p === X("lifecycle/SavedStateHandle") && vm.find(p) ? vm.construct(p) : world.fallback(vm, p)))));
  }
  world.models.set(type, object);
  return object;
}
function* parentsOf(cls) { for (let c = cls; c; c = c.parent) yield c; }
function extrasOf(vm) { const type = X("lifecycle/viewmodel/CreationExtras$Empty"); return vm.find(type) ? enumValue(vm, type, "INSTANCE") : new JObject(X("lifecycle/viewmodel/CreationExtras")); }

const menuItem = (world, node = null, id = 0, title = "") => make(A("view/MenuItem"), "menuitem", { id: node?.attributes.get("id")?.reference | 0 || id, title, node });
function readMenu(world, id) {
  const found = [];
  let tree = null;
  try { const data = world.packageFile(world.resource(id)); tree = data && parseXml(data)?.root; } catch (error) { if (error?.reason) throw error; }
  const visit = (node) => { for (const child of node.children) { if (child.name === "item") { const title = child.attributes.get("title"); found.push(menuItem(world, child, 0, typeof title === "string" ? title : title?.reference ? world.resource(title.reference) : "")); } visit(child); } };
  if (tree) visit(tree);
  return found.slice(0, 40);
}

export function readPreferences(world, id) {
  const found = [];
  let tree = null;
  try { const data = world.packageFile(world.resource(id)); tree = data && parseXml(data)?.root; } catch (error) { if (error?.reason) throw error; }
  const text = (value) => (typeof value === "string" ? value : value?.reference ? world.resource(value.reference) : "");
  const visit = (node) => { for (const child of node.children) { found.push({ name: child.name, key: text(child.attributes.get("key")), title: text(child.attributes.get("title")) }); visit(child); } };
  if (tree) visit(tree);
  return found.slice(0, 80);
}

export function shownRows(vm, adapter, parent) {
  const { world } = vm;
  if (!(adapter instanceof JObject)) return;
  adapter.shownIn = parent;
  if (adapter.filling || (world.filled = (world.filled ?? 0) + 1) > MAX_ROWS) return;
  adapter.filling = true;
  vm.post(() => {
    adapter.filling = false;
    const cls = adapter.cls, has = (name, count) => cls && vm.methodNamed(cls, name, count);
    if (!cls) return;
    const get = (name, args = []) => vm.guard(() => vm.invoke(adapter, name, args));
    if (has("createFragment", 1)) { for (let i = 0; i < Math.min(ROWS, Number(get("getItemCount")) || 1); i++) world.showFragment(get("createFragment", [i])); return; }
    if (has("onCreateViewHolder", 2)) {
      const count = Math.min(ROWS, Number(get("getItemCount")) || 0);
      for (let i = 0; i < count; i++) {
        const holder = get("onCreateViewHolder", [parent, has("getItemViewType", 1) ? Number(get("getItemViewType", [i])) | 0 : 0]);
        if (holder) { holder.place = i; get("onBindViewHolder", [holder, i]); }
      }
      return;
    }
    if (has("getView", 3)) { const count = Math.min(ROWS, Number(get("getCount")) || 0); for (let i = 0; i < count; i++) get("getView", [i, null, parent]); return; }
    if (has("getItem", 1)) { const count = Math.min(ROWS, Number(get("getCount")) || 0); for (let i = 0; i < count; i++) { const part = get("getItem", [i]); if (part?.cls && vm.methodNamed(part.cls, "onCreateView", 3)) world.showFragment(part); } return; }
    if (has("instantiateItem", 2)) { const count = Math.min(ROWS, Number(get("getCount")) || 0); for (let i = 0; i < count; i++) get("instantiateItem", [parent, i]); }
  }, 30);
}

const emptyMark = make("Ljava/lang/Object;", "", null);
class Painter {
  constructor(world) { Object.assign(this, { world, path: [], counts: [new Map()], slots: new Map(), at: "", locals: new Map() }); }
  enter(key) { const counts = this.counts.at(-1), n = counts.get(key) ?? 0; counts.set(key, n + 1); this.path.push(`${key}.${n}`); this.counts.push(new Map()); }
  leave() { if (this.path.length) { this.path.pop(); this.counts.pop(); } }
  next() { const counts = this.counts.at(-1), n = counts.get("#") ?? 0; counts.set("#", n + 1); return (this.at = `${this.path.join("/")}#${n}`); }
}

export function paint(vm, content) {
  const { world } = vm;
  if (!(content instanceof JObject) || (world.paints = (world.paints ?? 0) + 1) > MAX_PARTS) return;
  const composer = make(COMPOSER, "composer", new Painter(world));
  (world.canvases ??= []).push({ content, composer, times: 0 });
  vm.post(() => mainRun(vm, content, [composer, box("I", 0)]));
}
export function repaint(vm) {
  for (const canvas of vm.world.canvases ?? []) if (canvas.times++ < MAX_REPAINTS) {
    canvas.composer.n.path.length = 0;
    canvas.composer.n.counts = [new Map()];
    vm.world.parts = 0;
    vm.post(() => mainRun(vm, canvas.content, [canvas.composer, box("I", 0)]));
  }
}
function mainRun(vm, object, args) { const method = object.cls && vm.methodNamed(object.cls, "invoke", args.length); const target = method && (vm.findVirtual(object.cls, method.key) ?? method); if (target?.offset) vm.guard(() => vm.onMain(target, object, args, () => {})); }

const scopeFor = (name) => make(name, /Lazy|Pager/.test(name) ? "lazyscope" : "partscope", null);
function runPart(vm, block, composer, count) {
  const { world } = vm;
  if ((world.parts = (world.parts ?? 0) + 1) > MAX_PARTS) return;
  const args = [];
  for (let i = 0; i < count - 2; i++) args.push(scopeFor(X("compose/foundation/layout/ColumnScope")));
  composer.n.enter(world.parts);
  try { vm.guard(() => vm.invoke(block, "invoke", [...args, composer, box("I", 0)])); } finally { composer.n.leave(); }
}

const given = (args) => (typeof args[0] === "number" ? box("F", args[0]) : typeof args[0] === "bigint" ? new JObject(X("compose/ui/graphics/Color")) : args[0] ?? null);
export function drawsScreen(owner, name, args) {
  return SCREENS.test(owner) && (SCREEN_PARTS.test(owner) || args.some((value) => value?.kind === "composer") || /^(?:composable|dialog|navigation|setContent)(?:\$default)?$/.test(name));
}
export function drawPart(vm, ref, args, pushClick) {
  const { owner, name, parameters, returns } = ref, { world } = vm;
  const composer = args.find((value) => value?.kind === "composer") ?? null;
  const reached = parameters.map((type, i) => [Number(type.match(FUNCTION)?.[1] ?? -1), args[i], i]).filter(([count, value]) => count >= 0 && value instanceof JObject);
  if (/^setContent(?:\$default)?$/.test(name)) { const block = reached.at(-1)?.[1]; if (block) paint(vm, block); return null; }
  for (const [count, block] of reached) {
    if (count === 0) { pushClick(vm, { object: block, method: "invoke", args: [] }); continue; }
    if (count >= 2 && composer) { runPart(vm, block, composer, count); continue; }
    if (count >= 2 && /^(?:composable|dialog)/.test(name)) { const canvas = world.canvases?.at(-1)?.composer; if (canvas) runPart(vm, block, canvas, count); continue; }
    if (count === 1 && /^(?:Lazy|HorizontalPager|VerticalPager)/.test(name) && composer) { const scope = scopeFor(X("compose/foundation/lazy/LazyListScope")); scope.n = composer; vm.guard(() => vm.invoke(block, "invoke", [scope])); continue; }
    if (count === 1 && /^NavHost/.test(name)) { vm.guard(() => vm.invoke(block, "invoke", [make(X("navigation/NavGraphBuilder"), "partscope", null)])); continue; }
    if (count === 1 && /TextField/.test(name)) { pushClick(vm, { object: block, method: "invoke", args: [TYPED] }); continue; }
    if (count === 1 && /^(?:Checkbox|Switch|toggleable)/.test(name)) { pushClick(vm, { object: block, method: "invoke", args: [box("Z", 1)] }); continue; }
  }
  if (returns === "V") return null;
  if (returns === "Ljava/lang/Object;") return null;
  if (returns === X("compose/runtime/State")) return make(returns, "state", /^collectIs/.test(name) ? box("Z", 0) : given(args));
  return returns[0] === "L" ? new JObject(returns, null) : world.fallback(vm, returns);
}

export function partCalls(define, H, { viewWithId, showLayout, inflated, view, pushClick, mainRun: run, resourceText, makeBundle }) {
  define(H, X("activity/EdgeToEdge"), { enable: () => {}, enable$default: () => {} });
  define(H, X("lifecycle/ViewModelLazy"), { "<init>": (s, a) => { s.kind = "lazymodel"; s.n = { type: a[0], store: a[1], factory: a[2] }; }, getValue: (s, a, vm) => makeModel(vm, classOf(vm, s.n.type), s.n.factory?.cls ? vm.guard(() => vm.invoke(s.n.factory, "invoke", [])) : null), isInitialized: () => true });
  define(H, X("lifecycle/ViewModelProvider"), { "<init>": (s, a) => { s.kind = "models"; s.n = a.find((v, i) => i > 0 && v instanceof JObject && v.cls) ?? null; }, get: (s, a, vm) => makeModel(vm, a.map((v) => classOf(vm, v)).find(Boolean), s.n) });
  const storeOf = (s, a, vm) => { const type = X("lifecycle/ViewModelStore"); return (vm.world.modelStore ??= vm.find(type) ? vm.construct(type) : new JObject(type)); };
  for (const owner of [A("app/Activity"), X("fragment/app/Fragment"), X("lifecycle/ViewModelStoreOwner")]) define(H, owner, { getViewModelStore: storeOf, getDefaultViewModelCreationExtras: (s, a, vm) => extrasOf(vm), getDefaultViewModelProviderFactory: () => new JObject(X("lifecycle/ViewModelProvider$Factory")) });
  define(H, X("activity/ComponentActivity"), {
    addOnContextAvailableListener: (s, a, vm) => { if (s.contextReady) vm.invoke(a[0], "onContextAvailable", [s]); else (s.contextWaiters ??= []).push(a[0]); }, removeOnContextAvailableListener: () => {}, peekAvailableContext: (s) => (s.contextReady ? s : null),
    onCreate: (s, a, vm) => { s.contextReady = true; for (const object of (s.contextWaiters ?? []).splice(0, 20)) vm.guard(() => vm.invoke(object, "onContextAvailable", [s])); },
  });
  const tell = (vm, object, event) => {
    const owner = vm.world.activity ?? vm.world.app;
    if (vm.methodNamed(object.cls, "onStateChanged", 2)) run(vm, object, "onStateChanged", [owner, enumValue(vm, X("lifecycle/Lifecycle$Event"), `ON_${event.toUpperCase()}`)]);
    const name = `on${event}`;
    if (vm.methodNamed(object.cls, name, 1)) run(vm, object, name, [owner]);
  };
  define(H, [X("lifecycle/Lifecycle"), X("lifecycle/LifecycleRegistry")], { getCurrentState: (s, a, vm) => enumValue(vm, X("lifecycle/Lifecycle$State"), "RESUMED"), addObserver: (s, a, vm) => { if (a[0]?.cls) for (const event of ["Create", "Start", "Resume"]) vm.post(() => tell(vm, a[0], event)); }, removeObserver: () => {}, handleLifecycleEvent: () => {}, setCurrentState: () => {} });

  define(H, X("recyclerview/widget/RecyclerView$ViewHolder"), { "<init>": (s, a) => { s.set("itemView", a[0]); }, getAdapterPosition: (s) => s.place ?? 0, getBindingAdapterPosition: (s) => s.place ?? 0, getAbsoluteAdapterPosition: (s) => s.place ?? 0, getLayoutPosition: (s) => s.place ?? 0, getItemViewType: () => 0, getItemId: () => 0n });
  define(H, "Landroid/support/v7/widget/RecyclerView$ViewHolder;", { "<init>": (s, a) => { s.set("itemView", a[0]); }, getAdapterPosition: (s) => s.place ?? 0, getLayoutPosition: (s) => s.place ?? 0 });
  const refresh = (s, a, vm) => { if (s.shownIn) shownRows(vm, s, s.shownIn); };
  const told = Object.fromEntries(["notifyDataSetChanged", "notifyItemInserted", "notifyItemChanged", "notifyItemRangeInserted", "notifyItemRangeChanged"].map((name) => [name, refresh]));
  define(H, [X("recyclerview/widget/RecyclerView$Adapter"), "Landroid/support/v7/widget/RecyclerView$Adapter;", A("widget/BaseAdapter"), X("viewpager/widget/PagerAdapter")], { ...told, hasStableIds: () => false, getItemViewType: () => 0 });
  define(H, X("recyclerview/widget/ListAdapter"), { submitList: (s, a, vm) => { s.rows = a[0]; if (a[1] instanceof JObject) run(vm, a[1], "run"); refresh(s, a, vm); }, getCurrentList: (s) => s.rows ?? list(), getItem: (s, a, vm) => items(vm, s.rows ?? list())[a[0]] ?? null, getItemCount: (s, a, vm) => items(vm, s.rows ?? list()).length });
  const attach = { setAdapter: (s, a, vm) => { s.adapter = a[0]; shownRows(vm, a[0], s); }, getAdapter: (s) => s.adapter ?? null };
  define(H, [X("recyclerview/widget/RecyclerView"), "Landroid/support/v7/widget/RecyclerView;", X("viewpager2/widget/ViewPager2"), X("viewpager/widget/ViewPager"), "Landroid/support/v4/view/ViewPager;", A("widget/AdapterView"), A("widget/AbsListView"), A("widget/ListView"), A("widget/GridView"), A("view/ViewGroup")], attach);
  define(H, A("widget/ArrayAdapter"), { "<init>": (s, a, vm) => { const given = a.find((v, i) => i > 0 && (v instanceof JArray || v?.kind === "list")); s.rows = given?.kind === "list" ? given : list(given ? items(vm, given) : []); }, getCount: (s, a, vm) => items(vm, s.rows ?? list()).length, getItem: (s, a, vm) => items(vm, s.rows ?? list())[a[0]] ?? null, add: (s, a, vm) => { items(vm, s.rows).push(a[0]); refresh(s, a, vm); }, addAll: (s, a, vm) => { items(vm, s.rows).push(...a.flatMap((v) => items(vm, v))); refresh(s, a, vm); }, clear: (s) => { s.rows = list(); }, getItemId: (s, a) => BigInt(a[0]), getContext: (s, a, vm) => vm.world.activity ?? vm.world.app, getView: (s, a, vm) => a[1] ?? view(vm), getPosition: (s, a, vm) => items(vm, s.rows ?? list()).indexOf(a[0]) });

  const holds = (s) => (s.n ??= []);
  KINDS.set("menu", new Map(Object.entries({
    add: (s, a, vm) => { const numbers = a.length >= 4 ? a : [0, 0, 0, a[0]]; const item = menuItem(vm.world, null, numbers[1], typeof numbers[3] === "number" ? resourceText(vm, [numbers[3]]) : show(vm, numbers[3])); holds(s).push(item); return item; },
    addSubMenu: (s) => s, findItem: (s, a) => holds(s).find((item) => item.n.id === a[0]) ?? menuItem(null, null, a[0]), getItem: (s, a) => (a.length ? holds(s)[a[0]] ?? null : menuItem(null)), size: (s) => holds(s).length, clear: (s) => { s.n = []; }, hasVisibleItems: () => true,
  })));
  const same = (s) => s;
  KINDS.set("menuitem", new Map(Object.entries({
    getItemId: (s) => s.n.id, getTitle: (s) => s.n.title, isChecked: () => false, isVisible: () => true, isEnabled: () => true, getActionView: (s, a, vm) => (s.actionView ??= view(vm, A("view/ViewGroup"))), getGroupId: () => 0, getOrder: () => 0, getIntent: () => null, hasSubMenu: () => false, getSubMenu: () => null, getMenuInfo: () => null,
    setOnMenuItemClickListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onMenuItemClick", args: [s] }); return s; },
    ...Object.fromEntries(["setTitle", "setIcon", "setVisible", "setEnabled", "setChecked", "setCheckable", "setShortcut", "setActionView", "setShowAsActionFlags", "setIntent", "setIconTintList", "setContentDescription", "setTooltipText", "setAlphabeticShortcut", "setOnActionExpandListener"].map((name) => [name, same])),
  })));
  const fill = (s, a, vm) => { const menu = a.find((v) => v?.kind === "menu"); if (menu) holds(menu).push(...readMenu(vm.world, a[0])); };
  define(H, [A("view/MenuInflater"), X("appcompat/view/SupportMenuInflater")], { inflate: fill });
  const listen = (method) => (s, a, vm) => {
    if (!a[0]) return;
    const own = s.menu?.n?.length ? s.menu.n : readMenu(vm.world, vm.world.marks.get(s.viewId)?.node.attributes.get("menu")?.reference | 0);
    for (const item of own.slice(0, 12)) pushClick(vm, { object: a[0], method, args: [item] });
  };
  const menuOf = (s) => (s.menu ??= make(A("view/Menu"), "menu", []));
  const withMenu = { getMenu: menuOf, inflateMenu: (s, a, vm) => { menuOf(s).n.push(...readMenu(vm.world, a[0])); }, inflate: (s, a, vm) => { menuOf(s).n.push(...readMenu(vm.world, a[0])); }, setOnMenuItemClickListener: listen("onMenuItemClick"), getMenuInflater: () => new JObject(A("view/MenuInflater")) };
  define(H, [A("widget/PopupMenu"), X("appcompat/widget/PopupMenu"), X("appcompat/widget/Toolbar"), A("widget/Toolbar"), "Lcom/google/android/material/appbar/MaterialToolbar;"], withMenu);
  const chosen = { getMenu: menuOf, inflateMenu: withMenu.inflateMenu, setNavigationItemSelectedListener: listen("onNavigationItemSelected"), setOnNavigationItemSelectedListener: listen("onNavigationItemSelected"), setOnItemSelectedListener: listen("onNavigationItemSelected") };
  define(H, ["navigation/NavigationView", "bottomnavigation/BottomNavigationView", "navigation/NavigationBarView", "navigationrail/NavigationRailView"].map((n) => `Lcom/google/android/material/${n};`).concat("Landroid/support/design/widget/NavigationView;", "Landroid/support/design/widget/BottomNavigationView;"), chosen);
  define(H, A("app/Activity"), { getMenuInflater: () => new JObject(A("view/MenuInflater")), invalidateOptionsMenu: () => {}, supportInvalidateOptionsMenu: () => {} });

  const preference = (key, name = "", title = "") => make(X("preference/Preference"), "preference", { key, name, title });
  const known = (vm) => (vm.world.preferences ??= new Map());
  const load = (s, a, vm) => { for (const { name, key, title } of readPreferences(vm.world, a[0])) if (key && !known(vm).has(key)) { const type = name.includes(".") ? typeFrom(name) : "", made = type && vm.find(type) ? vm.create(type) : preference(key, name, title); made.prefKey = key; known(vm).set(key, made); if (vm.world.clicks.length < 60) pushClick(vm, { object: s, method: "onPreferenceTreeClick", args: s.cls && vm.methodNamed(s.cls, "onPreferenceTreeClick", 2) ? [made, made] : [made] }); } };
  const lookUp = (s, a, vm) => { const key = show(vm, a[0]); if (!known(vm).has(key)) { const made = preference(key); made.prefKey = key; known(vm).set(key, made); } return known(vm).get(key); };
  const screens = [A("preference/PreferenceActivity"), A("preference/PreferenceFragment"), X("preference/PreferenceFragmentCompat"), X("preference/PreferenceFragment"), "Landroid/support/v7/preference/PreferenceFragmentCompat;"];
  define(H, screens, { addPreferencesFromResource: load, setPreferencesFromResource: load, findPreference: lookUp, getPreferenceScreen: (s, a, vm) => (vm.world.prefScreen ??= preference("")), getPreferenceManager: () => new JObject(X("preference/PreferenceManager")), setPreferenceScreen: () => {} });
  const onPref = (method, value) => (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method, args: value ? [s, value(s)] : [s] }); };
  const saved = (s, a, vm) => vm.world.prefs("default").n;
  KINDS.set("preference", new Map(Object.entries({
    getKey: (s) => s.n.key, getTitle: (s) => s.n.title, getSummary: () => "", setOnPreferenceClickListener: onPref("onPreferenceClick"), setOnPreferenceChangeListener: onPref("onPreferenceChange", (s) => (/Switch|CheckBox/.test(s.n.name) ? box("Z", 1) : TYPED)), findPreference: lookUp, isChecked: (s, a, vm) => Boolean(saved(s, a, vm).get(s.n.key)), setChecked: (s, a, vm) => { saved(s, a, vm).set(s.n.key, a[0]); }, getValue: (s, a, vm) => saved(s, a, vm).get(s.n.key) ?? null, getText: (s, a, vm) => saved(s, a, vm).get(s.n.key) ?? null, getEntry: () => null, setValue: (s, a, vm) => { saved(s, a, vm).set(s.n.key, a[0]); }, setText: (s, a, vm) => { saved(s, a, vm).set(s.n.key, a[0]); }, getContext: (s, a, vm) => vm.world.activity ?? vm.world.app, getPreferenceCount: () => 0, getPreference: () => null, addPreference: () => true, removePreference: () => true, getSharedPreferences: (s, a, vm) => vm.world.prefs("default"), isEnabled: () => true, isVisible: () => true,
  })));
  define(H, [A("preference/Preference"), X("preference/Preference")], { getKey: (s) => s.prefKey ?? "", getContext: (s, a, vm) => vm.world.activity ?? vm.world.app });

  const COLOR = 0xff336699 | 0;
  const valued = (s, a, vm) => { const value = a.find((v) => v?.type === A("util/TypedValue")), id = a.find((v) => typeof v === "number"); if (value && /easing/i.test(vm.world.table?.nameOf(id >>> 0)?.name ?? "")) { value.set("type", 3); value.set("string", "cubic-bezier(0.2, 0, 0, 1)"); value.set("data", 0); value.set("resourceId", 0); } else if (value) { value.set("type", 28); value.set("data", COLOR); value.set("resourceId", 0); } return true; };
  define(H, A("content/res/Resources$Theme"), { resolveAttribute: valued, applyStyle: () => {}, setTo: () => {}, rebase: () => {} });
  define(H, A("util/TypedValue"), { "<init>": () => {}, applyDimension: (s, a) => Number(a[1]) * (a[0] === 1 || a[0] === 2 ? 2.75 : 1), complexToDimensionPixelSize: () => 24, complexToDimension: () => 24 });

  define(H, COMPOSER, {});
  const at = (s) => s.n;
  KINDS.set("composer", new Map(Object.entries({
    startRestartGroup: (s, a) => { at(s).enter(a[0]); return s; }, endRestartGroup: (s) => { at(s).leave(); return null; }, startReplaceGroup: (s, a) => { at(s).enter(a[0]); }, endReplaceGroup: (s) => { at(s).leave(); }, startReplaceableGroup: (s, a) => { at(s).enter(a[0]); }, endReplaceableGroup: (s) => { at(s).leave(); }, startMovableGroup: (s, a) => { at(s).enter(a[0]); }, endMovableGroup: (s) => { at(s).leave(); },
    getSkipping: () => false, shouldExecute: () => true, getInserting: () => false, getDefaultsInvalid: () => false, changed: () => false, changedInstance: () => false, skipToGroupEnd: () => {}, skipCurrentGroup: () => {},
    rememberedValue: (s) => { const slots = at(s).slots, key = at(s).next(); return slots.has(key) ? slots.get(key) : emptyMark; }, updateRememberedValue: (s, a) => { at(s).slots.set(at(s).at, a[0]); },
    consume: (s, a, vm) => localValue(vm, a[0]), getApplier: () => new JObject(X("compose/runtime/Applier")), sourceInformation: () => {}, getCurrentCompositeKeyHash: () => 0,
  })));
  define(H, [`${COMPOSER.slice(0, -1)}$Companion;`], { getEmpty: () => emptyMark });
  define(H, X("compose/runtime/internal/ComposableLambdaKt"), { composableLambda: (s, a) => a.at(-1), composableLambdaInstance: (s, a) => a.at(-1), rememberComposableLambda: (s, a) => a.find((v) => v?.cls) ?? null });
  const places = Object.fromEntries(["Context", "LifecycleOwner", "View", "Configuration", "ClipboardManager", "UriHandler", "Density"].map((name) => [`getLocal${name}`, () => make(X("compose/runtime/ProvidableCompositionLocal"), "uilocal", name)]));
  define(H, [X("compose/ui/platform/AndroidCompositionLocals_androidKt"), X("compose/ui/platform/CompositionLocalsKt"), X("lifecycle/compose/LocalLifecycleOwnerKt")], places);
  KINDS.set("uilocal", new Map(Object.entries({ getCurrent: (s, a, vm) => localValue(vm, s), provides: (s) => s })));
  KINDS.set("partscope", new Map(Object.entries({ animateItem: () => modifier(), align: () => modifier(), weight: () => modifier(), matchParentSize: () => modifier(), weight$default: () => modifier() })));
  const modifier = () => new JObject(X("compose/ui/Modifier"));
  define(H, X("compose/ui/Modifier"), { then: same });
  const rows = (s, a, vm) => { const block = a.findLast((v) => v?.cls && [3, 4, 5].some((n) => vm.methodNamed(v.cls, "invoke", n))); const count = Math.min(ROWS, typeof a[0] === "number" ? a[0] : 1); for (let i = 0; block && s.n && i < count; i++) { const place = vm.methodNamed(block.cls, "invoke", 4); vm.guard(() => vm.invoke(block, "invoke", [scopeFor(X("compose/foundation/layout/ColumnScope")), ...(place ? [box("I", i)] : []), s.n, box("I", 0)])); } };
  KINDS.set("lazyscope", new Map(Object.entries({ item: rows, item$default: rows, items: rows, items$default: rows, stickyHeader: rows })));
  const start = (vm, block) => { const scope = vm.world.scopeObject(vm), maker = vm.find("Lkotlinx/coroutines/BuildersKt;"), launch = maker && [...maker.methods.values()].find((m) => m.name === "launch$default" && m.offset); if (launch && scope) vm.guard(() => vm.call(launch, null, [scope, null, null, block, 3, null])); };
  const effect = (s, a, vm) => { const block = a.findLast((v) => v?.cls && vm.methodNamed(v.cls, "invoke", 2)); if (block && once(vm, a, block)) start(vm, block); };
  const once = (vm, a, block) => { const painter = a.find((v) => v?.kind === "composer")?.n; if (!painter) return true; const key = `effect${painter.path.join("/")}:${block.type}`; if (painter.slots.has(key)) return false; painter.slots.set(key, true); return true; };
  define(H, X("compose/runtime/EffectsKt"), {
    LaunchedEffect: effect, DisposableEffect: (s, a, vm) => { const block = a.findLast((v) => v?.cls && vm.methodNamed(v.cls, "invoke", 1)); if (block && once(vm, a, block)) vm.guard(() => vm.invoke(block, "invoke", [new JObject(X("compose/runtime/DisposableEffectScope"))])); },
    SideEffect: (s, a, vm) => { const block = a.find((v) => v?.cls); if (block) vm.guard(() => vm.invoke(block, "invoke", [])); }, createCompositionCoroutineScope: (s, a, vm) => vm.world.scopeObject(vm), rememberCoroutineScope: (s, a, vm) => vm.world.scopeObject(vm),
  });
  const watch = (s, a, vm) => { const flow = a[0]; const value = flow?.cls && vm.methodNamed(flow.cls, "getValue", 0) ? vm.guard(() => vm.invoke(flow, "getValue", [])) : a[1] ?? null; return make(X("compose/runtime/State"), "state", value); };
  define(H, [X("compose/runtime/SnapshotStateKt"), X("lifecycle/compose/FlowExtKt")], { collectAsState: watch, collectAsStateWithLifecycle: watch, rememberUpdatedState: (s, a) => make(X("compose/runtime/State"), "state", a[0]), derivedStateOf: (s, a, vm) => make(X("compose/runtime/State"), "state", vm.guard(() => vm.invoke(a.findLast((v) => v?.cls), "invoke", []))) });
  define(H, X("compose/runtime/saveable/RememberSaveableKt"), { rememberSaveable: (s, a, vm) => { const painter = a.find((v) => v?.kind === "composer")?.n, key = painter?.next(); if (key && painter.slots.has(key)) return painter.slots.get(key); const block = a.findLast((v) => v?.cls && vm.methodNamed(v.cls, "invoke", 0)); const value = block ? vm.guard(() => vm.invoke(block, "invoke", [])) : null; if (key) painter.slots.set(key, value); return value; } });
  define(H, [X("lifecycle/viewmodel/compose/ViewModelKt"), X("hilt/navigation/compose/HiltViewModelKt")], { viewModel: (s, a, vm) => makeModel(vm, a.map((v) => classOf(vm, v)).find(Boolean), a.find((v) => v?.cls && [...parentsOf(v.cls)].some((c) => [...c.methods.values()].some((m) => m.name === "create")))) });
  define(H, X("activity/compose/ActivityResultRegistryKt"), { rememberLauncherForActivityResult: (s, a) => make("Landroidx/activity/result/ActivityResultLauncher;", "launcher", { contract: a[0], callback: a[1] }) });
  define(H, X("compose/ui/platform/ComposeView"), { setContent: (s, a, vm) => paint(vm, a[0]) });
}

function localValue(vm, local) {
  const { world } = vm, name = local?.kind === "uilocal" ? local.n : "";
  if (name === "Context") return world.activity ?? world.app;
  if (name === "LifecycleOwner") return world.activity;
  if (name === "View") return make(A("view/View"), "", null);
  if (name === "Configuration") return new JObject(A("content/res/Configuration"));
  return name === "" ? null : new JObject(X(`compose/ui/platform/${name}`));
}

const inside = (view) => { for (let v = view, i = 0; v && i < 60; v = v.parentView, i++) if (v.inWindow) return true; return false; };
export const isAttached = (view) => !view.cls || inside(view);
const LAID_OUT = /^Landroidx\/(?!compose\/)|^Lcom\/google\/android\/material\//;
export function attachView(vm, view, depth = 0) {
  if (!(view instanceof JObject) || depth > 40 || !inside(view)) return;
  if (view.cls && !view.wasAttached && !LAID_OUT.test(view.cls.name) && (vm.world.attached = (vm.world.attached ?? 0) + 1) <= 40) {
    view.wasAttached = true;
    const has = (name, count) => vm.methodNamed(view.cls, name, count), step = (name, args = []) => { if (has(name, args.length)) vm.post(() => runOn(vm, view, name, args)); };
    step("onAttachedToWindow");
    step("onMeasure", [0x40000000 | 1080, 0x40000000 | 2400]);
    step("onSizeChanged", [1080, 2400, 0, 0]);
    step("onLayout", [1, 0, 0, 1080, 2400]);
  }
  for (const child of view.children ?? []) attachView(vm, child, depth + 1);
}
function runOn(vm, object, name, args) { const method = vm.methodNamed(object.cls, name, args.length), target = method && (vm.findVirtual(object.cls, method.key) ?? method); if (target?.offset) vm.guard(() => vm.onMain(target, object, args, () => {})); }

export function shippedParent(vm, type) {
  const base = baseOf(type);
  if (base !== "Ljava/lang/Object;" || !/^L(?:androidx|android\/support|com\/google)\//.test(type)) return base;
  const source = vm.sources.get(type);
  return source ? source.dex.classInfo(source.index).parent ?? base : base;
}
