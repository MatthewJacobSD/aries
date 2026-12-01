"use strict";

/**
 * Minimal zero-dependency static file server for frontend E2E checks.
 *
 * Serves the frontend directory over HTTP so tests can validate asset
 * integrity and page contracts the same way the static host (Vercel) does.
 * Deliberately has no SPA fallback: unknown paths return a 404 status. Page
 * requests receive the real 404.html document (the same file Vercel serves
 * for unmatched routes), while missing assets keep a plain-text 404 so tests
 * can still detect masked asset failures.
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const {URL} = require("node:url");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8"
};

function isPageRequest(pathname, req) {
  if (/^\/(api|ws)(\/|$)/i.test(pathname)) {
    return false;
  }
  const ext = path.extname(pathname).toLowerCase();
  if (ext === "" || ext === ".html") {
    return true;
  }
  return /text\/html/i.test(String(req.headers.accept || ""));
}

function createStaticServer({root, port = 0} = {}) {
  const rootDir = path.resolve(root || path.join(__dirname, ".."));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    const safePath = path.normalize(path.join(rootDir, pathname));
    const withinRoot = safePath.startsWith(rootDir);
    const filePath = withinRoot ? safePath : path.join(rootDir, "index.html");

    if (!withinRoot) {
      res.writeHead(403, {"Content-Type": "text/plain"});
      res.end("Forbidden");
      return;
    }

    let resolved = filePath;
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      resolved = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      const notFoundPath = path.join(rootDir, "404.html");
      if (isPageRequest(pathname, req) && fs.existsSync(notFoundPath)) {
        res.writeHead(404, {"Content-Type": MIME_TYPES[".html"]});
        fs.createReadStream(notFoundPath).pipe(res);
        return;
      }
      res.writeHead(404, {"Content-Type": "text/plain"});
      res.end("Not Found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {"Content-Type": MIME_TYPES[ext] || "application/octet-stream"});
    fs.createReadStream(resolved).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(port, () => {
      const address = server.address();
      const resolvedPort = typeof address === "object" && address ? address.port : port;
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${resolvedPort}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          })
      });
    });
  });
}

function resolvePortFromArgv(argv) {
  const portIndex = argv.indexOf("--port");
  if (portIndex !== -1 && argv[portIndex + 1]) {
    const parsed = Number.parseInt(argv[portIndex + 1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const envPort = Number.parseInt(process.env.PORT || "", 10);
  if (Number.isFinite(envPort) && envPort > 0) {
    return envPort;
  }
  return 0;
}

async function start({port} = {}) {
  const resolvedPort = port === undefined ? resolvePortFromArgv(process.argv.slice(2)) : port;
  return createStaticServer({port: resolvedPort});
}

module.exports = {createStaticServer, start, resolvePortFromArgv};

if (require.main === module) {
  const port = resolvePortFromArgv(process.argv.slice(2));
  start({port}).then(({server, baseUrl, close}) => {
    console.log(`Static test server listening on ${baseUrl}`);
    const shutdown = () => {
      close().then(() => {
        server.closeAllConnections?.();
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });
}
