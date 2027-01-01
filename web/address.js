const RULES = [
  [/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/, (m) => `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3].replace(/[?#].*$/, "")}`],
  [/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/?#]+?)(?:\.git)?\/?(?:[?#].*)?$/, (m) => (/^(?:orgs|topics|sponsors|marketplace|features)$/.test(m[1]) ? null : `https://codeload.github.com/${m[1]}/${m[2]}/zip/HEAD`)],
  [/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/tree\/([^?#]+?)\/?(?:[?#].*)?$/, (m) => (m[3].includes("/") ? null : `https://codeload.github.com/${m[1]}/${m[2]}/zip/${m[3]}`)],
  [/^https?:\/\/gist\.github\.com\/([^/]+)\/([0-9a-f]+)\/?(?:[?#].*)?$/, (m) => `https://gist.githubusercontent.com/${m[1]}/${m[2]}/raw`],
  [/^(https?:\/\/gitlab\.com\/.+)\/-\/blob\/(.+)$/, (m) => `${m[1]}/-/raw/${m[2]}`],
  [/^https?:\/\/(?:www\.)?pastebin\.com\/(?!raw\/)([A-Za-z0-9]{8})\/?$/, (m) => `https://pastebin.com/raw/${m[1]}`],
  [/^https?:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/, (m) => `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`],
  [/^https?:\/\/(?:www\.)?pixeldrain\.com\/u\/(\w+)/, (m) => `https://pixeldrain.com/api/file/${m[1]}?download`],
];

export function readAddress(text) {
  const trimmed = String(text ?? "").trim().replace(/^<|>$/g, "");
  if (!trimmed || /\s/.test(trimmed)) return null;
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : /^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?::\d+)?\/\S*$/i.test(trimmed) ? `https://${trimmed}` : null;
  if (!full) return null;
  let url;
  try { url = new URL(full); } catch { return null; }
  if (url.username || url.password) return null;
  for (const [pattern, make] of RULES) {
    const found = url.href.match(pattern);
    const direct = found && make(found);
    if (direct) return direct;
  }
  if (/(?:^|\.)dropbox\.com$/.test(url.hostname)) url.searchParams.set("dl", "1");
  return url.href;
}

export function nameOfDownload({ url, name }) {
  let last = name;
  if (!last) {
    const { pathname, hostname } = new URL(url);
    last = pathname.split("/").filter(Boolean).pop() ?? hostname;
    try { last = decodeURIComponent(last); } catch { last = String(last); }
  }
  return last.replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\\/:*?"<>|]/g, "_").slice(-120) || "download";
}

export function nameInHeader(header) {
  if (!header) return "";
  const long = header.match(/filename\*\s*=\s*(?:utf-8|iso-8859-1)''([^;]+)/i)?.[1];
  if (long) try { return decodeURIComponent(long.trim()); } catch { return long; }
  return (header.match(/filename\s*=\s*"((?:[^"\\]|\\.)*)"/i)?.[1] ?? header.match(/filename\s*=\s*([^;]+)/i)?.[1] ?? "").replace(/\\(.)/g, "$1").trim();
}

const start = (bytes) => new TextDecoder("utf-8").decode(bytes.subarray(0, 4096)).replace(/^\ufeff/, "").replace(/<!--[\s\S]*?-->/g, "").trimStart();
export const isWebPage = (bytes, name) => !/\.(?:html?|xhtml|hta|svg)$/i.test(name) && /^(?:<\?xml[^>]*>\s*)?<(?:!doctype\s+html|html|head|body|meta|title|script)\b/i.test(start(bytes));

export function linkInside(bytes, address) {
  if (!/(?:^|\.)mediafire\.com$/.test(new URL(address).hostname)) return null;
  const text = new TextDecoder().decode(bytes);
  const coded = text.match(/data-scrambled-url="([A-Za-z0-9+/=]+)"/)?.[1];
  if (coded) try { const url = atob(coded); if (/^https:\/\/download\d*\.mediafire\.com\//.test(url)) return url; } catch { return null; }
  return text.match(/https:\/\/download\d*\.mediafire\.com\/[^"'\s<>]+/)?.[0] ?? null;
}
