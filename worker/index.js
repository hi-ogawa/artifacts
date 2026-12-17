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
    if (prefix !== "_gist" && prefix !== "_github") {
      return env.ASSETS.fetch(request);
    }

    const upstreamUrl = getUpstreamUrl(prefix, segments);
    if (!upstreamUrl) {
      return createTextResponse(
        400,
        `Expected ${getUsage(prefix)}. See / for usage.`,
      );
    }
    const user = segments[0];
    if (!getAllowedUsers(env).has(user.toLowerCase())) {
      return createTextResponse(
        403,
        `User "${user}" is not in ALLOWED_USERS. See / for usage.`,
      );
    }

    const upstream = await fetch(upstreamUrl, {
      cf: { cacheEverything: true, cacheTtl: 300 },
    });
    if (!upstream.ok) {
      return createTextResponse(
        upstream.status,
        `GitHub returned ${upstream.status}`,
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

function createTextResponse(status, body) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
