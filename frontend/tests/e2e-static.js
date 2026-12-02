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
  check(
    `${label}: has target for skip link #main`,
    /id="main"/i.test(body),
    'missing element with id="main"'
  );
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

function checkHomePreviewContracts() {
  const frontendRoot = path.resolve(__dirname, "..");
  const home = fs.readFileSync(path.join(frontendRoot, "index.html"), "utf8");

  check(
    "home page restores the illustrative preview",
    /<section[^>]+id="dashboard-preview"/.test(home)
  );
  check(
    "preview is labelled inside the workspace",
    /<p class="kicker">Inside the workspace<\/p>/.test(home)
  );
  check(
    "preview uses the showcase panels",
    /class="home-showcase reveal"/.test(home) && /class="home-showcase-grid"/.test(home)
  );
  check("preview states no account data is shown", /No account data is shown/i.test(home));
  check(
    "home page has no interactive demo",
    !/data-home-demo|home-demo\.js|data-demo-action|data-demo-metrics/.test(home)
  );

  const workspacePages = [
    "campaigns.html",
    "clients.html",
    "creators.html",
    "integration.html",
    "revenue.html",
    "tasks.html"
  ];
  for (const file of workspacePages) {
    const html = fs.readFileSync(path.join(frontendRoot, file), "utf8");
    check(
      `${file}: no workspace demo mount`,
      !/demo-sandbox|data-demo-mount|data-demo-page|home-demo\.js/.test(html)
    );
  }

  const assistantIcon = path.join(frontendRoot, "assets", "brand", "aries-assistant.png");
  check("assistant icon asset exists", fs.existsSync(assistantIcon), assistantIcon);
  const chatButtonMatch = home.match(/<button[\s\S]*?id="openChat"[\s\S]*?<\/button>/);
  const chatButton = chatButtonMatch ? chatButtonMatch[0] : "";
  check(
    "Aries Desk button uses the assistant icon",
    chatButton.includes("assets/brand/aries-assistant.png")
  );
  check("Aries Desk button has no text label", !/>Aries desk</i.test(chatButton));
  check(
    "Aries Desk button exposes toggle state",
    /aria-controls="livePanel"/.test(chatButton) &&
      /aria-expanded="false"/.test(chatButton) &&
      /aria-label="Open Aries Desk automated support"/.test(chatButton)
  );
  const mainSource = fs.readFileSync(path.join(frontendRoot, "src", "ui", "main.ts"), "utf8");
  check(
    "Aries Desk label follows open and closed state",
    /open \? "Close Aries Desk automated support" : "Open Aries Desk automated support"/.test(
      mainSource
    )
  );

  const bundleConfig = fs.readFileSync(path.join(frontendRoot, "build", "bundles.json"), "utf8");
  const manifest = fs.readFileSync(
    path.join(frontendRoot, "js", "bundles", "manifest.json"),
    "utf8"
  );
  check("demo bundle config removed", !/"demo"/.test(bundleConfig));
  check("demo bundle manifest removed", !/"demo"/.test(manifest));

  const stalePaths = [
    "data/demo-workspace.json",
    "data/home-demo.json",
    "css/features/demo-sandbox.css",
    "css/features/home-demo.css",
    "src/features/demo/demo-sandbox.ts",
    "src/features/demo/home-demo.ts",
    "js/features/demo/demo-sandbox.js",
    "js/features/demo/home-demo.js",
    "js/bundles/demo.js"
  ];
  for (const relativePath of stalePaths) {
    check(
      `stale demo file removed: ${relativePath}`,
      !fs.existsSync(path.join(frontendRoot, relativePath))
    );
  }
}

