const STATUS_TEXTS = {
  400: "Bad request",
  403: "Forbidden",
  404: "Not found",
  501: "Not implemented",
  502: "Bad gateway",
};

// The message can contain parts of the request
// path, so it is escaped to keep a crafted URL from injecting markup.
export function createErrorResponse(status, message) {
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
