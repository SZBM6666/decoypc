import { toLatin1, toUtf8 } from "./bytes.js";

const MOST_ROWS = 50000, MOST_ACTIONS = 200, LONGEST = 200000;
const TEXT = 0x800, STREAM = 0x900, WIDE_REFERENCES = 0x8000;
const FOLDERS = { SystemFolder: "C:\\Windows\\System32\\", System64Folder: "C:\\Windows\\System32\\", WindowsFolder: "C:\\Windows\\", TempFolder: "%TEMP%\\", ProgramFilesFolder: "C:\\Program Files (x86)\\", ProgramFiles64Folder: "C:\\Program Files\\", ProgramFiles6432Folder: "C:\\Program Files\\", CommonFilesFolder: "C:\\Program Files (x86)\\Common Files\\", CommonFiles64Folder: "C:\\Program Files\\Common Files\\", AppDataFolder: "%APPDATA%\\", LocalAppDataFolder: "%LOCALAPPDATA%\\", CommonAppDataFolder: "C:\\ProgramData\\", PersonalFolder: "%USERPROFILE%\\Documents\\", DesktopFolder: "%USERPROFILE%\\Desktop\\", StartupFolder: "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\", WindowsVolume: "C:\\", ROOTDRIVE: "C:\\" };

function readTables(streams) {
  const pool = streams.get("!_StringPool"), data = streams.get("!_StringData");
  if (!pool || !data || pool.length < 4) return null;
  const words = new DataView(pool.buffer, pool.byteOffset, pool.byteLength), word = (i) => (i * 2 + 2 <= pool.length ? words.getUint16(i * 2, true) : 0);
  const texts = [""], decode = word(0) === 65001 ? toUtf8 : toLatin1, width = word(1) & WIDE_REFERENCES ? 3 : 2;
  for (let i = 1, at = 0; i * 4 < pool.length; i++) {
    let size = word(i * 2);
    if (!size && word(i * 2 + 1)) { size = word(i * 2 + 1) * 65536 + word(i * 2 + 2); i++; }
    texts.push(decode(data.subarray(at, at + size)));
    at += size;
  }
  const read = (name, kinds) => {
    const bytes = streams.get(`!${name}`);
    if (!bytes) return [];
    const widths = kinds.map((kind) => (kind === "text" ? width : kind)), size = widths.reduce((sum, n) => sum + n, 0), count = Math.min(Math.floor(bytes.length / size), MOST_ROWS), all = Math.floor(bytes.length / size), rows = Array.from({ length: count }, () => []);
    let from = 0;
    kinds.forEach((kind, k) => {
      for (let i = 0; i < count; i++) {
        const at = from + i * widths[k];
        let value = 0;
        for (let b = widths[k] - 1; b >= 0; b--) value = value * 256 + bytes[at + b];
        rows[i].push(kind === "text" ? texts[value] ?? "" : value - (kind === 2 ? 0x8000 : 0x80000000));
      }
      from += all * widths[k];
    });
    return rows;
  };
  const columns = new Map();
  for (const [table, place, name, type] of read("_Columns", ["text", 2, "text", 2])) {
    if (!columns.has(table)) columns.set(table, []);
    const plain = type & 0xfff;
    columns.get(table)[place - 1] = { name, kind: plain === STREAM ? 2 : plain & TEXT ? "text" : (plain & 0xff) <= 2 ? 2 : 4 };
  }
  return (table) => { const list = columns.get(table); return !list || list.includes(undefined) ? [] : read(table, Array.from(list, (c) => c.kind)).map((row) => Object.fromEntries(row.map((value, i) => [list[i].name, value]))); };
}

const FACTS = { VersionNT: 1000, VersionNT64: 1000, WindowsBuild: 22631, MsiAMD64: 6, Intel: 6, UILevel: 5, Privileged: 1, AdminUser: 1, MsiNTProductType: 1, NEWPRODUCTFOUND: "", ACTION: "INSTALL" };
const INSTALL_LOCAL = 3, ABSENT = 2;
export function holds(condition, properties = new Map()) {
  const parts = String(condition ?? "").match(/"[^"]*"|~?(?:<>|<=|>=|><|<<|>>|[=<>])|[()]|[&$!?%]?[\w.]+|\S/g) ?? [];
  let at = 0;
  const is = (word) => parts[at]?.toUpperCase() === word;
  const value = () => {
    const part = parts[at++];
    if (part === undefined) throw new Error("end");
    if (part[0] === '"') return part.slice(1, -1);
    if (/^-?\d+$/.test(part)) return Number(part);
    if (/^[&$]/.test(part)) return INSTALL_LOCAL;
    if (/^[!?]/.test(part)) return ABSENT;
    if (!/^%?[\w.]+$/.test(part)) throw new Error(part);
    return properties.get(part) ?? FACTS[part] ?? "";
  };
  const compare = () => {
    const left = value(), [sign] = /^~?[<>=]/.test(parts[at] ?? "") ? [parts[at++].replace("~", "")] : [];
    if (!sign) return left !== "" && left !== 0;
    let right = value(), first = left;
    if ([first, right].every((v) => v !== "" && !Number.isNaN(Number(v)))) { first = Number(first); right = Number(right); } else if (typeof first !== typeof right) return sign === "<>";
    const text = [first, right].map((v) => String(v).toLowerCase());
    return { "=": text[0] === text[1], "<>": text[0] !== text[1], "<": first < right, ">": first > right, "<=": first <= right, ">=": first >= right, "><": text[0].includes(text[1]), "<<": text[0].startsWith(text[1]), ">>": text[0].endsWith(text[1]) }[sign];
  };
  const single = () => {
    if (is("NOT")) { at++; return !single(); }
    if (parts[at] !== "(") return compare();
    at++;
    const inner = either();
    if (parts[at++] !== ")") throw new Error("open");
    return inner;
  };
  const both = () => { let result = single(); while (is("AND")) { at++; const next = single(); result &&= next; } return result; };
  const either = () => { let result = both(); while (is("OR") || is("XOR")) { const only = is("XOR"); at++; const next = both(); result = only ? result !== next : result || next; } return result; };
  try { return !parts.length || either() || at < parts.length; } catch { return true; }
}

export function readInstaller(files) {
  const streams = new Map(files.filter((file) => file.bytes).map((file) => [file.name, file.bytes])), table = readTables(streams);
  if (!table) return null;
  const properties = new Map([...table("Property")].map((row) => [row.Property, row.Value])), folders = new Map(table("Directory").map((row) => [row.Directory, row]));
  const folder = (key, depth = 0) => {
    if (FOLDERS[key]) return FOLDERS[key];
    const row = folders.get(key), [target] = (row?.DefaultDir ?? "").split(":"), last = target.split("|").pop();
    return !row || depth > 20 ? "" : (row.Directory_Parent && row.Directory_Parent !== key ? folder(row.Directory_Parent, depth + 1) : "") + (last && last !== "." && last !== "SourceDir" ? `${last}\\` : "");
  };
  const fill = (text, depth = 0) => String(text).slice(0, LONGEST).replace(/\[([#!$%~\\]?)([^\[\]]*)\]/g, (whole, mark, key) => {
    if (mark === "#" || mark === "!") return key;
    if (mark === "\\") return key;
    if (mark === "%") return `%${key}%`;
    if (mark) return "";
    return depth < 5 && properties.has(key) ? fill(properties.get(key), depth + 1) : folder(key);
  });
  const order = new Map();
  for (const name of ["InstallUISequence", "InstallExecuteSequence"]) for (const row of table(name)) if (!order.has(row.Action) && holds(row.Condition, properties)) order.set(row.Action, order.size * 1e-6 + row.Sequence + (name === "InstallUISequence" ? 0 : 1e6));
  for (const row of table("ControlEvent")) if (row.Event === "DoAction" && holds(row.Condition, properties) && !order.has(row.Argument)) order.set(row.Argument, 5e5);
  const actions = table("CustomAction").filter((row) => order.has(row.Action)).sort((a, b) => order.get(a.Action) - order.get(b.Action)).slice(0, MOST_ACTIONS);
  const commands = [], scripts = [];
  for (const { Action, Type, Source, Target } of actions) {
    const kind = Type & 0x3f, stored = streams.get(`Binary.${Source}`), script = kind & 1 ? "js" : "vbs";
    if (kind === 51 || kind === 35) properties.set(Source, fill(Target));
    else if (kind === 2) commands.push(`"Binary.${Source}" ${fill(Target)}`);
    else if (kind === 18) commands.push(`"${Source}" ${fill(Target)}`);
    else if (kind === 34) commands.push(fill(Target));
    else if (kind === 50) commands.push(`"${fill(properties.get(Source) ?? "")}" ${fill(Target)}`);
    else if (kind === 1 && stored && !/msi\.dll/i.test(toLatin1(stored))) commands.push(`rundll32.exe "Binary.${Source}",${Target}`);
    else if ((kind === 5 || kind === 6) && stored) scripts.push({ name: `${Action}.${script}`, bytes: stored });
    else if (kind === 37 || kind === 38) scripts.push({ name: `${Action}.${script}`, bytes: new TextEncoder().encode(String(Target).slice(0, LONGEST)) });
    else if (kind === 53 || kind === 54) scripts.push({ name: `${Action}.${script}`, bytes: new TextEncoder().encode(properties.get(Source) ?? "") });
  }
  const lines = commands.map((line) => line.replace(/[\r\n]+/g, " ").trim()).filter((line) => line && line !== '""');
  return { scripts: scripts.filter((s) => s.bytes.length), commands: lines, files: [...scripts.filter((s) => s.bytes.length), ...(lines.length ? [{ name: "install actions.cmd", bytes: new TextEncoder().encode(`@echo off\r\n${lines.join("\r\n")}\r\n`) }] : [])] };
}
