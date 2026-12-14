// The slow half of the password hash, done in the browser. The server can't
// afford it: a Worker on Cloudflare's free plan gets 10 ms of CPU per request,
// and this takes a few hundred. What leaves the browser is this derived key,
// never the password; the server hashes it again with a random salt before
// keeping it (server/crypto.mjs). The salt here is the account's email, so the
// same password gives a different key for each account.

/** PBKDF2-SHA256 rounds: OWASP's figure for this hash (2023). Changing it locks out every account. */
export const ROUNDS = 600_000;

export const normalEmail = (email: string): string => email.trim().toLowerCase();

export async function deriveKey(email: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  // Stable v1 salt prefix is part of every existing account credential.
  const salt = enc.encode(`walkable-cabane/v1/${normalEmail(email)}`);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, key, 256));
  let s = '';
  for (const b of bits) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
