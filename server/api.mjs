import { worldRoute } from './world/routes.mjs';
import { starter } from './world/store.mjs';
import { DERIVED_KEY, NOBODY, hashPassword, randomId, sha256, verifyPassword } from './crypto.mjs';
const EMAIL = /^[^\s@]+@[^\s@]+$/;
const PIXELS = new Set(['chunky', 'retro', 'sharp', 'smooth']);
const MAX_BODY = 256 * 1024;
const MAX_SMALL_BODY = 8 * 1024;
const DAY = 86_400_000;
const SESSION_MS = 30 * DAY;
/** Attempts allowed per window, counted in the store so they hold across Worker instances. */
const LIMITS = {
  signinByAddress: { max: 20, ms: 15 * 60_000 },
  signinByEmail: { max: 10, ms: 15 * 60_000 },
  signupByAddress: { max: 5, ms: 60 * 60_000 },
};
function fail(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function json(status, body, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

/** The request's body as text, refused once it passes `max`. */
async function readBody(request, max = MAX_BODY) {
  if (Number(request.headers.get('content-length') ?? 0) > max) throw fail(413, 'body_too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw fail(413, 'body_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(request, max = MAX_SMALL_BODY) {
  const text = await readBody(request, max);
  try {
    const value = JSON.parse(text || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    /* refused below */
  }
  throw fail(400, 'invalid_json');
}

function cookieValue(request, name) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A saved state as the game sends it, kept to the fields it has, each checked. */
function cleanState(body) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5 ? Math.round(v * 1000) / 1000 : 0);
  const room = text(body.room, 200);
  if (!room) throw fail(400, 'invalid_state');
  const roomName = text(body.roomName, 120);
  const state = {
    v: 1,
    room,
    ...(roomName ? { roomName } : {}),
    x: num(body.x),
    z: num(body.z),
    yaw: num(body.yaw),
    pitch: num(body.pitch),
  };
  if (PIXELS.has(body.pixels)) state.pixels = body.pixels;
  return state;
}

export function createApi({ files, store, send, secureCookies = true, log = console.error, now = Date.now } = {}) {
  const COOKIE = secureCookies ? '__Host-session' : 'session';
  async function limit(name, who) {
    const { max, ms } = LIMITS[name];
    const count = await store.attempt(`${name}:${who}`, ms, now());
    if (count > max) throw fail(429, 'too_many_attempts', { retryAfter: Math.ceil(ms / 1000) });
  }

  function sessionCookie(value, maxAgeSeconds) {
    return [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`, secureCookies ? 'Secure' : '']
      .filter(Boolean)
      .join('; ');
  }

  async function startSession(userId) {
    const secret = randomId(32);
    const t = now();
    await store.createSession({ id: await sha256(secret), userId, now: t, expiresAt: t + SESSION_MS });
    return sessionCookie(secret, SESSION_MS / 1000);
  }

  /** The signed-in user, or null. A session past half its life is extended. */
  async function signedIn(request) {
    const secret = cookieValue(request, COOKIE);
    if (!secret || secret.length > 100) return null;
    const id = await sha256(secret);
    const t = now();
    const user = await store.sessionUser(id, t);
    if (!user) return null;
    if (user.expiresAt - t < SESSION_MS / 2) await store.extendSession(id, t + SESSION_MS);
    return { id: user.id, email: user.email, session: id };
  }

  /**
   * A write that isn't JSON, or that comes from another site, is refused. With
   * a SameSite=Strict cookie this is belt and braces against a forged request.
   */
  function sameSiteWrite(request, url) {
    if (request.method === 'GET' || request.method === 'HEAD') return true;
    if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return false;
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return false;
    const origin = request.headers.get('origin');
    if (origin) {
      try {
        if (new URL(origin).host !== (request.headers.get('host') ?? url.host)) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  async function credentials(request) {
    const body = await readJson(request);
    const email = text(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!EMAIL.test(email)) throw fail(400, 'invalid_email');
    if (!DERIVED_KEY.test(password)) throw fail(400, 'invalid_password');
    return { email, password };
  }

  async function route(request, url, address, waitUntil) {
    const method = request.method;

    if (!store) return json(503, { error: 'accounts_unavailable' });
    if (url.pathname === '/mcp' || /^\/api\/worlds(?:\/|$)/.test(url.pathname)) {
      return worldRoute(request, url, store.db, { files, send, waitUntil, cleanState, signedIn, json, readJson, readBody, now: now() });
    }
    if (!sameSiteWrite(request, url)) return json(403, { error: 'cross_site_refused' });

    if (method === 'POST' && url.pathname === '/api/signup') {
      await limit('signupByAddress', address);
      const { email, password } = await credentials(request);
      const id = randomId();
      if (
        !(await store.createUser({ id, email, password: await hashPassword(password), now: now() }, starter(id, 'My world', now()).batch))
      )
        return json(409, { error: 'email_taken' });
      return json(201, { user: { email } }, { 'Set-Cookie': await startSession(id) });
    }

    if (method === 'POST' && url.pathname === '/api/signin') {
      await limit('signinByAddress', address);
      const { email, password } = await credentials(request);
      await limit('signinByEmail', await sha256(email));
      const user = await store.userByEmail(email);
      // Same work, same answer, whether the email is unknown or the password wrong.
      const ok = await verifyPassword(password, user?.password ?? NOBODY);
      if (!user || !ok) return json(401, { error: 'wrong_email_or_password' });
      if (Math.random() < 0.1) await store.sweep(now());
      return json(200, { user: { email: user.email } }, { 'Set-Cookie': await startSession(user.id) });
    }

    const user = await signedIn(request);

    if (method === 'GET' && url.pathname === '/api/me') return json(200, { user: user ? { email: user.email } : null });

    if (method === 'POST' && url.pathname === '/api/signout') {
      if (user) await store.deleteSession(user.session);
      return json(200, { user: null }, { 'Set-Cookie': sessionCookie('', 0) });
    }

    if (!user) return json(401, { error: 'signed_out' });
    return json(404, { error: 'not_found' });
  }

  return async function handleApi(request, { address = 'unknown', waitUntil } = {}) {
    const url = new URL(request.url);
    try {
      return await route(request, url, address, waitUntil);
    } catch (e) {
      const status = Number.isInteger(e?.status) ? e.status : 500;
      if (status >= 500) {
        if (url.pathname.includes('/pictures/')) log(`${request.method} picture -> ${status}`);
        else log(`${request.method} ${url.pathname} -> ${status}: ${e?.message ?? e}`);
      }
      const known = status < 500 ? e.message : status === 504 ? 'upstream_timeout' : status === 500 ? 'server_error' : 'upstream_failed';
      return json(
        status,
        { error: known, ...(e?.stale === true ? { stale: true } : {}) },
        e?.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {},
      );
    }
  };
}
