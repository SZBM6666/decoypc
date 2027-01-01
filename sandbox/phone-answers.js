import { Block, JArray, JObject } from "./phone-vm.js";
import { box, inputStream, make, setInput, texts, unsigned } from "./phone-java.js";

const A = (name) => `Landroid/${name};`;
const J = (name) => `Ljava/${name};`;
const FILE_KINDS = { apk: "application/vnd.android.package-archive", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", mp4: "video/mp4", "3gp": "video/3gpp", mkv: "video/x-matroska", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/x-wav", m4a: "audio/mpeg", amr: "audio/amr", flac: "audio/flac", pdf: "application/pdf", zip: "application/zip", txt: "text/plain", html: "text/html", htm: "text/html", css: "text/css", csv: "text/csv", xml: "text/xml", js: "text/javascript", json: "application/json", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xls: "application/vnd.ms-excel", vcf: "text/x-vcard" };
const COLORS = { black: 0xff000000, darkgray: 0xff444444, gray: 0xff888888, lightgray: 0xffcccccc, white: 0xffffffff, red: 0xffff0000, green: 0xff00ff00, blue: 0xff0000ff, yellow: 0xffffff00, cyan: 0xff00ffff, magenta: 0xffff00ff };
const MAX_NEWS = 6;
const CHOICES = {
  "android/widget/ImageView$ScaleType": "MATRIX FIT_XY FIT_START FIT_CENTER FIT_END CENTER CENTER_CROP CENTER_INSIDE", "android/graphics/Bitmap$Config": "ALPHA_8 RGB_565 ARGB_4444 ARGB_8888 RGBA_F16 HARDWARE RGBA_1010102", "android/graphics/Bitmap$CompressFormat": "JPEG PNG WEBP WEBP_LOSSY WEBP_LOSSLESS",
  "android/graphics/PorterDuff$Mode": "CLEAR SRC DST SRC_OVER DST_OVER SRC_IN DST_IN SRC_OUT DST_OUT SRC_ATOP DST_ATOP XOR DARKEN LIGHTEN MULTIPLY SCREEN ADD OVERLAY", "android/graphics/Paint$Style": "FILL STROKE FILL_AND_STROKE", "android/graphics/Paint$Align": "LEFT CENTER RIGHT", "android/graphics/Paint$Cap": "BUTT ROUND SQUARE", "android/graphics/Paint$Join": "MITER ROUND BEVEL",
  "android/graphics/Shader$TileMode": "CLAMP REPEAT MIRROR DECAL", "android/text/TextUtils$TruncateAt": "START MIDDLE END MARQUEE", "android/text/Layout$Alignment": "ALIGN_NORMAL ALIGN_OPPOSITE ALIGN_CENTER",
  "android/net/NetworkInfo$State": "CONNECTING CONNECTED SUSPENDED DISCONNECTING DISCONNECTED UNKNOWN", "android/net/NetworkInfo$DetailedState": "IDLE SCANNING CONNECTING AUTHENTICATING OBTAINING_IPADDR CONNECTED SUSPENDED DISCONNECTING DISCONNECTED FAILED BLOCKED VERIFYING_POOR_LINK CAPTIVE_PORTAL_CHECK",
  "android/net/wifi/SupplicantState": "DISCONNECTED INTERFACE_DISABLED INACTIVE SCANNING AUTHENTICATING ASSOCIATING ASSOCIATED FOUR_WAY_HANDSHAKE GROUP_HANDSHAKE COMPLETED DORMANT UNINITIALIZED INVALID", "android/os/AsyncTask$Status": "PENDING RUNNING FINISHED", "android/webkit/ConsoleMessage$MessageLevel": "TIP LOG WARNING ERROR DEBUG", "android/webkit/WebSettings$PluginState": "ON ON_DEMAND OFF",
  "android/util/JsonToken": "BEGIN_ARRAY END_ARRAY BEGIN_OBJECT END_OBJECT NAME STRING NUMBER BOOLEAN NULL END_DOCUMENT", "java/lang/Thread$State": "NEW RUNNABLE BLOCKED WAITING TIMED_WAITING TERMINATED", "java/net/Proxy$Type": "DIRECT HTTP SOCKS", "java/math/RoundingMode": "UP DOWN CEILING FLOOR HALF_UP HALF_DOWN HALF_EVEN UNNECESSARY",
};

