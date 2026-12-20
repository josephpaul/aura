// Only serve assets explicitly referenced by the entry point.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const load = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
const assets = new Set(
  [...load("index.html").matchAll(/(?:src|href)="(src\/[\w./-]+)"/g)].map(
    (m) => "/" + m[1],
  ),
);
const types = { html: "text/html", css: "text/css", js: "text/javascript" };
function serve(req, res) {
  const file = req.url === "/" ? "/index.html" : req.url;
  if (
    req.method !== "GET" ||
    !["127.0.0.1:4173", "localhost:4173"].includes(req.headers.host) ||
    !(file === "/index.html" || assets.has(file))
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = load(file.slice(1));
    res
      .writeHead(200, {
        "Content-Type": types[file.split(".").pop()] + "; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
}
if (require.main === module)
  http
    .createServer(serve)
    .listen(4173, "127.0.0.1", () => console.log("Open http://127.0.0.1:4173"));
module.exports = serve;
