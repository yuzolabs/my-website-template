import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const stagingHeaderLines = ['  X-Robots-Tag: noindex, nofollow', '  Cache-Control: no-store'];
export const stagingHeadersBlock = `/*\n${stagingHeaderLines.join('\n')}\n`;

/**
 * Add staging-only headers without dropping the site's own `_headers` rules.
 * Cloudflare keeps only the last rule for a repeated pattern, so the headers join an
 * existing `/*` rule instead of adding a second one. Repeated header names are joined
 * with commas, so a site Cache-Control still ends up containing `no-store`.
 */
export function mergeStagingHeaders(siteHeaders) {
  if (!siteHeaders?.trim()) return stagingHeadersBlock;
  const lines = siteHeaders.trimEnd().split(/\r?\n/);
  const isRuleStart = (line) => line.trim() !== '' && !/^\s/.test(line) && !line.startsWith('#');
  const start = lines.findIndex((line) => isRuleStart(line) && line.trim() === '/*');
  if (start === -1) {
    return `${lines.join('\n')}\n\n# Added by scripts/build-staging.mjs for staging only.\n${stagingHeadersBlock}`;
  }
  let end = start + 1;
  while (end < lines.length && !isRuleStart(lines[end])) end += 1;
  while (end > start + 1 && lines[end - 1].trim() === '') end -= 1;
  lines.splice(end, 0, ...stagingHeaderLines);
  return `${lines.join('\n')}\n`;
}

/** Header names that the site's own `/*` rule sets, ignoring comments and detach (`!`) lines. */
export function siteWideHeaderNames(siteHeaders) {
  const names = [];
  let inSiteWideRule = false;
  for (const line of (siteHeaders ?? '').split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inSiteWideRule = line.trim() === '/*';
      continue;
    }
    const match = line.match(/^\s+([A-Za-z0-9-]+):/);
    if (inSiteWideRule && match) names.push(match[1].toLowerCase());
  }
  return names;
}

export async function writeStagingFiles({ distDir, commit }) {
  if (!/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error('Staging build requires a full commit SHA');
  }
  await readFile(path.join(distDir, 'index.html'));
  const headersPath = path.join(distDir, '_headers');
  let siteHeaders = '';
  try {
    siteHeaders = await readFile(headersPath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  await writeFile(path.join(distDir, 'deployment.json'), `${JSON.stringify({ commit }, null, 2)}\n`);
  await writeFile(headersPath, mergeStagingHeaders(siteHeaders));
}

function isDirectRun() {
  if (import.meta.main === true) return true;
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (process.env.EXPECTED_COMMIT && process.env.EXPECTED_COMMIT !== commit) {
    throw new Error('Staging build commit does not match EXPECTED_COMMIT');
  }
  execFileSync('pnpm', ['run', 'build'], { stdio: 'inherit' });
  await writeStagingFiles({ distDir: 'dist', commit });
}
