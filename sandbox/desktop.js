import { INVALID, INVALID_FILE, add, atoms, bytesOf, compare, giveString, handleOf, joined, latin, returns, signed } from "./api.js";
import { characterTypes, resources, waitFor, handleObject } from "./kernel.js";
import { CLIPBOARD, KEYS, SCREEN } from "./pc.js";

const U = "user32.dll", G = "gdi32.dll", P = "gdiplus.dll";
const DIALOG_CLASS = 0x8002, DISABLED = 0x08000000, FRONT = 0x9500, DESKTOP = 0x9502, TIMER_LIMIT = 300;

returns(U, 1, [["UpdateWindow IsWindowUnicode", 1], ["TranslateMessage", 1], ["ReleaseDC", 2], ["CloseClipboard SetProcessDPIAware", 0], ["OpenClipboard", 1], ["MoveWindow", 6], ["InvalidateRect", 3], ["ValidateRect", 2], ["RedrawWindow", 4], ["SetForegroundWindow BringWindowToTop", 1], ["DestroyIcon DestroyCursor DestroyMenu DestroyAcceleratorTable", 1], ["EnableMenuItem CheckMenuItem", 3], ["AppendMenu*", 4], ["InsertMenuItem* SetMenuItemInfo*", 4], ["InsertMenu* ModifyMenu*", 5], ["SetMenu", 2], ["DrawMenuBar", 1], ["ScreenToClient ClientToScreen", 2], ["SetProcessDpiAwarenessContext", 1], ["ChangeWindowMessageFilter", 2], ["ChangeWindowMessageFilterEx", 4], ["UnregisterClass*", 2], ["AddClipboardFormatListener RemoveClipboardFormatListener", 1], ["SetLayeredWindowAttributes", 4], ["UpdateLayeredWindow", 9], ["SetWindowRgn", 3], ["RegisterHotKey", 4], ["UnregisterHotKey", 2], ["SetCaretPos SetCursorPos", 2], ["ShutdownBlockReasonCreate", 2], ["FillRect", 3], ["DrawEdge", 4], ["DrawFrameControl", 4], ["SetScrollInfo", 4], ["SetRect", 5], ["GetIconInfo", 2], ["DrawIconEx", 9], ["AllowSetForegroundWindow", 1], ["SetWindowDisplayAffinity", 2], ["IsCharAlphaNumericA", 1], ["CloseDesktop CloseWindowStation SetThreadDesktop", 1], ["WinHelp*", 4], ["AttachThreadInput", 3], ["RemoveMenu DeleteMenu", 3], ["OpenIcon CloseWindow", 1], ["SetWindowPlacement", 2], ["SetMessageQueue", 1], ["MessageBeep", 1], ["TrackPopupMenu", 7], ["FlashWindow", 2], ["FlashWindowEx", 1]]);
returns(U, 0, [["GetCapture GetFocus GetActiveWindow ReleaseCapture GetProcessWindowStation GetMessagePos GetMessageExtraInfo GetOpenClipboardWindow GetDialogBaseUnits", 0], ["SetCapture SetFocus SetActiveWindow", 1], ["GetMenu", 1], ["GetSubMenu", 2], ["GetSystemMenu", 2], ["CallNextHookEx", 4], ["IsIconic IsZoomed IsHungAppWindow", 1], ["GetMenuItemCount GetMenuItemID", 1], ["CopyAcceleratorTable*", 3], ["TranslateAccelerator*", 3], ["ShowCursor", 1], ["GetScrollPos", 2], ["DrawText*", 5], ["DrawTextEx*", 6], ["IsDialogMessage*", 2], ["GetUpdateRect", 3], ["WaitForInputIdle", 2], ["SetLastErrorEx", 2], ["UnhookWinEvent", 1], ["GetWindowRgn", 2], ["GetClassInfo*", 3], ["GetClassInfoEx*", 3]]);
add(U, "LoadIcon* LoadCursor* LoadBitmap* LoadMenu* LoadAccelerators*", 2, () => 0x9600);
add(U, "LoadImage*", 6, () => 0x9600);
add(U, "SetCursor GetSysColorBrush", 1, () => 0x9600);
add(U, "CreatePopupMenu CreateMenu GetCursor GetShellWindow", 0, (c) => (c.name === "GetShellWindow" ? DESKTOP : 0x9600));
add(U, "CreateIconFromResource CreateAcceleratorTable*", 2, () => 0x9600);
add(U, "CreateIconFromResourceEx", 7, () => 0x9600);
add(U, "CreateIconIndirect CopyIcon", 1, () => 0x9600);
add(U, "CopyImage", 5, () => 0x9600);
add(U, "GetSysColor", 1, () => 0xf0f0f0);
add(U, "RegisterWindowMessage* RegisterClipboardFormat*", 1, (c) => { const list = (c.m.state.messages ??= []), name = c.s(0); let i = list.indexOf(name); if (i < 0) i = list.push(name) - 1; return 0xc000 + i; });
add(U, "GetForegroundWindow", 0, () => FRONT);
add(U, "GetDesktopWindow", 0, () => DESKTOP);

