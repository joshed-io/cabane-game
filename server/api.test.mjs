import { describe, expect, it } from 'vitest';
import { createApi } from './api.mjs';

const WS = '11111111-2222-3333-4444-555555555555';

/** A stand-in Cabane: records what it was asked, answers the few calls the game makes. */
function fakeCabane() {
  const calls = [];
  const mcp = (result) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), auth: init.headers?.Authorization, body });
    if (init.headers?.Authorization === 'Bearer wrong') return new Response('{}', { status: 401 });
    if (String(url).endsWith('/api/mcp')) {
      const { name } = body.params;
      if (name === 'list_workspaces') {
        return mcp({ structuredContent: { user: { name: 'Sam', email: 'sam@example.com' }, workspaces: [{ id: WS, name: 'Home', slug: 'home', url: 'https://c.example/home', role: 'owner' }] } });
      }
      if (name === 'read_binary') {
        if (body.params.arguments.path === '/notes.md') return mcp({ isError: true, content: [{ type: 'text', text: 'not_a_binary_file' }] });
        // As an event stream, which the MCP server may also answer with.
        const message = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { structuredContent: { mime: 'image/png', size: 4, downloadUrl: 'https://storage.example/signed' } } });
        return new Response(`event: message\ndata: ${message}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
      }
    }
    if (String(url) === 'https://storage.example/signed') return new Response(new Uint8Array([1, 2, 3, 4]));
    if (String(url).includes('/ops/')) return new Response(JSON.stringify({ ok: true, echoed: body }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  return { calls, fetch };
}

function setup(options = {}) {
  const upstream = fakeCabane();
  const api = createApi({ cabaneUrl: 'https://c.example/', fetch: upstream.fetch, log: () => {}, ...options });
  const ask = (path, init = {}) => api(new Request(`https://game.example${path}`, init));
  return { ...upstream, ask };
}

const auth = { Authorization: 'Bearer tok' };

describe('the API handler', () => {
  it('says which Cabane it talks to, without a token', async () => {
    const { ask, calls } = setup();
    const res = await ask('/api/config');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ cabaneUrl: 'https://c.example', serverToken: false });
    expect(calls).toHaveLength(0);
  });

  it('refuses everything else without a token, and never calls Cabane', async () => {
    const { ask, calls } = setup();
    expect((await ask('/api/workspaces')).status).toBe(401);
    expect((await ask(`/api/ops/${WS}/query`, { method: 'POST', body: '{}' })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('lists workspaces with the visitor’s token, trimmed to what the game shows', async () => {
    const { ask, calls } = setup();
    const res = await ask('/api/workspaces', { headers: auth });
    expect(await res.json()).toEqual({ user: { name: 'Sam' }, workspaces: [{ id: WS, name: 'Home', slug: 'home', url: 'https://c.example/home' }] });
    expect(calls[0].url).toBe('https://c.example/api/mcp');
    expect(calls[0].auth).toBe('Bearer tok');
  });

  it('forwards a read as it is', async () => {
    const { ask, calls } = setup();
    const res = await ask(`/api/ops/${WS}/query`, { method: 'POST', headers: auth, body: JSON.stringify({ op: 'rooms.list', args: {} }) });
    expect((await res.json()).echoed).toEqual({ op: 'rooms.list', args: {} });
    expect(calls[0].url).toBe(`https://c.example/api/workspaces/${WS}/ops/query`);
  });

  it('forwards only the writes the game makes', async () => {
    const { ask, calls } = setup();
    const refused = await ask(`/api/ops/${WS}/mutate`, { method: 'POST', headers: auth, body: JSON.stringify({ op: 'files.delete', args: { path: '/a' } }) });
    expect((await refused.json()).error.code).toBe('not_a_game_write');
    expect(calls).toHaveLength(0);
    const allowed = await ask(`/api/ops/${WS}/mutate`, { method: 'POST', headers: auth, body: JSON.stringify({ op: 'files.edit', args: {} }) });
    expect((await allowed.json()).ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('rejects a bad workspace id, an unknown verb and an oversized body', async () => {
    const { ask, calls } = setup();
    expect((await ask('/api/ops/nope/query', { method: 'POST', headers: auth, body: '{}' })).status).toBe(400);
    expect((await ask(`/api/ops/${WS}/delete`, { method: 'POST', headers: auth, body: '{}' })).status).toBe(404);
    const big = await ask(`/api/ops/${WS}/query`, { method: 'POST', headers: auth, body: 'x'.repeat(300 * 1024) });
    expect(big.status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it('passes an image’s bytes through', async () => {
    const { ask } = setup();
    const res = await ask(`/api/image/${WS}?path=${encodeURIComponent('/art/a.png')}`, { headers: auth });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3, 4]);
  });

  it('answers 415 for a file that is no image, and 401 for a token Cabane refuses', async () => {
    const { ask } = setup();
    expect((await ask(`/api/image/${WS}?path=/notes.md`, { headers: auth })).status).toBe(415);
    expect((await ask('/api/workspaces', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
  });

  it('uses a server token only when it was given one', async () => {
    const { ask, calls } = setup({ serverToken: 'Bearer own' });
    expect((await ask('/api/workspaces')).status).toBe(200);
    expect(calls[0].auth).toBe('Bearer own');
  });
});
