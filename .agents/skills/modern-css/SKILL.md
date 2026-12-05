---
name: modern-css
description: Use when writing or refactoring CSS and HTML in this static-site template to choose modern, browser-appropriate CSS features, motion, and verification steps.
---

# Modern CSS

Implement styles in `site/assets/site.css` (using cascade layers `reset, tokens, base, layout` and neutral tokens replaced by each site's design) for plain HTML pages in `site/`. Use the `frontend-design` skill for aesthetic direction; use this skill for implementation.

## Browser Support Policy

Support tiers below come from `web-features` 3.49.0 (published 2026-12-03), which defines Baseline:
- **Widely available**: Baseline high.
- **Newly available**: Baseline low (all core browsers, recently).
- **Limited**: Not Baseline.

Re-check current status at https://web-platform-dx.github.io/web-features-explorer/ or MDN before relying on a feature.

### Widely Available (use freely)

- Layout and queries: container size queries, subgrid, viewport unit variants (`dvh`, `svh`, `lvh`), `lh` and `rlh` units.
- Selectors and structure: `:has()`, cascade layers, CSS nesting, `:focus-visible`.
- Color and typography: `color-mix()`, `oklab()`, `oklch()`, `light-dark()` with `color-scheme`, `text-wrap: balance`.
- HTML and media: `<dialog>`, `inert`, `loading="lazy"`, `image-set()`.
- Media queries: `prefers-reduced-motion`, `prefers-color-scheme`.

### Newly Available (use with care for older browsers)

- Same-document View Transitions (Baseline 2025-10)
- `@starting-style` (2024-08)
- Popover API (2025-01)
- `<details name>` exclusive accordions (2024-09)
- `::details-content` (2025-09)
- `scrollbar-gutter`
- `font-size-adjust`
- `fetchpriority` (2024-10)
- `content-visibility` (2025-09)
- `text-wrap` shorthand (2024-10)
- `@scope` (2026-03)
- `contrast-color()` (2026-04)
- Container style queries (2026-05)
- `field-sizing` (2026-06)
- Scroll-driven animations (2026-10)

### Limited (progressive enhancement only; the page must work without them)

- Cross-document view transitions `@view-transition` (Chromium 126+, Safari 18.2+, no Firefox)
- Anchor positioning (Chromium 157+, Safari 27+, no Firefox)
- Customizable `<select>` / `appearance: base-select` (Chromium 135+, Safari 27+)
- `text-wrap: pretty` (Chromium 117+, Safari 26+)
- `text-box` (Chromium 133+, Safari 18.2+)
- Typed `attr()` (Chromium 133+, Firefox 155+)
- Speculation Rules (Chromium 109+ only)

### Chromium-Only (avoid in production unless purely decorative)

- `reading-flow`
- `interpolate-size`
- `@function`
- `if()`
- `corner-shape`
- Interest invokers
- Scroll-state container queries

## Prefer CSS and HTML Over JavaScript

- Dialogs and popovers: `<dialog>`, `popover`.
- Accordions: `<details name>`.
- Entry animations: `@starting-style`.
- Scroll-linked progress: scroll-driven animations.
- Theme switching: `light-dark()` and `color-scheme`.
- Parent-aware styling: `:has()`.
- Component-responsive layout: container queries.
- Auto-growing text areas: `field-sizing: content`.

## Specificity and Architecture

- Keep components in cascade layers (`reset, tokens, base, layout`).
- Avoid selector chains that override each other.
- Prefer logical properties (`margin-inline`, `padding-block`, `inline-size`).

## Feature Detection

- Use `@supports` for properties and selectors.
- Rely on CSS ignoring unknown at-rules and values by placing enhanced declarations after safe fallbacks.

## Motion

- Prefer one orchestrated moment over scattered effects.
- Keep page transitions short (about 250-400ms).
- Animate `transform` and `opacity`.
- Wrap non-essential motion in `@media (prefers-reduced-motion: no-preference)`.
- Enable cross-document view transitions only under `@media (prefers-reduced-motion: no-preference)` (as the template does).

## Verification

- Run `pnpm run check:site` (runs html-validate, axe, console-error, overflow, and link checks with screenshots at 360/768/1280px in light and dark).
- Inspect the generated screenshots in both light and dark modes and at 360px width.
- Run `pnpm run check:lighthouse` to enforce Lighthouse score floors.
