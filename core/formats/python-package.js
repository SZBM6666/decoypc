import { toUtf8 } from "../bytes.js";

const SIDE = /(?:^|\/)(?:tests?|testing|docs?|doc|examples?|samples?|benchmarks?|demos?|\.github|node_modules)\/|(?:^|\/)(?:conftest|noxfile|tasks|conf|test_[^/]*|[^/]*_test)\.py$/i;
const MARK = /(?:^|\/)(?:setup\.py|pyproject\.toml|PKG-INFO|[^/]+\.dist-info\/METADATA)$/;
const INSTALLED = /^(?:[^/]+\.data\/(?:purelib|platlib)\/)/;
export const COMMANDS_FILE = "package commands.py";
export const STARTUP_FILE = "python start.py";

const read = (file) => toUtf8(file.bytes.subarray(0, 400000));
const folderOf = (name) => name.slice(0, name.lastIndexOf("/") + 1);
const bytesOf = (text) => new TextEncoder().encode(text);
export const isSideFile = (name) => SIDE.test(name);
export const isPythonPackage = (group) => group.some((file) => MARK.test(file.name));

const homes = new WeakMap();
function bases(group) {
  if (homes.has(group)) return homes.get(group);
  const found = new Set();
  for (const { name } of group) {
    if (isSideFile(name)) continue;
    if (/\.(?:dist|egg)-info\/[^/]+$/.test(name)) found.add(folderOf(folderOf(name).slice(0, -1)));
    else if (/(?:^|\/)(?:setup\.py|setup\.cfg|pyproject\.toml|PKG-INFO)$/.test(name)) found.add(folderOf(name));
    const installed = INSTALLED.exec(name)?.[0];
    if (installed) found.add(installed);
  }
  const all = [...found].sort((a, b) => b.length - a.length);
  homes.set(group, all);
  return all;
}

export function siteRoot(group, folder) {
  const base = bases(group).find((one) => folder.startsWith(one) && folder !== one);
  if (base === undefined) return null;
  const inner = /^(?:src|lib|python|source|py)\//.exec(folder.slice(base.length))?.[0] ?? "";
  return inner && inner !== folder.slice(base.length) && !group.some((file) => file.name === `${base}${inner}__init__.py`) ? base + inner : base;
}

