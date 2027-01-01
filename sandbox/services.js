import { noteDriver } from "./makers.js";
import "./further.js";
import { SECURITY_PROGRAM, add, handleOf } from "./api.js";
import { SERVICE_KEYS, hiveOf } from "./hive.js";
import { cameSigned } from "./system.js";
import { programOf } from "./startup.js";
import { WINDOWS_SERVICES } from "./windows-services.js";

const A = "advapi32.dll";
const BAD_HANDLE = 6, SMALL = 122, MORE = 234, RUNNING_ALREADY = 1056, SWITCHED_OFF = 1058, UNKNOWN = 1060, NOT_FROM_WINDOWS = 1063, STOPPED_ALREADY = 1062, EXISTS = 1073, BAD_NAME = 123, BAD_VALUE = 87;
const STOPPED = 1, RUNNING = 4, PAUSED = 7, KEEP = 0xffffffff;
const BUILT_IN = new Map(WINDOWS_SERVICES.map((service) => [service.name.toLowerCase(), service]));

const keyOf = (name) => `${SERVICE_KEYS}\\${name}`;
const statesOf = (pc) => (pc.serviceStates ??= new Map());
const exists = (pc, name) => Boolean(name) && !statesOf(pc).get(name.toLowerCase())?.gone && (hiveOf(pc).text(keyOf(name), "Type") !== "" || hiveOf(pc).text(keyOf(name), "ImagePath") !== "");
const stateOf = (pc, name) => {
  const all = statesOf(pc), key = name.toLowerCase();
  return all.get(key) ?? all.set(key, { name: BUILT_IN.get(key)?.name ?? name, state: BUILT_IN.get(key)?.state ?? STOPPED, own: !BUILT_IN.has(key) }).get(key);
};
const numberOf = (pc, name, what, otherwise) => { const text = hiveOf(pc).text(keyOf(name), what); return text === "" ? otherwise : Number(text) >>> 0; };
const isDriver = (pc, name) => Boolean(numberOf(pc, name, "Type", 16) & 11);
const allNames = (pc) => hiveOf(pc).keysOf(SERVICE_KEYS).filter((name) => exists(pc, name));
const serviceOf = (c) => { const h = handleOf(c); return h?.kind === "service" ? h : null; };

const statusOf = (pc, name) => {
  const { state } = stateOf(pc, name), driver = isDriver(pc, name), known = BUILT_IN.get(name.toLowerCase());
  return [numberOf(pc, name, "Type", 16) & 0x7f, state, state === STOPPED ? 0 : driver ? 1 : known ? 0x85 : stateOf(pc, name).accepted ?? 1, state === STOPPED && !stateOf(pc, name).begun ? 1077 : 0, 0, 0, 0];
};
const idOf = (pc, name) => { const { state, process } = stateOf(pc, name); return state === STOPPED || isDriver(pc, name) ? 0 : process?.id ?? 0x400 + [...BUILT_IN.keys()].indexOf(name.toLowerCase()) * 4; };
const giveStatus = (c, at, values) => values.forEach((value, i) => c.m.put32(at + i * 4, value));

