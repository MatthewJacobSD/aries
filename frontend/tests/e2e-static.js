"use strict";

/**
 * Static frontend E2E checks (zero dependencies, Node built-ins only).
 *
 * Runs against the local static server and validates:
 *   1. HTTP asset integrity for every page (HTML + local JS/CSS/images).
 *   2. Classic-script invariants (no type="module", script ordering, deferral).
 *   3. Static accessibility markup contracts (when --a11y is passed).
 *   4. Deployment rewrite invariants (no build, no catch-all, static only).
 */

const fs = require("node:fs");
const path = require("node:path");
const {start} = require("./static-server");

const IS_A11Y = process.argv.includes("--a11y");

const results = [];
let failures = 0;

function check(name, ok, detail) {
  results.push({name, ok, detail});
  if (!ok) {
    failures += 1;
  }
}

async function fetchText(baseUrl, pathname) {
  const response = await fetch(`${baseUrl}${pathname}`);
  const body = await response.text();
  return {status: response.status, type: response.headers.get("content-type") || "", body};
}

function extractAttributeValues(html, attribute) {
  const values = [];
  const pattern = new RegExp(`${attribute}="([^"]*)"`, "g");
  let match;
  while ((match = pattern.exec(html)) !== null) {
    values.push(match[1]);
  }
  return values;
}

function extractScriptSrcs(html) {
  const srcs = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = match[1] || "";
    const srcMatch = attrs.match(/src="([^"]*)"/);
    if (srcMatch) {
      srcs.push({
        src: srcMatch[1],
        hasTypeModule: /\btype\s*=\s*["']module["']/i.test(attrs),
        hasDefer: /\bdefer\b/i.test(attrs)
      });
    }
  }
  return srcs;
}

function extractLinkHrefs(html) {
  const hrefs = [];
  const pattern = /<link\b([^>]*)>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = match[1] || "";
    const hrefMatch = attrs.match(/href="([^"]*)"/);
    if (hrefMatch) {
      hrefs.push(hrefMatch[1]);
    }
  }
  return hrefs;
}

function extractImgSrcs(html) {
  const srcs = [];
  const pattern = /<img\b([^>]*)>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = match[1] || "";
    const srcMatch = attrs.match(/src="([^"]*)"/);
    if (srcMatch) {
      srcs.push(srcMatch[1]);
    }
  }
  return srcs;
}

function extractCssUrls(css) {
  const urls = [];
  const pattern = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  let match;
  while ((match = pattern.exec(css)) !== null) {
    const url = match[1];
    if (url.startsWith("data:")) {
      continue;
    }
    urls.push(url);
  }
  return urls;
}

function extractInlineHandlers(html) {
  const handlers = [];
  const pattern =
    /on(?:click|change|input|submit|keydown|keyup|focus|blur|scroll|load|error|toggle)\s*=\s*"([^"]*)"/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    handlers.push({event: match[0].split(/\s+/)[0], code: match[1]});
  }
  return handlers;
}

const INLINE_HANDLER_TOKEN_ALLOWLIST = new Set([
  "window",
  "event",
  "this",
  "preventDefault",
  "stopPropagation",
  "stopImmediatePropagation",
  "focus",
  "blur",
  "closest",
  "getAttribute",
  "setAttribute",
  "dataset",
  "classList",
  "style",
  "textContent",
  "innerHTML",
  "value",
  "checked",
  "selected",
  "disabled",
  "hidden",
  "type",
  "name",
  "placeholder",
  "required",
  "readOnly",
  "maxLength",
  "minLength",
  "autoComplete",
  "autoFocus",
  "inputMode",
  "pattern",
  "min",
  "max",
  "step",
  "multiple",
  "accept",
  "alt",
  "href",
  "target",
  "rel",
  "download",
  "media",
  "rows",
  "cols",
  "wrap",
  "contentEditable",
  "isContentEditable",
  "spellcheck",
  "autocapitalize",
  "autocorrect",
  "dir",
  "draggable",
  "translate",
  "appendChild",
  "removeChild",
  "append",
  "prepend",
  "before",
  "after",
  "replaceWith",
  "insertBefore",
  "remove",
  "addEventListener",
  "removeEventListener",
  "dispatchEvent",
  "scrollIntoView",
  "querySelector",
  "querySelectorAll",
  "getElementById",
  "createElement",
  "createTextNode",
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "concat",
  "map",
  "filter",
  "forEach",
  "some",
  "every",
  "reduce",
  "reduceRight",
  "find",
  "findIndex",
  "includes",
  "at",
  "keys",
  "values",
  "entries",
  "fromEntries"
]);

