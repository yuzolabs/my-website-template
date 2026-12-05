import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse as parseYaml } from 'yaml';

const rootUrl = new URL('../', import.meta.url);
const readRepositoryFile = (file) => readFileSync(new URL(file, rootUrl), 'utf8');
const ci = parseYaml(readRepositoryFile('.github/workflows/ci.yml'));
const actionsLock = parseYaml(readRepositoryFile('.github/workflows/actions.lock'));
const prek = parseYaml(readRepositoryFile('.pre-commit-config.yaml'));
const hooks = prek.repos.flatMap((repo) => repo.hooks);
const workflowActions = readdirSync(new URL('.github/workflows/', rootUrl))
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => {
    const path = `.github/workflows/${name}`;
    const workflow = parseYaml(readRepositoryFile(path));
    const jobs = Object.values(workflow.jobs);
    const actionUses = jobs.flatMap((job) => (job.steps ?? []).map((step) => step.uses)).filter(Boolean);
    const reusableWorkflowUses = jobs.map((job) => job.uses).filter(Boolean);
    return { path, actionUses, reusableWorkflowUses };
  });

function hookRunsAtStage(hook, stage) {
  return (hook.stages ?? prek.default_stages).includes(stage);
}

test('PR CI runs on main without deployment credentials or write permissions', () => {
  assert.deepEqual(ci.on.pull_request.branches, ['main']);
  assert.deepEqual(ci.on.push.branches, ['main']);
  assert.equal('pull_request_target' in ci.on, false);
  assert.deepEqual(ci.permissions, {});
  assert.equal(JSON.stringify(ci).includes('secrets.'), false);

  for (const job of Object.values(ci.jobs)) {
    assert.ok(job.name);
    assert.ok(job['timeout-minutes'] > 0);
    assert.equal(job.permissions.contents, 'read');
    assert.equal(Object.values(job.permissions).every((permission) => permission === 'read'), true);
    assert.equal('environment' in job, false);
    for (const step of job.steps) {
      if (step.uses?.startsWith('actions/checkout@')) {
        assert.equal(step.with['persist-credentials'], false);
      }
      if (step.run) assert.doesNotMatch(step.run, /deploy:staging|cf deploy/);
    }
  }
});

test('quality CI checks locked dependencies, code, docs and build independently of Workers', () => {
  const commands = ci.jobs.quality.steps.flatMap((step) => step.run ? [step.run] : []);
  for (const command of [
    'pnpm install --frozen-lockfile',
    'pnpm run typecheck',
    'pnpm run lint:docs',
    'pnpm run test',
    'pnpm run build',
  ]) {
    assert.ok(commands.includes(command), `missing command: ${command}`);
  }
  assert.equal(commands.includes('pnpm run check:staging'), false);
  assert.equal('needs' in ci.jobs.quality, false);
});

test('Workers smoke test is a separate local-only job with matching runtimes', () => {
  const smoke = ci.jobs['workers-smoke'];
  assert.equal(smoke.name, 'Workers smoke test');
  assert.equal('needs' in smoke, false);
  assert.deepEqual(smoke.permissions, { contents: 'read' });
  assert.equal(smoke.env.CF_SEND_TELEMETRY, 'false');
  assert.deepEqual(smoke.steps.filter((step) => step.run).map((step) => step.run),
    ['pnpm install --frozen-lockfile', 'pnpm run check:staging']);
  for (const action of ['actions/setup-node@', 'pnpm/action-setup@']) {
    const qualitySetup = ci.jobs.quality.steps.find((step) => step.uses?.startsWith(action));
    const smokeSetup = smoke.steps.find((step) => step.uses?.startsWith(action));
    assert.deepEqual(smokeSetup, qualitySetup);
  }
});

test('site checks run in their own local-only job and keep the evidence', () => {
  const site = ci.jobs.site;
  assert.equal(site.name, 'Site checks');
  assert.equal('needs' in site, false);
  assert.deepEqual(site.permissions, { contents: 'read' });
  assert.equal(site.env.CF_SEND_TELEMETRY, 'false');
  assert.deepEqual(site.steps.filter((step) => step.run).map((step) => step.run), [
    'pnpm install --frozen-lockfile',
    'node_modules/.bin/playwright install --with-deps chromium',
    'pnpm run check:site',
  ]);
  const upload = site.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with.path, '.site-check/');
});

