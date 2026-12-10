// Walks a running game in a headless browser and saves screenshots: the check
// that the world draws, widgets can be reached, and panels open.
//
//   node scripts/shots.mjs <base url> <out dir> [query string]
//
// Needs Playwright (`PLAYWRIGHT_MODULE` names its entry when it isn't a dependency).
import { mkdirSync } from 'node:fs';

// Retro by default: a headless browser draws without a graphics card, and Smooth's lighting takes it seconds a frame.
const [base = 'http://127.0.0.1:8787', out = 'shots', query = 'demo&pixels=retro'] = process.argv.slice(2);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_MCP_EXECUTABLE_PATH || undefined,
  args: ['--no-proxy-server', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on('requestfailed', (r) => problems.push(`request failed: ${r.url().replace(base, '')} ${r.failure()?.errorText ?? ''}`));
page.on('response', (r) => {
  if (r.status() >= 400 && !r.url().includes('favicon')) problems.push(`HTTP ${r.status()}: ${r.url().replace(base, '')}`);
});

let n = 0;
const settle = (ms = 700) => page.waitForTimeout(ms);
const shot = async (name) => {
  await settle();
  const file = `${out}/${String(++n).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`;
  await page.screenshot({ path: file });
  console.log(file);
};
const wc = (fn, ...args) => page.evaluate(([f, a]) => window.__wc[f](...a), [fn, args]);

await page.goto(`${base}/?${query}`);
await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
await shot('hall');

const rooms = await wc('rooms');
const widgets = await wc('widgets');
console.log(`rooms: ${rooms.join(', ')}`);
console.log(`widgets: ${widgets.length}`);

const only = process.env.ROOMS ? process.env.ROOMS.split(',') : rooms;
// The yard, when the level has one, is walked like a room: `goto('outside')` stands on the path facing the house.
const outside = await page.evaluate(() => Boolean(window.__wc.yard?.()));
for (const room of ['hall', ...rooms, ...(outside ? ['outside'] : [])]) {
  if (room !== 'hall' && room !== 'outside' && !only.includes(room)) continue;
  await wc('goto', room);
  await settle(1500);
  await shot(`room-${room}`);
  // One of each type in this room: stand in front of it, then open it.
  const seen = new Set();
  for (const id of widgets.filter((t) => t.startsWith(`${room}/`))) {
    const type = id.split('/')[1].replace(/^\d+-/, '').replace(/\/\d+$/, '');
    if (seen.has(type)) continue;
    seen.add(type);
    await wc('face', id);
    await settle(500);
    const state = await wc('state');
    if (state.target !== id) problems.push(`facing ${id}, the crosshair is on ${state.target}`);
    await shot(`face-${id}`);
    await page.keyboard.press('KeyE');
    // Wait for what the panel fetches, rather than for a guess at how long that takes.
    await page.waitForFunction(() => !document.querySelector('.panel')?.textContent?.includes('Fetching…'), null, { timeout: 20_000 }).catch(() => problems.push(`${id} was still fetching after 20 s`));
    await settle(900);
    if ((await wc('state')).open !== id) problems.push(`E did not open ${id}`);
    await shot(`open-${id}`);
    // An activity is played to its end: every card known, every question answered with the first option.
    if (type === 'flashcards' || type === 'quiz') {
      for (let i = 0; i < 40 && !(await page.$('.activity-end')); i++) {
        if (type === 'flashcards') {
          await page.keyboard.press('Space');
          await page.keyboard.press('Digit2');
        } else {
          await page.keyboard.press('Digit1');
          await page.keyboard.press('Space');
        }
        await page.waitForTimeout(60);
      }
      if (!(await page.$('.activity-end'))) problems.push(`${id} never reached its end`);
      await page.waitForFunction(() => !document.querySelector('.activity-end')?.textContent?.includes('Saving'), null, { timeout: 20_000 }).catch(() => {});
      console.log(`${id}: ${(await page.$eval('.activity-end', (e) => e.innerText).catch(() => '?')).replace(/\s+/g, ' ')}`);
      if (await page.$('.activity-end .error')) problems.push(`${id} could not save its results`);
      await shot(`done-${id}`);
    }
    await page.keyboard.press('Escape');
    await settle(200);
    if ((await wc('state')).open !== null) problems.push(`Escape did not close ${id}`);
  }
}

await wc('goto', 'hall');
await page.keyboard.press('KeyM');
await shot('map');
await page.keyboard.press('KeyM');

// Walk: hold W for a second from the spawn and check the player moved down the hall.
const before = (await wc('state')).player;
await page.keyboard.down('KeyW');
await page.waitForTimeout(1000);
await page.keyboard.up('KeyW');
const after = (await wc('state')).player;
const walked = Math.hypot(after.x - before.x, after.z - before.z);
console.log(`walked ${walked.toFixed(2)} m in 1 s`);
if (walked < 1) problems.push(`holding W moved the player only ${walked.toFixed(2)} m`);
await shot('walked');

await browser.close();
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of [...new Set(problems)]) console.log(` - ${p}`);
  process.exitCode = 1;
} else console.log('\nno problems');
