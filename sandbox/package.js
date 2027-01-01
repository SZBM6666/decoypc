const SCRIPT = /\.(?:lua|luau|js|cjs|mjs|jse|py|pyw|exe|scr|com|ps1|bat|cmd|vbs|vbe|hta|wsf)$/i;
const LIBRARY = /(?:^|\/)node_modules\/|(?:^|\/)(?:jquery|vue|react|bootstrap|popper|three|gsap|chart|lodash|moment|tailwind)[^/]*\.js$|\.min\.js$/i;
const MANIFEST = /(?:^|\/)(?:fxmanifest|__resource)\.lua$/i;
const MAX_SHARED = 40 * 1024 * 1024;
const MAX_PROGRAMS = 8;

const folderOf = (path) => path.slice(0, path.lastIndexOf("/") + 1);
const latin1 = new TextDecoder("latin1");
const decode = (bytes) => latin1.decode(bytes);
const pattern = (glob) => new RegExp("^" + glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0001").replace(/\*/g, "[^/]*").replace(/\u0001/g, ".*") + "$", "i");

function listed(manifest, kind) {
  const plain = manifest.replace(/--\[\[[\s\S]*?\]\]/g, "").replace(/--[^\n]*/g, "");
  const found = [];
  for (const block of plain.matchAll(new RegExp(`\\b${kind}_scripts?\\s*(?:\\(\\s*)?(\\{[^}]*\\}|["'][^"']*["'])`, "g"))) {
    for (const entry of block[1].matchAll(/["']([^"']+)["']/g)) if (!entry[1].startsWith("@")) found.push(entry[1].replace(/^\.?\//, ""));
  }
  return found;
}

export function neighbours(files, root) {
  const near = files.filter((f) => f.bytes && f.name.startsWith(root)).sort((a, b) => a.bytes.length - b.bytes.length);
  const picked = [];
  let total = 0;
  for (const file of near) {
    if (total + file.bytes.length > MAX_SHARED || picked.length >= 1500) break;
    total += file.bytes.length;
    picked.push({ name: file.name.slice(root.length), bytes: file.bytes });
  }
  return picked;
}

const interest = ({ name, bytes }) => {
  if (/\.(?:exe|scr|com)$/i.test(name)) return 100 - name.split("/").length;
  let score = 0;
  if (/(?:^|\/)(?:index|main|app|init|start|setup|install|loader|server|sv_)[^/]*$/i.test(name)) score += 20;
  if (/\b(?:load|loadstring|eval|Function|string\.char|fromCharCode|LoadResourceFile|exec|child_process|PerformHttpRequest|HttpGet|Invoke-Expression|iex|DownloadString|DownloadFile|EncodedCommand|CreateObject|curl|powershell)\b/.test(decode(bytes.subarray(0, 400000)))) score += 30;
  return score - name.split("/").length;
};

export function planRuns(files) {
  const usable = files.filter((f) => f.bytes);
  const plans = [];
  const covered = new Set();
  for (const manifest of usable.filter((f) => MANIFEST.test(f.name)).slice(0, 20)) {
    const root = folderOf(manifest.name);
    const text = decode(manifest.bytes);
    const inside = usable.filter((f) => f.name.startsWith(root));
    const pick = (kinds) => {
      const chosen = [];
      for (const kind of kinds) for (const glob of listed(text, kind)) for (const file of inside) {
        if (pattern(glob).test(file.name.slice(root.length)) && !chosen.includes(file)) chosen.push(file);
      }
      return chosen;
    };
    const label = root.split("/").filter(Boolean).pop() ?? "script";
    const shared = neighbours(usable, root);
    for (const [side, kinds] of [["server", ["shared", "server"]], ["client", ["shared", "client"]]]) {
      const parts = pick(kinds);
      const lua = parts.filter((f) => /\.lua$/i.test(f.name));
      if (lua.length) plans.push({ name: `${label} (${side}).lua`, bytes: lua[0].bytes, parts: lua.map((f) => ({ name: f.name.slice(root.length), bytes: f.bytes })), files: shared, order: side === "server" ? 60 : 25 });
      for (const file of lua) covered.add(file.name);
    }
  }
  for (const file of usable) {
    if (!SCRIPT.test(file.name) || covered.has(file.name) || MANIFEST.test(file.name) || LIBRARY.test(file.name)) continue;
    plans.push({ name: file.name.split("/").pop(), bytes: file.bytes, root: folderOf(file.name), order: interest(file) });
  }
  const chosen = plans.sort((a, b) => b.order - a.order).slice(0, MAX_PROGRAMS);
  return {
    programs: chosen.map(({ order, root, files: near, ...plan }) => ({ ...plan, bytes: plan.bytes.slice(), files: near ?? neighbours(usable, root) })),
    left: plans.length - chosen.length,
  };
}
