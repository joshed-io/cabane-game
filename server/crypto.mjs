// Passwords, tokens and sessions, written against Web Crypto only, so the same
// code runs under Node and on Cloudflare Workers.
//
// Passwords. The slow part of the hash runs in the browser (src/account/password.ts:
// PBKDF2-SHA256, 600,000 rounds, salted with the account's email), because a
// Worker on the free plan has 10 ms of CPU per request and Workers refuse
// PBKDF2 above 100,000 rounds; 100,000 rounds alone take about 20 ms. What
// arrives here is that derived key, never the password. It is hashed again
// with a random salt (PBKDF2-SHA256, SERVER_ROUNDS) before it is stored, so the
// stored value can't be replayed, and anyone guessing passwords from a copy of
// the database pays the 600,000 rounds per guess. The stored string names its
// parameters, so they can be raised later without breaking old accounts.
//
// Cabane tokens. Sealed with AES-256-GCM under a key the server holds as a
// secret (TOKEN_KEY), bound to the game they belong to, and opened only to be
// put on a request to Cabane.
//
// Sessions. The cookie carries 32 random bytes; the database keeps only their
// SHA-256, so a copy of the database holds no live session.

export const CLIENT_ROUNDS = 600_000;
export const SERVER_ROUNDS = 5_000;
/** The shape of what the browser sends for a password: 32 bytes, base64url. */
export const DERIVED_KEY = /^[A-Za-z0-9_-]{43}$/;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64url(text) {
  const s = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export const randomId = (bytes = 16) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

export async function sha256(text) {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))));
}

/** Compares two strings in time that doesn't depend on where they differ. */
export function same(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function pbkdf2(secret, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}

/** `pbkdf2-sha256$rounds$salt$hash`, over the key the browser derived. */
export async function hashPassword(derived, rounds = SERVER_ROUNDS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${rounds}$${b64url(salt)}$${b64url(await pbkdf2(derived, salt, rounds))}`;
}

export async function verifyPassword(derived, stored) {
  const [scheme, rounds, salt, hash] = String(stored ?? '').split('$');
  if (scheme !== 'pbkdf2-sha256' || !salt || !hash) return false;
  const n = Number(rounds);
  if (!Number.isInteger(n) || n < 1 || n > 100_000) return false;
  return same(b64url(await pbkdf2(derived, unb64url(salt), n)), hash);
}

/** A stored hash for an account that doesn't exist, so a wrong email costs as long as a wrong password. */
export const NOBODY = 'pbkdf2-sha256$5000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/** The AES key from its base64 form (32 bytes). Throws when it's missing or the wrong size. */
export async function tokenKey(secret) {
  const raw = secret ? unb64url(String(secret).trim().replace(/=+$/, '')) : new Uint8Array();
  if (raw.length !== 32) throw new Error('TOKEN_KEY must be 32 random bytes, base64.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** `v1.iv.ciphertext`. `bound` (the game's id) must be given again to open it. */
export async function seal(key, plain, bound) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(bound) }, key, enc.encode(plain));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(out))}`;
}

export async function open(key, sealed, bound) {
  const [v, iv, data] = String(sealed ?? '').split('.');
  if (v !== 'v1' || !iv || !data) throw new Error('not a sealed token');
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(iv), additionalData: enc.encode(bound) }, key, unb64url(data));
  return dec.decode(out);
}
