import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync, gunzipSync } from "node:zlib";

export const SOURCES = {
  reversinglabs: { archive: "https://codeload.github.com/reversinglabs/reversinglabs-yara-rules/tar.gz/refs/heads/develop", author: "ReversingLabs", licence: "MIT" },
  detection: { archive: "https://codeload.github.com/ditekshen/detection/tar.gz/refs/heads/master", author: "ditekSHen", licence: "BSD-2-Clause" },
  trellix: { archive: "https://codeload.github.com/advanced-threat-research/Yara-Rules/tar.gz/refs/heads/master", author: "Trellix ARC", licence: "Apache-2.0" },
  elceef: { archive: "https://codeload.github.com/elceef/yara-rulz/tar.gz/refs/heads/main", author: "Marcin Ulikowski", licence: "MIT" },
  volexity: { archive: "https://codeload.github.com/volexity/threat-intel/tar.gz/refs/heads/main", author: "Volexity", licence: "BSD-2-Clause" },
  capa: { archive: "https://codeload.github.com/mandiant/capa-rules/tar.gz/refs/heads/master", author: "Mandiant", licence: "Apache-2.0" },
  eset: { archive: "https://codeload.github.com/eset/malware-ioc/tar.gz/refs/heads/master", author: "ESET", licence: "BSD-2-Clause" },
  talos: { archive: "https://codeload.github.com/Cisco-Talos/IOCs/tar.gz/refs/heads/main", author: "Cisco Talos", licence: "CC0-1.0" },
  unit42: { archive: "https://codeload.github.com/pan-unit42/iocs/tar.gz/refs/heads/master", author: "Palo Alto Networks Unit 42", licence: "MIT" },
};

export function* readTar(path) {
  const data = gunzipSync(readFileSync(path));
  const field = (from, to) => data.toString("utf8", from, to).replace(/\0[\s\S]*$/, "");
  let longName = null;
  for (let at = 0; at + 512 <= data.length && data[at];) {
    const size = parseInt(field(at + 124, at + 136), 8) || 0;
    const type = String.fromCharCode(data[at + 156]);
    const body = data.subarray(at + 512, at + 512 + size);
    if (type === "x") longName = /\d+ path=([^\n]*)/.exec(body.toString())?.[1] ?? null;
    else if (type !== "g") {
      const folder = field(at + 345, at + 500);
      if (type !== "5") yield { name: longName ?? (folder ? `${folder}/${field(at, at + 100)}` : field(at, at + 100)), body };
      longName = null;
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

export function openSource(name, folder) {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${name}.tgz`);
  if (!existsSync(path)) {
    const proxy = process.env.FEED_PROXY ? ["-x", process.env.FEED_PROXY] : [];
    const { status } = spawnSync("curl", ["-sL", "--fail", ...proxy, "-o", `${path}.part`, SOURCES[name].archive], { stdio: "inherit" });
    if (status !== 0) throw new Error(`Could not download ${name}`);
    renameSync(`${path}.part`, path);
  }
  return [...readTar(path)];
}

export const packJson = (value) => deflateRawSync(Buffer.from(JSON.stringify(value)), { level: 9 }).toString("base64");
