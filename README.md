# Cabane game

**Independent worlds** are available through [the world server and MCP](docs/mcp.md). The walking client still opens the workspace levels described below. The two stores are separate.

A game-style client for [Cabane](https://app.cabane.ai): walk through a workspace in first person. A hall, a door per room, and in each room what the level put there: a bulletin board, signs, paintings, a chart, a desk of documents, flashcards, a quiz.

"Walkable Cabane" is the working title on the start screen. Nothing in the code names a room, a workspace or a subject: **the world is drawn from a level file kept in the workspace, and only from it**. The level says which rooms there are, what kind each is, how it looks, which widgets it holds and roughly where, and how it's decorated. A room exists because the level wrote it; the game never asks Cabane for its rooms. The game knows how to draw kinds of rooms and types of widgets, and fixes the exact spots. Whoever keeps the file, a person or an agent on a timer, is the level designer: a running game picks up a change within 15 seconds. [docs/world-format.md](docs/world-format.md) is the format.

## Run it

```sh
pnpm install
pnpm build
pnpm start          # http://127.0.0.1:8787
```

It needs Node 22.13 or later (for `node:sqlite`). Open the address, create an account, and make a **game**: paste a Cabane personal access token (Cabane → Your settings → API keys), pick the workspace, name the level file, walk in. **Continue** puts you back where you last stood, facing the same way, on any device signed in to the same server. Or choose **Walk the demo cabin**, which needs no account, or **Open the widget library** (`?library`): a room for every widget the game has, each with its name and a card of its fields and a sample to copy, built from the widget folders themselves.

**Picture** sets how the cabin is drawn: each game keeps its own, in its settings on the start screen, and the start screen's own Picture is for the demo and a new game. **Smooth**, the default, draws at the screen's full resolution with every surface painted finely, shadows from the nearest lamps, shading where surfaces meet and a glow around the lamps. **Sharp** is full resolution with the blocky pictures and none of the lighting, and is the lighter of the two. **Retro** and **Chunky** draw few lines and scale them up for a pixel look. `&pixels=smooth|sharp|retro|chunky` in the address does the same for one visit.

At full resolution the game watches its own frame rate: if the view stays under about 27 frames a second, it lowers the resolution a step at a time. `&steady` in the address turns that off. Standing still, the view is drawn 15 times a second instead of at the screen's rate (`IDLE_FPS` in `Game.tsx`), so an empty room doesn't keep the graphics card busy; moving or looking brings the full rate back at once.

`pnpm dev` runs the same server with Vite's dev server in front of it, at http://127.0.0.1:5173.

| Setting | Default | |
| --- | --- | --- |
| `CABANE_URL` | `https://app.cabane.ai` | The Cabane the server talks to. |
| `HOST`, `PORT` | `127.0.0.1`, `8787` | Where the server listens. |
| `DATA_DIR` | `.data/` | Where the server keeps its SQLite database (accounts, games, saved places) and, without `TOKEN_KEY`, the key tokens are sealed with. |
| `TOKEN_KEY` | made once, in `DATA_DIR/token.key` | 32 random bytes, base64, that stored Cabane tokens are sealed with. Losing it makes every stored token unreadable: each game then asks for its token again. |
| `SECURE_COOKIES` | `1` except on loopback | Whether the session cookie is marked `Secure`. Loopback serves plain http, where a browser may refuse a `Secure` cookie. |

## Accounts and games

A person has an account (an email and a password; anyone can make one). An account has games, up to 20. A **game** is one Cabane workspace, one level file and one Cabane token, with a name, and it keeps where it was left: the room, the spot, which way the player faced, and the picture. One server serves any number of people, workspaces and levels.

- **Passwords.** The slow half of the hash runs in the browser (`src/account/password.ts`: PBKDF2-SHA256, 600,000 rounds, salted with the email), because a Worker on Cloudflare's free plan gets 10 ms of CPU per request and Workers refuse PBKDF2 above 100,000 rounds. The server only ever receives that derived key, and hashes it again with a random salt (PBKDF2-SHA256, 5,000 rounds) before storing it. A copy of the database costs 600,000 rounds per guessed password. There is no password reset.
- **Tokens.** A game's token is checked against Cabane (it must reach the game's workspace), sealed with AES-256-GCM under `TOKEN_KEY`, bound to the game's id, and stored. It is never sent back to a browser: only its last four characters are. The server opens it to put it on each request it forwards for that game. Replacing a token checks the new one the same way.
- **Sessions.** An `HttpOnly`, `Secure`, `SameSite=Strict` cookie holding 32 random bytes; the database keeps only their SHA-256. A session lasts 30 days from its last use past the halfway mark. Every game and saved-place route names the signed-in user in its query, so another person's game answers as if it didn't exist.
- **Limits.** Sign-in: 20 tries per 15 minutes from one address, 10 per email. Sign-up: 5 per hour from one address. Token checks: 30 per hour per account. A write that isn't JSON or comes from another site is refused.
- **Saving where you are.** A running game sends its place when it has changed, at most every 12 seconds, and again when the page is hidden or the game is left; never per frame. It's one row per game (`game_state`), replaced each time. A log of actions, when it comes, is a table of its own beside it.
- **Storage.** The tables are in `migrations/`. On Cloudflare they live in D1; under Node, in SQLite, through the same SQL (`server/store.mjs`).

