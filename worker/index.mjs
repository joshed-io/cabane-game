// The game's server on Cloudflare Workers: the built client is served as
// static assets (see wrangler.jsonc), and /api/* runs the same handler as the
// Node server. Each visitor brings their own token; the Worker holds none.
//
// Settings (wrangler.jsonc `vars`):
//   CABANE_URL    the Cabane to talk to. Default https://app.cabane.ai
import { createApi } from '../server/api.mjs';

let api;
let apiFor;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (!api || apiFor !== env.CABANE_URL) {
        apiFor = env.CABANE_URL;
        api = createApi({ cabaneUrl: env.CABANE_URL });
      }
      return api(request);
    }
    return env.ASSETS.fetch(request);
  },
};
