import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const folder = process.argv[2];
const output = process.argv[3] ?? new URL("../sevenzip.js", import.meta.url);
if (!folder) throw new Error("Usage: node sevenzip.mjs <folder with js7z.js and js7z.wasm from js7z-st.zip, release v2.5.0> [output]");

const EXPECTED = { "js7z.js": 71946, "js7z.wasm": 1170973 };
const read = async (name) => {
  const data = await readFile(join(folder, name));
  if (data.length !== EXPECTED[name]) throw new Error(`${name} is a different version`);
  return data;
};
const replace = (text, from, to) => {
  if (!text.includes(from)) throw new Error("missing " + from.slice(0, 80));
  return text.split(from).join(to);
};

let glue = (await read("js7z.js")).toString("utf8");
const wasm = await read("js7z.wasm");
glue = replace(glue, 'typeof document!="undefined"?document.currentScript?.src:undefined', "undefined");
glue = replace(glue, 'ENVIRONMENT_IS_WEB=typeof window=="object"', "ENVIRONMENT_IS_WEB=false");
glue = replace(glue, 'ENVIRONMENT_IS_WORKER=typeof WorkerGlobalScope!="undefined"', "ENVIRONMENT_IS_WORKER=false");
glue = replace(glue, 'ENVIRONMENT_IS_NODE=typeof process=="object"&&process.versions?.node&&process.type!="renderer"', "ENVIRONMENT_IS_NODE=false");
glue = replace(glue, 'if(typeof __filename!="undefined"){_scriptName=__filename}else ', "");
const start = glue.indexOf('if(typeof exports==="object"');
if (start < 0) throw new Error("missing export block");
glue = glue.slice(0, start);

const text = `${glue}
let compiled;
export function startSevenZip(options = {}) {
  compiled ??= WebAssembly.compile(Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0)));
  return new Promise((resolve, reject) => {
    const instantiateWasm = (imports, done) => { compiled.then((module) => WebAssembly.instantiate(module, imports)).then((instance) => done(instance), reject); return {}; };
    JS7z({ print() {}, printErr() {}, ...options, instantiateWasm }).then(resolve, reject);
  });
}
const WASM = "${wasm.toString("base64")}";
`;
await writeFile(output, text);
console.log(createHash("sha256").update(text).digest("hex"), text.length);
