import { SERVICE_KEYS, STARTED, hiveOf } from "./hive.js";

const RUN_KEYS = ["HKCU", "HKLM", "HKLM\\SOFTWARE\\WOW6432Node"].flatMap((root) => ["Run", "RunOnce", "RunServices", "Policies\\Explorer\\Run"].map((name) => `${/Node$/.test(root) ? root : `${root}\\Software`}\\Microsoft\\Windows\\CurrentVersion\\${name}`));
const LOGON = ["HKCU", "HKLM"].map((root) => `${root}\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon`);
const FOLDER = /\\Start Menu\\Programs\\Startup\\[^\\]+\.(?:exe|scr|com|pif)$/i;

export const programOf = (pc, name) => {
  const image = hiveOf(pc).text(`${SERVICE_KEYS}\\${name}`, "ImagePath").replace(/%(\w+)%/g, (all, word) => ({ systemroot: "C:\\Windows", windir: "C:\\Windows" })[word.toLowerCase()] ?? pc.expand(all)).replace(/^\\SystemRoot\\/i, "C:\\Windows\\").replace(/^system32\\/i, "C:\\Windows\\System32\\").replace(/^\\\?\?\\/, "");
  if (!/\\svchost(?:\.exe)?"?\s+-k/i.test(image)) return { line: image };
  const library = hiveOf(pc).text(`${SERVICE_KEYS}\\${name}\\Parameters`, "ServiceDll").replace(/%(?:systemroot|windir)%/gi, "C:\\Windows");
  return { line: image, library, wanted: library && (hiveOf(pc).text(`${SERVICE_KEYS}\\${name}\\Parameters`, "ServiceMain") || "ServiceMain") };
};
export function startsWithWindows(pc) {
  if (!pc.hive && ![...pc.registry.keys()].some((key) => /\\run(?:once)?\\/.test(key)) && ![...pc.files.values()].some(({ path }) => FOLDER.test(path))) return [];
  const hive = hiveOf(pc), out = [], known = new Set(Object.values(STARTED).flatMap((values) => Object.values(values)));
  for (const key of RUN_KEYS) for (const { name } of hive.valuesOf(key)) { const line = pc.expand(hive.text(key, name || "(default)") || hive.text(key, name)); if (line && !known.has(line) && !known.has(hive.text(key, name))) out.push({ line }); }
  for (const key of LOGON) for (const name of ["Shell", "Userinit"]) for (const line of hive.text(key, name).split(",")) if (line.trim() && !/^(?:.*\\)?(?:explorer|userinit)\.exe$/i.test(line.trim())) out.push({ line: line.trim() });
  for (const { path } of pc.files.values()) if (FOLDER.test(path)) out.push({ line: `"${path}"` });
  for (const name of hive.keysOf(SERVICE_KEYS)) {
    const now = pc.serviceStates?.get(name.toLowerCase());
    if ((now && (!now.own || now.begun)) || Number(hive.text(`${SERVICE_KEYS}\\${name}`, "Start") || 3) > 2) continue;
    const { line, library, wanted } = programOf(pc, name);
    if (line) out.push({ line, library, wanted, service: name, admin: true });
  }
  return out.slice(0, 6);
}
