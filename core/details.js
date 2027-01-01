import { elfDetails, machoDetails } from "./details/binaries.js";
import { apkDetails, archiveDetails, jarDetails, officeDetails, oleDetails, pdfDetails, shortcutDetails, zipDetails } from "./details/containers.js";
import { countBytes, md5, sha, spread, ssdeep, tlsh } from "./details/hashes.js";
import { identify } from "./details/kind.js";
import { peDetails } from "./details/pe.js";

export { authentihash, imphash, md5, ssdeep, tlsh, tlshDistance } from "./details/hashes.js";

async function addFormat(result, bytes, counts, format, archive, attempt) {
  const add = async (key, label, task) => {
    const facts = await attempt(label, task);
    if (!facts) return;
    if (facts.magic) result.magic = facts.magic;
    delete facts.magic;
    result[key] = facts;
  };
  if (format === "pe") return add("pe", "the program structure", () => peDetails(bytes, counts, attempt));
  if (format === "elf") return add("elf", "the program structure", () => elfDetails(bytes));
  if (format === "macho") return add("macho", "the program structure", () => machoDetails(bytes));
  if (format === "pdf") return add("pdf", "the document", () => pdfDetails(bytes));
  if (format === "ole") {
    await add("office", "the document", () => oleDetails(bytes));
    if (result.office) result.type = result.office.kind;
    return;
  }
  if (format === "lnk") return add("shortcut", "the shortcut", () => shortcutDetails(bytes));
  if (archive) {
    if (format === "apk") await add("apk", "the app manifest", () => apkDetails(archive));
    if (format === "jar") await add("jar", "the Java manifest", () => jarDetails(archive));
    if (format === "office") await add("office", "the document properties", () => officeDetails(archive));
    return add("archive", "the file list", () => zipDetails(archive));
  }
  if (["zip", "gzip", "tar", "archive"].includes(format)) return add("archive", "the file list", () => archiveDetails(bytes, format));
}

export async function fileDetails(name, input, { similarity = true } = {}) {
  const bytes = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input ?? 0);
  const unread = [];
  const attempt = async (label, task, otherwise = null) => {
    try {
      return await task();
    } catch {
      unread.push(label);
      return otherwise;
    }
  };
  const digests = [["sha1", "SHA-1"], ["sha256", "SHA-256"]].map(([key, algorithm]) => attempt(algorithm, () => sha(bytes, algorithm)).then((value) => [key, value]));
  const { type, magic, format, archive } = await attempt("the file type", () => identify(bytes), { type: "Unknown file type", magic: "data", format: "data" });
  const counts = countBytes(bytes);
  const { entropy, chi2 } = spread(bytes, counts);
  const result = {
    name: String(name ?? ""), size: bytes.length, type, magic, format, entropy, chi2, md5: md5(bytes), sha1: null, sha256: null,
    ssdeep: similarity && bytes.length ? await attempt("SSDEEP", () => ssdeep(bytes)) : null, tlsh: similarity ? await attempt("TLSH", () => { const digest = tlsh(bytes); return digest && `T1${digest}`; }) : null,
  };
  await addFormat(result, bytes, counts, format, archive, attempt);
  Object.assign(result, Object.fromEntries(await Promise.all(digests)));
  return { ...result, unread };
}
