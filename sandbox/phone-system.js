import { PICKED } from "./phone-state.js";
import { JArray, JObject } from "./phone-vm.js";
import { box, decode, encode, init, items, KINDS, make, newBuffer, readAll, show, texts, unsigned } from "./phone-java.js";

const A = (name) => `Landroid/${name};`;
const U = (name) => `Ljava/util/${name};`;
const MAX_FRAMES = 300, MAX_ENDINGS = 40, MAX_RETURNS = 3;
const same = (s) => s;

export function goAndReturn(vm, screen) {
  const { world } = vm;
  if (!(screen instanceof JObject) || !screen.cls || (screen.returns = (screen.returns ?? 0) + 1) > MAX_RETURNS) return;
  vm.post(() => world.sequence(screen, [["onPause"], ["onStop"], ["onRestart"], ["onStart"], ["onResume"]]), 800);
}

export function systemCalls(define, H, { mainRun, pushClick, typedInto, makeIntent, makeUri, startIntent, view, plain, nameOf }) {
  const later = (vm, time, object, name, args = []) => { if (object instanceof JObject && (vm.world.endings = (vm.world.endings ?? 0) + 1) <= MAX_ENDINGS) vm.post(() => { if (!object.cls || vm.methodNamed(object.cls, name, args.length)) mainRun(vm, object, name, args); }, time); };

  const numbers = (s) => [...s.n.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const usual = (s, a) => (a.length > 1 ? a[1] : /Boolean/.test(s.type) ? false : /SparseInt/.test(s.type) ? 0 : /SparseLong|LongLong/.test(s.type) ? 0n : null);
  define(H, ["SparseArray", "SparseIntArray", "SparseBooleanArray", "SparseLongArray", "LongSparseArray", "LongSparseLongArray"].map((n) => A(`util/${n}`)), { "<init>": init("sparse", () => new Map()) });
  const drop = (s, a) => { s.n.delete(a[0]); }, keep = (s, a) => { s.n.set(a[0], a[1]); };
  KINDS.set("sparse", new Map(Object.entries({
    get: (s, a) => (s.n.has(a[0]) ? s.n.get(a[0]) : usual(s, a)), put: keep, append: keep, set: keep, delete: drop, remove: drop, size: (s) => s.n.size, clear: (s) => { s.n.clear(); }, keyAt: (s, a) => numbers(s)[a[0]] ?? 0, valueAt: (s, a) => s.n.get(numbers(s)[a[0]]) ?? usual(s, []), indexOfKey: (s, a) => numbers(s).indexOf(a[0]), indexOfValue: (s, a) => numbers(s).findIndex((k) => s.n.get(k) === a[0]),
    contains: (s, a) => s.n.has(a[0]), removeAt: (s, a) => { s.n.delete(numbers(s)[a[0]]); }, setValueAt: (s, a) => { s.n.set(numbers(s)[a[0]], a[1]); }, clone: (s) => make(s.type, "sparse", new Map(s.n)),
  })));

  const order = (vm, x, y) => { const [p, q] = [x, y].map((v) => (v?.kind === "box" ? v.n : v)); if (typeof p !== "object" && typeof q !== "object") return p < q ? -1 : p > q ? 1 : 0; return Number(vm.invoke(p, "compareTo", [q])) || 0; };
  const sorted = (vm, s) => [...s.n.values()].map(([k, v]) => [k, v]).sort((x, y) => (s.comparator ? Number(vm.invoke(s.comparator, "compare", [x[0], y[0]])) : order(vm, x[0], y[0])));
  const against = (vm, s, x, y) => (s.comparator ? Number(vm.invoke(s.comparator, "compare", [x, y])) : order(vm, x, y));
  const near = { ceiling: (vm, s, key) => sorted(vm, s).find(([k]) => against(vm, s, k, key) >= 0), higher: (vm, s, key) => sorted(vm, s).find(([k]) => against(vm, s, k, key) > 0), floor: (vm, s, key) => sorted(vm, s).findLast(([k]) => against(vm, s, k, key) <= 0), lower: (vm, s, key) => sorted(vm, s).findLast(([k]) => against(vm, s, k, key) < 0) };
  for (const [name, look] of Object.entries(near)) {
    define(H, [U("TreeMap"), U("NavigableMap"), U("concurrent/ConcurrentSkipListMap")], { [`${name}Entry`]: (s, a, vm) => { const found = look(vm, s, a[0]); return found ? make(U("AbstractMap$SimpleEntry"), "entry", { k: found[0], v: found[1] }) : null; }, [`${name}Key`]: (s, a, vm) => look(vm, s, a[0])?.[0] ?? null });
    define(H, [U("TreeSet"), U("NavigableSet"), U("concurrent/ConcurrentSkipListSet")], { [name]: (s, a, vm) => look(vm, s, a[0])?.[0] ?? null });
  }

  define(H, A("content/UriMatcher"), {
    "<init>": (s, a) => { s.kind = "matcher"; s.n = { none: a[0], rules: [] }; }, addURI: (s, a) => { s.n.rules.push([`${a[0]}/${String(a[1] ?? "").replace(/^\//, "")}`, a[2]]); },
    match: (s, a, vm) => { const path = plain(vm, a[0]).replace(/^\w+:\/\//, "").replace(/[?#].*$/, "").replace(/\/$/, "").split("/"); return s.n.rules.find(([rule]) => { const parts = rule.replace(/\/$/, "").split("/"); return parts.length === path.length && parts.every((p, i) => p === "*" || p === path[i] || p === "#" && /^\d+$/.test(path[i])); })?.[1] ?? s.n.none; },
  });

  const frame = (s, a, vm) => { if ((vm.world.frames = (vm.world.frames ?? 0) + 1) > MAX_FRAMES) return; const wait = Number(a.find((v) => typeof v === "bigint") ?? 0n); vm.post(() => { if (s.dropped?.has(a[0])) { s.dropped.delete(a[0]); return; } mainRun(vm, a[0], "doFrame", [BigInt(Math.trunc((vm.now + 9e6) * 1e6))]); }, 16 + wait); };
  define(H, A("view/Choreographer"), { getInstance: (s, a, vm) => (vm.world.choreographer ??= new JObject(A("view/Choreographer"))), postFrameCallback: frame, postFrameCallbackDelayed: frame, removeFrameCallback: (s, a) => { (s.dropped ??= new Set()).add(a[0]); } });

  define(H, A("content/Context"), {
    bindService: (s, a, vm) => {
      const intent = a[0], link = a.find((v, i) => i > 0 && v instanceof JObject && (v.cls ? vm.methodNamed(v.cls, "onServiceConnected", 2) : v.kind === "proxy")), name = nameOf(intent?.n?.component);
      startIntent(vm, intent, "service");
      if (name && link) vm.post(() => { const service = vm.world.running.get(name)?.object; if (!service) return; const binder = (service.binder ??= vm.guard(() => vm.invoke(service, "onBind", [intent]))); if (binder instanceof JObject) mainRun(vm, link, "onServiceConnected", [intent.n.component, binder]); }, 200);
      return Boolean(name);
    },
  });
  define(H, A("os/Binder"), { attachInterface: (s, a) => { s.owner = a[0]; s.face = a[1]; }, queryLocalInterface: (s, a) => (s.face === a[0] ? s.owner ?? null : null), getInterfaceDescriptor: (s) => s.face ?? null, transact: (s, a, vm) => Boolean(s.cls && vm.methodNamed(s.cls, "onTransact", 4) && vm.invoke(s, "onTransact", a)), isBinderAlive: () => true, pingBinder: () => true, linkToDeath: () => {}, unlinkToDeath: () => true, getCallingUid: () => 10234, getCallingPid: () => 4242, clearCallingIdentity: () => 0n, restoreCallingIdentity: () => {} });
  define(H, A("os/Messenger"), { "<init>": (s, a) => { s.handler = a[0]; }, send: (s, a, vm) => { if (s.handler) vm.invoke(s.handler, "sendMessage", [a[0]]); }, getBinder: (s) => (s.link ??= Object.assign(new JObject(A("os/Binder")), { messenger: s })) });
  define(H, A("os/ResultReceiver"), { "<init>": () => {}, send: (s, a, vm) => mainRun(vm, s, "onReceiveResult", a) });

  const parcel = (values = []) => make(A("os/Parcel"), "parcel", { values, at: 0 });
  const write = (s, a) => { s.n.values.push(a[0] ?? null); }, read = (none) => (s) => s.n.values[s.n.at++] ?? none;
  define(H, A("os/Parcel"), { obtain: () => parcel() });
  KINDS.set("parcel", new Map(Object.entries({
    ...Object.fromEntries(["Int", "Long", "String", "Float", "Double", "Byte", "ByteArray", "Parcelable", "Serializable", "Bundle", "Value", "List", "StringList", "TypedList", "Map", "StringArray", "IntArray", "StrongBinder", "TypedObject", "Boolean", "CharSequence", "StrongInterface"].map((n) => [`write${n}`, write])),
    ...Object.fromEntries([["Int", 0], ["Long", 0n], ["String", null], ["Float", 0], ["Double", 0], ["Byte", 0], ["Parcelable", null], ["Serializable", null], ["Bundle", null], ["Value", null], ["StrongBinder", null], ["TypedObject", null], ["Boolean", false], ["CharSequence", null]].map(([n, none]) => [`read${n}`, read(none)])),
    createByteArray: read(null), createStringArray: read(null), createStringArrayList: read(null), createTypedArrayList: read(null), createIntArray: read(null), readArrayList: read(null), writeNoException: () => {}, readException: () => {}, writeInterfaceToken: () => {}, enforceInterface: () => {}, setDataPosition: (s, a) => { if (!a[0]) s.n.at = 0; }, dataPosition: (s) => s.n.at, dataSize: (s) => s.n.values.length, dataAvail: (s) => s.n.values.length - s.n.at, recycle: () => {}, appendFrom: () => {},
    marshall: (s, a, vm) => vm.bytes(encode(s.n.values.map((v) => (v instanceof JArray && v.data?.BYTES_PER_ELEMENT === 1 ? decode(unsigned(v)) : typeof v === "object" && v !== null ? "" : show(vm, v))).join("\n"))), unmarshall: (s, a) => { s.n.values.push(a[0]); },
  })));

  const opened = (s, a, vm) => { if (!s || s.shownOnce) return; s.shownOnce = true; if (s.cls) vm.post(() => vm.world.sequence(s, [["onCreate", [null]], ["onStart"]].filter(([name, args = []]) => vm.methodNamed(s.cls, name, args.length)))); if (s.onShow) later(vm, 100, s.onShow, "onShow", [s]); };
  define(H, [A("app/Dialog"), A("app/AlertDialog")], { show: opened, setOnShowListener: (s, a) => { s.onShow = a[0]; }, setOnDismissListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onDismiss", args: [s] }); }, setOnCancelListener: (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method: "onCancel", args: [s] }); } });

  const ended = (vm, object, s, start = "onAnimationStart", end = "onAnimationEnd") => { later(vm, 100, object, start, [s]); later(vm, 600, object, end, [s]); };
  define(H, A("view/animation/Animation"), { setAnimationListener: (s, a, vm) => ended(vm, a[0], s), getDuration: () => 300n });
  for (const name of ["AlphaAnimation", "TranslateAnimation", "ScaleAnimation", "RotateAnimation", "AnimationSet"]) define(H, A(`view/animation/${name}`), { setAnimationListener: (s, a, vm) => ended(vm, a[0], s) });
  define(H, A("view/animation/AnimationUtils"), { loadAnimation: () => new JObject(A("view/animation/Animation")), currentAnimationTimeMillis: (s, a, vm) => BigInt(Math.trunc(vm.now + 9e6)) });
  const animator = { addListener: (s, a, vm) => ended(vm, a[0], s), addUpdateListener: (s, a, vm) => later(vm, 300, a[0], "onAnimationUpdate", [s]), setIntValues: (s, a) => { s.last = box("I", items(null, a[0]).at(-1) ?? 100); }, setFloatValues: (s, a) => { s.last = box("F", items(null, a[0]).at(-1) ?? 1); }, getAnimatedValue: (s) => s.last ?? box("F", 1), getAnimatedFraction: () => 1, isRunning: () => false, isStarted: () => false, getDuration: () => 300n, ...Object.fromEntries(["setDuration", "clone", "setTarget"].map((n) => [n, same])) };
  const moving = (type) => (letter) => (s, a) => { const made = new JObject(A(`animation/${type}`)), values = a.at(-1); made.last = box(letter, values instanceof JArray && values.data.length ? values.data.at(-1) : letter === "I" ? 100 : 1); return made; };
  for (const type of ["ValueAnimator", "ObjectAnimator"]) define(H, A(`animation/${type}`), { ...animator, ofFloat: moving(type)("F"), ofInt: moving(type)("I"), ofArgb: moving(type)("I") });
  define(H, [A("animation/AnimatorSet"), A("animation/Animator")], animator);
  const glide = make(A("view/ViewPropertyAnimator"), "glide", null);
  define(H, A("view/View"), { animate: () => glide, startAnimation: () => {} });
  KINDS.set("glide", new Map(Object.entries({ ...Object.fromEntries(["alpha", "alphaBy", "translationX", "translationY", "translationYBy", "scaleX", "scaleY", "rotation", "rotationBy", "x", "y", "setDuration", "setStartDelay", "setInterpolator", "setUpdateListener", "withLayer"].map((n) => [n, same])), withEndAction: (s, a, vm) => { later(vm, 400, a[0], "run"); return s; }, withStartAction: (s, a, vm) => { later(vm, 10, a[0], "run"); return s; }, setListener: (s, a, vm) => { if (a[0]) ended(vm, a[0], null); return s; }, start: () => {}, cancel: () => {} })));

  define(H, A("view/ViewTreeObserver"), { addOnGlobalLayoutListener: (s, a, vm) => later(vm, 50, a[0], "onGlobalLayout"), addOnPreDrawListener: (s, a, vm) => later(vm, 50, a[0], "onPreDraw"), addOnDrawListener: (s, a, vm) => later(vm, 50, a[0], "onDraw"), addOnWindowFocusChangeListener: (s, a, vm) => later(vm, 50, a[0], "onWindowFocusChanged", [1]), isAlive: () => true });
  define(H, A("view/SurfaceHolder"), { addCallback: (s, a, vm) => { later(vm, 50, a[0], "surfaceCreated", [s]); later(vm, 80, a[0], "surfaceChanged", [s, 1, 1080, 2400]); } });

  const played = { setOnPreparedListener: (s, a, vm) => later(vm, 300, a[0], "onPrepared", [new JObject(A("media/MediaPlayer"))]), setOnCompletionListener: (s, a, vm) => later(vm, 5000, a[0], "onCompletion", [new JObject(A("media/MediaPlayer"))]) };
  define(H, [A("media/MediaPlayer"), A("widget/VideoView")], { ...played, create: () => new JObject(A("media/MediaPlayer")), isPlaying: () => true, getDuration: () => 5000, getCurrentPosition: () => 0 });

  const touch = (action) => make(A("view/MotionEvent"), "touch", action);
  KINDS.set("touch", new Map(Object.entries({ getAction: (s) => s.n, getActionMasked: (s) => s.n, getActionIndex: () => 0, getX: () => 200, getY: () => 300, getRawX: () => 200, getRawY: () => 300, getPointerCount: () => 1, getPointerId: () => 0, getEventTime: (s, a, vm) => BigInt(Math.trunc(vm.now + 9e6)), getDownTime: (s, a, vm) => BigInt(Math.trunc(vm.now + 9e6)), findPointerIndex: () => 0 })));
  define(H, A("view/MotionEvent"), { obtain: (s, a) => touch(a.find((v) => typeof v === "number") ?? 0) });
  const heard = (method, args) => (s, a, vm) => { if (a[0]) pushClick(vm, { object: a[0], method, args: args(s, vm) }); };
  define(H, A("view/View"), { setOnTouchListener: (s, a, vm) => { if (a[0]) for (const action of [0, 1]) pushClick(vm, { object: a[0], method: "onTouch", args: [s, touch(action)] }); }, setOnFocusChangeListener: heard("onFocusChange", (s) => [s, 1]) });
  define(H, A("widget/TextView"), { addTextChangedListener: (s, a, vm) => { if (!a[0]) return; const text = typedInto(vm, s); pushClick(vm, { object: a[0], method: "onTextChanged", args: [text, 0, 0, text.length] }); pushClick(vm, { object: a[0], method: "afterTextChanged", args: [make(A("text/SpannableStringBuilder"), "text", { value: text })] }); }, setOnEditorActionListener: heard("onEditorAction", (s) => [s, 6, null]) });
  define(H, A("widget/AdapterView"), { setOnItemSelectedListener: heard("onItemSelected", (s, vm) => [s, view(vm), 1, 1n]), setOnItemLongClickListener: heard("onItemLongClick", (s, vm) => [s, view(vm), 0, 0n]) });
  define(H, A("widget/SeekBar"), { setOnSeekBarChangeListener: heard("onProgressChanged", (s) => [s, 50, 1]) });
  define(H, "Landroidx/swiperefreshlayout/widget/SwipeRefreshLayout;", { setOnRefreshListener: heard("onRefresh", () => []) });

  define(H, A("appwidget/AppWidgetProvider"), { onReceive: (s, a, vm) => { if (/APPWIDGET_UPDATE/.test(a[1]?.n?.action ?? "")) mainRun(vm, s, "onUpdate", [a[0], new JObject(A("appwidget/AppWidgetManager")), new JArray("[I", new Int32Array([1]))]); } });
  define(H, A("appwidget/AppWidgetManager"), { getInstance: () => new JObject(A("appwidget/AppWidgetManager")), getAppWidgetIds: () => new JArray("[I", new Int32Array([1])) });

  const locale = (s, a, vm) => make(U("Locale"), "locale", vm.world.place.locale);
  define(H, A("content/res/Configuration"), { getLocales: () => new JObject(A("os/LocaleList")), diff: () => 0, getLayoutDirection: () => 0, setLocale: () => {}, setTo: () => {} });
  define(H, A("os/LocaleList"), { get: locale, size: () => 1, isEmpty: () => false, toLanguageTags: (s, a, vm) => vm.world.place.locale.replace("_", "-"), getDefault: () => new JObject(A("os/LocaleList")), getAdjustedDefault: () => new JObject(A("os/LocaleList")), getFirstMatch: locale, indexOf: () => 0 });
  define(H, A("content/pm/ApplicationInfo"), { loadLabel: (s, a, vm) => s.appLabel ?? vm.world.manifest.label });

  define(H, A("security/keystore/KeyGenParameterSpec$Builder"), { "<init>": init("keyspec", (a) => ({ alias: a[0], purposes: a[1], size: 0, blocks: [], paddings: [], digests: [], asks: false })), build: (s) => make(A("security/keystore/KeyGenParameterSpec"), "keyspec", s.n) });
  const settle = (name) => (s, a, vm) => { s.n[name] = a[0] instanceof JArray ? items(vm, a[0]) : a[0]; return s; };
  KINDS.set("keyspec", new Map(Object.entries({ setKeySize: settle("size"), setBlockModes: settle("blocks"), setEncryptionPaddings: settle("paddings"), setDigests: settle("digests"), setUserAuthenticationRequired: settle("asks"), getKeySize: (s) => s.n.size, getBlockModes: (s) => texts(s.n.blocks), getEncryptionPaddings: (s) => texts(s.n.paddings), getDigests: (s) => texts(s.n.digests), getPurposes: (s) => s.n.purposes, getKeystoreAlias: (s) => s.n.alias, isUserAuthenticationRequired: (s) => Boolean(s.n.asks), getUserAuthenticationValidityDurationSeconds: () => -1, ...Object.fromEntries(["setRandomizedEncryptionRequired", "setIsStrongBoxBacked", "setUserAuthenticationValidityDurationSeconds", "setUserAuthenticationParameters", "setInvalidatedByBiometricEnrollment", "setCertificateSubject", "setCertificateSerialNumber", "setCertificateNotBefore", "setCertificateNotAfter", "setUnlockedDeviceRequired", "setKeyValidityStart", "setKeyValidityEnd", "setAlgorithmParameterSpec", "setSignaturePaddings"].map((n) => [n, same])) })));

  define(H, A("view/View$MeasureSpec"), { getSize: (s, a) => a[0] & 0x3fffffff, getMode: (s, a) => a[0] & 0xc0000000 | 0, makeMeasureSpec: (s, a) => (a[0] & 0x3fffffff | a[1]) | 0 });
  define(H, A("view/View"), {
    setMeasuredDimension: (s, a) => { s.measured = [a[0], a[1]]; }, getMeasuredWidth: (s) => s.measured?.[0] ?? 1080, getMeasuredHeight: (s) => s.measured?.[1] ?? 2400, resolveSize: (s, a) => (a[1] & 0xc0000000 ? a[1] & 0x3fffffff : a[0]),
    measure: (s, a, vm) => { if (s.cls && !s.measuring && vm.methodNamed(s.cls, "onMeasure", 2)) { s.measuring = true; try { vm.invoke(s, "onMeasure", a); } finally { s.measuring = false; } } }, layout: (s, a, vm) => { if (s.cls && !s.placing && vm.methodNamed(s.cls, "onLayout", 5)) { s.placing = true; try { vm.invoke(s, "onLayout", [1, ...a]); } finally { s.placing = false; } } },
  });

  const answer = (vm, intent) => { const action = intent?.n?.action ?? "", wanted = `${intent?.n?.data ? plain(vm, intent.n.data) : ""} ${intent?.n?.type ?? ""}`; if (/\.PICK$|GET_CONTENT$/.test(action) && /content:\/\/(?:com\.android\.)?contacts|vnd\.android\.cursor\.(?:dir|item)\/(?:contact|person|phone|raw_contact)/.test(wanted)) return [-1, makeIntent(null, [], makeUri(PICKED))]; return /GET_CONTENT|OPEN_DOCUMENT|ACTION_PICK|action\.PICK/.test(action) ? [-1, makeIntent(null, [], makeUri("content://media/external/images/media/1"))] : [/SETTINGS/.test(action) ? 0 : -1, makeIntent(null, [])]; };
  define(H, A("app/Activity"), { startActivityForResult: (s, a, vm) => { startIntent(vm, a[0], "activity"); if (a[0]?.kind === "intent" && !nameOf(a[0].n.component)) vm.post(() => mainRun(vm, s, "onActivityResult", [a[1], ...answer(vm, a[0])]), 700); }, setResult: () => {} });
  KINDS.set("answer", new Map(Object.entries({ getResultCode: (s) => s.n[0], getData: (s) => s.n[1] })));

  define(H, "Ljava/io/ObjectInputStream;", {
    "<init>": (s, a, vm) => { const data = readAll(vm, a[0]); s.kind = "in"; s.n = { data, at: data[0] === 0xac && data[1] === 0xed ? 4 : 0 }; },
    readObject: (s, a, vm) => {
      const { data, at } = s.n, tag = data[at], size = tag === 0x74 ? data[at + 1] << 8 | data[at + 2] : data.length - at;
      if (tag === 0x70) { s.n.at++; return null; }
      if (at >= data.length) throw vm.error("Ljava/io/EOFException;");
      const from = at + (tag === 0x74 ? 3 : 0);
      s.n.at = tag === 0x74 ? from + size : data.length;
      return decode(data.subarray(from, tag === 0x74 ? from + size : data.length));
    },
  });

  const CODEC_ROOM = 16384;
  define(H, A("media/MediaCodec"), {
    dequeueInputBuffer: (s) => (s.ended ? -1 : 0), getInputBuffer: () => newBuffer(new Uint8Array(CODEC_ROOM)), getOutputBuffer: () => newBuffer(new Uint8Array(0)),
    getInputBuffers: () => new JArray("[Ljava/nio/ByteBuffer;", [newBuffer(new Uint8Array(CODEC_ROOM))]), getOutputBuffers: () => new JArray("[Ljava/nio/ByteBuffer;", [newBuffer(new Uint8Array(0))]),
    queueInputBuffer: (s, a) => { if (a[4] & 4) s.ended = true; }, signalEndOfInputStream: (s) => { s.ended = true; }, flush: (s) => { s.ended = false; },
    dequeueOutputBuffer: (s, a) => { if (!s.ended) return -1; for (const [name, value] of [["offset", 0], ["size", 0], ["presentationTimeUs", 0n], ["flags", 4]]) a[0]?.set(name, value); return 0; },
  });

  const parted = { character: "grapheme", word: "word", line: "word", sentence: "sentence" };
  const breaks = (type, unit) => make(type, "breaks", { unit, text: "", stops: [0], at: 0 });
  for (const type of [A("icu/text/BreakIterator"), "Ljava/text/BreakIterator;"]) define(H, type, Object.fromEntries(Object.keys(parted).map((unit) => [`get${unit[0].toUpperCase()}${unit.slice(1)}Instance`, () => breaks(type, unit)])));
  const step = (s, to) => { if (to < 0 || to >= s.n.stops.length) return -1; s.n.at = to; return s.n.stops[to]; };
  KINDS.set("breaks", new Map(Object.entries({
    setText: (s, a, vm) => { const text = show(vm, a[0]).slice(0, 20000); s.n.text = text; s.n.at = 0; s.n.stops = [...new Intl.Segmenter("en", { granularity: parted[s.n.unit] }).segment(text)].map((part) => part.index).concat(text.length || []); if (!s.n.stops.length) s.n.stops = [0]; },
    first: (s) => step(s, 0), last: (s) => step(s, s.n.stops.length - 1), next: (s, a) => step(s, s.n.at + (a[0] ?? 1)), previous: (s) => step(s, s.n.at - 1), current: (s) => s.n.stops[s.n.at],
    following: (s, a) => step(s, s.n.stops.findIndex((stop) => stop > a[0])), preceding: (s, a) => step(s, s.n.stops.findLastIndex((stop) => stop < a[0])), isBoundary: (s, a) => s.n.stops.includes(a[0]), getRuleStatus: (s) => (/[\p{L}\p{N}]/u.test(s.n.text.slice(s.n.stops[s.n.at - 1] ?? 0, s.n.stops[s.n.at])) ? 200 : 0),
  })));

  define(H, A("net/VpnService"), { prepare: (s, a, vm) => { if (vm.world.phone.asked.has("vpn")) return null; return makeIntent("com.android.vpndialogs.ConfirmDialog"); }, protect: () => true });
  define(H, A("net/VpnService$Builder"), { establish: () => new JObject(A("os/ParcelFileDescriptor")), ...Object.fromEntries(["addAddress", "addRoute", "addDnsServer", "addSearchDomain", "setSession", "setMtu", "setBlocking", "setConfigureIntent", "addAllowedApplication", "addDisallowedApplication", "allowFamily", "setMetered", "allowBypass", "setUnderlyingNetworks"].map((n) => [n, same])) });
  return answer;
}
