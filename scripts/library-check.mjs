import { kinds } from '../shared/kinds.mjs';
import { localGame } from './local-game.mjs';
import assert from 'node:assert/strict';

await localGame(async (browser, origin) => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Observe actual lettering on the canvas attached to each mesh, not the input title.
  await page.addInitScript(() => {
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      const m = this.getTransform();
      const p = m.transformPoint({ x, y });
      if (p.x >= 0 && p.y >= 0 && p.x < this.canvas.width && p.y < this.canvas.height) (this.canvas.words ??= []).push(text);
      return paint.call(this, text, x, y, ...rest);
    };
  });
  await page.goto(origin + '/?library&pixels=retro&steady');
  await page.waitForFunction(() => window.__wc?.scene());
  const ids = Object.keys(kinds).flatMap((kind, i) =>
    kinds[kind].shape || ['clock', 'timer'].includes(kind) ? [kind + '-empty', 'thing-' + (i + 3), kind + '-full'] : [],
  );
  const result = await page.evaluate((ids) => {
    const failed = [];
    let pixels = 0;
    for (const id of ids) {
      // A sign, poster or chalkboard with words shows the words, not its title.
      const w = window.__wc.writing(id);
      const worded = ['sign', 'poster', 'chalkboard'].includes(w?.kind) && w.text?.trim();
      const label = worded ? w.text.trim().split(/\r?\n/)[0].replace(/^[#*+-]+\s*/, '').split(/\s+/).slice(0, 3).join(' ') : w?.title;
      let ok = false;
      window.__wc.scene().traverse((node) => {
        if (node.userData.widgetId !== id) return;
        node.traverse((mesh) => {
          const canvas = mesh.material?.map?.image;
          if (!canvas?.words) return;
          pixels += canvas.width * canvas.height;
          const words = ' ' + canvas.words.join(' ') + ' ';
          if (!words.includes(' ' + label + ' ')) return;
          const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          let lo = 255,
            hi = 0;
          for (let i = 0; i < data.length; i += 4) {
            lo = Math.min(lo, data[i]);
            hi = Math.max(hi, data[i]);
          }
          if (hi - lo > 45) ok = true;
        });
      });
      if (!ok) failed.push([id, label]);
    }
    return { failed, pixels };
  }, ids);
  console.log(ids.length, 'faces checked,', result.pixels, 'lettered texture pixels in Retro');
  assert.deepEqual(errors, []);
  assert.deepEqual(result.failed, []);
});