add(A, "OpenService*", 3, (c) => {
  if (handleOf(c)?.kind !== "services") return c.fail(BAD_HANDLE);
  const name = c.s(1);
  c.pc.note(name);
  return exists(c.pc, name) ? c.m.open({ kind: "service", name: stateOf(c.pc, name).name }) : c.fail(UNKNOWN);
});
const beginService = (pc, name) => {
  const now = stateOf(pc, name);
  now.state = RUNNING;
  now.begun = true;
  if (isDriver(pc, name) || !now.own) return null;
  const { line, library, wanted } = programOf(pc, name), process = line ? pc.starter?.(line, { service: name, admin: true, library, wanted }) : null;
  if (process) { now.process = process; pc.log("process", "Started its Windows service", library || line); }
  return process;
};
add(A, "StartService*", 3, (c) => {
  const service = serviceOf(c);
  if (!service) return c.fail(BAD_HANDLE);
  if (stateOf(c.pc, service.name).state === RUNNING) return c.fail(RUNNING_ALREADY);
  if (numberOf(c.pc, service.name, "Start", 3) === 4) return c.fail(SWITCHED_OFF);
  beginService(c.pc, service.name);
  return 1;
});
const LEVELS = { 1: STOPPED, 2: PAUSED, 3: RUNNING };
const control = (c, service, code) => {
  if (!service) return c.fail(BAD_HANDLE);
  const now = stateOf(c.pc, service.name);
  if (code === 1 && SECURITY_PROGRAM.test(service.name)) c.pc.log("tamper", "Tried to switch off a Windows security service", service.name, 3);
  if (now.state === STOPPED) return c.fail(STOPPED_ALREADY);
  if (LEVELS[code]) now.state = LEVELS[code];
  return 1;
};
add(A, "ControlService", 3, (c) => { const service = serviceOf(c), done = control(c, service, c.d(1)); if (service && c.n(2)) giveStatus(c, c.n(2), statusOf(c.pc, service.name)); return done; });
add(A, "ControlServiceEx*", 4, (c) => { const service = serviceOf(c), done = control(c, service, c.d(1)); if (service && c.n(3)) giveStatus(c, c.n(3) + 2 * c.m.word, [...statusOf(c.pc, service.name), idOf(c.pc, service.name), 0]); return done; });
add(A, "QueryServiceStatus", 2, (c) => { const service = serviceOf(c); if (!service) return c.fail(BAD_HANDLE); giveStatus(c, c.n(1), statusOf(c.pc, service.name)); return 1; });
add(A, "QueryServiceStatusEx", 5, (c) => {
  const service = serviceOf(c);
  if (!service) return c.fail(BAD_HANDLE);
  c.m.put32(c.n(4), 36);
  if (c.d(3) < 36) return c.fail(SMALL);
  giveStatus(c, c.n(2), [...statusOf(c.pc, service.name), idOf(c.pc, service.name), 0]);
  return 1;
});

