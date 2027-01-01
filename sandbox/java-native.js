import { shapeOf } from "./java-class.js";
import { newBuffer } from "./phone-java.js";
import { Block, JArray, JavaThrow, Stop } from "./phone-vm.js";

const KINDS_OF_VALUES = [["Object", "L"], ["Boolean", "Z"], ["Byte", "B"], ["Char", "C"], ["Short", "S"], ["Int", "I"], ["Long", "J"], ["Float", "F"], ["Double", "D"]];
const PRIMITIVES = KINDS_OF_VALUES.slice(1);
const CALLED = [...KINDS_OF_VALUES, ["Void", "V"]];
const calls = (prefix) => CALLED.flatMap(([kind]) => ["", "V", "A"].map((form) => `${prefix}${kind}Method${form}`));
const each = (list, build) => list.map(([kind]) => build(kind));
const ENVIRONMENT = ["", "", "", "", "GetVersion", "DefineClass", "FindClass", "FromReflectedMethod", "FromReflectedField", "ToReflectedMethod", "GetSuperclass", "IsAssignableFrom", "ToReflectedField", "Throw", "ThrowNew", "ExceptionOccurred", "ExceptionDescribe", "ExceptionClear", "FatalError", "PushLocalFrame", "PopLocalFrame", "NewGlobalRef", "DeleteGlobalRef", "DeleteLocalRef", "IsSameObject", "NewLocalRef", "EnsureLocalCapacity", "AllocObject", "NewObject", "NewObjectV", "NewObjectA", "GetObjectClass", "IsInstanceOf", "GetMethodID",
  ...calls("Call"), ...calls("CallNonvirtual"), "GetFieldID", ...each(KINDS_OF_VALUES, (kind) => `Get${kind}Field`), ...each(KINDS_OF_VALUES, (kind) => `Set${kind}Field`),
  "GetStaticMethodID", ...calls("CallStatic"), "GetStaticFieldID", ...each(KINDS_OF_VALUES, (kind) => `GetStatic${kind}Field`), ...each(KINDS_OF_VALUES, (kind) => `SetStatic${kind}Field`),
  "NewString", "GetStringLength", "GetStringChars", "ReleaseStringChars", "NewStringUTF", "GetStringUTFLength", "GetStringUTFChars", "ReleaseStringUTFChars", "GetArrayLength", "NewObjectArray", "GetObjectArrayElement", "SetObjectArrayElement",
  ...each(PRIMITIVES, (kind) => `New${kind}Array`), ...each(PRIMITIVES, (kind) => `Get${kind}ArrayElements`), ...each(PRIMITIVES, (kind) => `Release${kind}ArrayElements`), ...each(PRIMITIVES, (kind) => `Get${kind}ArrayRegion`), ...each(PRIMITIVES, (kind) => `Set${kind}ArrayRegion`),
  "RegisterNatives", "UnregisterNatives", "MonitorEnter", "MonitorExit", "GetJavaVM", "GetStringRegion", "GetStringUTFRegion", "GetPrimitiveArrayCritical", "ReleasePrimitiveArrayCritical", "GetStringCritical", "ReleaseStringCritical", "NewWeakGlobalRef", "DeleteWeakGlobalRef", "ExceptionCheck", "NewDirectByteBuffer", "GetDirectBufferAddress", "GetDirectBufferCapacity", "GetObjectRefType", "GetModule", "IsVirtualThread"];
const MACHINE_TABLE = ["", "", "", "DestroyJavaVM", "AttachCurrentThread", "DetachCurrentThread", "GetEnv", "AttachCurrentThreadAsDaemon"];
const LETTERS = new Map(CALLED);
const FIRST_REF = 0x51000000, MAX_REFS = 4000000, SLICE = 40;