const windows = (m) => (m.state.windows ??= new Map());
const VISIBLE = 0x10000000, SHOW_FLAG = 0x40, HIDE_FLAG = 0x80;
const isShown = (window) => (window.hidden === undefined ? Boolean(window.modal) || (Number(window.style ?? 0) & VISIBLE) !== 0 : !window.hidden);
const isOnScreen = (m, window) => { for (let up = window; up; up = windows(m).get(up.parent)) if (!isShown(up)) return false; else if (!isChildWindow(up)) return true; return true; };
const windowOf = (c, i = 0) => windows(c.m).get(c.n(i));
const everyWindow = (c) => (c.pc.everyWindow ??= new Map());
const isGone = (window) => window.dead || Boolean(window.machine.ended);
const strangerOf = (c) => { const window = everyWindow(c).get(c.n(0)); return window && window.machine !== c.m && !isGone(window) ? window : null; };
const queueOf = (thread) => (thread.queue ??= []);
const hasMessages = (thread) => queueOf(thread).length > 0 || thread.sent?.length > 0 || Boolean(thread.quit);
const post = (window, message, w = 0, l = 0) => queueOf(window.thread).push([window.handle, message, w, l]);
const send = (window, message, w = 0, l = 0) => ({ target: window.proc, args: [window.handle, message, w, l] });
const className = (c, at) => (at < 0x10000 ? at : c.text(at).toLowerCase());
const registerClass = (c, extended) => {
  const { word } = c.m, at = c.n(0), names = at + (word === 8 ? 64 : extended ? 40 : 36), menu = names - word;
  const name = className(c, c.m.ptr(names)), atom = 0xc100 + (c.m.state.classes?.size ?? 0);
  (c.m.state.classes ??= new Map()).set(name, { proc: c.m.ptr(at + (extended ? 8 : word)), menu, name: typeof name === "string" ? c.text(c.m.ptr(names)) : "" });
  c.m.state.classes.set(atom, c.m.state.classes.get(name));
  return atom;
};
add(U, "RegisterClass*", 1, (c) => registerClass(c, false));
add(U, "RegisterClassEx*", 1, (c) => registerClass(c, true));
const makeWindow = (c, values) => {
  c.m.state.person ??= () => useWindows(c.m);
  const everywhere = everyWindow(c), handle = 0x9700 + everywhere.size * 2, window = { handle, machine: c.m, thread: c.thread, longs: new Map(), items: new Map(), title: "", proc: 0, off: Boolean(Number(values.style ?? 0) & DISABLED), ...values };
  windows(c.m).set(handle, window);
  everywhere.set(handle, window);
  return window;
};
const CREATE_WINDOW = 3;
const announce = function* (c, window, at) {
  for (const hook of [...(c.thread.creationHooks ?? [])].reverse()) {
    const pair = c.m.alloc(c.m.word * 2);
    c.m.putPtr(pair, at);
    if (yield { target: hook.proc, args: [CREATE_WINDOW, window.handle, pair] }) { windows(c.m).delete(window.handle); return false; }
  }
  return true;
};
const announceDialog = function* (c, window) {
  if (!c.thread.creationHooks?.length) return true;
  const { word } = c.m;
  for (const one of [window, ...window.items.values()]) {
    const at = c.m.alloc(96), names = Math.ceil((word * 4 + 20) / word) * word;
    c.m.write(at, new Uint8Array(96));
    [0, c.m.base, one === window ? 0 : one.menu, one.parent].forEach((value, i) => c.m.putPtr(at + i * word, Math.max(0, Number(value ?? 0))));
    [100, 100, 0, 0, Number(one.style ?? 0)].forEach((value, i) => c.m.put32(at + word * 4 + i * 4, value));
    c.m.putPtr(at + names, c.m.newString(one.title, true)); c.m.putPtr(at + names + word, one === window ? DIALOG_CLASS : c.m.newString(one.sort ?? "", true));
    if (!(yield* announce(c, one, at))) return false;
  }
  return true;
};
add(U, "CreateWindowEx*", 12, function* (c) {
  const values = Array.from({ length: 12 }, (_, i) => c.n(i)), [extended, kind, title, style, x, y, width, height, parent, menu, instance, parameter] = values;
  const known = c.m.state.classes?.get(className(c, kind)), text = title >= 0x10000 ? c.text(title) : "";
  const window = makeWindow(c, { proc: known?.proc ?? 0, title: text, parent, style, menu, sort: kind < 65536 ? known?.name ?? "" : c.text(kind) });
  if (extended) window.longs.set(-20, extended);
  if (parent && menu < 65536) windows(c.m).get(parent)?.items.set(Number(menu), window);
  if (!(Number(BigInt.asUintN(32, BigInt(style))) & 0x40000000) && parent !== -3) { if (text || known) c.pc.log("window", "Opened a window", text); }
  const watchers = c.thread.creationHooks ?? [];
  if (!window.proc && !watchers.length) return window.handle;
  const { word } = c.m, at = c.m.alloc(96);
  [parameter, instance, menu, parent].forEach((value, i) => c.m.putPtr(at + i * word, value));
  [height, width, y, x, style].forEach((value, i) => c.m.put32(at + word * 4 + i * 4, signed(value) === -2147483648 ? 100 : value));
  const names = Math.ceil((word * 4 + 20) / word) * word;
  c.m.putPtr(at + names, title); c.m.putPtr(at + names + word, kind); c.m.put32(at + names + word * 2, extended);
  if (!(yield* announce(c, window, at))) return 0;
  if (!window.proc) return window.handle;
  if (!(yield send(window, 0x81, 0, at))) { windows(c.m).delete(window.handle); return 0; }
  if (signed(yield send(window, 1, 0, at)) === -1) { windows(c.m).delete(window.handle); return 0; }
  post(window, 0x18, 1); post(window, 5, 0, 0x02000300); post(window, 0x0f);
  return window.handle;
});
const makePart = (c, parent, style, menu, title = "") => { const window = makeWindow(c, { parent, style, menu, title }); windows(c.m).get(parent)?.items.set(menu, window); return window.handle; };
add("comctl32.dll", "CreateToolbarEx", 13, (c) => makePart(c, c.n(0), c.d(1), c.d(2)));
add("comctl32.dll", "CreateStatusWindow*", 4, (c) => makePart(c, c.n(2), c.d(0), c.d(3), c.n(1) ? c.s(1) : ""));
const destroy = function* (c, window) {
  if (!window || window.dead) return 0;
  window.dead = true;
  if (window.proc) { yield send(window, 2); yield send(window, 0x82); }
  windows(c.m).delete(window.handle);
  return 1;
};
add(U, "DestroyWindow", 1, function* (c) { return yield* destroy(c, windowOf(c)); });
const NOT_LISTED = -1;
const LIST_MESSAGES = new Map([[0x180, "add"], [0x181, "insert"], [0x182, "delete"], [0x184, "reset"], [0x186, "select"], [0x188, "selected"], [0x189, "text"], [0x18a, "length"], [0x18b, "count"], [0x199, "data"], [0x19a, "keep"], [0x143, "add"], [0x14a, "insert"], [0x144, "delete"], [0x14b, "reset"], [0x14e, "select"], [0x147, "selected"], [0x148, "text"], [0x149, "length"], [0x146, "count"], [0x150, "data"], [0x151, "keep"]]);
const listMessage = (c, window, action, w, l) => {
  const list = window.entries ??= [], entry = list[w >>> 0];
  if (action === "add") return list.push({ text: l ? c.text(l) : "", data: 0 }) - 1;
  if (action === "insert") { const at = (w >>> 0) > list.length ? list.length : w >>> 0; list.splice(at, 0, { text: l ? c.text(l) : "", data: 0 }); return at; }
  if (action === "count") return list.length;
  if (action === "selected") return window.selected ?? NOT_LISTED;
  if (action === "reset") { window.entries = []; window.selected = undefined; return 0; }
  if (action === "select" && !entry) { window.selected = undefined; return NOT_LISTED; }
  if (!entry) return NOT_LISTED;
  if (action === "delete") { list.splice(w >>> 0, 1); window.selected = undefined; return list.length; }
  if (action === "select") { window.selected = w >>> 0; return w >>> 0; }
  if (action === "text") c.m.putString(l, entry.text, c.wide);
  if (action === "keep") { entry.data = l; return 0; }
  return action === "data" ? entry.data : entry.text.length;
};
const CALLBACK_TEXT = 0xffffffff, HAS_TEXT = 1, HAS_LIST_DATA = 4, HAS_TAB_DATA = 8;
const partText = (c, at, wide) => { const text = c.m.ptr(at); return text && text !== -1 && text !== CALLBACK_TEXT ? c.text(text, wide) : ""; };
const givePart = (c, at, length, text, wide) => { const room = c.m.u32(length); if (c.m.ptr(at) && room) c.m.putString(c.m.ptr(at), text.slice(0, room - 1), wide); };
const tabMessage = (c, window, message, w, l) => {
  const list = window.tabs ??= [], big = c.m.word === 8, text = l + (big ? 16 : 12), data = l + (big ? 32 : 24), wide = message >= 0x133c, item = list[w >>> 0];
  const learn = (tab) => { const mask = c.m.u32(l); if (mask & HAS_TEXT) tab.text = partText(c, text, wide); if (mask & HAS_TAB_DATA) tab.data = c.m.ptr(data); return tab; };
  switch (message) {
    case 0x1304: return list.length;
    case 0x1305: case 0x133c: if (!item) return 0; if (c.m.u32(l) & HAS_TEXT) givePart(c, text, text + c.m.word, item.text, wide); if (c.m.u32(l) & HAS_TAB_DATA) c.m.putPtr(data, item.data); return 1;
    case 0x1306: case 0x133d: if (!item) return 0; learn(item); return 1;
    case 0x1307: case 0x133e: { const at = Math.min(w >>> 0, list.length); list.splice(at, 0, learn({ text: "", data: 0 })); window.tab ??= 0; return at; }
    case 0x1308: if (!item) return 0; list.splice(w >>> 0, 1); if (!list.length) window.tab = undefined; return 1;
    case 0x1309: window.tabs = []; window.tab = undefined; return 1;
    case 0x130a: if (!item) return 0; [w * 80, 0, w * 80 + 80, 21].forEach((value, i) => c.m.put32(l + i * 4, value)); return 1;
    case 0x130b: return window.tab ?? NOT_LISTED;
    case 0x130c: { const before = window.tab ?? NOT_LISTED; if (item) window.tab = w >>> 0; return before; }
  }
  return 0;
};
const rowMessage = (c, window, message, w, l) => {
  const rows = window.rows ??= [], big = c.m.word === 8, text = l + (big ? 24 : 20), data = l + (big ? 40 : 32), wide = message >= 0x104b;
  const learn = (row, column) => { const mask = c.m.u32(l); if (mask & HAS_TEXT) row.cells[column] = partText(c, text, wide); if (mask & HAS_LIST_DATA && !column) row.data = c.m.ptr(data); return row; };
  switch (message) {
    case 0x1004: return rows.length;
    case 0x1005: case 0x104b: { const row = rows[c.m.u32(l + 4)]; if (!row) return 0; if (c.m.u32(l) & HAS_TEXT) givePart(c, text, text + c.m.word, row.cells[c.m.u32(l + 8)] ?? "", wide); if (c.m.u32(l) & HAS_LIST_DATA) c.m.putPtr(data, row.data); return 1; }
    case 0x1006: case 0x104c: { const row = rows[c.m.u32(l + 4)]; if (!row) return 0; learn(row, c.m.u32(l + 8)); return 1; }
    case 0x1007: case 0x104d: { const at = Math.min(c.m.u32(l + 4), rows.length); rows.splice(at, 0, learn({ cells: [], data: 0 }, 0)); return at; }
    case 0x1008: return rows.splice(w >>> 0, 1).length;
    case 0x1009: window.rows = []; return 1;
    case 0x102d: case 0x1073: { const cell = rows[w >>> 0]?.cells[c.m.u32(l + 8)] ?? "", room = c.m.u32(text + c.m.word); givePart(c, text, text + c.m.word, cell, wide); return Math.min(cell.length, Math.max(0, room - 1)); }
    case 0x102e: case 0x1074: { const row = rows[w >>> 0]; if (!row) return 0; row.cells[c.m.u32(l + 8)] = partText(c, text, wide); return 1; }
    case 0x101b: case 0x1061: window.columns = (window.columns ?? 0) + 1; return Math.min(w >>> 0, window.columns - 1);
    case 0x101f: {
      if (window.header) return window.header.handle;
      window.header = makeWindow(c, { parent: window.handle, style: CHILD_STYLE | 0x10000000, sort: "SysHeader32", owner: window });
      return window.header.handle;
    }
    case 0x101a: case 0x1060: case 0x101c: case 0x101e: case 0x102f: return 1;
  }
  return 0;
};
const branchMessage = (window, message, l) => {
  const known = window.branches ??= new Set();
  if (message === 0x1100 || message === 0x1132) { const branch = 0x100 + (window.grown = (window.grown ?? 0) + 1) * 16; known.add(branch); return branch; }
  if (message === 0x1101) { if (!l || l === -65536 || l === 0xffff0000) known.clear(); else known.delete(l); return 1; }
  return message === 0x1105 ? known.size : 0;
};
const headerMessage = (window, message, w) => {
  const { owner } = window, count = owner ? owner.columns ?? 0 : window.sections ?? 0, change = (next) => { if (owner) owner.columns = next; else window.sections = next; };
  if (message === 0x1200) return count;
  if (message === 0x1201 || message === 0x120a) { change(count + 1); return Math.min(w >>> 0, count); }
  if (message === 0x1202) { if (w >>> 0 >= count) return 0; change(count - 1); return 1; }
  return [0x1203, 0x1204, 0x120b, 0x120c].includes(message) ? Number(w >>> 0 < count) : 0;
};
const control = (c, window, message, w, l) => {
  if (!window) return 0;
  if (message >= 0x1200 && message < 0x1240) return headerMessage(window, message, w);
  if (message === 0x0c) { window.title = l ? c.text(l) : ""; return 1; }
  if (message === 0x0d) { const text = window.title.slice(0, Math.max(0, w - 1)); if (l && w) c.m.putString(l, text, c.wide); return text.length; }
  if (message === 0x0e) return window.title.length;
  if (message === 0xf0) return window.checked ?? 0;
  if (message === 0xf1) { window.checked = w; return 0; }
  if (message >= 0x1300 && message < 0x1340) return tabMessage(c, window, message, w, l);
  if (message >= 0x1000 && message < 0x1080) return rowMessage(c, window, message, w, l);
  if (message >= 0x1100 && message < 0x1140) return branchMessage(window, message, l);
  const action = LIST_MESSAGES.get(message);
  return action ? listMessage(c, window, action, w, l) : 0;
};
const fallback = function* (c, window, message, w, l) {
  if (window?.dialogProc && window.proc !== window.dialogProc) {
    const answer = yield { target: window.dialogProc, args: [window.handle, message, w, l] };
    if (answer) return message === 0x110 ? answer : window.longs.get(0) || answer;
  }
  if (message === 0x81) return 1;
  if (message === 0x10) { yield* destroy(c, window); return 0; }
  return control(c, window, message, w, l);
};
add(U, "DefWindowProc* DefDlgProc*", 4, function* (c) { return yield* fallback(c, windowOf(c), c.d(1), c.n(2), c.n(3)); });
add(U, "DefFrameProc*", 5, () => 0);
const runSubclass = function* (c, window, index, message, w, l) {
  const { subclasses = [], original } = window, entry = subclasses[index];
  if (!entry) return original && !c.m.isStub(original) ? yield { target: original, args: [window.handle, message, w, l] } : yield* fallback(c, window, message, w, l);
  const running = (c.thread.subclasses ??= []);
  running.push({ window, index });
  const answer = yield { target: entry.proc, args: [window.handle, message, w, l, entry.id, entry.data] };
  running.pop();
  return answer;
};
const X = "comctl32.dll", isEntry = (c) => (one) => one.proc === c.n(1) && one.id === c.n(2);
add(X, "RunSubclasses", 4, function* (c) { const window = windowOf(c); return window ? yield* runSubclass(c, window, (window.subclasses?.length ?? 0) - 1, c.d(1), c.n(2), c.n(3)) : 0; });
add(X, "SetWindowSubclass", 4, (c) => {
  const window = windowOf(c), runner = c.m.address("RunSubclasses");
  if (!window || !c.n(1)) return 0;
  const known = window.subclasses?.find(isEntry(c));
  if (known) { known.data = c.n(3); return 1; }
  if (!window.subclasses?.length) { window.original = window.proc; window.subclasses = []; window.proc = runner; }
  window.subclasses.push({ proc: c.n(1), id: c.n(2), data: c.n(3) });
  return 1;
});
add(X, "GetWindowSubclass", 4, (c) => { const found = windowOf(c)?.subclasses?.find(isEntry(c)); if (c.n(3)) c.m.putPtr(c.n(3), found?.data ?? 0); return found ? 1 : 0; });
add(X, "RemoveWindowSubclass", 3, (c) => {
  const window = windowOf(c), at = window?.subclasses?.findIndex(isEntry(c)) ?? -1;
  if (at < 0) return 0;
  window.subclasses.splice(at, 1);
  if (!window.subclasses.length && window.proc === c.m.address("RunSubclasses")) window.proc = window.original;
  return 1;
});
add(X, "DefSubclassProc", 4, function* (c) { const window = windowOf(c), now = c.thread.subclasses?.at(-1); return window ? yield* runSubclass(c, window, now?.window === window ? now.index - 1 : -1, c.d(1), c.n(2), c.n(3)) : 0; });
add(U, "CallWindowProc*", 5, function* (c) { const [target, ...values] = [0, 1, 2, 3, 4].map((i) => c.n(i)); if (target && target === c.m.address("RunSubclasses")) return yield { target, args: values }; if (!target || c.m.isStub(target)) return yield* fallback(c, windowOf(c, 1), c.d(2), c.n(3), c.n(4)); return yield { target, args: values }; });
const COPY_DATA = 0x4a, SET_TEXT = 0x0c;
const packed = (c, message, w, l) => {
  if (message === SET_TEXT) return { text: l ? c.text(l) : "" };
  if (message !== COPY_DATA || !l) return { w, l };
  const { word } = c.m;
  return { w, mark: c.m.ptr(l), data: c.data(c.m.ptr(l + word * 2), c.m.u32(l + word)) };
};
const sendAcross = function* (c, window, message, milliseconds) {
  if (window.proc === 0) return 0;
  const request = { window, message, ...packed(c, message, c.n(2), c.n(3)) };
  (window.thread.sent ??= []).push(request);
  yield { ready: () => request.over || isGone(window), milliseconds };
  return request.over ? request.answer : 0;
};
const answerSent = function* (c) {
  const { word } = c.m;
  while (c.thread.sent?.length) {
    const request = c.thread.sent.shift(), { window, message, data, text } = request;
    let { w = 0, l = 0 } = request;
    if (data) { l = c.m.alloc(word * 3 + data.length + 8); c.m.putPtr(l, request.mark); c.m.put32(l + word, data.length); c.m.putPtr(l + word * 2, l + word * 3); c.m.write(l + word * 3, data); }
    if (text !== undefined) { window.title = text; l = c.m.newString(text, true); }
    const outer = c.thread.answering;
    c.thread.answering = request;
    const answer = isGone(window) ? 0 : yield send(window, message, w, l);
    c.thread.answering = outer;
    if (!request.over) Object.assign(request, { answer, over: true });
  }
};
const sendMessage = function* (c, milliseconds = 60000) {
  const stranger = strangerOf(c);
  if (stranger) return yield* sendAcross(c, stranger, c.d(1), milliseconds);
  const window = windowOf(c), [, message, w, l] = [0, 1, 2, 3].map((i) => c.n(i));
  if (message === 0x0c && window) window.title = l ? c.text(l) : "";
  if (window && (message === 0x0d || message === 0x0e || !window.proc)) return control(c, window, message, w, l);
  if (!window) return 0;
  return yield send(window, message, w, l);
};
add(U, "SendMessage*", 4, (c) => sendMessage(c));
add(U, "ReplyMessage", 1, (c) => { const request = c.thread.answering; if (!request || request.over) return 0; Object.assign(request, { answer: c.n(0), over: true }); return 1; });
add(U, "InSendMessage", 0, (c) => (c.thread.answering ? 1 : 0));
add(U, "InSendMessageEx", 1, (c) => (c.thread.answering ? (c.thread.answering.over ? 9 : 1) : 0));
add(U, "SendNotifyMessage*", 4, function* (c) {
  const stranger = strangerOf(c);
  if (!stranger) return yield* sendMessage(c);
  (stranger.thread.sent ??= []).push({ window: stranger, message: c.d(1), ...packed(c, c.d(1), c.n(2), c.n(3)) });
  return 1;
});
add(U, "SendMessageTimeout*", 7, function* (c) { const out = c.n(6), value = yield* sendMessage(c, Math.max(1, c.d(5))); if (out) c.m.putPtr(out, value ?? 0); return 1; });
add(U, "SendDlgItemMessage*", 5, (c) => control(c, itemOf(c), c.d(2), c.n(3), c.n(4)));
add(U, "PostMessage*", 4, (c) => { const window = windowOf(c) ?? strangerOf(c); if (window) post(window, c.d(1), c.n(2), c.n(3)); else if (!c.n(0)) queueOf(c.thread).push([0, c.d(1), c.n(2), c.n(3)]); return 1; });
add(U, "PostThreadMessage*", 4, (c) => { const thread = c.m.threads[(c.d(0) - 0x1000) / 4]; if (!thread) return c.fail(1444); queueOf(thread).push([0, c.d(1), c.n(2), c.n(3)]); return 1; });
add(U, "PostQuitMessage", 1, (c) => { c.thread.quit = c.d(0) + 1; return 0; });
const timers = (m) => (m.state.timers ??= []);
const setTimer = (c) => { const every = Math.max(10, c.d(2)), id = c.n(1) || 0x7000 + timers(c.m).length, old = timers(c.m).find((t) => t.id === id && t.window === c.n(0)), timer = { id, window: c.n(0), every, due: c.m.now() + every, proc: c.n(3), thread: c.thread, fired: 0 }; if (old) Object.assign(old, timer, { fired: old.fired }); else timers(c.m).push(timer); return id; };
add(U, "SetTimer", 4, setTimer);
add(U, "SetCoalescableTimer", 5, setTimer);
add(U, "KillTimer", 2, (c) => { c.m.state.timers = timers(c.m).filter((t) => !(t.id === c.n(1) && t.window === c.n(0))); return 1; });
const dueTimer = (c) => timers(c.m).filter((t) => t.thread === c.thread && t.fired < TIMER_LIMIT).reduce((best, t) => (!best || t.due < best.due ? t : best), null);
const take = (c) => {
  const queued = queueOf(c.thread).shift();
  if (queued) return queued;
  const timer = dueTimer(c);
  if (!timer || timer.due > c.m.now()) return null;
  timer.due = c.m.now() + timer.every;
  timer.fired++;
  return [timer.window, 0x113, timer.id, timer.proc];
};
const giveMessage = (c, to, [window, message, w, l]) => {
  const { word } = c.m;
  c.m.write(to, new Uint8Array(word === 8 ? 48 : 28));
  c.m.putPtr(to, window); c.m.put32(to + word, message); c.m.putPtr(to + word * 2, w); c.m.putPtr(to + word * 3, l); c.m.put32(to + word * 4, c.m.now());
  return 1;
};
const waitingHook = (c) => c.m.state.hooks?.find((h) => h.thread === c.thread && h.typed < KEYS.length);
function* typeKeys(c) {
  const hook = waitingHook(c);
  if (!hook) return;
  const key = KEYS.charCodeAt(hook.typed++), at = c.m.alloc(64);
  if (hook.id === 3) {
    for (const [message, w] of [[0x100, key], [0x102, letter(key).charCodeAt(0) || key], [0x101, key]]) { giveMessage(c, at, [0x10010, message, w, 1]); yield { target: hook.proc, args: [0, 1, at] }; }
  } else for (const [message, flags] of [[0x100, 0], [0x101, 0x80]]) {
    [key, 30 + hook.typed, flags, Math.floor(c.m.now())].forEach((value, i) => c.m.put32(at + i * 4, value));
    yield { target: hook.proc, args: hook.id === 13 ? [0, message, at] : [0, key, flags ? 0xc0000001 : 1] };
  }
  c.m.passTime(120);
}
add(U, "GetMessage*", 4, function* (c) {
  const to = c.n(0), { thread } = c;
  for (;;) {
    yield* answerSent(c);
    const message = take(c);
    if (message) return giveMessage(c, to, message);
    if (thread.quit) { giveMessage(c, to, [0, 0x12, thread.quit - 1, 0]); return 0; }
    if (waitingHook(c)) { yield* typeKeys(c); continue; }
    const pointer = c.m.state.rawInput && !thread.rawKeys;
    if (pointer) { thread.rawKeys = true; for (let i = 0; i < KEYS.length; i++) queueOf(thread).push([c.m.state.rawInput, 0xff, 0, 0x9800 + i]); continue; }
    const timer = dueTimer(c);
    yield { ready: () => hasMessages(thread), milliseconds: timer ? Math.max(0, timer.due - c.m.now()) : INVALID_FILE };
  }
});
add(U, "PeekMessage*", 5, function* (c) {
  const to = c.n(0), keep = !(c.d(4) & 1), { thread } = c;
  yield* answerSent(c);
  if (!queueOf(thread).length) yield* typeKeys(c);
  const message = take(c);
  if (message) { if (keep) queueOf(thread).unshift(message); return giveMessage(c, to, message); }
  if (thread.quit) { giveMessage(c, to, [0, 0x12, thread.quit - 1, 0]); if (!keep) thread.quit = 0; return 1; }
  thread.peeks = (thread.peeks ?? 0) + 1;
  c.m.passTime(thread.peeks > 200 ? 15 : 0.1);
  return 0;
});
add(U, "WaitMessage", 0, (c) => { const timer = dueTimer(c), { thread } = c; c.wait(() => hasMessages(thread), timer ? Math.max(0, timer.due - c.m.now()) : INVALID_FILE, () => 1); });
const messageWait = (time) => (c) => {
  const objects = Array.from({ length: Math.min(c.d(0), 63) }, (_, i) => handleObject(c, c.m.ptr(c.n(1) + i * c.m.word))), { thread } = c, timer = dueTimer(c);
  if (hasMessages(thread) || (timer && timer.due <= c.m.now())) return objects.length;
  const left = c.d(time), due = timer ? timer.due - c.m.now() : Infinity;
  return waitFor(c, [...objects, { kind: "messages", any: () => hasMessages(thread) || (timer && timer.due <= c.m.now()) }], false, due < left ? due : left);
};
add(U, "MsgWaitForMultipleObjects", 5, messageWait(3));
add(U, "MsgWaitForMultipleObjectsEx", 5, messageWait(2));
add(U, "GetQueueStatus", 1, (c) => (hasMessages(c.thread) ? 0x00480048 : 0));
add(U, "GetInputState", 0, () => 0);
add(U, "DispatchMessage*", 1, function* (c) {
  const at = c.n(0), { word } = c.m, [handle, w, l] = [0, 2, 3].map((i) => c.m.ptr(at + i * word)), message = c.m.u32(at + word), window = windows(c.m).get(handle);
  if (message === 0x113 && l) { yield { target: l, args: [handle, message, w, Math.floor(c.m.now())] }; return 0; }
  if (!window?.proc) return 0;
  return yield send(window, message, w, l);
});
const STYLE = -16, IDENTITY = -12, INSTANCE = -6;
const LONGS = { [-4]: "proc" };
const ownProc = (c, window) => (!window ? 0 : window.proc && window.proc !== window.dialogProc ? window.proc : c.m.address(`Def${window.dialogProc ? "Dlg" : "Window"}Proc${c.wide === false ? "A" : "W"}`));
const isDialogPart = (c, window, index) => window?.dialogProc && index === c.m.word;
const getLong = (c) => { const window = windowOf(c), index = signed(c.d(1)); return isDialogPart(c, window, index) ? window.dialogProc : LONGS[index] ? ownProc(c, window) : index === STYLE ? (window ? ((Number(window.style ?? 0) & ~VISIBLE) | (isShown(window) ? VISIBLE : 0)) >>> 0 : VISIBLE) : index === IDENTITY && window && !window.longs.has(index) ? Math.max(0, Number(window.menu ?? 0)) : index === INSTANCE && window && !window.longs.has(index) ? c.m.base : window?.longs.get(index) ?? 0; };
const setLong = (c) => { const window = windowOf(c), index = signed(c.d(1)), old = getLong(c); if (isDialogPart(c, window, index)) { if (window.proc === window.dialogProc) window.proc = c.n(2); window.dialogProc = c.n(2); } else if (LONGS[index] && window) window.proc = window.dialogProc && c.n(2) === c.m.address(`DefDlgProc${c.wide === false ? "A" : "W"}`) ? window.dialogProc : c.n(2); else if (index === STYLE && window) { window.style = c.d(2); window.hidden = !(c.d(2) & VISIBLE); } else window?.longs.set(index, c.n(2)); return old; };
add(U, "GetWindowLong* GetWindowLongPtr* GetClassLong* GetClassLongPtr*", 2, getLong);
add(U, "SetWindowLong* SetWindowLongPtr* SetClassLong* SetClassLongPtr*", 3, setLong);
const childrenOf = (c, parent) => [...windows(c.m).values()].filter((one) => !isGone(one) && (one.parent || 0) === parent && one.parent !== -3);
const isBelow = (c, window, top) => { for (let up = window; up?.parent; up = windows(c.m).get(up.parent)) if (up.parent === top) return true; return false; };
const CHILD_STYLE = 0x40000000, NEXT = 2, PREVIOUS = 3, OWNER = 4, FIRST_CHILD = 5;
const isChildWindow = (window) => (Number(window?.style ?? 0) & CHILD_STYLE) !== 0;
add(U, "GetParent", 1, (c) => Math.max(0, Number(windowOf(c)?.parent ?? 0)));
add(U, "GetTopWindow", 1, (c) => childrenOf(c, c.n(0) === DESKTOP ? 0 : c.n(0))[0]?.handle ?? 0);
add(U, "GetAncestor", 2, (c) => {
  let window = windowOf(c);
  if (!window) return 0;
  if (c.d(1) === 1) return isChildWindow(window) ? window.parent : DESKTOP;
  for (let up = windows(c.m).get(window.parent); up && (c.d(1) === 3 || isChildWindow(window)); up = windows(c.m).get(up.parent)) window = up;
  return window.handle;
});
add(U, "GetWindow", 2, (c) => {
  const window = windowOf(c), wanted = c.d(1);
  if (!window) return 0;
  if (wanted === OWNER) return isChildWindow(window) ? 0 : Math.max(0, Number(window.parent ?? 0));
  if (wanted === FIRST_CHILD) return childrenOf(c, window.handle)[0]?.handle ?? 0;
  const list = childrenOf(c, window.parent || 0), at = list.indexOf(window);
  return (wanted === 0 ? list[0] : wanted === 1 ? list.at(-1) : wanted === NEXT ? list[at + 1] : wanted === PREVIOUS ? list[at - 1] : null)?.handle ?? 0;
});
add(U, "SetParent", 2, (c) => { const window = windowOf(c), old = window?.parent; if (window) window.parent = c.n(1); return old || DESKTOP; });
add(U, "IsChild", 2, (c) => (isBelow(c, windowOf(c, 1), c.n(0)) ? 1 : 0));
const titleOf = (c) => windowOf(c)?.title ?? (c.n(0) === FRONT ? "My Bank - Sign in - Google Chrome" : "");
add(U, "GetWindowText* InternalGetWindowText", 3, (c) => { if (c.n(0) === FRONT) c.pc.log("info", "Read which window you are using"); const text = titleOf(c).slice(0, Math.max(0, signed(c.d(2)) - 1)); if (c.n(1)) c.m.putString(c.n(1), text, c.wide); return text.length; });
add(U, "GetWindowTextLength*", 1, (c) => titleOf(c).length);
add(U, "SetWindowText*", 2, (c) => { const window = windowOf(c); if (window) window.title = c.n(1) ? c.s(1) : ""; return 1; });
add(U, "GetClassName*", 3, (c) => { const window = windowOf(c), text = (c.n(0) === FRONT ? "Chrome_WidgetWin_1" : c.n(0) === DESKTOP ? "#32769" : window?.modal || window?.isDialog ? "#32770" : window?.sort || "Window").slice(0, Math.max(0, signed(c.d(2)) - 1)); if (signed(c.d(2)) > 0) c.m.putString(c.n(1), text, c.wide); return text.length; });
add(U, "GetWindowThreadProcessId", 2, (c) => { if (c.n(1)) c.m.put32(c.n(1), windowOf(c) ? c.m.id : strangerOf(c)?.machine.id ?? 0xa00); return windowOf(c) ? 0x1000 : strangerOf(c) ? 0x1000 + strangerOf(c).thread.id * 4 : 0xa04; });
const giveRect = (c, at, ...values) => { values.forEach((v, i) => c.m.put32(at + i * 4, v)); return 1; };
add(U, "GetWindowRect", 2, (c) => (c.n(0) === DESKTOP ? giveRect(c, c.n(1), 0, 0, 1920, 1080) : giveRect(c, c.n(1), 100, 100, 900, 700)));
add(U, "GetClientRect", 2, (c) => (c.n(0) === DESKTOP ? giveRect(c, c.n(1), 0, 0, 1920, 1080) : giveRect(c, c.n(1), 0, 0, 784, 561)));
add(U, "AdjustWindowRect", 3, () => 1);
add(U, "AdjustWindowRectEx", 4, () => 1);
add(U, "GetWindowPlacement", 2, (c) => { c.m.write(c.n(1) + 4, new Uint8Array(40)); return 1; });
add(U, "MonitorFromWindow MonitorFromRect", 2, () => 0x9900);
add(U, "MonitorFromPoint", 3, () => 0x9900);
add(U, "GetMonitorInfo*", 2, (c) => { giveRect(c, c.n(1) + 4, 0, 0, 1920, 1080); giveRect(c, c.n(1) + 20, 0, 0, 1920, 1040); c.m.put32(c.n(1) + 36, 1); return 1; });
add(U, "EnumDisplayDevices*", 4, () => 0);
add(U, "EnumDisplaySettings*", 3, () => 0);
add(U, "BeginPaint", 2, (c) => { c.m.write(c.n(1), new Uint8Array(c.m.is64 ? 72 : 64)); return 0x9400; });
add(U, "EndPaint", 2, () => 1);
add(U, "EnumWindows", 2, function* (c) { const [target, argument] = [c.n(0), c.n(1)]; c.pc.log("info", "Listed the open windows"); for (const handle of [FRONT, DESKTOP, ...windows(c.m).keys()]) if (!(yield { target, args: [handle, argument] })) return 0; return 1; });
add(U, "EnumDesktopWindows", 3, function* (c) { const [target, argument] = [c.n(1), c.n(2)]; yield { target, args: [FRONT, argument] }; return 1; });
add(U, "EnumChildWindows", 3, function* (c) { const [top, target, argument] = [0, 1, 2].map((i) => c.n(i)); for (const window of [...windows(c.m).values()]) if (isBelow(c, window, top) && !isGone(window) && !(yield { target, args: [window.handle, argument] })) break; return 1; });
add(U, "EnumThreadWindows", 3, function* (c) {
  const wanted = c.d(0), target = c.n(1), argument = c.n(2);
  if (!c.m.threads.some((t) => 0x1000 + t.id * 4 === wanted)) return 0;
  for (const handle of [...windows(c.m).keys()]) if (!(yield { target, args: [handle, argument] })) return 0;
  return 1;
});
add(U, "EnumDisplayMonitors", 4, function* (c) {
  const device = c.n(0), target = c.n(2), argument = c.n(3), area = c.m.alloc(16);
  giveRect(c, area, 0, 0, 1920, 1080);
  return (yield { target, args: [0x9900, device, area, argument] }) ? 1 : 0;
});
add(U, "FindWindow*", 2, (c) => { for (const i of [0, 1]) if (c.n(i) >= 0x10000) c.pc.note(c.s(i)); return 0; });
add(U, "FindWindowEx*", 4, (c) => { for (const i of [2, 3]) if (c.n(i) >= 0x10000) c.pc.note(c.s(i)); return 0; });
add(U, "WindowFromPoint", 1, () => FRONT);
const itemOf = (c) => {
  const window = windowOf(c), id = c.d(1);
  if (window?.dialogProc && !window.described && !window.items.has(id)) window.items.set(id, makeWindow(c, { parent: window.handle, menu: id }));
  return window?.items.get(id);
};
add(U, "GetDlgItem", 2, (c) => itemOf(c)?.handle ?? c.fail(1421));
add(U, "GetDlgCtrlID", 1, (c) => Number(windowOf(c)?.menu ?? 0) | 0);
add(U, "SetDlgItemText*", 3, (c) => { const item = itemOf(c); if (item) item.title = c.n(2) ? c.s(2) : ""; return 1; });
add(U, "ShowWindow ShowWindowAsync", 2, (c) => { const window = windowOf(c); if (!window) return 1; const was = isShown(window); window.hidden = c.d(1) === 0; return was ? 1 : 0; });
add(U, "SetWindowPos", 7, (c) => { const window = windowOf(c), flags = c.d(6); if (window && flags & (SHOW_FLAG | HIDE_FLAG)) window.hidden = Boolean(flags & HIDE_FLAG); return 1; });
add(U, "IsWindow", 1, (c) => (windowOf(c) || strangerOf(c) || c.n(0) === FRONT || c.n(0) === DESKTOP ? 1 : 0));
add(U, "IsWindowVisible", 1, (c) => { const window = windowOf(c); return window ? Number(isOnScreen(c.m, window)) : strangerOf(c) || c.n(0) === FRONT || c.n(0) === DESKTOP ? 1 : 0; });
add(U, "EnableWindow", 2, (c) => { const window = windowOf(c), was = window?.off; if (window) window.off = !c.d(1); return was ? 1 : 0; });
add(U, "IsWindowEnabled", 1, (c) => (windowOf(c)?.off ? 0 : 1));
const propertyOf = (c) => { const name = c.n(1); if (name >= 0x10000) return c.s(1).toLowerCase(); return [...atoms(c)].find(([, atom]) => atom === name)?.[0] ?? name; };
add(U, "SetProp*", 3, (c) => { const window = windowOf(c); if (!window) return 0; (window.kept ??= new Map()).set(propertyOf(c), c.n(2)); return 1; });
add(U, "GetProp*", 2, (c) => windowOf(c)?.kept?.get(propertyOf(c)) ?? 0);
add(U, "RemoveProp*", 2, (c) => { const kept = windowOf(c)?.kept, name = propertyOf(c), value = kept?.get(name) ?? 0; kept?.delete(name); return value; });
const SORTS = { 0x80: "button", 0x81: "edit", 0x82: "static", 0x83: "listbox", 0x84: "scrollbar", 0x85: "combobox" }, MOST_ITEMS = 200;
const readTemplate = (c, at) => {
  const { m } = c, extended = m.u16(at + 2) === 0xffff, style = m.u32(at + (extended ? 12 : 0));
  let place = at + (extended ? 16 : 8);
  const word = () => { const value = m.u16(place); place += 2; return value; };
  const name = () => { const first = word(); if (first === 0xffff) return word(); let text = ""; for (let unit = first; unit; unit = word()) text += String.fromCharCode(unit); return text; };
  const count = word();
  place += 8;
  name(); name();
  const title = name(), items = [];
  if (style & 0x40) { place += extended ? 6 : 2; name(); }
  for (let i = 0; i < Math.min(count, MOST_ITEMS); i++) {
    place = Math.ceil(place / 4) * 4;
    const own = m.u32(place + (extended ? 8 : 0));
    place += (extended ? 12 : 8) + 8;
    const id = extended ? m.u32(place) : m.u16(place);
    place += extended ? 4 : 2;
    const kind = name(), text = name();
    items.push({ style: own, menu: id, sort: SORTS[kind] ?? String(kind), title: typeof text === "string" ? text : "" });
    const more = word();
    place += more;
  }
  return { title, items };
};
const templateOf = (c) => {
  if (/Indirect/.test(c.name)) return c.n(1);
  const image = c.n(0) ? c.m.imageAt(c.n(0)) : c.m.image, name = c.n(1), at = image && resources(c.m, 5, name < 0x10000 ? name : c.s(1), image);
  return at ? image.base + c.m.u32(at) : 0;
};
const fillDialog = (c, window, template) => {
  if (!template) return;
  const { title, items } = readTemplate(c, template);
  window.described = true;
  window.title = typeof title === "string" ? title : "";
  for (const item of items) window.items.set(item.menu, makeWindow(c, { ...item, parent: window.handle }));
};
const BUTTON = /button|btn/i, FORWARD = /^(?:next|install|ok|okay|yes|run|start|continue|i agree|agree|accept|finish|extract|unzip|unpack|launch|open|activate|inject|load|generate|log ?in|sign ?in|submit|update|play|done)\b/i;
const BACKWARD = /cancel|close|exit|quit|abort|\bno\b|back|browse|about|help|decline|disagree|don't|not accept|options|settings|details|uninstall|remove|\.\.\./i, AGREE = /^i (?:accept|agree)/i;
const MOST_PRESSES = 12, MOST_REPEATS = 3;
const plainTitle = (window) => window.title.replace(/&/g, "").replace(/[<>\s]+$/g, "").trim();
const buttonsFor = (m, belongs) => {
  const list = [...windows(m).values()].filter((w) => w.parent && BUTTON.test(w.sort ?? "") && !w.hidden && !w.off && !isGone(w) && isOnScreen(m, { ...w, hidden: false }) && belongs(w));
  const rank = (w) => {
    const kind = Number(w.style ?? 0) & 15, title = plainTitle(w);
    if ([2, 3, 4, 9].includes(kind) || /radio|check/i.test(w.sort)) return AGREE.test(title) && !/not/i.test(title) && !w.checked ? 0 : Infinity;
    if (kind === 7 || !title && kind !== 1) return Infinity;
    if (FORWARD.test(title) && !BACKWARD.test(title)) return 1;
    return BACKWARD.test(title) ? Infinity : kind === 1 ? 2 : 3;
  };
  const times = (w) => w.pressedAs?.get(w.title) ?? 0;
  return list.map((w) => [rank(w), w]).filter(([place, w]) => place < Infinity && times(w) < (place > 1 ? 1 : MOST_REPEATS)).sort((a, b) => a[0] - b[0]).map(([, w]) => w);
};
const markPressed = (m, window) => {
  m.state.presses = (m.state.presses ?? 0) + 1;
  (window.pressedAs ??= new Map()).set(window.title, (window.pressedAs.get(window.title) ?? 0) + 1);
  if (/radio|check/i.test(window.sort) || [2, 3, 4, 9].includes(Number(window.style ?? 0) & 15)) window.checked = 1;
};
const useWindows = (m) => {
  if ((m.state.presses ?? 0) >= MOST_PRESSES) return false;
  const button = buttonsFor(m, (w) => windows(m).get(w.parent)?.proc && !windows(m).get(w.parent).modal)[0];
  if (!button) return false;
  markPressed(m, button);
  post(windows(m).get(button.parent), 0x111, Number(button.menu ?? 0) & 0xffff, button.handle);
  return true;
};
const othersRest = (c) => {
  const soon = c.m.now() + 1000;
  return c.m.threads.every((t) => t === c.thread || t.done || t.suspended || (t.waiting && t.waiting.until > soon && !t.waiting.ready())) && !c.m.family?.machines.some((other) => other !== c.m && !other.ended && other.soonest() < 1000);
};
add(U, "SetDlgItemInt", 4, () => 1);
add(U, "GetDlgItemText*", 4, (c) => { const text = (itemOf(c)?.title ?? "").slice(0, Math.max(0, signed(c.d(3)) - 1)); if (signed(c.d(3)) > 0) c.m.putString(c.n(2), text, c.wide); return text.length; });
add(U, "GetDlgItemInt", 4, (c) => { if (c.n(2)) c.m.put32(c.n(2), 0); return 0; });
add(U, "CheckDlgButton", 3, (c) => { const item = itemOf(c); if (item) item.checked = c.d(2); return 1; });
add(U, "CheckRadioButton", 4, () => 1);
add(U, "IsDlgButtonChecked", 2, (c) => itemOf(c)?.checked ?? 0);
add(U, "EndDialog", 2, (c) => { const window = windowOf(c); if (window) window.answer = c.n(1); return 1; });
const REST = 20000, MOST_ROUNDS = 400;
const dialog = function* (c, proc, parameter, template) {
  const window = makeWindow(c, { proc, dialogProc: proc, title: "", modal: true }), pump = () => { const list = queueOf(c.thread), own = list.filter((m) => m[0] === window.handle); c.thread.queue = list.filter((m) => m[0] !== window.handle); return own; };
  const over = () => window.answer !== undefined;
  fillDialog(c, window, template);
  c.pc.log("window", "Opened a window", window.title);
  if (!(yield* announceDialog(c, window))) return -1;
  yield send(window, 0x110, 0, parameter);
  for (let round = 0; round < MOST_ROUNDS && !over(); round++) {
    yield* answerSent(c);
    if (over()) break;
    const waiting = pump(), timer = timers(c.m).find((t) => t.window === window.handle && t.fired < 20);
    for (const [, message, w, l] of waiting) if (!over()) yield send(window, message, w, l);
    if (over()) break;
    if (timer) { timer.fired++; c.m.passTime(timer.every); if (timer.proc) yield { target: timer.proc, args: [window.handle, 0x113, timer.id, 0] }; else yield send(window, 0x113, timer.id, 0); continue; }
    if (waiting.length) continue;
    if (!othersRest(c)) { yield { ready: () => hasMessages(c.thread) || othersRest(c), milliseconds: REST }; if (hasMessages(c.thread)) continue; }
    const button = (c.m.state.presses ?? 0) < MOST_PRESSES && buttonsFor(c.m, (w) => { for (let up = w; up; up = windows(c.m).get(up.parent)) if (up === window) return true; return false; })[0];
    if (button) { markPressed(c.m, button); yield send(windows(c.m).get(button.parent), 0x111, Number(button.menu ?? 0) & 0xffff, button.handle); continue; }
    const press = [[0x111, 1], [0x111, 6], [0x111, 2], [0x10, 0]][window.presses = (window.presses ?? -1) + 1];
    if (!press) break;
    yield send(window, press[0], press[1], 0);
  }
  windows(c.m).delete(window.handle);
  return window.answer ?? 2;
};
add(U, "DialogBoxParam* DialogBoxIndirectParam*", 5, function* (c) { return yield* dialog(c, c.n(3), c.n(4), templateOf(c)); });
const plainDialog = function* (c) { const [proc, parameter] = [c.n(3), c.n(4)], window = makeWindow(c, { proc, dialogProc: proc, parent: c.n(2), isDialog: true }); fillDialog(c, window, templateOf(c)); if (!(yield* announceDialog(c, window))) return 0; yield send(window, 0x110, 0, parameter); return window.handle; };
add(U, "CreateDialogParam* CreateDialogIndirectParam*", 5, plainDialog);
const PRESS = { 0: 1, 1: 1, 2: 5, 3: 6, 4: 6, 5: 2, 6: 2 };
const message = (c) => { c.pc.log("window", "Showed a message", `${c.n(2) ? c.s(2) : ""}: ${c.n(1) ? c.s(1) : ""}`); return PRESS[c.d(3) & 15] ?? 1; };
add(U, "MessageBox*", 4, message);
add(U, "MessageBoxEx*", 5, message);
add(U, "MessageBoxTimeout*", 6, message);
add(U, "MessageBoxIndirect*", 1, (c) => { const { word } = c.m; c.pc.log("window", "Showed a message", c.text(c.m.ptr(c.n(0) + word * 3))); return 1; });
add("comctl32.dll", "TaskDialog", 8, (c) => { c.pc.log("window", "Showed a message", [2, 3, 4].map((i) => (c.n(i) >= 0x10000 ? c.s(i, true) : "")).join(" ")); if (c.n(7)) c.m.put32(c.n(7), 1); return 0; });
add("comctl32.dll", "TaskDialogIndirect", 4, (c) => { c.pc.log("window", "Showed a message", ""); if (c.n(1)) c.m.put32(c.n(1), 1); for (const i of [2, 3]) if (c.n(i)) c.m.put32(c.n(i), 0); return 0; });
returns("comctl32.dll", 1, [["InitCommonControls", 0], ["InitCommonControlsEx", 1], ["ImageList_Destroy", 1]]);
add("comctl32.dll", "ImageList_Create", 5, () => 0x9600);
returns("comctl32.dll", 0, [["ImageList_Add", 3], ["ImageList_ReplaceIcon", 3]]);

