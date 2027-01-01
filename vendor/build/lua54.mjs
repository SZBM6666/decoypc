import { build } from "esbuild"; import { readFile } from "node:fs/promises";
const wasm=(await readFile("node_modules/wasmoon/dist/glue.wasm")).toString("base64");
const rep=(s,a,b)=>{ if(!s.includes(a)) throw new Error("missing "+a.slice(0,80)); return s.split(a).join(b); };
await build({ stdin:{contents:'export { LuaWasm } from "wasmoon-dist";',resolveDir:process.cwd()}, bundle:true, format:"esm", minify:true, legalComments:"inline", platform:"browser", outfile:"../lua54.js",
  plugins:[{name:"offline",setup(b){ b.onResolve({filter:/^wasmoon-dist$/},()=>({path:process.cwd()+"/node_modules/wasmoon/dist/index.js"})); b.onResolve({filter:/^(module|url|fs|path)$/},()=>({path:"x",namespace:"none"})); b.onLoad({filter:/.*/,namespace:"none"},()=>({contents:"module.exports={}",loader:"js"}));
  b.onLoad({filter:/wasmoon[\\/]dist[\\/]index\.js$/},async a=>{ let s=await readFile(a.path,"utf8");
    s=rep(s,`(typeof document === 'undefined' && typeof location === 'undefined' ? require('u' + 'rl').pathToFileURL(__filename).href : typeof document === 'undefined' ? location.href : (_documentCurrentScript && _documentCurrentScript.src || new URL('index.js', document.baseURI).href))`,'""');
    s=rep(s,'fa="object"==typeof window,k="function"==typeof importScripts,n="object"==typeof process&&"object"==typeof process.versions&&"string"==typeof process.versions.node','fa=!1,k=!0,n=!1');
    s=rep(s,'k?r=self.location.href:','k?r="":');
    s=rep(s,'if("object"!=typeof window&&"function"!=typeof importScripts)throw Error("not compiled for this environment (did you build to HTML','if(!1)throw Error("not compiled for this environment (did you build to HTML');
    s=rep(s,'return Ra(a).then(d=>WebAssembly.instantiate(d,b))','return WebAssembly.instantiate(Uint8Array.from(atob(LUA_WASM),(x)=>x.charCodeAt(0)),b)');
    s=rep(s,'return "function"!=typeof WebAssembly.instantiateStreaming||','return !0||');
    return {contents:`const LUA_WASM=${JSON.stringify(wasm)};\n`+s,loader:"js"}; }); }}]});
