import { liveReply, waitsFor } from "./phone-live.js";
import { parseXml } from "../core/formats/android-resources.js";
import { baseOf, JArray, JObject } from "./phone-vm.js";
import { binary, box, concat, decode, define, encode, format, init, inputStream, items, iterate, KINDS, list, make, newMap, newSet, outputStream, pick, readAll, setInput, show, texts, typeFrom, unsigned } from "./phone-java.js";
import { pullEvents } from "./java-web.js";
import { attachView, isAttached, partCalls } from "./phone-parts.js";
import { blobOf, DATABASE_KINDS, databaseCalls } from "./phone-sqlite.js";
import { answerCalls, choice } from "./phone-answers.js";
import { goAndReturn, systemCalls } from "./phone-system.js";
import { workCalls } from "./phone-work.js";
import { pageCalls } from "./phone-page.js";
import { SCREEN_KINDS, screenCalls } from "./phone-screen.js";
import { ACCOUNT, CALLS, CAMERA, CONTACTS, NEW_TEXT, NEW_TEXT_PLACE, NOTE, NUMBER, PICKED, RECORDING, REPLY, SCREEN, STORAGE, TEXTS, TYPED, TYPED_IN } from "./phone-state.js";

const A = (name) => `Landroid/${name};`;
const J = (name) => `Ljava/${name};`;
const dots = (type) => type.slice(1, -1).replaceAll("/", ".");
const nameOf = (value) => (value?.kind === "component" ? value.n.name : value?.kind === "class" ? dots(value.n) : "");
const plain = (vm, value) => (value === null || value === undefined ? "" : show(vm, value));
const wait = (vm, run, delay = 0) => vm.post(run, delay);

export const makeIntent = (action = null, extras = [], data = null) => make(A("content/Intent"), "intent", { action, data, type: null, component: null, pkg: null, extras: new Map(extras), flags: 0, categories: new Set() });
export const makeUri = (text) => make(A("net/Uri"), "uri", String(text));
const makeBundle = (map = new Map()) => make(A("os/Bundle"), "bundle", map);
const component = (name, pkg) => make(A("content/ComponentName"), "component", { name, pkg });
export const cursor = (rows, columns) => make(A("database/Cursor"), "cursor", { rows, columns: columns ?? Object.keys(rows[0] ?? { _id: "" }), at: -1 });
const cell = (s, i) => { const row = s.n.rows[s.n.at]; const name = s.n.columns[i]; return row && name !== undefined ? (row instanceof Map ? row : new Map(Object.entries(row))).get(name) ?? null : null; };
const written = (value) => (value === null ? null : value instanceof Uint8Array ? decode(value) : String(value));
const smsMessage = (text) => make(A("telephony/SmsMessage"), "sms", text);
const pdu = (text) => encode(JSON.stringify(text));

const SERVICES = new Map(Object.entries({
  accessibility: "view/accessibility/AccessibilityManager", notification: "app/NotificationManager", phone: "telephony/TelephonyManager", telephony_subscription_service: "telephony/SubscriptionManager", connectivity: "net/ConnectivityManager", wifi: "net/wifi/WifiManager", activity: "app/ActivityManager", alarm: "app/AlarmManager", device_policy: "app/admin/DevicePolicyManager",
  window: "view/WindowManager", layout_inflater: "view/LayoutInflater", power: "os/PowerManager", keyguard: "app/KeyguardManager", clipboard: "content/ClipboardManager", location: "location/LocationManager", account: "accounts/AccountManager", audio: "media/AudioManager", vibrator: "os/Vibrator", input_method: "view/inputmethod/InputMethodManager", usagestats: "app/usage/UsageStatsManager",
  jobscheduler: "app/job/JobScheduler", download: "app/DownloadManager", sensor: "hardware/SensorManager", storage: "os/storage/StorageManager", user: "os/UserManager", appops: "app/AppOpsManager", role: "app/role/RoleManager", bluetooth: "bluetooth/BluetoothManager", camera: "hardware/camera2/CameraManager", display: "hardware/display/DisplayManager", shortcut: "content/pm/ShortcutManager", uimode: "app/UiModeManager",
  media_projection: "media/projection/MediaProjectionManager", batterymanager: "os/BatteryManager", launcherapps: "content/pm/LauncherApps", telecom: "telecom/TelecomManager", biometric: "hardware/biometrics/BiometricManager", locale: "app/LocaleManager", sms: "telephony/SmsManager",
}));
const services = new Map();
const service = (name) => { const type = A(SERVICES.get(name) ?? "app/SystemService"); return make(type, "", null); };

const ASKS = [
  [/ACCESSIBILITY_SETTINGS/, "accessibility", "Asked you to switch on accessibility, which lets it see and press everything", 2],
  [/NOTIFICATION_LISTENER_(?:DETAIL_)?SETTINGS/, "notifications", "Asked to read your notifications", 1], [/MANAGE_OVERLAY_PERMISSION/, "overlay", "Asked to draw over other apps", 1],
  [/MANAGE_UNKNOWN_APP_SOURCES/, "sources", "Asked for permission to install other apps", 1], [/ADD_DEVICE_ADMIN/, "admin", "Asked to become a device admin, which makes it hard to remove", 2],
  [/IGNORE_BATTERY_OPTIMIZATION/, "battery", "Asked to always run in the background", 1], [/CHANGE_DEFAULT|ROLE_SMS/, "default-sms", "Asked to become the app for text messages", 1],
  [/action\.(?:DELETE|UNINSTALL_PACKAGE)$/, "uninstall", "Asked to remove an app", 1], [/action\.CALL$/, "call", "Started a phone call", 2], [/USAGE_ACCESS_SETTINGS/, "usage", "Asked to see which apps you use", 1], [/VPN|vpndialogs/, "vpn", "Asked to route your internet traffic", 1],
];

export function startIntent(vm, intent, kind) {
  const { world } = vm;
  if (intent?.kind === "chooser") return;
  if (intent?.kind !== "intent") return;
  const { action, data, type, component: target } = intent.n;
  const name = nameOf(target) || (kind === "activity" ? world.activityFor(intent) : "");
  if (name) return world.start(kind, name, intent);
  const address = plain(vm, data);
  if (type === "application/vnd.android.package-archive" || /INSTALL_PACKAGE/.test(action ?? "") || /\.apk$/i.test(address)) return install(vm, world.contentOf(address), address);
  if (kind === "activity" && world.activity) goAndReturn(vm, world.activity);
  for (const [pattern, id, title, severity] of ASKS) if (pattern.test(action ?? "")) { world.phone.asked.add(id); world.phone.log("ask", title, action, severity); return; }
  if (/^https?:/i.test(address)) world.phone.log("network", "Opened a web page in your browser", address, 0);
  else if (action) world.phone.log("open", "Opened a different app or a settings page", `${action} ${address}`.trim(), 0);
}

function install(vm, bytes, where) {
  const { phone } = vm.world;
  const fetched = where && [...phone.fetched].some((path) => where.endsWith(path.split("/").pop())) || bytes && binary(bytes.subarray(0, 4000)).includes(REPLY);
  if (fetched) phone.log("remote-code", "Downloaded an app and asked you to install it", where, 3);
  else if (bytes?.length > 200) phone.log("install", "Tried to install another app that was hidden inside it", where, 2);
  else phone.log("install", /^https?:/i.test(where) ? "Opened the download address of another app" : "Asked you to install another app", where, 1);
}

