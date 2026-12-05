---
name: web-accessibility
description: Use when writing, reviewing, or testing HTML and CSS in this static-site template to meet WCAG 2.2 level AA accessibility requirements.
---

# Web Accessibility

Target WCAG 2.2 level AA for all plain HTML pages in `site/` and styles in `site/assets/site.css` on this Cloudflare Workers Static Assets template. Automated checks (axe, Lighthouse) find only part of the problems; always combine them with manual testing.

## Document Structure and Landmarks

- Include one `<h1>` per page and keep heading levels sequential without skips.
- Use semantic landmarks: `<header>`, `<nav>` (add `aria-label` when there are multiple `<nav>` landmarks), `<main>`, and `<footer>`.
- Provide a skip link to `#main` as the first focusable control.
- Set `lang` on `<html>` and on any other-language passages (see `japanese-web-typography`).
- Give every page a unique, descriptive `<title>`.
- Mark the current navigation link with `aria-current="page"`.

## Native Elements and ARIA

- Prefer native HTML elements (`<button>`, `<a href>`, `<dialog>`, `<details>`, form controls with `<label>`) over ARIA; follow the first rule of ARIA (do not use ARIA if a native element provides the semantics).
- Images: provide meaningful `alt` text for informative images and empty `alt=""` for decorative images.
- Links: write link text that makes sense out of context.
- Forms: provide visible `<label>` elements, associate error messages with `aria-describedby`, and do not rely on color alone to convey errors or state.

## Contrast, Reflow, and Text Spacing

- Contrast (WCAG 1.4.3, 1.4.11):
  - Normal text: at least 4.5:1.
  - Large text (24px, or 18.66px bold): at least 3:1.
  - UI component boundaries and focus indicators: at least 3:1.
  - Check contrast in both light and dark color schemes.
- Reflow (WCAG 1.4.10): ensure pages reflow at 320 CSS px without horizontal scrolling.
- Text spacing (WCAG 1.4.12): ensure text spacing overrides do not break layout or clip content.
- Support resizing text up to 200% without loss of content or functionality.

## Keyboard Navigation and Focus

- Ensure every interactive control is reachable and operable using `Tab`, `Shift+Tab`, `Enter`, `Space`, and `Escape` where relevant.
- Avoid keyboard traps and maintain a logical focus order.
- Keep focus indicators visible (`:focus-visible` is configured in the template).

## WCAG 2.2 Level A / AA Additions

- **Focus Not Obscured (Minimum) (2.4.11)**: sticky headers or banners must not hide the focused element (the template sets `scroll-padding-block-start`).
- **Dragging Movements (2.5.7)**: provide single-pointer alternatives for any dragging interaction.
- **Target Size (Minimum) (2.5.8)**: ensure interactive targets are at least 24 by 24 CSS px or have sufficient spacing.
- **Consistent Help (3.2.6)**: place help mechanisms in a consistent relative order across pages.
- **Redundant Entry (3.3.7)**: avoid asking users to re-enter information already provided in the same session.
- **Accessible Authentication (Minimum) (3.3.8)**: do not require cognitive function tests for authentication unless an accessible alternative or mechanism is provided.
- Note: Focus Appearance (2.4.13) is level AAA.

## Motion

- Respect `prefers-reduced-motion` (see `modern-css`).
- Do not include content that flashes more than 3 times per second.
- Provide a pause or stop mechanism for auto-playing content lasting longer than 5 seconds.

## Verification

### Automated Checks

- `pnpm run check:site` (`scripts/check-site.mjs`):
  - Runs `html-validate` (`html-validate:recommended`) on every built HTML file.
  - Opens every page and `404.html` in Playwright Chromium at 360px, 768px, and 1280px in light and dark schemes with reduced motion.
  - Runs axe-core with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, and `best-practice`.
  - Fails on console errors, script errors, failed requests, subresources with HTTP >= 400, horizontal overflow, internal links or assets not returning HTTP 200 (404 or 307 redirect; default `htmlHandling` is `auto-trailing-slash`, so link to final URLs like `/` and `/about` instead of `/index.html` or `/about.html`), and `#id` links without a target.
  - Outputs `.site-check/report.json` and `.site-check/screenshots/`.
- `pnpm run check:lighthouse`:
  - Runs Lighthouse CI on `dist/` (except `404.html`, 3 runs) with Accessibility floor = 1; outputs reports in `.lighthouseci/reports`.

### Manual Checks

- Perform a keyboard-only pass through every page.
- Spot-check with a screen reader (VoiceOver on macOS/iOS, NVDA on Windows, TalkBack on Android).
- Test at 200% zoom and 320px viewport width.
- Verify both light and dark schemes and `prefers-reduced-motion`.

## References

- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- WCAG 2.2 Quick Reference: https://www.w3.org/WAI/WCAG22/quickref/
- ARIA Authoring Practices Guide (APG): https://www.w3.org/WAI/ARIA/apg/
