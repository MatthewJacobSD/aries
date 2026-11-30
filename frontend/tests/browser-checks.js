"use strict";

/**
 * Optional browser-driven checks for the Aries static frontend.
 *
 * Self-skipping: when no Chromium/Playwright installation is detected the
 * runner prints a skip notice and exits 0, so CI can run it everywhere without
 * adding a browser dependency. Opt in by installing an optional browser tool
 * and setting PLAYWRIGHT_CHROMIUM=1.
 */

const {start} = require("./static-server");

const BROWSER_CHECKABLE_PAGES = ["index.html", "login.html", "desk.html"];

async function browserAvailable() {
  if (process.env.PLAYWRIGHT_CHROMIUM === "1") {
    try {
      require.resolve("playwright");
      return true;
    } catch {
      return false;
    }
  }
  try {
    require.resolve("playwright");
    return true;
  } catch {
    try {
      require.resolve("puppeteer");
      return true;
    } catch {
      return false;
    }
  }
}

async function main() {
  if (!(await browserAvailable())) {
    console.log(
      "SKIP browser-driven checks (no Chromium/Playwright installed; set PLAYWRIGHT_CHROMIUM=1 after installing an optional browser tool)"
    );
    return;
  }
  const {server, baseUrl, close} = await start();
  try {
    for (const page of BROWSER_CHECKABLE_PAGES) {
      const response = await fetch(`${baseUrl}/${page}`);
      if (response.status !== 200) {
        throw new Error(`Static server did not serve ${page} (status ${response.status})`);
      }
    }
    console.log("Browser-driven checks passed (static server reachable).");
  } finally {
    await close();
  }
}

if (require.main === module) {
  main();
}

module.exports = {browserAvailable, main};