function isAllowedInlineHandler(code) {
  const value = code.trim();
  const ariesChain =
    /^(\s*)(window\.)?Aries[A-Za-z0-9_]*(\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*)*(\s*\(\s*(this|event)[^)]*\))?\s*$/i;
  if (ariesChain.test(value)) {
    return true;
  }
  if (/[{}<>]/.test(value) || /document\s*\.\s*location/.test(value)) {
    return false;
  }
  const tokens = value.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || [];
  return tokens.every(
    (token) => INLINE_HANDLER_TOKEN_ALLOWLIST.has(token) || /^Aries[A-Za-z0-9_]*$/.test(token)
  );
}

function checkA11yMarkup(label, body) {
  check(`${label}: has skip link to #main`, /<a[^>]+href="#main"/i.test(body), "missing skip link");
  check(`${label}: has target for skip link #main`, /id="main"/i.test(body), 'missing element with id="main"');
  check(
    `${label}: primary nav has aria-label`,
    /<nav[^>]*aria-label="Primary"/i.test(body),
    "missing nav aria-label"
  );
  check(`${label}: primary nav has id`, /id="primary-nav"/i.test(body), "missing nav id");
  check(
    `${label}: mobile toggle wired`,
    /aria-controls="primary-nav"/i.test(body),
    "missing toggle aria-controls"
  );
  check(
    `${label}: mobile toggle has initial aria-expanded false`,
    /aria-expanded="false"/i.test(body),
    "missing initial aria-expanded"
  );
  check(`${label}: images have alt`, !/<img\b(?![^>]*\balt=)[^>]*>/i.test(body), "img missing alt");

  const ids = body.match(/id="([^"]+)"/gi) || [];
  const idValues = ids.map((id) => (id || "").replace(/^id="/, "").replace(/"$/, ""));
  const seenIds = new Set();
  let duplicate = null;
  for (const id of idValues) {
    if (seenIds.has(id)) {
      duplicate = id;
      break;
    }
    seenIds.add(id);
  }
  check(`${label}: no duplicate element ids`, !duplicate, duplicate || "");
}

