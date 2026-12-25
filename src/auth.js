// GitHub App sign-in for /_private routes. The server keeps no session
// state: the viewer's GitHub user token lives in an AES-GCM encrypted
// cookie, and GitHub decides on each request what that viewer can read.

import { createErrorResponse } from "./error-response.js";

const SESSION_COOKIE = "artifacts_session";
const STATE_COOKIE = "artifacts_auth_state";
const STATE_MAX_AGE = 10 * 60;
// Used when the GitHub App has user token expiration turned off, so the
// token response has no expires_in.
const DEFAULT_SESSION_MAX_AGE = 30 * 24 * 60 * 60;

export function isAuthConfigured(env) {
  return Boolean(
    env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET,
  );
}

export async function getSessionToken(request, env) {
  const session = await unseal(
    env.SESSION_SECRET,
    getCookie(request, SESSION_COOKIE),
  );
  return session?.token;
}

export function redirectToLogin(returnTo) {
  const headers = new Headers({
    Location: `/_auth/login?return_to=${encodeURIComponent(returnTo)}`,
  });
  headers.append("Set-Cookie", clearCookie(SESSION_COOKIE, "/"));
  return new Response(null, { status: 302, headers });
}

// Returns undefined for an unknown /_auth path, so the caller can 404.
export async function handleAuth(request, env, action) {
  if (action === "login") {
    return login(request, env);
  }
  if (action === "callback") {
    return callback(request, env);
  }
  if (action === "logout") {
    const headers = new Headers({ Location: "/" });
    headers.append("Set-Cookie", clearCookie(SESSION_COOKIE, "/"));
    return new Response(null, { status: 302, headers });
  }
}

async function login(request, env) {
  const url = new URL(request.url);
  const returnTo = getSafeReturnTo(url.searchParams.get("return_to"));
  const state = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", getCallbackUrl(url));
  authorizeUrl.searchParams.set("state", state);

  const sealed = await seal(
    env.SESSION_SECRET,
    { state, returnTo },
    STATE_MAX_AGE,
  );
  const headers = new Headers({ Location: authorizeUrl.toString() });
  headers.append(
    "Set-Cookie",
    setCookie(STATE_COOKIE, sealed, "/_auth", STATE_MAX_AGE),
  );
  return new Response(null, { status: 302, headers });
}

async function callback(request, env) {
  const url = new URL(request.url);
  const saved = await unseal(
    env.SESSION_SECRET,
    getCookie(request, STATE_COOKIE),
  );
  const state = url.searchParams.get("state");
  if (!saved || !state || saved.state !== state) {
    return createErrorResponse(
      400,
      "Sign-in expired or was not started here. Try again.",
    );
  }
  const code = url.searchParams.get("code");
  if (!code) {
    return createErrorResponse(
      400,
      "GitHub did not return an authorization code.",
    );
  }

  const tokenResponse = await fetch(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "artifacts-worker",
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: getCallbackUrl(url),
      }),
    },
  );
  const result = await tokenResponse.json().catch(() => ({}));
  if (!result.access_token) {
    return createErrorResponse(
      502,
      `GitHub did not issue a token: ${result.error_description ?? result.error ?? tokenResponse.status}.`,
    );
  }

  // The prototype keeps only the access token. When it expires, the next
  // /_private request gets 401 from GitHub and sends the viewer through
  // sign-in again, which GitHub approves without a prompt.
  const maxAge = result.expires_in ?? DEFAULT_SESSION_MAX_AGE;
  const sealed = await seal(
    env.SESSION_SECRET,
    { token: result.access_token },
    maxAge,
  );
  const headers = new Headers({ Location: saved.returnTo });
  headers.append("Set-Cookie", setCookie(SESSION_COOKIE, sealed, "/", maxAge));
  headers.append("Set-Cookie", clearCookie(STATE_COOKIE, "/_auth"));
  return new Response(null, { status: 302, headers });
}

function getCallbackUrl(url) {
  return `${url.origin}/_auth/callback`;
}

// Only same-site paths, so the sign-in flow can't be used as an open
// redirect. "//host" and "/\host" are both treated as another origin by
// browsers.
function getSafeReturnTo(value) {
  if (value && value.startsWith("/") && !/^\/[/\\]/.test(value)) {
    return value;
  }
  return "/";
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return rest.join("=");
    }
  }
}

function setCookie(name, value, path, maxAge) {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function clearCookie(name, path) {
  return setCookie(name, "", path, 0);
}

// Sealed values carry their own expiry, because the cookie's Max-Age is
// only a request to the browser.
export async function seal(secret, data, maxAge) {
  const key = await getKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(
    JSON.stringify({ data, exp: Date.now() + maxAge * 1000 }),
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext),
  );
  const sealed = new Uint8Array(iv.length + ciphertext.length);
  sealed.set(iv);
  sealed.set(ciphertext, iv.length);
  return toBase64Url(sealed);
}

export async function unseal(secret, value) {
  if (!value) {
    return;
  }
  try {
    const sealed = fromBase64Url(value);
    const key = await getKey(secret);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.slice(0, 12) },
      key,
      sealed.slice(12),
    );
    const { data, exp } = JSON.parse(new TextDecoder().decode(plaintext));
    if (Date.now() < exp) {
      return data;
    }
  } catch {
    // A tampered, truncated, or old-key cookie reads as signed out.
  }
}

async function getKey(secret) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