const mangled = (text) => [...text].map((letter) => (/[a-zA-Z0-9]/.test(letter) ? letter : letter === "/" || letter === "." ? "_" : letter === "_" ? "_1" : letter === ";" ? "_2" : letter === "[" ? "_3" : `_0${letter.charCodeAt(0).toString(16).padStart(4, "0")}`)).join("");
const encodeText = (text) => { const out = []; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c && c < 0x80) out.push(c); else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63); else out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63); } return Uint8Array.from([...out, 0]); };
const decodeText = (bytes) => { let out = ""; for (let i = 0; i < bytes.length;) { const a = bytes[i++]; if (a < 0x80) out += String.fromCharCode(a); else if (a < 0xe0) out += String.fromCharCode((a & 31) << 6 | bytes[i++] & 63); else if (a < 0xf0) out += String.fromCharCode((a & 15) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63); else out += String.fromCodePoint(Math.min(0x10ffff, (a & 7) << 18 | (bytes[i++] & 63) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63)); } return out; };
const typeNamed = (name) => (name[0] === "[" ? name : `L${name};`);
const bytesOf = (array) => new Uint8Array(array.data.buffer, array.data.byteOffset, array.data.byteLength);
const viewOf = () => new DataView(new ArrayBuffer(16));

class Library {
  constructor(host, uc, Machine, bytes, path) {
    const { world, vm } = host;
    Object.assign(this, { host, world, vm, depth: 0, idle: false, raised: null, pending: null, refs: new Map(), nextRef: FIRST_REF, bound: new Map(), borrowed: new Map() });
    const machine = this.machine = new Machine(uc, bytes, world.pc, { milliseconds: Math.max(1000, vm.deadline - performance.now()), program: path });
    if (!machine.is64) throw new Error("This library is for 32-bit Java");
    const known = machine.invoke;
    machine.invoke = (name) => (name.startsWith("Jni:") ? this.answer(name.slice(4)) : known.call(machine, name));
    this.environment = this.table(ENVIRONMENT);
    this.javaMachine = this.table(MACHINE_TABLE);
    machine.main = machine.spawn(machine.address("Jni:Idle"), 0, "main");
    machine.fresh = true;
    this.pump(() => this.idle);
    if (machine.entry) this.run(machine.base + machine.entry, [machine.base, 1, 0]);
    const start = machine.ownExport("JNI_OnLoad");
    if (start) this.run(start, [this.javaMachine, 0]);
    this.settle();
  }

  table(names) {
    const { machine } = this, at = machine.alloc(names.length * 8 + 8);
    names.forEach((name, i) => machine.putPtr(at + 8 + i * 8, machine.address(`Jni:${name || "Reserved"}`)));
    machine.putPtr(at, at + 8);
    return at;
  }

  pump(done) {
    const { machine, vm } = this;
    while (!done()) {
      if (this.raised) { const error = this.raised; this.raised = null; throw error; }
      if (machine.ended) { this.world.gap(`the machine code ${machine.program.split("\\").pop()} (${machine.ended})`); throw vm.error("Ljava/lang/InternalError;", `The machine code ended: ${machine.ended}`); }
      if (performance.now() > vm.deadline) throw new Stop("time");
      machine.sliceEnd = Math.min(performance.now() + SLICE, vm.deadline);
      machine.turn(false);
    }
  }

  run(target, values, vectors = []) {
    const { machine } = this;
    if (!this.depth && machine.current !== machine.main) { machine.leave(machine.current); machine.enter(machine.main); }
    const thread = machine.current, place = machine.reg("RIP");
    let result = null;
    this.depth++;
    try {
      vectors.forEach((bytes, i) => bytes && machine.writeVector(machine.vectors[i], bytes));
      machine.call(target, values, () => {
        result = { whole: machine.regBig("RAX"), real: machine.readRegister(machine.vectors[0], 16) };
        machine.setReg("RIP", place);
        machine.yield();
      });
      this.pump(() => result && machine.current === thread);
    } finally { this.depth--; }
    return result;
  }

  settle() { if (this.pending) { const object = this.pending; this.pending = null; throw new JavaThrow(object); } }

  put(value) {
    if (value === null || value === undefined || value === 0) return 0;
    if (this.refs.size > MAX_REFS) throw new Stop("memory");
    const id = this.nextRef;
    this.nextRef += 16;
    this.refs.set(id, value);
    return id;
  }
  get(id) { return this.refs.get(Number(id)) ?? null; }

