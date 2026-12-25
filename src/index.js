import {
  getSessionToken,
  handleAuth,
  isAuthConfigured,
  redirectToLogin,
} from "./auth.js";
import { createErrorResponse } from "./error-response.js";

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
    if (
      (prefix === "_auth" || prefix === "_private") &&
      !isAuthConfigured(env)
    ) {
      return createErrorResponse(
        501,
        "GitHub sign-in is not configured on this deployment.",
      );
    }
    if (prefix === "_auth") {
      const response = await handleAuth(request, env, segments.join("/"));
      return (
        response ?? createErrorResponse(404, "Nothing is served at this path.")
      );
    }
    if (prefix !== "_gist" && prefix !== "_github" && prefix !== "_private") {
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

    if (prefix === "_private") {
      return fetchPrivate(request, env, upstreamUrl, segments.at(-1));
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
  if (prefix === "_private" && segments.length >= 4) {
    const [user, repo, ref, ...path] = segments;
    return `https://api.github.com/repos/${user}/${repo}/contents/${path.join("/")}?ref=${ref}`;
  }
}

// Reads the file as the signed-in viewer, so GitHub decides access. The
// response is never shared through a cache, because another viewer may
// not be allowed to see it.
async function fetchPrivate(request, env, upstreamUrl, filename) {
  const { pathname, search } = new URL(request.url);
  const returnTo = pathname + search;
  const token = await getSessionToken(request, env);
  if (!token) {
    return redirectToLogin(returnTo);
  }
  const upstream = await fetch(upstreamUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.raw+json",
      "User-Agent": "artifacts-worker",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  // An expired or revoked token. Signing in again issues a new one.
  if (upstream.status === 401) {
    return redirectToLogin(returnTo);
  }
  if (!upstream.ok) {
    return createErrorResponse(
      upstream.status,
      `GitHub returned ${upstream.status} for this file. The signed-in account may lack access to the repository, or the GitHub App may not be installed on it.`,
    );
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": getContentType(filename),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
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
  if (prefix === "_gist") {
    return "/_gist/<user>/<id>/<file> or /_gist/<user>/<id>/<rev>/<file>";
  }
  return `/${prefix}/<user>/<repo>/<ref>/<path...>`;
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
    <li><code>/_private/&lt;user&gt;/&lt;repo&gt;/&lt;ref&gt;/&lt;path...&gt;</code> — a private repository file, after signing in with GitHub (<a href="/_auth/logout">sign out</a>)</li>
  </ul>
  <p>Only users in <code>ALLOWED_USERS</code> are served. The content type comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.</p>
  <p>Responses are cached for 5 minutes, so a branch ref can lag a push. Pin a commit or gist revision for an exact version.</p>
  <p><code>/_private</code> reads each file with the visitor's own GitHub sign-in, so it serves only what that account can read in repositories where the site's GitHub App is installed. These responses are never cached.</p>

  <footer>
    <p>Pages that used to be served from the root of this site are in the <a href="/_gist/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae/index.html">archive gist</a>, and their old URLs redirect there.</p>
  </footer>
</body>
</html>
`;
