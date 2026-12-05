---
name: web-performance
description: Use when optimizing Core Web Vitals, assets, fonts, caching, or navigation performance in this static-site template.
---

# Web Performance

Optimize plain HTML pages in `site/`, styles in `site/assets/site.css`, and headers in `site/_headers` on this Cloudflare Workers Static Assets template.

## Core Web Vitals

Target the "good" thresholds at the 75th percentile:
- **LCP** <= 2.5s
- **INP** <= 200ms
- **CLS** <= 0.1

Lab tools (Lighthouse) do not measure INP; field data comes from real users (for example, CrUX or RUM).

## JavaScript and Third-Party Scripts

- Ship no JavaScript by default; prefer HTML and CSS features (see `modern-css`).
- Avoid render-blocking third-party scripts.
- Every external origin also requires a corresponding Content Security Policy (CSP) change in `site/_headers`.

## Images

- Always set `width` and `height` (or `aspect-ratio`) to avoid layout shift.
- Serve AVIF or WebP (both Widely available) with `<picture>`, `srcset`, and `sizes`. JPEG XL is Limited; do not rely on it.
- Give the LCP image `fetchpriority="high"` (Newly available) and never set `loading="lazy"` on it.
- Set `loading="lazy"` (Widely available) and `decoding="async"` on images below the fold.
- Use `<link rel="preload">` only for the LCP image or one critical font.

## Fonts

- Use system fonts by default (Japanese web fonts are large; see `japanese-web-typography`).
- If web fonts are required, use WOFF2 subsets with `font-display: swap` or `optional`.

## CSS

- Keep styles in one small stylesheet (`site/assets/site.css`).
- Use `content-visibility: auto` (Newly available) for long offscreen sections.

## Navigation and Back/Forward Cache

- The template adds Speculation Rules prefetch with `eagerness: moderate` for same-site links (Chromium only; other browsers ignore it).
- Keep pages compatible with the back/forward cache: do not use `unload` handlers.
- Default `htmlHandling` is `auto-trailing-slash`: `/index.html` and `/about.html` redirect with 307 to `/` and `/about`; link directly to the final URL.

## Caching on Workers Static Assets

- Default caching is `Cache-Control: public, max-age=0, must-revalidate` with ETag revalidation.
- Long `max-age` with `immutable` is safe only for files whose names change when content changes (fingerprinted names).
- Because this template copies `site/` as-is without fingerprinting, add long-lived `immutable` rules in `site/_headers` only for paths you version yourself (for example, `/assets/v2/`).
- Staging adds `Cache-Control: no-store`.

## Measurement and Verification

- `pnpm run check:lighthouse`: runs Lighthouse CI on `dist/` (except `404.html`, 3 runs) with floors Performance >= 0.9, Accessibility = 1, Best Practices >= 0.95, and SEO >= 0.9; outputs reports in `.lighthouseci/reports`. Its static server does not apply `site/_headers`.
- `pnpm run check:site` (`scripts/check-site.mjs`): verifies HTML, console/script errors, failed requests, subresources with HTTP >= 400, and internal links/assets returning HTTP 200; outputs `.site-check/report.json` and `.site-check/screenshots/`.
- Use the Chrome DevTools Performance panel for lab profiling and field data for real-user metrics.
- Cloudflare's official `web-perf` Agent Skill (https://github.com/cloudflare/skills/tree/main/skills/web-perf) covers audits with Chrome DevTools MCP.

## References

- Web Vitals: https://web.dev/articles/vitals
- Cloudflare Workers Static Assets Headers: https://developers.cloudflare.com/workers/static-assets/headers/
