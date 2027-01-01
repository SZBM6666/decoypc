let frame;
let count = 0;

function start() {
  frame ??= new Promise((done, fail) => {
    const node = document.createElement("iframe");
    node.hidden = true;
    node.title = "Helper that downloads code from an address you chose";
    node.src = new URL("follow.html", import.meta.url).href;
    const timer = setTimeout(() => { frame = null; node.remove(); fail(new Error("The helper did not start.")); }, 10000);
    addEventListener("message", function ready(event) {
      if (event.source !== node.contentWindow || event.origin !== location.origin || !event.data?.ready) return;
      clearTimeout(timer);
      removeEventListener("message", ready);
      done(node.contentWindow);
    });
    document.body.append(node);
  });
  return frame;
}

async function ask(url, whole, quiet, onProgress) {
  const helper = await start();
  const id = ++count;
  return new Promise((done, fail) => {
    let timer;
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => finish({ problem: "The server did not answer in time." }), quiet); };
    const listen = (event) => {
      if (event.source !== helper || event.origin !== location.origin || event.data?.id !== id) return;
      if (event.data.done || event.data.problem) return finish(event.data);
      if (whole) wait();
      onProgress(event.data.size, event.data.length);
    };
    const finish = (answer) => {
      clearTimeout(timer);
      removeEventListener("message", listen);
      if (answer.problem) fail(new Error(answer.problem));
      else if (answer.status >= 400) fail(new Error(whole ? `The server refused to give the file (error ${answer.status}).` : `The server refused to give the code (error ${answer.status}). Some only answer to the game itself.`));
      else if (!answer.bytes?.length) fail(new Error("The server sent an empty answer."));
      else done(answer);
    };
    wait();
    addEventListener("message", listen);
    helper.postMessage({ id, url, whole }, location.origin);
  });
}

export const download = async (url) => (await ask(url, false, 60000, () => {})).bytes;
export const downloadFile = (url, onProgress) => ask(url, true, 60000, onProgress);
