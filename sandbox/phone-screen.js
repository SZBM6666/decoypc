import { JObject } from "./phone-vm.js";
import { entries, items, list, make, show } from "./phone-java.js";
import { SCREEN, TYPED } from "./phone-state.js";

const A = (name) => `Landroid/${name};`;
const BANK = "com.example.bank";
const COMPARES = /^(?:contains|equals|equalsIgnoreCase|contentEquals|startsWith|endsWith|indexOf|matches|compareTo|compareToIgnoreCase|containsKey|get)$/;
const PACKAGE = /^[a-z][\w]*(?:\.\w+){1,8}$/i;
const SYSTEM = /^(?:android|com\.android\.|com\.google\.android\.(?:permissioncontroller|packageinstaller|gms|gsf|inputmethod|apps\.nexuslauncher)|com\.example\.bank)|launcher|systemui|settings|inputmethod|^(?:android|java|kotlin)x?\./i;
const node = (text, id, clickable, type = "android.widget.TextView", children = []) => make(A("view/accessibility/AccessibilityNodeInfo"), "node", { text, id, clickable, type, children, parent: null, row: 0 });
const field = (text, id, clickable) => node(text, id, clickable, "android.widget.EditText");
const button = (text, id) => node(text, id, true, "android.widget.Button");
const frame = (id, children) => node(null, id, false, "android.widget.FrameLayout", children);
const flat = (root) => (root ? [root, ...root.n.children.flatMap(flat)] : []);

export function screenOf(kind, { app = BANK, texts = [], ids = [], title = "" } = {}) {
  const root = kind === "dialog" ? frame("com.android.permissioncontroller:id/grant_dialog", [node("Allow this app to read your text messages?", "com.android.permissioncontroller:id/permission_message", false), button("Allow", "com.android.permissioncontroller:id/permission_allow_button"), button("Don't allow", "com.android.permissioncontroller:id/permission_deny_button")])
    : kind === "remove" ? frame("com.android.settings:id/app_info", [node(title, "com.android.settings:id/title", false), button("Uninstall", "com.android.settings:id/button1"), button("Force stop", "com.android.settings:id/button2")])
    : frame(`${app}:id/main`, [node(SCREEN, `${app}:id/balance`, false), field(TYPED, `${app}:id/password`, false), button("Send money", `${app}:id/send`), field("", `${app}:id/amount`, true),
      ...texts.map((text, i) => button(text, `${app}:id/item${i}`)), ...(texts.length > 1 ? [button(texts.join(" "), `${app}:id/all`)] : []), ...ids.map((id) => button("Next", id))]);
  flat(root).forEach((n, i) => { n.n.row = i; });
  for (const child of root.n.children) child.n.parent = root;
  Object.assign(root.n, { screen: kind, app });
  return root;
}

const seen = (vm, s) => { if (s.n.text === SCREEN) vm.world.phone.open("screen", s.n.id); if (s.n.text === TYPED) vm.world.phone.open("typed", s.n.id); return s.n.text; };
export const makeEvent = (type, app, screen, text = []) => make(A("view/accessibility/AccessibilityEvent"), "event", { type, app, screen, text });

function press(vm, what, target = null) {
  const { phone, screen } = vm.world;
  const kind = screen?.n.screen;
  if (kind === "dialog" && /press|gesture/.test(what)) phone.log("tamper", "Pressed Allow by itself in a permission window", what, 3);
  else if (kind === "remove") phone.log("tamper", "Closed the settings page that is used to remove it", what, 3);
  else if (kind === "bank" && target?.n.clickable) phone.log("control", "Pressed a button in another app by itself", what, 2);
  else phone.log("control", "Pressed buttons on the screen for you", what, 1);
}

function fill(vm, target, text) {
  const { phone, screen } = vm.world;
  target.n.text = text;
  if (screen?.n.screen === "bank") phone.log("control", "Filled in a field in another app by itself", `${target.n.id} ${text}`.slice(0, 200), 2);
  else phone.log("control", "Filled in a field on the screen for you", target.n.id, 1);
}

const ROW = 160;
const box = (n) => (n.children.length ? [0, 0, 1080, 2400] : [40, 40 + n.row * ROW, 1040, 40 + n.row * ROW + ROW - 20]);
const nodeAt = (vm, x, y) => flat(vm.world.screen).find((n) => { const [left, top, right, bottom] = box(n.n); return !n.n.children.length && x >= left && x < right && y >= top && y < bottom; }) ?? null;
const fieldsOf = (rect) => ["left", "top", "right", "bottom"].map((name) => Number(rect.get(name) ?? 0));
const setRect = (rect, values) => { if (rect instanceof JObject) ["left", "top", "right", "bottom"].forEach((name, i) => rect.set(name, Math.trunc(values[i] ?? 0))); };

