"use strict";

const fs = require("node:fs/promises");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const ROOT = __dirname;
const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
]);
const STATIC_MOUNTS = [
  { prefix: "/projects/", directory: path.join(ROOT, "projects"), extensions: new Set([".html"]) },
  { prefix: "/styles/", directory: path.join(ROOT, "styles"), extensions: new Set([".css"]) },
  { prefix: "/scripts/", directory: path.join(ROOT, "scripts"), extensions: new Set([".js"]) },
  {
    prefix: "/public/",
    directory: path.join(ROOT, "public"),
    extensions: new Set([".jpg", ".jpeg", ".png", ".svg", ".webp", ".ico"]),
  },
];
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_MAX_CLIENTS = 10_000;
const rateLimitBuckets = new Map();

function loadEnvironmentFile() {
  let contents;
  try {
    contents = readFileSync(path.join(ROOT, ".env"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;

    const name = trimmed.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || Object.hasOwn(process.env, name)) continue;

    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    process.env[name] = value;
  }
}

loadEnvironmentFile();

function configuredSiteOrigin() {
  if (!process.env.SITE_URL) return null;
  const url = new URL(process.env.SITE_URL);
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (
    (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("SITE_URL must be an HTTPS origin (HTTP is allowed for localhost).");
  }
  return url.origin;
}

const SITE_ORIGIN = configuredSiteOrigin();

function send(response, statusCode, body, contentType, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    ...extraHeaders,
  });
  response.end(body);
}

function sendJson(response, statusCode, payload, extraHeaders = {}) {
  send(response, statusCode, JSON.stringify(payload), "application/json; charset=utf-8", extraHeaders);
}

function requestSiteOrigin(request) {
  if (SITE_ORIGIN) return SITE_ORIGIN;
  const host = request.headers.host || `localhost:${process.env.PORT || 8080}`;
  let protocol = request.socket.encrypted ? "https:" : "http:";
  if (process.env.TRUST_PROXY === "true") {
    const forwardedProtocol = request.headers["x-forwarded-proto"];
    if (typeof forwardedProtocol === "string") {
      const candidate = forwardedProtocol.split(",")[0].trim();
      if (candidate === "http" || candidate === "https") protocol = `${candidate}:`;
    }
  }
  const parsedHost = new URL(`${protocol}//${host}`);
  return parsedHost.origin;
}

function resolveStaticFile(pathname) {
  if (pathname === "/" || pathname === "/index.html") {
    return { filePath: path.join(ROOT, "index.html"), extension: ".html" };
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decodedPath.includes("\0") || decodedPath.includes("\\")) return null;

  const mount = STATIC_MOUNTS.find((candidate) => decodedPath.startsWith(candidate.prefix));
  if (!mount) return null;

  let relativePath = decodedPath.slice(mount.prefix.length);
  if (!relativePath || relativePath.split("/").some((part) => part === "." || part === ".." || part.startsWith("."))) {
    return null;
  }
  if (relativePath.endsWith("/")) relativePath += "index.html";

  const extension = path.extname(relativePath).toLowerCase();
  if (!mount.extensions.has(extension)) return null;

  const filePath = path.resolve(mount.directory, relativePath);
  if (!filePath.startsWith(`${mount.directory}${path.sep}`)) return null;
  return { filePath, extension };
}

async function serveStatic(request, response, pathname) {
  const resolved = resolveStaticFile(pathname);
  if (!resolved) {
    send(response, 404, "Not found\n", "text/plain; charset=utf-8");
    return;
  }

  let contents;
  try {
    contents = await fs.readFile(resolved.filePath);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      send(response, 404, "Not found\n", "text/plain; charset=utf-8");
      return;
    }
    throw error;
  }

  const cacheControl = [".html", ".css", ".js"].includes(resolved.extension)
    ? "no-cache"
    : "public, max-age=3600";
  send(response, 200, request.method === "HEAD" ? "" : contents, MIME_TYPES.get(resolved.extension), {
    "Cache-Control": cacheControl,
  });
}

function clientAddress(request) {
  if (process.env.TRUST_PROXY === "true") {
    const forwardedFor = request.headers["x-forwarded-for"];
    if (typeof forwardedFor === "string") {
      const addresses = forwardedFor.split(",").map((address) => address.trim()).filter(Boolean);
      if (addresses.length) return addresses[addresses.length - 1];
    }
  }
  return request.socket.remoteAddress || "unknown";
}

