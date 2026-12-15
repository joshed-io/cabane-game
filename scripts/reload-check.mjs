import { kinds } from '../shared/kinds.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { localGame, starter } from './local-game.mjs';

await localGame(async (browser, origin) => {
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
  const { world, mcp } = await starter(page, origin);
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
  const url = origin + '/?world=' + world + '&pixels=retro&steady';
  await page.goto(url);
  await page.waitForFunction(() => window.__wc?.rooms().includes('study'));
  await page.evaluate(() => window.__wc.goto('study'));
  await page.waitForFunction(() => window.__wc.state().zone === 1);
  const before = await page.evaluate(() => window.__wc.state().player);
  const start = Date.now();
  const { id } = await mcp('create_thing', {
    kind: 'checklist',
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
  await page.waitForFunction(() => window.__wc.audio().effects.ready === 2);
  const effects = () => page.evaluate(() => window.__wc.audio().effects);
  await page
    .locator('.pieces button')
    .filter({ hasText: /^table/i })
    .click();
  await page.waitForFunction(() => window.__wc.state().reason === 'Aim at the floor');
  await key('g');
  assert.equal(await page.evaluate(() => window.__wc.state().hand.kind), 'table');
  assert.equal((await effects())['set-down'], 0);
  async function aimFloor(x) {
    await page.evaluate(({ x, z }) => window.__wc.stand(x, z, 0, -Math.atan2(1.6, 3)), { x, z: before.z });
    await page.waitForFunction(() => window.__wc.state().reason === '');
    await delay(350);
  }
  await aimFloor(before.x);
  await key('g');
  await page.waitForFunction(() => !window.__wc.state().hand);
  const table = await lastEvent('thing.created');
  await page.waitForFunction((id) => window.__wc.widgets().includes(id), table);
  await page.evaluate(({ x, z }) => window.__wc.stand(x, z, 0, -Math.atan2(0.85, 3)), before);
  await page.waitForFunction((id) => window.__wc.state().target === id, table);
  await key('g');
  await key('Escape');
  assert.equal((await effects())['set-down'], 1);
  await page.waitForFunction((id) => window.__wc.state().target === id, table);
  await key('g');
  await key('r');
  await key('=');
  await aimFloor(before.x - 2);
  await key('e');
  assert.equal(await page.evaluate(() => window.__wc.state().hand.id), table);
  await key('g');
  await page.waitForFunction(() => !window.__wc.state().hand);
  assert.equal(await lastEvent('thing.moved'), table);
  assert.equal((await effects()).lift, 3);
  assert.equal((await effects())['set-down'], 2);
  assert.equal((await mcp('list_events')).events.filter(e => e.type === 'thing.moved' && e.thing === table).length, 1);
  assert.deepEqual((await mcp('get_thing', { id: table })).place, { room: 'study', surface: 'floor', x: 3, y: 4, size: 1.1, turn: 1 });
  await page.evaluate((id) => window.__wc.open(id), table);
  assert.equal(await page.getByRole('button', { name: 'Move', exact: true }).count(), 0);
  await page.locator('.arrange-toggle').click();
  await click('Change look');
  await click('bench');
  await page.waitForFunction(() => !window.__wc.state().open);
  assert.equal(await lastEvent('thing.updated'), table);
  assert.equal((await mcp('get_thing', { id: table })).kind, 'bench');
  await page.evaluate((id) => window.__wc.open(id), table);
  await page.locator('.arrange-toggle').click();
  await click('Delete…');
  await click('Keep it');
  assert.equal(await lastEvent('thing.updated'), table);
  await click('Delete…');
  await click('Confirm delete');
  await page.waitForFunction((id) => !window.__wc.widgets().includes(id), table);
  assert.equal(await lastEvent('thing.deleted'), table);
  console.log('Catalogue, blocked drop, furniture grab, move, turn, resize, swap and confirmed deletion passed via MCP');
  // A free Escape uses Leave's save path, including the direction of view.
  const pose = { x: before.x - 1, z: before.z, yaw: 0.73, pitch: -0.21 };
  await page.evaluate(({ x, z, yaw, pitch }) => window.__wc.stand(x, z, yaw, pitch), pose);
  await key('Escape');
  await page.getByText('Enter world').waitFor();
  await page.goto(url);
  await page.waitForFunction(() => window.__wc?.state().zone === 1);
  assert.deepEqual(await page.evaluate(() => window.__wc.state().player), pose);
  console.log('Free Escape saved position and facing');
  for (const name of ['demo', 'library']) {
    await page.goto(origin + '/?' + name + '&pixels=retro&steady');
    await page.waitForFunction(() => window.__wc?.widgets().length);
    // Three examples now fill the Library sign wall. Aim at the free wall behind the trays.
    const index = name === 'library' ? Object.keys(kinds).indexOf('tray') : 0;
    await page.evaluate(i => window.__wc.goto('room-'+i),index);
    await page.waitForFunction(i => window.__wc.state().zone === i+1,index);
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
    await key('g');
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
});