function checkGuestThemeContracts() {
  const frontendRoot = path.resolve(__dirname, "..");
  const navSource = fs.readFileSync(
    path.join(frontendRoot, "src", "core", "navigation.ts"),
    "utf8"
  );
  const compiledNav = fs.readFileSync(
    path.join(frontendRoot, "js", "core", "navigation.js"),
    "utf8"
  );
  const themeSource = fs.readFileSync(path.join(frontendRoot, "src", "core", "theme.ts"), "utf8");
  const baseCss = fs.readFileSync(path.join(frontendRoot, "css", "base", "index.css"), "utf8");

  check("guest nav defines a theme toggle", /data-theme-toggle/.test(navSource));
  check(
    "theme toggle is limited to guests",
    /const themeToggle = user \? "" : themeToggleMarkup\(\)/.test(navSource)
  );
  check(
    "theme toggle offers both directions",
    navSource.includes("Switch to ${target} theme") &&
      /return current === "dark" \? "light" : "dark"/.test(navSource)
  );
  check("theme toggle applies the theme facade", /window\.AriesTheme\.apply/.test(navSource));
  check("compiled nav includes the guest theme toggle", /data-theme-toggle/.test(compiledNav));
  check("theme defaults to dark", /:\s*"dark"/.test(themeSource));
  check(
    "theme choice persists locally",
    /localStorage\.setItem\(STORAGE_KEY, next\)/.test(themeSource)
  );
  check("theme toggle has keyboard focus styles", /\.nav-theme-toggle:focus-visible/.test(baseCss));
}

function checkFaviconContracts() {
  const frontendRoot = path.resolve(__dirname, "..");
  const favicon = path.join(frontendRoot, "assets", "brand", "aries-favicon.png");
  check("favicon asset exists", fs.existsSync(favicon), favicon);

  const htmlFiles = fs
    .readdirSync(frontendRoot)
    .filter((file) => file.endsWith(".html"))
    .sort();
  const expected = '<link rel="icon" type="image/png" href="assets/brand/aries-favicon.png" />';
  check("HTML pages exist", htmlFiles.length > 0);
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(frontendRoot, file), "utf8");
    check(`${file}: uses the Aries favicon`, html.includes(expected));
  }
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
  check(
    "vercel.json pins static framework",
    rootVercel.framework === null,
    String(rootVercel.framework)
  );
  check(
    "vercel.json skips the build step",
    rootVercel.buildCommand === "",
    String(rootVercel.buildCommand)
  );
  check(
    "vercel.json serves the root output directory",
    rootVercel.outputDirectory === ".",
    String(rootVercel.outputDirectory)
  );

  // Page security headers: the backend middleware only covers /api, so the
  // static pages need their own. Applied to every path.
  const headerRule = (rootVercel.headers || []).find((rule) => rule.source === "/(.*)");
  check(
    "vercel.json sets headers on every page",
    Boolean(headerRule),
    JSON.stringify(rootVercel.headers)
  );
  const pageHeaders = Object.fromEntries(
    ((headerRule && headerRule.headers) || []).map((h) => [h.key.toLowerCase(), h.value])
  );
  const csp = pageHeaders["content-security-policy"] || "";
  const cspDirectives = Object.fromEntries(
    csp
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name, values];
      })
  );
  check(
    "page CSP defaults to self",
    (cspDirectives["default-src"] || []).join(" ") === "'self'",
    csp
  );
  check(
    "page CSP forbids framing",
    (cspDirectives["frame-ancestors"] || []).join(" ") === "'none'",
    csp
  );
  check("page CSP blocks plugins", (cspDirectives["object-src"] || []).join(" ") === "'none'", csp);
  check("page CSP pins base-uri", (cspDirectives["base-uri"] || []).join(" ") === "'self'", csp);
  check(
    "page CSP keeps API and WebSocket same-origin",
    (cspDirectives["connect-src"] || []).join(" ") === "'self'",
    csp
  );
  check(
    "page CSP allows no remote scripts",
    (cspDirectives["script-src"] || []).every((source) => source.startsWith("'")),
    csp
  );
  check(
    "pages send X-Frame-Options DENY",
    pageHeaders["x-frame-options"] === "DENY",
    pageHeaders["x-frame-options"]
  );
  const hsts = pageHeaders["strict-transport-security"] || "";
  check(
    "pages send HSTS for at least a year with includeSubDomains",
    /max-age=(\d+)/.test(hsts) &&
      Number(hsts.match(/max-age=(\d+)/)[1]) >= 31536000 &&
      /includeSubDomains/i.test(hsts),
    hsts
  );
  // No preload until Aries has its own domain (CTO brief 2.4).
  check("pages' HSTS does not opt into preload", !/preload/i.test(hsts), hsts);

  // Every API and WebSocket call goes through same-origin /api and /ws (HTTPS
  // and WSS in production). Plain http:// or ws:// is allowed only for the
  // localhost development fallback.
  const plaintext = [];
  const scan = (dir, exts) => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!["node_modules", "bundles"].includes(entry.name)) scan(full, exts);
      } else if (exts.some((ext) => entry.name.endsWith(ext))) {
        const text = fs.readFileSync(full, "utf8");
        for (const m of text.matchAll(/\b(?:http|ws):\/\/([^\s"'`/:]+)/g)) {
          if (!["localhost", "127.0.0.1", "www.w3.org"].includes(m[1])) {
            plaintext.push(`${path.relative(root, full)}: ${m[0]}`);
          }
        }
      }
    }
  };
  const root = path.resolve(__dirname, "..");
  scan(path.join(root, "src"), [".ts"]);
  scan(path.join(root, "js"), [".js"]);
  scan(root, [".html"]);
  check(
    "no plaintext http:// or ws:// URLs outside localhost",
    plaintext.length === 0,
    plaintext.join(", ")
  );

  check(
    "pages send X-Content-Type-Options nosniff",
    pageHeaders["x-content-type-options"] === "nosniff",
    pageHeaders["x-content-type-options"]
  );
  check(
    "pages send a strict Referrer-Policy",
    pageHeaders["referrer-policy"] === "strict-origin-when-cross-origin",
    pageHeaders["referrer-policy"]
  );
  // Every remote host a page links as a stylesheet, font or script must be allowed.
  const htmlDir = path.resolve(__dirname, "..");
  const remoteHosts = new Set();
  for (const file of fs.readdirSync(htmlDir).filter((name) => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(htmlDir, file), "utf8");
    for (const match of html.matchAll(
      /<(?:link|script)\b[^>]*\b(?:href|src)="(https:\/\/[^/"]+)/g
    )) {
      remoteHosts.add(match[1]);
    }
  }
  for (const host of remoteHosts) {
    check(`page CSP allows ${host}`, csp.includes(host), csp);
  }

  const configSource = fs.readFileSync(
    path.resolve(__dirname, "..", "js", "config", "config.js"),
    "utf8"
  );
  check("config API_URL is empty", /API_URL:\s*""/.test(configSource), configSource.slice(0, 200));
  check("config WS_URL is empty", /WS_URL:\s*""/.test(configSource), configSource.slice(0, 200));
}

