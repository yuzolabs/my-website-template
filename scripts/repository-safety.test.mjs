import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';

const rootUrl = new URL('../', import.meta.url);
const readRepositoryFile = (file) => readFileSync(new URL(file, rootUrl), 'utf8');
const ci = Bun.YAML.parse(readRepositoryFile('.github/workflows/ci.yml'));
const prek = Bun.YAML.parse(readRepositoryFile('.pre-commit-config.yaml'));
const hooks = prek.repos.flatMap((repo) => repo.hooks);

function hookRunsAtStage(hook, stage) {
  return (hook.stages ?? prek.default_stages).includes(stage);
}

test('PR CI runs on main without deployment credentials or write permissions', () => {
  expect(ci.on.pull_request.branches).toEqual(['main']);
  expect(ci.on.push.branches).toEqual(['main']);
  expect(ci.on).not.toHaveProperty('pull_request_target');
  expect(ci.permissions).toEqual({});
  expect(JSON.stringify(ci)).not.toContain('secrets.');

  for (const job of Object.values(ci.jobs)) {
    expect(job.name).toBeTruthy();
    expect(job['timeout-minutes']).toBeGreaterThan(0);
    expect(job.permissions.contents).toBe('read');
    expect(Object.values(job.permissions).every((permission) => permission === 'read')).toBe(true);
    expect(job).not.toHaveProperty('environment');
    for (const step of job.steps) {
      if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/);
      if (step.uses?.startsWith('actions/checkout@')) {
        expect(step.with['persist-credentials']).toBe(false);
      }
      if (step.run) expect(step.run).not.toMatch(/deploy:staging|cf deploy/);
    }
  }
});

test('quality CI checks locked dependencies, code, docs and build independently of Workers', () => {
  const commands = ci.jobs.quality.steps.flatMap((step) => step.run ? [step.run] : []);
  for (const command of [
    'bun install --frozen-lockfile',
    'bun run typecheck',
    'bun run lint:docs',
    'bun run test',
    'bun run build',
  ]) {
    expect(commands).toContain(command);
  }
  expect(commands).not.toContain('bun run check:staging');
  expect(ci.jobs.quality).not.toHaveProperty('needs');
});

test('Workers smoke test is a separate local-only job with matching runtimes', () => {
  const smoke = ci.jobs['workers-smoke'];
  expect(smoke.name).toBe('Workers smoke test');
  expect(smoke).not.toHaveProperty('needs');
  expect(smoke.permissions).toEqual({ contents: 'read' });
  expect(smoke.env.CF_SEND_TELEMETRY).toBe('false');
  expect(smoke.steps.filter((step) => step.run).map((step) => step.run))
    .toEqual(['bun install --frozen-lockfile', 'bun run check:staging']);
  for (const action of ['actions/setup-node@', 'oven-sh/setup-bun@']) {
    const qualitySetup = ci.jobs.quality.steps.find((step) => step.uses?.startsWith(action));
    const smokeSetup = smoke.steps.find((step) => step.uses?.startsWith(action));
    expect(smokeSetup).toEqual(qualitySetup);
  }
});

test('site checks run in their own local-only job and keep the evidence', () => {
  const site = ci.jobs.site;
  expect(site.name).toBe('Site checks');
  expect(site).not.toHaveProperty('needs');
  expect(site.permissions).toEqual({ contents: 'read' });
  expect(site.env.CF_SEND_TELEMETRY).toBe('false');
  expect(site.steps.filter((step) => step.run).map((step) => step.run)).toEqual([
    'bun install --frozen-lockfile',
    'node_modules/.bin/playwright install --with-deps chromium',
    'bun run check:site',
  ]);
  const upload = site.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  expect(upload.if).toBe('always()');
  expect(upload.with.path).toBe('.site-check/');
});

test('Lighthouse runs in its own job against the static build and keeps the reports', () => {
  const lighthouse = ci.jobs.lighthouse;
  expect(lighthouse.name).toBe('Lighthouse');
  expect(lighthouse).not.toHaveProperty('needs');
  expect(lighthouse.permissions).toEqual({ contents: 'read' });
  expect(lighthouse.steps.filter((step) => step.run).map((step) => step.run)).toEqual([
    'bun install --frozen-lockfile',
    'node_modules/.bin/playwright install --with-deps chromium',
    'bun run check:lighthouse',
  ]);
  const upload = lighthouse.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  expect(upload.if).toBe('always()');
  expect(upload.with.path).toBe('.lighthouseci/');
});

