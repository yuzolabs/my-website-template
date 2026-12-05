import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reserveLocalPort, withWorkersRuntime } from './workers-runtime.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const outputDir = '.site-check';
export const viewports = [
  { name: 'mobile', width: 360, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
];
export const colorSchemes = ['light', 'dark'];
export const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
export const missingPagePath = '/__site_check_missing_page__';
const placeholderPattern = /https?:\/\/example\.com/;

/** Map a built HTML file to the URL path that Workers Static Assets serves it at. */
export function routeForHtmlFile(relativePath) {
  const posix = relativePath.split(path.sep).join('/');
  if (posix === 'index.html') return '/';
  if (posix.endsWith('/index.html')) return `/${posix.slice(0, -'index.html'.length)}`;
  return `/${posix.slice(0, -'.html'.length)}`;
}

/** Return the same-origin URL without its fragment, or null for other origins and schemes. */
export function internalUrl(reference, baseUrl) {
  let url;
  try {
    url = new URL(reference, baseUrl);
  } catch {
    return null;
  }
  if (url.origin !== new URL(baseUrl).origin) return null;
  url.hash = '';
  return url.href;
}

export function screenshotName(route, viewport, scheme) {
  const slug = route === missingPagePath ? '404' : route.replace(/^\/|\/$/g, '').replaceAll('/', '_') || 'index';
  return `${slug}-${viewport.name}-${scheme}.png`;
}

export function placeholderFiles(files) {
  return files.filter(({ content }) => placeholderPattern.test(content)).map(({ file }) => file);
}

async function listFiles(directory, base = directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  }));
  return files.flat().sort();
}

async function validateHtml(distDir, htmlFiles) {
  const { FileSystemConfigLoader, HtmlValidate, formatterFactory } = await import('html-validate');
  const validator = new HtmlValidate(new FileSystemConfigLoader());
  const failures = [];
  for (const file of htmlFiles) {
    const report = await validator.validateFile(path.relative(rootDir, path.join(distDir, file)));
    if (!report.valid) failures.push(formatterFactory('text')(report.results).trim());
  }
  return failures;
}

async function inspectPage(browser, runtime, origin, route, expectedStatus, findings, checkedUrls) {
  for (const scheme of colorSchemes) {
    for (const viewport of viewports) {
      const context = await browser.newContext({ viewport, colorScheme: scheme, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const label = `${route} (${viewport.name}, ${scheme})`;
      const pageUrl = `${origin}${route}`;
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        // The browser logs the expected 404 status of the missing-page document itself.
        if (expectedStatus !== 200 && message.location().url === pageUrl) return;
        findings.push(`Console error on ${label}: ${message.text()}`);
      });
      page.on('pageerror', (error) => findings.push(`Script error on ${label}: ${error.message}`));
      page.on('requestfailed', (request) => {
        findings.push(`Request failed on ${label}: ${request.url()} (${request.failure()?.errorText})`);
      });
      page.on('response', (response) => {
        const isDocument = response.url() === pageUrl;
        if (!isDocument && response.status() >= 400) {
          findings.push(`Subresource HTTP ${response.status()} on ${label}: ${response.url()}`);
        }
      });

      const response = await page.goto(pageUrl, { waitUntil: 'load', timeout: 15_000 });
      if (response?.status() !== expectedStatus) {
        findings.push(`Expected HTTP ${expectedStatus} for ${route}, received ${response?.status()}`);
      }
      if (response?.request().redirectedFrom()) findings.push(`${route} redirected; link to the final URL instead`);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) findings.push(`Horizontal overflow of ${overflow}px on ${label}`);

      const { default: AxeBuilder } = await import('@axe-core/playwright');
      const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
      for (const violation of axe.violations) {
        const targets = violation.nodes.map((node) => node.target.join(' ')).join(', ');
        findings.push(`Accessibility (${violation.id}, ${violation.impact}) on ${label}: ${violation.help} -> ${targets}`);
      }

      if (scheme === colorSchemes[0] && viewport === viewports[0]) {
        const references = await page.evaluate(() => {
          const values = [];
          for (const element of document.querySelectorAll('a[href], link[href], script[src], img[src], source[src], video[src], audio[src], iframe[src]')) {
            values.push(element.getAttribute('href') ?? element.getAttribute('src'));
          }
          for (const element of document.querySelectorAll('img[srcset], source[srcset]')) {
            for (const candidate of element.getAttribute('srcset').split(',')) values.push(candidate.trim().split(/\s+/)[0]);
          }
          const missingFragments = [...document.querySelectorAll('a[href^="#"]')]
            .map((link) => decodeURIComponent(link.getAttribute('href').slice(1)))
            .filter((id) => id && !document.getElementById(id));
          return { values, missingFragments };
        });
        for (const id of references.missingFragments) findings.push(`Fragment link #${id} on ${route} has no matching id`);
        for (const reference of references.values) {
          const url = internalUrl(reference, pageUrl);
          if (!url || url === pageUrl || checkedUrls.has(url)) continue;
          checkedUrls.add(url);
          const result = await runtime.fetchResponse(url);
          if (result.status !== 200) {
            findings.push(`Internal link from ${route} returned HTTP ${result.status}: ${url.slice(origin.length)}`);
          }
        }
      }

      await page.screenshot({
        path: path.join(outputDir, 'screenshots', screenshotName(route, viewport, scheme)),
        fullPage: true,
      });
      await context.close();
    }
  }
}

export async function checkSite() {
  execFileSync('bun', ['run', 'build'], { stdio: 'inherit' });
  execFileSync('node', ['node_modules/.bin/cf', 'build', '--mode', 'development'], { stdio: 'inherit' });
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(path.join(outputDir, 'screenshots'), { recursive: true });

  const distDir = path.join(rootDir, 'dist');
  const files = await listFiles(distDir);
  const htmlFiles = files.filter((file) => file.endsWith('.html'));
  const routes = htmlFiles.filter((file) => file !== '404.html').map(routeForHtmlFile);
  const findings = await validateHtml(distDir, htmlFiles);
  const textFiles = await Promise.all(files.filter((file) => /\.(html|txt|xml|json|webmanifest)$/.test(file))
    .map(async (file) => ({ file, content: await readFile(path.join(distDir, file), 'utf8') })));
  const warnings = placeholderFiles(textFiles).map((file) => `Placeholder URL https://example.com remains in ${file}`);

  const { chromium } = await import('playwright');
  const port = await reserveLocalPort();
  const origin = `http://127.0.0.1:${port}`;
  await withWorkersRuntime('node', [
    'node_modules/.bin/vite', 'preview', '--mode', 'development', '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], async (runtime) => {
    await runtime.waitForHttp(origin);
    const browser = await chromium.launch();
    try {
      const checkedUrls = new Set();
      for (const route of routes) await inspectPage(browser, runtime, origin, route, 200, findings, checkedUrls);
      if (htmlFiles.includes('404.html')) {
        await inspectPage(browser, runtime, origin, missingPagePath, 404, findings, checkedUrls);
      }
    } finally {
      await browser.close();
    }
  });

  const report = { routes, viewports, colorSchemes, axeTags, findings, warnings };
  await writeFile(path.join(outputDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  for (const warning of warnings) console.warn(`WARN ${warning}`);
  if (findings.length > 0) {
    throw new Error(`Site checks found ${findings.length} problem(s):\n- ${findings.join('\n- ')}`);
  }
  console.log(`PASS site checks for ${routes.length} page(s) and the 404 page; screenshots in ${outputDir}/screenshots`);
}

function isDirectRun() {
  if (import.meta.main === true) return true;
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  try {
    await checkSite();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