function checkLegalContracts() {
  const root = path.resolve(__dirname, "..");
  // Sideways-scrolling tables must be reachable by keyboard and named for screen readers.
  for (const file of fs.readdirSync(root).filter((name) => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(root, file), "utf8");
    const wraps = html.match(/<div class="legal-table-wrap"[^>]*>/g) || [];
    wraps.forEach((tag, i) => {
      const label = `${file}: table wrapper ${i + 1} is a focusable, labelled region`;
      const labelled = /aria-label(?:ledby)?="[^"]+"/.test(tag);
      check(label, /tabindex="0"/.test(tag) && /role="region"/.test(tag) && labelled, tag);
      const ref = (tag.match(/aria-labelledby="([^"]+)"/) || [])[1];
      if (ref) {
        check(
          `${file}: table wrapper ${i + 1} label target exists`,
          html.includes(`id="${ref}"`),
          ref
        );
      }
    });
  }

  const register = fs.readFileSync(path.join(root, "register.html"), "utf8");
  const form = (register.match(/<form[\s\S]*?<\/form>/) || [""])[0];
  const consent = (form.match(/<p class="rg-consent">[\s\S]*?<\/p>/) || [""])[0];
  check("register: consent line sits inside the form", Boolean(consent), "missing .rg-consent");
  check(
    "register: consent line follows the submit button",
    form.indexOf('class="rg-submit"') > -1 &&
      form.indexOf('class="rg-submit"') < form.indexOf("rg-consent"),
    "consent must come after submit"
  );
  check("register: consent links the Terms", /href="terms\.html"/.test(consent), consent);
  check(
    "register: consent links the Privacy Policy",
    /href="privacy\.html"/.test(consent),
    consent
  );
  check("register: consent confirms 18 or over", /18 or over/.test(consent), consent);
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
    checkHomePreviewContracts();
    checkGuestThemeContracts();
    checkFaviconContracts();
    checkLegalContracts();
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
