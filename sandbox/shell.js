import { APIS, add, bytesOf, compare, isSelf, joined, returns, signed, wideOf } from "./api.js";
import { launch } from "./kernel.js";
import { guessArguments } from "./x86.js";

const S = "shell32.dll", L = "shlwapi.dll", O = "ole32.dll", T = "oleaut32.dll";
const NOT_IMPLEMENTED = 0x80004001, NO_INTERFACE = 0x80004002, NO_CLASS = 0x80040154;

const execute = (c, verb, file, parameters, folder) => {
  if (folder) {
    const there = c.pc.normalize(/^(?:[a-z]:|\\)/i.test(file) ? file : `${folder}\\${file}`);
    for (const path of [there, `${there}.exe`]) if (c.pc.files.has(path.toLowerCase())) { file = path; break; }
  }
  if (/^runas$/i.test(verb)) c.pc.log("process", "Asked for administrator rights", file, 1);
  const known = c.pc.files.has(c.pc.normalize(file || "?").toLowerCase()) || isSelf(c, file), command = [known && /\s/.test(file) ? `"${file}"` : file, parameters].filter(Boolean).join(" ");
  return launch(c, command, false, { application: known ? file : "", folder: folder ? c.pc.normalize(folder) : undefined, admin: /^runas$/i.test(verb) || undefined })[0];
};
add(S, "ShellExecute*", 6, (c) => { execute(c, c.n(1) ? c.s(1) : "", c.n(2) ? c.s(2) : "", c.n(3) ? c.s(3) : "", c.n(4) ? c.s(4) : ""); return 42; });
add(S, "ShellExecuteEx*", 1, (c) => { const w = c.m.word, at = c.n(0) + (w === 8 ? 16 : 12), part = (i) => { const place = c.m.ptr(at + i * w); return place ? c.text(place) : ""; }; const process = execute(c, part(0), part(1), part(2), part(3)); if (c.m.u32(c.n(0) + 4) & 0x40) c.m.putPtr(c.n(0) + c.m.u32(c.n(0)) - w, c.m.open(process)); c.m.putPtr(c.n(0) + (w === 8 ? 56 : 32), 42); return 1; });
const FOLDERS = { 0x1a: "APPDATA", 0x1c: "LOCALAPPDATA", 0x28: "USERPROFILE", 0x23: "ProgramData", 0x26: "ProgramFiles", 0x2a: "ProgramFiles(x86)", 0x24: "windir" };
const NAMED = { 0: "Desktop", 0x10: "Desktop", 5: "Documents", 0x27: "Pictures", 0x0d: "Music", 0x0e: "Videos" };
const START = "\\Microsoft\\Windows\\Start Menu\\Programs";
const folder = (c, id) => {
  const n = id & 255;
  if (n === 7) return `${c.pc.env("APPDATA")}${START}\\Startup`;
  if (n === 2) return `${c.pc.env("APPDATA")}${START}`;
  if (n === 0x18) return `${c.pc.env("ProgramData")}${START}\\Startup`;
  if (n === 0x17) return `${c.pc.env("ProgramData")}${START}`;
  if (n === 0x25) return "C:\\Windows\\System32";
  return NAMED[n] ? `${c.pc.env("USERPROFILE")}\\${NAMED[n]}` : c.pc.env(FOLDERS[n] ?? "USERPROFILE");
};
add(S, "SHGetFolderPath*", 5, (c) => { c.m.putString(c.n(4), folder(c, c.d(1)), c.wide); return 0; });
add(S, "SHGetFolderPathAndSubDir*", 6, (c) => { c.m.putString(c.n(5), `${folder(c, c.d(1))}\\${c.n(4) ? c.s(4) : ""}`, c.wide); return 0; });
add(S, "SHGetSpecialFolderPath*", 4, (c) => { c.m.putString(c.n(1), folder(c, c.d(2)), c.wide); return 1; });
export const listOf = (c, path) => { const at = c.m.alloc(16); (c.m.state.places ??= new Map()).set(at, path); return at; };
add(S, "SHGetSpecialFolderLocation", 3, (c) => { c.m.putPtr(c.n(2), listOf(c, folder(c, c.d(1)))); return 0; });
add(S, "SHGetFolderLocation", 5, (c) => { c.m.putPtr(c.n(4), listOf(c, folder(c, c.d(1)))); return 0; });
add(S, "SHGetPathFromIDList*", 2, (c) => { const path = c.m.state.places?.get(c.n(0)); if (!path) return 0; c.m.putString(c.n(1), path, c.wide); return 1; });
add(S, "SHBrowseForFolder*", 1, () => 0);
const KNOWN = { 0x3eb685db: 0x1a, 0xf1b32785: 0x1c, 0x5e6c858f: 0x28, 0x62ab5d82: 0x23, 0xb97d20bb: 7, 0xb4bfcc3a: 0, 0xfdd39ad0: 5, 0x33e28130: 0x27, 0xa77f5d77: 2, 0x905e63b6: 0x26, 0x7c5a40ef: 0x2a, 0x1ac14e77: 0x25, 0xf38bf404: 0x24 };
add(S, "SHGetKnownFolderPath", 4, (c) => {
  const id = c.m.u32(c.n(0)), path = id === 0x374de290 ? `${c.pc.env("USERPROFILE")}\\Downloads` : id === 0xa520a1a4 ? `${c.pc.env("USERPROFILE")}\\AppData\\LocalLow` : folder(c, KNOWN[id] ?? 0x28);
  c.m.putPtr(c.n(3), c.m.newString(path, true));
  return 0;
});
const splitCommand = (line) => { const out = []; for (const m of line.matchAll(/\s*("([^"]*)"|[^\s"]+)/g)) out.push(m[2] ?? m[1]); return out; };
add(S, "CommandLineToArgvW", 2, (c) => {
  const items = splitCommand(c.n(0) ? c.s(0, true) : ""), list = items.length ? items : [c.m.program], { word } = c.m, at = c.m.alloc((list.length + 1) * word);
  list.forEach((text, i) => c.m.putPtr(at + i * word, c.m.newString(text, true)));
  c.m.put32(c.n(1), list.length);
  return at;
});
add(S, "IsUserAnAdmin", 0, (c) => { c.m.asked.add("admin"); return c.m.isAdmin ? 1 : 0; });
add(S, "SHCreateDirectory", 2, (c) => { c.pc.makeDirectory(c.s(1, true)); return 0; });
add(S, "SHCreateDirectoryEx*", 3, (c) => { c.pc.makeDirectory(c.s(1)); return 0; });
add(S, "SHFileOperation*", 1, (c) => {
  const w = c.m.word, at = c.n(0), kind = c.m.u32(at + w), lists = [2, 3].map((i) => { const from = c.m.ptr(at + w * i); return from ? c.text(from) : ""; });
  if (kind === 3) { if (!c.pc.remove(lists[0])) c.pc.list(`${lists[0]}\\*`); } else if (kind === 2 || kind === 1) { c.pc.copy(lists[0], lists[1]); if (kind === 1) c.pc.remove(lists[0]); }
  return 0;
});
returns(S, 0, [["SHChangeNotify", 4], ["ExtractIcon*", 3], ["SetCurrentProcessExplicitAppUserModelID", 1], ["SHEmptyRecycleBin*", 3], ["SHGetFileInfo*", 5], ["DragAcceptFiles", 2], ["DragQueryFile*", 4], ["DragFinish", 1], ["SHAppBarMessage", 2], ["SHSetLocalizedName", 3], ["ILFree", 1], ["SHGetStockIconInfo", 3], ["ExtractIconEx*", 5]]);
add(S, "Shell_NotifyIcon*", 2, () => 1);
const giveMalloc = (i) => (c) => { c.m.putPtr(c.n(i), make(c, "IMalloc")); return 0; };
add(S, "SHGetMalloc", 1, giveMalloc(0));
add(O, "CoGetMalloc", 2, giveMalloc(1));
add(S, "SHGetDesktopFolder", 1, (c) => { c.m.putPtr(c.n(0), make(c, "IShellFolder", { path: `${c.pc.env("USERPROFILE")}\\Desktop` })); return 0; });
add(S, "SHQueryUserNotificationState", 1, (c) => { c.m.put32(c.n(0), 5); return 0; });
returns("userenv.dll", 1, [["DestroyEnvironmentBlock", 1], ["LoadUserProfile*", 2]]);
add("userenv.dll", "GetUserProfileDirectory*", 3, (c) => { const path = c.pc.env("USERPROFILE"); c.m.put32(c.n(2), path.length + 1); if (!c.n(1)) return c.fail(122); c.m.putString(c.n(1), path, c.wide); return 1; });
add("userenv.dll", "CreateEnvironmentBlock", 3, (c) => { c.wide = true; c.m.putPtr(c.n(0), APIS.GetEnvironmentStringsW[1](Object.assign(Object.create(c), { name: "GetEnvironmentStringsW" }))); return 1; });
add("comdlg32.dll", "GetOpenFileName* GetSaveFileName*", 1, () => 0);
add("comdlg32.dll", "CommDlgExtendedError", 0, () => 0);

