"use strict";

/**
 * Browser-driven checks for the Aries static frontend (Playwright + Chromium).
 *
 * Loads every page at phone, tablet, laptop and large widths in both themes and
 * checks for uncaught script errors, horizontal overflow and theme application,
 * plus page-specific behaviour (register consent line, privacy table keyboard
 * access).
 *
 * Locally the runner skips with a notice when Playwright or its Chromium is
 * missing (install with `npx playwright install chromium`). Set
 * BROWSER_CHECKS_REQUIRED=1 (as CI does) to make a missing browser a failure.
 */

const fs = require("node:fs");
const path = require("node:path");
const {start} = require("./static-server");

const ROOT = path.resolve(__dirname, "..");
const WIDTHS = [375, 768, 1280, 1920];
const THEMES = ["dark", "light"];

// Pages whose horizontal overflow is a known, tracked issue (CTO brief §4.1).
// Each entry is "page@width". Keep this list short and shrinking.
const KNOWN_OVERFLOW = new Set(
  (process.env.BROWSER_KNOWN_OVERFLOW || "").split(",").filter(Boolean)
);

const results = [];
function check(name, ok, detail) {
  results.push({name, ok: Boolean(ok), detail});
}

async function loadChromium() {
  try {
    const {chromium} = require("playwright");
    const browser = await chromium.launch();
    return browser;
  } catch (error) {
    return {error};
  }
}

async function newContext(browser, theme, width) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  await context.addInitScript((t) => {
    try {
      window.localStorage.setItem("aries_theme", t);
    } catch {
      /* storage blocked */
    }
  }, theme);
  // The static server has no API: answer API calls as signed out so pages
  // render their guest/empty states instead of waiting on the network.
  await context.route("**/api/**", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: '{"detail":"Not authenticated"}'
    })
  );
  // Keep the run offline and deterministic: no remote fonts or analytics.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => route.abort());
  return context;
}

async function checkPage(context, baseUrl, file, theme, width) {
  const label = `${file} @${width} ${theme}`;
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`${baseUrl}/${file}`, {waitUntil: "load"});
    await page.waitForTimeout(250);
    check(`${label}: no uncaught script errors`, errors.length === 0, errors.join(" | "));

    const state = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute("data-theme"),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    if (!["404.html"].includes(file)) {
      check(`${label}: theme applied`, state.theme === theme, `data-theme=${state.theme}`);
    }
    const overflow = state.scrollWidth > state.innerWidth + 1;
    const known = KNOWN_OVERFLOW.has(`${file}@${width}`);
    check(
      `${label}: no horizontal overflow${known ? " (known issue)" : ""}`,
      !overflow || known,
      `scrollWidth=${state.scrollWidth} viewport=${state.innerWidth}`
    );

    if (file === "register.html") {
      const consent = await page.evaluate(() => {
        const c = document.querySelector(".rg-consent");
        const b = document.querySelector(".rg-submit");
        if (!c || !b) return {present: false};
        const cr = c.getBoundingClientRect();
        return {
          present: true,
          visible: cr.width > 0 && cr.height > 0,
          below: cr.top >= b.getBoundingClientRect().bottom,
          inside: cr.right <= window.innerWidth + 0.5
        };
      });
      check(
        `${label}: consent line visible under Create account`,
        consent.present && consent.visible && consent.below && consent.inside,
        JSON.stringify(consent)
      );
    }

    if (file === "privacy.html") {
      const wrap = page.locator(".legal-table-wrap").first();
      let reached = false;
      for (let i = 0; i < 100 && !reached; i += 1) {
        await page.keyboard.press("Tab");
        reached = await wrap.evaluate((el) => document.activeElement === el);
      }
      check(`${label}: first table reachable with Tab`, reached);
      const scroll = await wrap.evaluate((el) => ({
        scrollable: el.scrollWidth > el.clientWidth,
        before: el.scrollLeft
      }));
      if (reached && scroll.scrollable) {
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(150);
        const after = await wrap.evaluate((el) => el.scrollLeft);
        check(`${label}: focused table scrolls with arrow keys`, after > scroll.before);
      }
    }
  } finally {
    await page.close();
  }
}

async function main() {
  const required = process.env.BROWSER_CHECKS_REQUIRED === "1";
  const browser = await loadChromium();
  if (browser.error) {
    const message = `browser-driven checks need Playwright Chromium (npx playwright install chromium): ${browser.error.message.split("\n")[0]}`;
    if (required) {
      console.error(`FAIL ${message}`);
      process.exitCode = 1;
    } else {
      console.log(`SKIP ${message}`);
    }
    return;
  }

  const pages = (process.env.BROWSER_PAGES || "").split(",").filter(Boolean);
  const files = pages.length
    ? pages
    : fs
        .readdirSync(ROOT)
        .filter((name) => name.endsWith(".html"))
        .sort();

  const {baseUrl, close} = await start({port: 0});
  try {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        const context = await newContext(browser, theme, width);
        try {
          for (const file of files) {
            await checkPage(context, baseUrl, file, theme, width);
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await close();
  }

  const failures = results.filter((r) => !r.ok);
  for (const r of results) {
    if (!r.ok || process.env.BROWSER_VERBOSE === "1") {
      console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` (${r.detail || "failed"})`}`);
    }
  }
  console.log(`\n${results.length - failures.length}/${results.length} browser checks passed.`);
  if (failures.length) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {main};
