import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { getPreviewTarget, previewUrlFromDeployOutput } from './staging-target.mjs';

/** Deploy the verified staging assets in dist/ as a Worker Preview of the staging Worker. */
const target = getPreviewTarget();
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const deployment = JSON.parse(readFileSync('dist/deployment.json', 'utf8'));
if (deployment.commit !== commit || (process.env.EXPECTED_COMMIT && deployment.commit !== process.env.EXPECTED_COMMIT)) {
  throw new Error('dist/ does not contain the staging build of this commit; run check:staging with target variables first');
}
if (!readFileSync('dist/_headers', 'utf8').includes('X-Robots-Tag: noindex, nofollow')) {
  throw new Error('Preview assets require noindex headers');
}

const output = execFileSync('node', [
  'node_modules/.bin/cf', 'previews', 'deploy', '--mode', 'staging', '--preview-name', target.previewName,
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
process.stdout.write(output);
const url = previewUrlFromDeployOutput(output, target);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);
console.log(`Deployed preview ${target.previewName}: ${url}`);