const textsAfter = (c, at, parts) => {
  let place = at;
  return parts.map((text) => { const data = c.m.encode(text, c.wide), here = place; c.m.write(here, data); place += data.length + (data.length % 2); return here; });
};
const roomFor = (c, texts) => texts.reduce((sum, text) => { const { length } = c.m.encode(text, c.wide); return sum + length + (length % 2); }, 0);
add(A, "QueryServiceConfig*", 4, (c) => {
  const service = serviceOf(c), w = c.m.word;
  if (!service) return c.fail(BAD_HANDLE);
  const { pc } = c, read = (what) => hiveOf(pc).text(keyOf(service.name), what), texts = [read("ImagePath"), read("Group"), `${read("DependOnService")}\0`, read("ObjectName"), read("DisplayName") || service.name], fixed = w === 8 ? 64 : 36, size = fixed + roomFor(c, texts);
  c.m.put32(c.n(3), size);
  if (!c.n(1) || c.d(2) < size) return c.fail(SMALL);
  const to = c.n(1), places = textsAfter(c, to + fixed, texts), at = w === 8 ? [16, 24, 40, 48, 56] : [12, 16, 24, 28, 32];
  c.m.write(to, new Uint8Array(fixed));
  ["Type", "Start", "ErrorControl"].forEach((what, i) => c.m.put32(to + i * 4, numberOf(pc, service.name, what, [16, 3, 1][i])));
  places.forEach((place, i) => c.m.putPtr(to + at[i], place));
  return 1;
});
const setNumbers = (c, name, from) => ["Type", "Start", "ErrorControl"].forEach((what, i) => { if (c.d(from + i) !== KEEP) hiveOf(c.pc).setNumber(keyOf(name), what, c.d(from + i)); });
add(A, "ChangeServiceConfig*", 11, (c) => {
  const service = serviceOf(c);
  if (!service) return c.fail(BAD_HANDLE);
  const key = keyOf(service.name);
  if (c.d(2) === 4 && SECURITY_PROGRAM.test(service.name)) c.pc.log("tamper", "Tried to switch off a Windows security service", service.name, 3);
  setNumbers(c, service.name, 1);
  if (c.n(4)) {
    if (!stateOf(c.pc, service.name).own) { c.pc.log("startup", "Changed a Windows service to start another program", `${service.name} = ${c.s(4)}`, 2); stateOf(c.pc, service.name).own = true; }
    hiveOf(c.pc).setText(key, "ImagePath", c.s(4), 2);
  }
  if (c.n(8)) hiveOf(c.pc).setText(key, "ObjectName", c.s(8));
  if (c.n(10)) hiveOf(c.pc).setText(key, "DisplayName", c.s(10));
  return 1;
});
add(A, "ChangeServiceConfig2*", 3, (c) => {
  const service = serviceOf(c);
  if (!service) return c.fail(BAD_HANDLE);
  const text = c.d(1) === 1 && c.n(2) ? c.m.ptr(c.n(2)) : 0;
  if (text) hiveOf(c.pc).setText(keyOf(service.name), "Description", c.m.string(text, c.wide));
  if (c.d(1) === 3 && c.n(2)) hiveOf(c.pc).setNumber(keyOf(service.name), "DelayedAutostart", c.m.u32(c.n(2)) ? 1 : 0);
  return 1;
});
add(A, "QueryServiceConfig2*", 5, (c) => {
  const service = serviceOf(c), w = c.m.word, level = c.d(1);
  if (!service) return c.fail(BAD_HANDLE);
  const text = level === 1 ? hiveOf(c.pc).text(keyOf(service.name), "Description") : "", size = level === 1 ? w + (text ? roomFor(c, [text]) : 0) : level === 2 ? (w === 8 ? 40 : 20) : [3, 4, 5, 7].includes(level) ? 4 : 40;
  if (c.n(4)) c.m.put32(c.n(4), size);
  if (!c.n(2) || c.d(3) < size) return c.fail(SMALL);
  c.m.write(c.n(2), new Uint8Array(size));
  if (text) c.m.putPtr(c.n(2), textsAfter(c, c.n(2) + w, [text])[0]);
  if (level === 3) c.m.put32(c.n(2), numberOf(c.pc, service.name, "DelayedAutostart", 0));
  return 1;
});
add(A, "DeleteService", 1, (c) => {
  const service = serviceOf(c);
  if (!service) return c.fail(BAD_HANDLE);
  hiveOf(c.pc).forgetKey(keyOf(service.name));
  stateOf(c.pc, service.name).gone = true;
  return 1;
});
const giveName = (c, text) => {
  if (!text) return c.fail(UNKNOWN);
  const room = c.m.u32(c.n(3));
  c.m.put32(c.n(3), text.length);
  if (!c.n(2) || room <= text.length) return c.fail(SMALL);
  c.m.putString(c.n(2), text, c.wide);
  return 1;
};
add(A, "GetServiceDisplayName*", 4, (c) => giveName(c, exists(c.pc, c.s(1)) ? hiveOf(c.pc).text(keyOf(c.s(1)), "DisplayName") || c.s(1) : ""));
add(A, "GetServiceKeyName*", 4, (c) => giveName(c, allNames(c.pc).find((name) => hiveOf(c.pc).text(keyOf(name), "DisplayName").toLowerCase() === c.s(1).toLowerCase()) ?? ""));
const listServices = (c, first, more) => {
  const w = c.m.word, kinds = c.d(first), states = c.d(first + 1), to = c.n(first + 2), room = c.d(first + 3), [neededAt, countAt, resumeAt] = [4, 5, 6].map((i) => c.n(first + i)), { pc } = c;
  if (!kinds || !states) return c.fail(BAD_VALUE);
  const names = allNames(pc).filter((name) => numberOf(pc, name, "Type", 16) & kinds && (stateOf(pc, name).state === STOPPED ? states & 2 : states & 1)), begin = resumeAt ? c.m.u32(resumeAt) : 0;
  const each = w * 2 + (more ? 36 : 28) + (w === 8 ? 4 : 0), items = names.slice(begin).map((name) => { const texts = [name, hiveOf(pc).text(keyOf(name), "DisplayName") || name]; return { name, texts, size: each + roomFor(c, texts) }; });
  let count = 0, used = 0;
  while (count < items.length && used + items[count].size <= room) used += items[count++].size;
  const left = items.slice(count).reduce((sum, { size }) => sum + size, 0);
  let place = to + count * each;
  items.slice(0, count).forEach(({ name, texts }, i) => {
    const at = to + i * each, places = textsAfter(c, place, texts);
    place += roomFor(c, texts);
    places.forEach((one, k) => c.m.putPtr(at + k * w, one));
    giveStatus(c, at + w * 2, more ? [...statusOf(pc, name), idOf(pc, name), 0] : statusOf(pc, name));
  });
  if (neededAt) c.m.put32(neededAt, left);
  if (countAt) c.m.put32(countAt, count);
  if (resumeAt) c.m.put32(resumeAt, left ? begin + count : 0);
  return left ? c.fail(MORE) : 1;
};
add(A, "EnumServicesStatus*", 8, (c) => (handleOf(c)?.kind === "services" ? listServices(c, 1, false) : c.fail(BAD_HANDLE)));
add(A, "EnumServicesStatusEx*", 10, (c) => (handleOf(c)?.kind !== "services" ? c.fail(BAD_HANDLE) : c.d(1) ? c.fail(124) : listServices(c, 2, true)));

