# artifacts

https://artifacts.hiro18181.workers.dev

A Cloudflare Worker that serves HTML artifacts from public GitHub gists and repositories as real pages, so an artifact can be shared right after a push, with no commit or deploy here. Artifacts are created with agents using the [ho-artifacts skill](https://github.com/hi-ogawa/dotfiles/blob/main/skills/ho-artifacts/SKILL.md).

## Routes

| Route | Upstream |
| --- | --- |
| `/gist/<user>/<id>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<file>` |
| `/gist/<user>/<id>/<rev>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<rev>/<file>` |
| `/github/<user>/<repo>/<ref>/<path...>` | `https://raw.githubusercontent.com/<user>/<repo>/<ref>/<path...>` |

- Only users in `ALLOWED_USERS` (`vars` in `wrangler.jsonc`, comma-separated) are served. Other users get 403, and an empty value disables the routes.
- `Content-Type` comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.
- Responses are cached for 5 minutes, like GitHub's raw endpoints, so a branch ref can lag a push. A commit SHA or gist revision pins an exact version.
- The earlier `/_gist` and `/_github` prefixes redirect permanently to `/gist` and `/github`, so links shared before the rename keep working.

Examples:

- Gist: [`/gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html`](https://artifacts.hiro18181.workers.dev/gist/hi-ogawa/5b414414066b85b07eb99d8a726affbd/sparse-refs-playground.html)
- Repository: [`/github/hi-ogawa/artifacts/main/examples/hello.html`](https://artifacts.hiro18181.workers.dev/github/hi-ogawa/artifacts/main/examples/hello.html), the page in [`examples/`](examples/hello.html)

## Legacy pages

Pages that used to live in `src/` moved to an [archive gist](https://gist.github.com/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae) ([#7](https://github.com/hi-ogawa/artifacts/issues/7)). `public/_redirects` keeps their old URLs working by redirecting them to `/gist`.

## Deploying your own

Fork the repository, set `ALLOWED_USERS` to your own GitHub accounts, delete `public/_redirects`, and run `npx wrangler deploy`.

## Development

```sh
npx wrangler dev
curl -i http://localhost:8787/github/hi-ogawa/artifacts/main/examples/hello.html
```