**Every screen has an address**, so a reload or a shared link lands on the same one. The address holds one place at a time, and going somewhere clears the others; `&pixels=` and `&steady` stay as they are.

| Address | Screen |
| --- | --- |
| `/` | The start screen; signed out, the sign-in form. `?signin` reads as this too. |
| `?signup` | The form that makes an account. Signed in, it is the start screen. |
| `?new` | The start screen with the new-game form open (never the token typed into it). Signed out, it asks to sign in, then opens. |
| `?settings=<id>` | The start screen with that game's settings open. |
| `?demo` | The demo cabin. |
| `?library` | The widget library. |
| `?stress` | The stress cabin: 30 rooms and 300 widgets of every type, made up for measuring what a frame costs. |
| `?game=<id>` | Walking that game; the saved spot puts the player back where they stood. |

Walking into the demo, the library or a game from the start screen is a history entry, so the browser's Back returns to the start screen and Forward walks in again; moving about inside never adds one. A game link opened signed out asks to sign in and then opens the game; a game that isn't the signed-in account's is refused in words, and nothing else opens in its place. An older address holding several places (`?library=&game=<id>`) opens the game. Panels and the map have no address: a reload in a game puts the player back in it, with nothing open. All of this is `src/address.ts`, the one place a new screen registers.

## Deploy it

The game is a static bundle plus one small handler and a D1 database, so it fits Cloudflare Workers' free plan: the client is served as static assets, and only `/api/*` and `/mcp` run code.

```sh
pnpm preview:cloudflare     # the Worker, locally, at http://127.0.0.1:8787
pnpm deploy:cloudflare      # build, then `wrangler deploy`
```

