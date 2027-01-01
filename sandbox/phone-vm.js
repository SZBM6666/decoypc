import { WIDTHS } from "../core/formats/android-dex.js";
import { ANDROID_PART, isLibraryClass } from "../core/formats/android-known.js";

export const SMALL_APP = 100;
const COMMON_CODE = /^L(?:androidx?|kotlinx?|javax?|com\/google|org\/(?:jetbrains|intellij))\//;

const scratch = new DataView(new ArrayBuffer(8));
export const floatBits = (v) => { scratch.setFloat32(0, v); return scratch.getInt32(0); };
export const bitsFloat = (v) => { scratch.setInt32(0, v); return scratch.getFloat32(0); };
export const doubleBits = (v) => { scratch.setFloat64(0, v); return scratch.getBigInt64(0); };
export const bitsDouble = (v) => { scratch.setBigInt64(0, BigInt.asIntN(64, BigInt(v))); return scratch.getFloat64(0); };
const long = (v) => BigInt.asIntN(64, v);
const LONG_MAX = 2n ** 63n - 1n, LONG_MIN = -(2n ** 63n);
const toLong = (v) => (Number.isNaN(v) ? 0n : v >= 2 ** 63 ? LONG_MAX : v <= -(2 ** 63) ? LONG_MIN : BigInt(Math.trunc(v)));
const toInt = (v) => (Number.isNaN(v) ? 0 : v >= 2147483647 ? 2147483647 : v <= -2147483648 ? -2147483648 : Math.trunc(v));

export class JObject {
  constructor(type, cls = null) { this.type = type; this.cls = cls; this.fields = null; this.kind = ""; this.n = undefined; }
  get(name) { return this.fields?.get(name); }
  set(name, value) { (this.fields ??= new Map()).set(name, value); return this; }
}
export class JArray {
  constructor(type, data) { this.type = type; this.data = data; }
}
export class JavaThrow {
  constructor(object) { this.object = object; }
}
export class Block {
  constructor(ready, until, value = () => null) { this.ready = ready; this.until = until; this.value = value; }
}
export class Stuck {}
export class Stop {
  constructor(reason) { this.reason = reason; }
}

const ARRAYS = new Map([["Z", Uint8Array], ["B", Int8Array], ["C", Uint16Array], ["S", Int16Array], ["I", Int32Array], ["F", Int32Array], ["J", BigInt64Array], ["D", BigInt64Array]]);
const CALLS_PER_CHECK = 512, MAX_DEPTH = 1200, MAX_NEST = 60, QUANTUM = 20000, MAX_SKIPS = 400, MAX_WAKES = 3000, MAX_SPENT = 3000, MAX_EXTRA = 15000, EXTRA_POOL = 8000, EXTRA_TIME = 6000, PATIENT_POLLS = 60;
export const isWide = (type) => type === "J" || type === "D";