test('Lighthouse runs in its own job against the static build and keeps the reports', () => {
  const lighthouse = ci.jobs.lighthouse;
  assert.equal(lighthouse.name, 'Lighthouse');
  assert.equal('needs' in lighthouse, false);
  assert.deepEqual(lighthouse.permissions, { contents: 'read' });
  assert.deepEqual(lighthouse.steps.filter((step) => step.run).map((step) => step.run), [
    'pnpm install --frozen-lockfile',
    'node_modules/.bin/playwright install --with-deps chromium',
    'pnpm run check:lighthouse',
  ]);
  const upload = lighthouse.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with.path, '.lighthouseci/');
});

test('security CI uses dedicated scanners without cloning Semgrep source hooks', () => {
  assert.equal(JSON.stringify(ci).includes('j178/prek-action'), false);
  const gitleaks = ci.jobs.gitleaks;
  assert.deepEqual(gitleaks.permissions, { contents: 'read', 'pull-requests': 'read' });
  const checkout = gitleaks.steps.find((step) => step.uses?.startsWith('actions/checkout@'));
  assert.equal(checkout.with['fetch-depth'], 0);
  const action = gitleaks.steps.find((step) => step.uses?.startsWith('gitleaks/gitleaks-action@'));
  assert.equal(action.env.GITHUB_TOKEN, '${{ github.token }}');
  assert.equal(action.env.GITLEAKS_ENABLE_COMMENTS, false);
  assert.equal(action.env.GITLEAKS_ENABLE_UPLOAD_ARTIFACT, false);

  assert.match(ci.jobs.semgrep.container.image, /^semgrep\/semgrep:[\d.]+@sha256:[a-f0-9]{64}$/);
  assert.deepEqual(ci.jobs.semgrep.permissions, { contents: 'read' });

  const zizmor = ci.jobs.zizmor;
  assert.deepEqual(zizmor.permissions, { contents: 'read', actions: 'read' });
  const audit = zizmor.steps.find((step) => step.uses?.startsWith('zizmorcore/zizmor-action@'));
  assert.equal(audit.with.persona, 'pedantic');
  assert.equal(audit.with.annotations, true);
  assert.equal(audit.with['advanced-security'], false);
});