const CREATION_HOOK = 5;
add(U, "SetWindowsHookEx*", 4, (c) => {
  const id = signed(c.d(0)), everyone = !c.d(3), hook = { id, proc: c.n(1), thread: c.thread, typed: 0 };
  if (!hook.proc) return 0;
  if ([2, 13].includes(id) && everyone) c.pc.log("spy", "Started watching every key you press", "", 2);
  if ([2, 3, 13].includes(id) && everyone) (c.m.state.hooks ??= []).push(hook);
  if (id !== CREATION_HOOK) return 0x9100;
  const { thread } = c;
  (thread.creationHooks ??= []).push(hook);
  return c.m.open({ kind: "hook", drop: () => { thread.creationHooks = thread.creationHooks.filter((one) => one !== hook); } });
});
add(U, "UnhookWindowsHookEx", 1, (c) => { const hook = handleOf(c); if (hook?.drop) { hook.drop(); c.m.handles.delete(c.n(0)); } return 1; });
add(U, "SetWinEventHook", 7, () => 0x9110);
add(U, "RegisterRawInputDevices", 3, (c) => { const { word } = c.m; for (let i = 0; i < Math.min(c.d(1), 8); i++) { const at = c.n(0) + i * (8 + word); if (c.m.u16(at + 2) === 6 && c.m.u32(at + 4) & 0x100) { c.pc.log("spy", "Started watching every key you press", "", 2); c.m.state.rawInput = c.m.ptr(at + 8); } } return 1; });
add(U, "GetRawInputData", 5, (c) => {
  const { word } = c.m, head = word === 8 ? 24 : 16, size = head + 24, index = c.n(0) - 0x9800, room = c.m.u32(c.n(3));
  if (!c.n(2)) { c.m.put32(c.n(3), size); return 0; }
  if (room < size || !KEYS[index]) return INVALID;
  c.m.write(c.n(2), new Uint8Array(size)); c.m.put32(c.n(2), 1); c.m.put32(c.n(2) + 4, size);
  c.m.put16(c.n(2) + head + 6, KEYS.charCodeAt(index)); c.m.put32(c.n(2) + head + 8, 0x100);
  return size;
});
add(U, "GetAsyncKeyState GetKeyState", 1, (c) => {
  const watch = (c.m.state.keys2 ??= { asked: new Set(), calls: 0, at: 0, quiet: 0 }), key = c.d(0) & 255;
  if (c.name === "GetKeyState") return 0;
  watch.asked.add(key); watch.calls++;
  if (watch.asked.size < 26 || watch.calls < 60) return 0;
  c.pc.log("spy", "Kept checking which keys you press", "", 2);
  if (watch.quiet-- > 0 || KEYS.charCodeAt(watch.at) !== key) return 0;
  watch.at++; watch.quiet = watch.asked.size;
  return 0x8001;
});
add(U, "GetKeyboardState", 1, (c) => { c.m.write(c.n(0), new Uint8Array(256)); return 1; });
add(U, "MapVirtualKey*", 2, (c) => (c.d(1) === 2 ? c.d(0) & 255 : c.d(1) === 0 ? (c.d(0) & 63) + 1 : c.d(0)));
add(U, "MapVirtualKeyEx*", 3, (c) => (c.d(1) === 2 ? c.d(0) & 255 : c.d(1) === 0 ? (c.d(0) & 63) + 1 : c.d(0)));
const letter = (key) => ((key >= 48 && key <= 57) || key === 32 ? String.fromCharCode(key) : key >= 65 && key <= 90 ? String.fromCharCode(key + 32) : key === 13 ? "\r" : "");
const translate = (wide, to) => (c) => { const text = letter(c.d(0)); if (text) c.m.write(c.n(to), c.m.encode(text, wide, false)); return text.length; };
add(U, "ToUnicode", 6, translate(true, 3));
add(U, "ToUnicodeEx", 7, translate(true, 3));
add(U, "ToAscii", 5, translate(false, 3));
add(U, "ToAsciiEx", 6, translate(false, 3));
add(U, "GetKeyNameText*", 3, (c) => { const code = (c.d(0) >> 16) & 255, at = code - 31, text = KEYS[at] ?? "A"; c.m.putString(c.n(1), text, c.wide); return text.length; });
add(U, "VkKeyScan*", 1, (c) => c.d(0) & 255);
add(U, "GetLastInputInfo", 1, (c) => { c.m.put32(c.n(0) + 4, Math.max(0, c.m.now() - 700)); return 1; });
add(U, "GetCursorPos", 1, (c) => { const n = (c.m.state.mouse = (c.m.state.mouse ?? 0) + 1); c.m.asked.add("mouse"); c.m.put32(c.n(0), 600 + ((n * 37) % 700)); c.m.put32(c.n(0) + 4, 400 + ((n * 23) % 300)); return 1; });
add(U, "GetCursorInfo", 1, (c) => { c.m.put32(c.n(0) + 4, 1); return 1; });
add(U, "GetDoubleClickTime GetCaretBlinkTime", 0, () => 500);
add(U, "BlockInput", 1, (c) => { if (c.d(0)) c.pc.log("tamper", "Tried to block your mouse and keyboard", "", 2); return 1; });
const inject = (c) => { c.pc.log("process", "Pressed keys or moved the mouse by itself", "", 1); return c.name === "SendInput" ? c.d(0) : 0; };
add(U, "SendInput", 3, inject);
add(U, "keybd_event", 4, inject);
add(U, "mouse_event", 5, inject);
add(U, "ExitWindowsEx", 2, (c) => { c.pc.log("process", "Tried to switch off or restart the computer", "", 2); return 1; });
add(U, "LockWorkStation", 0, () => 1);
add(U, "SwapMouseButton", 1, () => 0);
add("advapi32.dll", "InitiateSystemShutdown*", 5, (c) => { c.pc.log("process", "Tried to switch off or restart the computer", "", 2); return 1; });
add("advapi32.dll", "InitiateSystemShutdownEx*", 6, (c) => { c.pc.log("process", "Tried to switch off or restart the computer", "", 2); return 1; });

