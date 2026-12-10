// Kiasu Ledger self-host server: a zero-dependency static file server for web/dist.
// Binds to HOST (default 127.0.0.1) and PORT (default 8080). GET and HEAD only.
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(HERE, "dist");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || "8080");

const indexFile = path.join(DIST, "index.html");
if (!existsSync(indexFile)) {
  console.log('Run "npm run build" first.');
  process.exit(1);
}

const distHtml = await readFile(indexFile, "utf8");
const cspMatch = distHtml.match(
  /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/
);
if (!cspMatch) {
  console.error(
    "Content-Security-Policy meta tag not found in dist/index.html; refusing to start."
  );
  process.exit(1);
}
const CSP = cspMatch[1];

const SECURITY_HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), interest-cohort=()",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

const DIST_REAL = await realpath(DIST);

function mimeType(file) {
  return MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
}

function cacheControl(relPath) {
  if (relPath === "index.html") return "no-cache";
  if (
    relPath === "assets" ||
    relPath.startsWith(`assets${path.sep}`)
  ) {
    return "public, max-age=31536000, immutable";
  }
  return null;
}

// Resolve a decoded URL path to a file inside dist, or null if unsafe/missing.
async function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  if (decoded === "/" || decoded === "") decoded = "/index.html";
  const resolved = path.resolve(DIST, "." + decoded);
  if (resolved !== DIST && !resolved.startsWith(DIST + path.sep)) return null;
  let real;
  try {
    real = await realpath(resolved);
  } catch {
    return null;
  }
  if (real !== DIST_REAL && !real.startsWith(DIST_REAL + path.sep)) return null;
  try {
    const st = await stat(real);
    if (!st.isFile()) return null;
    return { real, rel: path.relative(DIST, real) };
  } catch {
    return null;
  }
}

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  if (body === null) {
    res.end();
  } else {
    res.end(body);
  }
}

function notFound(req, res) {
  const body = Buffer.from("Not found\n");
  send(
    res,
    404,
    {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Length": body.length,
    },
    req.method === "HEAD" ? null : body
  );
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    const body = Buffer.from("Method not allowed\n");
    send(
      res,
      405,
      {
        Allow: "GET, HEAD",
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": body.length,
      },
      req.method === "HEAD" ? null : body
    );
    return;
  }
  let urlPath;
  try {
    urlPath = new URL(req.url, `http://${HOST}`).pathname;
  } catch {
    notFound(req, res);
    return;
  }
  const file = await resolveFile(urlPath);
  if (!file) {
    notFound(req, res);
    return;
  }
  let body;
  try {
    body = await readFile(file.real);
  } catch {
    notFound(req, res);
    return;
  }
  const headers = {
    "Content-Type": mimeType(file.real),
    "Content-Length": body.length,
  };
  const cc = cacheControl(file.rel.split(path.sep).join("/"));
  if (cc) headers["Cache-Control"] = cc;
  send(res, 200, headers, req.method === "HEAD" ? null : body);
});

server.listen(PORT, HOST, () => {
  console.log(`Kiasu Ledger running at http://${HOST}:${PORT}/`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);