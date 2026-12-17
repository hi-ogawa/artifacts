// Proxies public GitHub gist and repository files from allowlisted users,
// serving them with a Content-Type derived from the file extension so HTML
// pages render and their relative asset links resolve. Everything else is
// served from the static assets in `src/`. Allowed users come from the
// comma-separated `ALLOWED_USERS` var in `wrangler.jsonc`.

const ROUTES = {
  _gist: {
    usage: "/_gist/<user>/<id>/<file> or /_gist/<user>/<id>/<rev>/<file>",
    minSegments: 3,
    upstream: ([user, id, ...rest]) =>
      `https://gist.githubusercontent.com/${user}/${id}/raw/${rest.join("/")}`,
  },
  _github: {
    usage: "/_github/<user>/<repo>/<ref>/<path...>",
    minSegments: 4,
    upstream: (segments) =>
      `https://raw.githubusercontent.com/${segments.join("/")}`,
  },
};

const CONTENT_TYPES = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  svg: "image/svg+xml; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  pdf: "application/pdf",
  wasm: "application/wasm",
  woff: "font/woff",
  woff2: "font/woff2",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
};

const DEFAULT_CONTENT_TYPE = "text/plain; charset=utf-8";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const [prefix, ...segments] = url.pathname.slice(1).split("/");
    const route = Object.hasOwn(ROUTES, prefix) ? ROUTES[prefix] : undefined;
    if (!route) {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse("Method not allowed", 405, { Allow: "GET, HEAD" });
    }
    if (segments.length < route.minSegments || !segments.every(isSafeSegment)) {
      return textResponse(`Bad request. Expected ${route.usage}. See / for usage.`, 400);
    }
    if (!allowedUsers(env).has(segments[0].toLowerCase())) {
      return textResponse(
        `User "${segments[0]}" is not in ALLOWED_USERS. See / for usage.`,
        403,
      );
    }

    const upstream = await fetch(route.upstream(segments), {
      method: request.method,
      redirect: "manual",
      cf: { cacheEverything: true, cacheTtl: 300 },
    });
    if (!upstream.ok) {
      return textResponse(`Upstream ${upstream.status}`, upstream.status >= 500 ? 502 : 404);
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType(segments.at(-1)),
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};

function allowedUsers(env) {
  return new Set(
    (env.ALLOWED_USERS ?? "")
      .split(",")
      .map((user) => user.trim().toLowerCase())
      .filter(Boolean),
  );
}

// Rejects segments that would let the upstream URL escape the allowlisted
// user once URL parsing resolves dot segments, including percent-encoded ones.
function isSafeSegment(segment) {
  let decoded;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return false;
  }
  return (
    decoded !== "" &&
    decoded !== "." &&
    decoded !== ".." &&
    !decoded.includes("/") &&
    !decoded.includes("\\")
  );
}

function contentType(filename) {
  const ext = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
  return CONTENT_TYPES[ext] ?? DEFAULT_CONTENT_TYPE;
}

function textResponse(body, status, headers = {}) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
  });
}