  value(type, bits) {
    const letter = type[0];
    if (letter === "L" || letter === "[") return this.get(bits);
    if (letter === "J") return BigInt.asIntN(64, bits);
    if (letter === "D") { const view = viewOf(); view.setBigUint64(0, BigInt.asUintN(64, bits)); return view.getFloat64(0); }
    if (letter === "F") { const view = viewOf(); view.setUint32(0, Number(BigInt.asUintN(32, bits))); return view.getFloat32(0); }
    if (letter === "Z") return Number(bits & 255n) ? 1 : 0;
    if (letter === "C") return Number(bits & 0xffffn);
    return Number(BigInt.asIntN(letter === "B" ? 8 : letter === "S" ? 16 : 32, bits));
  }
  bits(type, value) {
    const letter = type[0];
    if (letter === "L" || letter === "[") return this.put(value);
    if (letter === "J") return BigInt.asUintN(64, BigInt(value ?? 0));
    if (letter === "D" || letter === "F") { const view = viewOf(); if (letter === "D") view.setFloat64(0, Number(value ?? 0)); else view.setUint32(4, (view.setFloat32(0, Number(value ?? 0)), view.getUint32(0))); if (letter === "F") view.setUint32(0, 0); return view.getBigUint64(0); }
    return letter === "Z" ? (value ? 1 : 0) : BigInt.asUintN(64, BigInt(Math.trunc(Number(value ?? 0))));
  }
  vector(bits) { const out = viewOf(); out.setBigUint64(0, BigInt(bits), true); return new Uint8Array(out.buffer); }

  answerValue(type, value) {
    if (type === "V") return 0;
    const bits = this.bits(type, value);
    if (type === "F" || type === "D") { this.machine.writeVector(this.machine.vectors[0], this.vector(bits)); return 0; }
    return bits;
  }

  listed(id, form, from) {
    const { machine } = this;
    if (!form) return id.parameters.map((type, i) => this.value(type === "F" ? "D" : type, machine.exactArgument(from + i)));
    const at = machine.argument(from);
    return id.parameters.map((type, i) => this.value(form === "V" && type === "F" ? "D" : type, machine.big(at + i * 8)));
  }

  methodId(owner, name, text) {
    const { vm, world } = this, cls = vm.find(owner), key = name + text;
    const method = cls ? (name === "<init>" ? cls.methods.get(key) : vm.findMethod(cls, key) ?? vm.findVirtual(cls, key)) ?? null : null;
    if (cls && !cls.state) vm.initialize(cls);
    return this.put({ owner, name, key, ...shapeOf(text), method, world });
  }

  perform(id, self, args, mode) {
    const { vm, world } = this;
    const { method } = id, target = mode === "virtual" && self?.cls ? vm.findVirtual(self.cls, id.key) ?? method : method;
    if (mode !== "static" && self === null) throw vm.error("Ljava/lang/NullPointerException;", `Called ${id.name} of nothing`);
    if (target?.offset) return vm.call(target, mode === "static" ? null : self, args);
    if (target && target.access & 0x100) return world.nativeCall(vm, target, mode === "static" ? null : self, args);
    const result = world.call(vm, { owner: id.owner, name: id.name, key: id.key, parameters: id.parameters, returns: id.returns }, self, args, mode === "static" ? 3 : mode === "virtual" ? 0 : 2);
    if (!(result instanceof Block)) return result;
    if (!result.ready() && Number.isFinite(result.until)) vm.now = Math.max(vm.now, result.until);
    return result.value();
  }

  make(owner, id, args) {
    const { vm, world } = this;
    if (owner === "Ljava/lang/String;") return world.newText(vm, args);
    const object = vm.create(owner);
    this.perform(id, object, args, "special");
    return object;
  }

  fieldId(owner, name, type) { const cls = this.vm.find(owner); if (cls && !cls.state) this.vm.initialize(cls); return this.put({ owner, name, type }); }

  lend(array) { const { machine } = this, data = bytesOf(array), at = machine.alloc(Math.max(16, data.length)); machine.write(at, data); this.borrowed.set(at, array); return at; }
  giveBack(at, mode) {
    const array = this.borrowed.get(at);
    if (!array) return;
    if (mode !== 2) bytesOf(array).set(this.machine.read(at, array.data.byteLength));
    if (mode !== 1) { this.borrowed.delete(at); this.machine.free(at); }
  }

