"use strict";
// Convert the standalone artifact to a streaming web build. Keep the download
// intact for file:// users. Refuse to deploy if the pinned wrapper changes.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const assert = require("node:assert/strict");
const out = process.argv[2];
const index = path.join(out, "index.html");
const html = fs.readFileSync(index, "utf8");
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const manifest = Object.create(null);
const names = {
  "wasm-br": "classes.wasm", "mesh-wasm-br": "mesh-worker.wasm",
  "server-wasm-br": "server-worker.wasm", assets: "assets.epk", sounds: "sounds.epk"
};
for (const [id, name] of Object.entries(names)) {
  const marker = 'id="eag-inline-' + id + '" data-size="';
  const start = html.indexOf(marker);
  assert(start > 0 && html.lastIndexOf(marker) === start, name);
  const body = html.indexOf(">", start);
  const end = html.indexOf("</script>", body);
  const size = Number(html.slice(start + marker.length, body - 1));
  let data = Buffer.from(html.slice(body + 1, end), "base64");
  assert(data.length === size && size > 0, name);
  const wasm = name.endsWith(".wasm");
  if (wasm) {
    const raw = zlib.brotliDecompressSync(data);
    assert.equal(raw.readUInt32LE(), 0x6d736100);
    // Native gzip streams avoid materializing a full decoded module in JS.
    data = zlib.gzipSync(raw, { level: 6 });
    assert(zlib.gunzipSync(data).equals(raw));
  }
  const hash = digest(data);
  const folder = "data/" + hash.slice(0, 24);
  const file = folder + "/" + name + (wasm ? ".gz.bin" : "");
  fs.mkdirSync(path.join(out, folder), {recursive:true});
  fs.writeFileSync(path.join(out, file), data);
  manifest[name] = file;
  console.log(file, data.length);
}
const workerStart = html.indexOf("window.__eaglerInlineWorkerBlobURL =");
const workerEnd = html.indexOf("var serverAssetNode =", workerStart);
const head = html.indexOf("<head>") + 6;
const tail = html.indexOf('<meta charset="UTF-8"', workerEnd);
assert(head > 5 && workerStart > head && workerEnd > workerStart && tail > workerEnd);
const worker = html.slice(workerStart, workerEnd);
const loader = fs.readFileSync(path.join(__dirname, "stream.js"), "utf8");
const script = "(function(files){\n" + worker + loader + "\n})(" + JSON.stringify(manifest) + ");";
new Function(script); // syntax only
const page = html.slice(0,head) + '\n<meta charset="UTF-8">\n<script>\n' + script +
  "\n</script>\n" + html.slice(html.indexOf(">",tail)+1);
assert(page.length < 1500000 && !page.includes("eag-inline-"));
assert(page.includes("window.__eagPrepareInlineAssets();"));
assert(page.includes('worldsDB: "worlds"') && page.includes('resourcePacksDB: "resourcePacks"'));
fs.writeFileSync(index, page);
console.log("Shell bytes:", Buffer.byteLength(page));
