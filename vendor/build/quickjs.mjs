import { build } from "esbuild";

await build({
  stdin: {
    contents: `import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-singlefile-browser-release-sync";
export const loadQuickJs = () => newQuickJSWASMModuleFromVariant(variant);`,
    resolveDir: process.cwd(),
  },
  bundle: true, format: "esm", minify: true, legalComments: "inline", platform: "browser", outfile: "../quickjs.js",
});
