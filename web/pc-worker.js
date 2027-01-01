import { runInFakePc } from "../sandbox/run.js";

self.onmessage = async ({ data }) => {
  try {
    const result = await runInFakePc(data.name, data.bytes, {
      milliseconds: data.milliseconds,
      files: data.files,
      parts: data.parts,
      replies: data.replies,
      purpose: data.purpose,
      place: data.place,
      onMore: (milliseconds) => self.postMessage({ type: "more", milliseconds }),
      onEvent: (event) => self.postMessage({ type: "event", event }),
      pause: () => new Promise((resolve) => setTimeout(resolve, 0)),
    });
    self.postMessage({ type: "result", result });
  } catch (error) {
    self.postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};
