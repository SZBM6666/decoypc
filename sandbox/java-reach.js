const WIDE = 0xc4, TABLE = 0xaa, LOOKUP = 0xab;
const STEPS = new Uint8Array(256).fill(1);
for (const op of [0x10, 0x12, 0x15, 0x16, 0x17, 0x18, 0x19, 0x36, 0x37, 0x38, 0x39, 0x3a, 0xa9, 0xbc]) STEPS[op] = 2;
for (const op of [0x11, 0x13, 0x14, 0x84, 0xa7, 0xa8, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xbb, 0xbd, 0xc0, 0xc1, 0xc6, 0xc7]) STEPS[op] = 3;
for (let op = 0x99; op <= 0xa6; op++) STEPS[op] = 3;
for (const op of [0xb9, 0xba, 0xc8, 0xc9]) STEPS[op] = 5;
STEPS[0xc5] = 4;

const MAX_METHODS = 4000, MAX_SUBTYPES = 60;
const LINKERS = /^Ljava\/lang\/(?:invoke\/(?:LambdaMetafactory|StringConcatFactory|ConstantBootstraps)|runtime\/(?:ObjectMethods|SwitchBootstraps)|Enum\$EnumDesc);$/;
const HIDDEN = "calls hidden functions";
const LOOKS_UP = /\.(?:forName|getMethod|getDeclaredMethod|findMethod|findVirtual|findStatic|loadClass|getField|getDeclaredField)$/;
const PLAIN_NAME = /^[A-Za-z_$][\w$]*(?:[./][A-Za-z_$][\w$]*)*$/;
const RISKY_NAME = /java[./](?:net|nio[./]channels)[./]|Runtime$|ProcessBuilder|URLClassLoader|^(?:exec|defineClass|openConnection|openStream|getRuntime|loadLibrary)$|javax[./]crypto|Unsafe$/;
const DEEDS = [
  ["uses the network", /^Ljava\/net\/(?:(?:Https?URLConnection|URLConnection|Socket|DatagramSocket|MulticastSocket|ServerSocket|http\/\w+);|URL;\.(?:open|getContent))|^Ljavax\/net\/|^Ljava\/nio\/channels\/\w*(?:Socket|Datagram)Channel;|^Lokhttp3\/|^Lorg\/apache\/(?:http|commons\/net|hc)\//],
  ["starts other programs", /^Ljava\/lang\/(?:ProcessBuilder;|Runtime;\.exec)/],
  ["loads more code", /\.defineClass$|^Ljava\/net\/URLClassLoader;|^Ljava\/lang\/(?:System|Runtime);\.load|^Lcom\/sun\/jna\/|^Ljavax\/script\//],
  [HIDDEN, /^Ljava\/lang\/(?:reflect\/Method;\.invoke$|Class;\.forName$|invoke\/MethodHandle;\.invoke)|^L(?:sun\/misc|jdk\/internal\/misc)\/Unsafe;/],
  ["decrypts data", /^Ljavax\/crypto\//],
];

function callsOf(method) {
  if (method.calls) return method.calls;
  const calls = (method.calls = []), { file } = method.cls, names = [];
  method.names = names;
  if (!method.member || !file) return calls;
  let code = null;
  try { code = file.code(method.member); } catch { return calls; }
  if (!code) return calls;
  const { bytes } = code, word = (at) => (bytes[at] << 8) | bytes[at + 1], long = (at) => (word(at) << 16) | word(at + 2);
  for (let at = 0; at < bytes.length;) {
    const op = bytes[at];
    if (op >= 0xb6 && op <= 0xb9) { const ref = file.member(word(at + 1)); if (ref) calls.push(ref); } else if (op === 0xba) {
      const boot = file.bootstrap(file.short(word(at + 1))), linker = boot && file.handle(boot.handle)?.ref;
      if (!linker || !LINKERS.test(linker.owner)) calls.push({ owner: "Ljava/lang/invoke/MethodHandle;", name: "invoke", key: "" });
      for (const index of boot?.args ?? []) { const ref = file.handle(index)?.ref; if (ref && !ref.field) calls.push(ref); }
    }
    if (op === 0x12 || op === 0x13) { const index = op === 0x12 ? bytes[at + 1] : word(at + 1); if (file.tags[index] === 8) names.push(file.text(file.short(index))); }
    if (op === WIDE) at += bytes[at + 1] === 0x84 ? 6 : 4;
    else if (op === TABLE) { const from = (at + 4) & ~3; at = from + 12 + 4 * Math.max(0, long(from + 8) - long(from + 4) + 1); } else if (op === LOOKUP) { const from = (at + 4) & ~3; at = from + 8 + 8 * Math.max(0, long(from + 4)); } else at += STEPS[op];
  }
  return calls;
}

function usesPlainNames(cls) {
  if (cls.plainNames !== undefined) return cls.plainNames;
  let plain = 0;
  for (const method of cls.methods.values()) {
    if (!callsOf(method).some((ref) => LOOKS_UP.test(`.${ref.name}`))) continue;
    if (method.names.some((name) => RISKY_NAME.test(name))) return (cls.plainNames = false);
    if (method.names.some((name) => name.length > 2 && PLAIN_NAME.test(name))) plain++;
  }
  return (cls.plainNames = plain > 0);
}

export function heldBack(vm, trace, classes) {
  const queue = [], seen = new Set(), byKey = classes.byKey ??= new Map();
  if (!byKey.size) for (const cls of classes) for (const method of cls.methods.values()) if (method.offset && method.name[0] !== "<") { if (byKey.has(method.key)) byKey.get(method.key).push(method); else byKey.set(method.key, [method]); }
  const add = (method) => { if (method?.offset && !seen.has(method)) { seen.add(method); queue.push(method); } };
  for (const line of trace) {
    const text = String(line), cut = text.indexOf(";.") + 1, cls = vm.find(text.slice(0, cut));
    for (const method of cls?.methods.values() ?? []) if (method.name === text.slice(cut + 1)) add(method);
  }
  for (let i = 0; i < queue.length && i < MAX_METHODS; i++) {
    for (const ref of callsOf(queue[i])) {
      const place = `${ref.owner}.${ref.name}`, deed = DEEDS.find(([, test]) => test.test(place));
      if (deed && !(deed[0] === HIDDEN && usesPlainNames(queue[i].cls))) return deed[0];
      const owner = vm.find(ref.owner);
      if (!owner) continue;
      if (ref.name === "<init>") { const start = owner.methods.get("<clinit>()V"); if (start && !start.code) add(start); }
      const target = ref.name === "<init>" ? owner.methods.get(ref.key) : vm.findMethod(owner, ref.key) ?? vm.findVirtual(owner, ref.key);
      if (target?.offset && !target.code) add(target);
      if (target?.offset && !(owner.info.access & 0x600)) continue;
      let count = 0;
      for (const method of byKey.get(ref.key) ?? []) if (!method.code && !seen.has(method) && vm.isType(method.cls.name, ref.owner)) { add(method); if (++count > MAX_SUBTYPES) break; }
    }
  }
  return null;
}