export function choice(world, type, name) {
  const book = (world.choices ??= new Map()), known = CHOICES[type.slice(1, -1)]?.split(" ") ?? [];
  let made = book.get(type);
  if (!made) book.set(type, made = new Map(known.map((word, i) => [word, make(type, "enum", { name: word, ordinal: i })])));
  if (name !== undefined && !made.has(name) && made.size < 400) made.set(name, make(type, "enum", { name, ordinal: made.size }));
  return name === undefined ? [...made.values()] : made.get(name) ?? null;
}

export function chained(self, name, returns) {
  return self instanceof JObject && !self.cls && self.type === returns && /^(?:set|add|put|with|append|enable|allow|bigText|bigPicture|bigLargeIcon|extend|show|clear|remove)/.test(name) ? self : undefined;
}

export function answerCalls(define, H, { mainRun, plain, need }) {
  const phone = (vm) => vm.world.phone;
  const always = (names, value) => Object.fromEntries(names.map((name) => [name, () => value]));
  const news = (vm, object, name, args, waits) => { if (!(object instanceof JObject)) return; for (const wait of waits) if ((vm.world.news = (vm.world.news ?? 0) + 1) <= MAX_NEWS) vm.post(() => { if (!object.cls || vm.methodNamed(object.cls, name, args.length)) mainRun(vm, object, name, args); }, wait); };

  define(H, A("os/UserManager"), { ...always(["isUserUnlocked", "isSystemUser", "isAdminUser"], true), getSerialNumberForUser: () => 0n });
  define(H, A("os/Environment"), { getStorageState: () => "mounted", isExternalStorageRemovable: () => false, isExternalStorageEmulated: () => true });
  define(H, A("app/KeyguardManager"), { ...always(["isKeyguardSecure", "isDeviceSecure"], true), ...always(["inKeyguardRestrictedInputMode", "isKeyguardLocked", "isDeviceLocked"], false) });
  define(H, A("accessibilityservice/AccessibilityServiceInfo"), { getCanRetrieveWindowContent: () => true, getCapabilities: () => 1 });
  define(H, A("content/pm/PackageInfo"), { getLongVersionCode: (s, a, vm) => BigInt(Number(vm.world.manifest.versionCode) || 1) });
  define(H, A("net/wifi/WifiManager"), { getWifiState: () => 3, setWifiEnabled: () => true, startScan: () => true });
  define(H, A("media/AudioManager"), { getStreamVolume: () => 7, getStreamMaxVolume: () => 15, getRingerMode: () => 2, requestAudioFocus: () => 1, abandonAudioFocus: () => 1 });
  define(H, A("security/NetworkSecurityPolicy"), { isCleartextTrafficPermitted: () => true });

  define(H, A("webkit/MimeTypeMap"), {
    getMimeTypeFromExtension: (s, a) => (Object.hasOwn(FILE_KINDS, String(a[0]).toLowerCase()) ? FILE_KINDS[String(a[0]).toLowerCase()] : null), getExtensionFromMimeType: (s, a) => Object.keys(FILE_KINDS).find((key) => FILE_KINDS[key] === a[0]) ?? null,
    getFileExtensionFromUrl: (s, a) => String(a[0] ?? "").replace(/[?#].*$/, "").match(/\/[^/]*\.([\w-]+)$/)?.[1] ?? "", hasExtension: (s, a) => Object.hasOwn(FILE_KINDS, String(a[0])), hasMimeType: (s, a) => Object.values(FILE_KINDS).includes(a[0]),
  });

  const channel = (n) => (value) => (value >>> n) & 255, clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const mix = (alpha, r, g, b) => (clamp(alpha) << 24) | (clamp(r) << 16) | (clamp(g) << 8) | clamp(b);
  define(H, A("graphics/Color"), {
    alpha: (s, a) => channel(24)(Number(a[0])), red: (s, a) => channel(16)(Number(a[0])), green: (s, a) => channel(8)(Number(a[0])), blue: (s, a) => channel(0)(Number(a[0])), argb: (s, a, vm, ref) => { const k = ref.parameters[0] === "F" ? 255 : 1; return mix(...a.map((v) => v * k)); }, rgb: (s, a, vm, ref) => { const k = ref.parameters[0] === "F" ? 255 : 1; return mix(255, ...a.map((v) => v * k)); },
    parseColor: (s, a, vm) => {
      const text = String(a[0] ?? "").toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(text)) return (0xff000000 | parseInt(text.slice(1), 16)) | 0;
      if (/^#[0-9a-f]{8}$/.test(text)) return parseInt(text.slice(1), 16) | 0;
      if (Object.hasOwn(COLORS, text)) return COLORS[text] | 0;
      throw vm.error(J("lang/IllegalArgumentException"), "Unknown color");
    },
  });

  const size = (s, a) => { if (a[0] instanceof JObject) a[0].set("x", 1080).set("y", 2400); };
  define(H, A("view/Display"), { ...always(["getWidth"], 1080), ...always(["getHeight"], 2400), ...always(["getRotation", "getDisplayId"], 0), getRefreshRate: () => 60, getSize: size, getRealSize: size });

  const file = (vm, path, data) => Object.assign(new JObject(A("os/ParcelFileDescriptor")), { path, data });
  const raw = (s) => (s.raw ??= Object.assign(new JObject(J("io/FileDescriptor")), { path: s.path, data: s.data }));
  const pathOf = (vm, value) => (typeof value === "string" ? value : value?.kind === "file" || typeof value?.n === "string" ? value.n : plain(vm, value));
  define(H, A("os/ParcelFileDescriptor"), {
    open: (s, a, vm) => { const path = pathOf(vm, a[0]), mode = Number(a[1]); if (mode & 0x4000000 || mode & 0x8000000 && !phone(vm).files.has(phone(vm).path(path))) return file(vm, path, new Uint8Array()); return file(vm, path, phone(vm).readFile(vm, path)); },
    getFileDescriptor: raw, getFd: () => 42, detachFd: () => 42, getStatSize: (s) => BigInt(s.data?.length ?? 0), dup: (s) => s,
  });
  define(H, A("content/res/AssetFileDescriptor"), { getFileDescriptor: raw, getStartOffset: () => 0n, getLength: (s) => BigInt(s.data?.length ?? 0), getDeclaredLength: (s) => BigInt(s.data?.length ?? 0), createInputStream: (s) => inputStream(s.data, J("io/FileInputStream")), getParcelFileDescriptor: (s) => s });
  define(H, J("io/FileDescriptor"), { sync: () => {}, valid: () => true });
  const openAt = (type) => (s, a, vm) => { const path = plain(vm, a[0]), data = vm.world.contentOf(path); if (!data && !/w/.test(a[1] ?? "")) throw vm.error(J("io/FileNotFoundException"), path); return Object.assign(new JObject(type), { path: path.startsWith("file:") ? path : null, data: data ?? new Uint8Array() }); };
  define(H, A("content/ContentResolver"), { openFileDescriptor: openAt(A("os/ParcelFileDescriptor")), openAssetFileDescriptor: openAt(A("content/res/AssetFileDescriptor")), openTypedAssetFileDescriptor: openAt(A("content/res/AssetFileDescriptor")) });
  const fdOf = (value) => (value instanceof JObject && (value.type === J("io/FileDescriptor") || value.type === A("os/ParcelFileDescriptor")) ? value : null);
  const wrapStream = (type, make) => { const before = H.get(`${type}.<init>`); define(H, type, { "<init>": (s, a, vm, ref) => (fdOf(a[0]) ? make(s, fdOf(a[0]), vm) : before?.(s, a, vm, ref)) }); };
  for (const type of [J("io/FileInputStream"), A("os/ParcelFileDescriptor$AutoCloseInputStream")]) wrapStream(type, (s, fd) => setInput(s, fd.data ?? new Uint8Array()));
  for (const type of [J("io/FileOutputStream"), A("os/ParcelFileDescriptor$AutoCloseOutputStream")]) wrapStream(type, (s, fd, vm) => { s.kind = "out"; s.n = { chunks: [], size: 0, sink: fd.path ? phone(vm).fileSink(vm, fd.path) : () => {} }; });
  define(H, J("io/RandomAccessFile"), {
    write: (s, a, vm) => {
      const piece = a[0] instanceof JArray ? unsigned(a[0]).slice(a[1] ?? 0, a.length > 2 ? a[1] + a[2] : undefined) : Uint8Array.of(Number(a[0]) & 255), end = s.n.at + piece.length;
      if (end > s.n.data.length) { vm.charge(end - s.n.data.length); const next = new Uint8Array(end); next.set(s.n.data); s.n.data = next; } else if (!s.own) s.n.data = s.n.data.slice();
      s.own = true; s.n.data.set(piece, s.n.at); s.n.at = end; if (s.path) phone(vm).write(s.path, s.n.data);
    },
  });
  const openRandom = H.get(`${J("io/RandomAccessFile")}.<init>`);
  define(H, J("io/RandomAccessFile"), { "<init>": (s, a, vm, ref) => { openRandom(s, a, vm, ref); if (a[1] !== "r") s.path = pathOf(vm, a[0]); } });

  define(H, A("location/LocationManager"), {
    requestLocationUpdates: (s, a, vm) => { need(vm, "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"); phone(vm).log("look", "Looked up where you are", "", 0); news(vm, a.find((v) => v instanceof JObject && (v.cls && vm.methodNamed(v.cls, "onLocationChanged", 1) || v.kind === "proxy")), "onLocationChanged", [new JObject(A("location/Location"))], [1500]); },
    requestSingleUpdate: (s, a, vm) => { need(vm, "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"); phone(vm).log("look", "Looked up where you are", "", 0); news(vm, a.find((v) => v instanceof JObject && v.cls && vm.methodNamed(v.cls, "onLocationChanged", 1)), "onLocationChanged", [new JObject(A("location/Location"))], [1500]); },
    getAllProviders: () => H.get(`${J("util/Arrays")}.asList`)?.(null, [texts(["gps", "network", "passive"])]) ?? null, isLocationEnabled: () => true,
  });
  define(H, A("location/Location"), { getSpeed: () => 0, getBearing: () => 0, getAltitude: () => 12, ...always(["hasAccuracy", "hasAltitude"], true) });

  const sensor = (number) => make(A("hardware/Sensor"), "sensor", number);
  define(H, A("hardware/SensorManager"), {
    getDefaultSensor: (s, a) => sensor(a[0]), getSensorList: (s, a) => H.get(`${J("util/Arrays")}.asList`)?.(null, [new JArray(`[${A("hardware/Sensor")}`, (Number(a[0]) > 0 ? [a[0]] : [1, 2, 4, 5, 8, 9, 10, 11, 19]).map(sensor))]) ?? null, unregisterListener: () => {},
    registerListener: (s, a, vm) => {
      const kind = Number(a[1]?.n ?? 1), listener = a[0];
      for (const [i, wait] of [200, 1200, 2600, 4200].entries()) {
        const values = kind === 19 || kind === 18 ? [4200 + i * 9] : kind === 5 ? [140 + i * 11] : kind === 8 ? [5] : [0.31 + i * 0.92, 4.1 - i * 0.7, 8.7 + i * 0.23], array = vm.newArray("[F", values.length);
        array.data.set(values);
        news(vm, listener, "onSensorChanged", [new JObject(A("hardware/SensorEvent")).set("values", array).set("sensor", a[1]).set("accuracy", 3).set("timestamp", BigInt(Math.trunc((vm.now + wait + 9e6) * 1e6)))], [wait]);
      }
      return true;
    },
  });
  define(H, A("hardware/Sensor"), { getName: () => "LSM6DSR Motion Sensor", getVendor: () => "STMicro", getType: (s) => Number(s.n ?? 1), getMaximumRange: () => 78.4, getResolution: () => 0.0024, getPower: () => 0.17, getVersion: () => 142883, getStringType: () => "android.sensor.accelerometer" });

  define(H, A("app/ActivityManager"), { getMemoryInfo: () => {}, killBackgroundProcesses: () => {}, isLowRamDevice: () => false, getLauncherLargeIconSize: () => 144 });
  for (const type of Object.keys(CHOICES).map((name) => `L${name};`)) {
    define(H, type, { values: (s, a, vm) => new JArray(`[${type}`, choice(vm.world, type)), valueOf: (s, a, vm) => { const found = choice(vm.world, type).find((v) => v.n.name === a.at(-1)); if (!found) throw vm.error(J("lang/IllegalArgumentException"), `No enum constant ${a.at(-1)}`); return found; } });
  }
  const property = (letter, usual) => (s, a, vm) => { const text = H.get(`${J("lang/System")}.getProperty`)?.(null, [a[0]], vm) ?? null, none = a.length > 1 ? (a[1] !== null && typeof a[1] === "object" ? a[1] : box(letter, a[1] ?? usual)) : null; return typeof text === "string" && /^-?\d{1,18}$/.test(text) ? box(letter, letter === "J" ? BigInt(text) : Number(text)) : none; };
  define(H, J("lang/Integer"), { getInteger: property("I", 0) });
  define(H, J("lang/Long"), { getLong: property("J", 0n) });
  define(H, J("lang/Boolean"), { getBoolean: (s, a, vm) => H.get(`${J("lang/System")}.getProperty`)?.(null, [a[0]], vm) === "true" });
  for (const owner of ["Landroidx/fragment/app/Fragment;", "Landroid/support/v4/app/Fragment;", A("app/Fragment")]) define(H, owner, { getParentFragment: () => null, getTargetFragment: () => null });
  for (const owner of ["InetAddress", "Inet4Address", "Inet6Address"]) define(H, J(`net/${owner}`), { isReachable: (s, a, vm) => new Block(() => false, vm.now + 120, () => true) });
  const safe = "Landroidx/security/crypto/";
  define(H, `${safe}EncryptedSharedPreferences;`, { create: (s, a, vm) => vm.world.prefs(a.find((v) => typeof v === "string") ?? "safe") });
  define(H, `${safe}MasterKeys;`, { getOrCreate: () => "_androidx_security_master_key_" });
  define(H, "Landroidx/lifecycle/SavedStateHandleSupport;", { createSavedStateHandle: () => new JObject("Landroidx/lifecycle/SavedStateHandle;"), enableSavedStateHandles: () => {} });
  define(H, J("lang/Class"), always(["isMemberClass", "isLocalClass", "isAnnotation"], false));
  define(H, A("text/TextUtils"), { ellipsize: (s, a) => a[0], getTrimmedLength: (s, a, vm) => plain(vm, a[0]).trim().length });
  define(H, A("content/pm/ResolveInfo"), { loadLabel: (s, a, vm) => s.get("activityInfo")?.get("applicationInfo")?.appLabel ?? s.appLabel ?? vm.world.manifest.label });
}