function isRateLimited(request) {
  const now = Date.now();
  for (const [address, bucket] of rateLimitBuckets) {
    if (now - bucket.startedAt >= RATE_LIMIT_WINDOW_MS) rateLimitBuckets.delete(address);
  }

  const address = clientAddress(request);
  let bucket = rateLimitBuckets.get(address);
  if (!bucket) {
    if (rateLimitBuckets.size >= RATE_LIMIT_MAX_CLIENTS) return true;
    bucket = { startedAt: now, count: 0 };
    rateLimitBuckets.set(address, bucket);
  }

  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return true;
  bucket.count += 1;
  return false;
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasWeatherDetails(payload) {
  const conditions = Array.isArray(payload.weather) ? payload.weather[0] : null;
  return (
    typeof payload.name === "string" &&
    isRecord(payload.sys) &&
    typeof payload.sys.country === "string" &&
    isRecord(payload.main) &&
    Number.isFinite(payload.main.temp) &&
    Number.isFinite(payload.main.feels_like) &&
    Number.isFinite(payload.main.humidity) &&
    isRecord(payload.wind) &&
    Number.isFinite(payload.wind.speed) &&
    isRecord(conditions) &&
    typeof conditions.main === "string" &&
    typeof conditions.description === "string" &&
    typeof conditions.icon === "string" &&
    /^\d{2}[dn]$/.test(conditions.icon)
  );
}

async function handleWeatherRequest(response, requestUrl) {
  const city = requestUrl.searchParams.get("city")?.trim();
  if (!city || city.length > 100) {
    sendJson(response, 400, { error: "Enter a city name under 100 characters." });
    return;
  }

  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey || apiKey.startsWith("replace-with-")) {
    sendJson(response, 503, {
      error: "Weather search needs an OpenWeather key. Set OPENWEATHER_API_KEY in the server environment.",
    });
    return;
  }

  const upstreamUrl = new URL("https://api.openweathermap.org/data/2.5/weather");
  upstreamUrl.search = new URLSearchParams({ q: city, appid: apiKey, units: "metric" }).toString();

  let upstream;
  let payload;
  try {
    upstream = await fetch(upstreamUrl, { signal: AbortSignal.timeout(8000) });
    payload = await upstream.json();
  } catch {
    sendJson(response, 502, { error: "Weather service is temporarily unavailable." });
    return;
  }

  if (upstream.status === 404) {
    sendJson(response, 404, { error: "City not found." });
    return;
  }
  if (upstream.status === 401) {
    sendJson(response, 503, {
      error: "The OpenWeather key is invalid. Check OPENWEATHER_API_KEY in the server environment.",
    });
    return;
  }
  if (!upstream.ok) {
    sendJson(response, 502, { error: "Weather service is temporarily unavailable." });
    return;
  }
  if (!isRecord(payload)) {
    sendJson(response, 502, { error: "Weather service returned an invalid response." });
    return;
  }
  if (!hasWeatherDetails(payload)) {
    sendJson(response, 502, { error: "Weather service returned incomplete details." });
    return;
  }

  sendJson(response, 200, {
    name: payload.name,
    sys: { country: payload.sys.country },
    weather: [{
      main: payload.weather[0].main,
      description: payload.weather[0].description,
      icon: payload.weather[0].icon,
    }],
    main: {
      temp: payload.main.temp,
      feels_like: payload.main.feels_like,
      humidity: payload.main.humidity,
    },
    wind: { speed: payload.wind.speed },
  });
}

async function handleRequest(request, response) {
  const rawUrl = request.url || "/";
  const pathnameOnly = rawUrl.split("?", 1)[0];
  response.on("finish", () => {
    console.log(`${request.method} ${pathnameOnly} ${response.statusCode}`);
  });

  if (request.method !== "GET" && request.method !== "HEAD") {
    send(response, 405, "Method not allowed\n", "text/plain; charset=utf-8", { Allow: "GET, HEAD" });
    return;
  }

  let requestUrl;
  try {
    requestUrl = new URL(rawUrl, "http://localhost");
  } catch {
    send(response, 400, "Bad request\n", "text/plain; charset=utf-8");
    return;
  }

  if (request.method === "GET" && requestUrl.pathname.startsWith("/api/") && isRateLimited(request)) {
    sendJson(response, 429, { error: "Too many requests. Please try again in a minute." }, {
      "Retry-After": "60",
    });
    return;
  }

  if (requestUrl.pathname === "/api/weather") {
    if (request.method === "HEAD") {
      send(response, 405, "Method not allowed\n", "text/plain; charset=utf-8", { Allow: "GET" });
      return;
    }
    await handleWeatherRequest(response, requestUrl);
    return;
  }

  if (requestUrl.pathname === "/robots.txt") {
    const origin = requestSiteOrigin(request);
    const body = `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`;
    send(response, 200, request.method === "HEAD" ? "" : body, "text/plain; charset=utf-8");
    return;
  }
  if (requestUrl.pathname === "/sitemap.xml") {
    const origin = requestSiteOrigin(request);
    const pages = [`${origin}/`];
    const urls = pages.map((page) => `  <url><loc>${page}</loc></url>`).join("\n");
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
    send(response, 200, request.method === "HEAD" ? "" : body, "application/xml; charset=utf-8");
    return;
  }

  if (requestUrl.pathname === "/favicon.ico") {
    response.writeHead(302, { Location: "/public/icon.svg", "Cache-Control": "no-store" });
    response.end();
    return;
  }

  await serveStatic(request, response, requestUrl.pathname);
}

const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
const host = process.env.HOST || "0.0.0.0";

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Request failed:", error);
    if (!response.headersSent) {
      send(response, 500, "Internal server error\n", "text/plain; charset=utf-8");
    } else {
      response.destroy(error);
    }
  });
});

server.listen(port, host, () => {
  console.log(`MRI website listening on http://${host}:${port}`);
});
