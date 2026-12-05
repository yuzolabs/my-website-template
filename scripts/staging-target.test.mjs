import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getPreviewTarget, getStagingTarget, previewUrlFromDeployOutput } from './staging-target.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targetEnv = {
  CLOUDFLARE_WORKER_STAGING: 'example-staging',
  CLOUDFLARE_WORKER_PRODUCTION: 'example-production',
  CLOUDFLARE_WORKERS_SUBDOMAIN: 'example-account',
  STAGING_URL: 'https://example-staging.example-account.workers.dev',
};

test('staging target accepts only a distinct Worker at the exact account URL', () => {
  assert.deepEqual(getStagingTarget(targetEnv), { name: 'example-staging', url: targetEnv.STAGING_URL });
  for (const key of Object.keys(targetEnv)) {
    assert.throws(() => getStagingTarget({ ...targetEnv, [key]: undefined }));
  }
  assert.throws(() => getStagingTarget({ ...targetEnv, CLOUDFLARE_WORKER_PRODUCTION: 'example-staging' }), /must differ/);
  for (const url of ['https://example-staging.pages.dev', `${targetEnv.STAGING_URL}/`, 'https://example-staging.wrong-account.workers.dev', 'http://example-staging.example-account.workers.dev']) {
    assert.throws(() => getStagingTarget({ ...targetEnv, STAGING_URL: url }), /STAGING_URL/);
  }
  for (const name of ['bad/name', 'UPPERCASE', '-leading', 'trailing-', 'a'.repeat(64)]) {
    assert.throws(() => getStagingTarget({ ...targetEnv, CLOUDFLARE_WORKER_STAGING: name }), /valid/);
  }
});

test('Cloudflare configuration rejects implicit or production mode', () => {
  for (const mode of [undefined, 'production', 'typo']) {
    const result = spawnSync('node', ['--input-type=module', '-e', `import config from './cloudflare.config.ts'; config({ mode: ${JSON.stringify(mode)}, isPreview: false });`], {
      cwd: root, encoding: 'utf8', env: { ...process.env, ...targetEnv },
    });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes('production is not configured'));
  }
});

test('Cloudflare configuration builds previews for the staging Worker', () => {
  const result = spawnSync('node', ['--input-type=module', '-e', "import config from './cloudflare.config.ts'; console.log(JSON.stringify(config({ mode: 'staging', isPreview: true }).worker));"], {
    cwd: root, encoding: 'utf8', env: { ...process.env, ...targetEnv },
  });
  assert.equal(result.status, 0);
  assert.partialDeepStrictEqual(JSON.parse(result.stdout), { name: targetEnv.CLOUDFLARE_WORKER_STAGING, workersDev: true, previewUrls: false });
});

test('prebuilt staging guard rejects wrong target, mode, preview, commit, or missing noindex', () => {
  const directory = mkdtempSync(path.join(root, '.staging-test-'));
  try {
    const output = path.join(directory, '.cloudflare/output/v1');
    const workerDir = path.join(output, 'workers/default');
    const assets = path.join(workerDir, 'assets');
    mkdirSync(assets, { recursive: true });
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const fixtures = [
      { mode: 'staging', name: targetEnv.CLOUDFLARE_WORKER_STAGING, commit, noindex: true, preview: false, ok: true },
      { mode: 'development' },
      { name: targetEnv.CLOUDFLARE_WORKER_PRODUCTION },
      { commit: '0'.repeat(40) },
      { noindex: false },
      { preview: true },
    ];
    for (const fixture of fixtures) {
      const settings = { ...fixtures[0], ...fixture };
      writeFileSync(path.join(output, 'config.json'), JSON.stringify({ buildContext: { mode: settings.mode, isPreview: settings.preview } }));
      writeFileSync(path.join(workerDir, 'worker.config.json'), JSON.stringify({ name: settings.name }));
      writeFileSync(path.join(assets, 'deployment.json'), JSON.stringify({ commit: settings.commit }));
      writeFileSync(path.join(assets, '_headers'), settings.noindex ? '/*\n  X-Robots-Tag: noindex, nofollow\n' : '');
      const result = spawnSync('node', [path.join(root, 'scripts/check-staging-target.mjs')], {
        cwd: directory, encoding: 'utf8', env: { ...process.env, ...targetEnv, EXPECTED_COMMIT: commit },
      });
      assert.equal(result.status === 0, fixture.ok === true);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('preview target derives the workers.dev Preview URL of the staging Worker', () => {
  const target = getPreviewTarget({ ...targetEnv, PREVIEW_NAME: 'pr-12' });
  assert.deepEqual(target, {
    name: 'example-staging',
    url: targetEnv.STAGING_URL,
    previewName: 'pr-12',
    previewUrl: 'https://pr-12-example-staging.example-account.workers.dev',
  });
  for (const name of [undefined, '', 'PR-12', 'pr_12', '-pr', 'pr-', 'feature/x']) {
    assert.throws(() => getPreviewTarget({ ...targetEnv, PREVIEW_NAME: name }), /PREVIEW_NAME/);
  }
  assert.throws(() => getPreviewTarget({ ...targetEnv, PREVIEW_NAME: 'p'.repeat(50) }), /63-character/);
  assert.throws(() => getPreviewTarget({ ...targetEnv, CLOUDFLARE_WORKER_PRODUCTION: 'example-staging', PREVIEW_NAME: 'pr-1' }), /must differ/);
});

test('preview URL comes from cf previews deploy output and must belong to the staging Worker', () => {
  const target = getStagingTarget(targetEnv);
  const output = (urls) => `vite v8 building...\n✓ built\n${JSON.stringify({ type: 'preview', preview_name: 'pr-12', preview_urls: urls }, null, 2)}\n`;
  assert.equal(previewUrlFromDeployOutput(output(['https://pr-12-example-staging.example-account.workers.dev/']), target),
    'https://pr-12-example-staging.example-account.workers.dev');
  assert.equal(previewUrlFromDeployOutput(output({ workers_dev: 'https://pr-12-example-staging.example-account.workers.dev' }), target),
    'https://pr-12-example-staging.example-account.workers.dev');
  assert.throws(() => previewUrlFromDeployOutput(output(['https://pr-12-example-production.example-account.workers.dev']), target), /does not belong/);
  assert.throws(() => previewUrlFromDeployOutput(output(['https://preview.example.org']), target), /did not report/);
});
