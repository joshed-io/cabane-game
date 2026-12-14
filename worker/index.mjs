// The game's server on Cloudflare Workers: the built client is served as
// static assets (see wrangler.jsonc), and /api/* runs the same handler as the
// Node server, with its accounts and games kept in D1.
//
// Settings:
//   CABANE_URL   (wrangler.jsonc `vars`) the Cabane to talk to. Default https://app.cabane.ai
//   DB           (wrangler.jsonc `d1_databases`) the D1 database; tables in migrations/
//   TOKEN_KEY    (a secret: `wrangler secret put TOKEN_KEY`) 32 random bytes, base64,
//                that Cabane tokens are sealed with. Losing it makes every stored
//                token unreadable: each game then asks for its token again.
import { createApi } from '../server/api.mjs';
import { createStore, d1 } from '../server/store.mjs';

let api;
let apiFor;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/mcp' || url.pathname.startsWith('/api/')) {
      if (!api || apiFor !== env) {
        apiFor = env;
        api = createApi({ cabaneUrl: env.CABANE_URL, store: env.DB ? createStore(d1(env.DB)) : null, tokenSecret: env.TOKEN_KEY });
      }
      return api(request, { address: request.headers.get('cf-connecting-ip') ?? 'unknown' });
    }
    return env.ASSETS.fetch(request);
  },
};