export const BASES = new Map([
  ["Ljava/lang/Throwable;", "Ljava/lang/Object;"], ["Ljava/lang/Exception;", "Ljava/lang/Throwable;"], ["Ljava/lang/Error;", "Ljava/lang/Throwable;"], ["Ljava/lang/RuntimeException;", "Ljava/lang/Exception;"],
  ["Ljava/io/IOException;", "Ljava/lang/Exception;"], ["Ljava/lang/ReflectiveOperationException;", "Ljava/lang/Exception;"], ["Ljava/security/GeneralSecurityException;", "Ljava/lang/Exception;"], ["Lorg/json/JSONException;", "Ljava/lang/Exception;"],
  ["Ljava/lang/InterruptedException;", "Ljava/lang/Exception;"], ["Ljava/lang/CloneNotSupportedException;", "Ljava/lang/Exception;"], ["Ljava/util/concurrent/ExecutionException;", "Ljava/lang/Exception;"], ["Ljava/util/concurrent/TimeoutException;", "Ljava/lang/Exception;"],
  ["Ljava/lang/ClassNotFoundException;", "Ljava/lang/ReflectiveOperationException;"], ["Ljava/lang/NoSuchMethodException;", "Ljava/lang/ReflectiveOperationException;"], ["Ljava/lang/NoSuchFieldException;", "Ljava/lang/ReflectiveOperationException;"],
  ["Ljava/lang/IllegalAccessException;", "Ljava/lang/ReflectiveOperationException;"], ["Ljava/lang/InstantiationException;", "Ljava/lang/ReflectiveOperationException;"], ["Ljava/lang/reflect/InvocationTargetException;", "Ljava/lang/ReflectiveOperationException;"],
  ["Ljava/io/FileNotFoundException;", "Ljava/io/IOException;"], ["Ljava/io/EOFException;", "Ljava/io/IOException;"], ["Ljava/net/UnknownHostException;", "Ljava/io/IOException;"], ["Ljava/net/MalformedURLException;", "Ljava/io/IOException;"], ["Ljava/net/SocketException;", "Ljava/io/IOException;"],
  ["Ljava/lang/NumberFormatException;", "Ljava/lang/IllegalArgumentException;"], ["Ljava/lang/IndexOutOfBoundsException;", "Ljava/lang/RuntimeException;"], ["Ljava/lang/ArrayIndexOutOfBoundsException;", "Ljava/lang/IndexOutOfBoundsException;"], ["Ljava/lang/StringIndexOutOfBoundsException;", "Ljava/lang/IndexOutOfBoundsException;"],
  ["Ljava/lang/LinkageError;", "Ljava/lang/Error;"], ["Ljava/lang/NoClassDefFoundError;", "Ljava/lang/LinkageError;"], ["Ljava/lang/UnsatisfiedLinkError;", "Ljava/lang/LinkageError;"], ["Ljava/lang/VirtualMachineError;", "Ljava/lang/Error;"], ["Ljava/lang/StackOverflowError;", "Ljava/lang/VirtualMachineError;"], ["Ljava/lang/OutOfMemoryError;", "Ljava/lang/VirtualMachineError;"],
  ["Ljavax/crypto/BadPaddingException;", "Ljava/security/GeneralSecurityException;"], ["Ljavax/crypto/IllegalBlockSizeException;", "Ljava/security/GeneralSecurityException;"], ["Ljava/security/NoSuchAlgorithmException;", "Ljava/security/GeneralSecurityException;"], ["Ljava/security/InvalidKeyException;", "Ljava/security/GeneralSecurityException;"],
  ["Landroid/content/ContextWrapper;", "Landroid/content/Context;"], ["Landroid/view/ContextThemeWrapper;", "Landroid/content/ContextWrapper;"], ["Landroid/app/Activity;", "Landroid/view/ContextThemeWrapper;"], ["Landroid/app/Application;", "Landroid/content/ContextWrapper;"], ["Landroid/app/Service;", "Landroid/content/ContextWrapper;"],
  ["Landroid/app/IntentService;", "Landroid/app/Service;"], ["Landroid/app/job/JobService;", "Landroid/app/Service;"], ["Landroid/accessibilityservice/AccessibilityService;", "Landroid/app/Service;"], ["Landroid/service/notification/NotificationListenerService;", "Landroid/app/Service;"],
  ["Landroid/inputmethodservice/InputMethodService;", "Landroid/app/Service;"], ["Landroid/net/VpnService;", "Landroid/app/Service;"], ["Landroid/app/ListActivity;", "Landroid/app/Activity;"], ["Landroid/preference/PreferenceActivity;", "Landroid/app/Activity;"],
  ["Landroidx/fragment/app/FragmentContainerView;", "Landroid/widget/FrameLayout;"], ["Landroidx/core/app/ComponentActivity;", "Landroid/app/Activity;"], ["Landroidx/activity/ComponentActivity;", "Landroidx/core/app/ComponentActivity;"], ["Landroidx/fragment/app/FragmentActivity;", "Landroidx/activity/ComponentActivity;"], ["Landroidx/appcompat/app/AppCompatActivity;", "Landroidx/fragment/app/FragmentActivity;"],
  ["Landroid/support/v4/app/FragmentActivity;", "Landroid/app/Activity;"], ["Landroid/support/v7/app/AppCompatActivity;", "Landroid/support/v4/app/FragmentActivity;"], ["Landroidx/multidex/MultiDexApplication;", "Landroid/app/Application;"], ["Landroid/support/multidex/MultiDexApplication;", "Landroid/app/Application;"],
  ["Landroidx/lifecycle/LifecycleService;", "Landroid/app/Service;"], ["Landroidx/core/app/JobIntentService;", "Landroid/app/Service;"], ["Landroid/app/admin/DeviceAdminReceiver;", "Landroid/content/BroadcastReceiver;"], ["Landroid/appwidget/AppWidgetProvider;", "Landroid/content/BroadcastReceiver;"],
  ["Landroid/os/HandlerThread;", "Ljava/lang/Thread;"], ["Ljavax/net/ssl/HttpsURLConnection;", "Ljava/net/HttpURLConnection;"], ["Ljava/net/HttpURLConnection;", "Ljava/net/URLConnection;"], ["Ljava/net/JarURLConnection;", "Ljava/net/URLConnection;"], ["Ljava/net/MulticastSocket;", "Ljava/net/DatagramSocket;"], ["Ljavax/net/ssl/SSLSocket;", "Ljava/net/Socket;"],
  ["Ldalvik/system/BaseDexClassLoader;", "Ljava/lang/ClassLoader;"], ["Ldalvik/system/DexClassLoader;", "Ldalvik/system/BaseDexClassLoader;"], ["Ldalvik/system/PathClassLoader;", "Ldalvik/system/BaseDexClassLoader;"], ["Ldalvik/system/InMemoryDexClassLoader;", "Ldalvik/system/BaseDexClassLoader;"],
  ["Ljava/net/Inet4Address;", "Ljava/net/InetAddress;"], ["Ljava/net/Inet6Address;", "Ljava/net/InetAddress;"], ["Landroid/widget/TextView;", "Landroid/view/View;"], ["Landroid/widget/EditText;", "Landroid/widget/TextView;"], ["Landroid/widget/Button;", "Landroid/widget/TextView;"], ["Landroid/view/ViewGroup;", "Landroid/view/View;"], ["Landroid/webkit/WebView;", "Landroid/view/ViewGroup;"], ["Landroid/widget/FrameLayout;", "Landroid/view/ViewGroup;"], ["Landroid/widget/LinearLayout;", "Landroid/view/ViewGroup;"],
  ...["RelativeLayout", "TableLayout", "GridLayout", "AbsoluteLayout", "AdapterView", "Toolbar"].map((n) => [`Landroid/widget/${n};`, "Landroid/view/ViewGroup;"]), ...["ScrollView", "HorizontalScrollView", "TabHost", "ViewAnimator", "CalendarView", "DatePicker", "TimePicker"].map((n) => [`Landroid/widget/${n};`, "Landroid/widget/FrameLayout;"]), ...["ListView", "GridView", "Spinner"].map((n) => [`Landroid/widget/${n};`, "Landroid/widget/AdapterView;"]),
  ["Landroid/widget/RadioGroup;", "Landroid/widget/LinearLayout;"], ["Landroid/widget/TableRow;", "Landroid/widget/LinearLayout;"], ["Landroid/widget/CompoundButton;", "Landroid/widget/Button;"], ...["CheckBox", "RadioButton", "Switch", "ToggleButton"].map((n) => [`Landroid/widget/${n};`, "Landroid/widget/CompoundButton;"]), ["Landroid/widget/AutoCompleteTextView;", "Landroid/widget/EditText;"], ["Landroid/widget/ImageView;", "Landroid/view/View;"], ["Landroid/widget/ImageButton;", "Landroid/widget/ImageView;"],
  ["Landroid/app/ProgressDialog;", "Landroid/app/AlertDialog;"], ["Landroid/app/AlertDialog;", "Landroid/app/Dialog;"], ["Landroid/app/TabActivity;", "Landroid/app/Activity;"], ["Landroid/app/NativeActivity;", "Landroid/app/Activity;"], ["Landroid/telephony/PhoneStateListener;", "Ljava/lang/Object;"], ["Landroid/preference/Preference;", "Ljava/lang/Object;"],
  ["Landroid/database/sqlite/SQLiteException;", "Landroid/database/SQLException;"], ["Landroid/database/SQLException;", "Ljava/lang/RuntimeException;"], ["Landroid/database/sqlite/SQLiteCursor;", "Landroid/database/AbstractWindowedCursor;"], ["Landroid/database/AbstractWindowedCursor;", "Landroid/database/AbstractCursor;"], ["Landroid/database/AbstractCursor;", "Landroid/database/CrossProcessCursor;"], ["Landroid/database/MatrixCursor;", "Landroid/database/AbstractCursor;"], ["Landroid/database/CrossProcessCursor;", "Landroid/database/Cursor;"], ["Landroid/database/Cursor;", "Ljava/io/Closeable;"],
  ["Landroid/database/sqlite/SQLiteStatement;", "Landroid/database/sqlite/SQLiteProgram;"], ["Landroid/database/sqlite/SQLiteQuery;", "Landroid/database/sqlite/SQLiteProgram;"],
]);
const KIND_TYPES = new Map([
  ["list", ["List", "Collection", "Queue", "Deque", "AbstractList", "AbstractCollection", "RandomAccess"]], ["set", ["Set", "Collection", "SortedSet", "NavigableSet", "AbstractSet", "AbstractCollection"]],
  ["map", ["Map", "SortedMap", "NavigableMap", "AbstractMap", "HashMap", "concurrent/ConcurrentMap"]], ["iterator", ["Iterator", "ListIterator", "Enumeration"]],
]);
const STRING_TYPES = new Set(["Ljava/lang/String;", "Ljava/lang/CharSequence;", "Ljava/lang/Comparable;", "Ljava/io/Serializable;"]);
const EXACT = /^Ljava\/lang\/(?:String|Integer|Long|Boolean|Byte|Short|Character|Float|Double|Number);$/;

export const baseOf = (type) => BASES.get(type) ?? (type === "Ljava/lang/Object;" ? null : /(?:Exception);$/.test(type) ? "Ljava/lang/RuntimeException;" : /Error;$/.test(type) ? "Ljava/lang/Error;" : "Ljava/lang/Object;");

const OWNERS = /^Landroidx\/(?:lifecycle|savedstate)\/(?:LifecycleOwner|ViewModelStoreOwner|HasDefaultViewModelProviderFactory|SavedStateRegistryOwner);$/;
const SHORTENED = /^L(?:androidx|android\/support|com\/google)\/.*\/[A-Za-z]\w{0,2}(?:\$\w{1,2})*;$/;
const PLAIN_LIBRARY = /^Landroidx\/(?!compose\/|lifecycle\/|activity\/|fragment\/|appcompat\/|navigation\/|recyclerview\/|viewpager|preference\/|work\/)/;
const NAMELESS = /^Landroidx\/(?!compose\/).*\$\d+;$/;
const MERGED = /^Landroidx\//, REUSED = /^Landroidx\/(?!lifecycle\/|activity\/|fragment\/|appcompat\/|navigation\/|recyclerview\/|viewpager|preference\/|work\/)/;
const partOf = (name) => name.split("/", 3).slice(0, 2).join("/");
const KEPT_NAME = /^L(?:androidx?|java|javax|kotlinx?|com|org|io)\//;
const FRAMEWORK = /^L(?:dalvik|java|javax|org\/(?:json|xmlpull|w3c|xml)|androidx(?!\/(?:savedstate|arch|room3?|collection|datastore|sqlite|lifecycle\/(?!(?:Mutable|Mediator)?LiveData;|ViewModelProvider;)))|com\/google\/android\/(?:gms|material|play)|com\/google\/firebase|com\/android\/internal)\//;

