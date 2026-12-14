import { createApi } from '../server/api.mjs';
import { createStore, d1 } from '../server/store.mjs';

let api;
let apiFor;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/mcp' || url.pathname.startsWith('/api/')) {
      if (!api || apiFor !== env) {
        apiFor = env;
        api = createApi({
          async send(url, init) {
            const response = await fetch(url, { ...init, redirect: 'manual' });
            await response.body?.cancel();
          },
          store: env.DB ? createStore(d1(env.DB)) : null,
        });
      }
      return api(request, {
        waitUntil: (promise) => ctx.waitUntil(promise),
        address: request.headers.get('cf-connecting-ip') ?? 'unknown',
      });
    }
    return env.ASSETS.fetch(request);
  },
};