const RESPONSE = `{"ok":true,"status":"ok","success":true,"result":[],"data":[],"message":"${REPLY}"}`;
export function fetchReply(vm, method, url, body) {
  vm.world.phone.send(url, body);
  return encode(liveReply(vm.world, method, String(url)) ?? RESPONSE);
}
const partsOf = (url) => { const m = String(url).match(/^([a-z][\w+.-]*):\/\/(?:([^/@?#]*)@)?(\[[^\]]*\]|[^/:?#]*)(?::(\d+))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i) ?? String(url).match(/^([a-z][\w+.-]*):()()()([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i); return { scheme: m?.[1] ?? null, user: m?.[2] || null, host: m?.[3] || null, port: m?.[4] ? Number(m[4]) : -1, path: m ? m[5] ?? "" : String(url), query: m?.[6] ?? null, fragment: m?.[7] ?? null }; };
const finish = (vm, s) => { if (!s.n.reply) s.n.reply = vm.world.fetch(vm, s.n.method, s.n.url, concat(s.n.body)); return s.n.reply; };
const answered = (vm, s, use) => {
  const time = s.n.reply ? 0 : waitsFor(vm.world, s.n.method, String(s.n.url));
  return time ? vm.wait(() => false, time, () => use(finish(vm, s))) : use(finish(vm, s));
};
const safeDecode = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

const permissionHeld = (vm, name) => { const short = String(name).replace("android.permission.", ""); return vm.world.manifest.permissions.has(short); };
const need = (vm, ...names) => { if (!names.some((name) => vm.world.manifest.permissions.has(name))) throw vm.error(J("lang/SecurityException"), `Permission Denial: requires ${names[0]}`); };

function query(vm, uri, projection) {
  const address = plain(vm, uri), { phone } = vm.world;
  const columns = projection instanceof JArray ? items(vm, projection).map((v) => plain(vm, v)) : null;
  if (/^content:\/\/(?:sms|mms-sms)/.test(address)) { need(vm, "READ_SMS"); const rows = /sent|draft|outbox/.test(address) ? [] : TEXTS; if (rows.length) phone.open("sms", address); return cursor(rows, columns ?? Object.keys(TEXTS[0])); }
  if (/^content:\/\/(?:com\.android\.contacts|contacts)/.test(address)) {
    need(vm, "READ_CONTACTS"); phone.open("contacts", address);
    return cursor((address === PICKED ? CONTACTS.slice(0, 1) : CONTACTS).map((c) => ({ _id: c.id, contact_id: c.id, raw_contact_id: c.id, lookup: c.id, display_name: c.name, data1: c.number, data4: c.number, data2: "2", number: c.number, mimetype: "vnd.android.cursor.item/phone_v2", has_phone_number: "1", starred: "0", photo_uri: null })), columns);
  }
  if (/^content:\/\/call_log/.test(address)) { need(vm, "READ_CALL_LOG"); phone.open("calls", address); return cursor(CALLS, columns); }
  if (/^content:\/\/media/.test(address)) return cursor(/images|files/.test(address) && vm.world.seesFiles() ? ["DCIM/Camera/IMG_20251220_101500.jpg", "Pictures/family.jpg"].map((name, i) => ({ _id: String(i + 1), _data: `${STORAGE}/${name}`, _display_name: name.split("/").pop(), mime_type: "image/jpeg", _size: String(vm.world.phone.photo.length), date_added: "1766500000", date_modified: "1766500000", datetaken: "1766500000000", bucket_display_name: "Camera", bucket_id: "1", width: "4000", height: "3000", orientation: "0", relative_path: "DCIM/Camera/", media_type: "1" })) : [], columns);
  return cursor([], columns ?? ["_id"]);
}

const RESOURCES = { density: 2.75, densityDpi: 440, widthPixels: 1080, heightPixels: 2400, scaledDensity: 2.75, xdpi: 420, ydpi: 420 };
export function instanceField(vm, object, ref) {
  const { world } = vm;
  const known = new Map(Object.entries({
    packageName: world.manifest.packageName, sourceDir: world.apkPath, publicSourceDir: world.apkPath, dataDir: world.phone.home, nativeLibraryDir: "/data/app/lib/arm64", processName: world.manifest.packageName, versionName: world.manifest.version?.name || "1.0", versionCode: world.manifest.version?.code || 1, targetSdkVersion: 33, minSdkVersion: 24, uid: 10234, flags: 0, enabled: true, className: world.manifest.application || null, importance: 100, level: 80,
    ...RESOURCES,
  }));
  if (known.has(ref.name) && !/^Landroid\/(?:os\/Message|view\/)/.test(ref.owner)) return known.get(ref.name);
  if (ref.name === "locale" && ref.type === J("util/Locale")) return make(J("util/Locale"), "locale", vm.world.place.locale);
  if (ref.name === "longVersionCode") return BigInt(world.manifest.version?.code || 1);
  if (ref.name === "applicationInfo") return new JObject(A("content/pm/ApplicationInfo"));
  if (ref.name === "metaData") return makeBundle(world.metaData());
  if (ref.name === "signatures") return new JArray("[Landroid/content/pm/Signature;", [new JObject(A("content/pm/Signature"))]);
  if (ref.name === "requestedPermissions") return texts([...world.manifest.permissions].map((p) => `android.permission.${p}`));
  if (ref.name === "extras" && object.kind === "note") return makeBundle(new Map([["android.title", NOTE.title], ["android.text", NOTE.text], ["android.bigText", NOTE.text]]));
  if (ref.name === "itemView") return view(vm);
  if (object.type === A("content/pm/ProviderInfo")) { if (ref.name === "authority") return `${world.manifest.packageName}.provider`; if (ref.name === "exported") return 0; if (ref.name === "grantUriPermissions") return 1; }
  if (/^Ljava\/lang\/String;$/.test(ref.type)) return null;
  return /^[A-Z]$/.test(ref.type) ? 0 : world.fallback(vm, ref.type);
}

const PIXEL = new Map(Object.entries({ MODEL: "Pixel 7", BRAND: "google", MANUFACTURER: "Google", DEVICE: "panther", PRODUCT: "panther", BOARD: "panther", HARDWARE: "panther", FINGERPRINT: "google/panther/panther:14/UQ1A.240205.002/11224170:user/release-keys", ID: "UQ1A.240205.002", DISPLAY: "UQ1A.240205.002", HOST: "abfarm-release", TAGS: "release-keys", TYPE: "user", USER: "android-build", SERIAL: "unknown", BOOTLOADER: "cloudripper-14.1", RADIO: "g5300q", CPU_ABI: "arm64-v8a", CPU_ABI2: "" }));
export function staticField(vm, ref) {
  const { owner, name, type } = ref;
  if (owner === A("os/Build")) {
    if (/^SUPPORTED_(?:64_BIT_)?ABIS$/.test(name)) return texts(["arm64-v8a", "armeabi-v7a", "armeabi"]);
    if (name === "TIME") return 1707000000000n;
    return PIXEL.get(name) ?? null;
  }
  if (owner === A("os/Build$VERSION")) return name === "SDK_INT" ? 34 : name === "SDK" ? "34" : name === "RELEASE" ? "14" : name === "CODENAME" ? "REL" : name === "INCREMENTAL" ? "11224170" : name === "SECURITY_PATCH" ? "2024-02-05" : null;
  if (type === A("net/Uri")) {
    if (/Telephony\$Sms\$Sent/.test(owner)) return makeUri("content://sms/sent");
    if (/Telephony\$Sms(?:\$Inbox)?;/.test(owner)) return makeUri(/Inbox/.test(owner) ? "content://sms/inbox" : "content://sms");
    if (/Telephony/.test(owner)) return makeUri("content://mms-sms");
    if (/ContactsContract/.test(owner)) return makeUri(`content://com.android.contacts/${/Phone/.test(owner) ? "data/phones" : "contacts"}`);
    if (/CallLog/.test(owner)) return makeUri("content://call_log/calls");
    if (/MediaStore/.test(owner)) return makeUri(`content://media/external/${/Images/.test(owner) ? "images" : /Video/.test(owner) ? "video" : /Audio/.test(owner) ? "audio" : "file"}/media`);
    return makeUri(name === "EMPTY" ? "" : "content://settings/system");
  }
  if (/^\[?[A-Z]$/.test(type)) return type[0] === "[" ? vm.newArray(type, 0) : 0;
  if (type === J("lang/String")) return `${dots(owner)}.${name}`;
  if (owner === A("os/AsyncTask")) return make("Ljava/util/concurrent/ThreadPoolExecutor;", "executor", null);
  if (name === "theUnsafe" || name === "THE_ONE") return new JObject("Lsun/misc/Unsafe;");
  if (type === owner) return choice(vm.world, type, name);
  return vm.world.fallback(vm, type);
}

const fileObject = (vm, path) => make(J("io/File"), "file", vm.world.phone.path(path));
const view = (vm, type = A("view/View")) => make(type, "", null);
const WIDGETS = /^(?:EditText|AutoCompleteTextView|TextView|Button|ImageView|ImageButton|CheckBox|RadioButton|RadioGroup|Switch|ToggleButton|LinearLayout|RelativeLayout|FrameLayout|TableLayout|TableRow|GridLayout|ScrollView|HorizontalScrollView|ListView|GridView|ProgressBar|SeekBar|Spinner|VideoView)$/;
const widgetType = (name) => (WIDGETS.test(name) ? A(`widget/${name}`) : name === "WebView" ? A("webkit/WebView") : name === "SurfaceView" ? A("view/SurfaceView") : /(?:Layout|View|Toolbar|Pager)$/.test(name) ? A("view/ViewGroup") : undefined);
const CONSTRUCTORS = ["<init>(Landroid/content/Context;Landroid/util/AttributeSet;)V", "<init>(Landroid/content/Context;Landroid/util/AttributeSet;I)V", "<init>(Landroid/content/Context;)V"];
function buildView(vm, node, settle = () => {}) {
  const words = node?.attributes.get("tag"), keep = (made) => { if (typeof words === "string" && !made.tags?.has("")) (made.tags ??= new Map()).set("", words); settle(made); };
  const type = node?.name.includes(".") ? typeFrom(node.name) : "", cls = type && vm.find(type);
  if (!cls || (vm.world.built = (vm.world.built ?? 0) + 1) > 60) { const made = view(vm, node ? widgetType(node.name.split(".").pop()) : undefined); keep(made); return made; }
  const object = vm.create(type), key = CONSTRUCTORS.find((k) => cls.methods.get(k)?.offset);
  keep(object);
  if (key) vm.guard(() => vm.call(cls.methods.get(key), object, [vm.world.activity ?? vm.world.app, make(A("content/res/XmlResourceParser"), "", { events: [[2, node, 1]], at: 0 }), 0].slice(0, key.split(";").length - 1 + (key.includes(";I)") ? 1 : 0))));
  if (vm.methodNamed(cls, "onFinishInflate", 0)?.offset) mainRun(vm, object, "onFinishInflate");
  if (object.inWindow) attachView(vm, object);
  return object;
}
const decorOf = (vm) => (vm.world.decor ??= Object.assign(view(vm, A("widget/FrameLayout")), { inner: true, inWindow: true }));
const picture = (vm, id) => new JObject(A(/\.xml$/.test(vm.world.resource(id)) ? "graphics/drawable/VectorDrawable" : "graphics/drawable/BitmapDrawable"));
const CONTENT = 0x1020002;
export function viewWithId(vm, id) {
  const { world } = vm;
  if (!world.views.has(id)) {
    const mark = world.marks.get(id), more = mark?.node.name === "include" ? mark.node.attributes.get("layout")?.reference : 0, node = more && showLayout(vm, more | 0) || mark?.node;
    buildView(vm, node, (made) => { if (mark?.label) made.label = mark.label; if (node?.children.length || node?.name === "merge") { made.inner = true; if (made.type === A("view/View")) made.type = A("view/ViewGroup"); } made.viewId = id; made.inWindow = true; world.views.set(id, made); });
  }
  return world.views.get(id);
}
function contentOf(vm, window) {
  const { views } = vm.world;
  if (window.content) return window.content.viewId === CONTENT ? window.content : views.get(CONTENT) ?? window.content;
  window.content = new JObject(A("widget/FrameLayout"));
  Object.assign(window.content, { viewId: CONTENT, inWindow: true });
  views.set(CONTENT, window.content);
  return window.content;
}
function hostedPart(vm, node, place) {
  const { activity, views } = vm.world, method = activity?.cls && vm.methodNamed(activity.cls, "onCreateView", 4), target = method && (vm.findVirtual(activity.cls, method.key) ?? method);
  if (!target?.offset) return false;
  const made = vm.guard(() => vm.call(target, activity, [new JObject(A("widget/FrameLayout")), node.name, activity, make(A("content/res/XmlResourceParser"), "", { events: [[2, node, 1]], at: 0 })]));
  if (!(made instanceof JObject)) return false;
  if (place) { made.viewId = place; made.inWindow = true; views.set(place, made); }
  return true;
}
function showLayout(vm, id) {
  const { world } = vm;
  if (typeof id !== "number") return null;
  const known = world.layouts.get(id);
  if (known !== undefined || world.layouts.size > 120) return known ?? null;
  world.layouts.set(id, null);
  let tree = null;
  try { const data = world.packageFile(world.resource(id)); tree = data && parseXml(data)?.root; } catch (error) { if (error?.reason) throw error; }
  const visit = (node, depth) => {
    for (const child of depth < 60 ? node.children : []) {
      const place = child.attributes.get("id")?.reference, words = child.attributes.get("text"), press = child.attributes.get("onClick"), more = child.attributes.get("layout")?.reference;
      if (place) world.marks.set(place | 0, { node: child, label: typeof words === "string" ? words : words?.reference ? world.resource(words.reference) : "" });
      if (typeof press === "string" && press && world.clicks.length < 60) world.clicks.push({ view: place ? viewWithId(vm, place | 0) : view(vm), object: world.activity, method: press });
      if (more && (child.name === "include" || child.name === "ViewStub")) showLayout(vm, more | 0);
      if (child.name === "fragment" || child.name.endsWith(".FragmentContainerView")) { const name = child.attributes.get("name") ?? child.attributes.get("class"); const type = typeof name === "string" && name ? typeFrom(name) : ""; if (type && vm.find(type) && !hostedPart(vm, child, place | 0)) { const part = vm.guard(() => vm.construct(type)); if (part instanceof JObject) { if (place) (world.placed ??= new Map()).set(place | 0, part); world.showFragment(part, { place: place | 0, attributes: make(A("content/res/XmlResourceParser"), "", { events: [[2, child, 1]], at: 0 }) }); } } }
      visit(child, depth + 1);
    }
  };
  if (tree) visit(tree, 0);
  const top = tree?.children[0] ?? null;
  world.layouts.set(id, top);
  return top;
}
function inflated(vm, id) {
  const top = showLayout(vm, id), place = top?.attributes.get("id")?.reference;
  const root = place ? viewWithId(vm, place | 0) : top && top.name !== "merge" ? buildView(vm, top) : view(vm, A("view/ViewGroup"));
  if (root.type === A("view/View")) return Object.assign(view(vm, A("view/ViewGroup")), { inner: true, viewId: root.viewId });
  root.inner = true;
  return root;
}
const isEntry = (s) => { for (let type = s.cls ? s.cls.base : s.type, n = 0; type && n < 8; type = baseOf(type), n++) if (type === A("widget/EditText")) return true; return false; };
function typedInto(vm, s) {
  const node = vm.world.marks.get(s.viewId)?.node, kind = Number(s.entry ?? node?.attributes.get("inputType") ?? 1) || 1, about = node?.attributes.get("hint");
  const hint = `${typeof about === "string" ? about : about?.reference ? vm.world.resource(about.reference) : ""} ${s.hint ?? ""}`;
  const form = kind & 15, look = kind & 0xff0;
  if (form === 3 || /phone|mobile|\btel/i.test(hint) || form !== 2 && /number/i.test(hint)) return TYPED_IN.number;
  if (form === 2) return "42";
  if (form === 4) return "2025-12-20";
  if (look === 0x20 || look === 0xd0 || /mail/i.test(hint)) return "sample.person@example.com";
  if (look === 0x80 || look === 0x90 || look === 0xe0 || /passw|pin\b/i.test(hint)) return TYPED_IN.secret;
  if (look === 0x10 || /\burl\b|server|address|https?:/i.test(hint)) return TYPED_IN.place;
  return TYPED_IN.words;
}
export const pushClick = (vm, click) => { if (vm.world.clicks.length < 80) vm.world.clicks.push(click); };
export function mainRun(vm, object, name, args = [], done) {
  if (!(object instanceof JObject)) return done?.();
  const method = object.cls && vm.methodNamed(object.cls, name, args.length);
  const target = method && (vm.findVirtual(object.cls, method.key) ?? method);
  if (target?.offset) { if (!vm.guard(() => vm.onMain(target, object, args, () => done?.()))) done?.(); }
  else { vm.guard(() => vm.invoke(object, name, args)); done?.(); }
}
const handlerRun = (vm, handler, object, name, args) => { if (handler.n?.looper?.worker) vm.spawn("worker", object, name, args); else mainRun(vm, object, name, args); };
function deliver(vm, handler, message, delay) {
  message.set("target", handler);
  wait(vm, () => {
    if (message.callback) return handlerRun(vm, handler, message.callback, "run", []);
    if (handler.n?.callback) return handlerRun(vm, handler, handler.n.callback, "handleMessage", [message]);
    return handlerRun(vm, handler, handler, "handleMessage", [message]);
  }, Math.max(0, Number(delay) || 0)).tag = { handler, message };
  return true;
}
const newMessage = (args, handler) => { const m = new JObject(A("os/Message")); const numbers = args.filter((v) => typeof v === "number"); if (handler) m.set("target", handler); ["what", "arg1", "arg2"].forEach((name, i) => m.set(name, numbers[i] ?? 0)); const other = args.find((v, i) => i > 0 && v !== null && typeof v !== "number"); if (other) m.set("obj", other); return m; };

const stored = (wanted, usual) => (s, a, vm) => {
  const value = s.n.get(a[0]);
  if (value === null || value === undefined) return a[1] ?? usual;
  if ((typeof value === "string") !== (wanted === "String") && (typeof value === "string" || typeof value === "number" || typeof value === "bigint")) throw vm.error("Ljava/lang/ClassCastException;", `java.lang.${typeof value === "string" ? "String" : typeof value === "bigint" ? "Long" : "Integer"} cannot be cast to java.lang.${wanted}`);
  return value;
};
const PREFS = {
  getString: stored("String", null), getInt: stored("Integer", 0), getLong: stored("Long", 0n), getBoolean: stored("Boolean", false), getFloat: stored("Float", 0), getStringSet: (s, a) => s.n.get(a[0]) ?? a[1], contains: (s, a) => s.n.has(a[0]), getAll: (s) => newMap([...s.n].map(([k, v]) => [k, typeof v === "number" ? box("I", v) : typeof v === "bigint" ? box("J", v) : v])), edit: (s) => make(A("content/SharedPreferences$Editor"), "editor", s.n), registerOnSharedPreferenceChangeListener: () => {}, unregisterOnSharedPreferenceChangeListener: () => {},
};
const putPref = (s, a) => { s.n.set(a[0], a[1]); return s; };
const EDITOR = { putString: (s, a) => { if (a[1] === null) s.n.delete(a[0]); else s.n.set(a[0], a[1]); return s; }, putInt: putPref, putLong: putPref, putBoolean: putPref, putFloat: putPref, putStringSet: putPref, remove: (s, a) => { s.n.delete(a[0]); return s; }, clear: (s) => { s.n.clear(); return s; }, apply: () => {}, commit: () => true };

const mapOf = (s) => (s.kind === "intent" ? s.n.extras : s.n);
const extra = (s, a) => { const v = mapOf(s).get(a[0]); return v === undefined ? a[1] ?? null : v?.kind === "box" ? v.n : v; };
const bagRead = Object.fromEntries(["String", "Int", "Long", "Boolean", "Float", "Double", "Byte", "Char", "Short", "ByteArray", "StringArray", "IntArray", "LongArray", "StringArrayList", "Parcelable", "Serializable", "Bundle", "ParcelableArrayList", "ParcelableArray", "CharSequence", "IntegerArrayList"].map((n) => [n, extra]));
bagRead.String = (s, a) => { const value = extra(s, a); return typeof value === "string" ? value : value instanceof JObject && value.kind === "text" ? value.n.value : a[1] ?? null; };
const put = (s, a, vm, ref) => { mapOf(s).set(a[0], a[1]); return s.kind === "intent" ? s : undefined; };
const BAG = {
  containsKey: (s, a) => s.n.has(a[0]), keySet: (s) => newSet([...s.n.keys()]), size: (s) => s.n.size, isEmpty: (s) => !s.n.size, remove: (s, a) => { s.n.delete(a[0]); }, clear: (s) => { s.n.clear(); }, get: (s, a) => { const v = s.n.get(a[0]) ?? null; return typeof v === "number" ? box("I", v) : typeof v === "bigint" ? box("J", v) : v; },
  putAll: (s, a) => { for (const [k, v] of a[0]?.n ?? []) s.n.set(k, v); }, setClassLoader: () => {}, put, getAsString: (s, a, vm) => plain(vm, s.n.get(a[0])), toString: (s, a, vm) => `Bundle[{${[...s.n].map(([k, v]) => `${k}=${show(vm, v)}`).join(", ")}}]`,
  ...Object.fromEntries(Object.entries(bagRead).map(([n, run]) => [`get${n}`, run])), ...Object.fromEntries(Object.keys(bagRead).map((n) => [`put${n}`, put])),
};
const chain = (change) => (s, a, vm) => { change(s, a, vm); return s; };
const INTENT = {
  getAction: (s) => s.n.action, setAction: chain((s, a) => { s.n.action = a[0]; }), getData: (s) => s.n.data, getDataString: (s, a, vm) => (s.n.data ? plain(vm, s.n.data) : null), setData: chain((s, a) => { s.n.data = a[0]; s.n.type = null; }), setType: chain((s, a) => { s.n.type = a[0]; }), getType: (s) => s.n.type, setDataAndType: chain((s, a) => { [s.n.data, s.n.type] = a; }), setDataAndNormalize: chain((s, a) => { s.n.data = a[0]; }),
  putExtra: put, putExtras: chain((s, a) => { for (const [k, v] of (a[0]?.kind === "intent" ? a[0].n.extras : a[0]?.n) ?? []) s.n.extras.set(k, v); }), putStringArrayListExtra: put, putParcelableArrayListExtra: put, putIntegerArrayListExtra: put, getExtras: (s) => (s.n.extras.size ? makeBundle(s.n.extras) : null), hasExtra: (s, a) => s.n.extras.has(a[0]), removeExtra: (s, a) => { s.n.extras.delete(a[0]); }, replaceExtras: chain(() => {}),
  ...Object.fromEntries(Object.entries(bagRead).map(([n, run]) => [`get${n}Extra`, run])),
  setClass: chain((s, a) => { s.n.component = component(nameOf(a[1]), ""); }), setClassName: chain((s, a, vm) => { const pkg = typeof a[0] === "string" ? a[0] : vm.world.manifest.packageName; if (pkg === vm.world.manifest.packageName) s.n.component = component(a[1], pkg); else s.n.pkg = pkg; }), setComponent: chain((s, a) => { s.n.component = a[0]; }), getComponent: (s) => s.n.component, setPackage: chain((s, a) => { s.n.pkg = a[0]; }), getPackage: (s) => s.n.pkg,
  addFlags: chain((s, a) => { s.n.flags |= a[0]; }), setFlags: chain((s, a) => { s.n.flags = a[0]; }), getFlags: (s) => s.n.flags, addCategory: chain((s, a) => { s.n.categories.add(a[0]); }), hasCategory: (s, a) => s.n.categories.has(a[0]), getCategories: (s) => newSet([...s.n.categories]), resolveActivity: (s) => component("com.android.settings.Settings", "com.android.settings"), toString: (s) => `Intent { act=${s.n.action} }`, cloneFilter: (s) => s, clone: (s) => make(s.type, "intent", { ...s.n, extras: new Map(s.n.extras) }), toUri: (s) => `intent:#Intent;action=${s.n.action};end`,
};
const CURSOR = {
  getCount: (s) => s.n.rows.length, moveToFirst: (s) => { s.n.at = 0; return s.n.rows.length > 0; }, moveToNext: (s) => { s.n.at++; return s.n.at < s.n.rows.length; }, moveToLast: (s) => { s.n.at = s.n.rows.length - 1; return s.n.at >= 0; }, moveToPrevious: (s) => { s.n.at--; return s.n.at >= 0; }, moveToPosition: (s, a) => { s.n.at = a[0]; return a[0] >= 0 && a[0] < s.n.rows.length; }, isAfterLast: (s) => s.n.at >= s.n.rows.length, isBeforeFirst: (s) => s.n.at < 0, isFirst: (s) => s.n.at === 0, isLast: (s) => s.n.at === s.n.rows.length - 1, getPosition: (s) => s.n.at,
  getColumnIndex: (s, a) => s.n.columns.indexOf(a[0]), getColumnIndexOrThrow: (s, a, vm) => { const i = s.n.columns.indexOf(a[0]); if (i < 0) throw vm.error(J("lang/IllegalArgumentException"), `column '${a[0]}' does not exist`); return i; }, getColumnName: (s, a) => s.n.columns[a[0]] ?? null, getColumnNames: (s) => texts(s.n.columns), getColumnCount: (s) => s.n.columns.length,
  getString: (s, a) => written(cell(s, a[0])), getInt: (s, a) => Number(cell(s, a[0])) | 0, getLong: (s, a) => BigInt(Math.trunc(Number(cell(s, a[0])) || 0)), getDouble: (s, a) => Number(cell(s, a[0])) || 0, getFloat: (s, a) => Number(cell(s, a[0])) || 0, getShort: (s, a) => Number(cell(s, a[0])) | 0, isNull: (s, a) => cell(s, a[0]) === null, getType: (s, a) => { const value = cell(s, a[0]); return value === null ? 0 : typeof value === "bigint" || Number.isInteger(value) ? 1 : typeof value === "number" ? 2 : value instanceof Uint8Array ? 4 : 3; }, getBlob: (s, a, vm) => vm.bytes(blobOf(cell(s, a[0]))), close: () => {}, isClosed: () => false,
};
const URI = {
  toString: (s) => s.n, getScheme: (s) => partsOf(s.n).scheme, getHost: (s) => partsOf(s.n).host, getPort: (s) => partsOf(s.n).port, getPath: (s) => partsOf(s.n).path, getEncodedPath: (s) => partsOf(s.n).path, getRawPath: (s) => partsOf(s.n).path, getQuery: (s) => partsOf(s.n).query, getEncodedQuery: (s) => partsOf(s.n).query, getRawQuery: (s) => partsOf(s.n).query, getFragment: (s) => partsOf(s.n).fragment, getAuthority: (s) => { const p = partsOf(s.n); return p.host === null ? null : p.port > 0 ? `${p.host}:${p.port}` : p.host; }, getUserInfo: (s) => partsOf(s.n).user, getLastPathSegment: (s) => partsOf(s.n).path.split("/").filter(Boolean).at(-1) ?? null, getPathSegments: (s) => list(partsOf(s.n).path.split("/").filter(Boolean)), getSchemeSpecificPart: (s) => s.n.replace(/^[^:]*:/, ""),
  getQueryParameter: (s, a) => { for (const pair of (partsOf(s.n).query ?? "").split("&")) { const [k, ...v] = pair.split("="); if (safeDecode(k) === a[0]) return safeDecode(v.join("=")); } return null; }, getQueryParameterNames: (s) => newSet((partsOf(s.n).query ?? "").split("&").filter(Boolean).map((p) => safeDecode(p.split("=")[0]))), buildUpon: (s) => make(A("net/Uri$Builder"), "uribuilder", s.n), normalizeScheme: (s) => s, isAbsolute: (s) => /^[a-z]+:/i.test(s.n), isHierarchical: (s) => /^[a-z]+:\//i.test(s.n), toASCIIString: (s) => s.n, toURL: (s) => make(J("net/URL"), "url", s.n), resolve: (s) => s,
};
const encodePart = (text) => encodeURIComponent(text);

const CONNECTION = {
  setRequestMethod: (s, a) => { s.n.method = a[0]; }, getRequestMethod: (s) => s.n.method, setRequestProperty: (s, a) => { s.n.headers.set(a[0], a[1]); }, addRequestProperty: (s, a) => { s.n.headers.set(a[0], a[1]); }, connect: (s) => {}, getURL: (s) => make(J("net/URL"), "url", s.n.url), getRequestProperty: (s, a) => s.n.headers.get(a[0]) ?? null,
  getOutputStream: (s) => { if (s.n.method === "GET") s.n.method = "POST"; return outputStream((bytes) => { s.n.body.push(bytes); }); }, getInputStream: (s, a, vm) => answered(vm, s, inputStream), getContent: (s, a, vm) => answered(vm, s, inputStream), getErrorStream: () => null, getResponseCode: (s, a, vm) => answered(vm, s, () => 200), getResponseMessage: (s, a, vm) => { finish(vm, s); return "OK"; }, getContentLength: (s, a, vm) => finish(vm, s).length, getContentLengthLong: (s, a, vm) => BigInt(finish(vm, s).length), getContentType: () => "application/json", getContentEncoding: () => null, getHeaderField: (s, a, vm) => { finish(vm, s); return /content-length/i.test(a[0] ?? "") ? String(s.n.reply.length) : null; }, getHeaderFields: () => newMap(), disconnect: () => {}, getServerCertificates: () => new JArray("[Ljava/security/cert/Certificate;", []),
};
for (const [kind, table] of Object.entries({
  prefs: PREFS, editor: EDITOR, bundle: BAG, intent: INTENT, cursor: CURSOR, uri: URI, url: { ...URI, getFile: (s) => { const p = partsOf(s.n); return p.path + (p.query ? `?${p.query}` : ""); }, getProtocol: (s) => partsOf(s.n).scheme, getRef: (s) => partsOf(s.n).fragment, getDefaultPort: (s) => (/^https/i.test(s.n) ? 443 : 80), toExternalForm: (s) => s.n, toURI: (s) => make(J("net/URI"), "uri", s.n), getPort: (s) => partsOf(s.n).port }, http: CONNECTION, ...SCREEN_KINDS,
  component: { getClassName: (s) => s.n.name, getPackageName: (s, a, vm) => s.n.pkg || vm.world.manifest.packageName, flattenToString: (s, a, vm) => `${s.n.pkg || vm.world.manifest.packageName}/${s.n.name}`, flattenToShortString: (s, a, vm) => `${s.n.pkg || vm.world.manifest.packageName}/${s.n.name}`, toString: (s) => `ComponentInfo{${s.n.name}}` },
  sms: { getMessageBody: (s, a, vm) => { vm.world.phone.open("sms", NEW_TEXT_PLACE); return s.n.body; }, getDisplayMessageBody: (s, a, vm) => { vm.world.phone.open("sms", NEW_TEXT_PLACE); return s.n.body; }, getOriginatingAddress: (s) => s.n.sender, getDisplayOriginatingAddress: (s) => s.n.sender, getTimestampMillis: (s, a, vm) => BigInt(Math.trunc(vm.world.startTime + vm.now)), getServiceCenterAddress: () => "+15550160000", getIndexOnIcc: () => -1, getPdu: (s, a, vm) => vm.bytes(pdu(s.n)), getProtocolIdentifier: () => 0, getStatus: () => 0 },
  note: { getPackageName: () => NOTE.app, getNotification: (s, a, vm) => { vm.world.phone.open("notifications", NOTE.app); return make(A("app/Notification"), "note", s.n); }, getKey: () => "0|com.whatsapp|1|null|10100", getId: () => 1, getTag: () => null, getPostTime: (s, a, vm) => BigInt(Math.trunc(vm.world.startTime + vm.now)), isOngoing: () => false, isClearable: () => true, getChannelId: () => "messages" },
  ...DATABASE_KINDS,
  account: { toString: () => `Account {name=${ACCOUNT}, type=com.google}` },
  pending: { send: (s, a, vm) => firePending(vm, s), cancel: () => {}, getIntentSender: (s) => s },
  live: { getValue: (s) => s.n.value, setValue: (s, a, vm) => setLive(vm, s, a[0]), postValue: (s, a, vm) => setLive(vm, s, a[0]), observe: (s, a, vm) => { s.n.watchers.push(a[1]); if (s.n.set) mainRun(vm, a[1], "onChanged", [s.n.value]); }, observeForever: (s, a) => { s.n.watchers.push(a[0]); } },
  file: {
    getName: (s) => s.n.split("/").pop(), getPath: (s) => s.n, getAbsolutePath: (s) => s.n, getCanonicalPath: (s) => s.n, getAbsoluteFile: (s) => s, getCanonicalFile: (s) => s, toString: (s) => s.n, getParent: (s) => s.n.replace(/\/[^/]*$/, "") || "/", getParentFile: (s, a, vm) => (s.n === "/" ? null : fileObject(vm, s.n.replace(/\/[^/]*$/, "") || "/")), exists: (s, a, vm) => { rooted(vm, s.n); return vm.world.phone.files.has(s.n) || vm.world.phone.isFolder(s.n) || s.n === vm.world.apkPath; }, isDirectory: (s, a, vm) => vm.world.phone.isFolder(s.n), isFile: (s, a, vm) => vm.world.phone.files.has(s.n), canRead: () => true, canWrite: () => true, canExecute: () => false, length: (s, a, vm) => BigInt(s.n === vm.world.apkPath ? vm.world.packageBytes.length : vm.world.phone.files.get(s.n)?.data.length ?? 0), lastModified: () => 1766500000000n,
    mkdir: (s, a, vm) => { vm.world.phone.folders.add(s.n); return true; }, mkdirs: (s, a, vm) => { vm.world.phone.folders.add(s.n); return true; }, delete: (s, a, vm) => vm.world.phone.remove(s.n), deleteOnExit: () => {}, createNewFile: (s, a, vm) => { if (vm.world.phone.files.has(s.n)) return false; vm.world.phone.write(s.n, new Uint8Array()); return true; }, renameTo: (s, a, vm) => { const { phone } = vm.world; const file = phone.files.get(s.n); if (!file) return false; phone.files.delete(s.n); phone.files.set(a[0].n, file); if (phone.fetched.has(s.n)) phone.fetched.add(a[0].n); if (file.decoy) phone.damage(s.n); return true; },
    listFiles: (s, a, vm) => { const names = vm.world.phone.list(s.n); return names && new JArray("[Ljava/io/File;", names.filter((n) => vm.world.seesFiles() || !s.n.startsWith(STORAGE)).map((n) => fileObject(vm, `${s.n}/${n}`))); }, list: (s, a, vm) => { const names = vm.world.phone.list(s.n); return names && texts(names.filter(() => vm.world.seesFiles() || !s.n.startsWith(STORAGE))); }, setReadable: () => true, setWritable: () => true, setExecutable: () => true, setReadOnly: () => true, setLastModified: () => true, toURI: (s) => make(J("net/URI"), "uri", `file://${s.n}`), toURL: (s) => make(J("net/URL"), "url", `file://${s.n}`), toPath: (s) => s, toFile: (s) => s, getFreeSpace: () => 50000000000n, getUsableSpace: () => 50000000000n, getTotalSpace: () => 128000000000n, compareTo: (s, a) => (s.n < a[0].n ? -1 : s.n > a[0].n ? 1 : 0), isHidden: () => false, isAbsolute: () => true, resolve: (s, a, vm) => fileObject(vm, `${s.n}/${a[0]?.n ?? a[0]}`),
  },
})) KINDS.set(kind, new Map(Object.entries(table)));

const rooted = (vm, path) => { if (/\/(?:su|magisk|busybox|Superuser\.apk)$/i.test(path)) vm.world.phone.log("probe", "Checked if the phone is rooted", path, 1); else if (/qemu|goldfish|genymotion|vbox|bluestacks|nox/i.test(path)) vm.world.phone.log("probe", "Looked for a phone emulator", path, 1); };
function setLive(vm, s, value) { s.n.value = value; s.n.set = true; for (const watcher of s.n.watchers.slice(0, 50)) mainRun(vm, watcher, "onChanged", [value]); }
export const firePending = (vm, s) => { if (s?.kind === "pending" && s.n.intent) { if (s.n.kind === "receiver") vm.world.broadcast(s.n.intent); else startIntent(vm, s.n.intent, s.n.kind); } };

const socketReply = () => { const body = RESPONSE; return encode(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`); };
const FAKE_HOST = (host) => new JArray("[Ljava/security/cert/Certificate;", [make("Ljava/security/cert/X509Certificate;", "certificate", host)]);

export function androidCalls() {
  const H = new Map();
  const phone = (vm) => vm.world.phone;
  const CONTEXT = {
    getPackageName: (s, a, vm) => vm.world.manifest.packageName, getOpPackageName: (s, a, vm) => vm.world.manifest.packageName, getApplicationContext: (s, a, vm) => vm.world.app, getBaseContext: (s, a, vm) => vm.world.context, getApplication: (s, a, vm) => vm.world.app, attachBaseContext: () => {}, getPackageManager: () => make(A("content/pm/PackageManager"), "", null), getContentResolver: () => make(A("content/ContentResolver"), "", null), getApplicationInfo: () => new JObject(A("content/pm/ApplicationInfo")), getMainLooper: (s, a, vm) => vm.world.looper(true), getMainExecutor: () => make("Ljava/util/concurrent/Executor;", "mainexecutor", null), getClassLoader: (s, a, vm) => vm.world.loader, getAssets: () => make(A("content/res/AssetManager"), "", null), getResources: () => make(A("content/res/Resources"), "", null), getTheme: () => new JObject(A("content/res/Resources$Theme")),
    getPackageCodePath: (s, a, vm) => vm.world.apkPath, getPackageResourcePath: (s, a, vm) => vm.world.apkPath, getSharedPreferences: (s, a, vm) => vm.world.prefs(a[0]), getPreferences: (s, a, vm) => vm.world.prefs("activity"), getString: (s, a, vm) => resourceText(vm, a), getText: (s, a, vm) => resourceText(vm, a), getColor: () => 0,
    getFilesDir: (s, a, vm) => fileObject(vm, `${phone(vm).home}/files`), getCacheDir: (s, a, vm) => fileObject(vm, `${phone(vm).home}/cache`), getCodeCacheDir: (s, a, vm) => fileObject(vm, `${phone(vm).home}/code_cache`), getNoBackupFilesDir: (s, a, vm) => fileObject(vm, `${phone(vm).home}/no_backup`), getDataDir: (s, a, vm) => fileObject(vm, phone(vm).home), getDir: (s, a, vm) => { const f = fileObject(vm, `${phone(vm).home}/app_${a[0]}`); phone(vm).folders.add(f.n); return f; }, getExternalFilesDir: (s, a, vm) => fileObject(vm, `${STORAGE}/Android/data/${vm.world.manifest.packageName}/files/${a[0] ?? ""}`), getExternalCacheDir: (s, a, vm) => fileObject(vm, `${STORAGE}/Android/data/${vm.world.manifest.packageName}/cache`), getExternalFilesDirs: (s, a, vm) => new JArray("[Ljava/io/File;", [fileObject(vm, `${STORAGE}/Android/data/${vm.world.manifest.packageName}/files`)]), getObbDir: (s, a, vm) => fileObject(vm, `${STORAGE}/Android/obb`), getDatabasePath: (s, a, vm) => fileObject(vm, `${phone(vm).home}/databases/${a[0]}`), getFileStreamPath: (s, a, vm) => fileObject(vm, `${phone(vm).home}/files/${a[0]}`),
    openFileInput: (s, a, vm) => inputStream(phone(vm).readFile(vm, `${phone(vm).home}/files/${a[0]}`), J("io/FileInputStream")), openFileOutput: (s, a, vm) => outputStream(phone(vm).fileSink(vm, `${phone(vm).home}/files/${a[0]}`), J("io/FileOutputStream")), deleteFile: (s, a, vm) => phone(vm).remove(`${phone(vm).home}/files/${a[0]}`), fileList: (s, a, vm) => texts(phone(vm).list(`${phone(vm).home}/files`) ?? []),
    getSystemService: (s, a) => { const name = a[0]?.kind === "class" ? [...SERVICES].find(([, t]) => A(t) === a[0].n)?.[0] : a[0]; if (!services.has(name)) services.set(name, 1); return service(name); }, getSystemServiceName: (s, a) => [...SERVICES].find(([, t]) => A(t) === a[0]?.n)?.[0] ?? null,
    startActivity: (s, a, vm) => startIntent(vm, a[0], "activity"), startActivityForResult: (s, a, vm) => startIntent(vm, a[0], "activity"), startActivities: (s, a, vm) => { for (const i of items(vm, a[0])) startIntent(vm, i, "activity"); }, startService: (s, a, vm) => { startIntent(vm, a[0], "service"); return a[0]?.n?.component ?? null; }, startForegroundService: (s, a, vm) => { startIntent(vm, a[0], "service"); return a[0]?.n?.component ?? null; }, bindService: (s, a, vm) => { startIntent(vm, a[0], "service"); return Boolean(a[0]?.n?.component); }, stopService: () => true, unbindService: () => {},
    sendBroadcast: (s, a, vm) => vm.world.broadcast(a[0]), sendOrderedBroadcast: (s, a, vm) => vm.world.broadcast(a[0]), sendStickyBroadcast: (s, a, vm) => vm.world.broadcast(a[0]), registerReceiver: (s, a, vm) => { const filter = a.find((v) => v?.kind === "filter"); if (a[0]) vm.world.receivers.push({ object: a[0], actions: filter?.n ?? [] }); return filter?.n.includes("android.intent.action.BATTERY_CHANGED") ? makeIntent("android.intent.action.BATTERY_CHANGED", [["level", 81], ["scale", 100], ["status", 3], ["plugged", 0], ["temperature", 287], ["voltage", 4012]]) : null; }, unregisterReceiver: (s, a, vm) => { vm.world.receivers = vm.world.receivers.filter((r) => r.object !== a[0]); },
    checkSelfPermission: (s, a, vm) => (permissionHeld(vm, a[0]) ? 0 : -1), checkCallingOrSelfPermission: (s, a, vm) => (permissionHeld(vm, a[0]) ? 0 : -1), checkPermission: (s, a, vm) => (permissionHeld(vm, a.find((v) => typeof v === "string" && v.includes("permission"))) ? 0 : -1), checkCallingPermission: () => 0, enforceCallingOrSelfPermission: () => {}, createPackageContext: (s, a, vm) => vm.world.context, createConfigurationContext: (s, a, vm) => vm.world.context, createDeviceProtectedStorageContext: (s, a, vm) => vm.world.context, createAttributionContext: (s, a, vm) => vm.world.context, createDisplayContext: (s, a, vm) => vm.world.context, getDrawable: (s, a, vm) => picture(vm, a[0]), createWindowContext: (s, a, vm) => vm.world.context, isDeviceProtectedStorage: () => false, getWallpaper: () => null, setTheme: () => {}, isRestricted: () => false, getDisplay: () => new JObject(A("view/Display")), databaseList: () => texts([]),
  };
  define(H, A("content/Context"), CONTEXT);
  define(H, A("app/Activity"), {
    getIntent: (s) => (s.intent ??= makeIntent("android.intent.action.MAIN")), setIntent: (s, a) => { s.intent = a[0]; }, getComponentName: (s) => component(dots(s.type), ""), getLocalClassName: (s) => dots(s.type), getCallingActivity: () => null, getCallingPackage: () => null, findViewById: (s, a, vm) => viewWithId(vm, a[0]), requireViewById: (s, a, vm) => viewWithId(vm, a[0]), setContentView: (s, a, vm) => { if (a[0] instanceof JObject) { a[0].inWindow = true; attachView(vm, a[0]); } else showLayout(vm, a[0]); }, addContentView: (s, a, vm) => { if (a[0] instanceof JObject) { a[0].inWindow = true; attachView(vm, a[0]); } }, getWindow: (s) => (s.window ??= new JObject(A("view/Window"))), getWindowManager: () => service("window"), getLayoutInflater: () => service("layout_inflater"), finish: () => {}, finishAffinity: () => {}, finishAndRemoveTask: () => {}, isFinishing: () => false, isDestroyed: () => false, isTaskRoot: () => true, moveTaskToBack: () => true, getActionBar: () => new JObject(A("app/ActionBar")), getSupportActionBar: (s, a, vm, ref) => new JObject(/^L/.test(ref.returns ?? "") ? ref.returns : "Landroidx/appcompat/app/ActionBar;"), getTitle: () => "", getReferrer: () => null, isInMultiWindowMode: () => false, isChangingConfigurations: () => false, getTaskId: () => 42, onKeyDown: () => false, dispatchTouchEvent: () => false, getFragmentManager: () => make(A("app/FragmentManager"), "fragments", null), onCreateOptionsMenu: () => true,
    runOnUiThread: (s, a, vm) => mainRun(vm, a[0], "run"), requestPermissions: (s, a, vm) => askPermissions(vm, s, a[0], a[1]), shouldShowRequestPermissionRationale: () => false, registerForActivityResult: (s, a) => make("Landroidx/activity/result/ActivityResultLauncher;", "launcher", { contract: a[0], callback: a.at(-1) }), getSupportFragmentManager: () => make("Landroidx/fragment/app/FragmentManager;", "fragments", null), setRequestedOrientation: () => {},
  });
  define(H, A("app/Service"), { onStartCommand: () => 1, stopSelf: () => {}, startForeground: () => {}, stopForeground: () => {}, onBind: () => null, stopSelfResult: () => true, onUnbind: () => false });
  screenCalls(define, H);
  define(H, A("service/notification/NotificationListenerService"), { getActiveNotifications: () => new JArray("[Landroid/service/notification/StatusBarNotification;", [make(A("service/notification/StatusBarNotification"), "note", null)]), cancelNotification: (s, a, vm) => phone(vm).log("hide", "Removed a notification before you could read it", NOTE.app, 2), cancelAllNotifications: (s, a, vm) => phone(vm).log("hide", "Removed all your notifications", "", 2), getCurrentRanking: () => null });
  define(H, A("content/BroadcastReceiver"), { abortBroadcast: (s, a, vm) => { if (vm.world.delivering === "sms") phone(vm).log("hide", "Hid a new text message from you", NEW_TEXT.sender, vm.world.isTextApp() ? 1 : 3); }, goAsync: () => new JObject(A("content/BroadcastReceiver$PendingResult")), isOrderedBroadcast: () => true, getResultCode: () => -1, setResultCode: () => {}, isInitialStickyBroadcast: () => false, getResultData: () => null, getAbortBroadcast: () => false });
  define(H, A("app/admin/DeviceAdminReceiver"), { onReceive: () => {}, getManager: () => service("device_policy") });
  define(H, A("content/Intent"), { "<init>": init("intent", (a, vm, ref) => { if (a[0]?.kind === "intent") return { ...a[0].n, extras: new Map(a[0].n.extras) }; const n = makeIntent(typeof a[0] === "string" ? a[0] : null).n; n.data = a.find((v) => v?.kind === "uri") ?? null; const cls = a.find((v) => v?.kind === "class"); if (cls) n.component = component(nameOf(cls), vm.world.manifest.packageName); return n; }), createChooser: (s, a) => a[0], parseUri: (s, a) => makeIntent("android.intent.action.VIEW", [], makeUri(a[0])) });
  define(H, A("content/IntentFilter"), { "<init>": init("filter", (a) => (typeof a[0] === "string" ? [a[0]] : [])), addAction: (s, a) => { s.n.push(a[0]); }, setPriority: (s, a, vm) => { if (a[0] >= 999 && s.n.some((x) => /SMS_RECEIVED/.test(x))) phone(vm).log("sms-first", "Asked to see new text messages before every other app", "", 1); }, hasAction: (s, a) => s.n.includes(a[0]), addDataScheme: () => {}, addCategory: () => {} });
  define(H, A("content/ComponentName"), { "<init>": init("component", (a, vm) => ({ pkg: typeof a[0] === "string" ? a[0] : vm.world.manifest.packageName, name: typeof a[1] === "string" ? (a[1].startsWith(".") ? a[0] + a[1] : a[1]) : nameOf(a[1]) })), unflattenFromString: (s, a) => { const [pkg, name] = String(a[0]).split("/"); return name ? component(name.startsWith(".") ? pkg + name : name, pkg) : null; } });
  define(H, [A("os/Bundle"), A("os/PersistableBundle"), A("content/ContentValues"), A("os/BaseBundle")], { "<init>": init("bundle", (a) => new Map(a[0]?.kind === "bundle" ? a[0].n : [])) });
  define(H, [A("net/Uri"), J("net/URI")], { parse: (s, a, vm) => makeUri(plain(vm, a[0])), create: (s, a) => makeUri(a[0]), "<init>": init("uri", (a) => String(a[0])), fromFile: (s, a) => makeUri(`file://${a[0]?.n}`), fromParts: (s, a) => makeUri(`${a[0]}:${a[1]}`), encode: (s, a) => (a[0] === null ? null : encodePart(a[0])), decode: (s, a) => (a[0] === null ? null : safeDecode(a[0])), withAppendedPath: (s, a) => makeUri(`${a[0].n}/${a[1]}`) });
  define(H, A("net/Uri$Builder"), { "<init>": init("uribuilder", () => ""), scheme: chain((s, a) => { s.n = `${a[0]}://${s.n.replace(/^[a-z]+:\/\//, "")}`; }), authority: chain((s, a) => { s.n += a[0]; }), encodedAuthority: chain((s, a) => { s.n += a[0]; }), path: chain((s, a) => { s.n += a[0].startsWith("/") ? a[0] : `/${a[0]}`; }), encodedPath: chain((s, a) => { s.n += a[0]; }), appendPath: chain((s, a) => { const [path, query] = s.n.split("?"); s.n = `${path.replace(/\/$/, "")}/${encodePart(a[0])}${query ? `?${query}` : ""}`; }), appendEncodedPath: chain((s, a) => { s.n = `${s.n.replace(/\/$/, "")}/${a[0]}`; }), appendQueryParameter: chain((s, a) => { s.n += `${s.n.includes("?") ? "&" : "?"}${encodePart(a[0])}=${encodePart(a[1] ?? "")}`; }), clearQuery: chain((s) => { s.n = s.n.split("?")[0]; }), fragment: chain((s, a) => { s.n += `#${a[0]}`; }), build: (s) => makeUri(s.n), toString: (s) => s.n });
  define(H, A("content/ContentUris"), { withAppendedId: (s, a) => makeUri(`${a[0]?.n}/${a[1]}`), parseId: (s, a) => BigInt(String(a[0]?.n).match(/(\d+)$/)?.[1] ?? 0) });
  define(H, A("content/ContentResolver"), {
    query: (s, a, vm) => query(vm, a[0], a[1]), insert: (s, a, vm) => { if (/^content:\/\/(?:sms|com\.android\.contacts)/.test(plain(vm, a[0]))) phone(vm).log("change", "Added something to your messages or contacts", plain(vm, a[0]), 1); return makeUri(`${plain(vm, a[0])}/77`); }, update: () => 0, delete: (s, a, vm) => { const where = plain(vm, a[0]); if (/^content:\/\/(?:sms|mms)/.test(where)) phone(vm).log("hide", "Deleted text messages", where, vm.world.isTextApp() ? 1 : 3); return 1; }, getType: () => "image/jpeg", registerContentObserver: (s, a, vm) => { vm.world.observers.push({ address: plain(vm, a[0]), object: a.at(-1) }); }, unregisterContentObserver: () => {}, notifyChange: () => {}, takePersistableUriPermission: () => {},
    openInputStream: (s, a, vm) => { const data = vm.world.contentOf(plain(vm, a[0])); if (!data) throw vm.error(J("io/FileNotFoundException"), plain(vm, a[0])); return inputStream(data); }, openOutputStream: (s, a, vm) => outputStream(phone(vm).fileSink(vm, /^file:/.test(plain(vm, a[0])) ? plain(vm, a[0]) : `${phone(vm).home}/files/shared`)),
  });
  define(H, A("provider/Telephony$Sms$Intents"), { getMessagesFromIntent: (s, a) => new JArray("[Landroid/telephony/SmsMessage;", a[0]?.n?.extras?.has("pdus") ? [smsMessage(NEW_TEXT)] : []) });
  define(H, A("provider/Telephony$Sms"), { getDefaultSmsPackage: (s, a, vm) => (phone(vm).asked.has("default-sms") ? vm.world.manifest.packageName : "com.google.android.apps.messaging") });
  define(H, [A("telephony/SmsMessage"), A("telephony/gsm/SmsMessage")], { createFromPdu: (s, a, vm) => { try { const { sender, body } = JSON.parse(decode(unsigned(a[0]))); return smsMessage({ sender, body }); } catch { return null; } } });
  define(H, [A("telephony/SmsManager"), A("telephony/gsm/SmsManager")], { getDefault: () => service("sms"), getSmsManagerForSubscriptionId: () => service("sms"), createForSubscriptionId: () => service("sms"), sendTextMessage: (s, a, vm) => { need(vm, "SEND_SMS"); phone(vm).sms(plain(vm, a[0]), plain(vm, a[2])); }, sendMultipartTextMessage: (s, a, vm) => { need(vm, "SEND_SMS"); phone(vm).sms(plain(vm, a[0]), items(vm, a[2]).map((v) => plain(vm, v)).join("")); }, sendDataMessage: (s, a, vm) => { need(vm, "SEND_SMS"); phone(vm).sms(plain(vm, a[0]), binary(unsigned(a[3]))); }, divideMessage: (s, a) => list(String(a[0]).match(/[\s\S]{1,160}/g) ?? []), getDefaultSmsSubscriptionId: () => 1 });
  define(H, A("telephony/TelephonyManager"), { getLine1Number: (s, a, vm) => { need(vm, "READ_PHONE_NUMBERS", "READ_PHONE_STATE", "READ_SMS"); phone(vm).open("number"); return NUMBER; }, getDeviceId: (s, a, vm) => { need(vm, "READ_PHONE_STATE"); return "354987654321093"; }, getImei: (s, a, vm) => { need(vm, "READ_PHONE_STATE"); return "354987654321093"; }, getSubscriberId: (s, a, vm) => { need(vm, "READ_PHONE_STATE"); return "310260000000000"; }, getSimSerialNumber: () => "8901260000000000000", getNetworkOperatorName: (s, a, vm) => vm.world.place.name, getSimOperatorName: (s, a, vm) => vm.world.place.name, getNetworkOperator: (s, a, vm) => vm.world.place.operator, getSimOperator: (s, a, vm) => vm.world.place.operator, getSimCountryIso: (s, a, vm) => vm.world.place.country, getNetworkCountryIso: (s, a, vm) => vm.world.place.country, getSimState: () => 5, getCallState: () => 0, getPhoneType: () => 1, getNetworkType: () => 13, getPhoneCount: () => 1, listen: () => {}, isNetworkRoaming: () => false, endCall: () => true });
  define(H, A("telephony/SubscriptionInfo"), { getNumber: (s, a, vm) => { phone(vm).open("number"); return NUMBER; }, getSubscriptionId: () => 1, getCarrierName: () => "T-Mobile", getDisplayName: () => "T-Mobile" });
  define(H, A("telephony/SubscriptionManager"), { getActiveSubscriptionInfoList: (s, a, vm) => { need(vm, "READ_PHONE_STATE"); return list([make(A("telephony/SubscriptionInfo"), "", null)]); }, getPhoneNumber: (s, a, vm) => { phone(vm).open("number"); return NUMBER; }, from: () => service("telephony_subscription_service") });
  define(H, A("telephony/TelephonyManager"), { listen: (s, a, vm) => { if (a[0]?.cls && a[1]) (vm.world.phoneListeners ??= []).push(a[0]); }, registerTelephonyCallback: (s, a, vm) => { const listener = a.at(-1); if (listener?.cls) (vm.world.phoneListeners ??= []).push(listener); } });
  const helperInfo = (vm) => { const found = resolved(vm, vm.world.manifest.packageName, vm.world.accessibility ?? ""); return found; };
  KINDS.set("helper", new Map(Object.entries({ getId: (s, a, vm) => `${vm.world.manifest.packageName}/${vm.world.accessibility}`, getResolveInfo: (s, a, vm) => helperInfo(vm), getSettingsActivityName: () => null, getCapabilities: () => 1 })));
  KINDS.set("push", new Map(Object.entries({ getData: (s) => newMap([...s.n]), getFrom: () => "123456789012", getNotification: () => null, getMessageId: () => "sample-1", getMessageType: () => null, getCollapseKey: () => null, getSentTime: () => 1766620800000n, getTtl: () => 3600, getTo: () => null })));
  const accounts = (vm) => { if (!permissionHeld(vm, "GET_ACCOUNTS")) return new JArray("[Landroid/accounts/Account;", []); phone(vm).open("accounts"); const one = make(A("accounts/Account"), "account", null); one.set("name", ACCOUNT); one.set("type", "com.google"); return new JArray("[Landroid/accounts/Account;", [one]); };
  define(H, A("accounts/AccountManager"), { get: () => service("account"), getAccounts: (s, a, vm) => accounts(vm), getAccountsByType: (s, a, vm) => (a[0] === "com.google" || a[0] === null ? accounts(vm) : new JArray("[Landroid/accounts/Account;", [])) });
  const settings = { getString: (s, a, vm) => pick(a[1], { android_id: "a1b2c3d4e5f60718", default_input_method: "com.google.android.inputmethod.latin/.LatinIME", enabled_accessibility_services: vm.world.accessibility ? `${vm.world.manifest.packageName}/${vm.world.accessibility}` : "", enabled_notification_listeners: vm.world.listener ? `${vm.world.manifest.packageName}/${vm.world.listener}` : "", sms_default_application: "com.google.android.apps.messaging", bluetooth_name: "Pixel 7", device_name: "Pixel 7" }) ?? null, getInt: (s, a, vm) => (a[1] === "accessibility_enabled" && vm.world.accessibility ? 1 : a[2] ?? 0), getLong: (s, a) => a[2] ?? 0n, getFloat: (s, a) => a[2] ?? 1, putInt: () => true, putString: () => true, getUriFor: (s, a) => makeUri(`content://settings/${a[0]}`), canDrawOverlays: (s, a, vm) => permissionHeld(vm, "SYSTEM_ALERT_WINDOW"), canWrite: () => false };
  define(H, [A("provider/Settings"), A("provider/Settings$Secure"), A("provider/Settings$System"), A("provider/Settings$Global")], settings);

  const APPS = ["com.android.chrome", "com.google.android.gm", "com.google.android.youtube", "com.whatsapp", "com.android.settings", "com.google.android.apps.messaging", "com.android.vending", "com.google.android.gms", "com.example.bank"];
  const info = (name, type = "PackageInfo") => { const o = new JObject(A(`content/pm/${type}`)); o.set("packageName", name); if (type === "PackageInfo") o.set("applicationInfo", info(name, "ApplicationInfo")); else { o.set("flags", /^com\.(?:android|google)/.test(name) ? 1 : 0); o.appLabel = name.split(".").pop(); } return o; };
  const installed = (vm, name) => { if (name !== vm.world.manifest.packageName && !APPS.includes(name)) throw vm.error(A("content/pm/PackageManager$NameNotFoundException"), name); return name; };
  const resolved = (vm, name = "com.android.settings", activity = "com.android.settings.Settings") => { const r = new JObject(A("content/pm/ResolveInfo")); const i = info(name, "ActivityInfo"); i.set("name", activity); i.set("applicationInfo", info(name, "ApplicationInfo")); r.set("activityInfo", i); r.set("serviceInfo", i); return r; };
  define(H, A("content/pm/PackageManager"), {
    getPackageInfo: (s, a, vm) => info(installed(vm, plain(vm, a[0]))), getApplicationInfo: (s, a, vm) => info(installed(vm, plain(vm, a[0])), "ApplicationInfo"), getInstalledPackages: (s, a, vm) => { phone(vm).log("look", "Listed the apps on the phone", "", 0); return list([...APPS, vm.world.manifest.packageName].map((n) => info(n))); }, getInstalledApplications: (s, a, vm) => { phone(vm).log("look", "Listed the apps on the phone", "", 0); return list([...APPS, vm.world.manifest.packageName].map((n) => info(n, "ApplicationInfo"))); }, getApplicationLabel: (s, a, vm) => a[0]?.appLabel ?? vm.world.manifest.label, checkPermission: (s, a, vm) => (permissionHeld(vm, a[0]) ? 0 : -1), hasSystemFeature: () => true, getLaunchIntentForPackage: (s, a, vm) => { const i = makeIntent("android.intent.action.MAIN"); if (a[0] === vm.world.manifest.packageName && vm.world.manifest.launcher) i.n.component = component(vm.world.manifest.launcher.name, a[0]); return i; }, resolveActivity: (s, a, vm) => resolved(vm), resolveService: () => null, resolveContentProvider: () => null, queryIntentActivities: (s, a, vm) => list([resolved(vm)]), queryIntentServices: () => list(), queryBroadcastReceivers: () => list(), getInstallerPackageName: () => "com.google.android.packageinstaller", getInstallSourceInfo: () => new JObject(A("content/pm/InstallSourceInfo")), canRequestPackageInstalls: (s, a, vm) => permissionHeld(vm, "REQUEST_INSTALL_PACKAGES"), getPackageInstaller: () => new JObject(A("content/pm/PackageInstaller")), isInstantApp: () => false, getPackagesForUid: (s, a, vm) => texts([vm.world.manifest.packageName]), getNameForUid: (s, a, vm) => vm.world.manifest.packageName, getServiceInfo: (s, a) => info("", "ServiceInfo"), getActivityInfo: (s, a) => info("", "ActivityInfo"), getReceiverInfo: () => info("", "ActivityInfo"), getProviderInfo: () => info("", "ProviderInfo"), getPackageArchiveInfo: () => info("com.example.inner"), getComponentEnabledSetting: (s, a, vm) => vm.world.switched.get(nameOf(a[0])) ?? 0, setComponentEnabledSetting: (s, a, vm) => { vm.world.switched.set(nameOf(a[0]), a[1]); if (a[1] === 2) vm.world.quietly ||= !vm.world.pressing; }, setApplicationEnabledSetting: () => {}, getXml: () => null, getUserBadgedLabel: (s, a) => a[0],
  });
  define(H, A("content/pm/PackageInstaller"), { createSession: () => 1, openSession: () => make(A("content/pm/PackageInstaller$Session"), "session", []), getMySessions: () => list(), uninstall: (s, a, vm) => phone(vm).log("ask", "Asked to remove an app", plain(vm, a[0]), 1) });
  define(H, A("content/pm/PackageInstaller$Session"), { openWrite: (s) => outputStream((bytes) => { s.n.push(bytes); }), fsync: () => {}, commit: (s, a, vm) => { const data = concat(s.n); if (data.length) install(vm, data, "a hidden app"); const told = a[0]; if (told?.kind !== "pending" || !told.n.intent) return; for (const [wait, status] of [[500, -1], [4000, 0]]) vm.post(() => { const { extras } = told.n.intent.n; extras.set("android.content.pm.extra.STATUS", status); extras.set("android.content.pm.extra.PACKAGE_NAME", "com.example.inner"); if (status) extras.set("android.intent.extra.INTENT", makeIntent("android.content.pm.action.CONFIRM_INSTALL")); firePending(vm, told); }, wait); } });
  define(H, A("app/admin/DevicePolicyManager"), { isAdminActive: (s, a, vm) => phone(vm).asked.has("admin"), isDeviceOwnerApp: () => false, isProfileOwnerApp: () => false, lockNow: (s, a, vm) => phone(vm).log("lock", "Locked the screen", "", 1), wipeData: (s, a, vm) => phone(vm).log("ransom", "Tried to erase the phone", "", vm.world.pressing ? 1 : 3), resetPassword: (s, a, vm) => { phone(vm).log("ransom", "Tried to change the screen lock password", "", vm.world.pressing ? 1 : 3); return true; }, getActiveAdmins: () => list(), getStorageEncryptionStatus: () => 3 });
  define(H, A("app/PendingIntent"), Object.fromEntries([["getActivity", "activity"], ["getBroadcast", "receiver"], ["getService", "service"], ["getForegroundService", "service"], ["getActivities", "activity"]].map(([n, kind]) => [n, (s, a, vm) => make(A("app/PendingIntent"), "pending", { kind, intent: a[2] instanceof JArray ? items(vm, a[2])[0] : a[2] })])));
  const alarm = (s, a, vm) => { const pending = a.find((v) => v?.kind === "pending"); if (!pending) return; const at = Number(a.find((v) => typeof v === "bigint") ?? 0n); const delay = at > vm.world.startTime ? at - vm.world.startTime - vm.now : at - vm.now; wait(vm, () => firePending(vm, pending), Math.max(1000, delay)); };
  define(H, A("app/AlarmManager"), { set: alarm, setExact: alarm, setExactAndAllowWhileIdle: alarm, setAndAllowWhileIdle: alarm, setRepeating: alarm, setInexactRepeating: alarm, setWindow: alarm, setAlarmClock: () => {}, cancel: () => {}, canScheduleExactAlarms: () => true });
  define(H, A("content/ClipboardManager"), { getPrimaryClip: () => new JObject(A("content/ClipData")), hasPrimaryClip: () => true, getText: (s, a, vm) => { phone(vm).open("clipboard"); return phone(vm).clipboard; }, setPrimaryClip: (s, a, vm) => { if (a[0]?.clipText) phone(vm).copied(a[0].clipText); }, setText: (s, a, vm) => phone(vm).copied(plain(vm, a[0])), addPrimaryClipChangedListener: (s, a, vm) => { vm.world.clipWatchers.push(a[0]); }, removePrimaryClipChangedListener: () => {}, getPrimaryClipDescription: () => new JObject(A("content/ClipDescription")) });
  define(H, A("content/ClipData"), { newPlainText: (s, a, vm) => { const c = new JObject(A("content/ClipData")); c.clipText = plain(vm, a[1]); return c; }, getItemCount: () => 1, getItemAt: (s) => { const i = new JObject(A("content/ClipData$Item")); i.clipText = s.clipText; return i; } });
  const clip = (s, a, vm) => { if (s.clipText) return s.clipText; phone(vm).open("clipboard"); return phone(vm).clipboard; };
  define(H, A("content/ClipData$Item"), { getText: clip, coerceToText: clip });
  define(H, A("net/ConnectivityManager"), { getActiveNetworkInfo: () => new JObject(A("net/NetworkInfo")), getNetworkInfo: () => new JObject(A("net/NetworkInfo")), getActiveNetwork: () => new JObject(A("net/Network")), getAllNetworks: () => new JArray("[Landroid/net/Network;", [new JObject(A("net/Network"))]), getNetworkCapabilities: () => new JObject(A("net/NetworkCapabilities")), registerNetworkCallback: (s, a, vm) => { const c = a.find((v) => v?.cls); if (c) mainRun(vm, c, "onAvailable", [new JObject(A("net/Network"))]); }, registerDefaultNetworkCallback: (s, a, vm) => mainRun(vm, a[0], "onAvailable", [new JObject(A("net/Network"))]), isActiveNetworkMetered: () => false });
  define(H, A("net/NetworkInfo"), { isConnected: () => true, isConnectedOrConnecting: () => true, isAvailable: () => true, getType: () => 1, getTypeName: () => "WIFI", isRoaming: () => false });
  define(H, A("net/NetworkCapabilities"), { hasCapability: () => true, hasTransport: (s, a) => a[0] === 1, getLinkDownstreamBandwidthKbps: () => 50000 });
  const HOME_NETWORK = Object.entries({ ipAddress: 0x6401a8c0, gateway: 0x0101a8c0, netmask: 0x00ffffff, dns1: 0x0101a8c0, serverAddress: 0x0101a8c0, leaseDuration: 86400 });
  define(H, A("net/wifi/WifiManager"), { getDhcpInfo: () => { const info = new JObject(A("net/DhcpInfo")); for (const [name, value] of HOME_NETWORK) info.set(name, value); return info; }, getConnectionInfo: () => new JObject(A("net/wifi/WifiInfo")), isWifiEnabled: () => true, getScanResults: () => list() });
  define(H, A("net/wifi/WifiInfo"), { getSSID: () => "\"Home\"", getMacAddress: () => "02:00:00:00:00:00", getIpAddress: () => 0x6401a8c0, getBSSID: () => "02:00:00:00:00:00", getRssi: () => -50 });
  define(H, A("location/LocationManager"), { getLastKnownLocation: (s, a, vm) => { need(vm, "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"); phone(vm).log("look", "Looked up where you are", "", 0); return new JObject(A("location/Location")); }, isProviderEnabled: () => true, getProviders: () => list(["gps", "network"]), getBestProvider: () => "gps" });
  define(H, A("location/Location"), { getLatitude: () => 40.7128, getLongitude: () => -74.006, getAccuracy: () => 12, getTime: () => 1766600000000n, getProvider: () => "gps" });
  const record = (title, id = "recording") => (s, a, vm) => { phone(vm).record(id, title); };
  const keepSound = (s, a, vm) => { if (s.soundFile) phone(vm).files.set(phone(vm).path(s.soundFile), { data: RECORDING }); };
  const takePicture = (s, a, vm) => { phone(vm).record("camera", "Took a picture with the camera"); const listener = a.findLast((v) => v instanceof JObject); if (listener) wait(vm, () => mainRun(vm, listener, "onPictureTaken", [vm.bytes(CAMERA), s]), 300); };
  define(H, A("media/MediaRecorder"), { setOutputFile: (s, a) => { s.soundFile = typeof a[0] === "string" ? a[0] : a[0]?.kind === "file" ? a[0].n : a[0]?.soundPath ?? null; }, start: (s, a, vm) => { phone(vm).record("recording", "Started to record sound or video"); keepSound(s, a, vm); }, stop: keepSound, getMaxAmplitude: () => 900 });
  define(H, A("media/AudioRecord"), { startRecording: record("Started to record sound"), read: (s, a, vm) => { const size = typeof a[2] === "number" ? a[2] : a[0]?.data?.length ?? 0; if ((s.reads = (s.reads ?? 0) + 1) > 60) return vm.wait(() => false, Infinity, () => -3); if (a[0]?.data?.BYTES_PER_ELEMENT === 1) unsigned(a[0]).set(RECORDING.subarray(0, Math.min(size, RECORDING.length, a[0].data.length - (a[1] ?? 0))), a[1] ?? 0); return vm.wait(() => false, 20, () => size); }, getState: () => 1, getMinBufferSize: () => 4096, getRecordingState: () => 3 });
  define(H, A("hardware/Camera"), { open: () => new JObject(A("hardware/Camera")), getNumberOfCameras: () => 2, takePicture });
  define(H, A("app/ActivityManager"), { getRunningAppProcesses: (s, a, vm) => { const p = new JObject(A("app/ActivityManager$RunningAppProcessInfo")); p.set("processName", vm.world.manifest.packageName); p.set("pid", 4242); p.set("importance", 100); return list([p]); }, getRunningServices: () => list(), getRunningTasks: () => list(), getAppTasks: () => list(), getMemoryClass: () => 256, getLargeMemoryClass: () => 512, isLowRamDevice: () => false, isUserAMonkey: (s, a, vm) => false });
  define(H, A("app/KeyguardManager"), { isKeyguardLocked: () => false, isDeviceSecure: () => true, isKeyguardSecure: () => true });
  define(H, A("os/PowerManager"), { newWakeLock: () => new JObject(A("os/PowerManager$WakeLock")), isInteractive: () => true, isScreenOn: () => true, isIgnoringBatteryOptimizations: (s, a, vm) => phone(vm).asked.has("battery"), isPowerSaveMode: () => false });
  define(H, A("app/NotificationManager"), { areNotificationsEnabled: () => true, isNotificationListenerAccessGranted: (s, a, vm) => Boolean(vm.world.listener), isNotificationPolicyAccessGranted: () => false, getActiveNotifications: () => new JArray("[Landroid/service/notification/StatusBarNotification;", []), getImportance: () => 3 });
  define(H, A("view/accessibility/AccessibilityManager"), { isEnabled: (s, a, vm) => Boolean(vm.world.accessibility), getEnabledAccessibilityServiceList: (s, a, vm) => list(vm.world.accessibility ? [make(A("accessibilityservice/AccessibilityServiceInfo"), "helper", null)] : []), getInstalledAccessibilityServiceList: () => list(), isTouchExplorationEnabled: () => false });
  define(H, A("app/usage/UsageStatsManager"), { queryUsageStats: () => list(), queryAndAggregateUsageStats: () => newMap() });
  define(H, A("app/AppOpsManager"), { checkOpNoThrow: () => 0, unsafeCheckOpNoThrow: () => 0, noteOpNoThrow: () => 0 });
  define(H, A("app/DownloadManager"), { enqueue: (s, a, vm) => { phone(vm).send(a[0]?.n ?? "", ""); return 1n; }, query: () => cursor([]) });
  define(H, A("app/DownloadManager$Request"), { "<init>": init("request", (a, vm) => plain(vm, a[0])) });
  define(H, A("os/Environment"), { getExternalStorageDirectory: (s, a, vm) => fileObject(vm, STORAGE), getExternalStoragePublicDirectory: (s, a, vm) => fileObject(vm, `${STORAGE}/${a[0]}`), getExternalStorageState: () => "mounted", getDataDirectory: (s, a, vm) => fileObject(vm, "/data"), getRootDirectory: (s, a, vm) => fileObject(vm, "/system"), getDownloadCacheDirectory: (s, a, vm) => fileObject(vm, "/data/cache"), isExternalStorageManager: (s, a, vm) => permissionHeld(vm, "MANAGE_EXTERNAL_STORAGE") });
  define(H, A("os/Process"), { myPid: () => 4242, myUid: () => 10234, myTid: () => 4242, killProcess: () => {}, is64Bit: () => true, setThreadPriority: () => {}, getElapsedCpuTime: (s, a, vm) => BigInt(Math.trunc(vm.now)), myUserHandle: () => new JObject(A("os/UserHandle")) });
  define(H, A("os/SystemClock"), { elapsedRealtime: (s, a, vm) => BigInt(Math.trunc(vm.tick() + 9e6)), uptimeMillis: (s, a, vm) => BigInt(Math.trunc(vm.tick() + 9e6)), elapsedRealtimeNanos: (s, a, vm) => BigInt(Math.trunc((vm.tick() + 9e6) * 1e6)), currentThreadTimeMillis: (s, a, vm) => BigInt(Math.trunc(vm.now)), sleep: (s, a, vm) => vm.wait(() => false, Number(a[0])) });
  define(H, A("os/Debug"), { isDebuggerConnected: () => false, waitingForDebugger: () => false });
  define(H, A("os/SystemProperties"), { get: (s, a) => pick(a[0], { "ro.product.model": "Pixel 7", "ro.debuggable": "0", "ro.secure": "1", "ro.kernel.qemu": "0", "ro.hardware": "panther" }) ?? a[1] ?? "", getInt: (s, a) => a[1] ?? 0 });
  define(H, A("os/Looper"), { getMainLooper: (s, a, vm) => vm.world.looper(true), myLooper: (s, a, vm) => vm.world.looper(false), prepare: () => {}, prepareMainLooper: () => {}, loop: () => {}, quit: () => {}, quitSafely: () => {}, getThread: (s, a, vm) => (s.worker ? make(J("lang/Thread"), "thread", { name: "worker" }) : vm.world.mainThread), isCurrentThread: (s, a, vm) => vm.world.looper(false) === s, myQueue: () => new JObject(A("os/MessageQueue")), getQueue: () => new JObject(A("os/MessageQueue")) });
  define(H, A("os/MessageQueue"), { addIdleHandler: (s, a, vm) => { wait(vm, () => mainRun(vm, a[0], "queueIdle")); } });
  define(H, A("os/Handler"), {
    "<init>": init("handler", (a, vm) => ({ looper: a.find((v) => v?.type === A("os/Looper")) ?? vm.world.looper(false), callback: a.find((v) => v instanceof JObject && v.type !== A("os/Looper")) ?? null })), createAsync: (s, a, vm) => make(A("os/Handler"), "handler", { looper: a[0], callback: null }), getLooper: (s) => s.n?.looper ?? null,
    post: (s, a, vm) => { wait(vm, () => handlerRun(vm, s, a[0], "run", [])).tag = { handler: s, run: a[0] }; return true; }, postDelayed: (s, a, vm) => { const at = Number(a.at(-1)); wait(vm, () => handlerRun(vm, s, a[0], "run", []), at).tag = { handler: s, run: a[0] }; return true; }, postAtTime: (s, a, vm) => { wait(vm, () => handlerRun(vm, s, a[0], "run", []), 1).tag = { handler: s, run: a[0] }; return true; }, postAtFrontOfQueue: (s, a, vm) => { wait(vm, () => handlerRun(vm, s, a[0], "run", [])); return true; },
    removeCallbacks: (s, a, vm) => vm.cancel((t) => t.tag?.handler === s && t.tag.run === a[0]), removeCallbacksAndMessages: (s, a, vm) => vm.cancel((t) => t.tag?.handler === s), removeMessages: (s, a, vm) => vm.cancel((t) => t.tag?.handler === s && t.tag.message?.get("what") === a[0]), hasMessages: (s, a, vm) => vm.tasks.some((t) => t.tag?.handler === s && t.tag.message?.get("what") === a[0]),
    sendMessage: (s, a, vm) => deliver(vm, s, a[0], 0), sendMessageDelayed: (s, a, vm) => deliver(vm, s, a[0], a[1]), sendMessageAtTime: (s, a, vm) => deliver(vm, s, a[0], Number(a[1]) - 9e6 - vm.now), sendEmptyMessage: (s, a, vm) => deliver(vm, s, newMessage([a[0]]), 0), sendEmptyMessageDelayed: (s, a, vm) => deliver(vm, s, newMessage([a[0]]), a[1]), sendMessageAtFrontOfQueue: (s, a, vm) => deliver(vm, s, a[0], 0), dispatchMessage: (s, a, vm) => vm.invoke(s, "handleMessage", [a[0]]), obtainMessage: (s, a) => newMessage([...a], s), handleMessage: () => {},
  });
  define(H, A("os/Message"), { obtain: (s, a) => { const handler = a[0]?.kind === "handler" || a[0]?.cls ? a[0] : null; const m = newMessage(a.slice(handler ? 1 : 0), handler); const run = a.find((v, i) => i > 0 && v?.cls); if (run) m.callback = run; return m; }, sendToTarget: (s, a, vm) => { const t = s.get("target"); if (t) deliver(vm, t, s, 0); }, getData: (s) => (s.bag ??= makeBundle()), setData: (s, a) => { s.bag = a[0]; }, peekData: (s) => s.bag ?? null, getTarget: (s) => s.get("target") ?? null, setTarget: (s, a) => { s.set("target", a[0]); }, recycle: () => {}, setAsynchronous: () => {}, getCallback: (s) => s.callback ?? null, getWhen: () => 0n });
  define(H, A("os/AsyncTask"), {
    execute: (s, a, vm) => runAsync(vm, s, a[0]), executeOnExecutor: (s, a, vm) => runAsync(vm, s, a[1]), publishProgress: (s, a, vm) => mainRun(vm, s, "onProgressUpdate", [a[0]]), isCancelled: () => false, cancel: () => false, getStatus: () => null, get: (s, a, vm) => vm.wait(() => s.asyncDone, 60000, () => s.asyncValue ?? null),
  });
  define(H, A("os/CountDownTimer"), { "<init>": (s, a) => { s.timer = [Number(a[0]), Number(a[1])]; }, start: (s, a, vm) => { const [total, step] = s.timer ?? [1000, 1000]; for (let at = 0, i = 0; at < total && i < 5; at += Math.max(100, step), i++) wait(vm, () => mainRun(vm, s, "onTick", [BigInt(total - at)]), at).tag = { timer: s }; wait(vm, () => mainRun(vm, s, "onFinish"), total).tag = { timer: s }; return s; }, cancel: (s, a, vm) => vm.cancel((t) => t.tag?.timer === s) });
  define(H, A("content/res/Resources"), { getString: (s, a, vm) => resourceText(vm, a), getText: (s, a, vm) => resourceText(vm, a), getStringArray: (s, a, vm) => texts(vm.world.entries(a[0]).map((v) => (typeof v === "string" ? v : v?.reference ? vm.world.resource(v.reference) : String(v)))), getTextArray: (s, a, vm) => texts(vm.world.entries(a[0]).map((v) => (typeof v === "string" ? v : ""))), getIntArray: (s, a, vm) => { const values = vm.world.entries(a[0]), out = vm.newArray("[I", values.length); values.forEach((v, i) => { out.data[i] = Number(v) | 0; }); return out; }, getIdentifier: (s, a, vm) => vm.world.identifier(String(a[0] ?? ""), a[1]),  openRawResource: (s, a, vm) => { const data = vm.world.packageFile(vm.world.resource(a[0])); if (!data) throw vm.error(A("content/res/Resources$NotFoundException"), String(a[0])); return inputStream(data); }, getSystem: () => make(A("content/res/Resources"), "", null), getInteger: (s, a, vm) => Number(vm.world.setting(a[0])) | 0, getBoolean: (s, a, vm) => vm.world.setting(a[0]) === true, getDimension: () => 16, getDimensionPixelSize: () => 44, getDimensionPixelOffset: () => 44, getColor: () => 0, getResourceName: (s, a, vm) => { const known = vm.world.table?.nameOf(a[0] >>> 0); return `${vm.world.manifest.packageName}:${known?.type ?? "id"}/${known?.name ?? "item"}`; }, getResourceEntryName: (s, a, vm) => vm.world.table?.nameOf(a[0] >>> 0)?.name ?? "item", getResourceTypeName: (s, a, vm) => vm.world.table?.nameOf(a[0] >>> 0)?.type ?? "id", getResourcePackageName: (s, a, vm) => vm.world.manifest.packageName, getQuantityString: (s, a, vm) => resourceText(vm, a), getAssets: () => make(A("content/res/AssetManager"), "", null) });
  const given = (s, a) => a[1], own = (s, a) => s.n?.own?.[a[0]] ?? null;
  const number = (s, a) => { const value = own(s, a); return typeof value === "number" ? value | 0 : a[1]; };
  const words = (s, a, vm) => { const value = own(s, a); return value === null ? null : typeof value === "object" ? vm.world.resource(value.reference) : String(value); };
  define(H, A("content/res/TypedArray"), { hasValue: (s, a) => !s.n?.own || own(s, a) !== null, getResourceId: (s, a) => { const value = own(s, a); return value?.reference ? value.reference | 0 : a[1]; }, getInt: number, getInteger: number, getBoolean: (s, a) => { const value = own(s, a); return typeof value === "boolean" ? value : s.n?.size > 100 ? true : a[1]; }, getColor: given, getDimension: given, getDimensionPixelSize: given, getDimensionPixelOffset: given, getFloat: given, getLayoutDimension: given, getString: words, getText: words, getNonResourceString: words, getColorStateList: () => null, getDrawable: () => null, length: () => 0, getIndexCount: () => 0 });
  const tag = (s) => (s.n?.events[s.n.at]?.[0] === 2 ? s.n.events[s.n.at][1] : null);
  const attribute = (s, a) => { const node = tag(s); if (!node) return null; const value = a.length > 1 ? node.attributes.get(String(a[1])) : [...node.attributes.values()][a[0]]; return value ?? null; };
  const spelled = (value) => (value === null ? null : typeof value === "object" ? `@${value.reference}` : String(value));
  const step = (s) => { if (!s.n) return 1; s.n.at = Math.min(s.n.at + 1, s.n.events.length - 1); return s.n.events[s.n.at][0]; };
  const xmlCalls = {
    next: step, nextToken: step, nextTag: step, getEventType: (s) => s.n?.events[s.n.at][0] ?? 1, getName: (s) => s.n?.events[s.n.at][1]?.name ?? null, getDepth: (s) => s.n?.events[s.n.at][2] ?? 0, getText: (s) => s.n?.events[s.n.at][1]?.value ?? null, close: () => null, setInput: (s, a, vm) => { const events = pullEvents(typeof a[0] === "string" ? a[0] : decode(readAll(vm, a[0]))); if (events.at(-1)[0] !== 1) events.push([1, null, 0]); s.n = { events, at: 0 }; }, setFeature: () => {}, isWhitespace: (s) => !/\S/.test(s.n?.events[s.n.at][1]?.value ?? ""), nextText: (s) => { let text = ""; while (step(s) === 4) text += s.n.events[s.n.at][1]?.value ?? ""; return text; },
    getAttributeCount: (s) => tag(s)?.attributes.size ?? -1, getAttributeName: (s, a) => [...(tag(s)?.attributes.keys() ?? [])][a[0]] ?? null, getAttributeNamespace: () => "", getAttributeValue: (s, a) => spelled(attribute(s, a)),
    getAttributeResourceValue: (s, a) => { const value = attribute(s, a); return value?.reference ?? a.at(-1) ?? 0; }, getAttributeIntValue: (s, a) => { const value = attribute(s, a); return typeof value === "number" ? value | 0 : a.at(-1) ?? 0; }, getAttributeBooleanValue: (s, a) => { const value = attribute(s, a); return typeof value === "boolean" ? value : Boolean(a.at(-1)); }, isEmptyElementTag: () => false, getLineNumber: () => 1, getPositionDescription: () => "",
  };
  for (const owner of ["Lorg/xmlpull/v1/XmlPullParser;", A("content/res/XmlResourceParser"), A("util/AttributeSet")]) define(H, owner, xmlCalls);
  const newPull = () => new JObject("Lorg/xmlpull/v1/XmlPullParser;");
  define(H, A("util/Xml"), { newPullParser: newPull });
  define(H, "Lorg/xmlpull/v1/XmlPullParserFactory;", { newInstance: () => new JObject("Lorg/xmlpull/v1/XmlPullParserFactory;"), newPullParser: newPull });
  const openXml = (s, a, vm) => {
    const data = vm.world.packageFile(vm.world.resource(a[0]));
    const events = [[0, null, 0]];
    const walk = (node, depth) => { for (const child of node.children) { events.push([2, child, depth]); walk(child, depth + 1); events.push([3, child, depth]); } };
    const parsed = data && parseXml(data);
    if (parsed) walk(parsed.root, 1);
    events.push([1, null, 0]);
    return make(A("content/res/XmlResourceParser"), "", { events, at: 0 });
  };
  define(H, A("content/res/Resources"), { getDrawable: (s, a, vm) => picture(vm, a[0]), getDrawableForDensity: (s, a, vm) => picture(vm, a[0]), getXml: openXml, getLayout: openXml, getAnimation: openXml });
  const PLAIN_NAMES = new Map([[0x01010001, "label"], [0x01010003, "name"], [0x010100d0, "id"], [0x0101014f, "text"], [0x010101ed, "defaultValue"], [0x01010150, "hint"]]);
  const styled = (s, a, vm) => {
    const node = a.map((v) => (v instanceof JObject && Array.isArray(v.n?.events) ? tag(v) : null)).find(Boolean), ids = a.find((v) => v?.type === "[I");
    const own = node && ids ? [...ids.data].map((id) => node.attributes.get(PLAIN_NAMES.get(id) ?? vm.world.table?.nameOf(id >>> 0)?.name ?? "") ?? null) : null;
    return make(A("content/res/TypedArray"), "", { size: Math.max(0, ...a.map((value) => value?.data?.length ?? 0)), own });
  };
  for (const owner of [A("content/Context"), A("content/res/Resources"), A("content/res/Resources$Theme")]) define(H, owner, { obtainStyledAttributes: styled });
  define(H, A("content/res/AssetManager"), { open: (s, a, vm) => { const data = vm.world.packageFile(`assets/${a[0]}`); if (!data) throw vm.error(J("io/FileNotFoundException"), a[0]); return inputStream(data, A("content/res/AssetManager$AssetInputStream")); }, list: (s, a, vm) => { const root = `assets/${a[0] ? `${a[0]}/` : ""}`; return texts([...new Set(vm.world.names().filter((n) => n.startsWith(root)).map((n) => n.slice(root.length).split("/")[0]))]); }, openFd: (s, a, vm) => { throw vm.error(J("io/FileNotFoundException"), a[0]); }, close: () => {} });
  define(H, A("webkit/WebView"), { postUrl: (s, a, vm) => phone(vm).send(a[0], unsigned(a[1])), getSettings: () => new JObject(A("webkit/WebSettings")), canGoBack: () => false });
  pageCalls(define, H, plain);
  define(H, A("webkit/WebSettings"), { getUserAgentString: () => "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/121.0 Mobile Safari/537.36", getDefaultUserAgent: () => "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36" });
  define(H, A("view/View"), { setOnClickListener: (s, a, vm) => { if (a[0]) pushClick(vm, { view: s, object: a[0] }); }, post: (s, a, vm) => { wait(vm, () => mainRun(vm, a[0], "run")); return true; }, postDelayed: (s, a, vm) => { wait(vm, () => mainRun(vm, a[0], "run"), Number(a[1])); return true; }, getId: (s) => s.viewId ?? 1, setId: (s, a, vm) => { s.viewId = a[0]; if (a[0] > 0) vm.world.views.set(a[0], s); }, findViewById: (s, a, vm) => viewWithId(vm, a[0]), getVisibility: () => 0, isShown: () => true, getWidth: () => 1080, getHeight: () => 2400, getContext: (s, a, vm) => vm.world.activity ?? vm.world.app, getTag: (s) => s.tag ?? null, setTag: (s, a) => { s.tag = a.at(-1); }, performClick: () => true, isEnabled: () => true, isAttachedToWindow: (s) => isAttached(s), inflate: (s, a, vm) => { showLayout(vm, a[1]); return view(vm); }, getChildCount: (s) => (s.inner || s.emptied ? 0 : 1), removeViewAt: (s) => { s.emptied = true; }, removeAllViews: (s) => { s.emptied = true; }, removeView: (s) => { s.emptied = true; }, getChildAt: (s, a, vm) => { const child = view(vm); child.inner = true; return child; }, "<init>": () => {} });
  const VIEW_NUMBERS = ["getPaddingLeft", "getPaddingTop", "getPaddingRight", "getPaddingBottom", "getPaddingStart", "getPaddingEnd", "getSystemUiVisibility", "getScrollX", "getScrollY", "getLeft", "getTop", "getMinimumHeight", "getMinimumWidth"];
  define(H, A("view/View"), { ...Object.fromEntries(VIEW_NUMBERS.map((n) => [n, () => 0])), getMeasuredWidth: () => 1080, getMeasuredHeight: () => 2400, isLaidOut: () => true, isAttachedToWindow: (s) => isAttached(s), isEnabled: () => true, performClick: (s, a, vm) => { const click = vm.world.clicks.find((c) => c.view === s); if (click) mainRun(vm, click.object, click.method ?? "onClick", [s]); return true; }, callOnClick: () => true, inflate: (s, a, vm) => inflated(vm, a[1]), postOnAnimation: (s, a, vm) => { wait(vm, () => mainRun(vm, a[0], "run"), 16); }, postOnAnimationDelayed: (s, a, vm) => { wait(vm, () => mainRun(vm, a[0], "run"), Number(a[1])); }, removeCallbacks: () => true, setTag: (s, a) => { (s.tags ??= new Map()).set(a.length > 1 ? a[0] : "", a.at(-1)); }, getTag: (s, a) => s.tags?.get(a.length ? a[0] : "") ?? null, getRootView: (s, a, vm) => { let top = s; for (let i = 0; top.parentView && i < 60; i++) top = top.parentView; return top.inWindow || top === vm.world.decor ? decorOf(vm) : top; }, getParent: (s, a, vm) => s.parentView ?? (s.inWindow && s !== vm.world.decor ? decorOf(vm) : null), getLayoutParams: (s) => (s.place ??= new JObject(A("view/ViewGroup$MarginLayoutParams"))), setLayoutParams: (s, a) => { s.place = a[0]; }, setOnLongClickListener: (s, a, vm) => { if (a[0]) pushClick(vm, { view: s, object: a[0], method: "onLongClick" }); } });
  define(H, A("view/ViewGroup"), { getChildCount: (s) => (s.children?.length ?? 0) + (s.inner ? 1 : 0), getChildAt: (s, a, vm) => s.children?.[a[0]] ?? (s.inner && a[0] === (s.children?.length ?? 0) ? view(vm) : null), addView: (s, a, vm) => { if (a[0] instanceof JObject && (s.children ??= []).length < 200) { s.children.push(a[0]); a[0].parentView = s; attachView(vm, a[0]); } }, removeAllViews: (s) => { s.children = []; s.inner = false; }, removeViewAt: (s, a) => { if (s.children?.length > a[0]) s.children.splice(a[0], 1); else s.inner = false; }, removeView: (s, a) => { if (s.children?.includes(a[0])) s.children = s.children.filter((v) => v !== a[0]); else s.inner = false; }, indexOfChild: (s, a) => (s.children ?? []).indexOf(a[0]) });
  define(H, A("widget/AdapterView"), { setOnItemClickListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onItemClick", args: [s, view(vm), 0, 0n] }); }, setAdapter: (s, a) => { s.adapter = a[0]; }, getAdapter: (s) => s.adapter ?? null, getSelectedItemPosition: () => 0, getSelectedItem: (s, a, vm) => (s.adapter ? vm.invoke(s.adapter, "getItem", [0]) : null), getItemAtPosition: (s, a, vm) => (s.adapter ? vm.invoke(s.adapter, "getItem", [a[0]]) : null) });
  define(H, ["Landroidx/viewbinding/ViewBindings;"], { findChildViewById: (s, a, vm) => viewWithId(vm, a[1]) });
  define(H, A("widget/CompoundButton"), { isChecked: (s) => Boolean(s.checked), setChecked: (s, a) => { s.checked = Boolean(a[0]); }, setOnCheckedChangeListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onCheckedChanged", args: [s, 1] }); } });
  define(H, A("preference/Preference"), { setOnPreferenceClickListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onPreferenceClick", args: [s] }); } });
  define(H, A("view/Window"), { getDecorView: (s, a, vm) => decorOf(vm), findViewById: (s, a, vm) => (a[0] === CONTENT ? contentOf(vm, s) : viewWithId(vm, a[0])), setContentView: (s, a, vm) => { if (a[0] instanceof JObject) { a[0].inWindow = true; attachView(vm, a[0]); } else showLayout(vm, a[0]); }, getCallback: (s, a, vm) => vm.world.activity, getAttributes: () => new JObject(A("view/WindowManager$LayoutParams")), getLayoutInflater: () => service("layout_inflater"), getContext: (s, a, vm) => vm.world.activity ?? vm.world.app });
  define(H, ["Landroidx/compose/runtime/ParcelableSnapshotMutableState;", "Landroidx/compose/runtime/SnapshotMutableStateImpl;", ...["Int", "Long", "Float", "Double"].flatMap((n) => [`Landroidx/compose/runtime/ParcelableSnapshotMutable${n}State;`, `Landroidx/compose/runtime/SnapshotMutable${n}StateImpl;`])], { "<init>": init("state", (a) => a[0] ?? null) });
  KINDS.set("state", new Map(["", "Int", "Long", "Float", "Double"].flatMap((n) => [[`get${n}Value`, (s) => s.n], [`set${n}Value`, (s, a) => { s.n = a[0]; }]])));
  define(H, A("widget/EditText"), { setInputType: (s, a) => { s.entry = a[0]; }, setHint: (s, a, vm) => { s.hint = typeof a[0] === "number" ? vm.world.resource(a[0]) : plain(vm, a[0]); } });
  define(H, A("widget/TextView"), { getText: (s, a, vm) => s.label || (vm.world.pressing && isEntry(s) ? typedInto(vm, s) : s.label ?? ""), setText: (s, a, vm) => { s.label = typeof a[0] === "number" ? resourceText(vm, [a[0]]) : plain(vm, a[0]); }, length: (s) => (s.label ?? "").length });
  define(H, A("text/TextUtils"), { isEmpty: (s, a, vm) => a[0] === null || plain(vm, a[0]) === "", equals: (s, a, vm) => plain(vm, a[0]) === plain(vm, a[1]), join: (s, a, vm) => items(vm, a[1]).map((v) => show(vm, v)).join(plain(vm, a[0])), split: (s, a) => texts(String(a[0]).split(a[1])), isDigitsOnly: (s, a, vm) => /^\d*$/.test(plain(vm, a[0])), htmlEncode: (s, a) => a[0], concat: (s, a, vm) => items(vm, a[0]).map((v) => show(vm, v)).join("") });
  define(H, A("text/Html"), { fromHtml: (s, a) => String(a[0] ?? "").replace(/<[^>]*>/g, "") });
  define(H, A("view/LayoutInflater"), { inflate: (s, a, vm) => { const root = inflated(vm, a[0]); if (!(a[1] instanceof JObject) || a[2] === 0) return root; if (!a[1].cls) (a[1].children ??= []).push(root); return a[1]; }, createView: (s, a, vm) => { const type = typeFrom(plain(vm, a[0])); return vm.find(type) ? buildView(vm, { name: a[0], attributes: new Map(), children: [] }) : view(vm, widgetType(String(a[0]).split(".").pop())); }, from: () => service("layout_inflater"), cloneInContext: (s) => s });
  define(H, A("view/WindowManager"), { addView: (s, a, vm) => { const type = a[1]?.get?.("type") ?? 0; if (type >= 2000) phone(vm).log("overlay", "Drew over other apps", `window type ${type}`, 1); if (a[0] instanceof JObject) { a[0].inWindow = true; attachView(vm, a[0]); } }, getDefaultDisplay: () => new JObject(A("view/Display")), removeView: () => {} });
  define(H, A("view/WindowManager$LayoutParams"), { "<init>": (s, a) => { const numbers = a.filter((v) => typeof v === "number"); s.set("type", numbers.length >= 5 ? numbers.at(-3) : numbers.length === 3 || numbers.length === 1 ? numbers[0] : 0); } });
  define(H, A("widget/Toast"), { makeText: (s, a, vm) => { phone(vm).print(`${typeof a[1] === "number" ? resourceText(vm, [a[1]]) : plain(vm, a[1])}\n`); return new JObject(A("widget/Toast")); } });
  define(H, A("util/Log"), Object.fromEntries(["d", "i", "w", "e", "v", "wtf", "println"].map((n) => [n, (s, a, vm) => { phone(vm).print(`${plain(vm, a[0])}: ${plain(vm, a[1])}\n`.slice(0, 500)); return 0; }]).concat([["isLoggable", () => false], ["getStackTraceString", (s, a, vm) => plain(vm, a[0])]])));
  const dialog = ["android/app/AlertDialog$Builder", "androidx/appcompat/app/AlertDialog$Builder", "android/support/v7/app/AlertDialog$Builder", "com/google/android/material/dialog/MaterialAlertDialogBuilder"].map((n) => `L${n};`);
  const choose = (vm, object, which) => { if (object instanceof JObject) pushClick(vm, { object, args: [new JObject(A("app/AlertDialog")), which] }); };
  define(H, [A("app/Dialog"), "Landroidx/appcompat/app/AlertDialog;", "Landroid/support/v7/app/AlertDialog;"], { setButton: (s, a, vm) => choose(vm, a.at(-1), typeof a[0] === "number" ? a[0] : -1), setButton2: (s, a, vm) => choose(vm, a[1], -2), setButton3: (s, a, vm) => choose(vm, a[1], -3), findViewById: (s, a, vm) => viewWithId(vm, a[0]), setContentView: (s, a, vm) => { showLayout(vm, a[0]); }, getButton: (s, a, vm) => view(vm, A("widget/Button")), getWindow: (s) => (s.window ??= new JObject(A("view/Window"))), getContext: (s, a, vm) => vm.world.activity ?? vm.world.app, isShowing: () => false });
  define(H, dialog, { setPositiveButton: chain((s, a, vm) => choose(vm, a[1], -1)), setNegativeButton: chain((s, a, vm) => choose(vm, a[1], -2)), setNeutralButton: chain((s, a, vm) => choose(vm, a[1], -3)), setItems: chain((s, a, vm) => choose(vm, a[1], 0)), setSingleChoiceItems: chain((s, a, vm) => choose(vm, a.at(-1), 0)), setAdapter: chain((s, a, vm) => choose(vm, a[1], 0)), setView: chain((s, a, vm) => { if (typeof a[0] === "number") showLayout(vm, a[0]); }), create: () => new JObject(A("app/AlertDialog")), show: () => new JObject(A("app/AlertDialog")), getContext: (s, a, vm) => vm.world.activity ?? vm.world.app });
  define(H, A("graphics/BitmapFactory"), { decodeResource: () => new JObject(A("graphics/Bitmap")), decodeStream: () => new JObject(A("graphics/Bitmap")), decodeFile: () => new JObject(A("graphics/Bitmap")), decodeByteArray: () => new JObject(A("graphics/Bitmap")) });
  define(H, A("graphics/Bitmap"), { getWidth: () => 100, getHeight: () => 100, compress: (s, a, vm) => { vm.invoke(a[2], "write", [vm.bytes(encode("picture")), 0, 7]); return true; }, isRecycled: () => false });
  define(H, A("util/DisplayMetrics"), { "<init>": () => {} });
  define(H, A("content/pm/Signature"), { toByteArray: (s, a, vm) => vm.bytes(vm.world.certificate), toCharsString: (s, a, vm) => [...vm.world.certificate].map((b) => b.toString(16).padStart(2, "0")).join(""), hashCode: () => 0x5a5a5a });

  define(H, J("io/File"), { "<init>": init("file", (a, vm) => phone(vm).path(a.length > 1 && a[0] !== null ? `${a[0]?.n ?? a[0]}/${a[1]}` : a.length > 1 ? a[1] : a[0]?.n?.replace?.(/^file:\/\//, "") ?? a[0])), createTempFile: (s, a, vm) => { vm.temps = (vm.temps ?? 0) + 1; const f = fileObject(vm, `${a[2]?.n ?? `${phone(vm).home}/cache`}/${a[0]}${vm.temps}${a[1] ?? ".tmp"}`); phone(vm).write(f.n, new Uint8Array()); return f; }, listRoots: () => new JArray("[Ljava/io/File;", []) });
  define(H, J("io/FileInputStream"), { "<init>": (s, a, vm) => setInput(s, a[0]?.type === J("io/FileDescriptor") ? new Uint8Array() : phone(vm).readFile(vm, a[0]?.n ?? a[0])) });
  define(H, J("io/FileOutputStream"), { "<init>": (s, a, vm) => { s.kind = "out"; s.n = { chunks: [], size: 0, sink: a[0]?.type === J("io/FileDescriptor") ? () => {} : phone(vm).fileSink(vm, a[0]?.n ?? a[0], Boolean(a[1])) }; } });
  define(H, J("io/RandomAccessFile"), { "<init>": (s, a, vm) => { const path = a[0]?.n ?? a[0]; setInput(s, phone(vm).files.has(phone(vm).path(path)) || a[1] === "r" ? phone(vm).readFile(vm, path) : new Uint8Array()); }, seek: (s, a) => { s.n.at = Number(a[0]); }, getFilePointer: (s) => BigInt(s.n.at), length: (s) => BigInt(s.n.data.length), write: () => {}, setLength: () => {} });
  define(H, J("nio/channels/FileChannel"), { read: (s, a) => { const target = a[0].n; const size = Math.min(target.limit - target.at, s.n.data.length - s.n.at); if (size <= 0) return -1; target.data.set(s.n.data.subarray(s.n.at, s.n.at + size), target.at); target.at += size; s.n.at += size; return size; }, transferTo: (s, a, vm) => { const part = s.n.data.subarray(Number(a[0]), Number(a[0]) + Number(a[1])); vm.invoke(a[2], "write", [vm.bytes(part), 0, part.length]); return BigInt(part.length); }, transferFrom: (s, a, vm) => { const data = readAll(vm, a[0]); vm.invoke(s, "write", [vm.bytes(data), 0, data.length]); return BigInt(data.length); }, map: (s, a) => make("Ljava/nio/MappedByteBuffer;", "buffer", { data: s.n.data.slice(), at: 0, limit: s.n.data.length, little: false }), lock: () => new JObject("Ljava/nio/channels/FileLock;"), tryLock: () => new JObject("Ljava/nio/channels/FileLock;"), force: () => {}, close: () => {} });
  define(H, J("nio/file/Files"), { readAllBytes: (s, a, vm) => vm.bytes(phone(vm).readFile(vm, a[0].n)), write: (s, a, vm) => { phone(vm).write(a[0].n, unsigned(a[1]).slice()); return a[0]; }, exists: (s, a, vm) => phone(vm).files.has(a[0].n) || phone(vm).isFolder(a[0].n), newInputStream: (s, a, vm) => inputStream(phone(vm).readFile(vm, a[0].n)), newOutputStream: (s, a, vm) => outputStream(phone(vm).fileSink(vm, a[0].n)), createDirectories: (s, a, vm) => { phone(vm).folders.add(a[0].n); return a[0]; }, delete: (s, a, vm) => { phone(vm).remove(a[0].n); }, deleteIfExists: (s, a, vm) => phone(vm).remove(a[0].n), copy: (s, a, vm) => { if (a[0]?.kind === "in") phone(vm).write(a[1].n, readAll(vm, a[0]).slice()); return ref0(a); } });
  define(H, [J("nio/file/Paths"), J("nio/file/Path")], { get: (s, a, vm) => fileObject(vm, [plain(vm, a[0]), ...items(vm, a[1]).map((v) => plain(vm, v))].join("/")), of: (s, a, vm) => fileObject(vm, plain(vm, a[0])) });

  define(H, J("net/URL"), { "<init>": init("url", (a, vm) => { if (a[0] === null && a.length === 1) throw vm.error(J("net/MalformedURLException")); const text = typeof a[0] === "string" ? (a.length > 2 ? `${a[0]}://${a[1]}${a.at(-1)}` : a[0]) : `${partsOf(a[0]?.n).scheme}://${partsOf(a[0]?.n).host}${String(a[1]).startsWith("/") ? "" : "/"}${a[1]}`; if (!/^[a-z][\w+.-]*:/i.test(text)) throw vm.error(J("net/MalformedURLException"), `no protocol: ${text}`); return text; }), openConnection: (s) => (/^https?:/i.test(s.n) ? make(/^https:/i.test(s.n) ? "Ljavax/net/ssl/HttpsURLConnection;" : J("net/HttpURLConnection"), "http", { url: s.n, method: "GET", headers: new Map(), body: [], reply: null }) : make(J("net/URLConnection"), "http", { url: s.n, method: "GET", headers: new Map(), body: [], reply: new Uint8Array() })), openStream: (s, a, vm) => inputStream(vm.world.fetch(vm, "GET", s.n, new Uint8Array())), getContent: (s, a, vm) => inputStream(vm.world.fetch(vm, "GET", s.n, new Uint8Array())) });
  define(H, J("net/IDN"), { toASCII: (s, a) => a[0], toUnicode: (s, a) => a[0] });
  define(H, J("net/URLEncoder"), { encode: (s, a) => encodePart(a[0]).replace(/%20/g, "+") });
  define(H, J("net/URLDecoder"), { decode: (s, a) => safeDecode(String(a[0]).replace(/\+/g, " ")) });
  const socket = (vm, host, port, secure) => make(secure ? "Ljavax/net/ssl/SSLSocket;" : J("net/Socket"), "socket", { host, port, chunks: [], timer: null });
  const flushSocket = (vm, s) => { if (!s.n.chunks?.length) return; const data = concat(s.n.chunks); s.n.chunks = []; const head = binary(data.subarray(0, 3000)); const web = head.match(/^(?:GET|POST|PUT|PATCH|HEAD|DELETE) (\S+) HTTP\/1\.[01]\r?\n/); const host = head.match(/\r?\nhost:\s*([^\r\n]+)/i)?.[1]; vm.world.phone.send(web ? `${/443/.test(String(s.n.port)) ? "https" : "http"}://${host ?? s.n.host}${web[1]}` : `${s.n.host}:${s.n.port}`, data); };
  const SOCKET = { getOutputStream: (s, a, vm) => { const out = outputStream((bytes) => { s.n.chunks.push(bytes); }); out.n.flush = () => flushSocket(vm, s); out.n.close = () => flushSocket(vm, s); return out; }, getInputStream: (s, a, vm) => { const stream = make(J("io/InputStream"), "socketin", { socket: s, data: null }); return stream; }, connect: (s, a, vm) => { const to = a[0]?.n; if (to?.host) { s.n = { ...s.n, host: to.host, port: to.port }; } vm.world.phone.send(`${s.n.host}:${s.n.port}`, ""); }, close: (s, a, vm) => flushSocket(vm, s), isConnected: () => true, isClosed: () => false, isInputShutdown: () => false, isOutputShutdown: () => false, isBound: () => true, getInetAddress: (s) => make(J("net/InetAddress"), "address", s.n.host), getPort: (s) => s.n.port, getLocalPort: () => 40000, getSession: (s) => make("Ljavax/net/ssl/SSLSession;", "tls", s.n.host), getHandshakeSession: (s) => make("Ljavax/net/ssl/SSLSession;", "tls", s.n.host), startHandshake: () => {}, getSupportedProtocols: () => texts(["TLSv1.2", "TLSv1.3"]), getEnabledProtocols: () => texts(["TLSv1.2", "TLSv1.3"]), getSupportedCipherSuites: () => texts(["TLS_AES_128_GCM_SHA256", "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256"]), getEnabledCipherSuites: () => texts(["TLS_AES_128_GCM_SHA256", "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256"]), getApplicationProtocol: () => "http/1.1", getSoTimeout: () => 10000, getRemoteSocketAddress: (s) => make(J("net/InetSocketAddress"), "socketaddress", s.n) };
  KINDS.set("socket", new Map(Object.entries(SOCKET)));
  KINDS.set("socketin", new Map(Object.entries({ ...Object.fromEntries(["read", "available", "skip"].map((n) => [n, (s, a, vm, ref) => { flushSocket(vm, s.n.socket); if (!s.inner) s.inner = inputStream(socketReply()); return KINDS.get("in").get(n)(s.inner, a, vm, ref); }])), close: () => {} })));
  KINDS.set("tls", new Map(Object.entries({ getPeerCertificates: (s) => FAKE_HOST(s.n), getLocalCertificates: () => null, getCipherSuite: () => "TLS_AES_128_GCM_SHA256", getProtocol: () => "TLSv1.3", isValid: () => true, getPeerHost: (s) => s.n })));
  KINDS.set("certificate", new Map(Object.entries({ getSubjectAlternativeNames: (s) => list([list([box("I", 2), s.n]), list([box("I", 2), `*.${String(s.n).split(".").slice(1).join(".")}`])]), getEncoded: (s, a, vm) => vm.bytes(encode("certificate")), getSubjectX500Principal: () => new JObject("Ljavax/security/auth/x500/X500Principal;"), getSubjectDN: () => null, checkValidity: () => {}, verify: () => {} })));
  const numeric = (s) => (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s.n) ? s.n : s.n === "localhost" ? "127.0.0.1" : "203.0.113.7");
  KINDS.set("address", new Map(Object.entries({ getHostName: (s) => s.n, getHostAddress: (s) => numeric(s), getAddress: (s, a, vm) => vm.bytes(Uint8Array.from(numeric(s).split(".").map(Number))), isLoopbackAddress: (s) => /^127\./.test(numeric(s)), isReachable: () => true, toString: (s) => `${s.n === numeric(s) ? "" : s.n}/${numeric(s)}`, isSiteLocalAddress: (s) => /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(numeric(s)), isAnyLocalAddress: () => false, isLinkLocalAddress: () => false, isMulticastAddress: () => false })));
  KINDS.set("socketaddress", new Map(Object.entries({ getHostName: (s) => s.n.host, getHostString: (s) => s.n.host, getPort: (s) => s.n.port, getAddress: (s) => make(J("net/InetAddress"), "address", s.n.host), isUnresolved: () => false, toString: (s) => `${s.n.host}:${s.n.port}` })));
  const hostOf = (value) => (typeof value === "string" ? value : value?.n?.host ?? value?.n ?? "");
  define(H, [J("net/Socket"), "Ljavax/net/ssl/SSLSocket;"], { "<init>": (s, a, vm) => { s.kind = "socket"; const host = a.length && a[0]?.type !== J("net/Proxy") ? hostOf(a[0]) : ""; s.n = { host, port: a[1] ?? 0, chunks: [] }; if (host) vm.world.phone.send(`${host}:${a[1]}`, ""); } });
  define(H, ["Ljavax/net/SocketFactory;", "Ljavax/net/ssl/SSLSocketFactory;"], { getDefault: (s, a, vm, ref) => new JObject(ref.owner), createSocket: (s, a, vm, ref) => { const secure = /ssl/.test(ref.owner); if (a[0]?.kind === "socket") return socket(vm, a[1] ?? a[0].n.host, a[2] ?? a[0].n.port, true); if (a.length) vm.world.phone.send(`${hostOf(a[0])}:${a[1]}`, ""); return socket(vm, a.length ? hostOf(a[0]) : "", a[1] ?? 0, secure); }, getDefaultCipherSuites: () => texts(["TLS_AES_128_GCM_SHA256"]), getSupportedCipherSuites: () => texts(["TLS_AES_128_GCM_SHA256"]) });
  define(H, "Ljavax/net/ssl/SSLContext;", { getInstance: () => new JObject("Ljavax/net/ssl/SSLContext;"), getDefault: () => new JObject("Ljavax/net/ssl/SSLContext;"), init: () => {}, getSocketFactory: () => new JObject("Ljavax/net/ssl/SSLSocketFactory;") });
  define(H, "Ljavax/net/ssl/TrustManagerFactory;", { getInstance: () => new JObject("Ljavax/net/ssl/TrustManagerFactory;"), getDefaultAlgorithm: () => "PKIX", init: () => {}, getTrustManagers: () => new JArray("[Ljavax/net/ssl/TrustManager;", [new JObject("Ljavax/net/ssl/X509TrustManager;")]) });
  define(H, "Ljavax/net/ssl/X509TrustManager;", { getAcceptedIssuers: () => new JArray("[Ljava/security/cert/X509Certificate;", []), checkServerTrusted: () => list() });
  define(H, "Ljavax/net/ssl/HttpsURLConnection;", { getDefaultHostnameVerifier: () => new JObject("Ljavax/net/ssl/HostnameVerifier;"), getDefaultSSLSocketFactory: () => new JObject("Ljavax/net/ssl/SSLSocketFactory;") });
  define(H, "Ljavax/net/ssl/HostnameVerifier;", { verify: () => true });
  define(H, J("net/InetAddress"), { getByName: (s, a, vm) => { phone(vm).send(String(a[0]), ""); return make(J("net/InetAddress"), "address", a[0]); }, getAllByName: (s, a) => new JArray("[Ljava/net/InetAddress;", [make(J("net/InetAddress"), "address", a[0])]), getByAddress: (s, a) => make(J("net/InetAddress"), "address", typeof a[0] === "string" ? a[0] : [...unsigned(a[0])].join(".")), getLocalHost: () => make(J("net/InetAddress"), "address", "localhost") });
  define(H, J("net/InetSocketAddress"), { "<init>": init("socketaddress", (a) => (a.length > 1 ? { host: hostOf(a[0]), port: a[1] } : { host: "0.0.0.0", port: a[0] })), createUnresolved: (s, a) => make(J("net/InetSocketAddress"), "socketaddress", { host: a[0], port: a[1] }) });
  define(H, J("net/DatagramPacket"), { "<init>": init("packet", (a) => ({ data: unsigned(a[0]), to: a.find((v) => v?.kind === "address")?.n ?? a.find((v) => v?.kind === "socketaddress")?.n.host ?? "", port: typeof a.at(-1) === "number" ? a.at(-1) : 0 })), getData: (s, a, vm) => vm.bytes(s.n.data), getLength: (s) => s.n.data.length });
  define(H, J("net/DatagramSocket"), { send: (s, a, vm) => phone(vm).send(`${a[0]?.n.to}:${a[0]?.n.port}`, a[0]?.n.data ?? ""), receive: (s, a, vm) => vm.wait(() => false, Infinity) });
  for (const owner of [J("net/ServerSocket"), A("net/LocalServerSocket"), A("bluetooth/BluetoothServerSocket"), J("nio/channels/ServerSocketChannel")]) define(H, owner, { accept: (s, a, vm) => vm.wait(() => false, Infinity), getLocalPort: () => 8080, isClosed: () => false, isBound: () => true });
  define(H, J("nio/file/WatchService"), { take: (s, a, vm) => vm.wait(() => false, Infinity) });
  define(H, J("nio/channels/Selector"), { select: (s, a, vm) => vm.wait(() => false, a.length && Number(a[0]) ? Number(a[0]) : Infinity, () => 0), open: () => new JObject(J("nio/channels/Selector")) });
  define(H, "Ljava/lang/ref/ReferenceQueue;", { poll: () => null, remove: (s, a, vm) => vm.wait(() => false, a.length && Number(a[0]) ? Number(a[0]) : Infinity) });
  define(H, J("net/ProxySelector"), { getDefault: () => new JObject(J("net/ProxySelector")), select: () => list([new JObject(J("net/Proxy"))]) });
  define(H, J("net/Proxy"), { type: () => make(J("net/Proxy$Type"), "enum", { name: "DIRECT", ordinal: 0 }), address: () => null });
  const CARDS = [{ name: "lo", host: "127.0.0.1", size: 8 }, { name: "wlan0", host: "192.168.1.100", size: 24 }].map((n, i) => ({ ...n, index: i + 1 }));
  const card = (n) => (n ? make(J("net/NetworkInterface"), "netcard", n) : null);
  const ipv4 = (host) => make(J("net/Inet4Address"), "address", host);
  define(H, J("net/NetworkInterface"), { getNetworkInterfaces: () => iterate(CARDS.map(card)), networkInterfaces: (s, a, vm) => vm.invoke(list(CARDS.map(card)), "stream"), getByName: (s, a) => card(CARDS.find((n) => n.name === a[0])), getByIndex: (s, a) => card(CARDS.find((n) => n.index === a[0])), getByInetAddress: (s, a) => card(CARDS.find((n) => n.host === a[0]?.n)) });
  KINDS.set("netcard", new Map(Object.entries({ getName: (s) => s.n.name, getDisplayName: (s) => s.n.name, getIndex: (s) => s.n.index, getMTU: () => 1500, isUp: () => true, isLoopback: (s) => s.n.name === "lo", isVirtual: () => false, isPointToPoint: () => false, supportsMulticast: () => true, getHardwareAddress: () => null, getInetAddresses: (s) => iterate([ipv4(s.n.host)]), getInterfaceAddresses: (s) => list([make(J("net/InterfaceAddress"), "netrange", s.n)]), toString: (s) => `name:${s.n.name} (${s.n.name})` })));
  KINDS.set("netrange", new Map(Object.entries({ getAddress: (s) => ipv4(s.n.host), getBroadcast: (s) => (s.n.name === "lo" ? null : ipv4("192.168.1.255")), getNetworkPrefixLength: (s) => s.n.size })));

  const loader = (s, a, vm) => { s.kind = "loader"; for (const path of String(a[0] ?? "").split(":").filter(Boolean)) vm.world.loadFile(path); };
  define(H, ["Ldalvik/system/DexClassLoader;", "Ldalvik/system/PathClassLoader;", "Ldalvik/system/BaseDexClassLoader;"], { "<init>": loader, findLibrary: () => null });
  define(H, "Ldalvik/system/InMemoryDexClassLoader;", { "<init>": (s, a, vm) => { s.kind = "loader"; for (const buffer of a[0] instanceof JArray ? items(vm, a[0]) : [a[0]]) if (buffer?.kind === "buffer") vm.world.loadCode(buffer.n.data.slice(buffer.n.at, buffer.n.limit), "memory"); } });
  const dexFile = (s, a, vm) => { vm.world.loadFile(a[0]?.n ?? a[0]); return make("Ldalvik/system/DexFile;", "dexfile", null); };
  const dexBytes = (s, a, vm) => { const code = a.find((value) => value instanceof JArray && value.data?.BYTES_PER_ELEMENT === 1) ?? a.find((value) => value?.kind === "buffer"); if (code) vm.world.loadCode(code instanceof JArray ? unsigned(code).slice() : code.n.data.slice(code.n.at, code.n.limit), "memory"); else if (typeof a[0] === "string") vm.world.loadFile(a[0]); return make("Ldalvik/system/DexFile;", "dexfile", null); };
  const definedClass = (s, a, vm) => { const type = typeFrom(plain(vm, a[0])); return vm.find(type) ? vm.mirror(type) : null; };
  define(H, "Ldalvik/system/DexFile;", { openDexFile: dexBytes, openInMemoryDexFile: dexBytes, openInMemoryDexFiles: dexBytes, openDexFileNative: dexBytes, defineClass: definedClass, defineClassNative: definedClass, loadClassBinaryName: definedClass, loadDex: dexFile, "<init>": (s, a, vm) => { vm.world.loadFile(a[0]?.n ?? a[0]); }, loadClass: (s, a, vm) => (vm.find(typeFrom(a[0])) ? vm.mirror(typeFrom(a[0])) : null), entries: (s, a, vm) => iterate([...vm.sources.keys()].map(dots)), close: () => {} });
  define(H, "Ljava/util/ServiceLoader;", { load: (s, a, vm) => { const file = vm.world.packageFile(`META-INF/services/${dots(a[0]?.n ?? "")}`); const found = []; for (const line of file ? decode(file).split("\n") : []) { const name = line.split("#")[0].trim(); if (name && vm.find(typeFrom(name))) { const object = vm.guard(() => vm.construct(typeFrom(name))); if (object) found.push(object); } } return list(found); } });
  define(H, "Ljava/security/KeyStore;", { getInstance: () => new JObject("Ljava/security/KeyStore;"), getDefaultType: () => "BKS", containsAlias: () => false, aliases: () => iterate([]) });

  const activityResult = { launch: (s, a, vm) => { const { contract, callback } = s.n; const type = contract?.type ?? ""; if (a[0]?.kind === "intent") startIntent(vm, a[0], "activity"); if (/RequestPermission;$/.test(type)) wait(vm, () => mainRun(vm, callback, "onActivityResult", [box("Z", permissionHeld(vm, a[0]) ? 1 : 0)])); else if (/RequestMultiplePermissions;$/.test(type)) wait(vm, () => mainRun(vm, callback, "onActivityResult", [newMap(items(vm, a[0]).map((p) => [p, box("Z", permissionHeld(vm, p) ? 1 : 0)]))])); if (/StartActivityForResult;$|StartIntentSenderForResult;$/.test(type) && !nameOf(a[0]?.n?.component)) wait(vm, () => mainRun(vm, callback, "onActivityResult", [make("Landroidx/activity/result/ActivityResult;", "answer", answer(vm, a[0]))]), 700); else if (/\$PickContact;$/.test(type)) wait(vm, () => mainRun(vm, callback, "onActivityResult", [makeUri(PICKED)]), 700); else if (/\$(?:GetContent|OpenDocument|PickVisualMedia);$/.test(type)) wait(vm, () => mainRun(vm, callback, "onActivityResult", [makeUri("content://media/external/images/media/1")]), 700); if (/Permission/.test(type)) phone(vm).log("ask", "Asked for permissions", a[0] instanceof JArray ? items(vm, a[0]).join(", ") : plain(vm, a[0]), 0); }, unregister: () => {} };
  KINDS.set("launcher", new Map(Object.entries(activityResult)));
  const place = (s, a, vm) => { const fragment = a.find((v) => v?.cls), where = typeof a[0] === "number" ? a[0] : 0; if (fragment) { if (where) (vm.world.placed ??= new Map()).set(where, fragment); vm.world.showFragment(fragment, { place: where }); } return s; };
  for (const owner of ["Landroidx/fragment/app/Fragment;", A("app/Fragment"), "Landroid/support/v4/app/Fragment;"]) define(H, owner, { getId: (s) => s.place ?? 0, getView: (s) => s.fragmentView ?? null, getChildFragmentManager: (s) => (s.children ??= make("Landroidx/fragment/app/FragmentManager;", "fragments", null)) });
  KINDS.set("fragments", new Map(Object.entries({ beginTransaction: (s) => s, add: place, replace: place, commit: () => 1, commitNow: () => {}, commitAllowingStateLoss: () => 1, commitNowAllowingStateLoss: () => {}, addToBackStack: (s) => s, setReorderingAllowed: (s) => s, hide: (s) => s, show: (s) => s, remove: (s) => s, setCustomAnimations: (s) => s, setTransition: (s) => s, findFragmentById: (s, a, vm) => vm.world.placed?.get(a[0]) ?? null, findFragmentByTag: () => null, getFragments: () => list(), isStateSaved: () => false, isDestroyed: () => false, getBackStackEntryCount: () => 0, executePendingTransactions: () => true })));
  for (const owner of ["Landroidx/lifecycle/MutableLiveData;", "Landroidx/lifecycle/LiveData;", "Landroidx/lifecycle/MediatorLiveData;"]) define(H, owner, { "<init>": init("live", (a) => ({ value: a[0] ?? null, set: a.length > 0, watchers: [] })) });
  const answer = systemCalls(define, H, { mainRun, pushClick, typedInto, makeIntent, makeUri, startIntent, view, plain, nameOf });
  answerCalls(define, H, { mainRun, plain, need });
  partCalls(define, H, { viewWithId, showLayout, inflated, view, pushClick, mainRun, resourceText, makeBundle });
  define(H, "Landroidx/lifecycle/AndroidViewModel;", { getApplication: (s, a, vm) => vm.world.app });
  KINDS.set("mainexecutor", new Map(Object.entries({ execute: (s, a, vm) => mainRun(vm, a[0], "run") })));
  define(H, ["Landroidx/core/content/FileProvider;", "Landroid/support/v4/content/FileProvider;"], { getUriForFile: (s, a) => makeUri(`file://${a[2]?.n}`) });
  define(H, ["Landroidx/core/app/ActivityCompat;", "Landroid/support/v4/app/ActivityCompat;"], { requestPermissions: (s, a, vm) => askPermissions(vm, a[0], a[1], a[2]) });
  define(H, ["Landroidx/preference/PreferenceManager;", A("preference/PreferenceManager")], { getDefaultSharedPreferences: (s, a, vm) => vm.world.prefs("default") });
  define(H, "Landroidx/localbroadcastmanager/content/LocalBroadcastManager;", { getInstance: () => make("Landroidx/localbroadcastmanager/content/LocalBroadcastManager;", "", null), registerReceiver: CONTEXT.registerReceiver, sendBroadcast: CONTEXT.sendBroadcast, unregisterReceiver: CONTEXT.unregisterReceiver });
  workCalls(define, H, { makeBundle, wait, nameOf });
  databaseCalls(H);
  H.set("*context", CONTEXT);
  return H;
}

const ref0 = (a) => a[1] ?? null;
function resourceText(vm, a) {
  const text = vm.world.resource(a[0]);
  return a[1] instanceof JArray ? format(vm, text, items(vm, a[1])) : text;
}
function askPermissions(vm, activity, names, code) {
  const wanted = items(vm, names).map((v) => plain(vm, v));
  vm.world.phone.log("ask", "Asked for permissions", wanted.map((n) => n.replace("android.permission.", "")).join(", "), 0);
  const grants = vm.newArray("[I", wanted.length);
  wanted.forEach((name, i) => { grants.data[i] = permissionHeld(vm, name) ? 0 : -1; });
  if (activity?.cls && !activity.answered?.has(code)) { (activity.answered ??= new Set()).add(code); wait(vm, () => mainRun(vm, activity, "onRequestPermissionsResult", [code, names, grants]), 50); }
}
function runAsync(vm, task, params) {
  mainRun(vm, task, "onPreExecute", [], () => {
    const method = task.cls && vm.methodNamed(task.cls, "doInBackground", 1);
    const done = (value) => { task.asyncDone = true; task.asyncValue = value === 0 || value === undefined ? null : value; mainRun(vm, task, "onPostExecute", [task.asyncValue]); };
    if (method?.offset) vm.spawn("worker", task, "doInBackground", [params ?? new JArray("[Ljava/lang/Object;", [])], done); else done(null);
  });
  return task;
}
