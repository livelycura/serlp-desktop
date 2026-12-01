// Bundles the app (main process + preload) into dist/ so the installed app
// carries no node_modules: the window shows the live web app, so the app only
// needs electron-updater, which is bundled in.
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const rootPath = path.resolve(__dirname, "..");
const sourcePath = path.join(rootPath, "src");
const outputPath = path.join(rootPath, "dist");
const assetNames = ["desktop.css", "offline.html"];

// Electron 42 runs Node 24.
const nodeTarget = "node24";

// Bundled CommonJS packages call require(); an ES module has none of its own.
const esmRequireBanner = [
  'import { createRequire as __serlpCreateRequire } from "node:module";',
  "const require = __serlpCreateRequire(import.meta.url);",
].join("\n");

const build = async () => {
  fs.rmSync(outputPath, { force: true, recursive: true });
  fs.mkdirSync(outputPath, { recursive: true });

  await Promise.all([
    esbuild.build({
      banner: { js: esmRequireBanner },
      bundle: true,
      entryPoints: [path.join(sourcePath, "main.ts")],
      external: ["electron"],
      format: "esm",
      logLevel: "warning",
      outfile: path.join(outputPath, "main.js"),
      platform: "node",
      target: nodeTarget,
    }),
    esbuild.build({
      bundle: true,
      entryPoints: [path.join(sourcePath, "preload.cts")],
      external: ["electron"],
      format: "cjs",
      logLevel: "warning",
      outfile: path.join(outputPath, "preload.cjs"),
      platform: "node",
      target: nodeTarget,
    }),
  ]);

  for (const assetName of assetNames) {
    fs.copyFileSync(
      path.join(sourcePath, assetName),
      path.join(outputPath, assetName)
    );
  }
};

build().catch(error => {
  console.error(error);
  process.exit(1);
});
