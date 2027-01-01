import { ClassFile, describe, isWideType, shapeOf } from "./java-class.js";
import { isShown, realBytes, typeFacts } from "./java-real.js";
import { bitsDouble, bitsFloat, Block, doubleBits, floatBits, JArray, JavaThrow, JObject, Stop, Stuck, Vm } from "./phone-vm.js";

const MAX_DEPTH = 1200, QUANTUM = 20000, MAX_SKIPS = 400, MAX_THREAD_SKIPS = 60, MAX_BREAKS = 400, STALL = 8, MAX_THROWS = 3000, MAX_LOST = 6000, FULL_WORK = 260e6;
const OBJECT = "Ljava/lang/Object;", STRING = "Ljava/lang/String;", HANDLE = "Ljava/lang/invoke/MethodHandle;";
const BOXED = new Map([["Ljava/lang/Integer;", "I"], ["Ljava/lang/Long;", "J"], ["Ljava/lang/Boolean;", "Z"], ["Ljava/lang/Float;", "F"], ["Ljava/lang/Double;", "D"], ["Ljava/lang/Byte;", "B"], ["Ljava/lang/Short;", "S"], ["Ljava/lang/Character;", "C"]]);
const WRAPPERS = new Map([...BOXED].map(([type, letter]) => [letter, type]));
const NEW_ARRAYS = ["", "", "", "", "[Z", "[C", "[F", "[D", "[B", "[S", "[I", "[J"];
const PLATFORM = /^L(?:java|jdk|sun|javafx|javax\/(?:crypto|net|swing|sound|sql|script|security|management|imageio|naming|print|rmi|xml|tools|lang|accessibility)|com\/sun\/(?!jna)|org\/(?:w3c\/dom|xml\/sax|ietf\/jgss))\//;
const STREAMS = /^(?:stream|parallelStream|spliterator)\(/, TASKS = /^Ljava\/(?:util\/(?:function\/|Comparator;)|lang\/CharSequence;)/;
const LIBRARY = /^L(?:kotlin|kotlinx|scala|groovy|io\/netty|okhttp3|okio|org\/(?:apache|slf4j|bouncycastle|objectweb|json|jetbrains|intellij|spongepowered|jsoup|yaml|sqlite)|com\/(?:google|fasterxml|squareup|sun\/jna|mojang|llamalad7|electronwill))\//;

const long = (v) => BigInt.asIntN(64, v);
const LONG_MAX = 2n ** 63n - 1n, LONG_MIN = -(2n ** 63n);
const toLong = (v) => (Number.isNaN(v) ? 0n : v >= 2 ** 63 ? LONG_MAX : v <= -(2 ** 63) ? LONG_MIN : BigInt(Math.trunc(v)));
const toInt = (v) => (Number.isNaN(v) ? 0 : v >= 2147483647 ? 2147483647 : v <= -2147483648 ? -2147483648 : Math.trunc(v));
const isReference = (type) => type[0] === "L" || type[0] === "[";
const wordCount = (types) => types.reduce((n, type) => n + (isWideType(type) ? 2 : 1), 0);

class Slots {
  constructor(cls) { this.cls = cls; this.values = new Array(cls.size).fill(undefined); this.extra = null; }
  get(slot) { const at = this.cls.placeOf(slot); return at < 0 ? this.extra?.get(slot) : this.values[at]; }
  has(slot) { return this.get(slot) !== undefined; }
  set(slot, value) { const at = this.cls.placeOf(slot); if (at < 0) (this.extra ??= new Map()).set(slot, value); else this.values[at] = value; return this; }
  *[Symbol.iterator]() {
    for (let cls = this.cls; cls; cls = cls.parent) for (const [slot, at] of cls.places) if (this.values[at] !== undefined) yield [slot, this.values[at]];
    if (this.extra) yield* this.extra;
  }
}

class Cells {
  constructor() { this.cells = new Map(); }
  cell(slot) { let cell = this.cells.get(slot); if (!cell) this.cells.set(slot, (cell = { value: undefined })); return cell; }
  get(slot) { return this.cells.get(slot)?.value; }
  has(slot) { return this.get(slot) !== undefined; }
  set(slot, value) { this.cell(slot).value = value; return this; }
}

class JavaClass {
  constructor(vm, { name, parent = OBJECT, interfaces = [], access = 1, file = null, source = "" }) {
    Object.assign(this, { vm, name, file, source, interfaces, info: { name, parent, access, interfaces }, state: 0, statics: new Cells(), places: new Map(), methods: new Map(), slots: new Map(), virtuals: new Map(), library: LIBRARY.test(name), staticSlots: new Set() });
    for (const member of file?.methods ?? []) this.addMethod(member.name, member.type, member.access, { member, offset: member.attributes.has("Code") ? 1 : 0 });
    for (const field of file?.fields ?? []) { const id = `${field.name}:${field.type}`; this.slots.set(id, `${name}${id}`); if (field.access & 8) this.staticSlots.add(id); }
    this.parent = parent ? vm.find(parent) : null;
    this.base = this.parent ? this.parent.base : parent ?? OBJECT;
    this.size = this.parent?.size ?? 0;
    for (const [id, slot] of this.slots) if (!this.staticSlots.has(id)) this.places.set(slot, this.size++);
  }
  placeOf(slot) { for (let cls = this; cls; cls = cls.parent) { const at = cls.places?.get(slot); if (at !== undefined) return at; } return -1; }
  addMethod(name, type, access, extra) {
    const { parameters, returns, words } = shapeOf(type);
    this.methods.set(name + type, { cls: this, name, key: name + type, proto: { parameters, returns }, access, words: words + (access & 8 ? 0 : 1), code: null, member: null, bridge: null, offset: 0, ...extra });
  }
}

class Frame {
  constructor(method, code, regs) {
    this.method = method;
    this.file = method.cls.file;
    this.code = code.bytes;
    this.handlers = code.handlers;
    this.regs = regs;
    this.stack = [];
    this.sp = 0;
    this.pc = 0;
    this.at = 0;
    this.result = 0;
    this.waiting = "";
    this.caught = 0;
    this.returns = method.proto.returns;
    this.expects = undefined;
  }
}

const BRIDGE = { bytes: Uint8Array.of(0xfe, 0xff), handlers: [], lines: [], stack: 4, locals: 0 };

export class JavaVm extends Vm {
  constructor(world, options) {
    super(world, options);
    this.zeroText = "/ by zero";
    this.maxSpent = 200000;
    this.counter = 0;
    this.epoch = 0;
    this.maxDepth = MAX_DEPTH;
    this.overflows = 0;
    this.broken = "";
    this.breaks = [];
    this.stepLimit = Infinity;
    this.seenAt = performance.now();
    this.lost = 0;
    this.faces = new Map();
    this.kinships = new Map();
  }

  addClass(name, load, source = "") {
    if (this.sources.has(name)) return false;
    this.sources.set(name, { load, source });
    this.classes.delete(name);
    this.epoch++;
    return true;
  }

  isPlatform(name) { return PLATFORM.test(name); }

  find(name) {
    const known = this.classes.get(name);
    if (known !== undefined) return known;
    this.classes.set(name, null);
    if (isShown(name)) return this.realClass(name);
    const source = this.sources.get(name);
    if (!source || PLATFORM.test(name) || this.world.isReplaced(name)) return null;
    let cls = null;
    try {
      const bytes = source.load();
      if (bytes) { this.charge(bytes.length); const file = new ClassFile(bytes); if (file.name === name) cls = new JavaClass(this, { name, parent: file.parent, interfaces: file.interfaces, access: file.access, file, source: source.source }); }
    } catch (error) {
      if (error instanceof Stop) throw error;
      this.broken ||= `${name.slice(1, -1).replaceAll("/", ".")} is damaged`;
    }
    this.classes.set(name, cls);
    return cls;
  }

  realClass(name) {
    const bytes = realBytes(name);
    if (!bytes) return null;
    const file = new ClassFile(bytes), cls = new JavaClass(this, { name, parent: file.parent, interfaces: file.interfaces, access: file.access, file, source: "" });
    cls.library = cls.real = true;
    this.classes.set(name, cls);
    return cls;
  }

  face(name) {
    let cls = this.faces.get(name);
    if (cls === undefined) {
      const bytes = isShown(name) ? null : realBytes(name);
      cls = null;
      if (bytes) { const file = new ClassFile(bytes); cls = new JavaClass(this, { name, interfaces: file.interfaces, access: file.access, file }); cls.library = cls.real = true; cls.state = 1; }
      this.faces.set(name, cls);
    }
    return cls;
  }

  findVirtual(cls, key) {
    const known = cls.virtuals.get(key);
    if (known !== undefined) return known;
    const own = super.findVirtual(cls, key);
    if (own?.offset || STREAMS.test(key)) return own;
    let top = cls;
    const waiting = [...cls.interfaces];
    while (top.parent) { top = top.parent; waiting.push(...top.interfaces ?? []); }
    if (top.info.parent && top.info.parent !== OBJECT) return own;
    const checked = new Set(waiting);
    let found = null;
    for (const name of checked) {
      const inner = this.find(name);
      if (inner) { for (const one of inner.interfaces) checked.add(one); continue; }
      const face = this.face(name), method = face?.methods.get(key);
      if (method?.offset && !(method.access & 10) && !(TASKS.test(name) && this.world.route("", name, "", "", method.name))) { found = method; break; }
      for (const one of typeFacts(name)?.faces ?? []) checked.add(one);
    }
    if (found) cls.virtuals.set(key, found);
    return found ?? own;
  }

  isType(type, target) {
    if (type === target || target === OBJECT) return true;
    const key = `${type}>${target}`;
    let known = this.kinships.get(key);
    if (known === undefined || known.epoch !== this.epoch) this.kinships.set(key, (known = { epoch: this.epoch, answer: this.isKin(type, target) }));
    return known.answer;
  }

  isKin(type, target) {
    if (type[0] === "[") {
      if (target[0] !== "[") return target === "Ljava/lang/Cloneable;" || target === "Ljava/io/Serializable;";
      return isReference(type.slice(1)) && isReference(target.slice(1)) && this.isType(type.slice(1), target.slice(1));
    }
    if (!typeFacts(target) && PLATFORM.test(target)) return super.isType(type, target);
    const checked = new Set([type]);
    for (const name of checked) {
      if (name === target) return true;
      const cls = this.find(name), facts = cls ? null : typeFacts(name);
      if (cls) { if (cls.info.parent) checked.add(cls.info.parent); for (const one of cls.interfaces) checked.add(one); }
      else if (facts) { if (facts.parent) checked.add(facts.parent); for (const one of facts.faces) checked.add(one); }
      else if (super.isType(name, target)) return true;
    }
    return false;
  }

  makeClass(name, interfaces) {
    const cls = new JavaClass(this, { name, interfaces });
    cls.state = 1;
    this.classes.set(name, cls);
    return cls;
  }

  methodNamed(cls, name, count) {
    let spare = null;
    for (let c = cls; c; c = c.parent) for (const m of c.methods?.values() ?? []) if (m.name === name && (count === undefined || m.proto.parameters.length === count)) { if (!(m.access & 0x1040)) return m; spare ??= m; }
    if (spare) return spare;
    const queue = [];
    for (let c = cls; c; c = c.parent) queue.push(...c.interfaces ?? []);
    for (let i = 0; i < queue.length && i < 200; i++) {
      const face = this.find(queue[i]);
      if (!face) continue;
      for (const m of face.methods.values()) if (m.name === name && m.offset && (count === undefined || m.proto.parameters.length === count)) return m;
      queue.push(...face.interfaces);
    }
    return null;
  }

  initialize(cls) {
    if (cls.state) return;
    cls.state = 1;
    if (cls.parent) this.initialize(cls.parent);
    const { file } = cls;
    for (const field of file?.fields ?? []) {
      if (!(field.access & 8)) continue;
      const given = field.attributes.get("ConstantValue");
      const slot = cls.slots.get(`${field.name}:${field.type}`);
      cls.statics.set(slot, given ? this.constant(file, file.view.getUint16(given.at)) : isWideType(field.type) ? 0n : 0);
    }
    const start = cls.methods.get("<clinit>()V");
    if (!start?.offset) return;
    try { this.call(start, null, []); } catch (error) {
      if (!(error instanceof JavaThrow)) throw error;
      this.fail(error.object, `the start of ${cls.name.slice(1, -1)}`);
    }
  }

  fail(object, where = "") {
    const text = `${this.describe(object)}${where ? ` in ${where}` : ""}`;
    this.failures.push(`${text} at ${(object.n?.trace ?? []).slice(0, 6).join(" < ")}`);
    this.broken ||= text;
    this.recordBreak(text, object.n?.trace ?? []);
  }

  recordBreak(text, trace) { if (this.breaks.length < MAX_BREAKS) this.breaks.push({ text, trace: trace.slice(0, 12) }); }

  check() {
    const now = performance.now(), gap = now - this.seenAt;
    this.seenAt = now;
    if (gap > STALL && this.lost < MAX_LOST) { this.lost += gap; this.deadline += gap; }
    if (now > this.deadline && this.lost < MAX_LOST && this.steps < FULL_WORK) { this.deadline = now + 500; this.lost += 500; }
    if (this.steps > this.stepLimit) throw new Stop("phase");
    const thread = this.current;
    if (thread?.limit && (thread.spent ?? 0) >= thread.limit) { this.failures.push(`Too long at ${this.trace().join(" < ")}`); this.recordBreak("It took too long", this.trace()); throw new Stuck(); }
    super.check();
  }

  noteError(error) {
    super.noteError(error);
    if (!(error instanceof Stuck)) this.recordBreak("The fake PC could not run a part of this program", this.trace());
  }

  error(type, message = "") {
    const thrown = super.error(type, message);
    thrown.object.ours = true;
    return thrown;
  }

  traceOf(frame) {
    let line = 0;
    for (const [pc, number] of frame.method.code?.lines ?? []) { if (pc > frame.at) break; line = number; }
    return { cls: frame.method.cls.name, method: frame.method.name, line, file: frame.file?.source() ?? null };
  }

  trace(self = null) {
    const frames = (this.current?.frames ?? []).filter((frame) => !frame.method.bridge);
    while (self && frames.length && frames.at(-1).method.name === "<init>" && frames.at(-1).regs[0] === self) frames.pop();
    return frames.slice(-40).reverse().map((frame) => { const { cls, method, line, file } = this.traceOf(frame); const text = new String(`${cls}.${method}`); text.line = line; text.file = file; return text; });
  }

  constant(file, index) {
    const known = file.constants[index];
    if (known !== undefined) return known;
    const tag = file.tags[index], at = file.at[index];
    let value = 0;
    if (tag === 3 || tag === 4) value = file.view.getInt32(at);
    else if (tag === 5 || tag === 6) value = file.view.getBigInt64(at);
    else if (tag === 8) value = file.text(file.short(index));
    else if (tag === 7) value = this.mirror(file.type(index));
    else if (tag === 15) value = this.handleFrom(file.handle(index));
    else if (tag === 16) value = this.methodType(file.text(file.short(index)));
    else if (tag === 17) value = this.dynamicConstant(file, index);
    file.constants[index] = value;
    return value;
  }

  methodType(text) {
    const { parameters, returns } = shapeOf(text);
    const object = new JObject("Ljava/lang/invoke/MethodType;");
    object.kind = "methodtype";
    object.n = { parameters, returns };
    return object;
  }

  makeHandle(parameters, returns, rest) {
    const object = new JObject(HANDLE);
    object.kind = "handle";
    object.n = { parameters, returns, ...rest };
    return object;
  }

  handleFrom(given) {
    const { kind, ref } = given ?? {};
    if (!ref) throw this.error("Ljava/lang/NoSuchMethodError;", "A missing method handle");
    if (kind === 1) return this.makeHandle([ref.owner], ref.type, { kind, ref });
    if (kind === 2) return this.makeHandle([], ref.type, { kind, ref });
    if (kind === 3) return this.makeHandle([ref.owner, ref.type], "V", { kind, ref });
    if (kind === 4) return this.makeHandle([ref.type], "V", { kind, ref });
    if (kind === 6) return this.makeHandle(ref.parameters, ref.returns, { kind, ref });
    if (kind === 8) return this.makeHandle(ref.parameters, ref.owner, { kind, ref });
    return this.makeHandle([ref.owner, ...ref.parameters], ref.returns, { kind, ref });
  }

  bridgeMethod(handle, parameters, returns, captured = [], capturedTypes = [], access = 8, cls = this.handleClass ??= this.makeClass("Ljava/lang/invoke/LambdaForm;", [])) {
    return { cls, name: "invoke", key: `invoke${describe(parameters, returns)}`, proto: { parameters, returns }, access, words: wordCount(parameters) + (access & 8 ? 0 : 1), code: BRIDGE, bridge: { handle, captured, types: capturedTypes }, offset: 1 };
  }

  runHandle(handle, args) {
    if (!(handle instanceof JObject) || handle.kind !== "handle") return null;
    const { parameters, returns } = handle.n;
    return this.call(this.bridgeMethod(handle, parameters, returns), null, args);
  }

  convert(raw, from, to) {
    if (from === to || to === "V") return raw;
    const boxed = BOXED.get(to);
    if (isReference(from)) {
      if (isReference(to)) return raw;
      if (raw === 0) throw this.error("Ljava/lang/NullPointerException;", "Unboxed nothing");
      return this.toRaw(to, raw?.kind === "box" ? raw.n : typeof raw === "string" ? 0 : raw?.n ?? 0);
    }
    const value = this.fromRaw(from, raw);
    if (from === "V") return isWideType(to) ? 0n : 0;
    if (!isReference(to)) return this.toRaw(to, value);
    const object = new JObject(WRAPPERS.get(boxed ?? from) ?? OBJECT);
    object.kind = "box";
    object.n = boxed && boxed !== from ? this.fromRaw(boxed, this.toRaw(boxed, value)) : value;
    return object;
  }

  splitWords(types, words, at = 0) {
    return types.map((type) => { const value = words[at] ?? (isWideType(type) ? 0n : 0); at += isWideType(type) ? 2 : 1; return value; });
  }

  joinWords(types, values) {
    const words = [];
    types.forEach((type, i) => { words.push(values[i]); if (isWideType(type)) words.push(0); });
    return words;
  }

  prepare(method) {
    if (method.code) return method.code;
    const code = method.cls.file.code(method.member);
    if (!code) throw this.error("Ljava/lang/VerifyError;", method.name);
    return (method.code = code);
  }

  frameFor(given, words) {
    const method = given.template ? this.frameForBridge(given, words) : given;
    const code = this.prepare(method);
    const regs = new Array(Math.max(code.locals, words.length)).fill(0);
    for (let i = 0; i < words.length; i++) regs[i] = words[i];
    return new Frame(method, code, regs);
  }

  resolveField(ref) {
    const id = `${ref.name}:${ref.type}`;
    let holder = null;
    const queue = [];
    for (let cls = this.find(ref.owner); cls && !holder; cls = cls.parent) { if (cls.slots.has(id)) holder = cls; else queue.push(...cls.interfaces); }
    for (let i = 0; i < queue.length && i < 200 && !holder; i++) { const face = this.find(queue[i]); if (face?.slots.has(id)) holder = face; else if (face) queue.push(...face.interfaces); }
    ref.holder = holder;
    ref.epoch = this.epoch;
    ref.slot = holder ? holder.slots.get(id) : ref.name;
    ref.cell = holder?.staticSlots.has(id) && holder.statics instanceof Cells ? holder.statics.cell(ref.slot) : null;
    ref.place = holder && !ref.cell ? holder.placeOf(ref.slot) : -1;
    return ref;
  }

  field(file, index) {
    const ref = file.member(index);
    if (!ref?.field) throw this.error("Ljava/lang/NoSuchFieldError;");
    return ref.holder === undefined || ref.holder === null && ref.epoch !== this.epoch ? this.resolveField(ref) : ref;
  }

  unwind(thread, stop, object) {
    const { frames } = thread;
    if (this.world.mod && frames.length) {
      const { method } = frames.at(-1);
      method.throws = (method.throws ?? 0) + 1;
      if (method.throws > MAX_THROWS) { method.throws = 0; this.recordBreak("The same error came back again and again", this.trace()); throw new Stuck(); }
    }
    for (let i = frames.length - 1; i >= stop; i--) {
      const pc = this.findHandler(frames[i], object);
      if (pc < 0) continue;
      const frame = frames[i];
      frames.length = i + 1;
      frame.pc = pc;
      frame.stack[0] = object;
      frame.sp = 1;
      frame.waiting = "";
      return true;
    }
    return this.skip(thread, stop, object);
  }

  castFails(value, target) {
    if (!super.castFails(value, target)) return false;
    return !(this.world.mod && value instanceof JObject && this.find(target)?.info.access & 0x200);
  }

  isOurs(object) { for (let i = 0; object && i < 10; i++, object = object.n?.cause) if (object.ours) return true; return false; }

  skip(thread, stop, object) {
    if (stop && !thread.frames[stop]?.method.name.startsWith("<clinit>")) return false;
    this.fail(object);
    if (object.type === "Ljava/lang/StackOverflowError;" || !this.isOurs(object) || ++thread.skips > MAX_THREAD_SKIPS || ++this.skips > MAX_SKIPS) return false;
    const { frames } = thread;
    for (let i = frames.length - 1; i >= stop; i--) {
      const frame = frames[i];
      const op = frame.code[frame.at];
      if (op < 0xb6 || op > 0xba || frame.method.cls.library && i > stop) continue;
      frames.length = i + 1;
      const returns = frame.expects ?? "V";
      this.push(frame, returns, this.toRaw(returns, this.world.fallback(this, returns)));
      return true;
    }
    return false;
  }

  push(frame, type, value) {
    if (type === "V") return;
    frame.stack[frame.sp++] = value;
    if (isWideType(type)) frame.stack[frame.sp++] = 0;
  }

  create(type) {
    const object = super.create(type);
    if (object.cls?.size) object.fields = new Slots(object.cls);
    return object;
  }

  readField(object, ref) {
    if (ref.place >= 0 && object?.fields instanceof Slots) return object.fields.values[ref.place] ?? (isWideType(ref.type) ? 0n : 0);
    return super.readField(object === 0 ? this.world.standIn(ref.owner) ?? 0 : object, ref);
  }

  writeField(object, ref, value) {
    if (ref.place >= 0 && object?.fields instanceof Slots) object.fields.values[ref.place] = value;
    else super.writeField(object, ref, value);
  }

  readStatic(ref) {
    if (!ref.cell) return super.readStatic(ref);
    if (!ref.holder.state) this.initialize(ref.holder);
    return ref.cell.value ?? (isWideType(ref.type) ? 0n : 0);
  }

  dispatch(ref, kind, words, frame) {
    if (words[0] === 0 && (kind === 0 || kind === 1)) words[0] = this.world.standIn(ref.owner) ?? 0;
    const self = words[0];
    let method = null;
    if (kind === 3 || kind === 2) {
      if (ref.target === undefined || ref.target === null && ref.epoch !== this.epoch) {
        const owner = this.world.replaces(ref) ? null : this.find(ref.owner);
        ref.target = owner && (ref.name === "<init>" ? owner.methods.get(ref.key) ?? null : this.findMethod(owner, ref.key) ?? this.findVirtual(owner, ref.key));
        if (!owner && (kind === 2 && ref.name !== "<init>" || !this.world.route(ref.owner, ref.owner, "", "", ref.name))) { const target = this.face(ref.owner)?.methods.get(ref.key); if (target?.offset) ref.target = target; }
        ref.epoch = this.epoch;
      }
      method = ref.target;
      if (kind === 3 && method && !method.cls.state) this.initialize(method.cls);
      if (kind === 2 && self === 0) throw this.error("Ljava/lang/NullPointerException;", `Called ${ref.name} of nothing`);
    } else if (self instanceof JObject && self.cls) {
      if (ref.seen !== self.cls || ref.seenAt !== this.epoch) { ref.seen = self.cls; ref.seenAt = this.epoch; ref.found = this.world.replaces(ref) ? null : this.findVirtual(self.cls, ref.key); }
      method = ref.found;
      if (!method && self.cls.lambda && this.isType(self.cls.name, ref.owner)) method = null;
    } else if (self === 0) throw this.error("Ljava/lang/NullPointerException;", `Called ${ref.name} of nothing`);
    if (method?.offset) {
      if (this.current.frames.length > this.maxDepth) {
        if (this.world.mod && ++this.overflows > 5) { this.recordBreak("A part of it calls itself without an end", this.trace()); throw new Stuck(); }
        throw this.error("Ljava/lang/StackOverflowError;");
      }
      return this.frameFor(method, words);
    }
    if (method && method.access & 0x100) {
      const plain = method.access & 8;
      const args = this.splitWords(method.proto.parameters, words, plain ? 0 : 1).map((raw, i) => this.fromRaw(method.proto.parameters[i], raw));
      return this.toRaw(ref.returns, this.world.nativeCall(this, method, plain ? null : self, args));
    }
    if (self instanceof JObject && self.kind === "handle" && kind === 0 && /^invoke(?:Exact|Basic)?$/.test(ref.name)) return this.frameFor(this.bridgeMethod(self, ref.parameters, ref.returns), words.slice(1));
    const result = this.callOutside(ref, kind, self, words, frame);
    return result instanceof Block ? result : this.toRaw(ref.returns, result);
  }

  spawn(name, object, methodName, args = [], done = null, caught = false) {
    const count = this.tasks.length, thread = super.spawn(name, object, methodName, args, done);
    thread.caught = caught;
    if (this.tasks.length > count) this.tasks.at(-1).run = () => {
      let value = null, failed = null;
      try { value = this.invoke(object, methodName, args); } catch (error) {
        if (error instanceof Stop) throw error;
        if (!(error instanceof JavaThrow)) this.noteError(error);
        else { failed = error.object; if (!caught) this.failures.push(this.describe(failed)); }
      }
      if (done) this.guard(() => done(value, failed));
    };
    return thread;
  }

  runThread(thread) {
    const before = this.current;
    this.current = thread;
    thread.busy = true;
    try { this.interpret(thread, 0, QUANTUM); } catch (error) {
      if (error instanceof Stop) throw error;
      if (!(error instanceof JavaThrow)) this.noteError(error);
      else { thread.failed = error.object; if (!thread.caught) this.failures.push(`${this.describe(error.object)} at ${(error.object.n?.trace ?? []).slice(0, 6).join(" < ")}`); }
      thread.frames.length = 0;
      thread.block = null;
    } finally { this.current = before; thread.busy = false; }
    if (thread.frames.length && !thread.block) this.now += 1;
    if (!thread.frames.length) { const { done } = thread; thread.done = null; if (done) this.guard(() => done(thread.result, thread.failed ?? null)); }
  }

  wait(ready, milliseconds, value) {
    const thread = this.current, block = super.wait(ready, milliseconds, value);
    const { value: answer } = block;
    block.value = () => {
      try { return answer(); } catch (error) {
        if (!(error instanceof JavaThrow) || thread?.block !== block) throw error;
        thread.raised = error;
        return null;
      }
    };
    return block;
  }

  callOutside(ref, kind, self, words, frame) {
    if (kind === 2 && ref.owner === STRING && ref.name === "<init>") {
      const args = this.splitWords(ref.parameters, words, 1).map((raw, i) => this.fromRaw(ref.parameters[i], raw));
      const text = this.world.newText(this, args, ref);
      for (let i = 0; i < frame.regs.length; i++) if (frame.regs[i] === self) frame.regs[i] = text;
      for (let i = 0; i < frame.sp; i++) if (frame.stack[i] === self) frame.stack[i] = text;
      return null;
    }
    if (kind === 2 && ref.name !== "<init>") return super.callOutside(ref, 1, self, words, frame);
    return super.callOutside(ref, kind, self, words, frame);
  }

  enterBridge(frame) {
    const { method, regs } = frame;
    const { handle, captured, types } = method.bridge;
    const { kind, ref, run, parameters, returns } = handle.n;
    const from = [...types, ...method.proto.parameters];
    const given = [...captured, ...this.splitWords(method.proto.parameters, regs, method.access & 8 ? 0 : 1)];
    const values = parameters.map((type, i) => (i < given.length ? this.convert(given[i], from[i], type) : isWideType(type) ? 0n : 0));
    frame.expects = returns;
    if (run) { const result = run(this, values.map((raw, i) => this.fromRaw(parameters[i], raw))); return result instanceof Block ? result : this.toRaw(returns, result); }
    if (kind <= 4) {
      if (ref.holder === undefined) this.resolveField(ref);
      if (kind === 1) return this.readField(values[0], ref);
      if (kind === 2) return this.readStatic(ref);
      if (kind === 3) this.writeField(values[0], ref, values[1]);
      else this.writeStatic(ref, values[0]);
      return 0;
    }
    if (kind === 8) {
      const object = this.create(ref.owner);
      frame.expects = "V";
      frame.stack[frame.sp++] = object;
      return this.dispatch(ref, 2, [object, ...this.joinWords(parameters, values)], frame);
    }
    return this.dispatch(ref, kind === 6 ? 3 : kind === 7 ? 2 : kind === 9 ? 4 : 0, this.joinWords(parameters, values), frame);
  }

  leaveBridge(frame) {
    const { handle } = frame.method.bridge;
    const { returns } = handle.n;
    const wanted = frame.method.proto.returns;
    if (wanted === "V") return 0;
    return this.convert(returns === "V" ? 0 : frame.stack[0] ?? 0, returns, wanted);
  }

  writeStatic(ref, value) {
    if (!ref.holder) { this.world.writeStatic?.(this, ref, this.fromRaw(ref.type, value)); return; }
    if (!ref.holder.state) this.initialize(ref.holder);
    ref.holder.statics.set(ref.slot, value);
  }

  bootstrapArguments(file, given) { return given.args.map((index) => ({ tag: file.tags[index], value: this.constant(file, index) })); }

  bootstrapValue(file, given, name, kindArgument, extra) {
    const handle = this.handleFrom(file.handle(given.handle));
    const { ref, parameters } = handle.n;
    const target = this.find(ref.owner)?.methods.get(ref.key);
    const args = [this.world.lookup(this, null), name, kindArgument, ...extra.map(({ tag, value }) => this.convertConstant(tag, value))];
    if (target && target.access & 0x80 && parameters.at(-1)?.[0] === "[") {
      const rest = args.splice(parameters.length - 1);
      const array = this.newArray(parameters.at(-1), rest.length);
      rest.forEach((value, i) => { array.data[i] = this.toRaw(parameters.at(-1).slice(1), value); });
      args.push(array);
    }
    return this.runHandle(handle, args.map((value, i) => (parameters[i] && !isReference(parameters[i]) && value?.kind === "box" ? value.n : value)));
  }

  convertConstant(tag, value) {
    const letter = { 3: "I", 4: "F", 5: "J", 6: "D" }[tag];
    return letter ? this.convert(value, letter, OBJECT) : value;
  }

  dynamicConstant(file, index) {
    const given = file.bootstrap(file.short(index));
    const { name, type } = file.pair(file.short(index, 2));
    if (!given) return 0;
    const value = this.bootstrapValue(file, given, name, this.mirror(type), this.bootstrapArguments(file, given));
    return isReference(type) ? value ?? 0 : this.toRaw(type, value?.kind === "box" ? value.n : value);
  }

  lambdaClass(home, name, face, inner, exact, interfaces) {
    const cls = this.makeClass(`${home.slice(0, -1)}$$Lambda$${++this.counter};`, interfaces);
    cls.lambda = true;
    cls.addMethod(name, face, 1, { offset: 1, code: BRIDGE, member: null });
    cls.methods.get(name + face).template = { inner, wanted: shapeOf(face), exact };
    return cls;
  }

  link(file, index, frame) {
    const given = file.bootstrap(file.short(index));
    const { name, type } = file.pair(file.short(index, 2));
    const shape = shapeOf(type);
    const site = { ...shape, run: null, handle: null, cls: null };
    const maker = given && file.handle(given.handle)?.ref;
    if (!maker) throw this.error("Ljava/lang/BootstrapMethodError;", name);
    if (maker.owner === "Ljava/lang/invoke/LambdaMetafactory;") {
      const [method, target, actual, flags, ...more] = given.args;
      const face = file.text(file.short(method));
      const inner = this.handleFrom(file.handle(target));
      const interfaces = [shape.returns];
      if (maker.name === "altMetafactory" && flags !== undefined && this.constant(file, flags) & 2) for (const extra of more.slice(1, 1 + this.constant(file, more[0]))) if (file.tags[extra] === 7) interfaces.push(file.type(extra));
      const cls = this.lambdaClass(frame.method.cls.name, name, face, inner, shapeOf(file.text(file.short(actual))), interfaces);
      site.cls = cls;
      return site;
    }
    if (maker.owner === "Ljava/lang/invoke/StringConcatFactory;") {
      const pieces = maker.name === "makeConcat" ? shape.parameters.map(() => "\u0001").join("") : this.constant(file, given.args[0]);
      const constants = given.args.slice(1).map((at) => this.world.show(this, this.convertConstant(file.tags[at], this.constant(file, at))));
      site.run = (args) => {
        let next = 0, spare = 0, text = "";
        for (const c of pieces) text += c === "\u0001" ? this.world.show(this, this.fromRaw(OBJECT, this.convert(args[next], shape.parameters[next++], OBJECT))) : c === "\u0002" ? constants[spare++] : c;
        this.charge(text.length);
        this.world.heard?.(text);
        return text;
      };
      return site;
    }
    if (maker.owner === "Ljava/lang/runtime/ObjectMethods;") {
      const type = file.type(given.args[0]), names = String(this.constant(file, given.args[1])).split(";").filter(Boolean), fields = given.args.slice(2).map((at) => this.resolveField(file.handle(at).ref));
      const values = (object) => fields.map((field) => this.fromRaw(OBJECT, this.convert(this.readField(object, field), field.type, OBJECT)));
      site.run = ([self, other]) => (name === "toString" ? `${type.slice(1, -1).split(/[/$]/).pop().replace(/^\d+/, "")}[${values(self).map((value, i) => `${names[i]}=${this.world.show(this, value)}`).join(", ")}]` : name === "hashCode" ? values(self).reduce((h, value) => (Math.imul(h, 31) + this.world.hash(this, value)) | 0, 0) : other instanceof JObject && other.type === self.type && values(self).every((value, i) => this.world.same(this, value, values(other)[i])) ? 1 : 0);
      return site;
    }
    if (maker.owner === "Ljava/lang/runtime/SwitchBootstraps;") {
      const labels = this.bootstrapArguments(file, given);
      site.run = ([value, from]) => {
        if (value === 0) return -1;
        for (let i = from; i < labels.length; i++) {
          const { tag, value: label } = labels[i];
          if (tag === 7 ? this.isInstance(value, label.n) : typeof label === "string" ? value === label || value instanceof JObject && value.n?.name === label : value?.kind === "box" && value.n === label) return i;
        }
        return labels.length;
      };
      return site;
    }
    const made = this.bootstrapValue(file, given, name, this.methodType(type), this.bootstrapArguments(file, given));
    site.handle = made?.kind === "handle" ? made : null;
    site.holder = made?.kind === "callsite" ? made : made instanceof JObject && made.site ? made.site : null;
    if (!site.handle && !site.holder) throw this.error("Ljava/lang/BootstrapMethodError;", name);
    return site;
  }

  lambda(site, words) {
    const object = new JObject(site.cls.name, site.cls);
    object.captured = this.splitWords(site.parameters, words);
    object.capturedTypes = site.parameters;
    this.charge(80);
    return object;
  }

  frameForBridge(method, words) {
    const self = words[0];
    const { inner, wanted } = method.template;
    const target = this.bridgeMethod(inner, wanted.parameters, wanted.returns, self.captured, self.capturedTypes, method.access, method.cls);
    target.name = method.name;
    return target;
  }

  loop(thread, stop, quantum) {
    if (thread.raised) { const { raised } = thread; thread.raised = null; throw raised; }
    const { frames } = thread;
    let frame = frames.at(-1);
    let { code, file, regs, stack, pc, sp } = frame;
    let count = 0;
    if (frame.waiting) { const type = frame.waiting; frame.waiting = ""; if (type !== "V") { stack[sp++] = frame.result; if (isWideType(type)) stack[sp++] = 0; } }
    for (;;) {
      if (++count >= 4096) {
        this.steps += count;
        quantum -= count;
        count = 0;
        frame.pc = frame.at = pc;
        frame.sp = sp;
        this.check();
        if (quantum <= 0) return true;
      }
      const op = code[pc];
      frame.at = pc;
      switch (op) {
        case 0x00: pc += 1; break;
        case 0x01: stack[sp++] = 0; pc += 1; break;
        case 0x02: case 0x03: case 0x04: case 0x05: case 0x06: case 0x07: case 0x08: stack[sp++] = op - 3; pc += 1; break;
        case 0x09: case 0x0a: stack[sp++] = op === 0x09 ? 0n : 1n; stack[sp++] = 0; pc += 1; break;
        case 0x0b: case 0x0c: case 0x0d: stack[sp++] = floatBits(op - 0x0b); pc += 1; break;
        case 0x0e: case 0x0f: stack[sp++] = doubleBits(op - 0x0e); stack[sp++] = 0; pc += 1; break;
        case 0x10: stack[sp++] = (code[pc + 1] << 24) >> 24; pc += 2; break;
        case 0x11: stack[sp++] = ((code[pc + 1] << 24) >> 16) | code[pc + 2]; pc += 3; break;
        case 0x12: { const index = code[pc + 1]; stack[sp++] = file.constants[index] ?? this.constant(file, index); if (typeof stack[sp - 1] === "bigint") stack[sp++] = 0; pc += 2; break; }
        case 0x13: case 0x14: { const index = (code[pc + 1] << 8) | code[pc + 2]; stack[sp++] = file.constants[index] ?? this.constant(file, index); if (op === 0x14) stack[sp++] = 0; pc += 3; break; }
        case 0x15: case 0x17: case 0x19: stack[sp++] = regs[code[pc + 1]]; pc += 2; break;
        case 0x16: case 0x18: stack[sp++] = regs[code[pc + 1]]; stack[sp++] = 0; pc += 2; break;
        case 0x1a: case 0x1b: case 0x1c: case 0x1d: stack[sp++] = regs[op - 0x1a]; pc += 1; break;
        case 0x1e: case 0x1f: case 0x20: case 0x21: stack[sp++] = regs[op - 0x1e]; stack[sp++] = 0; pc += 1; break;
        case 0x22: case 0x23: case 0x24: case 0x25: stack[sp++] = regs[op - 0x22]; pc += 1; break;
        case 0x26: case 0x27: case 0x28: case 0x29: stack[sp++] = regs[op - 0x26]; stack[sp++] = 0; pc += 1; break;
        case 0x2a: case 0x2b: case 0x2c: case 0x2d: stack[sp++] = regs[op - 0x2a]; pc += 1; break;
        case 0x2e: case 0x2f: case 0x30: case 0x31: case 0x32: case 0x33: case 0x34: case 0x35: {
          const index = stack[--sp], array = stack[--sp];
          if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;", "Used a list that does not exist");
          if (!(index >= 0 && index < array.data.length)) throw this.error("Ljava/lang/ArrayIndexOutOfBoundsException;", `Index ${index} out of bounds for length ${array.data.length}`);
          stack[sp++] = array.data[index];
          if (op === 0x2f || op === 0x31) stack[sp++] = 0;
          pc += 1; break;
        }
        case 0x36: case 0x38: case 0x3a: regs[code[pc + 1]] = stack[--sp]; pc += 2; break;
        case 0x37: case 0x39: sp -= 2; regs[code[pc + 1]] = stack[sp]; regs[code[pc + 1] + 1] = 0; pc += 2; break;
        case 0x3b: case 0x3c: case 0x3d: case 0x3e: regs[op - 0x3b] = stack[--sp]; pc += 1; break;
        case 0x3f: case 0x40: case 0x41: case 0x42: sp -= 2; regs[op - 0x3f] = stack[sp]; regs[op - 0x3e] = 0; pc += 1; break;
        case 0x43: case 0x44: case 0x45: case 0x46: regs[op - 0x43] = stack[--sp]; pc += 1; break;
        case 0x47: case 0x48: case 0x49: case 0x4a: sp -= 2; regs[op - 0x47] = stack[sp]; regs[op - 0x46] = 0; pc += 1; break;
        case 0x4b: case 0x4c: case 0x4d: case 0x4e: regs[op - 0x4b] = stack[--sp]; pc += 1; break;
        case 0x4f: case 0x50: case 0x51: case 0x52: case 0x53: case 0x54: case 0x55: case 0x56: {
          if (op === 0x50 || op === 0x52) sp--;
          const value = stack[--sp], index = stack[--sp], array = stack[--sp];
          if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;", "Used a list that does not exist");
          if (!(index >= 0 && index < array.data.length)) throw this.error("Ljava/lang/ArrayIndexOutOfBoundsException;", `Index ${index} out of bounds for length ${array.data.length}`);
          array.data[index] = value;
          pc += 1; break;
        }
        case 0x57: sp -= 1; pc += 1; break;
        case 0x58: sp -= 2; pc += 1; break;
        case 0x59: stack[sp] = stack[sp - 1]; sp += 1; pc += 1; break;
        case 0x5a: { const a = stack[sp - 1], b = stack[sp - 2]; stack[sp - 2] = a; stack[sp - 1] = b; stack[sp++] = a; pc += 1; break; }
        case 0x5b: { const a = stack[sp - 1], b = stack[sp - 2], c = stack[sp - 3]; stack[sp - 3] = a; stack[sp - 2] = c; stack[sp - 1] = b; stack[sp++] = a; pc += 1; break; }
        case 0x5c: stack[sp] = stack[sp - 2]; stack[sp + 1] = stack[sp - 1]; sp += 2; pc += 1; break;
        case 0x5d: { const a = stack[sp - 1], b = stack[sp - 2], c = stack[sp - 3]; stack[sp - 3] = b; stack[sp - 2] = a; stack[sp - 1] = c; stack[sp] = b; stack[sp + 1] = a; sp += 2; pc += 1; break; }
        case 0x5e: { const a = stack[sp - 1], b = stack[sp - 2], c = stack[sp - 3], d = stack[sp - 4]; stack[sp - 4] = b; stack[sp - 3] = a; stack[sp - 2] = d; stack[sp - 1] = c; stack[sp] = b; stack[sp + 1] = a; sp += 2; pc += 1; break; }
        case 0x5f: { const a = stack[sp - 1]; stack[sp - 1] = stack[sp - 2]; stack[sp - 2] = a; pc += 1; break; }
        case 0x60: sp--; stack[sp - 1] = (stack[sp - 1] + stack[sp]) | 0; pc += 1; break;
        case 0x64: sp--; stack[sp - 1] = (stack[sp - 1] - stack[sp]) | 0; pc += 1; break;
        case 0x68: case 0x6c: case 0x70: sp--; stack[sp - 1] = this.math((op - 0x60) >> 2, stack[sp - 1], stack[sp]); pc += 1; break;
        case 0x61: case 0x65: case 0x69: case 0x6d: case 0x71: sp -= 2; stack[sp - 2] = this.math(11 + ((op - 0x60) >> 2), stack[sp - 2], stack[sp]); pc += 1; break;
        case 0x62: case 0x66: case 0x6a: case 0x6e: case 0x72: sp--; stack[sp - 1] = this.math(22 + ((op - 0x60) >> 2), stack[sp - 1], stack[sp]); pc += 1; break;
        case 0x63: case 0x67: case 0x6b: case 0x6f: case 0x73: sp -= 2; stack[sp - 2] = this.math(27 + ((op - 0x60) >> 2), stack[sp - 2], stack[sp]); pc += 1; break;
        case 0x74: stack[sp - 1] = -stack[sp - 1] | 0; pc += 1; break;
        case 0x75: stack[sp - 2] = long(-stack[sp - 2]); pc += 1; break;
        case 0x76: stack[sp - 1] ^= 0x80000000; pc += 1; break;
        case 0x77: stack[sp - 2] = long(stack[sp - 2] ^ (1n << 63n)); pc += 1; break;
        case 0x78: sp--; stack[sp - 1] <<= stack[sp]; pc += 1; break;
        case 0x7a: sp--; stack[sp - 1] >>= stack[sp]; pc += 1; break;
        case 0x7c: sp--; stack[sp - 1] = (stack[sp - 1] >>> stack[sp]) | 0; pc += 1; break;
        case 0x79: case 0x7b: case 0x7d: sp--; stack[sp - 2] = this.math(19 + ((op - 0x79) >> 1), stack[sp - 2], stack[sp]); pc += 1; break;
        case 0x7e: sp--; stack[sp - 1] &= stack[sp]; pc += 1; break;
        case 0x80: sp--; stack[sp - 1] |= stack[sp]; pc += 1; break;
        case 0x82: sp--; stack[sp - 1] ^= stack[sp]; pc += 1; break;
        case 0x7f: sp -= 2; stack[sp - 2] &= stack[sp]; pc += 1; break;
        case 0x81: sp -= 2; stack[sp - 2] |= stack[sp]; pc += 1; break;
        case 0x83: sp -= 2; stack[sp - 2] ^= stack[sp]; pc += 1; break;
        case 0x84: regs[code[pc + 1]] = (regs[code[pc + 1]] + ((code[pc + 2] << 24) >> 24)) | 0; pc += 3; break;
        case 0x85: stack[sp - 1] = BigInt(stack[sp - 1]); stack[sp++] = 0; pc += 1; break;
        case 0x86: stack[sp - 1] = floatBits(stack[sp - 1]); pc += 1; break;
        case 0x87: stack[sp - 1] = doubleBits(stack[sp - 1]); stack[sp++] = 0; pc += 1; break;
        case 0x88: sp--; stack[sp - 1] = Number(BigInt.asIntN(32, stack[sp - 1])); pc += 1; break;
        case 0x89: sp--; stack[sp - 1] = floatBits(Number(stack[sp - 1])); pc += 1; break;
        case 0x8a: stack[sp - 2] = doubleBits(Number(stack[sp - 2])); pc += 1; break;
        case 0x8b: stack[sp - 1] = toInt(bitsFloat(stack[sp - 1])); pc += 1; break;
        case 0x8c: stack[sp - 1] = toLong(bitsFloat(stack[sp - 1])); stack[sp++] = 0; pc += 1; break;
        case 0x8d: stack[sp - 1] = doubleBits(bitsFloat(stack[sp - 1])); stack[sp++] = 0; pc += 1; break;
        case 0x8e: sp--; stack[sp - 1] = toInt(bitsDouble(stack[sp - 1])); pc += 1; break;
        case 0x8f: stack[sp - 2] = toLong(bitsDouble(stack[sp - 2])); pc += 1; break;
        case 0x90: sp--; stack[sp - 1] = floatBits(bitsDouble(stack[sp - 1])); pc += 1; break;
        case 0x91: stack[sp - 1] = (stack[sp - 1] << 24) >> 24; pc += 1; break;
        case 0x92: stack[sp - 1] &= 0xffff; pc += 1; break;
        case 0x93: stack[sp - 1] = (stack[sp - 1] << 16) >> 16; pc += 1; break;
        case 0x94: { sp -= 3; const x = stack[sp - 1], y = stack[sp + 1]; stack[sp - 1] = x > y ? 1 : x === y ? 0 : -1; pc += 1; break; }
        case 0x95: case 0x96: { sp--; const x = bitsFloat(stack[sp - 1]), y = bitsFloat(stack[sp]); stack[sp - 1] = x > y ? 1 : x === y ? 0 : x < y ? -1 : op === 0x95 ? -1 : 1; pc += 1; break; }
        case 0x97: case 0x98: { sp -= 3; const x = bitsDouble(stack[sp - 1]), y = bitsDouble(stack[sp + 1]); stack[sp - 1] = x > y ? 1 : x === y ? 0 : x < y ? -1 : op === 0x97 ? -1 : 1; pc += 1; break; }
        case 0x99: pc += stack[--sp] === 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9a: pc += stack[--sp] !== 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9b: pc += stack[--sp] < 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9c: pc += stack[--sp] >= 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9d: pc += stack[--sp] > 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9e: pc += stack[--sp] <= 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0x9f: case 0xa5: sp -= 2; pc += stack[sp] === stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa0: case 0xa6: sp -= 2; pc += stack[sp] !== stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa1: sp -= 2; pc += stack[sp] < stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa2: sp -= 2; pc += stack[sp] >= stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa3: sp -= 2; pc += stack[sp] > stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa4: sp -= 2; pc += stack[sp] <= stack[sp + 1] ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xa7: pc += ((code[pc + 1] << 24) >> 16) | code[pc + 2]; break;
        case 0xa8: stack[sp++] = pc + 3; pc += ((code[pc + 1] << 24) >> 16) | code[pc + 2]; break;
        case 0xa9: pc = regs[code[pc + 1]]; break;
        case 0xaa: {
          const table = (pc + 4) & ~3, value = stack[--sp];
          const word = (at) => (code[at] << 24) | (code[at + 1] << 16) | (code[at + 2] << 8) | code[at + 3];
          const low = word(table + 4), high = word(table + 8);
          pc += value >= low && value <= high ? word(table + 12 + (value - low) * 4) : word(table);
          break;
        }
        case 0xab: {
          const table = (pc + 4) & ~3, value = stack[--sp];
          const word = (at) => (code[at] << 24) | (code[at + 1] << 16) | (code[at + 2] << 8) | code[at + 3];
          let low = 0, high = word(table + 4) - 1, jump = word(table);
          while (low <= high) { const middle = (low + high) >> 1, key = word(table + 8 + middle * 8); if (key === value) { jump = word(table + 12 + middle * 8); break; } if (key < value) low = middle + 1; else high = middle - 1; }
          pc += jump; break;
        }
        case 0xac: case 0xad: case 0xae: case 0xaf: case 0xb0: case 0xb1: case 0xff: {
          let value = 0, wide = false;
          if (op === 0xff) { if (!frame.method.bridge) throw this.error("Ljava/lang/VerifyError;", "Unknown instruction 255"); frame.sp = sp; value = this.leaveBridge(frame); wide = isWideType(frame.returns); }
          else if (op === 0xad || op === 0xaf) { value = stack[sp - 2]; wide = true; }
          else if (op !== 0xb1) value = stack[sp - 1];
          const empty = frame.returns === "V";
          frames.pop();
          if (frames.length <= stop) { thread.result = value; this.steps += count; return true; }
          frame = frames.at(-1);
          ({ code, file, regs, stack, pc, sp } = frame);
          if (!empty) { stack[sp++] = value; if (wide) stack[sp++] = 0; }
          break;
        }
        case 0xb2: {
          const ref = this.field(file, (code[pc + 1] << 8) | code[pc + 2]);
          stack[sp++] = this.readStatic(ref);
          if (isWideType(ref.type)) stack[sp++] = 0;
          pc += 3; break;
        }
        case 0xb3: {
          const ref = this.field(file, (code[pc + 1] << 8) | code[pc + 2]);
          if (isWideType(ref.type)) sp--;
          this.writeStatic(ref, stack[--sp]);
          pc += 3; break;
        }
        case 0xb4: {
          const index = (code[pc + 1] << 8) | code[pc + 2], quick = file.refs[index], owner = stack[sp - 1];
          if (quick?.place >= 0 && owner.fields instanceof Slots) {
            const value = owner.fields.values[quick.place];
            if (value !== undefined) { stack[sp - 1] = value; if (typeof value === "bigint" || quick.type === "D") stack[sp++] = 0; pc += 3; break; }
          }
          const ref = this.field(file, index);
          stack[sp - 1] = this.readField(stack[sp - 1], ref);
          if (isWideType(ref.type)) stack[sp++] = 0;
          pc += 3; break;
        }
        case 0xb5: {
          const ref = this.field(file, (code[pc + 1] << 8) | code[pc + 2]);
          if (isWideType(ref.type)) sp--;
          const value = stack[--sp];
          this.writeField(stack[--sp], ref, value);
          pc += 3; break;
        }
        case 0xb6: case 0xb7: case 0xb8: case 0xb9: case 0xba: case 0xfe: {
          let result, returns;
          if (op === 0xfe) {
            if (!frame.method.bridge) throw this.error("Ljava/lang/VerifyError;", "Unknown instruction 254");
            frame.pc = pc + 1;
            frame.sp = sp;
            result = this.enterBridge(frame);
            returns = frame.expects;
            sp = frame.sp;
            pc += 1;
          } else {
            const index = (code[pc + 1] << 8) | code[pc + 2];
            if (op === 0xba) {
              const sites = (frame.method.sites ??= new Map());
              let site = sites.get(pc);
              if (!site) { frame.pc = pc + 5; frame.expects = shapeOf(file.pair(file.short(index, 2)).type).returns; frame.sp = sp - shapeOf(file.pair(file.short(index, 2)).type).words; site = this.link(file, index, frame); sites.set(pc, site); }
              sp -= site.words;
              const words = stack.slice(sp, sp + site.words);
              returns = frame.expects = site.returns;
              frame.pc = pc + 5;
              frame.sp = sp;
              if (site.cls) result = this.lambda(site, words);
              else if (site.run) result = site.run(this.splitWords(site.parameters, words));
              else result = this.frameFor(this.bridgeMethod(site.handle ?? site.holder.n.target, site.parameters, site.returns), words);
              pc += 5;
            } else {
              const ref = file.member(index);
              if (!ref || ref.field) throw this.error("Ljava/lang/NoSuchMethodError;");
              const kind = op === 0xb6 ? 0 : op === 0xb7 ? 2 : op === 0xb8 ? 3 : 4;
              const size = ref.words + (kind === 3 ? 0 : 1);
              sp -= size;
              const near = kind === 3 || kind === 2 ? ref.target : kind === 0 || kind === 4 ? stack[sp]?.cls && ref.seen === stack[sp].cls && ref.seenAt === this.epoch ? ref.found : null : null;
              if (near?.code && !near.template && near.cls.state && stack[sp] !== 0 && frames.length <= this.maxDepth && near.code.locals >= size) {
                const given = new Array(near.code.locals);
                for (let i = 0; i < size; i++) given[i] = stack[sp + i];
                for (let i = size; i < given.length; i++) given[i] = 0;
                pc += op === 0xb9 ? 5 : 3;
                frame.expects = ref.returns;
                frame.pc = pc;
                frame.sp = sp;
                frame = new Frame(near, near.code, given);
                frames.push(frame);
                ({ code, file, regs, stack, pc, sp } = frame);
                break;
              }
              const words = stack.slice(sp, sp + size);
              pc += op === 0xb9 ? 5 : 3;
              returns = frame.expects = ref.returns;
              frame.pc = pc;
              frame.sp = sp;
              result = this.dispatch(ref, kind, words, frame);
            }
          }
          if (result instanceof Frame) {
            frame.pc = pc;
            frame.sp = sp;
            frame = result;
            frames.push(frame);
            ({ code, file, regs, stack, pc, sp } = frame);
            break;
          }
          if (result instanceof Block) {
            if (result.ready()) result = this.toRaw(returns, result.value());
            else if (stop === 0 && thread.frames.length && quantum !== Infinity) { frame.pc = pc; frame.sp = sp; frame.waiting = returns; thread.block = result; thread.waitType = returns; this.steps += count; return true; }
            else result = this.toRaw(returns, this.pump(result));
          }
          if (returns !== "V") { stack[sp++] = result; if (isWideType(returns)) stack[sp++] = 0; }
          break;
        }
        case 0xbb: stack[sp++] = this.create(file.type((code[pc + 1] << 8) | code[pc + 2])); pc += 3; break;
        case 0xbc: stack[sp - 1] = this.newArray(NEW_ARRAYS[code[pc + 1]] || "[I", stack[sp - 1]); pc += 2; break;
        case 0xbd: stack[sp - 1] = this.newArray(`[${file.type((code[pc + 1] << 8) | code[pc + 2])}`, stack[sp - 1]); pc += 3; break;
        case 0xbe: { const array = stack[sp - 1]; if (!(array instanceof JArray)) throw this.error("Ljava/lang/NullPointerException;", "Length of nothing"); stack[sp - 1] = array.data.length; pc += 1; break; }
        case 0xbf: { const object = stack[sp - 1]; throw new JavaThrow(object instanceof JObject ? object : this.error("Ljava/lang/NullPointerException;").object); }
        case 0xc0: {
          const type = file.type((code[pc + 1] << 8) | code[pc + 2]);
          if (this.castFails(stack[sp - 1], type)) throw this.error("Ljava/lang/ClassCastException;", this.world.castText(stack[sp - 1], type));
          pc += 3; break;
        }
        case 0xc1: stack[sp - 1] = this.isInstance(stack[sp - 1], file.type((code[pc + 1] << 8) | code[pc + 2])) ? 1 : 0; pc += 3; break;
        case 0xc2: case 0xc3: sp--; pc += 1; break;
        case 0xc4: {
          const inner = code[pc + 1], index = (code[pc + 2] << 8) | code[pc + 3];
          if (inner === 0x84) { regs[index] = (regs[index] + (((code[pc + 4] << 24) >> 16) | code[pc + 5])) | 0; pc += 6; break; }
          if (inner === 0xa9) { pc = regs[index]; break; }
          const wide = inner === 0x16 || inner === 0x18 || inner === 0x37 || inner === 0x39;
          if (inner < 0x36) { stack[sp++] = regs[index]; if (wide) stack[sp++] = 0; } else { if (wide) sp--; regs[index] = stack[--sp]; }
          pc += 4; break;
        }
        case 0xc5: {
          const type = file.type((code[pc + 1] << 8) | code[pc + 2]), depth = code[pc + 3];
          sp -= depth;
          stack[sp] = this.nestedArray(type, stack.slice(sp, sp + depth));
          sp++;
          pc += 4; break;
        }
        case 0xc6: pc += stack[--sp] === 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xc7: pc += stack[--sp] !== 0 ? ((code[pc + 1] << 24) >> 16) | code[pc + 2] : 3; break;
        case 0xc8: pc += (code[pc + 1] << 24) | (code[pc + 2] << 16) | (code[pc + 3] << 8) | code[pc + 4]; break;
        case 0xc9: stack[sp++] = pc + 5; pc += (code[pc + 1] << 24) | (code[pc + 2] << 16) | (code[pc + 3] << 8) | code[pc + 4]; break;
        default: throw this.error("Ljava/lang/VerifyError;", `Unknown instruction ${op}`);
      }
    }
  }

  nestedArray(type, sizes) {
    const array = this.newArray(type, sizes[0]);
    if (sizes.length > 1) for (let i = 0; i < sizes[0]; i++) array.data[i] = this.nestedArray(type.slice(1), sizes.slice(1));
    return array;
  }
}
