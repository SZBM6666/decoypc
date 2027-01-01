export function readTables(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), utf8 = new TextDecoder();
  if (utf8.decode(bytes.subarray(0, 15)) !== "SQLite format 3") return {};
  const size = view.getUint16(16) === 1 ? 65536 : view.getUint16(16);
  const varint = (at) => { let value = 0; for (let i = 0; i < 9; i++) { const b = bytes[at + i]; if (i === 8) return [value * 256 + b, at + 9]; value = value * 128 + (b & 127); if (b < 128) return [value, at + i + 1]; } return [value, at + 9]; };
  const binary = (data) => { let text = ""; for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192)); return text; };
  const whole = (at, length) => { if (length <= size - 35) return bytes.subarray(at, at + length); const least = Math.floor((size - 12) * 32 / 255) - 23, most = least + (length - least) % (size - 4), near = most <= size - 35 ? most : least, out = new Uint8Array(length); out.set(bytes.subarray(at, at + near)); let next = view.getUint32(at + near), done = near; for (let i = 0; next && done < length && i < 10000; i++) { const from = (next - 1) * size, part = bytes.subarray(from + 4, from + Math.min(size, 4 + length - done)); out.set(part, done); done += part.length; next = view.getUint32(from); } return out; };
  const record = (data, id) => {
    const held = new DataView(data.buffer, data.byteOffset, data.byteLength), read = (at) => { let value = 0; for (let i = 0; i < 9; i++) { const b = data[at + i]; value = value * 128 + (b & 127); if (b < 128) return [value, at + i + 1]; } return [value, at + 9]; };
    let [top, at] = read(0), body = top; const out = [];
    while (at < top) {
      let type; [type, at] = read(at);
      if (type === 0) out.push(null);
      else if (type <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][type]; let value = data[body] >= 128 ? -1 : 0; for (let i = 0; i < n; i++) value = value * 256 + data[body + i]; out.push(value); body += n; } else if (type === 7) { out.push(held.getFloat64(body)); body += 8; } else if (type === 8 || type === 9) out.push(type - 8);
      else { const n = (type - 12) >> 1, part = data.subarray(body, body + n); out.push(type % 2 ? utf8.decode(part) : { blob: binary(part) }); body += n; }
    }
    return { id, out };
  };
  const rows = (page, list = [], depth = 0) => {
    if (depth > 12 || list.length > 2000 || page < 1 || page * size > bytes.length + size) return list;
    const start = (page - 1) * size, top = start + (page === 1 ? 100 : 0), kind = bytes[top], count = view.getUint16(top + 3);
    for (let i = 0; i < count && list.length < 2000; i++) {
      const cell = start + view.getUint16(top + (kind === 5 ? 12 : 8) + i * 2);
      if (kind === 5) rows(view.getUint32(cell), list, depth + 1);
      else if (kind === 13) { const [length, a] = varint(cell), [id, b] = varint(a); list.push(record(whole(b, length), id)); }
    }
    if (kind === 5) rows(view.getUint32(top + 8), list, depth + 1);
    return list;
  };
  const tables = {};
  for (const { out: [type, name, , page, sql] } of rows(1)) {
    if (type !== "table" || typeof sql !== "string") continue;
    const parts = []; let depth = 0, part = "";
    for (const c of sql.slice(sql.indexOf("(") + 1, sql.lastIndexOf(")"))) { if (c === "(") depth++; if (c === ")") depth--; if (c === "," && !depth) { parts.push(part); part = ""; } else part += c; }
    const columns = [...parts, part].map((x) => x.trim()).filter((x) => !/^(?:primary|unique|foreign|check|constraint)\b/i.test(x)), own = columns.findIndex((x) => /\binteger\s+primary\s+key\b/i.test(x));
    tables[name.toLowerCase()] = { columns: columns.map((x) => x.replace(/^["'`[]?([\w$]+)[\s\S]*$/, "$1")), rows: rows(page).map(({ id, out }) => { if (own >= 0 && out[own] === null) out[own] = id; return out; }) };
  }
  return tables;
}
