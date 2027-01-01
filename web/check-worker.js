import { analyze } from "../core/analyze.js";
import { checkFiles } from "../core/files.js";

self.onmessage = async ({ data }) => {
  try {
    if (data.memory !== undefined) {
      const report = await analyze("memory.txt", new TextEncoder().encode(data.memory), data.program ? { memoryOf: data.program } : {});
      self.postMessage({ type: "memory", report });
      return;
    }
    const { report, tree, programs, programsLeft } = await checkFiles(data.name, data.bytes, { passwords: data.passwords, limit: 6, onProgress: async (name) => self.postMessage({ type: "progress", name }) });
    self.postMessage({ type: "report", report, tree, inside: programs, left: programsLeft });
  } catch (error) {
    self.postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};
