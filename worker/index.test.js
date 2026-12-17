import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import worker from "./index.js";

let upstreamRequests;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  upstreamRequests = [];
  globalThis.fetch = async (url) => {
    upstreamRequests.push(url);
    if (url.includes("/missing")) {
      return new Response("404: Not Found", { status: 404 });
    }
    return new Response("upstream body", {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const env = {
  ALLOWED_USERS: "hi-ogawa, Hi-Ogawa-Agent",
  ASSETS: { fetch: async () => new Response("asset") },
};

function request(path, init) {
  return worker.fetch(new Request(`https://example.com${path}`, init), env);
}

test("proxies a gist file with a content type from its extension", async () => {
  const res = await request("/_gist/hi-ogawa/abc123/page.html");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(res.headers.get("content-security-policy"), null);
  assert.equal(await res.text(), "upstream body");
  assert.deepEqual(upstreamRequests, [
    "https://gist.githubusercontent.com/hi-ogawa/abc123/raw/page.html",
  ]);
});

test("proxies a gist file at a revision", async () => {
  const res = await request("/_gist/hi-ogawa-agent/abc123/rev456/figure.svg");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/svg+xml; charset=utf-8");
  assert.deepEqual(upstreamRequests, [
    "https://gist.githubusercontent.com/hi-ogawa-agent/abc123/raw/rev456/figure.svg",
  ]);
});

test("proxies a repository file", async () => {
  const res = await request("/_github/hi-ogawa/repo/main/dir/app.js");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.deepEqual(upstreamRequests, [
    "https://raw.githubusercontent.com/hi-ogawa/repo/main/dir/app.js",
  ]);
});

test("falls back to text/plain for unknown extensions", async () => {
  const res = await request("/_github/hi-ogawa/repo/main/LICENSE");
  assert.equal(res.headers.get("content-type"), "text/plain; charset=utf-8");
});

test("rejects users outside the allowlist", async () => {
  const res = await request("/_github/someone/repo/main/index.html");
  assert.equal(res.status, 403);
  assert.deepEqual(upstreamRequests, []);
});

test("allows no users when ALLOWED_USERS is unset", async () => {
  const res = await worker.fetch(
    new Request("https://example.com/_gist/hi-ogawa/abc123/page.html"),
    { ASSETS: env.ASSETS },
  );
  assert.equal(res.status, 403);
  assert.deepEqual(upstreamRequests, []);
});

test("rejects encoded dot segments and slashes", async () => {
  // URL parsing resolves encoded dot segments first, landing on another user
  const escaped = await request(
    "/_github/hi-ogawa/repo/main/%2e%2e/%2e%2e/%2e%2e/someone/repo/main/index.html",
  );
  assert.equal(escaped.status, 403);
  for (const path of [
    "/_github/hi-ogawa/repo/main/.%2E/x.html",
    "/_gist/hi-ogawa/abc123/%2F..%2Fx.html",
    "/_gist/hi-ogawa/abc123/%5c..%5cx.html",
    "/_gist/hi-ogawa//page.html",
    "/_gist/hi-ogawa/abc123/%E0%A4%A.html",
  ]) {
    const res = await request(path);
    assert.equal(res.status, 400, path);
  }
  assert.deepEqual(upstreamRequests, []);
});

test("rejects incomplete paths", async () => {
  assert.equal((await request("/_gist/hi-ogawa/abc123")).status, 400);
  assert.equal((await request("/_github/hi-ogawa/repo/main")).status, 400);
});

test("maps upstream errors to 404", async () => {
  const res = await request("/_gist/hi-ogawa/abc123/missing.html");
  assert.equal(res.status, 404);
});

test("rejects other methods", async () => {
  const res = await request("/_gist/hi-ogawa/abc123/page.html", { method: "POST" });
  assert.equal(res.status, 405);
});

test("serves other paths from static assets", async () => {
  const res = await request("/index.html");
  assert.equal(await res.text(), "asset");
  assert.deepEqual(upstreamRequests, []);
});
