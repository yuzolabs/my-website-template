---
name: cloudflare-workers
description: Repository-specific rules for using the cf CLI and Cloudflare Workers Static Assets in this template.
---

# Cloudflare Workers

Follow these repository-specific rules when working with `cf` and Cloudflare Workers Static Assets. For general `cf` usage, use the official `cf-cli` Agent Skill (`skills/cf-cli` in `cloudflare/skills`, not vendored here; its text may still call `cf` "beta", while `cf` is now a 1.0 release candidate) or the `cf` docs. For repository overview, scripts, and CI, see `README.md`.

## Configuration and versions

- `cloudflare.config.ts` exists: always use `cf`. Never create `wrangler.jsonc` or `wrangler.toml`, never install Wrangler, and never run `cf init` or `cf migrate`.
- Never delete or bypass `cloudflare.config.ts`. Without it, `cf dev`, `cf build`, `cf deploy`, and `cf previews deploy` run automatic configuration; in CI or without a terminal they install packages and edit project files without asking.
- `cloudflare.config.ts` accepts only `--mode development` and `--mode staging`; implicit mode and `production` throw. `cf previews deploy` evaluates it with `isPreview: true` and targets the staging Worker. `previewUrls: false` controls Version URLs, which are separate from Worker Previews.
- `cf` and `@cloudflare/vite-plugin` are pinned 1.0/2.0 release candidates in `package.json` and must be updated together (Dependabot group `cloudflare-cli`).
- Node.js is pinned in `.nvmrc` and Bun in `packageManager`; `scripts/runtime-versions.test.mjs` verifies that the pinned Node.js satisfies every direct devDependency `engines.node`.
- `cf` does not support the Bun runtime. `package.json` scripts invoke `cf`, whose `#!/usr/bin/env node` shebang runs it on Node.js. Use Bun for installing dependencies, running scripts, and tests. Outside `bun run`, call `node_modules/.bin/cf`.

## Build and static assets

- Build flow: `site/` -> `bun run build` -> `dist/` -> Vite `publicDir: 'dist'` -> `cf build` writes Build Output to `.cloudflare/output/v1/`. `cf build` and `cf deploy` run `vite build`, not `package.json` `build`, so always build `site/` first (the `package.json` scripts do this).
- `cf deploy ./dist` (assets-only directory deploy) is not used here: it skips prebuilt mode/target checks and cannot be combined with `--prebuilt`.
- Static asset settings in use: `notFoundHandling: '404-page'` (`site/404.html` must exist) and default `htmlHandling` (`auto-trailing-slash`, so `/index.html` and `/page.html` redirect with 307; link to `/` and `/page`). Unused options include `basePath` (serve under a path prefix; also requires Vite `base` and prefixed `_headers` paths) and `runWorkerFirst`.
- `_headers`: Cloudflare keeps only the last rule for a repeated pattern, and joins values of the same header from multiple matching rules with commas. `site/_headers` sets default security headers (CSP allowing only same-origin resources plus `'inline-speculation-rules'`). Staging builds merge `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` into the existing `/*` rule. Default asset caching is `public, max-age=0, must-revalidate` with ETag.

## Commands and docs lookup

- Local commands (no upload): `bun run dev`, `bun run build:cloudflare`, `bun run dry-run`, `bun run check:staging`, `bun run check:site`, `bun run check:lighthouse`.
- Remote commands (normally CI only): `bun run deploy:staging`, `bun run deploy:preview`.
- Discover commands and docs with `cf cli search "<task>"` (local, no credentials, quote the task), `cf schema <command>`, `cf <command> --help`, `cf docs search "<question>"`, or `https://developers.cloudflare.com/cf/llms.txt`.
- Preview API commands with `--dry-run` (no credentials). Keep searches free of account IDs, domains, and tokens.
- In non-interactive runs, prompts take defaults and destructive commands abort without `--force`. Never add `--force` without reading `--help` and asking the user.

## Credentials and boundaries

- Confirm the account ID and `workers.dev` subdomain before any remote operation.
- Never put tokens or account IDs in files, PRs, issues, chats, or logs.
- CI uses `CLOUDFLARE_API_TOKEN` (Workers Scripts Write for the target account) and `CLOUDFLARE_ACCOUNT_ID` only in the upload step, and sets `CF_SEND_TELEMETRY=false`.
- `X-Robots-Tag: noindex` is search indexing guidance, not access control.

## References

- [Cloudflare cf CLI](https://developers.cloudflare.com/cf/)
- [Cloudflare cf agent guide](https://developers.cloudflare.com/cf/agents/)
- [Cloudflare cf projects](https://developers.cloudflare.com/cf/projects/)
- [Cloudflare cf configuration](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Cloudflare cf CI](https://developers.cloudflare.com/cf/ci/)
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Official cf-cli Agent Skill](https://github.com/cloudflare/skills/tree/main/skills/cf-cli)
