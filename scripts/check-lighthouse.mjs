import { execFileSync } from 'node:child_process';

/** Build the site and run Lighthouse CI with the Chromium that Playwright installs. */
execFileSync('bun', ['run', 'build'], { stdio: 'inherit' });
const env = { ...process.env };
if (!env.CHROME_PATH) {
  const { chromium } = await import('playwright');
  env.CHROME_PATH = chromium.executablePath();
}
try {
  execFileSync('node', ['node_modules/.bin/lhci', 'autorun'], { stdio: 'inherit', env });
} catch {
  console.error('Lighthouse CI assertions failed; reports are in .lighthouseci/reports');
  process.exit(1);
}