class VmClass {
  constructor(vm, dex, info) {
    Object.assign(this, { vm, dex, info, name: info.name, interfaces: info.interfaces, state: 0, statics: new Map(), methods: new Map(), slots: new Map(), virtuals: new Map(), fieldAccess: new Map() });
    this.library = isLibraryClass(info.name, vm.world?.homes);
    const members = dex.members(info.dataOffset);
    this.members = members;
    for (const entry of [...members.direct, ...members.virtual]) {
      const ref = dex.method(entry.id);
      if (ref) this.methods.set(ref.key, { cls: this, name: ref.name, key: ref.key, proto: ref.proto, id: entry.id, access: entry.access, offset: entry.code, code: null, words: ref.proto.parameters.reduce((n, p) => n + (isWide(p) ? 2 : 1), entry.access & 8 ? 0 : 1) });
    }
    for (const entry of [...members.staticFields, ...members.instanceFields]) {
      const field = dex.field(entry.id);
      if (field) { this.slots.set(`${field.name}:${field.type}`, `${info.name}${field.name}:${field.type}`); this.fieldAccess.set(`${field.name}:${field.type}`, entry.access); }
    }
    this.parent = info.parent ? vm.find(info.parent) : null;
    this.base = this.parent ? this.parent.base : info.parent ?? "Ljava/lang/Object;";
  }
}

export class Thread {
  constructor(name) { Object.assign(this, { name, frames: [], block: null, done: null, object: null, nest: 0, result: null, skips: 0 }); }
}

export class Vm {
  constructor(world, { maxSteps = 200e6, maxBytes = 700e6, deadline = Infinity } = {}) {
    Object.assign(this, { world, maxSteps, maxBytes, maxSpent: MAX_SPENT, deadline, steps: 0, calls: 0, outside: 0, used: 0, now: 0, nest: 0, skips: 0, failures: [] });
    this.sources = new Map();
    this.classes = new Map();
    this.opened = new Map();
    this.renamed = new Map();
    this.merged = new Map();
    this.mirrors = new Map();
    this.threads = [];
    this.tasks = [];
    this.polls = new Map();
    this.spentBy = new Map();
    this.extra = EXTRA_POOL;
    this.rests = 0;
    this.order = 0;
    this.current = null;
    this.dexes = [];
    this.zeroText = "divide by zero";
    this.identity = new WeakMap();
    this.nextIdentity = 0x1000;
  }

  addDex(dex) {
    const aligned = dex.bytes.byteOffset % 2 ? dex.bytes.slice() : dex.bytes;
    dex.units = new Uint16Array(aligned.buffer, aligned.byteOffset, aligned.byteLength >> 1);
    dex.methodRefs = [];
    dex.fieldRefs = [];
    this.dexes.push(dex);
    let added = 0;
    for (let i = 0; i < dex.classDefs.count; i++) {
      const name = dex.className(i);
      if (!this.sources.has(name)) { this.sources.set(name, { dex, index: i }); this.classes.delete(name); added++; }
    }
    if (!this.optimized) for (let i = 0; i < dex.fieldIds.count && !this.optimized; i++) this.optimized = dex.field(i)?.name === "$r8$classId";
    if (added && this.dexes.length > 1) this.relink();
    return added;
  }

  relink() {
    const known = [...this.classes.values()].filter(Boolean);
    let changed = false;
    for (const cls of known) if (!cls.parent && this.sources.has(cls.info.parent)) { cls.parent = this.find(cls.info.parent); changed ||= Boolean(cls.parent); }
    if (!changed) return;
    for (const cls of known) { cls.virtuals.clear(); let top = cls; for (let i = 0; top.parent && i < 200; i++) top = top.parent; cls.base = top.info.parent ?? "Ljava/lang/Object;"; }
  }

  charge(bytes) {
    this.used += bytes;
    if (this.used > this.maxBytes) throw new Stop("memory");
  }

  find(name) {
    const known = this.classes.get(name);
    if (known !== undefined) return known;
    const source = this.sources.get(name);
    if (!source || this.isFramework(name) || this.world.isReplaced(name)) { this.classes.set(name, null); return null; }
    this.classes.set(name, null);
    let cls = null;
    try {
      const info = source.dex.classInfo(source.index), { parent } = info;
      if (REUSED.test(parent) && partOf(parent) !== partOf(name) && !this.classes.get(parent) && !this.world.isModelled(parent)) { this.merged.set(parent, true); this.classes.delete(parent); }
      cls = new VmClass(this, source.dex, info);
    } catch (error) { if (error instanceof Stop) throw error; }
    this.classes.set(name, cls);
    return cls;
  }

  isFramework(name) {
    if (this.optimized && MERGED.test(name) && this.sources.has(name)) return false;
    if (name.includes("$$") || NAMELESS.test(name) || SHORTENED.test(name) || this.isRenamed(name) || this.isMerged(name)) return false;
    return (ANDROID_PART.test(name) || FRAMEWORK.test(name)) && !this.world.homes?.some((home) => name.startsWith(home));
  }

  isRenamed(name, depth = 0) {
    const source = MERGED.test(name) && this.sources.get(name);
    if (!source || depth > 12) return false;
    let known = this.renamed.get(name);
    if (known === undefined) {
      const info = source.dex.classInfo(source.index);
      this.renamed.set(name, known = [info.parent, ...info.interfaces].some((base) => base && (KEPT_NAME.test(base) ? this.isRenamed(base, depth + 1) : this.sources.has(base))));
    }
    return known;
  }

  isMerged(name, depth = 0) {
    const source = MERGED.test(name) && this.sources.get(name);
    if (!source || depth > 12) return false;
    let known = this.merged.get(name);
    if (known === undefined) {
      const { dex } = source, info = dex.classInfo(source.index), { staticFields, instanceFields } = dex.members(info.dataOffset);
      known = [...staticFields, ...instanceFields].some((entry) => dex.field(entry.id)?.name === "$r8$classId") || PLAIN_LIBRARY.test(name) && !this.world.isModelled(name) && (info.parent === "Ljava/lang/Object;" || this.isMerged(info.parent, depth + 1));
      this.merged.set(name, known);
    }
    return known;
  }

  shippedMethod(ref) {
    const { owner, key } = ref;
    if (!MERGED.test(owner) || !this.sources.has(owner) || this.world.handles(ref)) return null;
    const method = this.openShipped(owner)?.methods.get(key);
    return method?.offset && method.access & 8 ? method : null;
  }

  openShipped(owner) {
    const source = MERGED.test(owner) && this.sources.get(owner);
    if (!source) return null;
    let cls = this.opened.get(owner);
    if (cls === undefined) {
      try { cls = new VmClass(this, source.dex, source.dex.classInfo(source.index)); } catch (error) { if (error instanceof Stop) throw error; cls = null; }
      this.opened.set(owner, cls);
    }
    return cls;
  }

  findMethod(cls, key) {
    for (let c = cls; c; c = c.parent) { const method = c.methods.get(key); if (method) return method; }
    return null;
  }

  findVirtual(cls, key) {
    const known = cls.virtuals.get(key);
    if (known !== undefined) return known;
    let method = null;
    for (let c = cls; c && !method; c = c.parent) { const m = c.methods.get(key); if (m && (m.offset || !(m.access & 0x400))) method = m; }
    if (!method) {
      const seen = new Set();
      const queue = [];
      for (let c = cls; c; c = c.parent) queue.push(...c.interfaces);
      while (queue.length && !method && seen.size < 200) {
        const name = queue.shift();
        if (seen.has(name)) continue;
        seen.add(name);
        const face = this.find(name);
        if (!face) continue;
        const m = face.methods.get(key);
        if (m?.offset) method = m;
        queue.push(...face.interfaces);
      }
    }
    cls.virtuals.set(key, method);
    return method;
  }

  methodNamed(cls, name, count) {
    for (let c = cls; c; c = c.parent) for (const m of c.methods.values()) if (m.name === name && (count === undefined || m.proto.parameters.length === count) && !(m.access & 0x1040)) return m;
    return null;
  }

  initialize(cls) {
    if (cls.state) return;
    cls.state = 1;
    if (cls.parent) this.initialize(cls.parent);
    const { dex, info, members } = cls;
    let values = [];
    try { values = dex.staticValues(info.valuesOffset); } catch {}
    members.staticFields.forEach((entry, i) => {
      const field = dex.field(entry.id);
      if (!field) return;
      const given = values[i];
      let raw = isWide(field.type) ? 0n : 0;
      if (given && given.value !== null) {
        if (given.kind === 0x17) raw = dex.string(given.value);
        else if (given.kind === 0x18) raw = this.mirror(dex.type(given.value));
        else if (given.kind <= 6 || given.kind === 0x10 || given.kind === 0x11 || given.kind === 0x1f) raw = this.toRaw(field.type, given.value);
      }
      cls.statics.set(cls.slots.get(`${field.name}:${field.type}`), raw);
    });
    const start = cls.methods.get("<clinit>()V");
    if (start?.offset) {
      try { this.call(start, null, []); } catch (error) { if (!(error instanceof JavaThrow)) throw error; this.failures.push(`${cls.name} ${this.describe(error.object)}`); }
    }
  }

