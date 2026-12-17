# artifacts

Throw-away research artifacts. Created with agents using the [ho-artifacts skill](https://github.com/hi-ogawa/dotfiles/blob/main/skills/ho-artifacts/SKILL.md). Deployed to https://artifacts.hiro18181.workers.dev via [CI/CD](https://developers.cloudflare.com/workers/ci-cd/).

Static files in `src/` are served at `/`. The Worker in `worker/index.js` also proxies public GitHub files from the users in `ALLOWED_USERS` (`vars` in `wrangler.jsonc`, comma-separated), with a `Content-Type` from the file extension, so HTML pages render and their relative links resolve without committing them here:

- `/_gist/<user>/<id>/<file>` and `/_gist/<user>/<id>/<rev>/<file>` serve `https://gist.githubusercontent.com/<user>/<id>/raw/...`
- `/_github/<user>/<repo>/<ref>/<path...>` serves `https://raw.githubusercontent.com/<user>/<repo>/<ref>/<path...>`

Other users get 403, and an empty `ALLOWED_USERS` disables the proxy routes. Responses are cached for 5 minutes, like GitHub's raw endpoints.

Pages that used to live in `src/` moved to an [archive gist](https://gist.github.com/hi-ogawa/ad43eb1cde0534a6e38f9a91bcaad8ae) ([#7](https://github.com/hi-ogawa/artifacts/issues/7)). `src/_redirects` keeps their old URLs working by redirecting them to `/_gist`. A fork can delete that file.

```sh
# local preview of static files only
npx serve src
pnpm dlx serve src

# local preview including proxy routes
npx wrangler dev
curl -i http://localhost:8787/_gist/hi-ogawa/<id>/<file>.html
```
