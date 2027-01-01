import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const from = process.argv[2] ?? "node_modules/pyodide/";
const to = new URL("../pyodide/", import.meta.url);
await mkdir(to, { recursive: true });

const once = (text, search, put, times = 1) => {
  const parts = text.split(search);
  if (parts.length !== times + 1) throw new Error(`expected ${times} x ${search}, found ${parts.length - 1}`);
  return parts.join(put);
};
const pack = async (name, out) => writeFile(new URL(out, to), `export default "${gzipSync(await readFile(from + name), { level: 9 }).toString("base64")}";\n`);

await pack("pyodide.asm.wasm", "wasm.js");
await pack("python_stdlib.zip", "stdlib.js");

let core = await readFile(from + "pyodide.asm.mjs", "utf8");
core = once(core, "eval(UTF8ToString(ptr))", "blockedEval()", 3);
core = once(core, "eval(data);loadDone()", "blockedEval();loadDone()");
core = once(core, "async function _createPyodideModule", "function blockedEval() { throw new Error(\"blocked\"); }\nasync function _createPyodideModule");
await writeFile(new URL("pyodide.asm.mjs", to), core);

let loader = await readFile(from + "pyodide.mjs", "utf8");
loader = loader.replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n");
await writeFile(new URL("pyodide.mjs", to), loader);
