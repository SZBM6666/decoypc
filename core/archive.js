import { inflate, toUtf8 } from "./bytes.js";

const MAX_FILES = 4000;
const MAX_TOTAL = 400 * 1024 * 1024;

export async function unzip(bytes, { maxFiles = MAX_FILES, room = MAX_TOTAL, ignoreLocks = false } = {}) {
  const maxTotal = room;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) return { files: [], damaged: true };
  const result = { files: [], encrypted: 0, skipped: 0, size: 0 };
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let i = 0; i < view.getUint16(end + 10, true); i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) { result.damaged = true; break; }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = toUtf8(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!size && name.endsWith("/")) continue;
    if (flags & 1 && ignoreLocks) result.fakeLocks = true;
    else if (flags & 1) { result.encrypted++; result.files.push({ name, bytes: null }); continue; }
    if (result.files.length >= maxFiles || total + size > maxTotal || local + 30 > bytes.length) { result.skipped++; continue; }
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + packed);
    try {
      const content = method === 0 ? data : method === 8 ? await inflate(data, "deflate-raw", maxTotal - total) : null;
      if (!content) { result.skipped++; continue; }
      total += content.length;
      result.files.push({ name, bytes: content });
    } catch {
      result.skipped++;
    }
  }
  result.size = total;
  return result;
}
