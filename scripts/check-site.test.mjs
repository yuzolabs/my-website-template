import assert from 'node:assert/strict';
import test from 'node:test';
import { internalUrl, missingPagePath, placeholderFiles, routeForHtmlFile, screenshotName, viewports } from './check-site.mjs';

test('built HTML files map to the URLs that Workers Static Assets serves', () => {
  assert.equal(routeForHtmlFile('index.html'), '/');
  assert.equal(routeForHtmlFile('about.html'), '/about');
  assert.equal(routeForHtmlFile('blog/index.html'), '/blog/');
  assert.equal(routeForHtmlFile('blog/first-post.html'), '/blog/first-post');
});

test('only same-origin references are checked, without fragments', () => {
  const page = 'http://127.0.0.1:4173/blog/';
  assert.equal(internalUrl('../assets/site.css', page), 'http://127.0.0.1:4173/assets/site.css');
  assert.equal(internalUrl('/about#team', page), 'http://127.0.0.1:4173/about');
  assert.equal(internalUrl('https://example.org/', page), null);
  assert.equal(internalUrl('mailto:hello@example.org', page), null);
  assert.equal(internalUrl('http://[invalid', page), null);
});

test('screenshot names identify the page, viewport and color scheme', () => {
  assert.equal(screenshotName('/', viewports[0], 'light'), 'index-mobile-light.png');
  assert.equal(screenshotName('/blog/first-post', viewports[2], 'dark'), 'blog_first-post-desktop-dark.png');
  assert.equal(screenshotName(missingPagePath, viewports[1], 'dark'), '404-tablet-dark.png');
});

test('placeholder origins are reported for replacement before release', () => {
  assert.deepEqual(placeholderFiles([
    { file: 'robots.txt', content: 'Sitemap: https://example.com/sitemap.xml' },
    { file: 'index.html', content: '<a href="https://example.org/">' },
  ]), ['robots.txt']);
});
