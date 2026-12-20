// Keep the Node override local to Aura's desktop commands.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function supported(version) {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
  return (major === 22 && minor >= 12) || major >= 24;
}

function runtime() {
  if (supported(process.version)) return process.execPath;
  const nvm = process.env.NVM_DIR || path.join(os.homedir(), ".nvm");
  const versions = path.join(nvm, "versions", "node");
  if (!fs.existsSync(versions)) return;
  const choices = fs.readdirSync(versions)
    .filter(v => /^v22\.\d+\.\d+$/.test(v) && supported(v))
    .sort((a,b) => b.localeCompare(a, "en", {numeric:true}));
  return choices.map(v => path.join(versions, v, "bin", "node")).find(file => fs.existsSync(file));
}

function main(command) {
  const node = runtime();
  if (!node) {
    console.error("Aura Desktop requires Node 22.12+ in the 22.x line or Node 24+. Run nvm install 22 and retry.");
    process.exit(1);
  }
  const cwd = path.resolve(__dirname, "../desktop");
  const env = {...process.env, PATH: path.dirname(node) + path.delimiter + process.env.PATH};
  function run(executable, args) {
    const result = spawnSync(executable, args, {cwd, env, stdio:"inherit"});
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
  const npm = (...args) => run(node, [process.env.npm_execpath, ...args]);
  console.log("Aura desktop runtime:", node);
  if (command === "setup") npm("install");
  if (command === "build" || command === "package") return npm("run", command);
  if (!["start","setup"].includes(command)) throw Error("Unknown desktop command");
  const installer = path.join(cwd, "node_modules/electron/install.js");
  if (!fs.existsSync(installer)) {
    console.error("Desktop dependencies missing. Run npm run setup first.");
    process.exit(1);
  }
  // Electron's installer checks the version and skips a complete installation.
  run(node, [installer]);
  if (command === "start") npm("start");
}

if (require.main === module) main(process.argv[2]);
module.exports = {supported};
