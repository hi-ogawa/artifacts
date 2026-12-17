import indexHtml from "./index.html";

const CONTENT_TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  svg: "image/svg+xml; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const [prefix, ...segments] = pathname.slice(1).split("/");
    if (pathname === "/") {
      return new Response(indexHtml, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    const archived = pathname.slice(1).replace(/\.html$/, "");
    if (ARCHIVED_PAGES.includes(archived)) {
      return Response.redirect(
        new URL(`/_gist/${ARCHIVE_GIST}/${archived}.html`, request.url),
        302,
      );
    }
    if (prefix !== "_gist" && prefix !== "_github") {
      return createErrorResponse(404, "Nothing is served at this path.");
    }

    const upstreamUrl = getUpstreamUrl(prefix, segments);
    if (!upstreamUrl) {
      return createErrorResponse(400, `Expected ${getUsage(prefix)}.`);
    }
    const user = segments[0];
    if (!getAllowedUsers(env).has(user.toLowerCase())) {
      return createErrorResponse(
        403,
        `User "${user}" is not in ALLOWED_USERS.`,
      );
    }

    const upstream = await fetch(upstreamUrl, {
      cf: { cacheEverything: true, cacheTtl: 300 },
    });
    if (!upstream.ok) {
      return createErrorResponse(
        upstream.status,
        `GitHub returned ${upstream.status} for this file.`,
      );
    }
    return new Response(upstream.body, {
      headers: {
        "Content-Type": getContentType(segments.at(-1)),
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};

// Pages that used to be served from this repository, moved to an archive gist
// in https://github.com/hi-ogawa/artifacts/issues/7. Their old URLs redirect there.
const ARCHIVE_GIST = "hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae";
const ARCHIVED_PAGES = [
  "toy-midi-pr-370-group-clip-movement",
  "toy-midi-score-viewer-home-page",
  "vite-plugin-react-ppr-component-flow",
  "vite-plugin-react-ppr-prerender-readiness",
  "vite-plugin-react-rsc-load-id-journey",
  "vite-plus-vitest-integration",
  "vite-pr-22829",
  "vitest-pr-10554",
  "vitest-pr-10708-warm-modules",
  "vitest-pr-10726-adaptive-sessions",
  "vitest-pr-10733-transform-location",
  "youtube-audio-replacement-mixer-options",
];

function getUpstreamUrl(prefix, segments) {
  if (!segments.every(isSafeSegment)) {
    return;
  }
  if (prefix === "_gist" && segments.length >= 3) {
    const [user, id, ...file] = segments;
    return `https://gist.githubusercontent.com/${user}/${id}/raw/${file.join("/")}`;
  }
  if (prefix === "_github" && segments.length >= 4) {
    return `https://raw.githubusercontent.com/${segments.join("/")}`;
  }
}

// URL parsing would resolve a segment that decodes to "..", letting the
// upstream path escape the allowlisted user.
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

function getUsage(prefix) {
  return prefix === "_gist"
    ? "/_gist/<user>/<id>/<file> or /_gist/<user>/<id>/<rev>/<file>"
    : "/_github/<user>/<repo>/<ref>/<path...>";
}

function getAllowedUsers(env) {
  return new Set(
    (env.ALLOWED_USERS ?? "")
      .split(",")
      .map((user) => user.trim().toLowerCase())
      .filter(Boolean),
  );
}

function getContentType(filename) {
  const extension = filename.split(".").pop().toLowerCase();
  return CONTENT_TYPES[extension] ?? "text/plain; charset=utf-8";
}

const STATUS_TEXTS = {
  400: "Bad request",
  403: "Forbidden",
  404: "Not found",
};

// The message can contain parts of the request
// path, so it is escaped to keep a crafted URL from injecting markup.
function createErrorResponse(status, message) {
  const title = `${status} ${STATUS_TEXTS[status] ?? "Error"}`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title} · artifacts</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 720px; margin: 60px auto; padding: 0 20px; line-height: 1.6; color: #1a1a1a; }
  h1 { font-size: 20px; }
  p { color: #666; }
  a { color: #0969da; }
</style>
</head>
<body>
  <h1>${title}</h1>
  <p>${escapeHtml(message)} See <a href="/">the routes</a>.</p>
</body>
</html>
`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