const cutEnd = (path) => path.replace(/\\$/, "");
const join = (a, b) => (/^[a-z]:|^\\\\/i.test(b) ? b : `${cutEnd(a)}\\${b.replace(/^\\/, "")}`);
const lastPart = (path) => path.lastIndexOf("\\") + 1;
const extension = (path) => { const dot = path.lastIndexOf("."); return dot > lastPart(path) - 1 && dot >= 0 ? dot : path.length; };
const inside = (c, i) => c.n(0) + i * (c.wide ? 2 : 1);
add(L, "PathFileExists*", 1, (c) => Boolean(c.pc.lookup(c.s(0)) || c.pc.isDirectory(c.s(0)) || isSelf(c, c.s(0))));
add(L, "PathIsDirectory*", 1, (c) => (c.pc.isDirectory(c.s(0)) ? 16 : 0));
add(L, "PathCombine*", 3, (c) => { c.m.putString(c.n(0), c.n(2) ? (c.n(1) ? join(c.s(1), c.s(2)) : c.s(2)) : c.s(1), c.wide); return c.n(0); });
add(L, "PathAppend*", 2, (c) => { c.m.putString(c.n(0), join(c.s(0), c.s(1)), c.wide); return 1; });
add(L, "PathFindFileName*", 1, (c) => inside(c, lastPart(c.s(0))));
add(L, "PathFindExtension*", 1, (c) => inside(c, extension(c.s(0))));
add(L, "PathRemoveFileSpec*", 1, (c) => { const path = c.s(0), at = Math.max(0, lastPart(path) - 1); c.m.putString(inside(c, at), "", c.wide); return at < path.length ? 1 : 0; });
add(L, "PathRemoveExtension*", 1, (c) => { c.m.putString(inside(c, extension(c.s(0))), "", c.wide); return 0; });
add(L, "PathRenameExtension*", 2, (c) => { c.m.putString(inside(c, extension(c.s(0))), c.s(1), c.wide); return 1; });
add(L, "PathAddExtension*", 2, (c) => { const path = c.s(0); if (extension(path) < path.length) return 0; c.m.putString(inside(c, path.length), c.n(1) ? c.s(1) : ".exe", c.wide); return 1; });
add(L, "PathAddBackslash*", 1, (c) => { const path = c.s(0); if (!path.endsWith("\\")) c.m.putString(inside(c, path.length), "\\", c.wide); return inside(c, path.endsWith("\\") ? path.length : path.length + 1); });
add(L, "PathRemoveBackslash*", 1, (c) => { const path = c.s(0); if (path.endsWith("\\")) c.m.putString(inside(c, path.length - 1), "", c.wide); return inside(c, cutEnd(path).length); });
add(L, "PathStripPath*", 1, (c) => { const path = c.s(0); c.m.putString(c.n(0), path.slice(lastPart(path)), c.wide); return 0; });
add(L, "PathQuoteSpaces*", 1, (c) => { const path = c.s(0); if (!path.includes(" ")) return 0; c.m.putString(c.n(0), `"${path}"`, c.wide); return 1; });
add(L, "PathUnquoteSpaces*", 1, (c) => { c.m.putString(c.n(0), c.s(0).replace(/^"|"$/g, ""), c.wide); return 1; });
add(L, "PathIsRelative*", 1, (c) => (/^(?:[a-z]:|\\)/i.test(c.s(0)) ? 0 : 1));
add(L, "PathIsUNC*", 1, (c) => (c.s(0).startsWith("\\\\") ? 1 : 0));
add(L, "PathIsURL*", 1, (c) => (/^https?:/i.test(c.s(0)) ? 1 : 0));
add(L, "PathCanonicalize*", 2, (c) => { c.m.putString(c.n(0), c.pc.normalize(c.s(1)), c.wide); return 1; });
add(L, "PathMatchSpec*", 2, (c) => { const name = c.s(0); return c.s(1).split(";").some((mask) => new RegExp(`^${mask.trim().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i").test(name)) ? 1 : 0; });
add(L, "PathGetArgs*", 1, (c) => { const text = c.s(0), m = text.match(/^\s*(?:"[^"]*"|\S+)\s*/); return inside(c, m ? m[0].length : text.length); });
const at = (c, i) => (i < 0 ? 0 : inside(c, i));
add(L, "StrStrI*", 2, (c) => at(c, c.s(0).toLowerCase().indexOf(c.s(1).toLowerCase())));
add(L, "StrStr*", 2, (c) => at(c, c.s(0).indexOf(c.s(1))));
add(L, "StrChr*", 2, (c) => at(c, c.s(0).indexOf(String.fromCharCode(c.d(1) & 65535))));
add(L, "StrRChr*", 3, (c) => at(c, c.s(0).lastIndexOf(String.fromCharCode(c.d(2) & 65535))));
add(L, "StrCmpI* StrCmpLogicalW", 2, (c) => compare(c.s(0).toLowerCase(), c.s(1).toLowerCase()));
add(L, "StrCmpW StrCmpA StrCmpCA StrCmpCW", 2, (c) => compare(c.s(0), c.s(1)));
add(L, "StrCmpIW", 2, (c) => compare(c.s(0).toLowerCase(), c.s(1).toLowerCase()));
add(L, "StrCmpN*", 3, (c) => compare(c.s(0).slice(0, c.d(2)), c.s(1).slice(0, c.d(2))));
add(L, "StrCmpNI*", 3, (c) => compare(c.s(0).slice(0, c.d(2)).toLowerCase(), c.s(1).slice(0, c.d(2)).toLowerCase()));
add(L, "StrToInt*", 1, (c) => parseInt(c.s(0), 10) || 0);
add(L, "StrToIntEx*", 3, (c) => { const n = Number(c.s(0)) || 0; c.m.put32(c.n(2), n); return 1; });
add(L, "StrDup*", 1, (c) => c.m.newString(c.s(0), c.wide));
add(L, "StrTrim*", 2, (c) => { const cut = c.s(1); let text = c.s(0); while (text && cut.includes(text[0])) text = text.slice(1); while (text && cut.includes(text.at(-1))) text = text.slice(0, -1); c.m.putString(c.n(0), text, c.wide); return 1; });
add(L, "StrFormatByteSizeW StrFormatByteSizeA StrFormatByteSize64A", 4, (c) => { c.m.putString(c.n(1), "1 KB", c.wide); return c.n(1); });
add(L, "SHDeleteKey*", 2, () => 0);
add(L, "SHGetValue*", 6, (c) => APIS[`RegGetValue${c.wide ? "W" : "A"}`][1](Object.assign(Object.create(c), { kept: [c.n(0), c.n(1), c.n(2), 0, c.n(3), c.n(4), c.n(5)] })));
export const asRegistry = (c, name, kept) => APIS[`${name}${c.wide ? "W" : "A"}`][1](Object.assign(Object.create(c), { kept }));
add(L, "SHEnumKeyEx*", 4, (c) => asRegistry(c, "RegEnumKeyEx", [c.n(0), c.n(1), c.n(2), c.n(3), 0, 0, 0, 0]));
add(L, "SHEnumValue*", 7, (c) => asRegistry(c, "RegEnumValue", [c.n(0), c.n(1), c.n(2), c.n(3), 0, c.n(4), c.n(5), c.n(6)]));
add(L, "SHQueryInfoKey*", 5, (c) => asRegistry(c, "RegQueryInfoKey", [c.n(0), 0, 0, 0, c.n(1), c.n(2), 0, c.n(3), c.n(4), 0, 0, 0]));
add(L, "SHQueryValueEx*", 6, (c) => asRegistry(c, "RegQueryValueEx", [c.n(0), c.n(1), 0, c.n(3), c.n(4), c.n(5)]));
add(L, "SHSetValue*", 6, (c) => APIS[`RegSetKeyValue${c.wide ? "W" : "A"}`][1](c));
add(L, "AssocQueryString*", 6, () => 0x80070483);
add(L, "UrlEscape*", 4, (c) => { const text = encodeURI(c.s(0)); c.m.putString(c.n(1), text, c.wide); c.m.put32(c.n(2), text.length); return 0; });

const TABLES = {
  IUnknown: "",
  IShellFolder: "ParseDisplayName:7 EnumObjects:4 BindToObject:5 BindToStorage:5 CompareIDs:4 CreateViewObject:4 GetAttributesOf:4 GetUIObjectOf:8 GetDisplayNameOf:4 SetNameOf:6",
  IMalloc: "Alloc:2 Realloc:3 Free:2 GetSize:2 DidAlloc:2 HeapMinimize:1",
  IShellLinkW: "GetPath:5 GetIDList:2 SetIDList:2 GetDescription:3 SetDescription:2 GetWorkingDirectory:3 SetWorkingDirectory:2 GetArguments:3 SetArguments:2 GetHotkey:2 SetHotkey:2 GetShowCmd:2 SetShowCmd:2 GetIconLocation:4 SetIconLocation:3 SetRelativePath:3 Resolve:3 SetPath:2",
  IPersistFile: "GetClassID:2 IsDirty:1 Load:3 Save:3 SaveCompleted:2 GetCurFile:2",
  ITaskService: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 GetFolder:3 GetRunningTasks:3 NewTask:3 Connect:17 get_Connected:2 get_TargetServer:2 get_ConnectedUser:2 get_ConnectedDomain:2 get_HighestVersion:2",
  ITaskFolder: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_Name:2 get_Path:2 GetFolder:3 GetFolders:3 CreateFolder:7 DeleteFolder:3 GetTask:3 GetTasks:3 DeleteTask:3 RegisterTask:18 RegisterTaskDefinition:18 GetSecurityDescriptor:3 SetSecurityDescriptor:3",
  ITaskDefinition: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_RegistrationInfo:2 put_RegistrationInfo:2 get_Triggers:2 put_Triggers:2 get_Settings:2 put_Settings:2 get_Data:2 put_Data:2 get_Principal:2 put_Principal:2 get_Actions:2 put_Actions:2 get_XmlText:2 put_XmlText:2",
  IActionCollection: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_Count:2 get_Item:3 get__NewEnum:2 get_XmlText:2 put_XmlText:2 Create:3 Remove:5 Clear:1 get_Context:2 put_Context:2",
  IExecAction: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_Id:2 put_Id:2 get_Type:2 get_Path:2 put_Path:2 get_Arguments:2 put_Arguments:2 get_WorkingDirectory:2 put_WorkingDirectory:2",
  ITriggerCollection: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_Count:2 get_Item:3 get__NewEnum:2 Create:3 Remove:5 Clear:1",
  IRegisteredTask: "GetTypeInfoCount:2 GetTypeInfo:4 GetIDsOfNames:6 Invoke:9 get_Name:2 get_Path:2 get_State:2 get_Enabled:2 put_Enabled:2 Run:6 RunEx:9 GetInstances:3 get_LastRunTime:2 get_LastTaskResult:2 get_NumberOfMissedRuns:2 get_NextRunTime:2 get_Definition:2 get_Xml:2 GetSecurityDescriptor:3 SetSecurityDescriptor:3 Stop:2 GetRunTimes:5",
  IWbemLocator: "ConnectServer:9",
  IWbemServices: "OpenNamespace:6 CancelAsyncCall:2 QueryObjectSink:3 GetObject:6 GetObjectAsync:5 PutClass:5 PutClassAsync:5 DeleteClass:5 DeleteClassAsync:5 CreateClassEnum:5 CreateClassEnumAsync:5 PutInstance:5 PutInstanceAsync:5 DeleteInstance:5 DeleteInstanceAsync:5 CreateInstanceEnum:5 CreateInstanceEnumAsync:5 ExecQuery:6 ExecQueryAsync:6 ExecNotificationQuery:6 ExecNotificationQueryAsync:6 ExecMethod:8 ExecMethodAsync:7",
  IEnumWbemClassObject: "Reset:1 Next:5 NextAsync:3 Clone:2 Skip:3",
  IWbemClassObject: "GetQualifierSet:2 Get:6 Put:5 Delete:2 GetNames:5 BeginEnumeration:2 Next:6 EndEnumeration:1 GetPropertyQualifierSet:3 Clone:2 GetObjectText:3 SpawnDerivedClass:3 SpawnInstance:3 CompareTo:3 GetPropertyOrigin:3 InheritsFrom:2 GetMethod:5 PutMethod:5 DeleteMethod:2 BeginMethodEnumeration:2 NextMethod:5 EndMethodEnumeration:1 GetMethodQualifierSet:3 GetMethodOrigin:3",
  IStream: "Read:4 Write:4 Seek:5 SetSize:3 CopyTo:6 Commit:2 Revert:1 LockRegion:6 UnlockRegion:6 Stat:3 Clone:2",
  ITaskbarList: "HrInit:1 AddTab:2 DeleteTab:2 ActivateTab:2 SetActiveAlt:2 MarkFullscreenWindow:3 SetProgressValue:6 SetProgressState:3 RegisterTab:3 UnregisterTab:2 SetTabOrder:3 SetTabActive:4 ThumbBarAddButtons:4 ThumbBarUpdateButtons:4 ThumbBarSetImageList:3 SetOverlayIcon:4 SetThumbnailTooltip:3 SetThumbnailClip:3 SetTabProperties:3",
  IAny: Array.from({ length: 48 }, (_, i) => `Method${i + 3}:0`).join(" "),
};
TABLES.IShellLinkA = TABLES.IShellLinkW;
const methods = Object.fromEntries(Object.entries(TABLES).map(([type, list]) => [type, ["QueryInterface:3", "AddRef:1", "Release:1", ...list.split(" ").filter(Boolean)].map((x) => x.split(":"))]));
export const make = (c, type, data = {}) => {
  const { m } = c, tables = (m.state.tables ??= new Map());
  if (!tables.has(type)) { const place = m.alloc(methods[type].length * m.word); methods[type].forEach(([name], i) => m.putPtr(place + i * m.word, m.address(`${type}::${name}`))); tables.set(type, place); }
  const object = m.alloc(16);
  m.putPtr(object, tables.get(type));
  (m.state.objects ??= new Map()).set(object, data);
  return object;
};
const own = (c) => c.m.state.objects?.get(c.n(0)) ?? {};
export const identify = (c, place) => { const b = c.data(place, 16), hex = (from, to) => [...b.slice(from, to)].map((v) => v.toString(16).padStart(2, "0")).join(""); return `${c.m.u32(place).toString(16).padStart(8, "0")}-${c.m.u16(place + 4).toString(16).padStart(4, "0")}-${c.m.u16(place + 6).toString(16).padStart(4, "0")}-${hex(8, 10)}-${hex(10, 16)}`; };
const INTERFACES = { "000214f9": "IShellLinkW", "000214ee": "IShellLinkA", "0000010b": "IPersistFile" };
for (const [type, list] of Object.entries(methods)) for (const [name, count] of list) {
  add(`${type}.interface`, `${type}::${name}`, Number(count), type === "IAny" ? (c) => { if (!c.m.is64) c.cleanup = guessArguments(c.m, c.m.ptr(c.m.reg("ESP"))); c.later(0); } : () => 0);
  if (name === "QueryInterface") add(`${type}.interface`, `${type}::${name}`, 3, (c) => {
    const wanted = INTERFACES[identify(c, c.n(1)).slice(0, 8)], linked = /^(?:IShellLink|IPersistFile)/.test(type);
    if (linked && !wanted && !/^00000000-/.test(identify(c, c.n(1)))) { c.m.putPtr(c.n(2), 0); return NO_INTERFACE; }
    c.m.putPtr(c.n(2), linked && wanted ? make(c, wanted, own(c)) : c.n(0));
    return 0;
  });
  if (name === "AddRef" || name === "Release") APIS[`${type}::${name}`][1] = () => 1;
}
const method = (type, name, handler) => { APIS[`${type}::${name}`][1] = handler; };
const lastArgument = (c, type, name, x64) => c.n(c.m.is64 ? x64 : APIS[`${type}::${name}`][0] - 1);

for (const [type, wide] of [["IShellLinkW", true], ["IShellLinkA", false]]) {
  for (const [name, key] of [["SetPath", "path"], ["SetArguments", "parameters"], ["SetWorkingDirectory", "folder"], ["SetDescription", "about"]]) method(type, name, (c) => { own(c)[key] = c.n(1) ? c.s(1, wide) : ""; return 0; });
  method(type, "GetPath", (c) => { c.m.putString(c.n(1), own(c).path ?? "", wide); return 0; });
}
const shortcut = ({ path = "", parameters = "" }) => joined(Uint8Array.of(0x4c, 0, 0, 0, 1, 0x14, 2, 0), bytesOf(`${path} ${parameters}`));
method("IPersistFile", "Save", (c) => { const link = own(c), to = c.n(1) ? c.s(1, true) : ""; if (to) { c.pc.write(to, shortcut(link)); c.pc.log("file", "Made a shortcut", `${to} -> ${[link.path, link.parameters].filter(Boolean).join(" ")}`); } return 0; });
for (const name of ["EnumObjects", "BindToStorage", "CreateViewObject", "GetUIObjectOf", "SetNameOf"]) method("IShellFolder", name, () => NOT_IMPLEMENTED);
method("IShellFolder", "ParseDisplayName", (c) => { const path = c.pc.normalize(c.s(3, true)); if (!c.pc.files.has(path.toLowerCase()) && !c.pc.isDirectory(path)) return 0x80070002; c.m.putPtr(c.n(5), listOf(c, path)); return 0; });
method("IShellFolder", "BindToObject", (c) => { c.m.putPtr(c.n(4), make(c, "IShellFolder", { path: c.m.state.places?.get(c.n(1)) })); return 0; });
method("IShellFolder", "GetDisplayNameOf", (c) => { const to = c.n(3), path = c.m.state.places?.get(c.n(1)) ?? own(c).path; c.m.put32(to, 0); c.m.putPtr(to + c.m.word, c.m.newString(path, true)); return 0; });
method("IMalloc", "Alloc", (c) => c.m.alloc(c.n(1)));
method("IMalloc", "Realloc", (c) => APIS.LocalReAlloc[1](Object.assign(Object.create(c), { kept: [c.n(1), c.n(2), 0] })));
method("IMalloc", "Free", (c) => { if (c.n(1)) c.m.free(c.n(1)); return 0; });
method("IMalloc", "DidAlloc", () => 1);
method("IPersistFile", "Load", () => 0x80070002);

const starts = (c, name, command) => c.pc.log("startup", "Set itself to start with Windows", `Scheduled task ${name}: ${command}`, 2);
method("ITaskService", "GetFolder", (c) => { c.m.putPtr(c.n(2), make(c, "ITaskFolder")); return 0; });
method("ITaskService", "NewTask", (c) => { c.m.putPtr(c.n(2), make(c, "ITaskDefinition", { actions: [] })); return 0; });
method("ITaskFolder", "GetFolder", (c) => { c.m.putPtr(c.n(2), make(c, "ITaskFolder")); return 0; });
method("ITaskFolder", "GetTask", (c) => { c.m.putPtr(c.n(2), 0); return 0x80070002; });
method("ITaskFolder", "GetTasks", () => NOT_IMPLEMENTED);
method("ITaskFolder", "RegisterTaskDefinition", (c) => { const task = c.m.state.objects.get(c.n(2)), out = lastArgument(c, "ITaskFolder", "RegisterTaskDefinition", 8); starts(c, c.n(1) ? c.s(1, true) : "", task?.xml ?? task?.actions.map((a) => `${a.path ?? ""} ${a.parameters ?? ""}`.trim()).join("; ") ?? ""); if (out) c.m.putPtr(out, make(c, "IRegisteredTask", task)); return 0; });
method("ITaskFolder", "RegisterTask", (c) => { const xml = c.s(2, true), out = lastArgument(c, "ITaskFolder", "RegisterTask", 8); starts(c, c.n(1) ? c.s(1, true) : "", [xml.match(/<Command>([^<]*)/i)?.[1], xml.match(/<Arguments>([^<]*)/i)?.[1]].filter(Boolean).join(" ") || xml.slice(0, 300)); if (out) c.m.putPtr(out, make(c, "IRegisteredTask", {})); return 0; });
method("ITaskFolder", "CreateFolder", (c) => { c.m.putPtr(lastArgument(c, "ITaskFolder", "CreateFolder", 3), make(c, "ITaskFolder")); return 0; });
for (const name of ["get_RegistrationInfo", "get_Settings", "get_Principal"]) method("ITaskDefinition", name, (c) => { c.m.putPtr(c.n(1), make(c, "IAny")); return 0; });
method("ITaskDefinition", "get_Triggers", (c) => { c.m.putPtr(c.n(1), make(c, "ITriggerCollection")); return 0; });
method("ITaskDefinition", "get_Actions", (c) => { c.m.putPtr(c.n(1), make(c, "IActionCollection", own(c))); return 0; });
method("ITaskDefinition", "put_XmlText", (c) => { own(c).xml = c.s(1, true); return 0; });
method("ITriggerCollection", "Create", (c) => { c.m.putPtr(c.n(2), make(c, "IAny")); return 0; });
method("IActionCollection", "Create", (c) => { const action = {}; own(c).actions?.push(action); c.m.putPtr(c.n(2), make(c, "IExecAction", action)); return 0; });
method("IExecAction", "put_Path", (c) => { own(c).path = c.n(1) ? c.s(1, true) : ""; return 0; });
method("IExecAction", "put_Arguments", (c) => { own(c).parameters = c.n(1) ? c.s(1, true) : ""; return 0; });
method("IRegisteredTask", "Run", (c) => { for (const a of own(c)?.actions ?? []) c.pc.run(`${a.path ?? ""} ${a.parameters ?? ""}`.trim()); return 0; });

const MACHINE = { caption: "Microsoft Windows 11 Pro", name: "DESKTOP-DEMO", manufacturer: "ASUS", model: "ROG STRIX Z690-A", serialnumber: "S3Z8NB0K123456", version: "10.0.26200", processorid: "BFEBFBFF00090672", uuid: "11111111-2222-3333-4444-555555555555", displayname: "Windows Defender", totalphysicalmemory: "17179869184", numberofcores: 8, numberoflogicalprocessors: 8, osarchitecture: "64-bit", username: "DESKTOP-DEMO\\demo", description: "NVIDIA GeForce RTX 3070", videoprocessor: "NVIDIA GeForce RTX 3070", product: "ROG STRIX Z690-A", size: "500107862016", macaddress: "04:42:1A:10:20:30", currenttemperature: 3010 };
const query = (c, text) => {
  c.m.noteText(text);
  if (/AntiVirusProduct|AntiSpywareProduct|FirewallProduct/i.test(text)) c.pc.log("info", "Checked which antivirus program you use", text, 0);
  else c.pc.log("info", "Asked Windows for details about the computer", text);
  if (/Win32_(?:ComputerSystem|BIOS|BaseBoard|DiskDrive|VideoController|Fan|PortConnector|TemperatureProbe|CacheMemory)|MSAcpi_Thermal/i.test(text)) c.m.asked.add("machine");
  c.pc.note(text);
  return make(c, "IEnumWbemClassObject", { left: 1, text });
};
method("IWbemLocator", "ConnectServer", (c) => { c.m.putPtr(c.n(8), make(c, "IWbemServices")); return 0; });
method("IWbemServices", "ExecQuery", (c) => { c.m.putPtr(c.n(5), query(c, c.s(2, true))); return 0; });
method("IWbemServices", "CreateInstanceEnum", (c) => { c.m.putPtr(c.n(4), query(c, `SELECT * FROM ${c.s(1, true)}`)); return 0; });
method("IWbemServices", "GetObject", (c) => { if (c.n(4)) c.m.putPtr(c.n(4), make(c, "IWbemClassObject", { values: {} })); return 0; });
method("IWbemServices", "ExecMethod", (c) => { const input = c.m.state.objects?.get(c.n(5)), command = input?.values?.commandline; if (/^create$/i.test(c.s(2, true)) && command) { c.pc.run(command); c.pc.log("evasion", "Started a program through a side door of Windows", command, 1); } if (c.n(6)) c.m.putPtr(c.n(6), make(c, "IWbemClassObject", { values: { returnvalue: 0 } })); return 0; });
method("IEnumWbemClassObject", "Next", (c) => { const list = own(c); if (!list.left) { c.m.put32(c.n(4), 0); return 1; } list.left--; c.m.putPtr(c.n(3), make(c, "IWbemClassObject", { values: {} })); c.m.put32(c.n(4), 1); return 0; });
const giveValue = (c, to, value) => { c.m.write(to, new Uint8Array(c.m.is64 ? 24 : 16)); if (value === undefined) { c.m.put16(to, 1); return; } c.m.put16(to, typeof value === "number" ? 3 : 8); if (typeof value === "number") c.m.put32(to + 8, value); else c.m.putPtr(to + 8, newText(c.m, value)); };
method("IWbemClassObject", "Get", (c) => { const name = c.s(1, true).toLowerCase(), value = own(c).values?.[name] ?? MACHINE[name]; if (c.n(3)) giveValue(c, c.n(3), value); return 0; });
method("IWbemClassObject", "Put", (c) => { const kind = c.m.u16(c.n(3)); (own(c).values ??= {})[c.s(1, true).toLowerCase()] = kind === 8 ? c.text(c.m.ptr(c.n(3) + 8), true) : c.m.u32(c.n(3) + 8); return 0; });
method("IWbemClassObject", "GetMethod", (c) => { if (c.n(3)) c.m.putPtr(c.n(3), make(c, "IWbemClassObject", { values: {} })); return 0; });
method("IWbemClassObject", "SpawnInstance", (c) => { c.m.putPtr(c.n(2), make(c, "IWbemClassObject", { values: {} })); return 0; });

export const streamOf = (c, bytes) => make(c, "IStream", { bytes, at: 0 });
method("IStream", "Read", (c) => { const s = own(c), part = s.bytes.subarray(s.at, s.at + c.d(2)); s.at += part.length; c.m.write(c.n(1), part); if (c.n(3)) c.m.put32(c.n(3), part.length); return part.length < c.d(2) ? 1 : 0; });
method("IStream", "Write", (c) => { const s = own(c), data = c.data(c.n(1), c.d(2)); s.bytes = joined(s.bytes.subarray(0, s.at), data, s.bytes.subarray(s.at + data.length)); s.at += data.length; if (c.n(3)) c.m.put32(c.n(3), data.length); return 0; });
method("IStream", "Seek", (c) => { const s = own(c), shift = c.m.is64 ? 0 : 1, move = signed(c.d(1)), how = c.d(2 + shift), out = c.n(3 + shift); s.at = Math.max(0, how === 1 ? s.at + move : how === 2 ? s.bytes.length + move : move); if (out) c.m.put64(out, s.at); return 0; });
method("IStream", "Stat", (c) => { c.m.write(c.n(1), new Uint8Array(c.m.is64 ? 80 : 72)); c.m.put64(c.n(1) + (c.m.is64 ? 16 : 8), own(c).bytes.length); return 0; });
add(O, "CreateStreamOnHGlobal", 3, (c) => { const from = c.n(0), size = c.m.allocations.get(from) ?? 0; c.m.putPtr(c.n(2), streamOf(c, from ? c.data(from, size) : new Uint8Array())); return 0; });
add(O, "GetHGlobalFromStream", 2, (c) => { const s = own(c), place = c.m.alloc(s.bytes?.length ?? 0); if (s.bytes) c.m.write(place, s.bytes); c.m.putPtr(c.n(1), place); return 0; });
add(L, "SHCreateMemStream", 2, (c) => streamOf(c, c.n(0) ? c.data(c.n(0), c.d(1)) : new Uint8Array()));

returns(O, 0, [["CoInitialize OleInitialize", 1], ["CoInitializeEx", 2], ["CoUninitialize OleUninitialize", 0], ["CoInitializeSecurity", 9], ["CoSetProxyBlanket", 8], ["CoFreeUnusedLibraries", 0], ["CoDisableCallCancellation CoEnableCallCancellation", 1], ["PropVariantClear", 1], ["CoAllowSetForegroundWindow", 2], ["CoRevokeClassObject", 1], ["RevokeDragDrop", 1], ["RegisterDragDrop", 2], ["CoAddRefServerProcess CoReleaseServerProcess", 0], ["OleSetClipboard", 1]]);
add(O, "CoTaskMemAlloc", 1, (c) => c.m.alloc(c.n(0)));
add(O, "CoTaskMemRealloc", 2, (c) => APIS.LocalReAlloc[1](Object.assign(Object.create(c), { kept: [c.n(0), c.n(1), 0] })));
add(O, "CoTaskMemFree", 1, (c) => { c.m.free(c.n(0)); return 0; });
const CLASSES = { "00021401-0000-0000-c000-000000000046": "IShellLinkW", "0f87369f-a4e5-4cfc-bd3e-73e6154572dd": "ITaskService", "4590f811-1d3a-11d0-891f-00aa004b2e24": "IWbemLocator", "cb8555cc-9128-11d1-ad9b-00c04fd8fdff": "IWbemLocator", "56fdf344-fd6d-11d0-958a-006097c9a090": "ITaskbarList" };
const create = (c, kind, wanted, out) => {
  const type = CLASSES[kind];
  if (!type) { c.m.putPtr(out, 0); return NO_CLASS; }
  c.m.putPtr(out, make(c, type === "IShellLinkW" ? INTERFACES[wanted.slice(0, 8)] ?? type : type));
  return 0;
};
add(O, "CoCreateInstance", 5, (c) => create(c, identify(c, c.n(0)), identify(c, c.n(3)), c.n(4)));
add(O, "CoCreateInstanceEx", 6, () => NO_CLASS);
add(O, "CoGetClassObject", 5, () => NO_CLASS);
add(O, "CoGetObject", 4, (c) => { const name = c.s(0, true); if (/^Elevation:Administrator!/i.test(name)) c.pc.log("tamper", "Tried to get administrator rights without asking you", name, 3); c.m.putPtr(c.n(3), 0); return 0x80070005; });
add(O, "CoCreateGuid", 1, (c) => { c.m.write(c.n(0), Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + (c.m.state.guids = (c.m.state.guids ?? 0) + 1)) & 255)); return 0; });
add("rpcrt4.dll", "UuidCreate UuidCreateSequential", 1, (c) => APIS.CoCreateGuid[1](c));
add("rpcrt4.dll", "UuidToString*", 2, (c) => { c.m.putPtr(c.n(1), c.m.newString(identify(c, c.n(0)), c.wide)); return 0; });
add("rpcrt4.dll", "UuidFromString*", 2, (c) => (parseId(c, c.s(0), c.n(1)) ? 0 : 1705));
add("rpcrt4.dll", "RpcStringFree*", 1, () => 0);
const parseId = (c, text, to) => { const hex = text.replace(/[^0-9a-f]/gi, ""); if (hex.length !== 32) return false; const b = hex.match(/../g).map((h) => parseInt(h, 16)); c.m.write(to, Uint8Array.from([3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].map((i) => b[i]))); return true; };
add(O, "StringFromGUID2", 3, (c) => { c.m.putString(c.n(1), `{${identify(c, c.n(0)).toUpperCase()}}`, true); return 39; });
add(O, "StringFromCLSID StringFromIID", 2, (c) => { c.m.putPtr(c.n(1), c.m.newString(`{${identify(c, c.n(0)).toUpperCase()}}`, true)); return 0; });
add(O, "CLSIDFromString IIDFromString", 2, (c) => (parseId(c, c.s(0, true), c.n(1)) ? 0 : 0x800401f3));
add(O, "CLSIDFromProgID", 2, (c) => { c.s(0, true); return 0x800401f3; });

export const newText = (m, text) => { const data = m.encode(text, true), at = m.alloc(data.length + 8); m.put32(at + 4, data.length - 2); m.write(at + 8, data); return at + 8; };
export const textSize = (c, at) => (at ? c.m.u32(at - 4) : 0);
add(T, "VarBstrFromBool", 4, (c) => { c.m.putPtr(c.n(3), newText(c.m, c.d(0) & 0xffff ? "True" : "False")); return 0; });
add(T, "SysAllocString", 1, (c) => (c.n(0) ? newText(c.m, c.s(0, true)) : 0));
add(T, "SysAllocStringLen", 2, (c) => newText(c.m, c.n(0) ? wideOf(c.data(c.n(0), c.d(1) * 2)) : "\0".repeat(c.d(1))));
add(T, "SysAllocStringByteLen", 2, (c) => { const size = c.d(1), at = c.m.alloc(size + 12); c.m.put32(at + 4, size); if (c.n(0)) c.m.write(at + 8, c.data(c.n(0), size)); return at + 8; });
add(T, "SysReAllocString", 2, (c) => { c.m.putPtr(c.n(0), newText(c.m, c.s(1, true))); return 1; });
add(T, "SysReAllocStringLen", 3, (c) => { c.m.putPtr(c.n(0), newText(c.m, c.n(1) ? wideOf(c.data(c.n(1), c.d(2) * 2)) : "\0".repeat(c.d(2)))); return 1; });
add(T, "SysFreeString", 1, (c) => { if (c.n(0)) c.m.free(c.n(0) - 8); return 0; });
add(T, "SysStringLen", 1, (c) => textSize(c, c.n(0)) >> 1);
add(T, "SysStringByteLen", 1, (c) => textSize(c, c.n(0)));
add(T, "VariantInit", 1, (c) => { c.m.write(c.n(0), new Uint8Array(c.m.is64 ? 24 : 16)); return 0; });
add(T, "VariantClear", 1, (c) => { c.m.put16(c.n(0), 0); return 0; });
add(T, "VariantCopy", 2, (c) => { c.m.write(c.n(0), c.data(c.n(1), c.m.is64 ? 24 : 16)); return 0; });
add(T, "VariantChangeType", 4, () => 0x80020005);
returns(T, NOT_IMPLEMENTED, [["LoadTypeLib", 2], ["LoadRegTypeLib", 5], ["GetActiveObject", 3], ["DispGetIDsOfNames", 4]]);
add(T, "GetErrorInfo", 2, (c) => { c.m.putPtr(c.n(1), 0); return 1; });
add(T, "SetErrorInfo", 2, () => 0);
