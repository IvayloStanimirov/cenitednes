#!/usr/bin/env node
// Tiny static server for previewing the export in out/ (mimics Cloudflare Pages clean URLs:
// /products → products.html, unknown paths → 404.html). Usage: npm start [-- --port 3000]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve as resolvePath, sep } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../out/", import.meta.url));
const portArg = process.argv.indexOf("--port");
const PORT = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.PORT || 3000);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

function resolve(urlPath) {
  const root = resolvePath(OUT);
  const base = resolvePath(root, "." + normalize(decodeURIComponent(urlPath)));
  if (base !== root && !base.startsWith(root + sep)) return null; // path traversal
  for (const p of [base, `${base}.html`, join(base, "index.html")]) {
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

createServer((req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  const file = resolve(path === "/" ? "/index.html" : path);
  const status = file ? 200 : 404;
  const target = file ?? join(OUT, "404.html");
  res.writeHead(status, { "Content-Type": TYPES[extname(target)] ?? "application/octet-stream" });
  res.end(readFileSync(target));
}).listen(PORT, () => console.log(`serving ${OUT} on http://localhost:${PORT}`));
