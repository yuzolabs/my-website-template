const workerNamePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Validate the staging target before building or publishing; never infer a remote target. */
export function getStagingTarget(env = process.env) {
  const staging = env.CLOUDFLARE_WORKER_STAGING;
  const production = env.CLOUDFLARE_WORKER_PRODUCTION;
  const subdomain = env.CLOUDFLARE_WORKERS_SUBDOMAIN;
  if (!staging || !production || !workerNamePattern.test(staging) || !workerNamePattern.test(production)) {
    throw new Error('Staging target requires valid CLOUDFLARE_WORKER_STAGING and CLOUDFLARE_WORKER_PRODUCTION names');
  }
  if (staging === production) {
    throw new Error('Staging Worker must differ from the production Worker');
  }
  if (!subdomain || !workerNamePattern.test(subdomain)) {
    throw new Error('Staging target requires CLOUDFLARE_WORKERS_SUBDOMAIN');
  }
  const url = `https://${staging}.${subdomain}.workers.dev`;
  if (env.STAGING_URL !== url) {
    throw new Error('STAGING_URL must match the staging Worker and account workers.dev subdomain without a trailing slash');
  }
  return { name: staging, url };
}

const previewNamePattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Validate a Worker Preview of the staging Worker; previews never target the production Worker. */
export function getPreviewTarget(env = process.env) {
  const staging = getStagingTarget(env);
  const previewName = env.PREVIEW_NAME;
  if (!previewName || !previewNamePattern.test(previewName)) {
    throw new Error('PREVIEW_NAME must use lowercase letters, digits, and inner hyphens');
  }
  const host = `${previewName}-${staging.name}`;
  if (host.length > 63) {
    throw new Error('PREVIEW_NAME and the staging Worker name must fit in one 63-character DNS label');
  }
  const subdomain = env.CLOUDFLARE_WORKERS_SUBDOMAIN;
  return { ...staging, previewName, previewUrl: `https://${host}.${subdomain}.workers.dev` };
}

/** Read the workers.dev Preview URL from `cf previews deploy` JSON output and check that it belongs to the target. */
export function previewUrlFromDeployOutput(output, target) {
  const start = output.lastIndexOf('\n{') + 1;
  const result = JSON.parse(output.slice(start));
  const urls = [result.preview_urls].flat(Infinity)
    .flatMap((entry) => (typeof entry === 'string' ? [entry] : Object.values(entry ?? {})))
    .filter((entry) => typeof entry === 'string');
  const url = urls.map((entry) => entry.replace(/\/$/, '')).find((entry) => entry.endsWith('.workers.dev'));
  if (!url) throw new Error('cf previews deploy did not report a workers.dev Preview URL');
  const expectedSuffix = `-${target.name}.${new URL(target.url).hostname.split('.').slice(1).join('.')}`;
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !hostname.endsWith(expectedSuffix)) {
    throw new Error(`Preview URL ${url} does not belong to the staging Worker ${target.name}`);
  }
  return url;
}
