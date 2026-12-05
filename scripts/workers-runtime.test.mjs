import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { withWorkersRuntime } from './workers-runtime.mjs';

const messageIncludes = (text) => (error) => error instanceof Error && error.message.includes(text);

async function reserveTestPort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  const closed = once(listener, 'close');
  listener.close();
  await closed;
  return port;
}

const timeouts = { startupTimeoutMs: 2_000, requestTimeoutMs: 200, shutdownTimeoutMs: 200, pollIntervalMs: 20 };

for (const coloredLogs of [false, true]) {
  test(`Workers readiness uses HTTP with ${coloredLogs ? 'ANSI-colored' : 'no'} startup logs`, async () => {
    const port = await reserveTestPort();
    const origin = `http://127.0.0.1:${port}`;
    const script = `
      const http = require('node:http');
      if (${coloredLogs}) console.log('Local: http://127.0.0.1:\\x1b[1m${port}\\x1b[22m/');
      setTimeout(() => {
        http.createServer((request, response) => response.end('ready'))
          .listen(${port}, '127.0.0.1');
      }, 150);
    `;
    await withWorkersRuntime('node', ['-e', script], async (runtime) => {
      await runtime.waitForHttp(origin);
      const response = await runtime.fetchResponse(origin);
      assert.equal(response.status, 200);
      assert.equal(response.body, 'ready');
    }, timeouts);
  });
}

test('Workers readiness timeout reports stdout and stderr rather than trusting a logged URL', async () => {
  const port = await reserveTestPort();
  const origin = `http://127.0.0.1:${port}`;
  const script = `console.log('${origin}'); console.error('fixture never listens'); setInterval(() => {}, 1000);`;
  const result = withWorkersRuntime('node', ['-e', script], (runtime) => runtime.waitForHttp(origin), {
    ...timeouts, startupTimeoutMs: 300,
  });
  await assert.rejects(result, messageIncludes('did not respond over HTTP within 300ms'));
  await assert.rejects(result, messageIncludes(`[stdout] ${origin}`));
  await assert.rejects(result, messageIncludes('[stderr] fixture never listens'));
});

test('Workers early exit reports its exit code and output without waiting for startup timeout', async () => {
  const port = await reserveTestPort();
  const started = Date.now();
  const result = withWorkersRuntime('node', ['-e', "console.error('fixture startup error'); process.exit(7);"],
    (runtime) => runtime.waitForHttp(`http://127.0.0.1:${port}`), timeouts);
  await assert.rejects(result, messageIncludes('code=7'));
  await assert.rejects(result, messageIncludes('fixture startup error'));
  assert.ok(Date.now() - started < timeouts.startupTimeoutMs);
});

test('Workers spawn failure reports ENOENT and finishes cleanup', async () => {
  await assert.rejects(withWorkersRuntime('/nonexistent/workers-test-runtime', [],
    (runtime) => runtime.waitForHttp('http://127.0.0.1:1'), timeouts),
    messageIncludes('could not start'));
});

test('Workers HTTP body requests have a timeout even after receiving headers', async () => {
  const port = await reserveTestPort();
  const origin = `http://127.0.0.1:${port}`;
  const script = `
    require('node:http').createServer((request, response) => {
      response.writeHead(200);
      response.flushHeaders();
    }).listen(${port}, '127.0.0.1');
    console.error('fixture body hangs');
  `;
  const result = withWorkersRuntime('node', ['-e', script], async (runtime) => {
    await runtime.waitForHttp(origin);
    await runtime.fetchResponse(origin);
  }, timeouts);
  await assert.rejects(result, messageIncludes('Workers local HTTP request failed'));
  await assert.rejects(result, messageIncludes('fixture body hangs'));
});

test('Workers HTTP readiness stays bounded when the server never sends headers', async () => {
  const port = await reserveTestPort();
  const script = `require('node:http').createServer(() => {}).listen(${port}, '127.0.0.1');`;
  await assert.rejects(withWorkersRuntime('node', ['-e', script],
    (runtime) => runtime.waitForHttp(`http://127.0.0.1:${port}`), { ...timeouts, startupTimeoutMs: 400 }),
    messageIncludes('did not respond over HTTP within 400ms'));
});

test('Workers responses preserve HTTP failures and do not follow redirects', async () => {
  const port = await reserveTestPort();
  const origin = `http://127.0.0.1:${port}`;
  const script = `
    require('node:http').createServer((request, response) => {
      response.writeHead(request.url === '/redirect' ? 302 : 500, { location: '/redirect' });
      response.end('fixture failure');
    }).listen(${port}, '127.0.0.1');
  `;
  await withWorkersRuntime('node', ['-e', script], async (runtime) => {
    await runtime.waitForHttp(origin);
    assert.equal((await runtime.fetchResponse(origin)).status, 500);
    assert.equal((await runtime.fetchResponse(`${origin}/redirect`)).status, 302);
  }, timeouts);
});

test('Workers validation failures include diagnostics and still terminate the process', async () => {
  const port = await reserveTestPort();
  let pid;
  const script = `
    require('node:http').createServer((request, response) => response.end('ready')).listen(${port}, '127.0.0.1');
    console.error('fixture diagnostics');
  `;
  const result = withWorkersRuntime('node', ['-e', script], async (runtime) => {
    pid = runtime.pid;
    await runtime.waitForHttp(`http://127.0.0.1:${port}`);
    throw new Error('fixture noindex missing');
  }, timeouts);
  await assert.rejects(result, messageIncludes('fixture noindex missing'));
  await assert.rejects(result, messageIncludes('fixture diagnostics'));
  assert.throws(() => process.kill(pid, 0));
});

test('Workers shutdown escalates to SIGKILL if SIGTERM is ignored', async () => {
  const port = await reserveTestPort();
  let pid;
  const script = `
    process.on('SIGTERM', () => {});
    require('node:http').createServer((request, response) => response.end('ready')).listen(${port}, '127.0.0.1');
  `;
  await withWorkersRuntime('node', ['-e', script], async (runtime) => {
    pid = runtime.pid;
    await runtime.waitForHttp(`http://127.0.0.1:${port}`);
  }, timeouts);
  assert.throws(() => process.kill(pid, 0));
});
