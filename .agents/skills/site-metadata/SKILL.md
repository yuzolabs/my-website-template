---
name: site-metadata
description: Use when configuring HTML head metadata, Open Graph tags, icons, robots.txt, sitemap.xml, llms.txt, or structured data in this static-site template.
---

# Site Metadata

Configure metadata for plain HTML pages in `site/` and crawler/discovery files in `site/` on this Cloudflare Workers Static Assets template.

## Per-Page `<head>`

Include in every page's `<head>`:
- `<meta charset="utf-8">` as the first element.
- Viewport `<meta>` tag.
- Unique, descriptive `<title>`.
- `<meta name="description">`.
- `color-scheme` and `theme-color` (light and dark).
- `<link rel="icon" href="/favicon.svg" type="image/svg+xml">` (adapts to dark mode in the template); optionally add a 180x180 PNG `apple-touch-icon`.

## Absolute URLs and Placeholders

- Use absolute URLs for `<link rel="canonical">`, `og:url`, `og:image`, `site/sitemap.xml` `<loc>`, and the `Sitemap:` line in `site/robots.txt`.
- The template omits `canonical`, `og:url`, and `og:image`, and uses `https://example.com` placeholders elsewhere. `pnpm run check:site` warns when `https://example.com` placeholders remain; replace them with the production origin before release.
- Default `htmlHandling` is `auto-trailing-slash`: `/index.html` and `/about.html` redirect with 307 to `/` and `/about`; always use the final URL.

## Open Graph and Social Cards

- The template includes `og:type`, `og:site_name`, `og:title`, `og:description`, and `og:locale` (`ja_JP`).
- Add `og:url` and `og:image` (commonly 1200x630 px, with `og:image:alt`) per page.
- Add `twitter:card` (`summary_large_image`) when an image exists.

## `site/robots.txt` and Indexing

- `site/robots.txt` allows all crawlers and sets `Content-Signal: search=yes, ai-train=no` (Content Signals Policy: https://contentsignals.org/); choose values that match the site owner's policy.
- Never block pages in `robots.txt` that you also mark `noindex`, because crawlers must fetch a page to see `noindex`.
- `site/404.html` carries `<meta name="robots" content="noindex">`.
- Staging and Worker Preview responses carry `X-Robots-Tag: noindex`; production must not.

## `site/sitemap.xml` and `site/llms.txt`

- `site/sitemap.xml`: list every public, canonical, indexable page with absolute URLs; exclude `404.html` and `noindex` pages.
- `site/llms.txt`: Markdown with an H1 site name, a blockquote summary, and sections of links with short descriptions (https://llmstxt.org/); keep it in sync with `site/sitemap.xml`.

## Structured Data (JSON-LD)

- Add JSON-LD in `<script type="application/ld+json">` (for example `WebSite`, `Organization`, `Article`, `BreadcrumbList`) using https://schema.org/ types.
- Only describe content that is visible on the page.
- Inline JSON-LD is data, not executed script, but check CSP in `site/_headers` and `html-validate` output after adding it.

## Verification

- `pnpm run check:site` (`scripts/check-site.mjs`): runs `html-validate` (`html-validate:recommended`) on every built HTML file, checks internal links/assets return HTTP 200, and warns when `https://example.com` placeholders remain; outputs `.site-check/report.json`.
- `pnpm run check:lighthouse`: runs Lighthouse CI on `dist/` (except `404.html`, 3 runs) with SEO floor >= 0.9; outputs reports in `.lighthouseci/reports`. Its static server does not apply `site/_headers`.