  mirror(type) {
    let object = this.mirrors.get(type);
    if (!object) { object = new JObject("Ljava/lang/Class;"); object.kind = "class"; object.n = type; this.mirrors.set(type, object); }
    return object;
  }

  toRaw(type, value) {
    const letter = type[0];
    if (letter === "V") return 0;
    if (letter === "L" || letter === "[") return value ?? 0;
    if (letter === "J") return typeof value === "bigint" ? long(value) : BigInt(Math.trunc(Number(value) || 0));
    if (letter === "D") return doubleBits(Number(value ?? 0));
    if (letter === "F") return floatBits(Number(value ?? 0));
    if (letter === "Z") return value ? 1 : 0;
    return Number(value ?? 0) | 0;
  }

  fromRaw(type, raw) {
    const letter = type[0];
    if (letter === "L" || letter === "[") return raw === 0 || raw === undefined ? null : raw;
    if (letter === "D") return typeof raw === "bigint" ? bitsDouble(raw) : 0;
    if (letter === "F") return bitsFloat(Number(raw) | 0);
    if (letter === "J") return typeof raw === "bigint" ? raw : BigInt(raw ?? 0);
    return typeof raw === "number" ? raw : 0;
  }

  newArray(type, size) {
    if (size < 0) throw this.error("Ljava/lang/NegativeArraySizeException;", String(size));
    if (size > 64e6) throw this.error("Ljava/lang/OutOfMemoryError;", "The phone has too little memory");
    const Kind = ARRAYS.get(type.slice(1));
    this.charge(size * (Kind ? Kind.BYTES_PER_ELEMENT : 8) + 16);
    return new JArray(type, Kind ? new Kind(size) : new Array(size).fill(0));
  }

  bytes(data) {
    this.charge(data.length);
    return new JArray("[B", new Int8Array(data.buffer, data.byteOffset, data.length).slice());
  }

  error(type, message = "") {
    const object = new JObject(type);
    object.kind = "throwable";
    object.n = { message, cause: null, trace: this.trace() };
    return new JavaThrow(object);
  }

  trace() { return (this.current?.frames ?? []).slice(-12).reverse().map((f) => `${f.method.cls.name}.${f.method.name}`); }

  describe(object) { return object instanceof JObject ? `${object.type.slice(1, -1).replaceAll("/", ".")}: ${object.n?.message ?? ""}` : String(object); }

