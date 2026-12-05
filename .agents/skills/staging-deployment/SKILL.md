---
name: staging-deployment
description: Agent checklist for staging and PR preview deployments on Cloudflare Workers, pointing to docs/staging-deployment.md and the cloudflare-workers skill.
---

# Staging deployment

Use this checklist for staging and PR preview deployments. Follow the `cloudflare-workers` skill for repository-specific `cf` rules, and `docs/staging-deployment.md` (in Japanese) for setup details and procedures.

## Target isolation and setup

- Staging uses a separate Worker (`CLOUDFLARE_WORKER_STAGING`) from production (`CLOUDFLARE_WORKER_PRODUCTION`, a guard name only; this template never deploys production). The first deploy creates the Worker.
- Follow `docs/staging-deployment.md` for GitHub Environment `staging` setup (limited to `main`, 4 variables, 2 secrets, exact `STAGING_URL` without trailing slash). Do not repeat variable or secret values in chats.
- Local success does not prove credentials, account permissions, or remote deployment. Do not attempt remote deploys without credentials, and do not enable automatic deploys on push.

## Pre-deploy verification

- Run `pnpm run check:staging` before deploying:
  - Without target variables: checks a development build locally.
  - With any target variable: requires all four target variables and builds in staging mode.
  - Verifies HTTP 200 with `<main`, `noindex`, that `site/_headers` `/*` headers survive, `deployment.json` commit, and that a missing path returns the 404 page (`text/html` with `<main`). Never uploads.
- `pnpm run deploy:staging` runs `check:staging-target` (verifying Build Output mode `staging`, `isPreview: false`, Worker name, commit, and `noindex`) and then `cf deploy --prebuilt --mode staging`. Development or preview Build Output cannot be deployed to staging.

## Manual staging deploy

1. Trigger **Actions -> Deploy staging -> Run workflow** on `main`.
2. The job runs `typecheck`, `lint:docs`, `test`, and `check:staging` with `EXPECTED_COMMIT`, uploads, then verifies the live URL (HTTP, `noindex`, `<main`, 404 page, commit).
3. If post-deploy verification fails, the Worker may already be updated; fix the issue and rerun with a new commit.

## PR preview deployments

- `.github/workflows/preview.yml` deploys a Worker Preview of the staging Worker named `pr-<number>` for same-repository PRs when the repository variable `ENABLE_PREVIEW_DEPLOYMENTS` is `true`, using GitHub Environment `preview`.
- Preview URL format: `https://pr-<number>-<staging worker>.<subdomain>.workers.dev`. The staging Worker must exist first.
- `scripts/deploy-preview.mjs` checks that `dist/` is the current commit's staging build with `noindex`, runs `cf previews deploy --mode staging --preview-name pr-<number>`, and verifies the reported URL belongs to the staging Worker; the workflow then checks the live preview.

## References

- [Staging deployment guide (Japanese)](../../../docs/staging-deployment.md)
- [Cloudflare cf CI](https://developers.cloudflare.com/cf/ci/)
- [Cloudflare Workers Previews](https://developers.cloudflare.com/workers/previews/)
- [GitHub Environments for deployment](https://docs.github.com/en/actions/deployment/targeting-different-environments/using-environments-for-deployment)
