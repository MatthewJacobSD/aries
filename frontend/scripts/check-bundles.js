"use strict";

/**
 * Static bundle validation (zero dependencies, Node built-ins only).
 *
 * Verifies that published bundles under js/bundles/ are exact concatenations
 * of the source scripts listed in build/bundles.json, preserve the set of
 * Aries* global assignments, contain no module syntax, and leave the static
 * deployment configuration untouched.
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

function assignedAriesGlobals(content) {
  const names = new Set();
  const pattern = /window\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g;
  let match;
  while ((match = pattern.exec(content)) !== null) {
    names.add(match[1]);
  }
  return [...names].sort();
}

function check() {
  const failures = [];
  const chunks = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const vercel = JSON.parse(fs.readFileSync(path.resolve(FRONTEND_ROOT, "vercel.json"), "utf8"));

  for (const [name, chunk] of Object.entries(chunks)) {
    const bundlePath = path.join(BUNDLES_DIR, `${name}.js`);
    if (!fs.existsSync(bundlePath)) {
      failures.push(`${name}: missing bundle file ${name}.js`);
      continue;
    }
    const bundle = fs.readFileSync(bundlePath, "utf8");
    const expected = chunk.files.map(readSource).join("\n");
    if (bundle.trim() !== expected.trim()) {
      failures.push(`${name}: bundle content does not match source concatenation`);
    }
    const digest = sha256(bundle);
    if (digest !== chunk.sha256) {
      failures.push(`${name}: bundle sha256 mismatch`);
    }
    if (Buffer.byteLength(bundle, "utf8") !== chunk.bytes) {
      failures.push(`${name}: bundle byte count mismatch`);
    }
    if (/^\s*(import|export)\b/m.test(bundle) || /type\s*=\s*["']module["']/i.test(bundle)) {
      failures.push(`${name}: bundle contains module syntax`);
    }
    const globals = assignedAriesGlobals(bundle);
    const expectedGlobals = new Set(
      chunk.files.flatMap((file) => {
        const names = new Set();
        const pattern = /window\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g;
        const content = readSource(file);
        let match;
        while ((match = pattern.exec(content)) !== null) {
          names.add(match[1]);
        }
        return [...names];
      })
    );
    if (
      globals.length !== expectedGlobals.size ||
      globals.some((name) => !expectedGlobals.has(name))
    ) {
      failures.push(`${name}: bundle Aries global assignments changed`);
    }
    if (bundle.includes("aries-production-a963b479")) {
      failures.push(`${name}: bundle contains a hard-coded backend origin`);
    }
  }

  const rootVercel = JSON.parse(
    fs.readFileSync(path.resolve(FRONTEND_ROOT, "..", "vercel.json"), "utf8")
  );
  const rewritesSource = rootVercel.rewrites || vercel.rewrites;
  const entries = Array.isArray(rewritesSource)
    ? rewritesSource.map((entry) => entry.source)
    : Object.keys(rewritesSource || {});
  const hasCatchAll = entries.some((key) => key.startsWith("/(") || key === "/(.*)");
  if (hasCatchAll) {
    failures.push("vercel.json contains a catch-all rewrite");
  }
  if (rootVercel.buildCommand) {
    failures.push("vercel.json contains a build command");
  }

  if (failures.length) {
    for (const failure of failures) {
      console.log(`FAIL ${failure}`);
    }
    console.log(`Bundle checks failed (${failures.length} problem(s)).`);
    process.exitCode = 1;
    return;
  }
  console.log(
    "Bundle checks passed: bundles are deterministic concatenations preserving Aries globals."
  );
}

if (require.main === module) {
  check();
}

module.exports = {check, BUNDLES_DIR, MANIFEST_PATH};