  answer(name) {
    const { machine } = this;
    if (name === "Idle") { this.idle = true; machine.yield(); return; }
    machine.apiCalls++;
    let result = 0;
    try { result = this.serve(name) ?? 0; } catch (error) {
      if (error instanceof JavaThrow) this.pending = error.object;
      else { this.raised = error; machine.yield(); }
    }
    machine.finish(result === true ? 1 : result === false ? 0 : result, 0);
  }

  serve(name) {
    const { machine, vm, world } = this, n = (i) => machine.argument(i), object = (i) => this.get(n(i)), text = (i) => decodeText(machine.bytesUntil(n(i)));
    const type = (i) => object(i)?.n ?? "Ljava/lang/Object;";
    const call = /^Call(Nonvirtual|Static|)([A-Z][a-z]+)Method([VA]?)$/.exec(name);
    if (call) {
      const id = object(call[1] === "Nonvirtual" ? 3 : 2);
      if (!id) throw vm.error("Ljava/lang/NoSuchMethodError;", "");
      const self = call[1] === "Static" ? null : object(1);
      const args = this.listed(id, call[3], call[1] === "Nonvirtual" ? 4 : 3);
      this.pending = null;
      return this.answerValue(call[2] === "Object" ? "L" : LETTERS.get(call[2]) ?? id.returns, this.perform(id, self, args, call[1] === "Static" ? "static" : call[1] ? "special" : "virtual"));
    }
    const field = /^(Get|Set)(Static|)([A-Z][a-z]+)Field$/.exec(name);
    if (field) {
      const { owner, name: label, type: kind } = object(2) ?? {};
      if (!label) return 0;
      const ref = vm.resolveField({ owner, name: label, type: kind, field: true, holder: undefined, slot: label });
      const self = field[2] ? null : object(1);
      if (field[1] === "Get") return this.answerValue(kind, vm.fromRaw(kind, field[2] ? vm.readStatic(ref) : vm.readField(self ?? 0, ref)));
      const given = kind === "F" || kind === "D" ? new DataView(machine.readRegister(machine.vectors[3], 16).buffer) : null;
      const value = vm.toRaw(kind, given ? (kind === "F" ? given.getFloat32(0, true) : given.getFloat64(0, true)) : this.value(kind, machine.exactArgument(3)));
      if (field[2]) vm.writeStatic(ref, value); else vm.writeField(self ?? 0, ref, value);
      return 0;
    }
    const array = /^(New|Get|Release|Set)([A-Z][a-z]+)Array(Elements|Region|)$/.exec(name);
    if (array && LETTERS.has(array[2]) && array[2] !== "Object") {
      if (array[1] === "New") return this.put(vm.newArray(`[${LETTERS.get(array[2])}`, n(1) | 0));
      if (array[3] === "Elements") return this.elements(array[1] === "Get");
      const target = object(1), data = target && bytesOf(target), size = target?.data.BYTES_PER_ELEMENT ?? 1, from = n(2) | 0, count = n(3) | 0;
      if (!data || from < 0 || count < 0 || (from + count) * size > data.length) throw vm.error("Ljava/lang/ArrayIndexOutOfBoundsException;", String(from + count));
      if (array[1] === "Get") machine.write(n(4), data.slice(from * size, (from + count) * size));
      else data.set(machine.read(n(4), count * size), from * size);
      return 0;
    }
    switch (name) {
      case "GetVersion": return 0x00150000;
      case "FindClass": {
        const wanted = typeNamed(text(1).replaceAll(".", "/")), cls = vm.find(wanted);
        if (!cls && wanted[0] === "L" && !world.knowsType(wanted)) { world.gap(`${wanted.slice(1, -1).replaceAll("/", ".")}, which is not in the file`); throw vm.error("Ljava/lang/NoClassDefFoundError;", wanted.slice(1, -1)); }
        if (cls && !cls.state) vm.initialize(cls);
        return this.put(vm.mirror(wanted));
      }
      case "DefineClass": return this.put(world.defineClass(vm, machine.read(n(3), n(4) | 0)));
      case "GetSuperclass": { const cls = vm.find(type(1)); const parent = cls ? cls.info.parent ?? cls.parent?.name : null; return this.put(parent ? vm.mirror(parent) : null); }
      case "IsAssignableFrom": return vm.isType(type(1), type(2));
      case "GetObjectClass": { const value = object(1); return this.put(vm.mirror(typeof value === "string" ? "Ljava/lang/String;" : value?.type ?? "Ljava/lang/Object;")); }
      case "IsInstanceOf": return object(1) === null || vm.isInstance(object(1), type(2));
      case "Throw": this.pending = object(1); return 0;
      case "ThrowNew": this.pending = vm.error(type(1), n(2) ? text(2) : "").object; return 0;
      case "ExceptionOccurred": return this.put(this.pending);
      case "ExceptionCheck": return this.pending !== null;
      case "ExceptionClear": this.pending = null; return 0;
      case "FatalError": throw new Stop("exit");
      case "NewGlobalRef": case "NewLocalRef": case "NewWeakGlobalRef": case "PopLocalFrame": return this.put(object(1));
      case "DeleteGlobalRef": case "DeleteLocalRef": case "DeleteWeakGlobalRef": this.refs.delete(n(1)); return 0;
      case "IsSameObject": return object(1) === object(2);
      case "AllocObject": return this.put(vm.create(type(1)));
      case "NewObject": case "NewObjectV": case "NewObjectA": { const id = object(2); return this.put(this.make(type(1), id, this.listed(id, name.slice(9), 3))); }
      case "GetMethodID": case "GetStaticMethodID": return this.methodId(type(1), text(2), text(3));
      case "GetFieldID": case "GetStaticFieldID": return this.fieldId(type(1), text(2), text(3));
      case "NewString": return this.put(machine.string(n(1), true, (n(2) | 0) + 1).slice(0, n(2) | 0));
      case "NewStringUTF": { if (!n(1)) return 0; const value = text(1); world.heard(value); return this.put(value); }
      case "GetStringLength": return String(object(1) ?? "").length;
      case "GetStringUTFLength": return encodeText(String(object(1) ?? "")).length - 1;
      case "GetStringUTFChars": case "GetStringChars": case "GetStringCritical": {
        const value = String(object(1) ?? ""), data = name === "GetStringUTFChars" ? encodeText(value) : new Uint8Array(Uint16Array.from([...Array.from({ length: value.length }, (_, i) => value.charCodeAt(i)), 0]).buffer);
        const at = machine.alloc(data.length);
        machine.write(at, data);
        if (n(2)) machine.write(n(2), Uint8Array.of(1));
        return at;
      }
      case "ReleaseStringUTFChars": case "ReleaseStringChars": case "ReleaseStringCritical": machine.free(n(2)); return 0;
      case "GetStringRegion": { const part = String(object(1) ?? "").slice(n(2) | 0, (n(2) | 0) + (n(3) | 0)); machine.write(n(4), new Uint8Array(Uint16Array.from({ length: part.length }, (_, i) => part.charCodeAt(i)).buffer)); return 0; }
      case "GetStringUTFRegion": machine.write(n(4), encodeText(String(object(1) ?? "").slice(n(2) | 0, (n(2) | 0) + (n(3) | 0)))); return 0;
      case "GetArrayLength": return object(1)?.data?.length ?? 0;
      case "NewObjectArray": { const made = vm.newArray(`[${type(2)}`, n(1) | 0), first = object(3); if (first !== null) made.data.fill(first); return this.put(made); }
      case "GetObjectArrayElement": { const held = object(1), at = n(2) | 0; if (!(held instanceof JArray) || at < 0 || at >= held.data.length) throw vm.error("Ljava/lang/ArrayIndexOutOfBoundsException;", String(at)); return this.put(held.data[at]); }
      case "SetObjectArrayElement": { const held = object(1), at = n(2) | 0; if (!(held instanceof JArray) || at < 0 || at >= held.data.length) throw vm.error("Ljava/lang/ArrayIndexOutOfBoundsException;", String(at)); held.data[at] = object(3) ?? 0; return 0; }
      case "GetPrimitiveArrayCritical": return this.elements(true);
      case "ReleasePrimitiveArrayCritical": return this.elements(false);
      case "RegisterNatives": {
        const owner = type(1), at = n(2);
        for (let i = 0; i < Math.min(n(3) | 0, 20000); i++) this.bound.set(`${owner}.${decodeText(machine.bytesUntil(machine.ptr(at + i * 24)))}${decodeText(machine.bytesUntil(machine.ptr(at + i * 24 + 8)))}`, machine.ptr(at + i * 24 + 16));
        return 0;
      }
      case "GetJavaVM": machine.putPtr(n(1), this.javaMachine); return 0;
      case "AttachCurrentThread": case "AttachCurrentThreadAsDaemon": case "GetEnv": machine.putPtr(n(1), this.environment); return 0;
      case "NewDirectByteBuffer": return this.put(newBuffer(machine.read(n(1), Math.min(n(2), 16e6))));
      case "GetDirectBufferAddress": { const held = object(1)?.n?.data; if (!held) return 0; const at = machine.alloc(held.length); machine.write(at, held); return at; }
      case "GetDirectBufferCapacity": return object(1)?.n?.data?.length ?? 0;
      case "GetObjectRefType": return object(1) === null ? 0 : 1;
      case "PushLocalFrame": case "EnsureLocalCapacity": case "MonitorEnter": case "MonitorExit": case "UnregisterNatives": case "ExceptionDescribe": case "DetachCurrentThread": case "DestroyJavaVM": case "IsVirtualThread": return 0;
      default: world.gap(`the Java function ${name}`); return 0;
    }
  }

