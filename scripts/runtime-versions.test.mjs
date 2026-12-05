import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';

const rootUrl = new URL('../', import.meta.url);
const readRepositoryFile = (file) => readFileSync(new URL(file, rootUrl), 'utf8');
const packageJson = JSON.parse(readRepositoryFile('package.json'));
const nodeVersion = readRepositoryFile('.nvmrc').trim();
const workflows = readdirSync(new URL('.github/workflows/', rootUrl))
  .filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, workflow: Bun.YAML.parse(readRepositoryFile(`.github/workflows/${name}`)) }));

function workflowSteps() {
  return workflows.flatMap(({ name, workflow }) => Object.values(workflow.jobs)
    .flatMap((job) => job.steps.map((step) => ({ name, step }))));
}

test('.nvmrc pins one exact Node.js release', () => {
  expect(nodeVersion).toMatch(/^\d+\.\d+\.\d+$/);
});

test('pinned Node.js satisfies the project and every direct devDependency engine range', () => {
  expect(Bun.semver.satisfies(nodeVersion, packageJson.engines.node)).toBe(true);
  for (const dependency of Object.keys(packageJson.devDependencies)) {
    const manifest = JSON.parse(readRepositoryFile(`node_modules/${dependency}/package.json`));
    const range = manifest.engines?.node;
    if (!range) continue;
    expect({ dependency, satisfied: Bun.semver.satisfies(nodeVersion, range) })
      .toEqual({ dependency, satisfied: true });
  }
});

test('packageManager pins one exact Bun release', () => {
  expect(packageJson.packageManager).toMatch(/^bun@\d+\.\d+\.\d+$/);
});

test('workflows read runtime versions from the repository instead of repeating them', () => {
  const setups = workflowSteps().filter(({ step }) => step.uses?.startsWith('actions/setup-node@')
    || step.uses?.startsWith('oven-sh/setup-bun@'));
  expect(setups.length).toBeGreaterThan(0);
  for (const { name, step } of setups) {
    if (step.uses.startsWith('actions/setup-node@')) {
      expect({ name, with: step.with }).toEqual({ name, with: { 'node-version-file': '.nvmrc' } });
    } else {
      expect({ name, with: step.with }).toEqual({ name, with: { 'bun-version-file': 'package.json' } });
    }
  }
});
