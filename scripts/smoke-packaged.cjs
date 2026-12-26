/**
 * Packaged smoke: the build output and Electron entry exist.
 * Run after `npm run build`.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");

for (const rel of ["dist/index.html", "electron/main.cjs"]) {
  if (!fs.existsSync(path.join(root, rel))) throw new Error(`Eksik dosya: ${rel}`);
}

console.log("SMOKE OK — dist + electron");