  elements(get) {
    const { machine } = this;
    if (!get) { this.giveBack(machine.argument(2), machine.argument(3) | 0); return 0; }
    const array = this.get(machine.argument(1));
    if (!(array instanceof JArray)) return 0;
    if (machine.argument(2)) machine.write(machine.argument(2), Uint8Array.of(1));
    return this.lend(array);
  }

  entryOf(method) {
    const id = `${method.cls.name}.${method.key}`;
    if (!this.bound.has(id)) {
      const short = `Java_${mangled(method.cls.name.slice(1, -1))}_${mangled(method.name)}`;
      this.bound.set(id, this.machine.ownExport(short) || this.machine.ownExport(`${short}__${mangled(method.key.slice(method.name.length + 1, method.key.indexOf(")")))}`));
    }
    return this.bound.get(id);
  }

  start(method, self, args) {
    const { parameters, returns } = method.proto;
    const bits = parameters.map((type, i) => this.bits(type, args[i]));
    const vectors = [null, null, ...parameters.map((type, i) => (type === "F" || type === "D" ? this.vector(bits[i]) : null))].slice(0, 4);
    const result = this.run(this.entryOf(method), [this.environment, this.put(self ?? this.vm.mirror(method.cls.name)), ...bits], vectors);
    this.settle();
    if (returns === "V") return null;
    if (returns !== "F" && returns !== "D") return this.value(returns, result.whole);
    const view = new DataView(result.real.buffer);
    return returns === "F" ? view.getFloat32(0, true) : view.getFloat64(0, true);
  }
}