const clipboard = (c) => (c.m.state.clipboard ??= { text: CLIPBOARD, order: 7 });
add(U, "GetClipboardData", 1, (c) => { const kind = c.d(0); if (![1, 13].includes(kind)) return 0; c.pc.log("spy", "Read what you copied", "", 1); return c.m.newString(clipboard(c).text, kind === 13); });
add(U, "EmptyClipboard", 0, () => 1);
add(U, "IsClipboardFormatAvailable", 1, (c) => ([1, 13].includes(c.d(0)) ? 1 : 0));
add(U, "EnumClipboardFormats", 1, (c) => (c.d(0) ? 0 : 13));
add(U, "CountClipboardFormats", 0, () => 2);
add(U, "GetClipboardSequenceNumber", 0, (c) => clipboard(c).order);
add(U, "GetClipboardOwner", 0, () => FRONT);
add(U, "SetClipboardViewer", 1, () => 0);
add(U, "SetClipboardData", 2, (c) => { const kind = c.d(0); if (c.n(1) && [1, 13].includes(kind)) { const text = c.m.string(c.n(1), kind === 13); c.pc.copied(text); clipboard(c).text = text; clipboard(c).order++; } return c.n(1); });
add(U, "GetSystemMetrics", 1, (c) => ({ 0: 1920, 1: 1080, 2: 17, 3: 17, 4: 23, 5: 1, 6: 1, 11: 32, 12: 32, 13: 32, 14: 32, 15: 20, 16: 1920, 17: 1040, 19: 1, 43: 3, 49: 16, 50: 16, 78: 1920, 79: 1080, 80: 1 }[c.d(0)] ?? 0));
add(U, "GetSystemMetricsForDpi", 2, () => 16);
add(U, "GetDpiForWindow", 1, () => 96);
add(U, "GetDpiForSystem", 0, () => 96);
add("shcore.dll", "GetDpiForMonitor", 4, (c) => { c.m.put32(c.n(2), 96); c.m.put32(c.n(3), 96); return 0; });
add("shcore.dll", "SetProcessDpiAwareness", 1, () => 0);
add("shcore.dll", "GetProcessDpiAwareness", 2, (c) => { c.m.put32(c.n(1), 1); return 0; });
add(U, "SystemParametersInfo*", 4, (c) => {
  if (c.d(0) === 20 && c.n(2)) c.pc.log("process", "Changed your desktop picture", c.s(2), 1);
  if (c.d(0) === 0x30) giveRect(c, c.n(2), 0, 0, 1920, 1040);
  if (c.d(0) === 0x29 && c.n(2)) c.m.write(c.n(2) + 4, new Uint8Array(Math.max(0, Math.min(c.d(1), 504) - 4)));
  return 1;
});
const cased = (upper) => (c) => { const change = (t) => (upper ? t.toUpperCase() : t.toLowerCase()), at = c.n(0); if (at < 0x10000) return change(String.fromCharCode(at)).charCodeAt(0); c.m.putString(at, change(c.s(0)), c.wide); return at; };
add(U, "CharUpper*", 1, cased(true));
add(U, "CharLower*", 1, cased(false));
const casedPart = (upper) => (c) => { const size = c.d(1), text = c.wide ? c.m.string(c.n(0), true, size) : latin(c.data(c.n(0), size)); c.m.write(c.n(0), c.wide ? c.m.encode(upper ? text.toUpperCase() : text.toLowerCase(), true, false) : bytesOf(upper ? text.toUpperCase() : text.toLowerCase())); return size; };
add(U, "CharUpperBuff*", 2, casedPart(true));
add(U, "CharLowerBuff*", 2, casedPart(false));
add(U, "CharNext*", 1, (c) => { const at = c.n(0), unit = c.wide ? c.m.u16(at) : c.m.u8(at); return unit ? at + (c.wide ? 2 : 1) : at; });
add(U, "CharPrev*", 2, (c) => Math.max(c.n(0), c.n(1) - (c.wide ? 2 : 1)));
add(U, "CharNextExA", 3, (c) => c.n(1) + 1);
add(U, "OemToChar* CharToOem*", 2, (c) => { const from = c.m.string(c.n(0), c.name === "CharToOemW"); c.m.putString(c.n(1), from, c.name === "OemToCharW"); return 1; });
const isKind = (mask) => (c) => (characterTypes(String.fromCharCode(c.d(0) & 65535))[0] & mask ? 1 : 0);
add(U, "IsCharAlpha*", 1, (c) => (/\p{L}/u.test(String.fromCharCode(c.d(0) & 65535)) ? 1 : 0));
add(U, "IsCharAlphaNumeric*", 1, (c) => (/[\p{L}\d]/u.test(String.fromCharCode(c.d(0) & 65535)) ? 1 : 0));
add(U, "IsCharUpper*", 1, isKind(1));
add(U, "IsCharLower*", 1, isKind(2));
add(U, "PtInRect", 3, () => 0);
add(U, "OpenInputDesktop", 3, () => 0x9910);
add(U, "OpenDesktop*", 4, () => 0x9910);
add(U, "CreateDesktop*", 6, (c) => { c.pc.log("spy", "Opened a second, invisible desktop", c.s(0), 3); return 0x9912; });
add(U, "GetThreadDesktop", 1, () => 0x9910);
add(U, "GetUserObjectInformation*", 5, (c) => { const text = c.m.encode("Default", c.wide); if (c.n(4)) c.m.put32(c.n(4), text.length); if (c.d(1) !== 2 || c.d(3) < text.length) return c.d(1) === 2 ? c.fail(122) : 1; c.m.write(c.n(2), text); return 1; });
add(U, "GetGUIThreadInfo", 2, () => 0);

