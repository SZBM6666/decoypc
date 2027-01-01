export function settle(run) {
  if (!run.supported || !run.partial) return run;
  const leaks = run.events.filter((e) => e.kind === "leak").map((e) => ({ label: e.title.replace("Tried to send ", ""), destination: e.detail }));
  const opened = run.events.filter((e) => e.kind === "decoy").map((e) => ({ label: e.title.replace("Opened ", "") }));
  const loaded = run.events.some((e) => ["remote-code", "tamper", "smuggled"].includes(e.kind));
  return { ...run, leaks, opened, output: "", memory: "", verdict: leaks.length || (opened.length > 1 && run.runner !== "android" && !/\.(?:apk|apks|xapk|apkm)$/i.test(run.name ?? "")) ? "danger" : opened.length || loaded ? "suspicious" : "nothing" };
}
