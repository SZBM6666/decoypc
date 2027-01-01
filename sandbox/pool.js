import "./kernel.js";
import { INVALID_FILE, add, handleOf } from "./api.js";
import { claim, handleObject, signaled } from "./kernel.js";

const K = "kernel32.dll", N = "ntdll.dll", ONLY_ONCE = 8, MOST_WORKERS = 6;
const poolOf = (c) => (c.m.state.pool ??= { items: new Map(), workers: new Set() });
const isArmed = (item) => item.pending > 0 || item.due !== Infinity || Boolean(item.watched);
const isReady = (c, item) => item.pending > 0 || item.due <= c.m.now() || Boolean(item.watched && signaled(c, item.watched));
const findReady = (c, pool) => [...pool.items.values()].find((item) => (item.kind === "work" || !item.running) && isReady(c, item));
const isIdle = (item) => !item.pending && !item.running;

function take(c, item) {
  if (item.pending > 0) { item.pending--; return 0; }
  const seen = item.watched && signaled(c, item.watched);
  if (seen) claim(c, item.watched);
  if (item.watched) { if (item.once) { item.watched = null; item.due = Infinity; } else item.due = item.limit === Infinity ? Infinity : c.m.now() + item.limit; return seen ? 0 : 1; }
  item.due = item.period ? c.m.now() + item.period : Infinity;
  return 0;
}
const argumentsFor = (c, at, item, late) => {
  if (item.kind === "queued") return [item.argument, item.watching ? late : 1];
  const instance = c.m.alloc(32);
  (c.m.state.pool.instances ??= new Map()).set(instance, item);
  return item.kind === "simple" ? [instance, item.argument] : [instance, item.argument, at, late];
};
const hire = (c) => {
  const pool = poolOf(c);
  if ([...pool.workers].some((worker) => worker.idle) || pool.workers.size >= MOST_WORKERS) return true;
  const thread = c.m.spawn(c.m.address("RunPoolWork"), 0, "work");
  if (thread) pool.workers.add({ thread, idle: true });
  return Boolean(thread) || pool.workers.size > 0;
};
add(K, "RunPoolWork", 1, function* (c) {
  const pool = poolOf(c), me = [...pool.workers].find((worker) => worker.thread === c.thread) ?? { idle: true };
  for (;;) {
    const armed = [...pool.items.values()].filter(isArmed), item = findReady(c, pool);
    if (!item) {
      if (!armed.length) break;
      const due = Math.min(...armed.map((one) => one.due));
      yield { ready: () => Boolean(findReady(c, pool)) || ![...pool.items.values()].some(isArmed), milliseconds: due === Infinity ? INVALID_FILE : Math.max(0, due - c.m.now()) };
      continue;
    }
    const late = take(c, item);
    me.idle = false; item.running++;
    if ([...pool.items.values()].some(isArmed)) hire(c);
    yield { target: item.target, args: argumentsFor(c, item.at, item, late) };
    for (const event of item.events ?? []) event.set = true;
    item.events = null; item.running--; me.idle = true;
    if (item.kind === "simple") pool.items.delete(item.at);
  }
  pool.workers.delete(me);
  return 0;
});
const keep = (c, kind, target, argument, more = {}) => {
  const at = more.at ?? c.m.alloc(32), item = { at, kind, target, argument, pending: 0, running: 0, due: Infinity, period: 0, ...more };
  poolOf(c).items.set(at, item);
  return item;
};
const itemOf = (c, i = 0) => poolOf(c).items.get(c.n(i));
const disarm = (item) => { if (item) Object.assign(item, { pending: 0, due: Infinity, watched: null }); };
const post = (c, item) => { if (item) { item.pending++; hire(c); } };
const arm = (c, item, due, period) => { if (!item) return; item.due = due; item.period = period; if (due !== Infinity) hire(c); };
const dueFrom = (c, at) => { if (!at) return Infinity; const value = BigInt.asIntN(64, c.m.big(at)); return c.m.now() + (value < 0n ? Number(-value) / 10000 : 0); };
const limitOf = (value) => (value === INVALID_FILE ? Infinity : value);
const watch = (c, item, object, limit) => { if (!item) return; disarm(item); if (!object) return; item.watched = object; item.limit = limit; item.due = limit === Infinity ? Infinity : c.m.now() + limit; hire(c); };

