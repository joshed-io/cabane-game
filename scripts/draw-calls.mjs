// Measures what one frame costs, place by place: in the hall, in each room, and
// outside when there is a yard. For each place:
//
//   calls    draw calls in the frame drawn on arriving, facing in
//   max      the most draw calls in any of eight directions from there
//   objects  every object in the scene
//   walked   the objects a frame's drawing walks: shown, with every parent shown
//   meshes   the meshes among those
//   ms       script time per frame while turning (median), from performance.now()
//            around the frame's callback: what three.js and every useFrame cost
//            the CPU. Without a graphics card, only this side means anything.
//
// Draw calls are the CPU's share of drawing and the same in every picture mode.
// Run it against a running game:
//
//   pnpm build && pnpm start &
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/draw-calls.mjs [--stress|--library|--demo|url] [--budget] [--quick]
//
// The default is the stress cabin (`?stress`, src/widgets/stress.ts): 30 rooms,
// 300 widgets. `--budget` exits 1 when any place goes over BUDGET below, which is
// the check that keeps a big cabin cheap; it counts and doesn't time, and takes
// about a minute. `--quick` measures the hall, the yard and every fifth room.
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const base = process.env.GAME_URL ?? 'http://127.0.0.1:8787';
const where = flag('--library') ? 'library' : flag('--demo') ? 'demo' : 'stress';
const url = args.find((a) => /^https?:/.test(a)) ?? `${base}/?${where}&pixels=retro&steady`;

/**
 * The most a frame may ask for, from anywhere in the stress cabin. Draw calls are
 * exact, and so are the objects walked; they are the budget. Time is reported,
 * not checked: it depends on the machine.
 */
const BUDGET = { calls: 100, walked: 800 };
const timed = !flag('--budget');

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch();
let failed = false;
try {
  // Counting needs no pixels: a small view (the same shape) draws the same calls, faster without a graphics card.
  const page = await browser.newPage({ viewport: timed ? { width: 640, height: 360 } : { width: 192, height: 108 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.addInitScript(() => {
    window.__calls = 0;
    window.__frame = 0;
    window.__frames = 0;
    window.__times = [];
    const proto = window.WebGL2RenderingContext.prototype;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = proto[name];
      proto[name] = function (...a) {
        window.__calls++;
        return draw.apply(this, a);
      };
    }
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        const before = window.__calls;
        const t0 = performance.now();
        cb(t);
        const dt = performance.now() - t0;
        if (window.__calls > before) {
          window.__frame = window.__calls - before;
          window.__frames++;
          window.__times.push(dt);
        }
      });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__wc?.stats, null, { timeout: 90_000 });
  await page.waitForTimeout(6000);

  // The frame after the next one: the view has been drawn from where the player now stands.
  const settle = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const n = window.__frames;
          const check = () => (window.__frames >= n + 2 ? done() : setTimeout(check, 20));
          check();
        }),
    );

  const rooms = await page.evaluate(() => window.__wc.rooms());
  const hasYard = await page.evaluate(() => window.__wc.yard() !== null);
  const places = ['hall', ...(hasYard ? ['outside'] : []), ...rooms.filter((_, i) => !flag('--quick') || i % 5 === 0)];

  const rows = [];
  for (const room of places) {
    await page.evaluate((r) => window.__wc.goto(r), room);
    await page.waitForTimeout(timed ? 1500 : 400);
    await settle();
    const calls = await page.evaluate(() => window.__frame);
    const start = await page.evaluate(() => window.__wc.state().player);
    let max = calls;
    for (let k = 1; k < 8; k++) {
      await page.evaluate(([x, z, yaw]) => window.__wc.stand(x, z, yaw, 0), [start.x, start.z, start.yaw + (k * Math.PI) / 4]);
      await settle();
      max = Math.max(max, await page.evaluate(() => window.__frame));
    }
    await page.evaluate(([x, z, yaw]) => window.__wc.stand(x, z, yaw, 0), [start.x, start.z, start.yaw]);
    await settle();
    const stats = await page.evaluate(() => window.__wc.stats());
    // Turning slowly for 60 frames: every frame is drawn, and timed.
    const ms = !timed ? NaN : await page.evaluate(
      ([x, z, yaw]) =>
        new Promise((done) => {
          window.__times = [];
          let k = 0;
          const step = () => {
            window.__wc.stand(x, z, yaw + Math.sin(k / 10) * 0.4, 0);
            if (++k < 60) requestAnimationFrame(step);
            else {
              const t = [...window.__times].sort((a, b) => a - b);
              done(t.length ? t[Math.floor(t.length / 2)] : NaN);
            }
          };
          requestAnimationFrame(step);
        }),
      [start.x, start.z, start.yaw],
    );
    const row = { place: room, calls, max, ...stats, ms: Math.round(ms * 100) / 100 };
    rows.push(row);
    if (flag('--budget') && (max > BUDGET.calls || stats.walked > BUDGET.walked)) {
      failed = true;
      console.error(`Over budget in ${room}: ${max} draw calls (budget ${BUDGET.calls}), ${stats.walked} objects walked (budget ${BUDGET.walked}).`);
    }
  }
  const widgets = await page.evaluate(() => window.__wc.widgets().length);
  console.table(rows);
  const worst = (k) => Math.max(...rows.map((r) => r[k]));
  const median = (k) => [...rows.map((r) => r[k])].sort((a, b) => a - b)[Math.floor(rows.length / 2)];
  console.log(`${rooms.length} rooms, ${widgets} widgets. Worst: ${worst('max')} draw calls, ${worst('walked')} objects walked, ${worst('ms')} ms. Median: ${median('max')} draw calls, ${median('ms')} ms.`);
  if (flag('--budget')) console.log(failed ? 'Over budget.' : `Within budget: at most ${BUDGET.calls} draw calls and ${BUDGET.walked} objects walked from anywhere.`);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