  isType(type, target) {
    if (type === target || target === "Ljava/lang/Object;") return true;
    if (type[0] === "[") return target[0] === "[" && /^\[+L/.test(type) && target === "[Ljava/lang/Object;";
    for (let cls = this.find(type); cls; cls = cls.parent) {
      if (cls.name === target) return true;
      const queue = [...cls.interfaces];
      for (let i = 0; i < queue.length && i < 200; i++) {
        if (queue[i] === target) return true;
        const face = this.find(queue[i]);
        if (face) queue.push(...face.interfaces);
      }
      if (!cls.parent) return this.isType(cls.base, target);
    }
    for (let base = type; base; base = baseOf(base)) if (base === target) return true;
    return false;
  }

  isInstance(value, target) {
    if (value === 0 || value === null || value === undefined) return false;
    if (typeof value === "string") return target === "Ljava/lang/Object;" || STRING_TYPES.has(target);
    if (!(value instanceof JObject)) return value instanceof JArray && this.isType(value.type, target);
    if (this.isType(value.type, target)) return true;
    if (OWNERS.test(target)) { const base = value.cls?.base ?? ""; return /^Landroidx\/.*(?:Activity|Fragment);$/.test(base); }
    if (value.kind === "proxy") return value.n.interfaces.includes(target);
    if (value.kind === "box") return target === "Ljava/lang/Comparable;" || target === "Ljava/lang/Number;" && !/Boolean|Character/.test(value.type);
    if (target === "Ljava/lang/Iterable;" || target === "Ljava/util/Collection;") return value.kind === "list" || value.kind === "set";
    return KIND_TYPES.get(value.kind)?.includes(target.slice(11, -1)) ?? false;
  }

  castFails(value, target) {
    if (value === 0 || this.isInstance(value, target)) return false;
    if (typeof value === "string" || value.kind === "box") return EXACT.test(target) || Boolean(this.find(target));
    return value instanceof JObject && Boolean(value.cls) && !target.startsWith("Landroidx/") && Boolean(this.find(target));
  }

  methodRef(dex, index) {
    const ref = dex.method(index);
    if (!ref) throw this.error("Ljava/lang/NoSuchMethodError;");
    const { parameters, returns } = ref.proto;
    return (dex.methodRefs[index] = { owner: ref.owner, name: ref.name, key: ref.key, parameters, returns, target: undefined });
  }

  fieldRef(dex, index) {
    const field = dex.field(index);
    if (!field) throw this.error("Ljava/lang/NoSuchFieldError;");
    const id = `${field.name}:${field.type}`;
    let holder = null;
    const queue = [];
    for (let cls = this.find(field.owner) ?? this.opened.get(field.owner) ?? (PLAIN_LIBRARY.test(field.owner) ? this.openShipped(field.owner) : null); cls && !holder; cls = cls.parent) { if (cls.slots.has(id)) holder = cls; else queue.push(...cls.interfaces); }
    for (let i = 0; i < queue.length && i < 200 && !holder; i++) { const face = this.find(queue[i]); if (face?.slots.has(id)) holder = face; else if (face) queue.push(...face.interfaces); }
    return (dex.fieldRefs[index] = { owner: field.owner, name: field.name, type: field.type, holder, slot: holder ? holder.slots.get(id) : field.name });
  }

  readStatic(ref) {
    if (ref.holder) {
      if (!ref.holder.state) this.initialize(ref.holder);
      return ref.holder.statics.get(ref.slot) ?? (isWide(ref.type) ? 0n : 0);
    }
    return this.toRaw(ref.type, this.world.staticField(this, ref));
  }

  readField(object, ref) {
    if (object === 0) throw this.error("Ljava/lang/NullPointerException;", `Read ${ref.name} of nothing`);
    const value = object.fields?.get(ref.slot);
    if (value !== undefined) return ref.holder ? value : this.toRaw(ref.type, value);
    if (ref.holder) return isWide(ref.type) ? 0n : 0;
    const given = this.toRaw(ref.type, this.world.instanceField(this, object, ref));
    return given;
  }

  writeField(object, ref, value) {
    if (object === 0) throw this.error("Ljava/lang/NullPointerException;", `Write ${ref.name} of nothing`);
    if (!(object instanceof JObject)) return;
    object.set(ref.slot, ref.holder ? value : this.fromRaw(ref.type, value));
  }

  create(type) {
    this.charge(80);
    const cls = this.find(type);
    if (cls) { if (!cls.state) this.initialize(cls); return new JObject(type, cls); }
    return new JObject(type);
  }

  construct(type, key = "<init>()V", args = []) {
    const object = this.create(type);
    const method = object.cls?.methods.get(key);
    if (method) this.call(method, object, args);
    else if (!object.cls) this.world.call(this, { owner: type, name: "<init>", key, parameters: [], returns: "V" }, object, args);
    return object;
  }

  ownSize() {
    let size = 0;
    for (const dex of this.dexes) for (let i = 0; i < dex.classDefs.count && size <= SMALL_APP; i++) {
      const info = dex.classInfo(i);
      if (COMMON_CODE.test(info.name)) continue;
      try { const members = dex.members(info.dataOffset); size += members.direct.length + members.virtual.length; } catch {}
    }
    return size;
  }

  prepare(method) {
    if (method.code) return method.code;
    const { dex } = method.cls;
    const code = dex.code(method.offset);
    if (code.registers > 65535 || code.until <= code.from) throw this.error("Ljava/lang/VerifyError;", method.name);
    code.start = code.from >> 1;
    code.handlers = code.tries ? this.readTries(dex, code) : [];
    return (method.code = code);
  }

  readTries(dex, code) {
    const { view } = dex;
    const table = code.from + ((code.size + 1) & ~1) * 2;
    const list = table + code.tries * 8;
    const found = [];
    for (let i = 0; i < code.tries; i++) {
      const at = table + i * 8;
      const cursor = { at: list + view.getUint16(at + 6, true) };
      let size = 0;
      for (let shift = 0; ; shift += 7) { const b = dex.bytes[cursor.at++]; size |= (b & 127) << shift; if (!(b & 128)) { if (b & 64) size |= -1 << (shift + 7); break; } }
      const catches = [];
      for (let n = 0; n < Math.abs(size) && n < 1000; n++) catches.push({ type: dex.type(dex.leb(cursor)), pc: dex.leb(cursor) });
      if (size <= 0) catches.push({ type: null, pc: dex.leb(cursor) });
      const from = view.getUint32(at, true);
      found.push({ from, to: from + view.getUint16(at + 4, true), catches });
    }
    return found;
  }

  frameFor(method, words) {
    const code = this.prepare(method);
    const registers = new Array(Math.max(code.registers, words.length)).fill(0);
    const from = registers.length - words.length;
    for (let i = 0; i < words.length; i++) registers[from + i] = words[i];
    return { method, dex: method.cls.dex, units: method.cls.dex.units, start: code.start, handlers: code.handlers, regs: registers, pc: 0, at: 0, result: 0, returns: method.proto.returns };
  }

  wordsFor(method, self, args) {
    const words = method.access & 8 ? [] : [self ?? 0];
    method.proto.parameters.forEach((type, i) => { words.push(this.toRaw(type, args[i])); if (isWide(type)) words.push(0); });
    return words;
  }

  call(method, self, args) {
    if (!method.offset) return null;
    const thread = this.current ?? (this.current = new Thread("main"));
    if (this.nest > MAX_NEST) throw this.error("Ljava/lang/StackOverflowError;");
    const stop = thread.frames.length;
    if (method.access & 8 && !method.cls.state) this.initialize(method.cls);
    thread.frames.push(this.frameFor(method, this.wordsFor(method, self, args)));
    this.nest++;
    try { this.interpret(thread, stop, Infinity); } finally { this.nest--; if (thread.frames.length > stop) thread.frames.length = stop; }
    return this.fromRaw(method.proto.returns, thread.result);
  }

  invoke(object, name, args = [], count = args.length) {
    if (!(object instanceof JObject)) return null;
    if (object.kind === "proxy") return this.world.callProxy(this, object, { name, parameters: args.map(() => "Ljava/lang/Object;"), returns: "?", owner: object.type }, args);
    const method = object.cls && this.methodNamed(object.cls, name, count);
    const target = method && (this.findVirtual(object.cls, method.key) ?? method);
    if (target?.offset) return this.call(target, object, args);
    return this.world.call(this, { owner: object.cls?.base ?? object.type, name, key: name, parameters: [], returns: "?" }, object, args);
  }

  handleFrom() { throw this.error("Ljava/lang/IllegalAccessException;", "No access to this method"); }

  spawn(name, object, methodName, args = [], done = null) {
    const thread = new Thread(name);
    const method = object instanceof JObject && object.cls && this.methodNamed(object.cls, methodName, args.length);
    thread.object = object;
    thread.done = done;
    if (method?.offset) { this.enter(thread, method, object, args); this.threads.push(thread); }
    else if (object instanceof JObject) this.post(() => { this.guard(() => this.invoke(object, methodName, args)); done?.(null); });
    return thread;
  }

  enter(thread, method, self, args) {
    const before = this.current;
    this.current = thread;
    try { thread.frames.push(this.frameFor(method, this.wordsFor(method, self, args))); } finally { this.current = before; }
  }

  noteError(error) { if (!(error instanceof Stuck)) this.internal = `${error?.stack ?? error}`.slice(0, 600); }

  guard(action) {
    try { return action(); } catch (error) {
      if (error instanceof Stop) throw error;
      if (!(error instanceof JavaThrow)) { this.noteError(error); return null; }
      this.failures.push(`${this.describe(error.object)} at ${(error.object.n?.trace ?? []).slice(0, 6).join(" < ")}`);
      return null;
    } finally { if (this.current && !this.current.busy) this.current.spent = 0; }
  }

  stretch(caller, delay) {
    if (!caller || !delay || delay === Infinity) return delay;
    const count = (this.polls.get(caller) ?? 0) + 1;
    this.polls.set(caller, count);
    return count > PATIENT_POLLS ? delay * 1.2 ** Math.min(count - PATIENT_POLLS, 100) : delay;
  }

  post(run, delay = 0, repeat = null) {
    const task = { at: this.now + this.stretch(this.current?.frames.length ? this.trace()[0] : "", Math.max(0, Number(delay) || 0)), order: this.order++, run, repeat };
    if (this.tasks.length < 5000) this.tasks.push(task);
    return task;
  }

  tick() { return (this.now += 0.05); }

  cancel(test) { this.tasks = this.tasks.filter((task) => !test(task)); }

  wait(ready, milliseconds, value) { return new Block(ready, milliseconds === Infinity ? Infinity : this.now + this.stretch(this.current?.frames.length ? this.trace()[0] : "", milliseconds), value); }

  stepThreads(except) {
    let moved = false;
    for (const thread of [...this.threads]) {
      if (thread === except || thread.busy || !thread.frames.length) continue;
      if (thread.block) {
        if (!thread.block.ready() && thread.block.until > this.now || (thread.wakes = (thread.wakes ?? 0) + 1) > MAX_WAKES) { if (thread.wakes > MAX_WAKES) thread.block.until = Infinity; continue; }
        thread.frames.at(-1).result = this.toRaw(thread.waitType, this.guard(thread.block.value));
        thread.block = null;
      }
      moved = true;
      this.runThread(thread);
    }
    this.threads = this.threads.filter((t) => t.frames.length);
    return moved;
  }

  runThread(thread) {
    const before = this.current;
    this.current = thread;
    thread.busy = true;
    try { this.interpret(thread, 0, QUANTUM); } catch (error) {
      if (error instanceof Stop) throw error;
      if (!(error instanceof JavaThrow)) this.noteError(error);
      else this.failures.push(`${this.describe(error.object)} at ${(error.object.n?.trace ?? []).slice(0, 6).join(" < ")}`);
      thread.frames.length = 0;
      thread.block = null;
    } finally { this.current = before; thread.busy = false; }
    if (thread.frames.length && !thread.block) this.now += 1;
    if (!thread.frames.length) { const { done } = thread; thread.done = null; if (done) this.guard(() => done(thread.result)); }
  }

  nextTime() {
    let next = Infinity;
    for (const task of this.tasks) next = Math.min(next, task.at);
    for (const thread of this.threads) if (thread.block && !thread.busy) next = Math.min(next, thread.block.until);
    return next;
  }

  async drain(milliseconds, pause = null) {
    const limit = this.now + milliseconds;
    let turn = performance.now();
    for (;;) {
      this.check();
      if (pause && performance.now() - turn > 200) { await pause(); turn = performance.now(); }
      if (this.stepThreads(null)) continue;
      let due = null;
      for (const task of this.tasks) if (task.at <= this.now && (!due || task.at < due.at || task.at === due.at && task.order < due.order)) due = task;
      if (due) { this.runTask(due); continue; }
      const next = this.nextTime();
      if (next > limit) { this.now = limit; return; }
      this.now = Math.max(this.now + 0.001, next);
    }
  }

  runTask(task) {
    this.tasks.splice(this.tasks.indexOf(task), 1);
    if (task.repeat && (task.count = (task.count ?? 0) + 1) < 12) { task.at = this.now + Math.max(1, task.repeat); task.order = this.order++; this.tasks.push(task); }
    this.guard(task.run);
  }

  pump(block) {
    const thread = this.current;
    if ((this.pumping ?? 0) > 3) return block.value();
    this.pumping = (this.pumping ?? 0) + 1;
    const limit = Math.min(block.until, this.now + 60000);
    try {
      while (!block.ready() && this.now < limit) {
        this.check();
        if (this.stepThreads(thread)) continue;
        const due = this.tasks.find((t) => t.at <= this.now);
        if (due) { this.runTask(due); continue; }
        const next = this.nextTime();
        if (next > limit) { this.now = limit; break; }
        this.now = Math.max(this.now + 0.001, next);
      }
    } finally { this.pumping--; this.current = thread; }
    return block.value();
  }

  onMain(method, object, args, done) {
    const thread = new Thread("main");
    thread.object = object;
    thread.done = done;
    this.enter(thread, method, object, args);
    this.threads.push(thread);
    return thread;
  }

  check() {
    const reason = this.steps > this.maxSteps ? "steps" : performance.now() > this.deadline ? "time" : "";
    if (!reason) {
      const thread = this.current;
      if (!thread) return;
      thread.spent = (thread.spent ?? 0) + 1;
      if (thread.spent === 1) thread.startedAt = { rests: this.rests, sent: this.world.phone?.sends ?? 0 };
      const group = thread.name !== "main" && thread.object?.cls?.name;
      const shared = group ? (this.spentBy.get(group) ?? 0) + 1 : 0;
      if (group) this.spentBy.set(group, shared);
      if (thread.spent < this.maxSpent && shared < this.maxSpent) return;
      if (this.maxSpent === MAX_SPENT && this.extra > 0 && thread.spent < MAX_EXTRA && thread.spent * 2 > shared && this.rests - thread.startedAt.rests < 30 && (this.world.phone?.sends ?? 0) - thread.startedAt.sent < 5) {
        const now = performance.now();
        if (thread.extraFrom === undefined) { thread.extraFrom = now; thread.extraRoom = EXTRA_TIME - (this.extraUsed ?? 0); }
        if (now - thread.extraFrom < thread.extraRoom) { this.extra--; this.extraUsed = Math.max(this.extraUsed ?? 0, EXTRA_TIME - thread.extraRoom + now - thread.extraFrom); return; }
      }
      this.stuck = true;
      this.failures.push(`Endless loop at ${this.trace().join(" < ")}`);
      throw new Stuck();
    }
    this.failures.push(`Stopped at ${this.trace().join(" < ")}`);
    throw new Stop(reason);
  }

  findHandler(frame, object) {
    for (const range of frame.handlers) {
      if (frame.at < range.from || frame.at >= range.to) continue;
      for (const { type, pc } of range.catches) if (type === null || this.isInstance(object, type)) return pc;
    }
    return -1;
  }

  unwind(thread, stop, object) {
    const { frames } = thread;
    for (let i = frames.length - 1; i >= stop; i--) {
      const pc = this.findHandler(frames[i], object);
      if (pc < 0) continue;
      frames.length = i + 1;
      frames[i].pc = pc;
      frames[i].caught = object;
      return true;
    }
    return stop === 0 && this.skip(thread, object);
  }

  skip(thread, object) {
    const { frames } = thread;
    this.failures.push(`${this.describe(object)} at ${(object.n?.trace ?? []).slice(0, 6).join(" < ")}`);
    if (++thread.skips > 60 || ++this.skips > MAX_SKIPS) return false;
    for (let i = frames.length - 1; i >= 0; i--) {
      const frame = frames[i];
      const unit = frame.units[frame.start + frame.at];
      const op = unit & 255;
      if (op === 0x27 || frame.method.cls.library && i > 0) continue;
      frames.length = i + 1;
      if (op >= 0x6e && op <= 0x78) { const ref = frame.dex.methodRefs[frame.units[frame.start + frame.at + 1]]; frame.result = this.toRaw(ref?.returns ?? "V", ref ? this.world.fallback(this, ref.returns) : null); }
      else if (op >= 0x44 && op < 0x60 || op >= 0x1f && op <= 0x23 || op >= 0x60 && op <= 0x66) { const wide = op === 0x45 || op === 0x53 || op === 0x61; const to = op === 0x21 || op === 0x20 || op === 0x23 || op >= 0x52 && op <= 0x58 ? (unit >> 8) & 15 : unit >> 8; if (op !== 0x1f && !(op >= 0x4b && op <= 0x51) && !(op >= 0x59)) frame.regs[to] = wide ? 0n : 0; }
      frame.pc = frame.at + WIDTHS[op];
      return true;
    }
    return false;
  }

  interpret(thread, stop, quantum) {
    const { frames } = thread;
    for (;;) {
      try {
        if ((++this.calls & 255) === 0) { this.steps += 256 * 20; this.check(); }
        if (this.loop(thread, stop, quantum)) return;
      } catch (error) {
        let object;
        if (error instanceof JavaThrow) object = error.object;
        else if (error instanceof Stop || error instanceof Stuck) throw error;
        else if (error instanceof RangeError && /call stack/i.test(error.message)) object = this.error("Ljava/lang/StackOverflowError;").object;
        else { this.internal = `${error?.stack ?? error}`.slice(0, 600); object = this.error(error instanceof TypeError && /(?:null|undefined)/.test(error.message) ? "Ljava/lang/NullPointerException;" : "Ljava/lang/InternalError;", String(error?.message ?? error)).object; }
        if (!this.unwind(thread, stop, object)) { frames.length = Math.min(frames.length, stop); throw new JavaThrow(object); }
      }
    }
  }

  loop(thread, stop, quantum) {
    const { frames } = thread;
    let frame = frames.at(-1);
    let { dex, units, start, regs } = frame;
    let pc = frame.pc;
    let count = 0;
    for (;;) {
      if (++count >= 4096) {
        this.steps += count;
        quantum -= count;
        count = 0;
        frame.pc = frame.at = pc;
        this.check();
        if (quantum <= 0) return true;
      }
      const at = start + pc;
      const unit = units[at];
      const op = unit & 255;
      const a = unit >> 8;
      frame.at = pc;
      switch (op) {
        case 0x00: pc += 1; break;
        case 0x01: case 0x04: case 0x07: regs[a & 15] = regs[a >> 4]; pc += 1; break;
        case 0x02: case 0x05: case 0x08: regs[a] = regs[units[at + 1]]; pc += 2; break;
        case 0x03: case 0x06: case 0x09: regs[units[at + 1]] = regs[units[at + 2]]; pc += 3; break;
        case 0x0a: case 0x0b: case 0x0c: regs[a] = frame.result; pc += 1; break;
        case 0x0d: regs[a] = frame.caught ?? 0; pc += 1; break;
        case 0x0e: case 0x0f: case 0x10: case 0x11: {
          const value = op === 0x0e ? 0 : regs[a];
          frames.pop();
          if (frames.length <= stop) { thread.result = value; this.steps += count; return true; }
          frame = frames.at(-1);
          ({ dex, units, start, regs, pc } = frame);
          frame.result = value;
          break;
        }
        case 0x12: regs[a & 15] = unit >> 12 > 7 ? (unit >> 12) - 16 : unit >> 12; pc += 1; break;
        case 0x13: regs[a] = (units[at + 1] << 16) >> 16; pc += 2; break;
        case 0x14: regs[a] = units[at + 1] | (units[at + 2] << 16); pc += 3; break;
        case 0x15: regs[a] = units[at + 1] << 16; pc += 2; break;
        case 0x16: regs[a] = BigInt((units[at + 1] << 16) >> 16); pc += 2; break;
        case 0x17: regs[a] = BigInt(units[at + 1] | (units[at + 2] << 16)); pc += 3; break;
        case 0x18: regs[a] = long(BigInt(units[at + 1]) | (BigInt(units[at + 2]) << 16n) | (BigInt(units[at + 3]) << 32n) | (BigInt(units[at + 4]) << 48n)); pc += 5; break;
        case 0x19: regs[a] = long(BigInt(units[at + 1]) << 48n); pc += 2; break;
        case 0x1a: regs[a] = dex.string(units[at + 1]); pc += 2; break;
        case 0x1b: regs[a] = dex.string((units[at + 1] | (units[at + 2] << 16)) >>> 0); pc += 3; break;
        case 0x1c: regs[a] = this.mirror(dex.type(units[at + 1])); pc += 2; break;
        case 0x1d: case 0x1e: pc += 1; break;
        case 0x1f: {
          const type = dex.type(units[at + 1]);
          if (this.castFails(regs[a], type)) throw this.error("Ljava/lang/ClassCastException;", `${regs[a].type ?? "text"} is not ${type}`);
          pc += 2; break;
        }
        case 0x20: regs[a & 15] = this.isInstance(regs[a >> 4], dex.type(units[at + 1])) ? 1 : 0; pc += 2; break;
        case 0x21: { const array = regs[a >> 4]; if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;", "Length of nothing"); regs[a & 15] = array.data.length; pc += 1; break; }
        case 0x22: frame.pc = pc; regs[a] = this.create(dex.type(units[at + 1])); pc += 2; break;
        case 0x23: regs[a & 15] = this.newArray(dex.type(units[at + 1]), regs[a >> 4]); pc += 2; break;
        case 0x24: case 0x25: {
          const type = dex.type(units[at + 1]);
          const size = op === 0x24 ? a >> 4 : a;
          const array = this.newArray(type, size);
          const g = units[at + 2];
          for (let i = 0; i < size; i++) array.data[i] = regs[op === 0x25 ? g + i : i === 4 ? a & 15 : (g >> (i * 4)) & 15];
          frame.result = array; pc += 3; break;
        }
        case 0x26: this.fillArray(regs[a], dex, at + (units[at + 1] | (units[at + 2] << 16))); pc += 3; break;
        case 0x27: throw new JavaThrow(regs[a] === 0 ? this.error("Ljava/lang/NullPointerException;").object : regs[a]);
        case 0x28: pc += (a << 24) >> 24 || 1; break;
        case 0x29: pc += (units[at + 1] << 16) >> 16; break;
        case 0x2a: pc += units[at + 1] | (units[at + 2] << 16); break;
        case 0x2b: {
          const table = at + (units[at + 1] | (units[at + 2] << 16));
          const index = regs[a] - (units[table + 2] | (units[table + 3] << 16));
          pc += index >= 0 && index < units[table + 1] ? units[table + 4 + index * 2] | (units[table + 5 + index * 2] << 16) : 3; break;
        }
        case 0x2c: {
          const table = at + (units[at + 1] | (units[at + 2] << 16));
          const size = units[table + 1];
          let low = 0, high = size - 1, jump = 3;
          while (low <= high) {
            const mid = (low + high) >> 1;
            const key = units[table + 2 + mid * 2] | (units[table + 3 + mid * 2] << 16);
            if (key === regs[a]) { jump = units[table + 2 + size * 2 + mid * 2] | (units[table + 3 + size * 2 + mid * 2] << 16); break; }
            if (key < regs[a]) low = mid + 1; else high = mid - 1;
          }
          pc += jump; break;
        }
        case 0x2d: case 0x2e: case 0x2f: case 0x30: case 0x31: {
          const u = units[at + 1];
          let x = regs[u & 255], y = regs[u >> 8];
          if (op < 0x2f) { x = bitsFloat(x); y = bitsFloat(y); } else if (op < 0x31) { x = bitsDouble(x); y = bitsDouble(y); }
          regs[a] = x > y ? 1 : x == y ? 0 : x < y ? -1 : op === 0x2d || op === 0x2f ? -1 : 1;
          pc += 2; break;
        }
        case 0x32: pc += regs[a & 15] === regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x33: pc += regs[a & 15] !== regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x34: pc += regs[a & 15] < regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x35: pc += regs[a & 15] >= regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x36: pc += regs[a & 15] > regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x37: pc += regs[a & 15] <= regs[a >> 4] ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x38: pc += regs[a] === 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x39: pc += regs[a] !== 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x3a: pc += regs[a] < 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x3b: pc += regs[a] >= 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x3c: pc += regs[a] > 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x3d: pc += regs[a] <= 0 ? (units[at + 1] << 16) >> 16 : 2; break;
        case 0x44: case 0x45: case 0x46: case 0x47: case 0x48: case 0x49: case 0x4a: case 0x4b: case 0x4c: case 0x4d: case 0x4e: case 0x4f: case 0x50: case 0x51: {
          const u = units[at + 1];
          const array = regs[u & 255], index = regs[u >> 8];
          if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;", "Used a list that does not exist");
          if (!(index >= 0 && index < array.data.length)) throw this.error("Ljava/lang/ArrayIndexOutOfBoundsException;", `length=${array.data.length}; index=${index}`);
          if (op < 0x4b) regs[a] = array.data[index]; else array.data[index] = regs[a];
          pc += 2; break;
        }
        case 0x52: case 0x53: case 0x54: case 0x55: case 0x56: case 0x57: case 0x58: {
          const ref = dex.fieldRefs[units[at + 1]] ?? this.fieldRef(dex, units[at + 1]);
          regs[a & 15] = this.readField(regs[a >> 4], ref);
          pc += 2; break;
        }
        case 0x59: case 0x5a: case 0x5b: case 0x5c: case 0x5d: case 0x5e: case 0x5f: {
          const ref = dex.fieldRefs[units[at + 1]] ?? this.fieldRef(dex, units[at + 1]);
          this.writeField(regs[a >> 4], ref, regs[a & 15]);
          pc += 2; break;
        }
        case 0x60: case 0x61: case 0x62: case 0x63: case 0x64: case 0x65: case 0x66:
          regs[a] = this.readStatic(dex.fieldRefs[units[at + 1]] ?? this.fieldRef(dex, units[at + 1])); pc += 2; break;
        case 0x67: case 0x68: case 0x69: case 0x6a: case 0x6b: case 0x6c: case 0x6d: {
          const ref = dex.fieldRefs[units[at + 1]] ?? this.fieldRef(dex, units[at + 1]);
          if (ref.holder) { if (!ref.holder.state) this.initialize(ref.holder); ref.holder.statics.set(ref.slot, regs[a]); }
          pc += 2; break;
        }
        case 0x6e: case 0x6f: case 0x70: case 0x71: case 0x72: case 0x74: case 0x75: case 0x76: case 0x77: case 0x78: {
          const ref = dex.methodRefs[units[at + 1]] ?? this.methodRef(dex, units[at + 1]);
          const range = op > 0x73;
          const kind = range ? op - 0x74 : op - 0x6e;
          const size = range ? a : a >> 4;
          const g = units[at + 2];
          const words = new Array(size);
          for (let i = 0; i < size; i++) words[i] = regs[range ? g + i : i === 4 ? a & 15 : (g >> (i * 4)) & 15];
          const self = words[0];
          let method = null;
          if (kind === 3 || kind === 2) {
            if (ref.target === undefined) ref.target = this.world.replaces(ref) ? null : this.findMethod(this.find(ref.owner), ref.key) ?? (kind === 3 ? this.shippedMethod(ref) : null);
            method = ref.target;
            if (kind === 3 && method && !method.cls.state) this.initialize(method.cls);
          } else if (kind === 1) {
            method = this.findMethod(frame.method.cls.parent, ref.key);
          } else if (self instanceof JObject && self.cls) method = this.world.replaces(ref) ? null : this.findVirtual(self.cls, ref.key);
          else if (self === 0 && this.find(ref.owner)) throw this.error("Ljava/lang/NullPointerException;", `Called ${ref.name} of nothing`);
          frame.pc = pc + 3;
          if (method?.offset) {
            if (frames.length > MAX_DEPTH) throw this.error("Ljava/lang/StackOverflowError;");
            if (kind === 2 && self === 0) throw this.error("Ljava/lang/NullPointerException;");
            frame = this.frameFor(method, words);
            frames.push(frame);
            ({ dex, units, start, regs, pc } = frame);
            break;
          }
          if (method && method.access & 0x100) this.handedOver = (this.handedOver ?? 0) + 1;
          const result = this.callOutside(ref, kind, self, words, frame);
          if (result instanceof Block) {
            this.rests++;
            if (result.ready()) frame.result = this.toRaw(ref.returns, result.value());
            else if (stop === 0 && thread.frames.length && quantum !== Infinity) { thread.block = result; thread.waitType = ref.returns; this.steps += count; return true; }
            else frame.result = this.toRaw(ref.returns, this.pump(result));
          } else frame.result = this.toRaw(ref.returns, result);
          pc += 3; break;
        }
        case 0x7b: regs[a & 15] = -regs[a >> 4] | 0; pc += 1; break;
        case 0x7c: regs[a & 15] = ~regs[a >> 4]; pc += 1; break;
        case 0x7d: regs[a & 15] = long(-regs[a >> 4]); pc += 1; break;
        case 0x7e: regs[a & 15] = ~regs[a >> 4]; pc += 1; break;
        case 0x7f: regs[a & 15] = regs[a >> 4] ^ 0x80000000; pc += 1; break;
        case 0x80: regs[a & 15] = long(regs[a >> 4] ^ (1n << 63n)); pc += 1; break;
        case 0x81: regs[a & 15] = BigInt(regs[a >> 4]); pc += 1; break;
        case 0x82: regs[a & 15] = floatBits(regs[a >> 4]); pc += 1; break;
        case 0x83: regs[a & 15] = doubleBits(regs[a >> 4]); pc += 1; break;
        case 0x84: regs[a & 15] = Number(BigInt.asIntN(32, regs[a >> 4])); pc += 1; break;
        case 0x85: regs[a & 15] = floatBits(Number(regs[a >> 4])); pc += 1; break;
        case 0x86: regs[a & 15] = doubleBits(Number(regs[a >> 4])); pc += 1; break;
        case 0x87: regs[a & 15] = toInt(bitsFloat(regs[a >> 4])); pc += 1; break;
        case 0x88: regs[a & 15] = toLong(bitsFloat(regs[a >> 4])); pc += 1; break;
        case 0x89: regs[a & 15] = doubleBits(bitsFloat(regs[a >> 4])); pc += 1; break;
        case 0x8a: regs[a & 15] = toInt(bitsDouble(regs[a >> 4])); pc += 1; break;
        case 0x8b: regs[a & 15] = toLong(bitsDouble(regs[a >> 4])); pc += 1; break;
        case 0x8c: regs[a & 15] = floatBits(bitsDouble(regs[a >> 4])); pc += 1; break;
        case 0x8d: regs[a & 15] = (regs[a >> 4] << 24) >> 24; pc += 1; break;
        case 0x8e: regs[a & 15] = regs[a >> 4] & 0xffff; pc += 1; break;
        case 0x8f: regs[a & 15] = (regs[a >> 4] << 16) >> 16; pc += 1; break;
        case 0xfa: case 0xfb: frame.result = 0; pc += 4; break;
        case 0xfc: case 0xfd: frame.result = 0; pc += 3; break;
        case 0xfe: case 0xff: regs[a] = 0; pc += 2; break;
        default:
          if (op >= 0x90 && op <= 0xaf) { const u = units[at + 1]; regs[a] = this.math(op - 0x90, regs[u & 255], regs[u >> 8]); pc += 2; }
          else if (op >= 0xb0 && op <= 0xcf) { regs[a & 15] = this.math(op - 0xb0, regs[a & 15], regs[a >> 4]); pc += 1; }
          else if (op >= 0xd0 && op <= 0xd7) { const value = (units[at + 1] << 16) >> 16; const x = regs[a >> 4]; regs[a & 15] = op === 0xd1 ? (value - x) | 0 : this.math(op === 0xd0 ? 0 : op - 0xd0, x, value); pc += 2; }
          else if (op >= 0xd8 && op <= 0xe2) { const u = units[at + 1]; const value = (u << 16) >> 24; const x = regs[u & 255]; regs[a] = op === 0xd9 ? (value - x) | 0 : this.math(op === 0xd8 ? 0 : op - 0xd8, x, value); pc += 2; }
          else throw this.error("Ljava/lang/VerifyError;", `Unknown instruction ${op}`);
      }
    }
  }

  math(op, x, y) {
    switch (op) {
      case 0: return (x + y) | 0;
      case 1: return (x - y) | 0;
      case 2: return Math.imul(x, y);
      case 3: if (y === 0) throw this.error("Ljava/lang/ArithmeticException;", this.zeroText); return (x / y) | 0;
      case 4: if (y === 0) throw this.error("Ljava/lang/ArithmeticException;", this.zeroText); return (x % y) | 0;
      case 5: return x & y;
      case 6: return x | y;
      case 7: return x ^ y;
      case 8: return x << y;
      case 9: return x >> y;
      case 10: return (x >>> y) | 0;
      case 11: return long(x + y);
      case 12: return long(x - y);
      case 13: return long(x * y);
      case 14: if (y === 0n) throw this.error("Ljava/lang/ArithmeticException;", this.zeroText); return long(x / y);
      case 15: if (y === 0n) throw this.error("Ljava/lang/ArithmeticException;", this.zeroText); return x % y;
      case 16: return x & y;
      case 17: return x | y;
      case 18: return x ^ y;
      case 19: return long(x << BigInt(y & 63));
      case 20: return x >> BigInt(y & 63);
      case 21: return long(BigInt.asUintN(64, x) >> BigInt(y & 63));
      case 22: return floatBits(bitsFloat(x) + bitsFloat(y));
      case 23: return floatBits(bitsFloat(x) - bitsFloat(y));
      case 24: return floatBits(bitsFloat(x) * bitsFloat(y));
      case 25: return floatBits(bitsFloat(x) / bitsFloat(y));
      case 26: return floatBits(bitsFloat(x) % bitsFloat(y));
      case 27: return doubleBits(bitsDouble(x) + bitsDouble(y));
      case 28: return doubleBits(bitsDouble(x) - bitsDouble(y));
      case 29: return doubleBits(bitsDouble(x) * bitsDouble(y));
      case 30: return doubleBits(bitsDouble(x) / bitsDouble(y));
      default: return doubleBits(bitsDouble(x) % bitsDouble(y));
    }
  }

  fillArray(array, dex, table) {
    if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;");
    const { units } = dex;
    const width = units[table + 1];
    const size = Math.min(units[table + 2] | (units[table + 3] << 16), array.data.length);
    if (!array.data.BYTES_PER_ELEMENT) return;
    const from = (table + 4) * 2;
    const raw = new Uint8Array(units.buffer, units.byteOffset + from, size * width).slice();
    const bytes = new Uint8Array(array.data.buffer, array.data.byteOffset, array.data.byteLength);
    if (width === array.data.BYTES_PER_ELEMENT) bytes.set(raw);
  }

  numberOf(object) {
    let id = this.identity.get(object);
    if (!id) { id = this.nextIdentity = (Math.imul(this.nextIdentity, 16807) + 11) & 0xfffffff; this.identity.set(object, id); }
    return id;
  }

  callOutside(ref, kind, self, words, frame) {
    const args = [];
    let at = kind === 3 ? 0 : 1;
    for (const type of ref.parameters) { args.push(this.fromRaw(type, words[at])); at += isWide(type) ? 2 : 1; }
    const receiver = kind === 3 ? null : self === 0 ? null : self;
    if (kind === 2 && ref.owner === "Ljava/lang/String;" && ref.name === "<init>") {
      const text = this.world.newText(this, args);
      for (let i = 0; i < frame.regs.length; i++) if (frame.regs[i] === receiver) frame.regs[i] = text;
      return null;
    }
    if (kind === 1 && receiver?.cls && !receiver.kind && baseOf(ref.owner) === null) {
      if (ref.name === "equals") return args[0] === receiver;
      if (ref.name === "hashCode") return this.numberOf(receiver);
      if (ref.name === "toString") return `${receiver.type.slice(1, -1).replaceAll("/", ".")}@${this.numberOf(receiver).toString(16)}`;
    }
    if (receiver?.kind === "proxy" && kind !== 2) return this.world.callProxy(this, receiver, ref, args);
    let target = ref;
    if (kind === 1 || kind === 2 || receiver?.cls) {
      const cls = kind === 1 ? frame.method.cls : receiver?.cls;
      if (cls && (this.find(ref.owner) || kind === 1)) target = { ...ref, owner: cls.base, declared: ref.owner };
    }
    if (++this.outside % CALLS_PER_CHECK === 0) this.check();
    return this.world.call(this, target, receiver, args, kind);
  }
}
