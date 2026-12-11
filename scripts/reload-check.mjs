// Checks the part of the game a demo can't: a real Cabane, read through the
// game's own server, with a level that changes while the game is running.
//
// It starts a stand-in Cabane (a few operations over a folder of files it
// makes in a temp dir), starts the game's server pointed at it with a fresh
// database, signs up, makes a game, walks in with a headless browser, then
// edits the level on disk and waits for the running game to redraw. It also
// checks that an image reaches a wall through `files.download`, that leaving
// and continuing puts the player back where they stood, that the browser
// holds no token, and that the address (src/address.ts) brings a reload, Back
// and Forward, and a link back to the same place.
//
//   pnpm build && node scripts/reload-check.mjs
//
// Needs Playwright (`PLAYWRIGHT_MODULE` names its entry when it isn't a dependency).
import { spawn } from 'node:child_process';
import { createHash, pbkdf2Sync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const WS = '11111111-2222-4333-8444-555555555555';
const CABANE_PORT = 9911;
const GAME_PORT = 8799;
const root = mkdtempSync(join(tmpdir(), 'cabane-standin-'));
const put = (path, content) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
};

const level = (extra = {}) => ({
  version: 2,
  name: 'Stand-in cabin',
  hall: [{ type: 'board', title: 'Pinned', pins: ['one', { kind: 'photo', image: '/art/sun.svg', text: 'Sun' }] }],
  rooms: [{ file: '/rooms/den/game.json', name: 'Den' }, { id: 'wall', name: 'Wall', widgets: [{ type: 'painting', image: '/art/sun.svg', title: 'Sun', size: 'large' }] }],
  ...extra,
});
put('/game/world.json', level());
put('/rooms/den/ABOUT.md', '# Den');
put('/art/sun.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#f2b06a"/><circle cx="200" cy="150" r="80" fill="#d8402e"/></svg>');

const mime = (p) => (p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.json') ? 'application/json' : 'text/markdown');
const seen = { reads: 0, downloads: 0, blobs: 0, ops: new Set() };

/** The few operations the game calls, answered from the folder. */
function run({ op, args = {} }) {
  const path = String(args.path ?? '');
  const disk = join(root, path);
  const notFound = { ok: false, error: { kind: 'not_found', code: 'not_found', message: `no file at ${path}` } };
  seen.ops.add(op);
  switch (op) {
    case 'files.read': {
      seen.reads++;
      if (!existsSync(disk) || !statSync(disk).isFile()) return notFound;
      const content = readFileSync(disk, 'utf8');
      // Like Cabane: the hash is of the whole file, however little of it was asked for.
      return { ok: true, result: { path, sha256: createHash('sha256').update(content).digest('hex'), content: content.slice(0, args.maxBytes ?? 16384), more: null } };
    }
    case 'files.list': {
      const names = existsSync(disk) && statSync(disk).isDirectory() ? readdirSync(disk).filter((n) => statSync(join(disk, n)).isFile()) : [];
      const files = names.map((name) => ({ name, path: `${path}/${name}`, mime: mime(name), size: 1, updatedAt: '2026-01-01T00:00:00.000Z' })).filter((f) => f.mime.startsWith(args.mime ?? ''));
      return { ok: true, result: { path, folders: [], files } };
    }
    case 'files.download':
      seen.downloads++;
      if (!existsSync(disk)) return notFound;
      return { ok: true, result: { path, mime: mime(path), size: statSync(disk).size, sha256: 'x', downloadUrl: `http://127.0.0.1:${CABANE_PORT}/blob${path}`, expiresAt: '' } };
    case 'asks.list':
      return { ok: true, result: { asks: [] } };
    default:
      return { ok: false, error: { kind: 'unknown_op', code: 'unknown_op', message: op } };
  }
}

const cabane = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const send = (status, value, type = 'application/json') => res.writeHead(status, { 'Content-Type': type }).end(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
  if (req.url.startsWith('/blob/')) {
    seen.blobs++;
    // A signed address takes no token: one arriving here would mean the game's server leaked it.
    if (req.headers.authorization) return send(400, { error: 'a token was sent to storage' });
    const path = decodeURIComponent(req.url.slice(5));
    return send(200, readFileSync(join(root, path)), mime(path));
  }
  if (req.url === '/api/mcp') {
    return send(200, { jsonrpc: '2.0', id: 1, result: { structuredContent: { user: { name: 'Test' }, workspaces: [{ id: WS, name: 'Stand-in', slug: 'standin', url: 'http://cabane.example/standin' }] } } });
  }
  if (req.url === `/api/workspaces/${WS}/ops/query`) {
    const asked = JSON.parse(body);
    return send(200, asked.ops ? { ok: true, results: asked.ops.map(run) } : run(asked));
  }
  send(404, { error: 'not_found' });
}).listen(CABANE_PORT, '127.0.0.1');

