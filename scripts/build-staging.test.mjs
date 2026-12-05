import { expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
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
  expect(mergeStagingHeaders('')).toBe(stagingHeadersBlock);
  expect(mergeStagingHeaders(undefined)).toBe(stagingHeadersBlock);
});

test('staging headers join an existing /* rule instead of repeating the pattern', () => {
  const site = '# Site rules\n/*\n  X-Content-Type-Options: nosniff\n\n/assets/*\n  Cache-Control: public, max-age=3600\n';
  expect(mergeStagingHeaders(site)).toBe([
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
  expect(merged.startsWith(site.trimEnd())).toBe(true);
  expect(merged.endsWith(stagingHeadersBlock)).toBe(true);
  expect(merged.match(/^\/\*$/gm)).toHaveLength(1);
});

test('writeStagingFiles merges site headers and records the commit', async () => {
  await withDist(async (dist) => {
    await writeFile(path.join(dist, '_headers'), '/*\n  Referrer-Policy: strict-origin-when-cross-origin\n');
    await writeStagingFiles({ distDir: dist, commit });
    const headers = await readFile(path.join(dist, '_headers'), 'utf8');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('X-Robots-Tag: noindex, nofollow');
    expect(JSON.parse(await readFile(path.join(dist, 'deployment.json'), 'utf8'))).toEqual({ commit });
  });
});

test('writeStagingFiles rejects a short commit and a missing index', async () => {
  await withDist(async (dist) => {
    await expect(writeStagingFiles({ distDir: dist, commit: 'abc' })).rejects.toThrow(/full commit SHA/);
    await rm(path.join(dist, 'index.html'));
    await expect(writeStagingFiles({ distDir: dist, commit })).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

test('siteWideHeaderNames lists only headers from the /* rule', () => {
  const site = '# comment\n/*\n  X-Content-Type-Options: nosniff\n  ! Server\n  Referrer-Policy: no-referrer\n\n/assets/*\n  Cache-Control: public\n';
  expect(siteWideHeaderNames(site)).toEqual(['x-content-type-options', 'referrer-policy']);
  expect(siteWideHeaderNames('')).toEqual([]);
});
