import { spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { createGzip, createInflateRaw } from "node:zlib";
import { fingerprints, shapeOfDatasetRow } from "../core/engine/resemblance.js";

const BASE = "https://huggingface.co/datasets/joyce8/EMBER2024/resolve/main/";
const proxy = process.env.FEED_PROXY ? ["-x", process.env.FEED_PROXY] : [];

const fetchRange = (name, from, to) => spawn("curl", ["-sL", "--fail", "--retry", "12", "--retry-all-errors", "--retry-delay", "8", ...proxy, "-r", `${from}-${to}`, BASE + name], { stdio: ["ignore", "pipe", "inherit"] });

async function readRange(name, from, to) {
  const parts = [];
  for await (const part of fetchRange(name, from, to).stdout) parts.push(part);
  return Buffer.concat(parts);
}

async function remoteSize(name) {
  let head = "";
  for await (const part of spawn("curl", ["-sIL", "--fail", "--retry", "12", "--retry-all-errors", "--retry-delay", "8", ...proxy, BASE + name]).stdout) head += part;
  return Math.max(...[...head.matchAll(/^(?:content-length|x-linked-size):\s*(\d+)/gim)].map((m) => Number(m[1])));
}

export async function listMembers(name) {
  const size = await remoteSize(name);
  const tail = await readRange(name, Math.max(0, size - 200000), size - 1);
  const end = tail.lastIndexOf("PK\x05\x06", undefined, "latin1");
  const large = tail.lastIndexOf("PK\x06\x06", undefined, "latin1");
  const count = large >= 0 ? Number(tail.readBigUInt64LE(large + 32)) : tail.readUInt16LE(end + 10);
  const start = large >= 0 ? Number(tail.readBigUInt64LE(large + 48)) : tail.readUInt32LE(end + 16);
  let at = start - (size - tail.length);
  const members = [];
  for (let i = 0; i < count; i++) {
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((o) => tail.readUInt16LE(at + o));
    const member = { name: tail.toString("utf8", at + 46, at + 46 + nameLength), packed: tail.readUInt32LE(at + 20), size: tail.readUInt32LE(at + 24), offset: tail.readUInt32LE(at + 42) };
    for (let extra = at + 46 + nameLength; extra < at + 46 + nameLength + extraLength; extra += 4 + tail.readUInt16LE(extra + 2)) {
      if (tail.readUInt16LE(extra) !== 1) continue;
      let field = extra + 4;
      for (const key of ["size", "packed", "offset"]) if (member[key] === 0xffffffff) { member[key] = Number(tail.readBigUInt64LE(field)); field += 8; }
    }
    members.push(member);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return members;
}

export async function* readRows(name, member) {
  const head = await readRange(name, member.offset, member.offset + 29);
  const from = member.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  const inflate = createInflateRaw({ chunkSize: 1 << 20 });
  const source = fetchRange(name, from, from + member.packed - 1);
  source.stdout.on("error", (error) => inflate.destroy(error));
  source.stdout.pipe(inflate);
  let rest = [];
  for await (const chunk of inflate) {
    let start = 0;
    for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, start)) {
      rest.push(chunk.subarray(start, end));
      const line = rest.length === 1 ? rest[0] : Buffer.concat(rest);
      rest = [];
      start = end + 1;
      if (line.length) yield JSON.parse(line);
    }
    rest.push(chunk.subarray(start));
  }
  const line = Buffer.concat(rest);
  if (line.length) yield JSON.parse(line);
}

export function shrinkRow(row, capabilityId) {
  const small = { h: row.sha256, y: row.label, r: Number(row.detection_ratio.split("/")[0]), w: row.week_id, t: row.tlsh?.replace(/^T1/, "") ?? "" };
  if (row.family) { small.f = row.family; small.c = row.family_confidence; }
  if (row.behavior?.length) small.b = row.behavior;
  if (row.packer?.length) small.p = row.packer;
  if (row.header?.coff && row.header.optional) small.k = fingerprints(shapeOfDatasetRow(row)).map(({ kind, key }) => kind[0] + key.toString(36));
  if (row.authenticode?.num_certs) small.s = 1;
  if (row.caps?.length) small.a = row.caps.map((c) => capabilityId(c.Capability));
  return small;
}

if (process.argv[1]?.endsWith("ember.mjs")) {
  os.setPriority(10);
  const [folder, ...jobs] = process.argv.slice(2);
  const dictionary = join(folder, "capabilities.json");
  const names = existsSync(dictionary) ? JSON.parse(readFileSync(dictionary, "utf8")) : [];
  const ids = new Map(names.map((name, i) => [name, i]));
  const capabilityId = (name) => { if (!ids.has(name)) { ids.set(name, names.length); names.push(name); } return ids.get(name); };
  for (const job of jobs) {
    const [name, step = "1", start = "0"] = job.split(":");
    const members = (await listMembers(`${name}.zip`)).filter((_, i) => i % Number(step) === Number(start));
    for (const member of members) {
      const target = join(folder, `${member.name}.gz`);
      if (existsSync(target)) continue;
      const rows = new Map();
      try {
        for await (const row of readRows(`${name}.zip`, member)) {
          const small = shrinkRow(row, capabilityId);
          const twin = rows.get(small.h);
          if (twin?.a && small.a) small.a = [...new Set([...twin.a, ...small.a])];
          rows.set(small.h, { ...twin, ...small });
        }
      } catch (error) { console.error(member.name, error.message); continue; }
      const lines = [...rows.values()].map((row) => JSON.stringify(row));
      const gzip = createGzip();
      const saved = new Promise((done) => gzip.pipe(createWriteStream(target)).on("finish", done));
      gzip.end(lines.join("\n"));
      await saved;
      writeFileSync(dictionary, JSON.stringify(names));
      console.log(member.name, lines.length);
    }
  }
}
