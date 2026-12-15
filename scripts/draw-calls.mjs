// Measures what one frame costs, place by place: in the hall, in each room, and
// outside when there is a yard. The hall is where most can be seen at once, so it
// is measured all along: where a walk starts, and at eight stops from one end to
// the other, on either side, looking twelve ways, some of them a little down.
// A room is measured from its entry, looking eight ways. For each place:
//
//   calls    draw calls in the frame drawn on arriving, facing in
//   max      the most draw calls in any direction measured there
//   objects  every object in the scene
//   walked   the most objects a frame's drawing walks: shown, with every parent shown
//   meshes   the meshes among those, in the same frame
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
// The default is the stress cabin (`?stress`, src/world/samples.ts): 30 rooms,
// 300 widgets. `--budget` exits 1 when any place goes over BUDGET below, which is
// the check that keeps a big cabin cheap; it counts and doesn't time, and takes
// about a minute and a half. `--quick` measures the hall's start, three of its
// stops, the yard and every fifth room.
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const base = process.env.GAME_URL ?? 'http://127.0.0.1:8787';
const where = flag('--showroom') || flag('--library') ? 'library' : flag('--demo') ? 'demo' : 'stress';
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
  if (flag('--carry')) {
    await page.keyboard.press('b');
    await page.locator('.pieces button').first().click();
    await page.waitForFunction(() => window.__wc.state().hand);
  }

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

  // Check the actual scene at spawn, before turning or moving. The aiming
  // square hides the centre pixel, and a short hall may end before the fog.
  if (flag('--budget') && !args.some(a => /^https?:/.test(a))) {
    const readFog = () => page.evaluate(() => {
      const { fog, background } = window.__wc.scene();
      return [fog.color.getHexString(), background.getHexString(), fog.near, fog.far];
    });
    const indoor = ['0d0a08', '0d0a08', 7, 42];
    assert.deepEqual(await readFog(), indoor, 'Unexpected hall fog at spawn');

    const door = await page.evaluate(() => window.__wc.yard()?.door);
    if (door) {
      // Sample 5 cm either side of the outer sill and halfway through the door.
      // Both headings must ease away from the yard fog, even when backing out.
      const sample = async (offset, yaw) => {
        await page.evaluate(([x, z, yaw]) => window.__wc.stand(x, z, yaw, 0), [door.cx * 2 + offset, door.cz * 2 + 1, yaw]);
        await settle();
        const fog = await readFog();
        assert.equal(fog[0], fog[1], 'Fog and background disagree at the door');
        return fog;
      };
      const rgb = (hex) => hex.match(/../g).map((channel) => parseInt(channel, 16));
      for (const yaw of [-Math.PI / 2, Math.PI / 2]) {
        const outside = await sample(-0.05, yaw);
        const inside = await sample(0.05, yaw);
        const middle = await sample(1, yaw);
        const innerColour = rgb(inside[0]);
        assert.ok(rgb(outside[0]).every((c, i) => Math.abs(c - innerColour[i]) <= 2), 'Fog colour jumps at the sill');
        for (const i of [2, 3]) {
          assert.ok(Math.abs(outside[i] - inside[i]) < 0.2, 'Fog distance jumps at the sill');
          assert.ok(indoor[i] < middle[i] && middle[i] < inside[i], 'Missing fog transition inside the door');
        }
      }
      await page.evaluate(() => window.__wc.goto('hall'));
      await settle();
    }
  }

  const rooms = await page.evaluate(() => window.__wc.rooms());
  const hasYard = await page.evaluate(() => window.__wc.yard() !== null);
  const hall = await page.evaluate(() => window.__wc.hall());

  // Each place: where to stand first (by going there, or a spot), and the directions to look from it.
  const around = (n, pitched) => Array.from({ length: n }, (_, k) => ({ turn: (k * 2 * Math.PI) / n, pitch: pitched && k % 2 ? -0.2 : 0 }));
  const STOPS = 8;
  const stops = Array.from({ length: STOPS }, (_, i) => ({
    place: `hall ${i + 1}/${STOPS}`,
    at: { x: hall.x0 + ((i + 0.5) / STOPS) * (hall.x1 - hall.x0), z: hall.z0 + (hall.z1 - hall.z0) * (i % 2 ? 0.7 : 0.3), yaw: 0 },
    looks: around(12, true),
  })).filter((_, i) => !flag('--quick') || i % 3 === 1);
  const places = [
    { place: 'hall', go: 'hall', looks: around(12, true) },
    ...stops,
    ...(hasYard ? [{ place: 'outside', go: 'outside', looks: around(8) }] : []),
    ...rooms.filter((_, i) => !flag('--quick') || i % 5 === 0).map((r) => ({ place: r, go: r, looks: around(8) })),
  ];

  if (flag('--showroom')) {
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'bench', exact: true }).click();
    await page.keyboard.press('l');
    await page.waitForFunction(() => window.__wc.state().showroom === 'ready', null, { timeout: 60000 });
    const room = rooms[await page.evaluate(() => window.__wc.state().zone) - 1];
    places.splice(0, places.length, { place: room, go: room, looks: around(12, true) });
  }
  const rows = [];
  for (const spec of places) {
    const { place } = spec;
    if (spec.go) await page.evaluate((r) => window.__wc.goto(r), spec.go);
    else await page.evaluate(([x, z, yaw]) => window.__wc.stand(x, z, yaw, 0), [spec.at.x, spec.at.z, spec.at.yaw]);
    await page.waitForTimeout(timed ? 1500 : 300);
    await settle();
    const start = await page.evaluate(() => window.__wc.state().player);
    let calls = NaN;
    let max = 0;
    let worst = { objects: 0, walked: 0, meshes: 0 };
    for (const { turn, pitch } of spec.looks) {
      await page.evaluate(([x, z, yaw, p]) => window.__wc.stand(x, z, yaw, p), [start.x, start.z, start.yaw + turn, pitch]);
      await settle();
      const n = await page.evaluate(() => window.__frame);
      if (Number.isNaN(calls)) calls = n;
      max = Math.max(max, n);
      const stats = await page.evaluate(() => window.__wc.stats());
      if (stats.walked > worst.walked) worst = stats;
    }
    await page.evaluate(([x, z, yaw]) => window.__wc.stand(x, z, yaw, 0), [start.x, start.z, start.yaw]);
    await settle();
    // Turning slowly for 60 frames: every frame is drawn, and timed.
    const ms = !timed
      ? NaN
      : await page.evaluate(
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
    rows.push({ place, calls, max, ...worst, ms: Math.round(ms * 100) / 100 });
    if (flag('--budget') && (max > BUDGET.calls || worst.walked > BUDGET.walked)) {
      failed = true;
      console.error(
        `Over budget in ${place}: ${max} draw calls (budget ${BUDGET.calls}), ${worst.walked} objects walked (budget ${BUDGET.walked}).`,
      );
    }
  }
  const widgets = await page.evaluate(() => window.__wc.widgets().length);
  console.table(rows);
  const worst = (k) => Math.max(...rows.map((r) => r[k]));
  const median = (k) => [...rows.map((r) => r[k])].sort((a, b) => a - b)[Math.floor(rows.length / 2)];
  console.log(
    `${rooms.length} rooms, ${widgets} widgets. Worst: ${worst('max')} draw calls, ${worst('walked')} objects walked, ${worst('ms')} ms. Median: ${median('max')} draw calls, ${median('ms')} ms.`,
  );
  if (flag('--budget'))
    console.log(
      failed ? 'Over budget.' : `Within budget: at most ${BUDGET.calls} draw calls and ${BUDGET.walked} objects walked from anywhere.`,
    );
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
