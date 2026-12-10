# Cabane game

A game-style client for [Cabane](https://app.cabane.ai): walk through a workspace in first person. A hall, a door per room, and in each room what the level put there: a bulletin board, signs, paintings, a chart, a desk of documents, flashcards, a quiz.

"Walkable Cabane" is the working title on the start screen. Nothing in the code names a room, a workspace or a subject: **the world is drawn from a level file kept in the workspace, and only from it**. The level says which rooms there are, what kind each is, how it looks, which widgets it holds and roughly where, and how it's decorated. A room exists because the level wrote it; the game never asks Cabane for its rooms. The game knows how to draw kinds of rooms and types of widgets, and fixes the exact spots. Whoever keeps the file, a person or an agent on a timer, is the level designer: a running game picks up a change within 15 seconds. [docs/world-format.md](docs/world-format.md) is the format.

## Run it

```sh
pnpm install
pnpm build
pnpm start          # http://127.0.0.1:8787
```

Open the address, paste a Cabane personal access token (Cabane → Your settings → API keys), pick a workspace, walk in. Or choose **Walk the demo cabin**, which needs no token, or **Open the widget library** (`?library`): a room for every widget the game has, each with its name and a card of its fields and a sample to copy, built from the widget folders themselves.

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
| `E`, `Enter`, click | Use what the crosshair is on. `E` again closes it. |
| `M` | The map. Click a room to go to its door. What needs attention is listed above it: click one to stand in front of it. |

Words are part of the room: a sign says what the level wrote on it, a post-it, a note and a list show their text. Using a widget opens a panel, in ordinary HTML, for everything else. While a panel or the map is open the mouse is free to click with; it goes back to looking around when the panel closes.

## How it fits together

```
workspace files ──▶ loader ──▶ World ──▶ layout ──▶ Layout ──▶ scene (Three.js)
  the level,        load.ts    rooms,    layout.ts   a grid,     Scene.tsx, decor.tsx, and each
  the room files               widgets,              placements,  widget's look.tsx; panels (HTML):
  it names                     decor                 props        each widget's panel.tsx
```

- **`src/widgets/`** is the widget library: one folder per type, holding its fields (`fields.ts`), its look in the room (`look.tsx`), its panel (`panel.tsx`) and an example. The game finds the folders by itself (`registry.ts`), so adding a widget is adding a folder: [docs/adding-a-widget.md](docs/adding-a-widget.md).
- **`src/world/schema.ts`** is the level format: rooms, their kinds, decor, and what every widget shares. A widget of an unknown type, or one missing a field, becomes a crate that shows its raw content. Nothing throws on bad data.
- **`src/world/style.ts`** is how a room looks: presets, materials, colours and light, as data.
- **`src/world/load.ts`** reads a level, and the room files it names, into a `World`, and takes the stamp of those files that a running game watches.
- **`src/world/layout.ts`** turns a `World` into a floor plan: a grid of cells, solid or floor. The walls, collisions and the map are read off that one grid. Each room's walls, floor and corners are slots; a room's kind sets its shape and the order slots are handed out in, a widget's `place` and `size` are honoured where they can be, and a room grows until they are.
- **`src/game/`** draws it. Walls and floors are generated from the grid (`geometry.ts`). Every surface is painted in code on a small canvas (`textures.ts`), and every object is built from boxes (`parts.tsx`, each widget's `look.tsx`, `decor.tsx`), so there are no asset files. `Game.tsx` sets the picture mode; in Smooth, `Scene.tsx` adds lamp shadows and `Effects.tsx` (loaded only then) adds the shading and glow.
- **`src/source/`** is where data comes from. The game talks to a `Source`: `CabaneSource` (a real Cabane, through the server) or `DemoSource` (static files in `public/demo`). Every Cabane operation the game uses is named in `src/source/api.ts`.
- **`server/api.mjs`** forwards API calls to Cabane. A browser can't call Cabane from another origin, so this is the one piece that must run somewhere. It keeps nothing: the token rides each request from the browser. It forwards every read, and only two writes (`files.edit`, `files.write`), which is how an activity or a ticked todo saves its results. It is written against web standards (`Request`, `Response`, `fetch`) and has two hosts: **`server/index.mjs`** under Node, which also serves the built client, and **`worker/index.mjs`** on Cloudflare Workers.

## What it reads and writes

Reads, all through the token's own access: the level and the room files it names (`files.read`), and what a widget points at: a folder (`files.list`), a file (`files.read`), a conversation's messages (`conversations.listMessages`), the open exchanges (`asks.list`), and for images `files.download`, which gives a short-lived signed address the server fetches and passes on. Nothing else: no list of rooms, no list of conversations. The list of workspaces on the start screen comes from the MCP tool `list_workspaces`.

Writes: one. A widget with a `results` path (an activity, or a board whose todos get ticked) appends lines to that file.

A running game watches its level files: every 15 seconds it asks for their hashes in one small request, and reads the world again when one has changed, keeping the player where they stand. Every two minutes it reads the world again anyway, which is when the mailbox's flag goes up.

## The hall

The hall belongs to no room. It starts with a foyer, a stretch with no doors where the hall's own widgets hang beside the player as they walk in: whatever the level lists (a board of what not to miss, a mailbox), then a welcome note. Beside each door hangs a lantern, lit when something in that room needs attention: the level flagged a widget (`"attention"`), or a mailbox has mail, or a board has an urgent pin. A marker turns above each such widget. Standing in the hall shows where to go.

## Checks

```sh
pnpm test           # schema, loader, layout, results: against the demo workspace; the API handler: against a stand-in Cabane
pnpm typecheck
pnpm check-level level.json                  # what the game makes of a level file
node scripts/shots.mjs http://127.0.0.1:8787 shots 'demo&pixels=retro'
node scripts/reload-check.mjs                # after pnpm build
```

`pnpm check-level <file.json>` reads a level or a room file from disk and says what the game would make of it: each room's kind, size and style, where every widget landed, and every note the map would show. It needs no Cabane.

`scripts/shots.mjs` walks a running game in a headless browser: goes into every room, faces and opens one widget of each type, plays each activity to its end, and saves a screenshot of every step. It needs Playwright, which is not a dependency: set `PLAYWRIGHT_MODULE` to its entry file if it isn't installed here. It walks in Retro unless the query says otherwise: without a graphics card, Smooth's lighting is drawn at a few frames a second.

`scripts/reload-check.mjs` checks what the demo can't. It starts a stand-in Cabane and the game's own server in front of it, walks in, edits the level on disk, and waits for the running game to redraw with the player still in their room. It also checks that an image reaches a wall through `files.download`, and that the token never goes to storage.

## Not there yet

- Writing in a chat or a conversation from inside the game. Panels are read-only, apart from activity results and ticked todos.
- More widgets: an answerphone for conversations, more things that sit on tables, clocks and calendars, checklists that write their ticks.
- Floor widgets in the hall, and rooms with a shape of their own (pillars, alcoves).
- Agents in the rooms, at work.
- Answering an exchange from the mailbox: Cabane has no operation for it, so the mailbox links out.
- Touch controls.
