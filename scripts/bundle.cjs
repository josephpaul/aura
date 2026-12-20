// Generate a single offline HTML file with a CSP hash for each script.
const fs = require("node:fs");
const crypto = require("node:crypto");
const read = (file) => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const hashes = [];
const html = read("index.html")
  .replace(
    /<link rel="stylesheet" href="([^"]+)"\s*\/?>/,
    (_, file) => "<style>" + read(file) + "</style>",
  )
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => {
    const source = read(file);
    if (/<\/script/i.test(source))
      throw Error("Escape the closing script tag in " + file);
    hashes.push(
      "'sha256-" +
        crypto.createHash("sha256").update(source).digest("base64") +
        "'",
    );
    return "<script>" + source + "</script>";
  })
  .replace("script-src 'self'", "script-src " + hashes.join(" "));
if (!hashes.length || html.includes('src="src/') || html.includes('href="src/'))
  throw Error("Unbundled asset");
fs.mkdirSync("dist", { recursive: true });
const license = read("LICENSE")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
fs.writeFileSync(
  "dist/Aura.html",
  html.replace(
    "</body>",
    () => "<template id='license'>" + license + "</template></body>",
  ),
);
