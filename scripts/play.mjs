// Play the local build in short, replayable steps. See README for the command vocabulary.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { localGame, starter } from './local-game.mjs';

const [mode = 'demo', ...steps] = process.argv.slice(2);
assert(['demo', 'library', 'stress', 'saved'].includes(mode), 'Choose demo, library, stress or saved');
await localGame(async (browser, origin) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const account = mode === 'saved' ? await starter(page, origin) : null;
  const query = account ? 'world=' + account.world : mode;
  await page.goto(origin + '/?' + query + '&pixels=retro&steady');
  const ready = () => page.waitForFunction(() => window.__wc?.scene() && window.__wc.widgets().length);
  await ready();
  let dir, count = 0;
  async function observe(action) {
    // Let input and the next camera update reach the canvas before sampling.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const state = await page.evaluate(() => {
      const { player: { x, z, yaw, pitch }, zone, target, open, mapOpen, catalogue, hand } = window.__wc.state();
      return { pose: [x, z, yaw, pitch].map(n => +n.toFixed(3)), zone, target, open, mapOpen, catalogue,
        carrying: !!hand, locked: !!document.pointerLockElement, dialog: document.querySelector('dialog[open]')?.innerText.slice(0, 120) };
    });
    console.log(action, JSON.stringify(state));
    assert.deepEqual(errors, []);
    return state;
  }
  async function act(step) {
    const [cmd, value, amount] = step.split(':');
    switch (cmd) {
      case 'approach':
      case 'walk':
      case 'turn': {
        const distance = cmd === 'approach' ? 0 : Number(amount);
        assert(cmd === 'approach' || (distance > 0 && Number.isFinite(distance)));
        const start = await page.evaluate(() => window.__wc.state().player);
        await page.keyboard.down(value);
        try {
          await page.waitForFunction(({ start, distance, cmd }) => {
            const { player: p, target } = window.__wc.state();
            if (cmd === 'approach') return !!target;
            return (cmd === 'turn' ? Math.abs(p.yaw - start.yaw) : Math.hypot(p.x - start.x, p.z - start.z)) >= distance;
          }, { start, distance, cmd }, { timeout: 8000 });
        } finally {
          await page.keyboard.up(value);
        }
        break;
      }
      case 'goto':
      case 'face':
        assert(await page.evaluate(([cmd, id]) => window.__wc[cmd](id), [cmd, value]), 'Unknown destination');
        break;
      case 'list':
        console.log(await page.evaluate(() => [window.__wc.rooms(), window.__wc.widgets()]));
        break;
      case 'shot':
        mkdirSync('shots', { recursive: true });
        dir ??= mkdtempSync('shots/play-');
        console.log(await saveFrame());
        break;
      case 'painting': {
        assert(account);
        const png = await page.evaluate(() => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#164972';
          ctx.fillRect(0, 0, 300, 150);
          ctx.fillStyle = '#ffd778';
          ctx.beginPath();
          ctx.arc(150, 75, 50, 0, 2 * Math.PI);
          ctx.fill();
          return canvas.toDataURL().split(',')[1];
        });
        const { url, picture } = await account.mcp('start_upload');
        const result = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: Buffer.from(png, 'base64') });
        assert.equal(result.status, 201);
        const loaded = page.waitForResponse(r => r.url() === url && r.ok());
        const { id } = await account.mcp('create_thing', { kind: 'painting', place: { room: 'study' }, content: { pictures: [{ picture }] } });
        await page.waitForFunction(id => window.__wc.face(id), id);
        await loaded;
        await page.waitForTimeout(600);
        break;
      }
      case 'events':
        assert(account, 'Use saved for events');
        console.log((await account.mcp('list_events')).events.slice(-5));
        break;
      case 'reload':
        await page.reload();
        await ready();
        break;
      case 'click':
        await page.getByRole('button', { name: step.slice(6), exact: true }).click();
        break;
      case 'type':
        await page.keyboard.insertText(step.slice(5));
        break;
      default:
        await page.keyboard.press(step);
    }
    return observe(step);
  }
  async function saveFrame() {
    const path = dir + '/' + ++count + '.png';
    await page.screenshot({ path });
    return path;
  }

  await observe('start');
  if (!steps.length) {
    assert((await act('q')).locked);
    await act('walk:w:0.6');
    await act('turn:ArrowRight:0.3');
    await act('shot');
    const map = await act('m');
    assert(map.mapOpen && !map.locked);
    await act('shot');
    const back = await act('m');
    assert(!back.mapOpen && back.locked);
  } else if (steps[0] === '-') {
    const input = createInterface({ input: process.stdin });
    for await (const line of input) {
      if (line === 'quit') break;
      if (line.trim()) await act(line.trim());
    }
  } else {
    for (const step of steps) await act(step);
  }
});
