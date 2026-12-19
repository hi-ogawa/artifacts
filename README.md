# artifacts

https://artifacts.hiro18181.workers.dev

A Cloudflare Worker that serves HTML artifacts from public GitHub gists and repositories as real pages, so an artifact can be shared right after a push, with no commit or deploy here. Artifacts are created with agents using the [ho-artifacts skill](https://github.com/hi-ogawa/dotfiles/blob/main/skills/ho-artifacts/SKILL.md).

## Routes

| Route | Upstream |
| --- | --- |
| `/_gist/<user>/<id>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<file>` |
| `/_gist/<user>/<id>/<rev>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<rev>/<file>` |
| `/_github/<user>/<repo>/<ref>/<path...>` | `https://raw.githubusercontent.com/<user>/<repo>/<ref>/<path...>` |

- Only users in `ALLOWED_USERS` (`vars` in `wrangler.jsonc`, comma-separated) are served. Other users get 403, and an empty value disables the routes.
- `Content-Type` comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.
- Responses are cached for 5 minutes, like GitHub's raw endpoints, so a branch ref can lag a push. A commit SHA or gist revision pins an exact version.

Examples:

- Gist: [`/_gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html`](https://artifacts.hiro18181.workers.dev/_gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html)
- Repository: [`/_github/hi-ogawa/artifacts/main/examples/hello.html`](https://artifacts.hiro18181.workers.dev/_github/hi-ogawa/artifacts/main/examples/hello.html), the page in [`examples/`](examples/hello.html)

## Live mode

Prefixing a route with `/_live` shows the latest push and reloads the page when a new one lands, for iterating on an artifact without the 5-minute cache.

```text
/_live/_gist/<user>/<id>/<file>
/_live/_github/<user>/<repo>/<ref>/<path...>
```

A service worker (`public/_live/sw.js`) resolves the gist or branch to its newest revision or commit with the GitHub API from the browser, then serves the pinned `/_gist` or `/_github` URL, which is never stale. The page polls every 3 seconds, and GitHub does not count unchanged (304) responses against its rate limit of 60 requests an hour. A `/_live` URL that already names a revision or commit SHA redirects to the plain route.

## Legacy pages

Pages that used to live in `src/` moved to an [archive gist](https://gist.github.com/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae) ([#7](https://github.com/hi-ogawa/artifacts/issues/7)). `public/_redirects` keeps their old URLs working by redirecting them to `/_gist`.

## Deploying your own

Fork the repository, set `ALLOWED_USERS` to your own GitHub accounts, delete `public/_redirects`, and run `npx wrangler deploy`.

## Development

```sh
npx wrangler dev
curl -i http://localhost:8787/_github/hi-ogawa/artifacts/main/examples/hello.html
```
