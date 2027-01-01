self.onmessage = async ({ data }) => {
  try {
    const { predict } = await import("../ai/predict.js");
    self.postMessage({ type: "result", result: await predict(data.bytes) });
  } catch (error) {
    self.postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};
