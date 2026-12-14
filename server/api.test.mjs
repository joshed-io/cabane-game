import { afterEach, describe, expect, it } from 'vitest';
import { createApi } from './api.mjs';
import { openSqlite } from './sqlite.mjs';
import { createStore } from './store.mjs';

/** What the browser sends for a password: a key it derived, 32 bytes in base64url. */
const PASS = 'p'.repeat(43);
const opened = [];
afterEach(() => {
  while (opened.length) opened.pop().close();
});

async function setup(options = {}) {
  const db = options.db ?? (await openSqlite(':memory:'));
  opened.push(db);
  const logs = [];
  const api = createApi({ store: createStore(db), log: (m) => logs.push(m), ...options });
  const ask = (path, init = {}, address = '10.0.0.1') => {
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
    return api(new Request(`https://game.example${path}`, { ...init, headers }), { address });
  };
  const send = (method, path, body, cookie, extra = {}) =>
    ask(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(cookie ? { cookie } : {}), ...extra },
    });
  /** Sign up, and return the cookie to send back. */
  const signUp = async (email = 'sam@example.com', address = '10.0.0.1') => {
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email, password: PASS }) }, address);
    expect(res.status).toBe(201);
    return res.headers.get('set-cookie').split(';')[0];
  };
  return { db, logs, ask, send, signUp };
}
describe('accounts', () => {
  it('signs up into a session cookie that is HttpOnly, Secure and SameSite=Strict', async () => {
    const { ask } = await setup();
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: ' Sam@Example.com ', password: PASS }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ user: { email: 'sam@example.com' } });
    const cookie = res.headers.get('set-cookie');
    expect(cookie).toMatch(/^__Host-session=[A-Za-z0-9_-]{43}; /);
    for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict']) expect(cookie).toContain(part);
    const me = await ask('/api/me', { headers: { cookie: cookie.split(';')[0] } });
    expect(await me.json()).toEqual({ user: { email: 'sam@example.com' } });
  });

  it('keeps no password and no session secret as sent', async () => {
    const { db, signUp } = await setup();
    const cookie = await signUp();
    const user = await db.first('SELECT password FROM users');
    expect(user.password).toMatch(/^pbkdf2-sha256\$5000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(user.password).not.toContain(PASS);
    const session = await db.first('SELECT id FROM sessions');
    expect(cookie).not.toContain(session.id);
  });

  it('accepts only a derived key as the password, never a password as typed', async () => {
    const { ask } = await setup();
    const res = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: 'hunter2' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_password');
  });

  it('refuses an email already taken', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const again = await ask('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'SAM@example.com', password: PASS }) });
    expect(again.status).toBe(409);
  });

  it('signs in with the right password, and answers a wrong one and an unknown email alike', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const ok = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: PASS }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toContain('HttpOnly');
    const wrong = await ask('/api/signin', {
      method: 'POST',
      body: JSON.stringify({ email: 'sam@example.com', password: 'q'.repeat(43) }),
    });
    const nobody = await ask('/api/signin', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com', password: PASS }) });
    expect([wrong.status, nobody.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await nobody.json());
    expect(wrong.headers.get('set-cookie')).toBeNull();
  });

  it('signs out: the session stops working and the cookie is cleared', async () => {
    const { ask, send, signUp } = await setup();
    const cookie = await signUp();
    const out = await send('POST', '/api/signout', {}, cookie);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await (await ask('/api/me', { headers: { cookie } })).json()).toEqual({ user: null });
    expect((await ask('/api/worlds', { headers: { cookie } })).status).toBe(401);
  });

  it('ends a session after 30 days', async () => {
    let t = Date.UTC(2026, 11, 10);
    const { ask, signUp } = await setup({ now: () => t });
    const cookie = await signUp();
    t += 31 * 86_400_000;
    expect(await (await ask('/api/me', { headers: { cookie } })).json()).toEqual({ user: null });
  });

  it('limits sign-in attempts per email, and sign-ups per address', async () => {
    const { ask, signUp } = await setup();
    await signUp();
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      // From a new address each time: the email's own count is what stops it.
      const res = await ask(
        '/api/signin',
        { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: 'q'.repeat(43) }) },
        `10.1.0.${i}`,
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    const blocked = await ask(
      '/api/signin',
      { method: 'POST', body: JSON.stringify({ email: 'sam@example.com', password: PASS }) },
      '10.2.0.1',
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('900');

    for (let i = 0; i < 5; i++) await signUp(`p${i}@example.com`, '10.9.9.9');
    const sixth = await ask(
      '/api/signup',
      { method: 'POST', body: JSON.stringify({ email: 'p9@example.com', password: PASS }) },
      '10.9.9.9',
    );
    expect(sixth.status).toBe(429);
  });

  it('refuses a write from another site, or one that is not JSON', async () => {
    const { ask, send, signUp } = await setup();
    const cookie = await signUp();
    expect((await send('POST', '/api/signout', {}, cookie, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send('POST', '/api/signout', {}, cookie, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    const form = await ask('/api/signout', {
      method: 'POST',
      body: 'a=b',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(form.status).toBe(403);
    expect((await send('POST', '/api/signout', {}, cookie, { origin: 'https://game.example' })).status).toBe(200);
  });
});