test('security CI uses dedicated scanners without cloning Semgrep source hooks', () => {
  expect(JSON.stringify(ci)).not.toContain('j178/prek-action');
  const gitleaks = ci.jobs.gitleaks;
  expect(gitleaks.permissions).toEqual({ contents: 'read', 'pull-requests': 'read' });
  const checkout = gitleaks.steps.find((step) => step.uses?.startsWith('actions/checkout@'));
  expect(checkout.with['fetch-depth']).toBe(0);
  const action = gitleaks.steps.find((step) => step.uses?.startsWith('gitleaks/gitleaks-action@'));
  expect(action.env.GITHUB_TOKEN).toBe('${{ github.token }}');
  expect(action.env.GITLEAKS_ENABLE_COMMENTS).toBe(false);
  expect(action.env.GITLEAKS_ENABLE_UPLOAD_ARTIFACT).toBe(false);

  expect(ci.jobs.semgrep.container.image).toMatch(/^semgrep\/semgrep:[\d.]+@sha256:[a-f0-9]{64}$/);
  expect(ci.jobs.semgrep.permissions).toEqual({ contents: 'read' });
  expect(ci.jobs.semgrep.steps.some((step) => step.run === 'semgrep scan --config=auto --error')).toBe(true);

  const zizmor = ci.jobs.zizmor;
  expect(zizmor.permissions).toEqual({ contents: 'read', actions: 'read' });
  const audit = zizmor.steps.find((step) => step.uses?.startsWith('zizmorcore/zizmor-action@'));
  expect(audit.with.persona).toBe('pedantic');
  expect(audit.with.annotations).toBe(true);
  expect(audit.with['advanced-security']).toBe(false);
});