`wrangler deploy` signs in from two environment variables, with no browser: `CLOUDFLARE_API_TOKEN` (a token made from Cloudflare's "Edit Cloudflare Workers" template, with **Account · D1 · Edit** added) and `CLOUDFLARE_ACCOUNT_ID`.

The first time, before deploying:

```sh
wrangler d1 create cabane-game                      # put the id it prints in wrangler.jsonc, d1_databases
wrangler d1 migrations apply cabane-game --remote   # and again whenever migrations/ gains a file
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | wrangler secret put TOKEN_KEY
```

The key goes straight from the generator to Cloudflare and is never shown or written down. Putting a new one makes every stored token unreadable. The first deploy prints the address, `cabane-game.<account>.workers.dev`. `wrangler.jsonc` holds the Worker's name and `CABANE_URL`; add a `routes` entry there for a domain of your own.

Anywhere that runs Node works too, since `pnpm start` is the whole server: set `HOST=0.0.0.0` and the host's `PORT`.

## Controls

| | |
| --- | --- |
| `W` `A` `S` `D`, arrows | Move. Left and right arrows turn. `Shift` runs. |
| Mouse | Look, after clicking the view or pressing `Q`. `Q` or `Esc` frees the mouse; `Q` again takes it back, where the browser allows it (otherwise click the view). |
| `E`, `Enter`, click | Use what the centre square is on: it must be on the thing itself (or within 5 cm of it), with nothing in front, and within 3.6 m. `E` again closes it. |
| `F` | Full screen on and off (or the Full screen button at the top). `Esc` also leaves it. |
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
- **`src/world/style.ts`** is how a room looks: presets, materials, colours and light, as data. **`src/world/outside.ts`** is the same for the yard: its ground, path, fence, the house's cladding and roof, and the sky.
- **`src/world/load.ts`** reads a level, and the room files it names, into a `World`, and takes the stamp of those files that a running game watches.
- **`src/world/layout.ts`** turns a `World` into a floor plan: a grid of cells, solid or floor. The walls, collisions and the map are read off that one grid. Each room's walls, floor and corners are slots; a room's kind sets its shape and the order slots are handed out in, a widget's `place` and `size` are honoured where they can be, and a room grows until they are. A level with `outside` gets a yard: the grid grows a ring of outside cells round the house, with a front door at the west end of the hall, a porch, a path and a gate.
- **`src/game/`** draws it. Walls and floors are generated from the grid (`geometry.ts`). Every surface is painted in code on a small canvas (`textures.ts`), and every object is built from boxes (`parts.tsx`, each widget's `look.tsx`, `decor.tsx`), so there are no asset files. `Game.tsx` sets the picture mode; in Smooth, `Scene.tsx` adds lamp shadows and `Effects.tsx` (loaded only then) adds the shading and glow. Outside, `house.ts` builds the yard, the house's outer walls, its roof and the fence as one mesh per material (`mesher.ts`), `outside.tsx` draws them with the sky, the hills and the sun, and `sky.ts` is the sky by phase, shared with a window's. The light follows the player: lamps and a dark fog inside, the sun and a fog the colour of the horizon outside, faded into each other across the front door.
- **`src/source/`** is where data comes from. The game talks to a `Source`: `CabaneSource` (a real Cabane, through the server, as one of the person's games) or `DemoSource` (static files in `public/demo`). Every Cabane operation the game uses is named in `src/source/api.ts`.
- **`src/account/`** is the start screen's account half (signing in, the list of games, their settings), the calls behind it, the password's browser-side hash, and `resume.ts`, which saves where a game was left and puts the player back there.
- **`server/api.mjs`** is the server: accounts and games, and the door to Cabane. A browser can't call Cabane from another origin, so this is the one piece that must run somewhere. For a game, it forwards every read and only three writes to the game's workspace, with the game's token: `files.edit` and `files.write` (a line of results added, a `- [ ]` line ticked, a day's page added to or made) and `tasks.close` (a task closed by a tick). It also keeps what a game remembers for its player, such as which conversations were heard, in a table of its own. It keeps no workspace content and logs no header. `server/crypto.mjs` hashes and seals; `server/store.mjs` is the SQL, over D1 or SQLite (`server/sqlite.mjs`). All of it is written against web standards (`Request`, `Response`, `fetch`, Web Crypto) and has two hosts: **`server/index.mjs`** under Node, which also serves the built client, and **`worker/index.mjs`** on Cloudflare Workers.

## What it reads and writes

Reads, all through the game's token and its own access: the level and the room files it names (`files.read`), and what a widget points at: a folder (`files.list`), a file (`files.read`), a conversation's messages (`conversations.listMessages`), the open exchanges (`asks.list`), and for images `files.download`, which gives a short-lived signed address the server fetches and passes on. Nothing else: no list of rooms, no list of conversations. The list of workspaces when making a game, and the check that a token reaches its game's workspace, come from the MCP tool `list_workspaces`.

Reads also cover whatever a widget's `from` points at: a Markdown file, a CSV, a folder of dated pages, a board's open tasks (`tasks.list`) or one task (`tasks.read`).

Writes: three kinds, each to what the level pointed a widget at and nowhere else. **Change** writes to the thing itself: a `- [ ]` line of a Markdown file ticked, a line added to the end of a file, a day's page added to or made (`files.edit`, `files.write`), a task closed by a tick, after asking (`tasks.close`). **Log** appends a line of history to a `results` CSV. And what is only the player's (the place they stood, the conversations they have heard) is **remembered** in the game's own database, not in the workspace. [docs/world-format.md](docs/world-format.md#where-a-widgets-data-lives) has the contract.

A running game watches its level files: every 15 seconds it asks for their hashes in one small request, and reads the world again when one has changed, keeping the player where they stand. Every two minutes it reads the world again anyway, which is when the mailbox's flag goes up.

## The hall

The hall belongs to no room. It starts with a foyer, a stretch with no doors where the hall's own widgets hang beside the player as they walk in: whatever the level lists (a board of what not to miss, a mailbox), then a welcome note. Beside each door hangs a lantern, lit when something in that room needs attention: the level flagged a widget (`"attention"`), or a mailbox has mail, or a board has an urgent pin. A marker turns above each such widget. Standing in the hall shows where to go.

## Outside

When the level has `outside`, the hall's west end is a front door. Through it: a porch, a path to a closed gate, a fenced yard with grass, hills round the horizon, and a sky by the player's own clock (or pinned by the level), with the house seen from outside under its roof. The level puts widgets and decor in the yard as in a room (trees, hedges, flowers, rocks, lamp posts), with places of its own: the porch, the gate, the path, the front, the sides and the back. Each room has a window on the house, lit when something in the room needs attention, and the lantern by the front door is lit when anything inside does. A walk still starts in the hall, with the front door behind. Without `outside` there is no door and nothing outside: the cabin as it always was.

## Checks

```sh
pnpm test           # schema, loader, layout, results: against the demo workspace; accounts, games, ownership, tokens and the proxy: against SQLite in memory and a stand-in Cabane
pnpm typecheck
pnpm check-level level.json                  # what the game makes of a level file
node scripts/shots.mjs http://127.0.0.1:8787 shots 'demo&pixels=retro'
node scripts/reload-check.mjs                # after pnpm build
node scripts/draw-calls.mjs [--budget]       # with the built game running: what a frame costs, place by place
```

`pnpm check-level <file.json>` reads a level or a room file from disk and says what the game would make of it: each room's kind, size and style, where every widget landed, and every note the map would show. It needs no Cabane.

`scripts/shots.mjs` walks a running game in a headless browser: goes into every room, faces and opens one widget of each type, plays each activity to its end, and saves a screenshot of every step. It needs Playwright, which is not a dependency: set `PLAYWRIGHT_MODULE` to its entry file if it isn't installed here. It walks in Retro unless the query says otherwise: without a graphics card, Smooth's lighting is drawn at a few frames a second.

`scripts/reload-check.mjs` checks what the demo can't. It starts a stand-in Cabane and the game's own server in front of it with a fresh database, signs up, makes a game, walks in, edits the level on disk, and waits for the running game to redraw with the player still in their room. It also checks that an image reaches a wall through `files.download` with no token sent to storage, that leaving and pressing Continue puts the player back where they stood, and that the browser holds no token and can't read its session.

`scripts/draw-calls.mjs` measures what a frame asks of the computer, in the hall, the yard and every room of the stress cabin (`?stress`, `src/widgets/stress.ts`): draw calls, the objects a frame walks, and the script's time per frame. The hall, where most can be seen at once, is measured all along it: at the spawn and at eight stops on either side, looking twelve ways, some a little down. `--budget` counts without timing and fails when a frame anywhere asks for more than 100 draw calls or walks more than 800 objects; the `ship` workflow runs it beside every push, without holding a deploy back. `--library`, `--demo` or an address measure something else.

### What keeps a big cabin cheap

The CPU's share of drawing is the number of separate meshes, so a cabin is drawn in few of them however much it holds:

- **Baked boxes.** Every plain-coloured `Box` in a widget, a room's tables and decor, the hall's door signs, the lamps and the house's windows is baked with the others of its group into one mesh with a colour per vertex (`Bake` in `src/game/parts.tsx`, `src/game/bake.ts`). The centre square still aims at each box, not the space between them.
- **Rooms that can't be seen aren't visited** (`src/game/rooms.tsx`). Each room is a group, shown only when the player is in it or sees into it through its door. A doorway is a tunnel one cell deep with an opening at each end: a room's walls, floor and ceiling (which hold the tunnel's sides) are drawn when its outer opening can be seen, and what's in the room only when a line of sight passes through both openings, each thing only when it's in line with them. From another room, the player's own doorway's two openings come first; from the yard, the front door's. A room whose doorway lies wholly deeper than the fog's far end, measured along the view as the fog is, isn't drawn at all. A hidden group isn't drawn, shadowed, aimed through, or walked for its matrices. Walls and floors are a mesh per room and style, so they hide with their room.
- **The sky is kept to the front door.** The fog covers everything but the sky and the hills, so whatever a hidden room leaves uncovered shows the background, which is the fog's colour. From the hall, the sky is drawn only within the front door's opening, and from the yard everywhere but within it, by a mark in the stencil (`Sky` in `src/game/outside.tsx`).
- **One draw for many alike.** The door signs' names share a lettered texture (`textAtlas`), and every attention marker is one instanced mesh (`Markers`).

On the stress cabin this took the hall from 1,629 draw calls a frame to 56 at most anywhere along it, the worst view in a room from 2,301 to 45, and the yard to 79.

## Not there yet

- Writing in a chat or a conversation from inside the game. Panels write only what the level pointed them at: ticks, lines, a day's page, results.
- More widgets: clocks and wall calendars, checklists that write their ticks.
- Floor widgets in the hall, and rooms with a shape of their own (pillars, alcoves).
- Agents in the rooms, at work.
- Answering an exchange from the mailbox: Cabane has no operation for it, so the mailbox links out.
- Touch controls.
- The rest of the house: weather, upstairs, and rooms with a door onto the garden.
