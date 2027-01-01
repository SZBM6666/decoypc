import { parentPort, workerData } from "node:worker_threads";

const { task, name, bytes, milliseconds, files, parts, replies, purpose, place } = workerData;
try {
  if (task === "run") {
    const { runInFakePc } = await import("../sandbox/run.js");
    const result = await runInFakePc(name, bytes, { milliseconds, files, parts, replies, purpose, place, onMore: (more) => parentPort.postMessage({ more }), onEvent: (event) => parentPort.postMessage({ event }) });
    parentPort.postMessage({ result });
  } else {
    const { predict } = await import("../ai/predict.js");
    parentPort.postMessage({ result: await predict(bytes) });
  }
} catch (error) {
  parentPort.postMessage({ error: String(error?.message ?? error) });
}
process.exit(0);