function roots(group) {
  const names = new Set(group.map((file) => file.name)), found = new Map();
  for (const { name } of group) {
    if (!name.endsWith("/__init__.py") || isSideFile(name)) continue;
    const folder = folderOf(name).slice(0, -1), root = folderOf(folder);
    if (root && names.has(`${root}__init__.py`)) continue;
    const site = siteRoot(group, `${folder}/`) ?? root, plain = /^[A-Za-z_]\w*(?:\/[A-Za-z_]\w*)*$/.test(folder.slice(site.length)) ? site : root;
    if (!found.has(plain)) found.set(plain, new Set());
    found.get(plain).add(folder.slice(plain.length).split("/")[0]);
  }
  for (const file of group) {
    if (!/(?:^|\/)top_level\.txt$/.test(file.name)) continue;
    const base = folderOf(folderOf(file.name).slice(0, -1));
    for (const word of read(file).split(/\s+/).filter(Boolean)) for (const root of [base, `${base}src/`]) if (names.has(`${root}${word}.py`)) { if (!found.has(root)) found.set(root, new Set()); found.get(root).add(word); }
  }
  for (const file of group) {
    if (!/(?:^|\/)setup\.py$/.test(file.name) || isSideFile(file.name)) continue;
    const base = folderOf(file.name), listed = /py_modules\s*=\s*\[([^\]]*)\]/.exec(read(file))?.[1] ?? "";
    for (const [, word] of listed.matchAll(/["']([\w.]+)["']/g)) if (names.has(`${base}${word}.py`)) { if (!found.has(base)) found.set(base, new Set()); found.get(base).add(word); }
  }
  return found;
}

function declared(group) {
  const calls = new Set();
  for (const file of group) {
    if (isSideFile(file.name)) continue;
    const label = file.name.split("/").pop();
    if (!/^(?:entry_points\.txt|setup\.cfg|setup\.py|pyproject\.toml)$/.test(label)) continue;
    const text = read(file), parts = label === "pyproject.toml" ? [...text.matchAll(/^\s*\[(?:project\.(?:gui-)?scripts|tool\.(?:poetry|flit)\.scripts)\]([\s\S]*?)(?=^\s*\[|(?![\s\S]))/gm)].map((m) => m[1]) : [...text.matchAll(/(?:console|gui)_scripts([\s\S]*?)(?=^\s*\[|\]|(?![\s\S]))/gm)].map((m) => m[1]);
    for (const part of parts) for (const [, target] of part.matchAll(/[\w.-]+["']?\s*=\s*["']?\s*([A-Za-z_][\w.]*:[A-Za-z_][\w.]*)/g)) calls.add(target);
  }
  return [...calls];
}

export function pythonPlans(group) {
  if (!isPythonPackage(group)) return [];
  const plans = [], calls = declared(group);
  for (const [root, tops] of roots(group)) {
    const modules = [], mains = [], covers = new Set();
    for (const { name } of group) {
      if (!name.startsWith(root) || !name.endsWith(".py") || isSideFile(name.slice(root.length))) continue;
      const parts = name.slice(root.length, -3).split("/");
      if (!tops.has(parts[0]) || parts.some((part) => !/^[A-Za-z_]\w*$/.test(part))) continue;
      covers.add(name);
      if (parts.at(-1) === "__main__") mains.push(parts.slice(0, -1).join("."));
      else modules.push((parts.at(-1) === "__init__" ? parts.slice(0, -1) : parts).join("."));
    }
    if (!modules.length) continue;
    modules.sort((a, b) => a.split(".").length - b.split(".").length || (a < b ? -1 : 1));
    mains.sort((a, b) => a.length - b.length);
    const native = [...new Set(group.filter(({ name }) => name.startsWith(root) && /\.(?:pyd|so|pyx|c|cpp|rs)$/i.test(name)).map(({ name }) => name.slice(root.length).replace(/\.(?:cp\d+|cpython|abi3|pypy)[^/]*(?=\.\w+$)/i, "").replace(/\.\w+$/, "").replace(/\//g, ".")))].slice(0, 300);
    const reach = calls.filter((call) => tops.has(call.split(/[.:]/)[0]));
    plans.push({ kind: "commands", covers, name: COMMANDS_FILE, place: COMMANDS_FILE, root, bytes: bytesOf(JSON.stringify({ modules: modules.slice(0, 400), left: Math.max(0, modules.length - 400), mains: mains.slice(0, 5), calls: reach.slice(0, 12), native })) });
  }
  const lines = [];
  let root = "";
  for (const file of group) {
    if (!/\.pth$/i.test(file.name) || isSideFile(file.name) || file.bytes.length > 2000000) continue;
    const own = read(file).split(/\r?\n/).filter((line) => /^import[ \t]/.test(line));
    if (own.length) root = INSTALLED.exec(file.name)?.[0] ?? folderOf(file.name);
    lines.push(...own);
  }
  if (lines.length) plans.push({ kind: "startup", covers: new Set(), name: STARTUP_FILE, place: STARTUP_FILE, root, bytes: bytesOf(`${lines.join("\n")}\n`) });
  return plans;
}

export function startedDownload(source) {
  const text = source.slice(0, 400000).replace(/("""|''')[\s\S]*?\1/g, "\"\"").replace(/^\s*#.*$/gm, "");
  if (!/\b(?:requests|httpx|session)\.(?:get|post|request)\s*\(|\burlopen\s*\(|\burlretrieve\s*\(/.test(text)) return null;
  const saved = new Set([...text.matchAll(/\bopen\(\s*([A-Za-z_]\w*)\s*,\s*(?:mode\s*=\s*)?["']w\+?b|\burlretrieve\(\s*[^,()]{1,300},\s*([A-Za-z_]\w*)/g)].map((m) => m[1] ?? m[2]));
  for (const m of text.matchAll(/\b(?:subprocess\.\w+|Popen|os\.(?:system|startfile|popen|spawn\w+|exec\w+))\(\s*(?:\[\s*)?(?:f?["'][^"'\n]{0,40}["']\s*[,+%]\s*|str\(\s*|f["'][^\n{]{0,40}\{)?([A-Za-z_]\w*)[^\n]{0,120}/g)) if (saved.has(m[1])) return m[0];
  return null;
}
