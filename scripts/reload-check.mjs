// Run after pnpm build. The session, password and token stay in memory.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const origin = 'http://127.0.0.1:9912';
const dir = mkdtempSync('.check-');
const server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: '9912', DATA_DIR: dir }, stdio: 'inherit' });
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) throw Error('Local server exited');
    if (await fetch(origin).catch(() => null)) break;
    await delay(100);
  }
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 720, height: 450 } });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  let walk = false;
  page.on('request', (r) => {
    if (r.url().includes('/Walk-')) walk = true;
  });
  await page.goto(origin + '/?signup');
  const password = randomUUID();
  await page.locator('input[type=email]').fill('test@example.invalid');
  for (const field of await page.locator('input[type=password]').all()) await field.fill(password);
  await page.getByText('Create the account').click();
  await page.getByText('Tokens', { exact: true }).click();
  await page.locator('input[name=name]').fill('garden');
  await page.getByText('Issue token').click();
  await page.getByText('Copy token', { exact: true }).waitFor();
  const token = await page.locator('pre').last().textContent();
  const world = new URL(page.url()).searchParams.get('tokens');
  assert(!walk);
  console.log('Signup, starter world, token issue without loading the walk');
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
  const url = origin + '/?world=' + world + '&pixels=retro&steady';
  await page.goto(url);
  await page.waitForFunction(() => window.__wc?.rooms().includes('study'));
  await page.evaluate(() => window.__wc.goto('study'));
  await page.waitForFunction(() => window.__wc.state().zone === 1);
  const before = await page.evaluate(() => window.__wc.state().player);
  const start = Date.now();
  const { id } = await mcp('create_thing', {
    kind: 'list',
    title: 'Trip',
    place: { room: 'study', surface: 'back' },
    content: { items: [{ id: 'a', text: 'Book train' }] },
  });
  await page.waitForFunction((id) => window.__wc.widgets().includes(id), id, { timeout: 8000 });
  console.log('MCP creation visible in', Date.now() - start, 'ms');
  await page.evaluate((id) => window.__wc.open(id), id);
  await page.getByText('Book train').waitFor();
  await mcp('update_items', { id, items: [{ id: 'a', text: 'Collect ticket' }] });
  await page.getByText('Collect ticket').waitFor({ timeout: 8000 });
  await page.getByRole('checkbox').click();
  await page.waitForFunction(() => document.querySelector('input[type=checkbox]')?.checked, null, { timeout: 8000 });
  for (let i = 0; i < 30 && !(await mcp('get_thing', { id })).content.items[0].done; i++) await delay(100);
  assert((await mcp('get_thing', { id })).content.items[0].done);
  assert.equal((await mcp('list_events')).events.at(-1).actor, 'player');
  assert.deepEqual(await page.evaluate(() => window.__wc.state().player), before);
  console.log('Panel refreshed, player tick read back via MCP, pose unchanged');
  await mcp('delete_thing', { id });
  await page.waitForFunction(() => !window.__wc.state().open, null, { timeout: 8000 });
  await page.getByText('Leave', { exact: true }).click();
  await page.getByText('Enter world').waitFor();
  await page.goto(url);
  await page.waitForFunction(() => window.__wc?.state().zone === 1);
  assert.deepEqual(await page.evaluate(() => window.__wc.state().player), before);
  for (const name of ['demo', 'library']) {
    await page.goto(origin + '/?' + name + '&pixels=retro&steady');
    await page.waitForFunction(() => window.__wc?.widgets().length);
    console.log(name, await page.evaluate(() => window.__wc.rooms().length), 'rooms');
  }
  assert.deepEqual(errors, []);
  console.log('Deletion, resume and built-in worlds passed');
} finally {
  await browser?.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
