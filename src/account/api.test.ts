import { afterEach, expect, it, vi } from 'vitest';
import { operation } from './api';
const tick = () => operation('home', 'update_items', { id: 'list', items: [{ id: 'one', done: true }] });
const stale = () => Response.json({ error: 'concurrent edit', stale: true }, { status: 409 });
afterEach(() => vi.unstubAllGlobals());
it('replays the same tick after a confirmed rollback', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(stale())
    .mockResolvedValueOnce(Response.json({ seq: 6 }));
  vi.stubGlobal('fetch', fetch);
  expect(await tick()).toEqual({ seq: 6 });
  expect(fetch.mock.calls[0]).toEqual(fetch.mock.calls[1]);
});
it('stops after two retries', async () => {
  const fetch = vi.fn(async () => stale());
  vi.stubGlobal('fetch', fetch);
  await expect(tick()).rejects.toThrow('concurrent edit');
  expect(fetch).toHaveBeenCalledTimes(3);
});
it('does not retry unrelated conflicts or an unknown outcome', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: 'duplicate' }, { status: 409 }))
    .mockRejectedValueOnce(Error('connection lost'));
  vi.stubGlobal('fetch', fetch);
  await expect(tick()).rejects.toThrow('duplicate');
  await expect(tick()).rejects.toThrow('connection lost');
  expect(fetch).toHaveBeenCalledTimes(2);
});
