import { LIBRARY } from "./dotnet-core.js";
import { REPLY } from "./shells.js";

const ENDS = /exit|clos|stop|uninst|remov|disconn|kill|delet|bye|quit|update|ping|pong/i;
const LIMIT = 48;
const waits = (vm, s, w) => Boolean(vm.commanded && typeof s === "string" && typeof w === "string" && w && w.length < 60 && s.includes(REPLY) && !w.includes(REPLY));
const open = (vm, w) => (vm.tried ??= new Set()).size < LIMIT && !vm.tried.has(w) && !ENDS.test(w);
export function guess(vm, s, w) {
  if (!waits(vm, s, w) || !open(vm, w)) return false;
  vm.tried.add(w);
  vm.session.info("Tried a command that its server could send", w);
  return true;
}
export function commandHash(vm, text) {
  let word = text ?? "";
  if (vm.commanded && word.includes(REPLY)) { const body = vm.thread?.frames.at(-1)?.body; word = (body?.init ?? []).find((v) => waits(vm, text, v) && open(vm, v)) ?? word; }
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
  return h | 0;
}

const either = (own) => (vm, a, b, ...r) => { const out = own(vm, a, b, ...r); return out || guess(vm, a, b) || guess(vm, b, a) || out; };
const wrap = (name, changes) => { const own = LIBRARY.get(name)?.m; if (own) for (const [key, make] of Object.entries(changes)) for (const k of Object.keys(own)) if ((k === key || k.startsWith(`${key}/`) || k.startsWith(`${key}(`)) && typeof own[k] === "function") own[k] = make(own[k]); };
const cut = (own) => (vm, s, ...r) => { const out = own(vm, s, ...r); return vm.commanded && typeof s === "string" && s.includes(REPLY) && out?.a?.length === 1 ? vm.strings(Array(8).fill(s)) : out; };
wrap("System.String", { op_Equality: either, Equals: either, Contains: either, StartsWith: (own) => { const other = either(own); return (vm, a, b, ...r) => other(vm, a, b, ...r) || (typeof b === "string" && vm.session.isAddress(a, b)); }, EndsWith: either, Split: cut, op_Inequality: (own) => (vm, a, b) => own(vm, a, b) && !guess(vm, a, b) && !guess(vm, b, a) });
wrap("Microsoft.VisualBasic.CompilerServices.Operators", { CompareString: (own) => (vm, a, b, ...r) => (guess(vm, a, b) || guess(vm, b, a) ? 0 : own(vm, a, b, ...r)), ConditionalCompareObjectEqual: either });
wrap("Microsoft.VisualBasic.Strings", { Split: cut });
wrap("System.Collections.Generic.Dictionary`2", { TryGetValue: (own) => (vm, d, key, out) => { if (vm.commanded && typeof key === "string" && key.includes(REPLY) && d.n.map) for (const [k] of d.n.map.values()) if (waits(vm, key, k) && open(vm, k)) { guess(vm, key, k); return own(vm, d, k, out); } return own(vm, d, key, out); } });
