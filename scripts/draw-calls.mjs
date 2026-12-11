// Counts what one frame asks of the graphics card, room by room: draw calls, which is the
// CPU's share of drawing and the same in every picture mode. Run it against a running game:
//
//   pnpm build && pnpm start &
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/draw-calls.mjs [url]
//
// The default address is the widget library, which holds one of every widget. Without a
// graphics card it says nothing about speed; the counts are exact all the same.
const url = process.argv[2] ?? 'http://127.0.0.1:8787/?library&pixels=retro&steady';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.addInitScript(() => {
  window.__calls = 0;
  window.__frame = 0;
  const proto = window.WebGL2RenderingContext.prototype;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const draw = proto[name];
    proto[name] = function (...args) {
      window.__calls++;
      return draw.apply(this, args);
    };
  }
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      const before = window.__calls;
      cb(t);
      if (window.__calls > before) window.__frame = window.__calls - before;
    });
});
await page.goto(url);
await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
await page.waitForTimeout(6000);
const rows = [];
for (const room of ['hall', ...(await page.evaluate(() => window.__wc.rooms()))]) {
  await page.evaluate((r) => window.__wc.goto(r), room);
  await page.waitForTimeout(2500);
  rows.push({ room, drawCalls: await page.evaluate(() => window.__frame) });
}
rows.push({ room: '(widgets in the level)', drawCalls: await page.evaluate(() => window.__wc.widgets().length) });
console.table(rows);
await browser.close();