const game = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, CABANE_URL: `http://127.0.0.1:${CABANE_PORT}`, DATA_DIR: mkdtempSync(join(tmpdir(), 'cabane-game-data-')), PORT: String(GAME_PORT), HOST: '127.0.0.1', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
  stdio: ['ignore', 'inherit', 'inherit'],
});

const problems = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};
let browser;
try {
  await new Promise((r) => setTimeout(r, 1200));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_MCP_EXECUTABLE_PATH || undefined,
    args: ['--no-proxy-server', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  const images = [];
  page.on('response', (r) => r.url().includes('/image?path=') && images.push(r.status()));
  const wc = (fn, ...args) => page.evaluate(([f, a]) => window.__wc[f](...a), [fn, args]);

  // An account and a game, made through the server as the start screen would.
  const base = `http://127.0.0.1:${GAME_PORT}`;
  await page.goto(base);
  // The key the browser would derive from this password (src/account/password.ts), so the sign-in form works later.
  const EMAIL = 'check@example.com';
  const PASSWORD = 'a password for the check';
  const derived = pbkdf2Sync(PASSWORD, `walkable-cabane/v1/${EMAIL}`, 600_000, 32, 'sha256').toString('base64url');
  const signup = await page.request.post(`${base}/api/signup`, { data: { email: EMAIL, password: derived }, headers: { origin: base } });
  check(signup.status() === 201, `signs up (${signup.status()})`);
  const made = await page.request.post(`${base}/api/games`, { data: { name: 'Stand-in', workspaceId: WS, levelPath: '/game/world.json', token: 'standin' }, headers: { origin: base } });
  const gameId = (await made.json()).game?.id;
  check(made.status() === 201 && gameId, `makes a game (${made.status()})`);

  await page.goto(`${base}/?game=${gameId}&pixels=retro`);
  await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
  check(JSON.stringify(await wc('rooms')) === '["wall"]', 'walks into the rooms the level writes, read through the game server');

  // Stand in the room with the painting, so its image is fetched.
  await wc('goto', 'wall');
  await page.waitForTimeout(4000);
  check(images.length > 0 && images.every((s) => s === 200), `an image reaches the wall through files.download (${images.join(', ') || 'no request'})`);
  check(seen.downloads > 0 && seen.blobs > 0, 'the server asked Cabane for a signed address and fetched it without the token');
  const before = (await wc('state')).player;

  // The level's keeper edits it: a new room, and a new pin.
  const readsBefore = seen.reads;
  const edited = level();
  edited.rooms.push({ id: 'added', name: 'Added', kind: 'gallery', widgets: [{ type: 'note', text: 'new' }] });
  edited.hall[0].pins.push({ kind: 'todo', text: 'added while playing', urgent: true });
  put('/game/world.json', edited);
  const t0 = Date.now();
  const arrived = await page.waitForFunction(() => window.__wc.rooms().includes('added'), null, { timeout: 40_000 }).then(() => true, () => false);
  check(arrived, `an edit to the level reaches the running game (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  check(await page.locator('.toast').count() > 0, 'the game says the cabin was rearranged');
  const after = (await wc('state')).player;
  check((await wc('state')).zone === 1 || Math.hypot(after.x - before.x, after.z - before.z) < 0.01, 'the player is still standing in the same room');

  // A room file the level names, appearing where there was none, is seen too.
  put('/rooms/den/game.json', { style: 'stone', widgets: [{ type: 'gauge', id: 'g', label: 'Heat', value: 3, max: 10 }] });
  const gauge = await page.waitForFunction(() => window.__wc.widgets().includes('den/g'), null, { timeout: 40_000 }).then(() => true, () => false);
  check(gauge, 'a room file that appears is picked up');
  const asked = [...seen.ops].sort().join(', ');
  check(!seen.ops.has('rooms.list') && !seen.ops.has('conversations.list'), `the game read no list of rooms or conversations (it asked for ${asked})`);
  console.log(`(${seen.reads - readsBefore} file reads since the first edit)`);

  // Leave and come back: the player is where they stood, facing the same way.
  await wc('goto', 'wall');
  await page.waitForTimeout(500);
  const stood = (await wc('state')).player;
  await page.getByRole('button', { name: 'Leave' }).click();
  await page.getByRole('button', { name: 'Continue' }).waitFor({ timeout: 20_000 });
  const saved = await (await page.request.get(`${base}/api/games/${gameId}/state`)).json();
  check(saved.state?.room === 'wall', `leaving saves the room the player was in (${saved.state?.room})`);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
  await page.waitForTimeout(500);
  const back = (await wc('state')).player;
  check(Math.hypot(back.x - stood.x, back.z - stood.z) < 0.05 && Math.abs(back.yaw - stood.yaw) < 0.05, 'Continue puts the player back where they stood, facing the same way');

  // The address: one place at a time, and a reload, Back and Forward come back to it.
  const query = () => new URL(page.url()).search;
  const inGame = () => page.waitForFunction(() => window.__wc && JSON.stringify(window.__wc.rooms()).includes('wall'), null, { timeout: 60_000 }).then(() => true, () => false);
  const onStart = (name = 'Continue') => page.getByRole('button', { name }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  check(query() === `?pixels=retro&game=${gameId}`, `Continue writes the game, and only the game (${query()})`);
  await page.reload();
  check(await inGame(), 'a reload inside the game lands in the game');
  await page.goBack();
  check((await onStart()) && query() === '?pixels=retro', `Back from the game is the start screen, with a clean address (${query()})`);
  await page.goForward();
  check(await inGame(), 'Forward walks into the game again');
  await page.goto(`${base}/?library=&game=${gameId}`);
  check((await inGame()) && query() === `?game=${gameId}`, `the address Josh reloaded on opens his game, not the library (${query()})`);
  await page.getByRole('button', { name: 'Leave' }).click();
  check((await onStart()) && query() === '', `Leave clears the address (${query() || 'empty'})`);
  await page.getByRole('button', { name: 'Open the widget library' }).click();
  await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
  check(query() === '?library', `the library has its address (${query()})`);
  await page.reload();
  await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
  check(!JSON.stringify(await wc('rooms')).includes('wall') && query() === '?library', 'a reload in the library stays in the library');
  await page.getByRole('button', { name: 'Leave' }).click();
  check((await onStart()) && query() === '', `leaving the library clears the address (${query() || 'empty'})`);
  await page.getByRole('button', { name: 'Settings' }).click();
  check(query() === `?settings=${gameId}`, `a game's settings have an address (${query()})`);
  await page.reload();
  check(await page.getByText('Replace the token').waitFor({ timeout: 20_000 }).then(() => true, () => false), "a reload keeps the game's settings open");
  await page.goto(`${base}/?game=not-a-game-of-mine`);
  check(await page.getByText("isn't in the account you're signed in with").waitFor({ timeout: 20_000 }).then(() => true, () => false), 'an unknown game is refused in words');
  check(!(await page.evaluate(() => !!window.__wc)), 'and nothing else is opened in its place');
  // Signed out, a game link asks for sign-in, then opens the game.
  await page.context().clearCookies();
  await page.goto(`${base}/?game=${gameId}`);
  check(await page.getByText('This link is to a game. Sign in').waitFor({ timeout: 20_000 }).then(() => true, () => false), 'signed out, a game link asks to sign in');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  check(await inGame(), 'and signing in opens the game');
  await page.getByRole('button', { name: 'Leave' }).click();
  await onStart();
  // The start screen reads the games itself: on a reload, and after signing in there.
  await page.reload();
  check(await onStart(), 'a reload on the start screen lists the games');
  await page.context().clearCookies();
  await page.goto(base);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  check(await onStart(), 'signing in on the start screen lists the games');

  // A game whose level isn't there, made from the start screen: said before saving, saved anyway, and said again in the cabin.
  await page.getByRole('button', { name: 'New game' }).click();
  check(query() === '?new', `the new-game form has an address (${query()})`);
  await page.getByLabel('Personal access token').fill('standin');
  await page.getByRole('button', { name: 'Find its workspaces' }).click();
  await page.getByLabel('Name').last().fill('Nowhere');
  await page.getByLabel('Level file, in the workspace').last().fill('/nowhere/world.json');
  await page.getByRole('button', { name: 'Create the game' }).click();
  const warned = await page.getByText('There is no file at /nowhere/world.json in Stand-in').waitFor({ timeout: 20_000 }).then(() => true, () => false);
  check(warned, 'making a game with no level at its path says so before saving');
  await page.getByRole('button', { name: 'Create it anyway' }).click();
  const listed = await page.getByRole('heading', { name: 'Nowhere' }).waitFor({ timeout: 20_000 }).then(() => true, () => false);
  check(listed, 'the game is saved anyway');
  const card = page.locator('.game-card').filter({ has: page.getByRole('heading', { name: 'Nowhere' }) });
  await card.getByRole('button', { name: 'Settings' }).click();
  check(await card.getByText('There is no file at /nowhere/world.json').waitFor({ timeout: 20_000 }).then(() => true, () => false), 'its Settings say the level file isn’t there');
  await card.getByRole('button', { name: 'Walk in' }).click();
  await page.waitForFunction(() => window.__wc, null, { timeout: 60_000 });
  const notice = await page.locator('.level-notice').innerText({ timeout: 20_000 }).catch(() => '');
  check(notice.includes('No level here') && notice.includes('/nowhere/world.json') && notice.includes('Settings on the start screen'), `the cabin says there is no level, the path it tried and where to change it (${notice.replace(/\s+/g, ' ').slice(0, 90)})`);
  await page.getByRole('button', { name: 'Leave' }).click();

  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
  check(!kept.includes('standin') && !kept.includes('session='), 'the browser holds no token, and its script can’t read the session');
} catch (e) {
  problems.push(`the check itself failed: ${e.message}`);
} finally {
  await browser?.close();
  game.kill();
  cabane.close();
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(` - ${p}`);
  process.exit(1);
}
console.log('\nno problems');
process.exit(0);
