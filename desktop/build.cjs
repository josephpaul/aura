const fs = require("node:fs");
const esbuild = require("esbuild");
const babel = require("@babel/core");
async function build() {
  const { default: linker } =
    await import("@angular/compiler-cli/linker/babel");
  await esbuild.build({
    entryPoints: ["out/main.js"],
    outfile: "ui/app.js",
    bundle: true,
    platform: "browser",
    target: "es2022",
    define: { ngDevMode: "false" },
    minify: true,
    legalComments: "eof",
    plugins: [
      {
        name: "angular-linker",
        setup(build) {
          build.onLoad({ filter: /\.mjs$/ }, async ({ path }) => {
            const source = fs.readFileSync(path, "utf8");
            if (!source.includes("ɵɵngDeclare")) return;
            const linked = await babel.transformAsync(source, {
              filename: path,
              plugins: [linker],
              babelrc: false,
              configFile: false,
            });
            return { contents: linked.code, loader: "js" };
          });
        },
      },
    ],
  });
  fs.copyFileSync("../src/theme.css", "ui/theme.css");
  fs.copyFileSync("../LICENSE", "LICENSE");
  fs.copyFileSync("../NOTICE", "NOTICE");
  const art = fs.readFileSync("../src/art.js", "utf8");
  fs.writeFileSync(
    "ui/art.js",
    `window.startArt = function(state){
 const $=id=>document.getElementById(id)
 const prefs=state
 ${art.replace(/\blive\b/g, "state.active")}
}`,
  );
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
