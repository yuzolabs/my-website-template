---
name: japanese-web-typography
description: Use when writing or styling Japanese HTML pages and CSS in this static-site template to configure language attributes, font stacks, line breaking, spacing, and verification.
---

# Japanese Web Typography

Implement Japanese typography in `site/assets/site.css` (cascade layers `reset, tokens, base, layout`) for plain HTML pages in `site/`. Use the `frontend-design` skill for aesthetic direction; use this skill for implementation.

## Browser Support Policy

Support tiers below come from `web-features` 3.49.0 (published 2026-12-03), which defines Baseline ("Widely available" = Baseline high; "Newly available" = Baseline low; "Limited" = not Baseline). Re-check current status at https://web-platform-dx.github.io/web-features-explorer/ or MDN before relying on a feature.

## Language Attributes

- Set `lang="ja"` on `<html>`.
- Mark other-language passages with their own `lang` (for example, `lang="en"`) so browsers pick correct fonts, line breaking, and screen reader voices.

## Font Stacks and Web Fonts

- Default to system fonts because Japanese web fonts are multiple megabytes.
- Use this font stack order (matching the template):
  1. Hiragino Sans / Hiragino Kaku Gothic ProN (Apple)
  2. Noto Sans JP (Android, Linux)
  3. BIZ UDPGothic / Yu Gothic / Meiryo (Windows)
  4. `system-ui, sans-serif`
- If a web font is required:
  - Use WOFF2 split by `unicode-range` subsets (as Google Fonts does) or a subset limited to the site's characters.
  - Set `font-display: swap` (or `optional`).
  - Preload at most the one subset needed above the fold.
- `size-adjust` and other font metric overrides are Limited (no Safari); `font-size-adjust` is Newly available.

## Body Text

- Set `line-height` to about 1.7-1.9 (template uses 1.8).
- Set `letter-spacing: 0` for body text; wide tracking hurts reading.
- Keep line length to about 35-45 full-width characters (template uses `max-inline-size: 40em`).
- Use `text-align: start`; avoid `justify` for short Japanese lines unless the design calls for it.

## Line Breaking

- Use `line-break: strict` (Widely available) for strict kinsoku.
- Use `overflow-wrap: anywhere` to prevent long URLs from overflowing.
- Do not use `word-break: keep-all` on Japanese body text; Japanese has no spaces and lines can overflow.
- `word-break: auto-phrase` (Chromium 119+ only, Limited) breaks at phrase boundaries and suits headings.
- Use `text-wrap: balance` (Widely available) for headings; `text-wrap: pretty` is Limited (Chromium, Safari 26+).

## Spacing and OpenType Features

- `text-spacing-trim` (Chromium 123+ only) trims full-width punctuation spacing; `text-autospace` (Firefox 145+, Safari 27+, not Chromium) adds space between Japanese and Latin letters or digits. Both are Limited—do not hand-insert spaces to fake them.
- `font-feature-settings: "palt"` (proportional alternates) tightens kana and punctuation; use it for headings or short UI labels, not long body text.

## Emphasis, Ruby, and Vertical Writing

- Japanese fonts have no true italics; avoid `font-style: italic` (synthesized oblique). Use weight, color, or `text-emphasis` (Widely available) for emphasis marks.
- Use `<ruby>` (Widely available) for readings; `ruby-align` is Newly available.
- `writing-mode: vertical-rl`, `text-orientation`, and `text-combine-upright` are Widely available. Test vertical writing with `pnpm run check:site` screenshots, since horizontal overflow checks assume horizontal pages.
- `hanging-punctuation` is Safari only (26.5+); do not rely on it.
- Do not put text in images; real text scales, translates, and is searchable.

## Verification

- Run `pnpm run check:site` (runs html-validate, axe, console-error, overflow, and link checks with screenshots at 360/768/1280px in light and dark) and inspect the 360px screenshots for mobile line breaks.
- Run `pnpm run check:lighthouse` to enforce Lighthouse score floors.
- Run `pnpm run lint:docs` to run textlint on Japanese prose in Markdown (covers README, AGENTS.md, and docs only; HTML copy is not linted).