add(K, "CreateThreadpoolWork CreateThreadpoolTimer", 3, (c) => keep(c, "work", c.n(0), c.n(1)).at);
add(K, "CreateThreadpoolWait", 3, (c) => keep(c, "work", c.n(0), c.n(1), { once: true }).at);
add(K, "SubmitThreadpoolWork", 1, (c) => { post(c, itemOf(c)); return 0; });
add(K, "TrySubmitThreadpoolCallback", 3, (c) => { post(c, keep(c, "simple", c.n(0), c.n(1))); return 1; });
add(K, "SetThreadpoolTimer", 4, (c) => { arm(c, itemOf(c), dueFrom(c, c.n(1)), c.d(2)); return 0; });
add(K, "SetThreadpoolTimerEx", 4, (c) => { const item = itemOf(c), was = item?.due !== Infinity; arm(c, item, dueFrom(c, c.n(1)), c.d(2)); return was; });
add(K, "SetThreadpoolWait", 3, (c) => { watch(c, itemOf(c), c.n(1) ? handleObject(c, c.n(1)) : null, c.n(2) ? dueFrom(c, c.n(2)) - c.m.now() : Infinity); return 0; });
add(K, "IsThreadpoolTimerSet", 1, (c) => Boolean(itemOf(c) && itemOf(c).due !== Infinity));
const settle = function* (c, items, cancel) { if (cancel) for (const item of items) item.pending = 0; if (!items.every(isIdle)) yield { ready: () => items.every(isIdle), milliseconds: INVALID_FILE }; };
const settleOne = function* (c) { const item = itemOf(c); if (item) yield* settle(c, [item], c.d(1)); return 0; };
add(K, "WaitForThreadpoolWorkCallbacks WaitForThreadpoolTimerCallbacks WaitForThreadpoolWaitCallbacks", 2, settleOne);
const forget = (c) => { const item = itemOf(c); if (item) { const left = item.pending; disarm(item); item.pending = left; if (isIdle(item)) poolOf(c).items.delete(item.at); } return 0; };
add(K, "CloseThreadpoolWork CloseThreadpoolTimer CloseThreadpoolWait", 1, forget);
add(K, "CloseThreadpoolCleanupGroupMembers", 3, function* (c) { const items = [...poolOf(c).items.values()]; for (const item of items) { item.due = Infinity; item.watched = null; } yield* settle(c, items, c.d(1)); return 0; });
add(K, "SetEventWhenCallbackReturns", 2, (c) => { const item = c.m.state.pool?.instances?.get(c.n(0)), event = handleOf(c, 1); if (item && event) (item.events ??= []).push(event); return 0; });

const queued = (c, out, target, argument, more) => { const item = keep(c, "queued", target, argument, { at: c.m.open({ kind: "pool-item" }), ...more }); if (out) c.m.putPtr(out, item.at); return item; };
const startTimer = (c, out, target, argument, due, period) => arm(c, queued(c, out, target, argument), c.m.now() + due, period);
const startWatch = (c, out, object, target, argument, limit, flags) => watch(c, queued(c, out, target, argument, { watching: true, once: Boolean(flags & ONLY_ONCE) }), object, limit);
add(K, "QueueUserWorkItem", 3, (c) => { post(c, queued(c, 0, c.n(0), c.n(1))); return 1; });
add(K, "CreateTimerQueueTimer", 7, (c) => { startTimer(c, c.n(0), c.n(2), c.n(3), c.d(4), c.d(5)); return 1; });
add(K, "ChangeTimerQueueTimer", 4, (c) => { arm(c, itemOf(c, 1), c.d(2) === INVALID_FILE ? Infinity : c.m.now() + c.d(2), c.d(3)); return 1; });
add(K, "DeleteTimerQueueTimer", 3, (c) => { disarm(itemOf(c, 1)); if (c.n(2) && c.n(2) !== -1 && handleOf(c, 2)) handleOf(c, 2).set = true; return 1; });
add(K, "RegisterWaitForSingleObject", 6, (c) => { const object = handleObject(c, c.n(1)); if (!object) return c.fail(6); startWatch(c, c.n(0), object, c.n(2), c.n(3), limitOf(c.d(4)), c.d(5)); return 1; });
add(K, "UnregisterWait", 1, (c) => { disarm(itemOf(c)); return 1; });
add(K, "UnregisterWaitEx", 2, (c) => { disarm(itemOf(c)); if (c.n(1) && c.n(1) !== -1 && handleOf(c, 1)) handleOf(c, 1).set = true; return 1; });

const native = (names, count, kind, more) => add(N, names, count, (c) => { c.m.putPtr(c.n(0), keep(c, kind, c.n(1), c.n(2), more).at); return 0; });
native("TpAllocWork TpAllocTimer", 4, "work");
native("TpAllocWait", 4, "work", { once: true });
add(N, "TpPostWork", 1, (c) => { post(c, itemOf(c)); return 0; });
add(N, "TpSimpleTryPost", 3, (c) => { post(c, keep(c, "simple", c.n(0), c.n(1))); return 0; });
add(N, "TpSetTimer", 4, (c) => { arm(c, itemOf(c), dueFrom(c, c.n(1)), c.d(2)); return 0; });
add(N, "TpSetWait", 3, (c) => { watch(c, itemOf(c), c.n(1) ? handleObject(c, c.n(1)) : null, c.n(2) ? dueFrom(c, c.n(2)) - c.m.now() : Infinity); return 0; });
add(N, "TpWaitForWork TpWaitForTimer TpWaitForWait", 2, settleOne);
add(N, "TpReleaseWork TpReleaseTimer TpReleaseWait", 1, forget);
add(N, "RtlQueueWorkItem", 3, (c) => { post(c, queued(c, 0, c.n(0), c.n(1))); return 0; });
add(N, "RtlCreateTimerQueue", 1, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "object" })); return 0; });
add(N, "RtlCreateTimer", 7, (c) => { startTimer(c, c.n(1), c.n(2), c.n(3), c.d(4), c.d(5)); return 0; });
add(N, "RtlRegisterWait", 6, (c) => { startWatch(c, c.n(0), handleObject(c, c.n(1)), c.n(2), c.n(3), limitOf(c.d(4)), c.d(5)); return 0; });