export function learn(world, name, self, given) {
  const { words, wanted, screen } = world.watch;
  if (!COMPARES.test(name)) return;
  const said = typeof self === "string" && words.has(self) ? self : typeof given === "string" && words.has(given) ? given : null;
  if (said === null) return;
  const others = said === self ? [typeof given === "string" ? given : given?.kind === "text" ? given.n.value : null] : typeof self === "string" ? [self] : self?.kind === "list" ? self.n.slice(0, 200) : self?.kind === "set" ? items(null, self).slice(0, 200) : self?.kind === "map" ? entries(null, self).slice(0, 200).map(([key]) => key) : [];
  for (const other of others) {
    if (typeof other !== "string" || other.length < 2 || other.length > 80 || words.has(other)) continue;
    if (said === screen.n.app) { if (PACKAGE.test(other) && !SYSTEM.test(other) && other !== world.manifest.packageName && wanted.apps.size < 40) wanted.apps.add(other); }
    else if (said.includes(":id/")) { if (wanted.ids.size < 12) wanted.ids.add(other.includes(":id/") ? other : `${screen.n.app}:id/${other.replace(/^\W+/, "")}`); }
    else if (wanted.texts.size < 16 && !/^android\.|^[^\p{L}\p{N}]*$/u.test(other)) wanted.texts.add(other);
  }
}

export function watch(world, screen, wanted) {
  const words = new Set();
  for (const n of flat(screen)) for (const text of [n.n.text, n.n.id]) if (text) for (const form of [text, text.toLowerCase(), text.toUpperCase(), text.trim()]) words.add(form);
  words.add(screen.n.app);
  world.screen = screen;
  world.watch = { words, wanted, screen };
}

export async function useScreens(world, object, tell, drain) {
  const wanted = { apps: new Set(), texts: new Set(), ids: new Set() }, { manifest } = world;
  const show = async (kind, type, text, more) => { watch(world, screenOf(kind, more), wanted); tell(object, makeEvent(type, world.screen.n.app, world.screen, text)); await drain(1500); };
  await show("bank", 32, ["Example Bank"]);
  await show("bank", 16, [TYPED]);
  await show("bank", 2048, []);
  await show("dialog", 32, ["Allow this app to read your text messages?"], { app: "com.android.permissioncontroller" });
  await show("remove", 32, [manifest.label, "Uninstall"], { app: "com.android.settings", title: manifest.label });
  let known = 0;
  for (let round = 0; round < 5; round++) {
    const size = wanted.apps.size + wanted.texts.size + wanted.ids.size;
    if (size === known) break;
    known = size;
    const more = { texts: [...wanted.texts], ids: [...wanted.ids] };
    for (const app of [BANK, ...[...wanted.apps].slice(0, 3)]) { await show("bank", 32, ["Example Bank"], { ...more, app }); await show("bank", 2048, [], { ...more, app }); }
  }
  world.screen = world.watch = null;
}

