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
  await page.goto(origin + '/?settings=' + world);
  await page.getByLabel('Daylight').selectOption('day');
  await page.getByText('Save settings').click();
  await page.getByText('Settings saved').waitFor();
  await page.reload();
  await page.getByLabel('Daylight').waitFor();
  assert.equal(await page.getByLabel('Daylight').inputValue(), 'day');
  const input = page.getByLabel('Public HTTPS address');
  await input.fill('https://receiver.example/hook');
  await page.getByText('Enable doorbell').click();
  await page.getByText('Copy signing key').waitFor();
  await page.reload();
  await page.getByText('Disable doorbell').waitFor();
  assert.equal(await input.inputValue(), 'https://receiver.example/hook');
  assert.equal(await page.locator('pre').count(), 0);
  await page.getByText('Disable doorbell').click();
  await page.getByText('Confirm disable doorbell').click();
  await page.getByText('Enable doorbell').waitFor();
  assert.equal(await input.inputValue(), '');
  console.log('Doorbell enabled, key hidden on reload, disabled');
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
  // Drive the same controls as the player. Verify writes independently through a token.
  const key = (k) => page.keyboard.press(k);
  const click = (label) => page.getByRole('button', { name: label, exact: true }).click();
  async function lastEvent(type) {
    const event = (await mcp('list_events')).events.at(-1);
    assert.equal(event.actor, 'player');
    assert.equal(event.type, type);
    return event.thing;
  }
  await key('b');
  await page
    .locator('.pieces button')
    .filter({ hasText: /^table/i })
    .click();
  await page.waitForFunction(() => window.__wc.state().reason === 'Aim at the floor');
  await key('e');
  assert.equal(await page.evaluate(() => window.__wc.state().hand.kind), 'table');
  async function aimFloor(x) {
    await page.evaluate(({ x, z }) => window.__wc.stand(x, z, 0, -Math.atan2(1.6, 3)), { x, z: before.z });
    await page.waitForFunction(() => window.__wc.state().reason === '');
    await delay(350);
  }
  await aimFloor(before.x);
  await key('e');
  await page.waitForFunction(() => !window.__wc.state().hand);
  const table = await lastEvent('thing.created');
  await page.waitForFunction((id) => window.__wc.widgets().includes(id), table);
  await page.evaluate(({ x, z }) => window.__wc.stand(x, z, 0, -Math.atan2(0.85, 3)), before);
  await page.waitForFunction((id) => window.__wc.state().target === id, table);
  await key('g');
  await key('r');
  await key('=');
  await aimFloor(before.x - 2);
  await key('e');
  await page.waitForFunction(() => !window.__wc.state().hand);
  assert.equal(await lastEvent('thing.moved'), table);
  assert.deepEqual((await mcp('get_thing', { id: table })).place, { room: 'study', surface: 'floor', x: 3, y: 4, size: 1.1, turn: 1 });
  await page.evaluate((id) => window.__wc.open(id), table);
  await click('Change look');
  await click('bench');
  await page.waitForFunction(() => !window.__wc.state().open);
  assert.equal(await lastEvent('thing.updated'), table);
  assert.equal((await mcp('get_thing', { id: table })).kind, 'bench');
  await page.evaluate((id) => window.__wc.open(id), table);
  await click('Delete…');
  await click('Keep it');
  assert.equal(await lastEvent('thing.updated'), table);
  await click('Delete…');
  await click('Confirm delete');
  await page.waitForFunction((id) => !window.__wc.widgets().includes(id), table);
  assert.equal(await lastEvent('thing.deleted'), table);
  console.log('Catalogue, blocked drop, furniture grab, move, turn, resize, swap and confirmed deletion passed via MCP');
  for (const name of ['demo', 'library']) {
    await page.goto(origin + '/?' + name + '&pixels=retro&steady');
    await page.waitForFunction(() => window.__wc?.widgets().length);
    await page.evaluate(() => window.__wc.goto('room-0'));
    await page.waitForFunction(() => window.__wc.state().zone === 1);
    await key('q');
    await page.waitForFunction(() => window.__wc.state().locked);
    await key('b');
    await page.waitForFunction(() => !window.__wc.state().locked);
    await page.locator('.pieces button').filter({ hasText: /^note/i }).click();
    await delay(800);
    assert.equal(await page.evaluate(() => window.__wc.state().player.yaw), 0);
    assert.equal(await page.evaluate(() => window.__wc.state().player.pitch), 0);
    await page.waitForFunction(() => window.__wc.state().locked && window.__wc.state().reason === '');
    await key('m');
    await page.waitForFunction(() => !window.__wc.state().locked);
    await key('m');
    await page.waitForFunction(() => window.__wc.state().locked && window.__wc.state().reason === '');
    await key('e');
    await page.waitForFunction(() => window.__wc.widgets().includes('local-0'));
    await key('q');
    await page.waitForFunction(() => !window.__wc.state().locked);
    await key('b');
    await key('Escape');
    await page.waitForFunction(() => !window.__wc.state().catalogue);
    console.log(name, await page.evaluate(() => window.__wc.rooms().length), 'rooms');
  }
  assert.deepEqual(errors, []);
  console.log('Deletion, resume and built-in worlds passed');
} finally {
  await browser?.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
