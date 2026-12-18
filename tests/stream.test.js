"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");
const loader = fs.readFileSync(require.resolve("../scripts/stream.js"), "utf8");

function setup(status = 200) {
  const files = {"assets.epk":"data/a/assets.epk", "sounds.epk":"data/s/sounds.epk",
    "classes.wasm":"data/c/classes.wasm.gz.bin", "mesh-worker.wasm":"data/m/mesh-worker.wasm.gz.bin",
    "server-worker.wasm":"data/w/server-worker.wasm.gz.bin"};
  const calls = [];
  const original = async (url, init) => {
    calls.push({ url, init });
    return new Response(gzipSync(Buffer.from([0,97,115,109,1,0,0,0])), {status});
  };
  const window = {fetch: original, __eaglerInlineWorkerBlobURL:"blob:worker",
    eaglercraftXOpts: {assetsURI:[{url:"assets.epk?v=old"},{url:"sounds.epk"},{url:"custom.epk"}]}};
  const document = {baseURI:"https://example.org/project-stellar-bloom/?lite"};
  vm.runInNewContext(loader, {window, document, files, URL, Map, Response, DecompressionStream});
  return {window, original, calls};
}
test("all three wasm streams compile and release the fetch wrapper",async () => {
  const {window, calls, original} = setup();
  for (const name of ["classes","mesh-worker","server-worker"]) {
    await WebAssembly.compileStreaming(window.fetch(name+".wasm?v=abc"));
    assert(calls.at(-1).url.endsWith("/"+name+".wasm.gz.bin"));
    assert.equal(calls.at(-1).init.cache,"force-cache");
  }
  window.__eagReleaseInlineWasm();
  assert.equal(window.fetch,original);
});
test("absolute pack links work in the worker and custom packs stay unchanged", () => {
  const {window} = setup();
  window.__eagPrepareInlineAssets();
  assert.deepEqual(window.eaglercraftXOpts.assetsURI.map(item=>item.url), [
    "https://example.org/project-stellar-bloom/data/a/assets.epk",
    "https://example.org/project-stellar-bloom/data/s/sounds.epk","custom.epk"]);
  assert.equal(window.__eaglerWasmServerWorkerBootstrapURL,"blob:worker");
});
test("unrelated requests pass through and failed downloads report status",async () => {
  const {window, calls} = setup(404);
  const external = "https://other.example/classes.wasm";
  await window.fetch(external);
  assert.equal(calls[0].url,external);
  await assert.rejects(window.fetch("classes.wasm"), /404/);
});