export class NativeHost {
  constructor(world, vm, tools) { Object.assign(this, { world, vm, tools, libraries: new Map() }); }

  load(bytes, path) {
    const key = path.toLowerCase();
    if (this.libraries.has(key)) return true;
    const uc = this.tools.engines.shift();
    if (!uc || !this.tools.canRun(bytes).ok) return false;
    try {
      this.libraries.set(key, new Library(this, uc, this.tools.Machine, bytes, path));
      return true;
    } catch (error) {
      if (error instanceof Stop || error instanceof JavaThrow) throw error;
      this.vm.noteError(error);
      return false;
    }
  }

  libraryFor(method) { for (const library of this.libraries.values()) if (library.entryOf(method)) return library; return null; }

  texts() { return [...this.libraries.values()].map(({ machine }) => { try { return machine.memoryText(); } catch { return ""; } }).join("\n"); }
  close() { for (const { machine } of this.libraries.values()) machine.close(); }
}

async function prepareEngines(count) {
  const [{ Machine, canRun, openUnicorn }, { default: startUnicorn }] = await Promise.all([import("./machine.js"), import("../vendor/unicorn.js")]);
  const engines = [];
  for (let i = 0; i < count; i++) engines.push(await openUnicorn(startUnicorn));
  return { Machine, canRun, engines };
}

export async function openNativeHost(world, vm) { return new NativeHost(world, vm, await prepareEngines(2)); }