const device = (c, screen) => c.m.open({ kind: "dc", screen });
add(U, "GetDC GetWindowDC", 1, (c) => device(c, !windowOf(c)));
add(U, "GetDCEx", 3, (c) => device(c, !windowOf(c)));
add(G, "CreateDC*", 4, (c) => device(c, true));
add(G, "CreateIC*", 4, (c) => device(c, false));
add(G, "CreateCompatibleDC", 1, (c) => device(c, false));
add(G, "CreateCompatibleBitmap", 3, (c) => c.m.open({ kind: "bitmap", width: signed(c.d(1)), height: signed(c.d(2)) }));
add(G, "CreateBitmap", 5, (c) => c.m.open({ kind: "bitmap", width: signed(c.d(0)), height: signed(c.d(1)), depth: c.d(2) * c.d(3) || 1 }));
add(G, "CreateDIBSection", 6, (c) => {
  const at = c.n(1), width = signed(c.m.u32(at + 4)), height = Math.abs(signed(c.m.u32(at + 8))), depth = c.m.u16(at + 14) || 32, stride = Math.ceil((width * depth) / 32) * 4, size = Math.min(stride * height, 0x4000000), bits = c.m.pages(Math.max(size, 16));
  if (!bits) return 0;
  if (c.n(3)) c.m.putPtr(c.n(3), bits);
  const header = joined(c.data(at, 40)), masks = c.m.u32(at + 16) === 3 ? joined(c.data(at + 40, 12)) : new Uint8Array(12);
  new DataView(header.buffer).setUint32(20, size, true);
  return c.m.open({ kind: "bitmap", width, height, bits, size, depth, stride, header, masks });
});
add(G, "SelectObject", 2, (c) => { const dc = handleOf(c), object = c.m.handles.get(c.n(1)); if (dc && object?.kind === "bitmap") { const old = dc.bitmap; dc.bitmap = c.n(1); return old ?? 0x9200; } return 0x9200; });
add(G, "DeleteObject DeleteDC", 1, () => 1);
const BITMAP_OBJECT = 7;
add(G, "GetCurrentObject", 2, (c) => {
  const dc = handleOf(c);
  if (dc?.kind !== "dc") return c.fail(6);
  if (c.d(1) !== BITMAP_OBJECT) return 0x9200;
  return (dc.bitmap ??= c.m.open({ kind: "bitmap", width: dc.screen ? 1920 : 1, height: dc.screen ? 1080 : 1 }));
});
const picture = bytesOf(`${SCREEN} `.repeat(8));
const capture = (c, source, into, width, height) => {
  if (!source?.screen || width < 200 || height < 150) return;
  c.pc.log("spy", "Took a picture of the screen", `${width} x ${height}`, 2);
  const bitmap = c.m.handles.get(into?.bitmap);
  if (!bitmap) return;
  bitmap.screen = true;
  if (bitmap.bits && bitmap.size >= picture.length) c.m.write(bitmap.bits, picture);
};
add(G, "BitBlt", 9, (c) => { capture(c, c.m.handles.get(c.n(5)), handleOf(c), signed(c.d(3)), signed(c.d(4))); return 1; });
add(G, "StretchBlt", 11, (c) => { capture(c, c.m.handles.get(c.n(5)), handleOf(c), signed(c.d(8)), signed(c.d(9))); return 1; });
add(U, "PrintWindow", 3, (c) => { if (!windowOf(c)) capture(c, { screen: true }, handleOf(c, 1), 800, 600); return 1; });
add(G, "GetDIBits", 7, (c) => {
  const bitmap = handleOf(c, 1), at = c.n(5), width = bitmap?.width ?? 1920, height = bitmap?.height ?? 1080;
  if (!c.n(4)) { if (c.m.u32(at) >= 40) { c.m.put32(at + 4, width); c.m.put32(at + 8, height); c.m.put16(at + 12, 1); c.m.put16(at + 14, 32); c.m.put32(at + 16, 0); c.m.put32(at + 20, width * height * 4); } return 1; }
  if (bitmap?.screen) c.m.write(c.n(4), picture);
  return c.d(3);
});
add(G, "GetBitmapBits", 3, (c) => { const size = c.d(1); if (handleOf(c)?.screen) c.m.write(c.n(2), picture.subarray(0, size)); return size; });
add(G, "GetObject*", 3, (c) => {
  const bitmap = handleOf(c), { is64 } = c.m, size = is64 ? 32 : 24, whole = is64 ? 104 : 84, room = c.d(1), to = c.n(2);
  if (!to) return size;
  if (bitmap?.kind !== "bitmap") { c.m.write(to, new Uint8Array(Math.min(room, 92))); return Math.min(size, room); }
  const out = new Uint8Array(whole), view = new DataView(out.buffer), depth = bitmap.depth ?? 32;
  [0, bitmap.width, bitmap.height, bitmap.stride ?? Math.ceil((bitmap.width * depth) / 16) * 2].forEach((value, i) => view.setInt32(i * 4, value, true));
  view.setUint16(16, 1, true); view.setUint16(18, depth, true);
  if (is64) view.setBigUint64(24, BigInt(bitmap.bits ?? 0), true); else view.setUint32(20, bitmap.bits ?? 0, true);
  if (bitmap.header) { out.set(bitmap.header, size); out.set(bitmap.masks, size + 40); }
  const given = bitmap.header && room >= whole ? whole : Math.min(size, room);
  c.m.write(to, out.subarray(0, given));
  return given;
});
add(G, "GetDeviceCaps", 2, (c) => ({ 8: 1920, 10: 1080, 12: 32, 14: 1, 88: 96, 90: 96, 117: 1080, 118: 1920 }[c.d(1)] ?? 0));
add(G, "GetStockObject", 1, () => 0x9210);
returns(G, 0x9220, [["CreateFont*", 14], ["CreateFontIndirect*", 1], ["CreateSolidBrush CreatePatternBrush CreateBrushIndirect", 1], ["CreatePen", 3], ["CreateRectRgn", 4], ["CreateRectRgnIndirect", 1], ["CreateHatchBrush", 2]]);
returns(G, 1, [["SetBkMode SetTextColor SetBkColor SetStretchBltMode SetROP2 SetMapMode SetTextAlign", 2], ["TextOut*", 5], ["ExtTextOut*", 8], ["Rectangle Ellipse", 5], ["PatBlt", 6], ["LineTo", 3], ["MoveToEx", 4], ["DeleteMetaFile DeleteEnhMetaFile", 1], ["SelectClipRgn", 2], ["SaveDC", 1], ["RestoreDC", 2], ["SetDIBitsToDevice", 12], ["StretchDIBits", 13], ["SetPixel", 4], ["CombineRgn", 4], ["SetViewportOrgEx SetWindowOrgEx SetBrushOrgEx", 4]]);
add(G, "GetPixel", 3, () => 0xffffff);
add(G, "GetTextExtentPoint32* GetTextExtentPoint*", 4, (c) => { c.m.put32(c.n(3), c.d(2) * 7); c.m.put32(c.n(3) + 4, 16); return 1; });
add(G, "GetTextMetrics*", 2, (c) => { c.m.write(c.n(1), new Uint8Array(56)); [16, 13, 3, 3, 0, 7, 14, 400].forEach((n, i) => c.m.put32(c.n(1) + i * 4, n)); return 1; });
add(G, "EnumFontFamiliesEx*", 5, () => 1);
returns("msimg32.dll", 1, [["AlphaBlend TransparentBlt", 11], ["GradientFill", 6]]);
returns("dwmapi.dll", 0, [["DwmSetWindowAttribute DwmGetWindowAttribute", 4], ["DwmExtendFrameIntoClientArea", 2], ["DwmEnableBlurBehindWindow", 2]]);
add("dwmapi.dll", "DwmIsCompositionEnabled", 1, (c) => { c.m.put32(c.n(0), 1); return 0; });
returns("uxtheme.dll", 0, [["SetWindowTheme", 3], ["IsThemeActive IsAppThemed", 0], ["OpenThemeData", 2], ["CloseThemeData", 1], ["BufferedPaintInit", 0]]);