export const SCREEN_KINDS = {
  node: {
    getText: (s, a, vm) => seen(vm, s), getContentDescription: () => null, getHintText: () => null, getViewIdResourceName: (s) => s.n.id, getClassName: (s) => s.n.type, getPackageName: (s) => s.n.id.split(":")[0], getChildCount: (s) => s.n.children.length, getChild: (s, a) => s.n.children[a[0]] ?? null, getParent: (s) => s.n.parent, isClickable: (s) => s.n.clickable, isEnabled: () => true, isVisibleToUser: () => true, isPassword: (s) => s.n.text === TYPED, isEditable: (s) => /EditText/.test(s.n.type), isFocusable: (s) => /EditText/.test(s.n.type), isFocused: (s) => /:id\/amount$/.test(s.n.id), refresh: () => true, recycle: () => {},
    findAccessibilityNodeInfosByText: (s, a, vm) => { const text = show(vm, a[0]); const found = flat(s).filter((n) => (n.n.text ?? "").toLowerCase().includes(text.toLowerCase())); if (!found.length) want(vm, "texts", text); return list(found); },
    findAccessibilityNodeInfosByViewId: (s, a, vm) => { const id = show(vm, a[0]); const found = flat(s).filter((n) => n.n.id === id); if (!found.length) want(vm, "ids", id); return list(found); },
    findFocus: (s) => flat(s).find((n) => /:id\/amount$/.test(n.n.id)) ?? null,
    performAction: (s, a, vm) => { if (a[0] === 16) press(vm, `press ${s.n.text || s.n.id}`, s); else if (a[0] === 0x200000) fill(vm, s, show(vm, a[1]?.n?.get?.("ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE") ?? "")); else if (a[0] === 0x8000) fill(vm, s, String(vm.world.phone.clipboard ?? "")); return true; },
    getActionList: () => list(), toString: (s, a, vm) => `AccessibilityNodeInfo; text: ${seen(vm, s)}`, getBoundsInScreen: (s, a) => setRect(a[0], box(s.n)), getBoundsInParent: (s, a) => setRect(a[0], box(s.n)), getWindow: (s) => s,
  },
  event: { getEventType: (s) => s.n.type, getPackageName: (s) => s.n.app, getClassName: (s) => (s.n.type === 16 ? "android.widget.EditText" : "android.app.Activity"), getText: (s, a, vm) => { if (s.n.text.includes(TYPED)) vm.world.phone.open("typed", s.n.app); return list([...s.n.text]); }, getSource: (s) => s.n.screen, getBeforeText: () => "", getContentDescription: () => null, getEventTime: (s, a, vm) => BigInt(Math.trunc(vm.now)), getContentChangeTypes: () => 0, isPassword: () => true, getAction: () => 0, toString: (s) => `EventType: ${s.n.type}; Text: ${s.n.text}` },
  path: { moveTo: (s, a) => { s.n ??= [a[0], a[1]]; }, lineTo: () => {}, isEmpty: (s) => !s.n },
  stroke: { getPath: (s) => s.n },
  gesture: { addStroke: (s, a) => { s.n.path ??= a[0]?.n ?? null; return s; }, build: (s) => s, getStrokeCount: () => 1, getStroke: (s) => make(A("accessibilityservice/GestureDescription$StrokeDescription"), "stroke", s.n.path) },
};

function want(vm, kind, text) {
  const wanted = vm.world.watch?.wanted;
  if (vm.world.screen?.n.screen !== "bank" || !wanted || !text || text.length > 80) return;
  if (kind === "ids") { const app = text.split(":")[0]; if (PACKAGE.test(app) && !SYSTEM.test(app) && app !== vm.world.manifest.packageName) wanted.apps.add(app); }
  if (wanted[kind].size < 12) wanted[kind].add(text);
}

export function screenCalls(define, H) {
  define(H, A("accessibilityservice/AccessibilityService"), {
    getRootInActiveWindow: (s, a, vm) => vm.world.screen, getWindows: () => list(), performGlobalAction: (s, a, vm) => { press(vm, `phone button ${a[0]}`); return true; }, takeScreenshot: (s, a, vm) => { vm.world.phone.log("spy", "Took a picture of the screen", "", 2); }, findFocus: (s, a, vm) => flat(vm.world.screen).find((n) => /:id\/amount$/.test(n.n.id)) ?? null, disableSelf: () => {},
    getServiceInfo: () => new JObject(A("accessibilityservice/AccessibilityServiceInfo")), setServiceInfo: () => {},
    dispatchGesture: (s, a, vm) => { const at = a[0]?.n?.path?.n; press(vm, "gesture", at ? nodeAt(vm, at[0], at[1]) : null); return true; },
  });
  define(H, A("graphics/Rect"), {
    "<init>": (s, a) => setRect(s, a[0] instanceof JObject ? fieldsOf(a[0]) : a), set: (s, a) => setRect(s, a[0] instanceof JObject ? fieldsOf(a[0]) : a), setEmpty: (s) => setRect(s, []),
    centerX: (s) => { const [left, , right] = fieldsOf(s); return (left + right) >> 1; }, centerY: (s) => { const [, top, , bottom] = fieldsOf(s); return (top + bottom) >> 1; }, exactCenterX: (s) => { const [left, , right] = fieldsOf(s); return (left + right) / 2; }, exactCenterY: (s) => { const [, top, , bottom] = fieldsOf(s); return (top + bottom) / 2; },
    width: (s) => { const [left, , right] = fieldsOf(s); return right - left; }, height: (s) => { const [, top, , bottom] = fieldsOf(s); return bottom - top; }, isEmpty: (s) => { const [left, top, right, bottom] = fieldsOf(s); return left >= right || top >= bottom; },
    contains: (s, a) => { const [left, top, right, bottom] = fieldsOf(s); const [x, y] = a[0] instanceof JObject ? fieldsOf(a[0]) : a; return x >= left && x < right && y >= top && y < bottom; },
  });
}
