// Resolve a display name locally. Never treat model input as a path, command or URL.
const fs = require("node:fs");
const path = require("node:path");
const roots = [
  "/System/Applications",
  "/Applications",
  "/Applications/DaVinci Resolve",
  "/System/Volumes/Preboot/Cryptexes/App/System/Applications",
  "/System/Library/CoreServices",
];
const aliases = new Map([
  ["chrome", "google chrome"],
  ["vscode", "visual studio code"],
  ["vs code", "visual studio code"],
  ["edge", "microsoft edge"],
  ["brave", "brave browser"],
  ["outlook", "microsoft outlook"],
  ["teams", "microsoft teams"],
  ["settings", "system settings"],
  ["resolve", "davinci resolve"],
]);
function resolveApp(name, folders = roots) {
  if (
    typeof name !== "string" ||
    name.length > 100 ||
    /[\/\\:\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    return null;
  const key = name
    .trim()
    .replace(/\.app$/i, "")
    .toLowerCase();
  const query = aliases.get(key) || key;
  if (
    !query ||
    /^(terminal|iterm2?|script editor|automator|shortcuts|aura|electron)$/.test(
      query,
    )
  )
    return null;
  const matches = [];
  for (const dir of folders) {
    if (dir.includes("/Cryptexes/") && query !== "safari") continue;
    if (dir === "/System/Library/CoreServices" && query !== "finder") continue;
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.toLowerCase() !== query + ".app")
        continue;
      const file = path.join(dir, entry.name);
      if (fs.realpathSync(file) !== file) continue;
      const stat = fs.statSync(file);
      matches.push({ file, identity: stat.dev + ":" + stat.ino });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

function launcher(open, review, lookup = resolveApp) {
  return async (name, signal) => {
    const app = lookup(name);
    if (!app)
      return {
        status: "denied",
        reason: "No unique supported app. Ask for its exact name.",
      };
    if (signal.aborted || !(await review({ app: app.file }, signal)))
      return { status: "denied" };
    const fresh = lookup(name);
    if (
      signal.aborted ||
      fresh?.file !== app.file ||
      fresh.identity !== app.identity
    )
      return { status: "denied" };
    try {
      const error = await open(app.file);
      return error
        ? { status: "failed" }
        : {
            status: "ok",
            app: path.basename(app.file, ".app"),
            result: "Launch accepted by macOS",
          };
    } catch {
      return { status: "unknown" };
    }
  };
}
module.exports = { resolveApp, launcher };