test('CI security scanners use the same releases as the pre-commit hooks', () => {
  const hookVersion = (repository) => {
    const line = readRepositoryFile('.pre-commit-config.yaml').split('\n')
      .findIndex((text) => text.trim() === `- repo: ${repository}`);
    const revision = readRepositoryFile('.pre-commit-config.yaml').split('\n')[line + 1];
    return revision.match(/# frozen: v(\d+\.\d+\.\d+)$/)[1];
  };
  const semgrepTag = ci.jobs.semgrep.container.image.match(/^semgrep\/semgrep:([\d.]+)@/)[1];
  expect(semgrepTag).toBe(hookVersion('https://github.com/semgrep/semgrep'));
  const gitleaks = ci.jobs.gitleaks.steps.find((step) => step.uses?.startsWith('gitleaks/gitleaks-action@'));
  expect(gitleaks.env.GITLEAKS_VERSION).toBe(hookVersion('https://github.com/gitleaks/gitleaks'));
  const zizmor = ci.jobs.zizmor.steps.find((step) => step.uses?.startsWith('zizmorcore/zizmor-action@'));
  expect(zizmor.with.version).toBe(hookVersion('https://github.com/zizmorcore/zizmor-pre-commit'));
});

test('local security hooks retain staged scans and manual full-history scans', () => {
  const history = hooks.find((hook) => hook.alias === 'gitleaks-history');
  expect(history.entry).toBe('gitleaks git --redact --log-opts=--all');
  expect(history.stages).toEqual(['manual']);
  expect(history.always_run).toBe(true);
  const staged = hooks.find((hook) => hook.id === 'gitleaks' && !hook.alias);
  expect(staged.stages).toEqual(['pre-commit']);
  for (const id of ['semgrep', 'zizmor', 'check-toml']) {
    const hook = hooks.find((item) => item.id === id);
    expect(hookRunsAtStage(hook, 'manual')).toBe(true);
    expect(hookRunsAtStage(hook, 'pre-commit')).toBe(true);
  }
  expect(hooks.find((hook) => hook.id === 'semgrep').args).toContain('--error');
  expect(hooks.find((hook) => hook.id === 'zizmor').args).toEqual(['--persona', 'pedantic']);
});

test('main branch guard applies to commits but not CI history scans', () => {
  const guard = hooks.find((hook) => hook.id === 'no-commit-to-branch');
  expect(guard.args).toEqual(['--branch', 'main']);
  expect(guard.stages).toEqual(['pre-commit']);
});

test('dependency updates cover the three ecosystems with a seven-day cooldown', () => {
  const dependabot = Bun.YAML.parse(readRepositoryFile('.github/dependabot.yml'));
  expect(dependabot.version).toBe(2);
  expect(dependabot.updates.map((update) => update['package-ecosystem']).sort())
    .toEqual(['bun', 'github-actions', 'pre-commit']);
  for (const update of dependabot.updates) {
    expect(update.directory).toBe('/');
    expect(update.schedule.interval).toBe('weekly');
    expect(update.cooldown['default-days']).toBe(7);
  }
  const bun = dependabot.updates.find((update) => update['package-ecosystem'] === 'bun');
  expect(bun.groups['cloudflare-cli'].patterns.sort()).toEqual(['@cloudflare/vite-plugin', 'cf']);
  const bunfig = Bun.TOML.parse(readRepositoryFile('bunfig.toml'));
  expect(bunfig.install.minimumReleaseAge).toBe(7 * 24 * 60 * 60);
});

test('hook revisions are pinned and annotated for release-based Dependabot updates', () => {
  for (const repo of prek.repos) {
    expect(repo.rev).toMatch(/^[a-f0-9]{40}$/);
  }
  const revisions = readRepositoryFile('.pre-commit-config.yaml')
    .split('\n').filter((line) => line.trim().startsWith('rev:'));
  for (const revision of revisions) {
    expect(revision).toMatch(/# frozen: v\d+\.\d+\.\d+$/);
  }
});

test('preview deployments are opt-in, same-repository only, and verified before upload', () => {
  const preview = Bun.YAML.parse(readRepositoryFile('.github/workflows/preview.yml'));
  expect(Object.keys(preview.on)).toEqual(['pull_request']);
  expect(preview.on.pull_request.branches).toEqual(['main']);
  expect(preview.permissions).toEqual({});
  const job = preview.jobs.preview;
  expect(job.if).toContain('github.event.pull_request.head.repo.full_name == github.repository');
  expect(job.if).toContain("vars.ENABLE_PREVIEW_DEPLOYMENTS == 'true'");
  expect(job.permissions).toEqual({ contents: 'read' });
  expect(job.environment.name).toBe('preview');
  expect(job.env.PREVIEW_NAME).toBe('pr-${{ github.event.pull_request.number }}');
  const runs = job.steps.map((step) => step.run ?? '');
  const checkIndex = runs.indexOf('bun run check:staging');
  const deployIndex = runs.findIndex((run) => run.includes('bun run deploy:preview'));
  expect(checkIndex).toBeGreaterThan(-1);
  expect(deployIndex).toBeGreaterThan(checkIndex);
  job.steps.forEach((step, index) => {
    const usesSecrets = JSON.stringify(step).includes('secrets.');
    expect({ index, usesSecrets }).toEqual({ index, usesSecrets: index === deployIndex });
    if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/);
  });
});

test('workflow shell steps use tools preinstalled on GitHub-hosted runners', () => {
  for (const file of readdirSync(new URL('.github/workflows/', rootUrl)).filter((name) => name.endsWith('.yml'))) {
    const workflow = Bun.YAML.parse(readRepositoryFile(`.github/workflows/${file}`));
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps.filter((item) => item.run)) {
        expect({ file, run: step.run }).not.toEqual({ file, run: expect.stringMatching(/(^|[\s|;&(])rg\s/m) });
      }
    }
  }
});

test('text defaults to LF with Windows command script exceptions', () => {
  const attributes = readRepositoryFile('.gitattributes').trim().split('\n');
  expect(attributes).toContain('* text=auto eol=lf');
  expect(attributes).toContain('*.cmd text eol=crlf');
  expect(attributes).toContain('*.bat text eol=crlf');
});
