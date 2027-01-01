import { fileDetails, ssdeep, tlsh } from "../core/details.js";

self.onmessage = async ({ data: { name, bytes } }) => {
  try {
    const details = await fileDetails(name, bytes, { similarity: false });
    self.postMessage({ details });
    const fuzzy = tlsh(bytes);
    self.postMessage({ similar: { ssdeep: ssdeep(bytes), tlsh: fuzzy && `T1${fuzzy.replace(/^T1/, "")}` } });
  } catch (error) {
    self.postMessage({ error: String(error?.message ?? error) });
  }
};
