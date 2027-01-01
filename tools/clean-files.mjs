import { readFileSync } from "node:fs";
import { analyze } from "../core/analyze.js";

export async function* cleanFiles(lists) {
  for (const list of lists) {
    for (const path of readFileSync(list, "utf8").split(/\r?\n/).filter(Boolean)) {
      let bytes;
      try { bytes = new Uint8Array(readFileSync(path)); } catch { continue; }
      if (bytes.length > 200e6) continue;
      const inner = [];
      const outer = path.split(/[\\/]/).pop();
      try { await analyze(outer, bytes, { withoutEngine: true, onFile: (file) => { if (file.path !== outer && file.bytes.length < 60e6) inner.push(file.bytes); } }); } catch {}
      yield bytes;
      yield* inner;
    }
  }
}
