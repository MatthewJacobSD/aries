"use strict";

/**
 * Static-compatible bundle builder (zero dependencies, Node built-ins only).
 *
 * The frontend is a classic script global-IIFE architecture, so code splitting
 * is realized as deterministic concatenations of already-compiled IIFE scripts
 * into shared and feature chunks published under js/bundles/. The original
 * js/** files stay in place and every existing classic <script src> keeps
 * working unchanged; Vercel static deployment and rewrites are untouched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const FRONTEND_ROOT = path.resolve(__dirname, "..");
const BUNDLES_DIR = path.join(FRONTEND_ROOT, "js", "bundles");
const MANIFEST_PATH = path.join(BUNDLES_DIR, "manifest.json");

function stripSourceMapping(content) {
  return content
    .split("\n")
    .filter((line) => !line.trim().startsWith("//# sourceMappingURL="))
    .join("\n");
}

function readSource(relativePath) {
  const filePath = path.join(FRONTEND_ROOT, relativePath);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Bundle source missing: ${relativePath}`);
  }
  return stripSourceMapping(fs.readFileSync(filePath, "utf8"));
}

function sha256(content) {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

function build() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(FRONTEND_ROOT, "build", "bundles.json"), "utf8")
  );
  fs.mkdirSync(BUNDLES_DIR, {recursive: true});
  const output = {};

  const chunks = {};
  for (const [name, files] of Object.entries(manifest)) {
    const list = Array.isArray(files) ? files : Object.values(files).flat();
    const content = list.map(readSource).join("\n");
    const fileName = `${name}.js`;
    fs.writeFileSync(path.join(BUNDLES_DIR, fileName), content);
    chunks[name] = {
      files: list,
      sha256: sha256(content),
      bytes: Buffer.byteLength(content, "utf8")
    };
  }

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(chunks, null, 2)}\n`);
  return chunks;
}

if (require.main === module) {
  const chunks = build();
  for (const [name, chunk] of Object.entries(chunks)) {
    console.log(`${name}: ${chunk.files.length} file(s), ${chunk.bytes} bytes`);
  }
}

module.exports = {build, BUNDLES_DIR, MANIFEST_PATH};
