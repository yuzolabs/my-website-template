import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import semver from 'semver';
import { parse as parseYaml } from 'yaml';

const rootUrl = new URL('../', import.meta.url);
const readRepositoryFile = (file) => readFileSync(new URL(file, rootUrl), 'utf8');
const packageJson = JSON.parse(readRepositoryFile('package.json'));
const nodeVersion = readRepositoryFile('.nvmrc').trim();
const workflows = readdirSync(new URL('.github/workflows/', rootUrl))
  .filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, workflow: parseYaml(readRepositoryFile(`.github/workflows/${name}`)) }));

function workflowSteps() {
  return workflows.flatMap(({ name, workflow }) => Object.values(workflow.jobs)
    .flatMap((job) => job.steps.map((step) => ({ name, step }))));
}

test('.nvmrc pins one exact Node.js release', () => {
  assert.match(nodeVersion, /^\d+\.\d+\.\d+$/);
});

test('pinned Node.js satisfies the project and every direct devDependency engine range', () => {
  assert.equal(semver.satisfies(nodeVersion, packageJson.engines.node), true);
  for (const dependency of Object.keys(packageJson.devDependencies)) {
    const manifest = JSON.parse(readRepositoryFile(`node_modules/${dependency}/package.json`));
    const range = manifest.engines?.node;
    if (!range) continue;
    assert.deepEqual({ dependency, satisfied: semver.satisfies(nodeVersion, range) },
      { dependency, satisfied: true });
  }
});

test('packageManager pins one exact pnpm release', () => {
  assert.match(packageJson.packageManager, /^pnpm@\d+\.\d+\.\d+$/);
});

test('workflows read runtime versions from the repository instead of repeating them', () => {
  const setups = workflowSteps().filter(({ step }) => step.uses?.startsWith('actions/setup-node@')
    || step.uses?.startsWith('pnpm/action-setup@'));
  assert.ok(setups.length > 0);
  for (const { name, step } of setups) {
    if (step.uses.startsWith('actions/setup-node@')) {
      assert.deepEqual({ name, with: step.with }, { name, with: { 'node-version-file': '.nvmrc' } });
    } else {
      assert.deepEqual({ name, with: step.with }, { name, with: undefined });
    }
  }
});
