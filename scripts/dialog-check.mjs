// Run against pnpm build && pnpm start. Uses the disposable demo and library.
import { kinds, catalogue } from '../shared/kinds.mjs';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const key = (k) => page.keyboard.press(k);
  const modal = page.locator('dialog[open]');
  const inside = async () => assert(await modal.evaluate((d) => d.contains(document.activeElement)));
  const opener = page.locator('.hud button').last();
  await page.goto('http://127.0.0.1:8787/?demo&pixels=chunky&steady');
  await page.waitForFunction(() => window.__wc?.widgets().length);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await opener.focus();
  await key('q');
  const held = () => page.waitForFunction(() => document.pointerLockElement && window.__wc.state().locked);
  await held();
  for (const shortcut of ['e', 'm', 'b', 'v']) {
    for (const via of ['Escape', shortcut, 'outside', 'button']) {
      if (shortcut === 'e') await page.evaluate(() => window.__wc.open('thing-0'));
      else await key(shortcut);
      await modal.waitFor();
      await page.waitForFunction(() => !document.pointerLockElement);
      await inside();
      // A note opens on the dialog, not in its editor, so E closes it again straight away.
      assert(
        await (shortcut === 'e' ? modal : modal.locator({ m: '.destinations button', b: 'input', v: 'input' }[shortcut]).first()).evaluate(
          (el) => el === document.activeElement,
        ),
      );
      if ((via === shortcut && shortcut !== 'e') || via === 'Escape') await modal.locator('.close').focus();
      if (via === 'Escape') {
        await opener.evaluate((el) => el.focus());
        await inside();
        await key('Shift+Tab');
        if (shortcut === 'e') assert(await modal.locator('.arrange-toggle').evaluate((el) => el === document.activeElement));
        await inside();
        await key('Tab');
        await inside();
        assert(await modal.locator('.close').evaluate((el) => el === document.activeElement));
        if (shortcut === 'e') {
          const field = modal.locator('textarea');
          assert.equal(await field.count(), 0);
          await modal.locator('.edit-start').click();
          assert.equal(await modal.locator('.markdown').count(), 0);
          await key('Home');
          await page.keyboard.type('embgfq');
          assert(!(await page.evaluate(() => document.pointerLockElement || document.fullscreenElement || window.__wc.state().hand)));
          await inside();
          assert((await field.inputValue()).startsWith('embgfq'));
          await key('Escape');
          await modal.locator('.edit-start').click();
          assert((await field.inputValue()).startsWith('embgfq'));
          await modal.locator('.cancel-edit').click();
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
  // Simulate the browser unlocking just before delivering the same Escape.
  await page.evaluate(() => {
    document.addEventListener('pointerlockchange', (release) => {
      for (const type of ['keydown', 'keyup']) {
        // Model one gesture even when the software renderer stalls delivery.
        const key = new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true });
        Object.defineProperty(key, 'timeStamp', {value: release.timeStamp + 1});
        document.dispatchEvent(key);
      }
    }, { once: true });
    document.exitPointerLock();
  });
  await page.waitForFunction(() => !document.pointerLockElement && !window.__wc.state().locked);
  await key('q');
  await held();
  await key('Escape');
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
  const focused = (selector) => page.locator(selector + ':focus').waitFor();
  const closed = () => modal.waitFor({ state: 'detached' });
  await key('m');
  await focused('.destinations button');
  const start = await page.evaluate(() => window.__wc.state().player);
  await key('Tab');
  await key('Enter');
  await closed();
  assert.notDeepEqual(await page.evaluate(() => window.__wc.state().player), start);
  await key('b');
  assert.equal(await modal.locator('.picker .pieces button').count(),catalogue.length);
  await focused('.picker input');
  await page.keyboard.type('embgfq');
  assert.equal(await modal.locator('input').inputValue(), 'embgfq');
  await modal.locator('input').fill('');
  await key('ArrowDown');
  await key('ArrowRight');
  await focused('.pieces button:nth-child(2)');
  await key('ArrowLeft');
  await key('ArrowDown');
  await key('ArrowUp');
  assert.match(await page.locator('.pieces button:focus').innerText(), /^sign/i);
  await key('ArrowUp');
  await focused('.picker input');
  await page.keyboard.type('bench');
  await key('ArrowDown');
  await key('Enter');
  await closed();
  assert.equal(await page.evaluate(() => window.__wc.state().hand.kind), 'bench');
  await key('Escape');
  assert.equal(await page.evaluate(() => window.__wc.state().hand), null);
  console.log('Keyboard travel, filter, arrows and carry passed');

  await page.goto('http://127.0.0.1:8787/?library&pixels=chunky&steady');
  await page.waitForFunction(() => window.__wc?.widgets().length);
  const centred = async (kind) => {
    const box = await modal.boundingBox();
    assert(Math.abs(box.y * 2 + box.height - page.viewportSize().height) <= 2, kind + ' is centred');
  };
  for (const [i, kind] of Object.keys(kinds).entries()) {
    // The sample has three things in the hall and yard before one per kind.
    assert(await page.evaluate((id) => window.__wc.open(id), 'thing-' + (i + 3)), kind);
    await modal.waitFor();
    await inside();
    await centred(kind);
    assert(await modal.locator('.panel-body').evaluate((el) => el.scrollWidth <= el.clientWidth), kind);
    assert.equal(await modal.locator('details.arrange-menu:not([open])').count(), 1, kind);
    if (['words', 'question'].includes(kinds[kind].shape)) assert.equal(await modal.locator('textarea').count(), 0);
    if (kind === 'clock' || ['pictures', 'series', 'words', 'pages', 'feed'].includes(kinds[kind].shape))
      assert(await modal.evaluate((el) => el === document.activeElement), kind);
    if (['list','timeline','month','calendar','upcoming'].includes(kind)) assert.equal(await modal.locator('input[type=checkbox]').count(), 0);
    if (kind === 'checklist') {
      await focused('.item input');
      await key('Space');
      await modal.locator('.item:first-child input:checked').waitFor();
      await key('Tab');
      await focused('.item:nth-child(2) input');
    }
    if (kind === 'quiz') {
      await focused('.card summary');
      await key('Tab');
      await key('Enter');
      await modal.locator('[aria-pressed=true]').waitFor();
    }
    if (['note', 'list', 'book', 'journal', 'choice'].includes(kind)) {
      const field = modal.locator('textarea');
      if (['note', 'choice'].includes(kind)) await modal.locator('.edit-start').click();
      await field.fill('keyboard draft');
      await key(kind === 'book' ? 'Meta+Enter' : 'Control+Enter');
      await modal
        .locator(kind === 'list' ? '.item span' : '.markdown')
        .filter({ hasText: 'keyboard draft' })
        .first()
        .waitFor();
      await centred(kind);
    }
    await key('Escape');
    await closed();
  }
  console.log(Object.keys(kinds).length, 'library kinds, focus, layout, tick, answer and submission passed');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
