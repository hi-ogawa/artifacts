# artifacts

A Cloudflare Worker that serves HTML artifacts from public GitHub gists and repositories as real pages, so an artifact can be shared right after a push, with no commit or deploy here. Artifacts are created with agents using the [ho-artifacts skill](https://github.com/hi-ogawa/dotfiles/blob/main/skills/ho-artifacts/SKILL.md). Deployed to https://artifacts.hiro18181.workers.dev via [CI/CD](https://developers.cloudflare.com/workers/ci-cd/).

## Routes

| Route | Upstream |
| --- | --- |
| `/_gist/<user>/<id>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<file>` |
| `/_gist/<user>/<id>/<rev>/<file>` | `https://gist.githubusercontent.com/<user>/<id>/raw/<rev>/<file>` |
| `/_github/<user>/<repo>/<ref>/<path...>` | `https://raw.githubusercontent.com/<user>/<repo>/<ref>/<path...>` |

- Only users in `ALLOWED_USERS` (`vars` in `wrangler.jsonc`, comma-separated) are served. Other users get 403, and an empty value disables the routes.
- `Content-Type` comes from the file extension, so HTML renders and relative links to other files in the same gist or folder resolve.
- Responses are cached for 5 minutes, like GitHub's raw endpoints, so a branch ref can lag a push. A commit SHA or gist revision pins an exact version.

`src/` holds the root page and the 404 page, served as static assets.

## Legacy pages

Pages that used to live in `src/` moved to an [archive gist](https://gist.github.com/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae) ([#7](https://github.com/hi-ogawa/artifacts/issues/7)). `src/_redirects` keeps their old URLs working by redirecting them to `/_gist`.

## Deploying your own

Fork the repository, set `ALLOWED_USERS` to your own GitHub accounts, delete `src/_redirects`, and deploy with `npx wrangler deploy` or [Workers CI/CD](https://developers.cloudflare.com/workers/ci-cd/).

## Development

```sh
npx wrangler dev
curl -i http://localhost:8787/_gist/<user>/<id>/<file>.html
```