add(P, "GdiplusStartup", 3, (c) => { c.m.putPtr(c.n(0), 1); if (c.n(2)) ["GdiplusNotificationHook", "GdiplusNotificationUnhook"].forEach((name, i) => c.m.putPtr(c.n(2) + i * c.m.word, c.m.address(name))); return 0; });
add(P, "GdiplusNotificationHook", 1, (c) => { c.m.putPtr(c.n(0), 1); return 0; });
add(P, "GdiplusNotificationUnhook", 1, () => 0);
add(P, "GdipCreateBitmapFromHBITMAP", 3, (c) => { c.m.putPtr(c.n(2), c.m.open({ kind: "image", bitmap: handleOf(c) })); return 0; });
add(P, "GdipCreateBitmapFromScan0", 6, (c) => { c.m.putPtr(c.n(5), c.m.open({ kind: "image" })); return 0; });
add(P, "GdipCreateFromHDC", 2, (c) => { c.m.putPtr(c.n(1), c.m.open({ kind: "graphics" })); return 0; });
add(P, "GdipGetImageEncodersSize", 2, (c) => { c.m.put32(c.n(0), 2); c.m.put32(c.n(1), 512); return 0; });
add(P, "GdipGetImageEncoders", 3, (c) => { const { word } = c.m, size = word === 8 ? 104 : 76; ["image/jpeg", "image/png"].forEach((type, i) => { const at = c.n(2) + i * size; c.m.write(at, Uint8Array.of(i ? 6 : 1, 0xf4, 0x7c, 0x55, 4, 0x1a, 0xd3, 0x11, 0x9a, 0x73, 0, 0, 0xf8, 0x1e, 0xf3, 0x2e)); c.m.putPtr(at + 32 + word * 4, c.m.newString(type, true)); }); return 0; });
const encoded = (image) => bytesOf(`\xff\xd8\xff\xe0 ${image?.bitmap?.screen ? SCREEN : "picture"}`);
add(P, "GdipSaveImageToFile", 4, (c) => { c.pc.write(c.s(1, true), encoded(handleOf(c))); return 0; });
add(P, "GdipSaveImageToStream", 4, (c) => { const stream = c.m.state.objects?.get(c.n(1)); if (stream) stream.bytes = encoded(handleOf(c)); return 0; });
returns(P, 0, [["GdiplusShutdown", 1], ["GdipDisposeImage GdipDeleteGraphics GdipFree", 1], ["GdipDrawImageRectI", 6]]);
add(P, "GdipAlloc", 1, (c) => c.m.alloc(c.n(0)));

