import { expect, test } from 'bun:test';
import { internalUrl, missingPagePath, placeholderFiles, routeForHtmlFile, screenshotName, viewports } from './check-site.mjs';

test('built HTML files map to the URLs that Workers Static Assets serves', () => {
  expect(routeForHtmlFile('index.html')).toBe('/');
  expect(routeForHtmlFile('about.html')).toBe('/about');
  expect(routeForHtmlFile('blog/index.html')).toBe('/blog/');
  expect(routeForHtmlFile('blog/first-post.html')).toBe('/blog/first-post');
});

test('only same-origin references are checked, without fragments', () => {
  const page = 'http://127.0.0.1:4173/blog/';
  expect(internalUrl('../assets/site.css', page)).toBe('http://127.0.0.1:4173/assets/site.css');
  expect(internalUrl('/about#team', page)).toBe('http://127.0.0.1:4173/about');
  expect(internalUrl('https://example.org/', page)).toBeNull();
  expect(internalUrl('mailto:hello@example.org', page)).toBeNull();
  expect(internalUrl('http://[invalid', page)).toBeNull();
});

test('screenshot names identify the page, viewport and color scheme', () => {
  expect(screenshotName('/', viewports[0], 'light')).toBe('index-mobile-light.png');
  expect(screenshotName('/blog/first-post', viewports[2], 'dark')).toBe('blog_first-post-desktop-dark.png');
  expect(screenshotName(missingPagePath, viewports[1], 'dark')).toBe('404-tablet-dark.png');
});

test('placeholder origins are reported for replacement before release', () => {
  expect(placeholderFiles([
    { file: 'robots.txt', content: 'Sitemap: https://example.com/sitemap.xml' },
    { file: 'index.html', content: '<a href="https://example.org/">' },
  ])).toEqual(['robots.txt']);
});
