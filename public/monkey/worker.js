// Runs the interpreter off the main thread so a runaway Monkey program can be
// terminated without freezing the page.
importScripts("/monkey/wasm_exec.js");

let printed = "";
const decoder = new TextDecoder();
globalThis.fs.writeSync = (_fd, buffer) => {
  printed += decoder.decode(buffer);
  return buffer.length;
};

const go = new Go();

WebAssembly.instantiateStreaming(fetch("/monkey/monkey.wasm"), go.importObject)
  .then(({ instance }) => {
    go.run(instance).finally(() => postMessage({ type: "dead" }));
    postMessage({ type: "ready" });
  })
  .catch(() => postMessage({ type: "dead" }));

onmessage = ({ data }) => {
  printed = "";
  const { kind, text } = globalThis.monkeyRun(data.source);
  postMessage({ type: "result", id: data.id, kind, text, printed: printed.trim() });
};
