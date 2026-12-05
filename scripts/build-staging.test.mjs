import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mergeStagingHeaders, siteWideHeaderNames, stagingHeadersBlock, writeStagingFiles } from './build-staging.mjs';

const commit = 'a'.repeat(40);

async function withDist(run) {
  const dist = await mkdtemp(path.join(tmpdir(), 'staging-dist-'));
  try {
    await writeFile(path.join(dist, 'index.html'), '<main>Home</main>\n');
    return await run(dist);
  } finally {
    await rm(dist, { recursive: true, force: true });
  }
}

test('staging headers are the only rules when the site has no _headers', () => {
  assert.equal(mergeStagingHeaders(''), stagingHeadersBlock);
  assert.equal(mergeStagingHeaders(undefined), stagingHeadersBlock);
});

test('staging headers join an existing /* rule instead of repeating the pattern', () => {
  const site = '# Site rules\n/*\n  X-Content-Type-Options: nosniff\n\n/assets/*\n  Cache-Control: public, max-age=3600\n';
  assert.equal(mergeStagingHeaders(site), [
    '# Site rules',
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  X-Robots-Tag: noindex, nofollow',
    '  Cache-Control: no-store',
    '',
    '/assets/*',
    '  Cache-Control: public, max-age=3600',
    '',
  ].join('\n'));
});

test('staging headers add a /* rule after site rules for other paths', () => {
  const site = '/assets/*\n  Cache-Control: public, max-age=3600\n';
  const merged = mergeStagingHeaders(site);
  assert.equal(merged.startsWith(site.trimEnd()), true);
  assert.equal(merged.endsWith(stagingHeadersBlock), true);
  assert.equal(merged.match(/^\/\*$/gm)?.length, 1);
});

test('writeStagingFiles merges site headers and records the commit', async () => {
  await withDist(async (dist) => {
    await writeFile(path.join(dist, '_headers'), '/*\n  Referrer-Policy: strict-origin-when-cross-origin\n');
    await writeStagingFiles({ distDir: dist, commit });
    const headers = await readFile(path.join(dist, '_headers'), 'utf8');
    assert.ok(headers.includes('Referrer-Policy: strict-origin-when-cross-origin'));
    assert.ok(headers.includes('X-Robots-Tag: noindex, nofollow'));
    assert.deepEqual(JSON.parse(await readFile(path.join(dist, 'deployment.json'), 'utf8')), { commit });
  });
});

test('writeStagingFiles rejects a short commit and a missing index', async () => {
  await withDist(async (dist) => {
    await assert.rejects(writeStagingFiles({ distDir: dist, commit: 'abc' }), /full commit SHA/);
    await rm(path.join(dist, 'index.html'));
    await assert.rejects(writeStagingFiles({ distDir: dist, commit }), { code: 'ENOENT' });
  });
});

test('siteWideHeaderNames lists only headers from the /* rule', () => {
  const site = '# comment\n/*\n  X-Content-Type-Options: nosniff\n  ! Server\n  Referrer-Policy: no-referrer\n\n/assets/*\n  Cache-Control: public\n';
  assert.deepEqual(siteWideHeaderNames(site), ['x-content-type-options', 'referrer-policy']);
  assert.deepEqual(siteWideHeaderNames(''), []);
});