async function checkPageAssetIntegrity(baseUrl, file) {
  const pathname = `/${file}`;
  const page = await fetchText(baseUrl, pathname);
  check(`${file}: page returns 200`, page.status === 200, `status=${page.status}`);
  check(`${file}: page returns html`, (page.type || "").includes("text/html"), `type=${page.type}`);

  const scripts = extractScriptSrcs(page.body);
  for (const script of scripts) {
    const asset = await fetchText(baseUrl, `/${script.src}`);
    check(
      `${file}: script ${script.src} returns 200`,
      asset.status === 200,
      `status=${asset.status}`
    );
    check(
      `${file}: script ${script.src} returns js mime`,
      (asset.type || "").includes("text/javascript"),
      `type=${asset.type}`
    );
    check(
      `${file}: script ${script.src} has no type=module`,
      !script.hasTypeModule,
      'type="module" must not be used (classic scripts only)'
    );
    check(
      `${file}: script ${script.src} has no defer (except logo.js)`,
      script.src === "js/components/logo.js" || !script.hasDefer,
      "only js/components/logo.js may use defer"
    );
  }

  const links = extractLinkHrefs(page.body);
  const css = new Set();
  for (const link of links) {
    if (link.startsWith("css/")) {
      const asset = await fetchText(baseUrl, `/${link}`);
      check(`${file}: css ${link} returns 200`, asset.status === 200, `status=${asset.status}`);
      check(
        `${file}: css ${link} returns css mime`,
        (asset.type || "").includes("text/css"),
        `type=${asset.type}`
      );
      css.add(link);
    }
  }

  const imgs = extractImgSrcs(page.body);
  for (const img of imgs) {
    const asset = await fetchText(baseUrl, `/${img}`);
    check(`${file}: image ${img} returns 200`, asset.status === 200, `status=${asset.status}`);
  }

  // Script order: theme before first stylesheet, cookie-consent last.
  const themeScriptIndex = page.body.search(/<script\b[^>]*\bsrc=["'][^"']*js\/core\/theme\.js/);
  const firstCssIndex = page.body.search(/<link\b[^>]*\bhref=["'][^"']*css\//);
  if (themeScriptIndex !== -1 && firstCssIndex !== -1) {
    check(
      `${file}: theme.js loads before stylesheet`,
      themeScriptIndex < firstCssIndex,
      `theme=${themeScriptIndex} css=${firstCssIndex}`
    );
  }
  const lastScript = scripts[scripts.length - 1];
  check(
    `${file}: cookie-consent.js loads last`,
    !lastScript || lastScript.src === "js/ui/cookie-consent.js",
    `last=${lastScript ? lastScript.src : "none"}`
  );

  const seen = new Set();
  for (const script of scripts) {
    check(`${file}: no duplicate script src ${script.src}`, !seen.has(script.src), script.src);
    seen.add(script.src);
  }

  const handlers = extractInlineHandlers(page.body);
  for (const handler of handlers) {
    check(
      `${file}: inline ${handler.event} handler uses allowed APIs only`,
      isAllowedInlineHandler(handler.code),
      handler.code
    );
  }

  if (IS_A11Y) {
    checkA11yMarkup(file, page.body);
  }

  if (css.size) {
    const cssUrl = css.values().next().value;
    const cssAsset = await fetchText(baseUrl, `/${cssUrl}`);
    const urls = extractCssUrls(cssAsset.body);
    const cssDir = cssUrl.replace(/[^/]*$/, "");
    for (const url of urls) {
      if (/^(https?:|data:)/i.test(url)) {
        continue;
      }
      const resolved = url.startsWith("/") ? url : `/${cssDir}${url.replace(/^\.\//, "")}`;
      const asset = await fetchText(baseUrl, resolved);
      check(
        `${file}: css asset ${url} returns 200`,
        asset.status === 200,
        `status=${asset.status}`
      );
    }
  }
}

function checkDemoSandboxContracts() {
  const frontendRoot = path.resolve(__dirname, "..");
  const demoPages = {
    "campaigns.html": "campaigns",
    "clients.html": "clients",
    "creators.html": "creators",
    "integration.html": "integration",
    "revenue.html": "revenue",
    "tasks.html": "tasks"
  };

  for (const [file, key] of Object.entries(demoPages)) {
    const html = fs.readFileSync(path.join(frontendRoot, file), "utf8");
    check(`${file}: loads demo sandbox script`, html.includes("js/features/demo/demo-sandbox.js"));
    check(`${file}: declares sandbox page key`, html.includes(`data-demo-page="${key}"`));
    check(`${file}: has sandbox mount target`, html.includes("data-demo-mount"));
    check(
      `${file}: sandbox section id is unique`,
      (html.match(/id="demo-sandbox"/g) || []).length === 1
    );
    check(
      `${file}: sandbox explains in-memory reset`,
      /reset on every refresh/i.test(html) && /nothing here touches your real workspace/i.test(html)
    );
  }

  const fixturePath = path.join(frontendRoot, "data", "demo-workspace.json");
  check("demo fixture exists separately", fs.existsSync(fixturePath), fixturePath);
  if (!fs.existsSync(fixturePath)) {
    return;
  }
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  check("demo fixture is versioned", fixture.version === 1, String(fixture.version));
  check(
    "demo fixture is a separate dataset",
    typeof fixture.notice === "string" &&
      /never read by the signed-in workspace/i.test(fixture.notice)
  );
  for (const key of Object.values(demoPages)) {
    const page = fixture.pages && fixture.pages[key];
    check(`demo fixture has ${key} config`, Boolean(page && Array.isArray(page.collections)));
    if (page && Array.isArray(page.collections)) {
      const records = page.collections.flatMap((collection) =>
        Array.isArray(collection.records) ? collection.records : []
      );
      check(`demo fixture has ${key} records`, records.length > 0, String(records.length));
      check(
        `demo fixture ${key} records are shaped`,
        records.every((record) => typeof record.id === "string" && typeof record.title === "string")
      );
    }
  }

  const source = fs.readFileSync(
    path.join(frontendRoot, "src", "features", "demo", "demo-sandbox.ts"),
    "utf8"
  );
  check("demo sandbox loads the separate fixture", source.includes('"data/demo-workspace.json"'));
  check("demo sandbox re-fetches on every load", /cache:\s*"no-store"/.test(source));
  check("demo sandbox supports create", /collection\.records\.unshift/.test(source));
  check("demo sandbox supports read/filter", /data-demo-search/.test(source));
  check(
    "demo sandbox supports update",
    /data-action="edit"/.test(source) && /Save changes/.test(source)
  );
  check("demo sandbox supports delete", /data-action="delete"/.test(source));
  check("demo sandbox supports reset", /data-action="reset"/.test(source));
  check("demo sandbox never persists state", !/localStorage|sessionStorage|indexedDB/.test(source));
  check("demo sandbox makes no backend calls", !/\/api\/|API_URL|aries-production/.test(source));
  check("demo sandbox uses unknown-safe parsing", /parseFixture\(value: unknown\)/.test(source));
}

async function checkCustom404Page(baseUrl) {
  const missingPage = await fetchText(baseUrl, "/__aries_page_that_does_not_exist__");
  check("unknown page returns 404", missingPage.status === 404, `status=${missingPage.status}`);
  check("unknown page returns html", missingPage.type.includes("text/html"), missingPage.type);
  check(
    "unknown page serves the custom 404 document",
    /<body class="not-found-page">/.test(missingPage.body),
    "custom 404 document not served"
  );
  check(
    "404 states the page genuinely does not exist",
    /Error 404/.test(missingPage.body) &&
      /This page does not exist\./.test(missingPage.body) &&
      /real\s+404\s+response/.test(missingPage.body)
  );
  check(
    "404 copy is serious, not a joke",
    !/lost in the workspace|just kidding|oops|404 island/i.test(missingPage.body)
  );
  check(
    "404 copy is direct and human",
    /The link you followed does not lead to an Aries page\./.test(missingPage.body) &&
      /Your account and\s+workspace data are safe\./.test(missingPage.body)
  );
  check(
    "404 uses the shared Aries footer",
    /<footer class="site not-found-footer">/.test(missingPage.body) &&
      /href="privacy\.html"/.test(missingPage.body) &&
      /href="terms\.html"/.test(missingPage.body) &&
      /href="accessibility\.html"/.test(missingPage.body)
  );
  check(
    "404 offers recovery links",
    /href="index\.html"/.test(missingPage.body) && /href="desk\.html"/.test(missingPage.body)
  );
  check(
    "404 recovery actions use shared hero CTA styling",
    /class="cta solid"/.test(missingPage.body) && !/class="btn"/.test(missingPage.body)
  );

  const missingAsset = await fetchText(baseUrl, "/__aries_asset_that_does_not_exist__.js");
  check(
    "unknown asset keeps a plain 404",
    missingAsset.status === 404 && !missingAsset.type.includes("text/html"),
    `status=${missingAsset.status} type=${missingAsset.type}`
  );

  const missingApi = await fetchText(baseUrl, "/api/__missing__");
  check(
    "unknown api path keeps a plain 404",
    missingApi.status === 404 && !missingApi.type.includes("text/html"),
    `status=${missingApi.status} type=${missingApi.type}`
  );

  if (IS_A11Y) {
    checkA11yMarkup("404.html", missingPage.body);
  }
}

async function checkDeploymentInvariants() {
  const rootVercel = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "..", "..", "vercel.json"), "utf8")
  );
  const frontendVercel = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, "..", "vercel.json"), "utf8")
  );
  check(
    "vercel.json copies are identical",
    JSON.stringify(rootVercel) === JSON.stringify(frontendVercel),
    "files differ"
  );
  const rewritesSource = rootVercel.rewrites || frontendVercel.rewrites;
  const rewriteEntries = Array.isArray(rewritesSource)
    ? rewritesSource.map((entry) => ({source: entry.source, destination: entry.destination}))
    : Object.entries(rewritesSource || {}).map(([source, destination]) => ({source, destination}));
  const rewriteKeys = rewriteEntries.map((entry) => entry.source);
  check(
    "vercel.json has /api/:path* rewrite",
    rewriteKeys.includes("/api/:path*"),
    JSON.stringify(rewriteKeys)
  );
  check("vercel.json has /api rewrite", rewriteKeys.includes("/api"), JSON.stringify(rewriteKeys));
  check("vercel.json has /ws rewrite", rewriteKeys.includes("/ws"), JSON.stringify(rewriteKeys));
  const hasCatchAll = rewriteKeys.some((key) => key.startsWith("/(") || key === "/(.*)");
  check("vercel.json has no catch-all rewrite", !hasCatchAll, JSON.stringify(rewriteKeys));
  check(
    "vercel.json has no build command",
    !rootVercel.buildCommand,
    String(rootVercel.buildCommand)
  );

  const configSource = fs.readFileSync(
    path.resolve(__dirname, "..", "js", "config", "config.js"),
    "utf8"
  );
  check("config API_URL is empty", /API_URL:\s*""/.test(configSource), configSource.slice(0, 200));
  check("config WS_URL is empty", /WS_URL:\s*""/.test(configSource), configSource.slice(0, 200));
}

async function main() {
  const {server, baseUrl, close} = await start();
  try {
    const htmlFiles = fs
      .readdirSync(path.resolve(__dirname, ".."))
      .filter((file) => file.endsWith(".html"))
      .sort();

    for (const file of htmlFiles) {
      await checkPageAssetIntegrity(baseUrl, file);
    }

    await checkCustom404Page(baseUrl);
    checkDemoSandboxContracts();
    await checkDeploymentInvariants();
  } finally {
    await close();
  }

  for (const result of results) {
    console.log(
      `${result.ok ? "PASS" : "FAIL"} ${result.name}${result.ok ? "" : ` (${result.detail || "failed"})`}`
    );
  }
  console.log(`\n${results.length - failures}/${results.length} static checks passed.`);
  if (failures) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  check,
  extractScriptSrcs,
  extractInlineHandlers,
  extractImgSrcs,
  extractLinkHrefs,
  extractCssUrls,
  checkPageAssetIntegrity,
  checkDeploymentInvariants
};