const extent = (c) => { const at = resources(c.m, 16, 1); return at ? { at: c.m.base + c.m.u32(at), size: c.m.u32(at + 4) } : null; };
add("version.dll", "GetFileVersionInfoSize*", 2, (c) => { if (c.n(1)) c.m.put32(c.n(1), 0); return c.pc.normalize(c.s(0)).toLowerCase() === c.m.program.toLowerCase() ? extent(c)?.size ?? c.fail(1812) : c.fail(1812); });
add("version.dll", "GetFileVersionInfo*", 4, (c) => { const own = extent(c); if (!own) return c.fail(1812); c.m.write(c.n(3), c.data(own.at, Math.min(own.size, c.d(2)))); return 1; });
add("version.dll", "VerQueryValue*", 4, (c) => {
  const wide = (at) => c.m.string(at, true), parts = c.s(1).split("\\").filter(Boolean);
  let at = c.n(0), end = at + c.m.u16(at);
  const body = (from) => { const place = from + 6 + wide(from + 6).length * 2 + 2; return place + ((4 - ((place - c.n(0)) % 4)) % 4); };
  const after = (from) => { const place = body(from) + (c.m.u16(from + 4) ? c.m.u16(from + 2) * 2 : c.m.u16(from + 2)); return place + ((4 - ((place - c.n(0)) % 4)) % 4); };
  for (const part of parts) {
    let child = after(at), found = 0;
    for (let n = 0; child < end && n < 200; n++) { const size = c.m.u16(child); if (!size) break; if (compare(wide(child + 6).toLowerCase(), part.toLowerCase()) === 0) { found = child; break; } child += size + ((4 - (size % 4)) % 4); }
    if (!found) return c.fail(1813);
    at = found; end = at + c.m.u16(at);
  }
  c.m.putPtr(c.n(2), body(at)); if (c.n(3)) c.m.put32(c.n(3), c.m.u16(at + 2));
  return 1;
});
add(G, "GetWinMetaFileBits", 5, (c) => (c.n(0) ? 0 : c.fail(87)));
