#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(scriptsDir, "..");
const srcDir = path.join(pkgDir, "src");
const distDir = path.join(pkgDir, "dist");
const repoRoot = path.resolve(pkgDir, "..", "..");

if (typeof stripTypeScriptTypes !== "function") {
  console.error("[ai-nexus-mcp] Node.js with stripTypeScriptTypes support (>=22.6) is required to run build.");
  process.exit(1);
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

const files = fs.readdirSync(srcDir).filter((name) => name.endsWith(".ts")).sort();
for (const file of files) {
  const srcPath = path.join(srcDir, file);
  const outName = file.replace(/\.ts$/, ".js");
  const outPath = path.join(distDir, outName);

  const source = fs.readFileSync(srcPath, "utf8");
  const stripped = stripTypeScriptTypes(source, { mode: "strip" });
  // Rewrite relative .ts module specifiers so Node executes dist/*.js cleanly from node_modules
  const rewritten = stripped.replace(/(from\s+["']\.\/[^"']+?)\.ts(["'])/g, "$1.js$2");

  fs.writeFileSync(outPath, rewritten, "utf8");
  if (outName === "index.js" || outName === "http.js") {
    try {
      fs.chmodSync(outPath, 0o755);
    } catch {
      // chmod is optional on Windows
    }
  }
}

for (const legalFile of ["LICENSE", "NOTICE"]) {
  const legalSrc = path.join(repoRoot, legalFile);
  if (fs.existsSync(legalSrc)) {
    fs.copyFileSync(legalSrc, path.join(distDir, legalFile));
  }
}

console.log(`[ai-nexus-mcp] Built ${files.length} module(s) into dist/`);
