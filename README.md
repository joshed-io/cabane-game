# Cabanon

A first-person place to think, read and write. Walk into a room, tick a list or write in a book. An agent can furnish the same world through [MCP](docs/mcp.md). Both use the same operations and database.

[Open Cabanon](https://cabanon.joshed.workers.dev) · [Walk the demo](https://cabanon.joshed.workers.dev/?demo) · [Explore every kind](https://cabanon.joshed.workers.dev/?library)

Sign up for a starter world. Choose **Settings** for its name, daylight, yard and picture. **Tokens** shows the MCP address and a connection snippet. An issued key appears once and grants full access to one world. Store it privately and revoke it when no longer needed. Demo and library edits last until you leave.

## Controls

| | |
| --- | --- |
| `W` `A` `S` `D`, arrows | Move. Left and right arrows turn. `Shift` runs. |
| Mouse | Look, after clicking the view or pressing `Q`. `Q` or `Esc` frees the mouse; `Q` again takes it back, where the browser allows it (otherwise click the view). |
| `E`, `Enter`, click | Use what the centre square is on: it must be on the thing itself (or within 5 cm of it), with nothing in front, and within 3.6 m. `E` again closes it. |
| `F` | Full screen on and off (or the Full screen button at the top). `Esc` also leaves it. |
| `M` | The map. Click a room to go to its door. What needs attention is listed above it: click one to stand in front of it. |
| `B` | Browse the catalogue by content shape and pick something to carry. |
| `G` | Grab what you are aiming at. Press again to cancel. |
| `+` / `−`, `R` | Resize by 10 percentage points or turn a floor piece clockwise by 90°. |
| `E`, click while carrying | Place on the 10 cm grid. A red footprint means the spot is blocked. |

Open a piece with **E** to move it, change its look or delete it with confirmation. Looks keep the content and must fit the current surface. You can walk or use the map while carrying. The original stays in place until you drop it. The foyer and yard plot have fixed boundaries, like the rooms.

Smooth is the default picture. For a lighter walk use Retro. A panel frees the mouse. Closing it returns to walking. The game saves your location on leaving and periodically while moving.

## Development

Use Node 22 with node:sqlite and the pnpm version in package.json. Run `pnpm install` and `pnpm dev`, or `pnpm build && pnpm start` for the production bundle at `http://127.0.0.1:8787`. Local data lives in .data. Never commit it.

- The account pages in src/App.tsx load src/Walk.tsx and three.js only on entry. The scene uses React Three Fiber, generated textures, baked boxes and doorway visibility. Read [the world format](docs/world-format.md) and [adding a kind](docs/adding-a-widget.md).
- Node and the Worker share server/api.mjs and server/world. SQLite and D1 use the same numbered migrations. Migration 0005 drops the retired games, saved state and memory tables. Existing accounts keep their original password derivation and independent worlds.
- Run `pnpm build` and `pnpm test`. With Playwright and Chromium available, run `node scripts/reload-check.mjs` after building. It starts an isolated server, checks sign-up and token issuance, edits a running world over MCP, reads back a tick and verifies the player's position and resume. It also checks player building actions through MCP. Set PLAYWRIGHT_MODULE to the path of Playwright's index.mjs if installed separately.
- With the built server running, `node scripts/draw-calls.mjs --budget` checks the 30-room, 300-thing stress world at spawn, eight hall stops, outside and in every room. Add `--carry` to take a piece through every stop. Limits are 100 draw calls and 800 objects walked per frame.
- The ship workflow checks pushes. On main it applies migrations and deploys the cabanon Worker with the existing D1 binding. Its separate budget job measures the stress world.
