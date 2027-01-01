const outside = process;
const chunks = [];
for await (const chunk of outside.stdin) chunks.push(chunk);
const job = JSON.parse(Buffer.concat(chunks).toString());
const unpack = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const say = (value) => new Promise((done) => outside.stdout.write(`${JSON.stringify(value)}\n`, done));
await new Response(new Blob(["ready"]).stream()).arrayBuffer();
const leave = outside.exit.bind(outside);

for (const name of ["process", "WebSocket", "EventSource", "navigator"]) Object.defineProperty(globalThis, name, { value: undefined, configurable: true, writable: true });
globalThis.WorkerGlobalScope = class { static [Symbol.hasInstance]() { return true; } };
globalThis.self = globalThis;
globalThis.location = new URL("https://fake-pc.invalid/");
globalThis.fetch = async () => { throw new Error("blocked"); };
globalThis.insideJail = true;
const { runInFakePc } = await import("./run.js");
let answer;
try {
  answer = await runInFakePc(job.name, unpack(job.bytes), {
    milliseconds: job.milliseconds,
    purpose: job.purpose,
    place: job.place,
    args: job.args,
    files: job.files.map(([name, bytes]) => ({ name, bytes: unpack(bytes) })),
    replies: job.replies && new Map(job.replies.map(([url, text, binary]) => [url, binary ? unpack(text) : text])),
  });
} catch (error) {
  answer = { failed: String(error?.message ?? error).slice(0, 500) };
}
await say(answer);
leave(0);
