// Injected by package-pages.js before TeaVM. Only intercept the three exact
// local module URLs. Other fetches (including resource packs) stay native.
window.__eaglerWasmServerWorkerBootstrapURL = window.__eaglerInlineWorkerBlobURL;
window.__eagPrepareInlineAssets = function () {
  for (const entry of window.eaglercraftXOpts.assetsURI) {
    const name = entry.url.split("?")[0];
    if (name === "assets.epk" || name === "sounds.epk") {
      entry.url = new URL(files[name], document.baseURI).href;
    }
  }
};
const originalFetch = window.fetch;
const nativeFetch = originalFetch.bind(window);
const modules = new Map();
for (const [name,file] of Object.entries(files)) {
  if (name.endsWith(".wasm")) modules.set(new URL(name, document.baseURI).href, file);
}
window.fetch = function (input, init) {
  if (typeof input !== "string" || init?.method && init.method !== "GET") return nativeFetch(input, init);
  const file = modules.get(new URL(input.split(/[?#]/)[0], document.baseURI).href);
  if (!file) return nativeFetch(input, init);
  return nativeFetch(file, {...init, cache:"force-cache"}).then(response => {
    if (!response.ok) throw new Error("Could not load " + file + " (" + response.status + ")");
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream, {headers: {"Content-Type":"application/wasm"}});
  });
};
window.__eagReleaseInlineWasm = function () {
  window.fetch = originalFetch;
};
