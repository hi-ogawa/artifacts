# artifacts

https://artifacts.hiro18181.workers.dev

A Cloudflare Worker that serves HTML artifacts from public GitHub gists and repositories as real pages, so an artifact can be shared right after a push, with no commit or deploy here. Artifacts are created with agents using the [ho-artifacts skill](https://github.com/hi-ogawa/dotfiles/blob/main/skills/ho-artifacts/SKILL.md).

## Routes

| Route | Upstream |
| --- | --- |
| `/_gist/<user>/<id>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<file>` |
| `/_gist/<user>/<id>/<rev>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<rev>/<file>` |
| `/_github/<user>/<repo>/<ref>/<path...>` | `https://raw.githubusercontent.com/<user>/<repo>/<ref>/<path...>` |
| `/_private/<user>/<repo>/<ref>/<path...>` | `https://api.github.com/repos/<user>/<repo>/contents/<path...>?ref=<ref>`, read as the signed-in visitor |

- Only users in `ALLOWED_USERS` (`vars` in `wrangler.jsonc`, comma-separated) are served. Other users get 403, and an empty value disables the routes.
- `Content-Type` comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.
- Responses are cached for 5 minutes, like GitHub's raw endpoints, so a branch ref can lag a push. A commit SHA or gist revision pins an exact version.

Examples:

- Gist: [`/_gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html`](https://artifacts.hiro18181.workers.dev/_gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html)
- Repository: [`/_github/hi-ogawa/artifacts/main/examples/hello.html`](https://artifacts.hiro18181.workers.dev/_github/hi-ogawa/artifacts/main/examples/hello.html), the page in [`examples/`](examples/hello.html)

## Private repositories

`/_private` serves files from private repositories through a GitHub App ([#6](https://github.com/hi-ogawa/artifacts/issues/6)). A visitor without a session is sent through GitHub sign-in at `/_auth/login`, and the Worker stores their GitHub user token in an encrypted `HttpOnly` cookie. It keeps no session state of its own. Each request reads the file with that token, so GitHub decides access: the visitor sees a file only if their account can read the repository and the app is installed on it. These responses are sent with `Cache-Control: private, no-store`.

- `ALLOWED_USERS` applies to `/_private` too, so only repositories owned by those users are reachable.
- When the token expires, which is 8 hours by default, the next request goes through sign-in again, and GitHub approves it without a prompt.
- `/_auth/logout` clears the cookie.
- Without the secrets below, `/_auth` and `/_private` return 501.

Setup:

1. Create a GitHub App with Repository permissions › Contents: Read-only, and no other permissions. Set the callback URL to `https://<worker-host>/_auth/callback`, and add `http://localhost:8787/_auth/callback` for local development. Webhooks can be turned off.
2. Install the app on the account that owns the private repositories, and select those repositories.
3. Set the Worker secrets: `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from the app's settings, and `SESSION_SECRET`, a random string that encrypts cookies, for example from `openssl rand -base64 32`. Changing `SESSION_SECRET` signs everyone out.

   ```sh
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET
   ```

For local development, put the same three values in `.dev.vars`, which is ignored by git.

## Legacy pages

Pages that used to live in `src/` moved to an [archive gist](https://gist.github.com/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae) ([#7](https://github.com/hi-ogawa/artifacts/issues/7)). `public/_redirects` keeps their old URLs working by redirecting them to `/_gist`.

## Deploying your own

Fork the repository, set `ALLOWED_USERS` to your own GitHub accounts, delete `public/_redirects`, and run `npx wrangler deploy`.

## Development

```sh
npx wrangler dev
curl -i http://localhost:8787/_github/hi-ogawa/artifacts/main/examples/hello.html
```