test('CI security scanners use the same releases as the pre-commit hooks', () => {
  const hookVersion = (repository) => {
    const line = readRepositoryFile('.pre-commit-config.yaml').split('\n')
      .findIndex((text) => text.trim() === `- repo: ${repository}`);
    const revision = readRepositoryFile('.pre-commit-config.yaml').split('\n')[line + 1];
    return revision.match(/# frozen: v(\d+\.\d+\.\d+)$/)[1];
  };
  const semgrepTag = ci.jobs.semgrep.container.image.match(/^semgrep\/semgrep:([\d.]+)@/)[1];
  assert.equal(semgrepTag, hookVersion('https://github.com/semgrep/semgrep'));
  const gitleaks = ci.jobs.gitleaks.steps.find((step) => step.uses?.startsWith('gitleaks/gitleaks-action@'));
  assert.equal(gitleaks.env.GITLEAKS_VERSION, hookVersion('https://github.com/gitleaks/gitleaks'));
  const zizmor = ci.jobs.zizmor.steps.find((step) => step.uses?.startsWith('zizmorcore/zizmor-action@'));
  assert.equal(zizmor.with.version, hookVersion('https://github.com/zizmorcore/zizmor-pre-commit'));
});

test('local security hooks retain staged scans and manual full-history scans', () => {
  const history = hooks.find((hook) => hook.alias === 'gitleaks-history');
  assert.equal(history.entry, 'gitleaks git --redact --log-opts=--all');
  assert.deepEqual(history.stages, ['manual']);
  assert.equal(history.always_run, true);
  const staged = hooks.find((hook) => hook.id === 'gitleaks' && !hook.alias);
  assert.deepEqual(staged.stages, ['pre-commit']);
  for (const id of ['semgrep', 'zizmor', 'check-toml']) {
    const hook = hooks.find((item) => item.id === id);
    assert.equal(hookRunsAtStage(hook, 'manual'), true);
    assert.equal(hookRunsAtStage(hook, 'pre-commit'), true);
  }
  assert.ok(hooks.find((hook) => hook.id === 'semgrep').args.includes('--error'));
  assert.deepEqual(hooks.find((hook) => hook.id === 'zizmor').args, ['--persona', 'pedantic']);
});

test('main branch guard applies to commits but not CI history scans', () => {
  const guard = hooks.find((hook) => hook.id === 'no-commit-to-branch');
  assert.deepEqual(guard.args, ['--branch', 'main']);
  assert.deepEqual(guard.stages, ['pre-commit']);
});

test('dependency updates cover the three ecosystems with a seven-day cooldown', () => {
  const dependabot = parseYaml(readRepositoryFile('.github/dependabot.yml'));
  assert.equal(dependabot.version, 2);
  assert.deepEqual(dependabot.updates.map((update) => update['package-ecosystem']).sort(),
    ['github-actions', 'npm', 'pre-commit']);
  for (const update of dependabot.updates) {
    assert.equal(update.directory, '/');
    assert.equal(update.schedule.interval, 'weekly');
    assert.equal(update.cooldown['default-days'], 7);
  }
  const npm = dependabot.updates.find((update) => update['package-ecosystem'] === 'npm');
  assert.deepEqual(npm.groups['cloudflare-cli'].patterns.sort(), ['@cloudflare/vite-plugin', 'cf']);
  const pnpmWorkspace = parseYaml(readRepositoryFile('pnpm-workspace.yaml'));
  assert.equal(pnpmWorkspace.minimumReleaseAge, 7 * 24 * 60);
  assert.deepEqual(pnpmWorkspace.allowBuilds, { workerd: false });
});

test('hook revisions are pinned and annotated for release-based Dependabot updates', () => {
  for (const repo of prek.repos) {
    assert.match(repo.rev, /^[a-f0-9]{40}$/);
  }
  const revisions = readRepositoryFile('.pre-commit-config.yaml')
    .split('\n').filter((line) => line.trim().startsWith('rev:'));
  for (const revision of revisions) {
    assert.match(revision, /# frozen: v\d+\.\d+\.\d+$/);
  }
});

test('preview deployments are opt-in, same-repository only, and verified before upload', () => {
  const preview = parseYaml(readRepositoryFile('.github/workflows/preview.yml'));
  assert.deepEqual(Object.keys(preview.on), ['pull_request']);
  assert.deepEqual(preview.on.pull_request.branches, ['main']);
  assert.deepEqual(preview.permissions, {});
  const job = preview.jobs.preview;
  assert.ok(job.if.includes('github.event.pull_request.head.repo.full_name == github.repository'));
  assert.ok(job.if.includes("vars.ENABLE_PREVIEW_DEPLOYMENTS == 'true'"));
  assert.deepEqual(job.permissions, { contents: 'read' });
  assert.equal(job.environment.name, 'preview');
  assert.equal(job.env.PREVIEW_NAME, 'pr-${{ github.event.pull_request.number }}');
  const runs = job.steps.map((step) => step.run ?? '');
  const checkIndex = runs.indexOf('pnpm run check:staging');
  const deployIndex = runs.findIndex((run) => run.includes('pnpm run deploy:preview'));
  assert.ok(checkIndex > -1);
  assert.ok(deployIndex > checkIndex);
  job.steps.forEach((step, index) => {
    const usesSecrets = JSON.stringify(step).includes('secrets.');
    assert.deepEqual({ index, usesSecrets }, { index, usesSecrets: index === deployIndex });
  });
});

// Offline counterpart of `gh actions-lock --verify-local`: the Lockfile CI job
// additionally checks the locked commits against upstream.
test('every workflow action reference is recorded in actions.lock by release tag', () => {
  for (const { path, actionUses } of workflowActions) {
    if (actionUses.length === 0) continue;
    assert.deepEqual(new Set(actionsLock.workflows[path]), new Set(actionUses), `${path} differs from actions.lock`);
    for (const ref of actionUses) {
      assert.doesNotMatch(ref, /@[a-f0-9]{40}$/, `${ref} pins a bare commit instead of a release tag`);
    }
  }
  const paths = workflowActions.map(({ path }) => path);
  for (const path of Object.keys(actionsLock.workflows)) {
    assert.ok(paths.includes(path), `actions.lock records a workflow that does not exist: ${path}`);
  }
});

test('every locked action resolves to a full commit and records its repository identity', () => {
  const reached = new Set();
  const visit = (key) => {
    if (reached.has(key)) return;
    reached.add(key);
    const entry = actionsLock.dependencies[key];
    assert.ok(entry, `actions.lock has no dependency entry for ${key}`);
    assert.match(entry.commit, /^sha1-[a-f0-9]{40}$/, `${key} has no locked commit`);
    assert.equal(Number.isInteger(entry.owner_id) && entry.owner_id > 0, true, `${key} has no owner_id`);
    assert.equal(Number.isInteger(entry.repo_id) && entry.repo_id > 0, true, `${key} has no repo_id`);
    const ref = key.slice(key.lastIndexOf('@') + 1);
    assert.ok(ref === entry.ref || ref === entry.commit.slice('sha1-'.length), `${key} matches neither its tag nor its commit`);
    for (const nested of entry.uses ?? []) visit(nested);
  };
  for (const deps of Object.values(actionsLock.workflows)) deps.forEach(visit);
  for (const key of Object.keys(actionsLock.dependencies)) {
    assert.ok(reached.has(key), `actions.lock records an unused dependency: ${key}`);
  }
});

// actions.lock cannot pin a reusable workflow from another repository, so a
// call must carry its own full commit SHA.
test('reusable workflow calls are pinned to a full commit because actions.lock cannot lock them', () => {
  for (const { path, reusableWorkflowUses } of workflowActions) {
    for (const uses of reusableWorkflowUses) {
      assert.ok(/@[a-f0-9]{40}$/.test(uses) || /^(\.\/|\$\/)/.test(uses),
        `${path}: ${uses} is neither a full commit SHA nor a same-repository reference`);
    }
  }
});

// Semgrep's github-actions-mutable-action-tag rule cannot see actions.lock, so
// CI and pre-commit exclude that one rule; the tests above and the Lockfile
// job cover what it would have flagged.
const semgrepExcludedRules = ['yaml.github-actions.security.github-actions-mutable-action-tag.github-actions-mutable-action-tag'];

test('CI and pre-commit run Semgrep with the same arguments and exclude only the lockfile-blind rule', () => {
  const args = ['--config=auto', '--error', ...semgrepExcludedRules.map((rule) => `--exclude-rule=${rule}`)];
  assert.deepEqual(hooks.find((hook) => hook.id === 'semgrep').args, args);
  const command = ci.jobs.semgrep.steps.map((step) => step.run ?? '').find((run) => run.startsWith('semgrep scan'));
  assert.equal(command, ['semgrep scan', ...args].join(' '));
});

test('CI verifies actions.lock with a pinned gh-actions-lock verify release on every run', () => {
  const lockfile = ci.jobs.lockfile;
  assert.equal(lockfile.name, 'Lockfile');
  assert.equal('needs' in lockfile, false);
  assert.deepEqual(lockfile.permissions, { contents: 'read' });
  const [checkout, verify] = lockfile.steps;
  assert.ok(checkout.uses.startsWith('actions/checkout@'));
  assert.equal(checkout.with['persist-credentials'], false);
  assert.match(verify.uses, /^github\/gh-actions-lock@verify\/v\d+\.\d+\.\d+$/);
  assert.equal(verify.with, undefined);
});

test('workflow shell steps use tools preinstalled on GitHub-hosted runners', () => {
  for (const file of readdirSync(new URL('.github/workflows/', rootUrl)).filter((name) => name.endsWith('.yml'))) {
    const workflow = parseYaml(readRepositoryFile(`.github/workflows/${file}`));
    for (const job of Object.values(workflow.jobs)) {
      for (const step of job.steps.filter((item) => item.run)) {
        assert.doesNotMatch(step.run, /(^|[\s|;&(])rg\s/m, `${file}: ${step.run}`);
      }
    }
  }
});

test('text defaults to LF with Windows command script exceptions', () => {
  const attributes = readRepositoryFile('.gitattributes').trim().split('\n');
  assert.ok(attributes.includes('* text=auto eol=lf'));
  assert.ok(attributes.includes('*.cmd text eol=crlf'));
  assert.ok(attributes.includes('*.bat text eol=crlf'));
});