const ownService = (c) => c.m.state.service ?? c.m.world.service;
add(A, "StartServiceCtrlDispatcher*", 1, function* (c) {
  const w = c.m.word, table = c.n(0), name = ownService(c), rows = [];
  for (let at = table; table && c.m.ptr(at) && rows.length < 32; at += w * 2) rows.push({ name: c.m.string(c.m.ptr(at), c.wide), start: c.m.ptr(at + w) });
  c.m.asked.add("service");
  if (!name || !rows.length || c.m.state.dispatched) return c.fail(c.m.state.dispatched ? RUNNING_ALREADY : NOT_FROM_WINDOWS);
  c.m.state.dispatched = true;
  const row = rows.find((one) => one.name.toLowerCase() === String(name).toLowerCase()) ?? rows[0], shown = typeof name === "string" ? name : row.name || "Service", now = stateOf(c.pc, shown);
  c.m.state.service = shown;
  if (now.state !== STOPPED || !now.begun) { now.state = RUNNING; now.begun = true; }
  const list = c.m.alloc(w * 2);
  c.m.putPtr(list, c.m.newString(shown, c.wide));
  c.m.putPtr(list + w, 0);
  yield { target: row.start, args: [1, list] };
  yield { ready: () => now.state === STOPPED, milliseconds: KEEP };
  return 1;
});
const register = (c) => { c.m.state.serviceControl = c.n(1); return ownService(c) ? 0x7400 : c.fail(NOT_FROM_WINDOWS); };
add(A, "RegisterServiceCtrlHandler*", 2, register);
add(A, "RegisterServiceCtrlHandlerEx*", 3, register);
add(A, "SetServiceStatus", 2, (c) => {
  const name = c.m.state.service;
  if (typeof name !== "string") return c.fail(BAD_HANDLE);
  const now = stateOf(c.pc, name);
  now.state = c.m.u32(c.n(1) + 4);
  now.accepted = c.m.u32(c.n(1) + 8);
  return 1;
});

add(A, "CreateService*", 13, (c) => {
  const name = c.s(1), type = c.d(4), image = c.n(7) ? c.s(7) : "", { pc } = c, key = keyOf(name), hive = hiveOf(pc);
  if (handleOf(c)?.kind !== "services") return c.fail(BAD_HANDLE);
  if (!name || /[\\/]/.test(name)) return c.fail(BAD_NAME);
  if (exists(pc, name)) return c.fail(EXISTS);
  const driver = type & 3 || /\.sys\b/i.test(image);
  if (driver && cameSigned(c, image)) pc.log("process", "Installed the signed driver that came with it", `${name} = ${image}`, 1);
  else if (driver) noteDriver(c, image, `${name} = ${image}`);
  else pc.log("startup", "Installed a Windows service", `${name} = ${image}`, 2);
  hive.setService({ name, label: c.n(2) ? c.s(2) : name, type, start: c.d(5), tolerant: c.d(6), image, account: driver ? "" : c.n(11) ? c.s(11) : "LocalSystem" });
  if (c.n(8)) hive.setText(key, "Group", c.s(8));
  if (c.n(10)) hive.setText(key, "DependOnService", c.s(10));
  if (c.n(9)) c.m.put32(c.n(9), 1);
  statesOf(pc).set(name.toLowerCase(), { name, state: STOPPED, own: true });
  return c.m.open({ kind: "service", name });
});
