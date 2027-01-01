import { latin, wideOf } from "./api.js";
import { WINDOWS_SERVICES } from "./windows-services.js";

export const STARTED = {
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run": { Discord: '"C:\\Users\\demo\\AppData\\Local\\Discord\\Update.exe" --processStart Discord.exe', Steam: '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent' },
  "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run": { SecurityHealth: "%windir%\\system32\\SecurityHealthSystray.exe" },
  "HKLM\\SYSTEM\\CurrentControlSet\\Control\\ComputerName\\ComputerName": { ComputerName: "DESKTOP-DEMO" },
};
const PARTS = {
  "hkcu": ["Control Panel", "Environment", "Keyboard Layout", "Software", "Volatile Environment"],
  "hklm": ["HARDWARE", "SAM", "SOFTWARE", "SYSTEM"],
  "hkcu\\software": ["Classes", "Google", "Microsoft", "Mozilla", "Policies"],
  "hklm\\hardware\\description\\system\\centralprocessor": ["0", "1", "2", "3", "4", "5", "6", "7"],
  "hklm\\system": ["CurrentControlSet"],
  "hklm\\system\\currentcontrolset": ["Control", "Enum", "Services"],
};
export const SERVICE_KEYS = "HKLM\\SYSTEM\\CurrentControlSet\\Services";
export const sameKey = (path) => path.toLowerCase().replace(/^hkcr(?=\\|$)/, "hklm\\software\\classes").replace(/\\controlset001(?=\\|$)/, "\\currentcontrolset").replace(/\\+$/, "");
const bytesOfText = (text) => { const out = new Uint8Array(text.length * 2 + 2); for (let i = 0; i < text.length; i++) { out[i * 2] = text.charCodeAt(i) & 255; out[i * 2 + 1] = text.charCodeAt(i) >> 8; } return out; };

export class Hive {
  constructor(pc) {
    this.pc = pc;
    this.keys = new Map();
    this.values = new Map();
    for (const [path, values] of Object.entries(STARTED)) for (const [name, text] of Object.entries(values)) this.setText(path, name, text);
    for (const service of WINDOWS_SERVICES) this.setService(service);
  }
  setService({ name, label, type, start, image, account, tolerant = 1 }) {
    const path = `${SERVICE_KEYS}\\${name}`;
    this.setNumber(path, "Type", type);
    this.setNumber(path, "Start", start);
    this.setNumber(path, "ErrorControl", tolerant);
    if (image) this.setText(path, "ImagePath", image, 2);
    if (label) this.setText(path, "DisplayName", label);
    if (account) this.setText(path, "ObjectName", account);
  }
  add(path) {
    const parts = path.split("\\");
    for (let n = parts.length; n > 0; n--) { const part = parts.slice(0, n).join("\\"), id = sameKey(part); if (this.keys.has(id)) break; this.keys.set(id, part); }
  }
  set(path, name, value) {
    this.add(path);
    const id = sameKey(path), list = this.values.get(id) ?? this.values.set(id, new Map()).get(id);
    list.set(name.toLowerCase(), { ...value, name });
  }
  setText(path, name, text, type = 1) { this.set(path, name, { type, wide: true, raw: bytesOfText(text) }); }
  setNumber(path, name, number) { this.set(path, name, { type: 4, wide: true, raw: new Uint8Array(new Uint32Array([number]).buffer) }); }
  get(path, name) { return this.values.get(sameKey(path))?.get(name.toLowerCase()) ?? null; }
  has(path) { return this.keys.has(sameKey(path)); }
  written(path) {
    const start = `${sameKey(path)}\\`, out = [];
    for (const [full, value] of this.pc.registry) if (sameKey(full).startsWith(start)) out.push([sameKey(full).slice(start.length), value]);
    return out;
  }
  keysOf(path) {
    const id = sameKey(path), start = `${id}\\`, out = new Map((PARTS[id] ?? []).map((name) => [name.toLowerCase(), name]));
    for (const [key, shown] of this.keys) if (key.startsWith(start) && !key.includes("\\", start.length)) out.set(key.slice(start.length), shown.split("\\").pop());
    for (const [rest] of this.written(path)) { const cut = rest.indexOf("\\"); if (cut > 0 && !out.has(rest.slice(0, cut))) out.set(rest.slice(0, cut), rest.slice(0, cut)); }
    return [...out.values()].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  }
  text(path, name) {
    const value = this.get(path, name);
    if (value) return value.type === 4 ? String(new DataView(value.raw.buffer, value.raw.byteOffset).getUint32(0, true)) : (value.wide ? wideOf(value.raw) : latin(value.raw)).replace(/\0[\s\S]*$/, "");
    const other = this.pc.registry.get(`${path}\\${name}`.toLowerCase());
    return other === undefined ? "" : String(other);
  }
  valuesOf(path) {
    const own = this.values.get(sameKey(path)), out = new Map(own ?? []);
    for (const [name, value] of this.written(path)) if (!name.includes("\\") && !out.has(name === "(default)" ? "" : name)) out.set(name, { type: 1, wide: true, raw: bytesOfText(String(value)), name: name === "(default)" ? "" : name });
    return [...out.values()];
  }
  forgetValue(path, name) {
    const full = `${path}\\${name || "(default)"}`.toLowerCase(), known = this.pc.registry.delete(full);
    return (this.values.get(sameKey(path))?.delete(name.toLowerCase()) ?? false) || known;
  }
  forgetKey(path) {
    const id = sameKey(path), start = `${id}\\`, inside = (key) => key === id || key.startsWith(start);
    let found = false;
    for (const map of [this.keys, this.values]) for (const key of [...map.keys()]) if (inside(key)) { map.delete(key); found = true; }
    for (const key of [...this.pc.registry.keys()]) if (sameKey(key).startsWith(start)) { this.pc.registry.delete(key); found = true; }
    return found;
  }
}
export const hiveOf = (pc) => (pc.hive ??= new Hive(pc));
export const spelledFor = (c, { type, wide, raw }, asWide = c.wide) => ([1, 2, 7].includes(type) && wide !== asWide ? c.m.encode(wide ? wideOf(raw) : latin(raw), asWide, false) : raw);
