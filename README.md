# Cabane game

A game-style client for [Cabane](https://app.cabane.ai): walk through a workspace in first person. A hall, a door per room, and in each room the widgets that room has: its charter on the wall, its chat on a chalkboard, its conversations as notebooks on a table, and whatever else the room puts on show: paintings, a gauge, flashcards, a quiz.

"Walkable Cabane" is the working title on the start screen. Nothing in the code names a room, a workspace or a subject: **the world is drawn from files kept in the workspace**, and the game only knows how to draw types of widgets.

## Run it

```sh
pnpm install
pnpm build
pnpm start          # http://127.0.0.1:8787
```

Open the address, paste a Cabane personal access token (Cabane → Your settings → API keys), pick a workspace, walk in. Or choose **Walk the demo cabin**, which needs no token.

**Picture** on the start screen sets how the cabin is drawn. **Smooth**, the default, draws at the screen's full resolution with every surface painted finely, shadows from the nearest lamps, shading where surfaces meet and a glow around the lamps. **Sharp** is full resolution with the blocky pictures and none of the lighting, and is the lighter of the two. **Retro** and **Chunky** draw few lines and scale them up for a pixel look. `&pixels=smooth|sharp|retro|chunky` in the address does the same for one visit.

At full resolution the game watches its own frame rate: if the view stays under about 27 frames a second, it lowers the resolution a step at a time. `&steady` in the address turns that off.

`pnpm dev` runs the same server with Vite's dev server in front of it, at http://127.0.0.1:5173.

| Setting | Default | |
| --- | --- | --- |
| `CABANE_URL` | `https://app.cabane.ai` | The Cabane the server talks to. |
| `HOST`, `PORT` | `127.0.0.1`, `8787` | Where the server listens. |
| `CABANE_TOKEN` | none | A token used when a request brings none. Honoured on loopback only. |

## Deploy it

The game is a static bundle plus one small handler, so it fits Cloudflare Workers' free plan: the client is served as static assets, and only `/api/*` runs code. Each visitor brings their own token, and the Worker holds none.

```sh
pnpm preview:cloudflare     # the Worker, locally, at http://127.0.0.1:8787
pnpm deploy:cloudflare      # build, then `wrangler deploy`
```

`wrangler deploy` signs in from two environment variables, with no browser: `CLOUDFLARE_API_TOKEN` (a token made from Cloudflare's "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. The first deploy prints the address, `cabane-game.<account>.workers.dev`. `wrangler.jsonc` holds the Worker's name and `CABANE_URL`; add a `routes` entry there for a domain of your own.

Anywhere that runs Node works too, since `pnpm start` is the whole server: set `HOST=0.0.0.0` and the host's `PORT`.

## Controls

| | |
| --- | --- |
| `W` `A` `S` `D`, arrows | Move. Left and right arrows turn. `Shift` runs. |
| Mouse | Look, after clicking the view. `Esc` frees the mouse. |
| `E`, `Enter`, click | Use what the crosshair is on. |
| `M` | The map. Click a room to go to its door. |

Text is never drawn in the 3D view beyond a title. Using a widget opens a panel, in ordinary HTML, where it's read.

## How it fits together

```
workspace files ──▶ loader ──▶ World ──▶ layout ──▶ Layout ──▶ scene (Three.js)
  world.json        load.ts    rooms,    layout.ts   a grid,     Scene.tsx, widgets.tsx
  game.json                    widgets                placements  panels (HTML): panels.tsx
```

- **`src/world/schema.ts`** is the world format: rooms, widgets, and what each widget type needs. A widget of an unknown type, or one missing a field, becomes a crate that shows its raw content. Nothing throws on bad data.
- **`src/world/load.ts`** reads a workspace into a `World`. See [docs/world-format.md](docs/world-format.md).
- **`src/world/layout.ts`** turns a `World` into a floor plan: a grid of cells, solid or floor. The walls, collisions, the map and where widgets hang are all read off that one grid. Rooms grow to fit what's in them.
- **`src/game/`** draws it. Walls and floors are generated from the grid (`geometry.ts`). Every texture is painted in code on a small canvas (`textures.ts`), and every object is built from boxes (`widgets.tsx`), so there are no asset files. `Game.tsx` sets the picture mode; in Smooth, `Scene.tsx` adds lamp shadows and `Effects.tsx` (loaded only then) adds the shading and glow.
- **`src/source/`** is where data comes from. The game talks to a `Source`: `CabaneSource` (a real Cabane, through the server) or `DemoSource` (static files in `public/demo`). Every Cabane operation the game uses is named in `src/source/api.ts`.
- **`server/api.mjs`** forwards API calls to Cabane. A browser can't call Cabane from another origin, so this is the one piece that must run somewhere. It keeps nothing: the token rides each request from the browser. It forwards every read, and only two writes (`files.edit`, `files.write`), which is how an activity saves its results. It is written against web standards (`Request`, `Response`, `fetch`) and has two hosts: **`server/index.mjs`** under Node, which also serves the built client, and **`worker/index.mjs`** on Cloudflare Workers.

## What it reads and writes

Reads, all through the token's own access: `rooms.list`, `files.list`, `files.read`, `conversations.list`, `conversations.listMessages`, `asks.list`, and for images the MCP tool `read_binary` (Cabane's operations return no image bytes yet; `server/api.mjs` is the only place that knows).

Writes: one. An activity with a `results` path appends lines to that file.

A running game reads the world again every two minutes and redraws only if it changed. That is also when the mailbox's flag goes up and a door's lantern lights.

## The hall

The hall belongs to no room. It holds a welcome note, and a mailbox whose flag is up when exchanges are waiting on the person. Beside each door hangs a lantern, lit when a conversation in that room moved in the last 24 hours: standing in the hall shows where widgets are happening.

## Checks

```sh
pnpm test           # schema, loader, layout, results: against the demo workspace; the API handler: against a stand-in Cabane
pnpm typecheck
node scripts/shots.mjs http://127.0.0.1:8787 shots 'demo&pixels=retro'
```

`scripts/shots.mjs` walks a running game in a headless browser: goes into every room, faces and opens one widget of each type, plays each activity to its end, and saves a screenshot of every step. It needs Playwright, which is not a dependency: set `PLAYWRIGHT_MODULE` to its entry file if it isn't installed here. It walks in Retro unless the query says otherwise: without a graphics card, Smooth's lighting is drawn at a few frames a second.

## Not there yet

- Writing in a chat or a conversation from inside the game. Panels are read-only, apart from activity results.
- Agents in the rooms, at work.
- Answering an exchange from the mailbox: Cabane has no operation for it, so the mailbox links out.
- Touch controls.
