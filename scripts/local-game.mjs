// Run after pnpm build. The session, password and token stay in memory.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

// Wait for our own listener before submitting any credentials.
export async function localGame(run) {
  if (!existsSync('dist/index.html')) throw Error('Run pnpm build first');
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  const dir = mkdtempSync('.check-');
  const server = spawn(process.execPath, ['server/index.mjs'], {
    env: { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const closed = once(server, 'close');
  let browser;
  try {
    const lines = createInterface({ input: server.stdout });
    const [line] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(10000) }),
      closed.then(() => { throw Error('Local server exited'); }),
    ]);
    const origin = line.match(/^Cabanon on (http:\/\/127\.0\.0\.1:\d+),/)?.[1];
    assert(origin, 'Missing local server address');
    browser = await chromium.launch();
    await run(browser, origin);
  } finally {
    server.kill();
    await Promise.all([closed, browser?.close()]);
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function starter(page, origin) {
  await page.goto(origin + '/?signup');
  await page.getByText('Create the account').click();
  await page.getByText('Enter a valid email address.').waitFor();
  assert.equal(await page.locator('[aria-invalid=true]').count(), 3);
  const password = randomUUID();
  await page.locator('input[type=email]').fill('test@example.invalid');
  for (const field of await page.locator('input[type=password]').all()) await field.fill(password);
  await page.getByText('Create the account').click();
  await page.getByText('Tokens', { exact: true }).click();
  await page.locator('input[name=name]').fill('garden');
  await page.getByText('Issue token').click();
  await page.getByText('Copy token', { exact: true }).waitFor();
  const token = await page.locator('.secret pre').textContent();
  const world = new URL(page.url()).searchParams.get('tokens');
  async function mcp(name, args = {}) {
    const response = await fetch(origin + '/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const { result, error } = await response.json();
    if (error || !result || result.isError) throw Error(name + ': ' + (error?.message ?? result?.content[0].text ?? response.status));
    return result.structuredContent;
  }
  return { world, mcp };
}
