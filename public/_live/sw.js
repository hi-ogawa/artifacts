// Serves /_live/<proxy path> as the latest version of the proxied file.
// It resolves the gist or branch to its newest revision or commit with the
// GitHub API, then fetches the pinned proxy URL, which no cache can make stale.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith("/_live/")) {
    return;
  }
  if (url.pathname === "/_live/sw.js") {
    return;
  }
  event.respondWith(handle(event.request, url));
});

const POLL_PATH = "/_live/_version";

async function handle(request, url) {
  if (url.pathname === POLL_PATH) {
    const target = parse(url.searchParams.get("path") ?? "");
    const version = target && (await resolve(target, true).catch(() => null));
    return Response.json({ version: version ?? null });
  }

  const target = parse(url.pathname.slice("/_live".length));
  if (!target) {
    return errorResponse(400, "Expected /_live/_gist/<user>/<id>/<file> or /_live/_github/<user>/<repo>/<ref>/<path...>.");
  }
  if (target.pinned) {
    return Response.redirect(new URL(target.path + url.search, url), 302);
  }

  const isDocument = request.mode === "navigate";
  let version;
  try {
    version = await resolve(target, isDocument);
  } catch (error) {
    return errorResponse(502, error.message);
  }
  const response = await fetch(target.pin(version) + url.search);
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!isDocument || !contentType.startsWith("text/html")) {
    return response;
  }
  const html = injectPoller(await response.text(), target.path, version);
  return new Response(html, { status: response.status, headers: response.headers });
}

// A pinned path already shows an exact version, so it is not parsed for live use.
function parse(path) {
  const [prefix, ...segments] = path.replace(/^\//, "").split("/");
  if (prefix === "_gist" && segments.length >= 3) {
    const [user, id, ...rest] = segments;
    const file = rest.join("/");
    return {
      path: `/${prefix}/${segments.join("/")}`,
      key: `gist:${id}`,
      pinned: rest.length > 1,
      api: `https://api.github.com/gists/${id}/commits?per_page=1`,
      readVersion: async (response) => (await response.json())[0]?.version,
      pin: (version) => `/_gist/${user}/${id}/${version}/${file}`,
    };
  }
  if (prefix === "_github" && segments.length >= 4) {
    const [user, repo, ref, ...rest] = segments;
    return {
      path: `/${prefix}/${segments.join("/")}`,
      key: `github:${user}/${repo}/${ref}`,
      pinned: /^[0-9a-f]{40}$/i.test(ref),
      api: `https://api.github.com/repos/${user}/${repo}/commits/${ref}`,
      headers: { Accept: "application/vnd.github.sha" },
      readVersion: async (response) => (await response.text()).trim(),
      pin: (version) => `/_github/${user}/${repo}/${version}/${rest.join("/")}`,
    };
  }
}

// Subresources reuse the version their page resolved, so a page and its
// scripts never mix two revisions and cost no extra API calls.
const versions = new Map();

async function resolve(target, refresh) {
  if (!refresh && versions.has(target.key)) {
    return versions.get(target.key);
  }
  // "no-cache" revalidates with the stored ETag, and GitHub does not count a
  // 304 response against the rate limit.
  const response = await fetch(target.api, { cache: "no-cache", headers: target.headers });
  if (!response.ok) {
    const remaining = response.headers.get("X-RateLimit-Remaining");
    throw new Error(
      remaining === "0"
        ? "GitHub API rate limit reached. It resets within an hour."
        : `GitHub API returned ${response.status} for ${target.key}.`,
    );
  }
  const version = await target.readVersion(response);
  versions.set(target.key, version);
  return version;
}

function injectPoller(html, path, version) {
  const script = `<script>
(() => {
  const path = ${JSON.stringify(path)};
  const version = ${JSON.stringify(version)};
  setInterval(async () => {
    if (document.visibilityState !== "visible") return;
    const response = await fetch("${POLL_PATH}?path=" + encodeURIComponent(path));
    const data = await response.json().catch(() => ({}));
    if (data.version && data.version !== version) location.reload();
  }, 3000);
})();
</script>`;
  // After <head>, or after the doctype, so the page keeps standards mode.
  const head = html.match(/<head[^>]*>/i) ?? html.match(/<!doctype[^>]*>/i);
  if (head) {
    const end = head.index + head[0].length;
    return html.slice(0, end) + script + html.slice(end);
  }
  return script + html;
}

function errorResponse(status, message) {
  const escaped = message.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  return new Response(
    `<!DOCTYPE html><title>${status} · artifacts</title><body style="font-family: monospace; max-width: 720px; margin: 60px auto; padding: 0 20px"><h1 style="font-size: 20px">${status}</h1><p>${escaped}</p></body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
