import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { siteWideHeaderNames } from './build-staging.mjs';
import { getStagingTarget } from './staging-target.mjs';
import { withWorkersRuntime } from './workers-runtime.mjs';

const hasRemoteTarget = ['CLOUDFLARE_WORKER_STAGING', 'CLOUDFLARE_WORKER_PRODUCTION', 'CLOUDFLARE_WORKERS_SUBDOMAIN', 'STAGING_URL']
  .some((key) => process.env[key] !== undefined);
if (hasRemoteTarget) getStagingTarget();
const mode = hasRemoteTarget ? 'staging' : 'development';
execFileSync('node', ['node_modules/.bin/cf', 'build', '--mode', mode], { stdio: 'inherit' });

const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
const listenerClosed = once(listener, 'close');
listener.close();
await listenerClosed;

await withWorkersRuntime('node', [
  'node_modules/.bin/vite', 'preview', '--mode', mode, '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], async (runtime) => {
  const origin = `http://127.0.0.1:${port}`;
  await runtime.waitForHttp(origin);
  const page = await runtime.fetchResponse(origin);
  const html = page.body;
  if (page.status !== 200 || !html.includes('<main') || !page.headers.get('x-robots-tag')?.includes('noindex')) {
    throw new Error(`Staging page failed: HTTP ${page.status}, X-Robots-Tag=${page.headers.get('x-robots-tag')}`);
  }
  const siteHeaders = existsSync('site/_headers') ? readFileSync('site/_headers', 'utf8') : '';
  const droppedHeaders = siteWideHeaderNames(siteHeaders).filter((name) => !page.headers.has(name));
  if (droppedHeaders.length > 0) {
    throw new Error(`Staging response dropped site/_headers rules: ${droppedHeaders.join(', ')}`);
  }
  const metadata = await runtime.fetchResponse(`${origin}/deployment.json`);
  const deployment = JSON.parse(metadata.body);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (metadata.status !== 200 || deployment.commit !== commit || !metadata.headers.get('x-robots-tag')?.includes('noindex')) {
    throw new Error('Staging deployment metadata does not match this build');
  }
  const missing = await runtime.fetchResponse(`${origin}/__staging_missing_page__`);
  if (missing.status !== 404) {
    throw new Error(`Workers static assets must return 404 for missing pages, received ${missing.status}`);
  }
  if (!missing.headers.get('content-type')?.startsWith('text/html') || !missing.body.includes('<main')) {
    throw new Error(`Missing pages must serve site/404.html, received Content-Type=${missing.headers.get('content-type')} and ${missing.body.length} bytes`);
  }
  console.log(`PASS Workers local HTTP 200 and 404 page; X-Robots-Tag: ${page.headers.get('x-robots-tag')}; commit: ${deployment.commit}`);
});
