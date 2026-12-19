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
    if (prefix === "_live") {
      return new Response(liveShellHtml, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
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

// A /_live page reaches the Worker only before public/_live/sw.js controls it,
// so this installs the service worker and reloads.
const liveShellHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Loading · artifacts</title>
<style>body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 720px; margin: 60px auto; padding: 0 20px; color: #666; }</style>
</head>
<body>
<p id="status">Starting live mode…</p>
<script>
(async () => {
  const status = document.getElementById("status");
  if (!("serviceWorker" in navigator)) {
    status.textContent = "Live mode needs service workers, which this browser does not support.";
    return;
  }
  await navigator.serviceWorker.register("/_live/sw.js", { scope: "/_live/" });
  await navigator.serviceWorker.ready;
  // A new service worker claims this page. One already active, as after a hard
  // reload, does not, but it controls the next load.
  if (!navigator.serviceWorker.controller) {
    await Promise.race([
      new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true })),
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  }
  // Reaching this page again right after a reload means the service worker
  // could not take control, so stop instead of reloading in a loop.
  if (Date.now() - Number(sessionStorage.getItem("live-reload")) < 5000) {
    status.textContent = "Live mode could not start. Reload to try again.";
    return;
  }
  sessionStorage.setItem("live-reload", String(Date.now()));
  location.reload();
})();
</script>
</body>
</html>
`;

const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>artifacts</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 720px; margin: 60px auto; padding: 0 20px; line-height: 1.6; color: #1a1a1a; }
  header { display: flex; align-items: baseline; gap: 12px; }
  h1 { font-size: 20px; }
  h2 { font-size: 16px; margin-top: 40px; }
  p { color: #666; }
  .source { margin: 0; font-size: 14px; }
  ul { padding-left: 18px; }
  li { margin: 6px 0; }
  a { color: #0969da; }
  code { background: #f3f3f3; padding: 1px 4px; border-radius: 3px; }
  footer { margin-top: 40px; font-size: 14px; }
</style>
</head>
<body>
  <header>
    <h1>artifacts</h1>
    <p class="source"><a href="https://github.com/hi-ogawa/artifacts">GitHub</a></p>
  </header>
  <p>Serves HTML artifacts from public GitHub gists and repositories as real pages, so they can be shared right after a push.</p>

  <h2>Routes</h2>
  <ul>
    <li><code>/_gist/&lt;user&gt;/&lt;id&gt;/&lt;file&gt;</code> — a gist file</li>
    <li><code>/_gist/&lt;user&gt;/&lt;id&gt;/&lt;rev&gt;/&lt;file&gt;</code> — a gist file at a revision</li>
    <li><code>/_github/&lt;user&gt;/&lt;repo&gt;/&lt;ref&gt;/&lt;path...&gt;</code> — a repository file</li>
    <li><code>/_live/&lt;any path above&gt;</code> — the latest version, reloaded on each push</li>
  </ul>
  <p>Only users in <code>ALLOWED_USERS</code> are served. The content type comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.</p>
  <p>Responses are cached for 5 minutes, so a branch ref can lag a push. Pin a commit or gist revision for an exact version.</p>

  <footer>
    <p>Pages that used to be served from the root of this site are in the <a href="/_gist/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae/index.html">archive gist</a>, and their old URLs redirect there.</p>
  </footer>
</body>
</html>
`;
