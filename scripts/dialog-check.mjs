// Run against pnpm build && pnpm start. Uses only the disposable demo.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const key = (k) => page.keyboard.press(k);
  const modal = page.locator('dialog[open]');
  const inside = async () => assert(await modal.evaluate((d) => d.contains(document.activeElement)));
  const opener = page.locator('.hud button').last();
  await page.goto('http://127.0.0.1:8787/?demo&pixels=retro&steady');
  await page.waitForFunction(() => window.__wc?.widgets().length);
  await opener.focus();
  await key('q');
  const held = () => page.waitForFunction(() => document.pointerLockElement && window.__wc.state().locked);
  await held();
  for (const shortcut of ['e', 'm', 'b']) {
    for (const via of ['Escape', shortcut, 'outside', 'button']) {
      if (shortcut === 'e') await page.evaluate(() => window.__wc.open('thing-0'));
      else await key(shortcut);
      await modal.waitFor();
      await page.waitForFunction(() => !document.pointerLockElement);
      await inside();
      if (via === 'Escape') {
        await opener.evaluate((el) => el.focus());
        await inside();
        await key('Shift+Tab');
        await inside();
        await key('Tab');
        await inside();
        assert(await modal.locator('.close').evaluate((el) => el === document.activeElement));
        if (shortcut === 'e') {
          const field = modal.locator('textarea');
          await field.focus();
          await key('e');
          await inside();
          assert((await field.inputValue()).startsWith('e'));
        }
      }
      if (via === 'outside') await page.mouse.click(5, 5);
      else if (via === 'button') await modal.locator('.close').click();
      else await key(via);
      await modal.waitFor({ state: 'detached' });
      await held();
      assert(await opener.evaluate((el) => el === document.activeElement), shortcut + ' / ' + via);
      console.log(shortcut, via, 'focus and pointer restored');
    }
  }
  await key('q');
  await page.waitForFunction(() => !document.pointerLockElement);
  await key('f');
  await page.waitForFunction(() => document.fullscreenElement);
  await key('m');
  await modal.waitFor();
  await key('Escape');
  await modal.waitFor({ state: 'detached' });
  console.log(
    'After automated Escape:',
    await page.evaluate(() => ({ fullscreen: !!document.fullscreenElement, keyboardAPI: !!navigator.keyboard?.lock })),
  );
  if (await page.evaluate(() => !!document.fullscreenElement)) await key('f');
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
