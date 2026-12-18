# Cabanon

A first-person place to think, read and write. Walk into a room, tick a list or write in a book. An agent can furnish the same world through [MCP](docs/mcp.md). Both use the same operations and database.

## Run on Node and SQLite

From a fresh checkout, use Node 22.13+ in the 22 series and pnpm 12.26.0 (the version pinned in package.json). If needed, install pnpm with `npm install -g pnpm@12.26.0`. In the repository root run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open `http://127.0.0.1:8787`. Try `/?demo` or `/?library` without signing in. Create an account to keep your own hall, study, yard and welcome sign. SQLite creates and migrates `.data/game.db` on startup. Stop with Ctrl+C. Restart with `pnpm start` from the same checkout. Keep the entire data directory private and backed up while the server is stopped. Set `DATA_DIR` to an absolute path for persistent storage across releases.

`HOST` and `PORT` override the listen address. Keep the default loopback binding for local use. For remote use terminate HTTPS at a reverse proxy, preserve the original Host and set `SECURE_COOKIES=1`. Signups are open. Restrict access at the proxy for a private installation. Protect outbound networking too if enabling webhooks in a private network.

## Run on Cloudflare Workers and D1

Use the same checkout and dependencies. Choose a unique Worker name in `wrangler.jsonc`. Keep the bindings `DB` and `FILES`. Create a private R2 bucket for this installation and set its bucket_name in wrangler.jsonc. Node stores uploads beside SQLite under files/. Back up both together. A five-minute job removes objects after cascading deletes and retries interrupted uploads’ cleanup. It also moves legacy pictures in batches of four, clearing each database blob only after byte-for-byte read-back. The original URLs work throughout. For a new installation sign in to your own Cloudflare account and create an empty database once.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create cabanon
```

Check the single DB entry under `d1_databases`. Set `database_name` to the name you created and add `database_id` with the returned UUID if Wrangler didn't fill it in. Keep `migrations_dir` set to `migrations`. Keep these changes local. Back up existing installations before upgrading. Never point migrations at an unrelated database.

```sh
pnpm build
pnpm test
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler deploy
```

Open the HTTPS address Wrangler prints and create an account. For subsequent releases repeat the build, tests, migration and deploy. For local D1 testing, use `--local` in place of `--remote` and run `pnpm preview:cloudflare` instead of deploying.

For automatic deployment from a fork, create the database first, set the Actions variable `D1_NAME` to its exact name and set the Actions secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` for Workers deployment and D1 access. The workflow looks up that database in your account, fills its id in the runner, applies migrations and deploys on main. The fallback name is for the original installation only. Without the token, pushes just run checks.

## Connect an agent

Open **Tokens** for the intended world. Issue a named token per client and save it once in the client's secret store. Under **Connect a client**, use the displayed Streamable HTTP address ending in `/mcp` and the connection snippet. Loopback works only for clients on the same host. Give the agent [SKILL.md](skills/cabanon/SKILL.md) and ask it to read the guide and describe your study before writing. Revoke unused tokens. For a repeatable SDK check see [MCP](docs/mcp.md).

For pictures, `start_upload` returns a private, single-use address. The agent can PUT the image within 15 minutes while the world token stays in the MCP client. Exclude picture paths from proxy logs. Reads still require a world token or owner session.

Optional **Settings → Doorbell** sends signed hints about player edits to your own HTTPS receiver. Saving an existing receiver replaces its signing key immediately. Update the receiver with the new key. Read [verification and delivery](docs/mcp.md#doorbell) before enabling it.

## Controls

| | |
| --- | --- |
| `W` `A` `S` `D`, arrows | Move. Left and right arrows turn. `Shift` runs. |
| Mouse | Look, after clicking the view or pressing `Q`. `Q` or `Esc` frees the mouse; `Q` again takes it back, where the browser allows it (otherwise click the view). |
| `E`, `Enter`, click | Use what the centre square is on: it must be on the thing itself (or within 5 cm of it), with nothing in front, and within 3.6 m. `E` again closes it. Tab moves into its text field, where letters are text. |
| `F` | Full screen on and off (or the Full screen button at the top). `Esc` also leaves it. |
| `M` | The map. Choose a room by button or on the floor plan. Choose a flagged piece below the plan to stand in front of it. |
| `B` | Browse the catalogue by content shape and pick something to carry. |
| `G` | Lift the piece under the gold square. Press G again to set it down on the 10 cm grid. A red footprint means the spot is blocked. |
| `+` / `−`, `R` | Resize by 10 percentage points or turn a floor piece clockwise by 90°. |
| `Esc` | Cancel a carry or close the open panel. When the mouse is free, hands empty and full screen off, save your place and leave. |

Open a piece with **E** to change its look or delete it with confirmation. Expand **Arrange** at the bottom of any piece for these actions. Words and answers open for reading. Choose Edit to replace the reading with the original text. Save with Ctrl or Command + Enter. Escape keeps a draft until close, Cancel discards it. Line breaks, headings, bold, italics and lists carry through to written faces. Signs grow where there is room. Read the full text with E. Looks keep the content and must fit the current surface. You can walk or use the map while carrying. The original stays in place until you drop it. The whole hall takes pieces, including the passage and far wall. Leave doorways clear. A red preview explains the refusal and shows Esc to cancel. The yard plot still has fixed boundaries.

Inside a dialog, Tab cycles through its controls. Use Space to tick, Enter to choose and Ctrl or ⌘ with Enter to submit text. In the catalogue, type to filter, press Down to reach the pieces, then use the arrows and Enter to take one. Close with the button, a click outside, Escape or the same letter (E, M or B) outside a field. In full screen, use the letter or button to stay full screen if your browser reserves Escape.

Smooth is the default picture. For a lighter walk use Retro. A panel frees the mouse. Closing it returns to walking. The game saves your location on leaving and periodically while moving.

## Development

Run `pnpm dev` for the development server. Never commit local data.
Read [pages and dialogs](docs/ui.md) for shared controls and keyboard behavior. With the built server running, check focus and pointer return with `node scripts/dialog-check.mjs`.
- The account pages in src/App.tsx load src/Walk.tsx and three.js only on entry. The scene uses React Three Fiber, generated textures, baked boxes and doorway visibility. Read [the world format](docs/world-format.md) and [adding a kind](docs/adding-a-widget.md).
- Node and the Worker share server/api.mjs and server/world. SQLite and D1 use the same numbered migrations. Migration 0005 drops the retired games, saved state and memory tables. Existing accounts keep their original password derivation and independent worlds.
- Run `pnpm build` and `pnpm test`. With Playwright and Chromium available, run `node scripts/reload-check.mjs` after building. It starts an isolated server, checks sign-up and token issuance, edits a running world over MCP, reads back a tick and verifies the player's position and resume. It also checks player building actions through MCP. Set PLAYWRIGHT_MODULE to the path of Playwright's index.mjs if installed separately.
- With the built server running, `node scripts/draw-calls.mjs --budget` checks the 30-room, 300-thing stress world at spawn, eight hall stops, outside and in every room. Add `--carry` to take a piece through every stop. It also checks that the fog and background looking down the hall at spawn stay dark, even within the daylight transition by the front door. It samples both sides of the sill and the middle of the doorway facing in and out to catch sudden fog changes. Limits are 100 draw calls and 800 objects walked per frame.
- The ship workflow checks pushes. On main it applies migrations and deploys the cabanon Worker with the existing D1 binding. Its separate budget job measures the stress world.

## Playtest a change locally

Install Playwright and its Chromium browser, or set PLAYWRIGHT_MODULE to an existing Playwright index.mjs. Run `pnpm build` after edits. Each playtest launches the built game on a private loopback port with fresh SQLite storage. It closes the browser and removes the database on completion. No external account or key is needed.

```sh
pnpm play
pnpm play demo q face:thing-0 e shot e
pnpm play saved q m click:Study b type:note ArrowDown Enter g events approach:w e shot
pnpm play library -
```

The first checks movement, turning and pointer release and return around the map. The second stages a view and uses E to interact. The third signs up, issues an in-memory token, enters the study via the map, places a note, reads the latest events over MCP, walks up to it and presses E. The last accepts one command per line until `quit` or EOF. Keep this session open to inspect a frame and choose the next action. Use `demo`, `library`, `stress` or `saved`.

- Press a Playwright key like `q`, `b`, `Escape` or `Control+Enter`. Use `type:hello` in a field or `click:Study` for an exact button name.
- `walk:w:1` holds W until displacement reaches at least one metre. `turn:ArrowLeft:0.5` uses radians. `approach:w` holds W until something comes into reach under the crosshair. These use real keyboard input and fail after eight seconds if blocked. Expect overshoot on slow machines.
- `list` prints room and widget IDs. `goto:room-0` and `face:thing-0` reposition the player directly. Use these for setup, never as evidence a route is walkable.
- `stand:x:z:yaw:pitch` sets up an exact test view in world metres and radians. In saved mode, `places` prints stored placements after checking every id reached the scene, `extend` adds a seven-cell room over MCP and `refuse` simulates a conflict on the next player create. Try `pnpm play saved q door:study b type:note ArrowDown Enter shot stand:26:24:0:0 g places extend reload places shot`.
- In saved mode, `pnpm play saved q notice:short shot notice:room shot notice:long shot notice:near shot notice:edge shot` writes to one local Study sign over MCP. The first three keep the same viewpoint. The last two test a nearby clock and a wall edge. Each waits for the text and footprint via `window.__wc.writing(id)`. Open with E, then use `click:Edit Control+a type:Welcome Enter type:everyone Control+Enter shot Escape shot`.
- `shot` saves a PNG under ignored `shots/`. `reload` refreshes the page. `events` reads recent edits in saved mode. In saved mode, `leave` presses Escape and waits for the menu, and `resume` re-enters the world in Retro. Use `arrange` to expand the actions in a widget dialog. Each step reports the pose (x, z, yaw, pitch), target, crosshair, carry status and placement reason, pointer lock and panel state. Check these alongside the picture. Retro with fixed resolution is for functional checks. Judge Smooth on real hardware.
In saved mode, `painting` uploads a yellow sun on blue over MCP, hangs it in the study and faces it after the live update.

## Photo cards

[Card](docs/world-format.md#photo-cards) hangs a title over a picture. Open with E for the photo, Markdown and link. In local saved play, `cards` hangs two cards, a sign and a painting via MCP. One JPEG goes through the upload endpoint. Playwright serves the other at a simulated public HTTPS address. `see:upload`, `see:url`, `see:sign` and `see:art` face these fixtures. `editcard` checks focus and saves text and link on the open card, then verifies all three fields through MCP.

```sh
pnpm play library q exhibit:card:empty shot exhibit:card:typical shot e shot Escape exhibit:card:full shot
pnpm play saved q cards door:study walk:w:2 shot approach:w shot e shot editcard shot Escape see:url shot e editcard Escape see:sign shot e shot Escape see:art shot e Escape
```

Library photos (CC0) from Wikimedia Commons — [Pancakes with Berries by Herson Rodriguez](https://commons.wikimedia.org/wiki/File:Pancakes_with_Berries_%28Unsplash%29.jpg) and [Honey on pancakes with walnuts by Mae Mu](https://commons.wikimedia.org/wiki/File:Foodiesfeed.com_pouring-honey-on-pancakes-with-walnuts.jpg).

## Sound

Click or press a key inside the walk to start ambience. Open Sound with V. Music changes the current room, hall or yard for everyone in a saved world, or just this visit in a sample. The defaults are keys in rooms, piano in the hall and birds in the yard. Choose a [built-in loop](public/sounds/README.md) or none for silence. Volume and mute are personal. They follow a signed-in account across worlds. Sample walks keep them for that visit. Lifting a piece (including taking one from the catalogue) and successfully setting it down play different short sounds. Both load on entry and follow volume and mute. Panels soften only the ambience, and a hidden tab suspends it. Each door crossfades over 1.5 seconds. The mixer retains recently heard loops for twelve seconds and prefetches up to two adjacent tracks. See [the CC0 recordings](public/sounds/README.md) and [MP3 upload contract](docs/mcp.md).

The playtest prints the number of decoded effects, their gain, the last effect and counts for each, the audio context, selected sound, master gain and each track's start, elapsed time and gain. `door` sets up at a doorway on the hall side. Walk through with keys. `listen` waits for an audible track and the previous one to fade out. Add `:resume` to check the start time stayed the same. Use `resolved:keys` to check the mixer, one MP3 request since launch and the visible selector when open. Use `prefetch` after the first listen to check at most three built-in loops loaded. In saved mode `music:roomId:name` sets a track over MCP. `bad-music:rain` checks the refusal and choices. With Sound open, `choose-music:name` selects a track and checks the player event and stored value in saved mode. In saved mode `mp3` uploads a short extract over MCP and assigns it to the study. `volume` sets the open slider and `master` checks the resulting gain.

```sh
pnpm play saved q listen:piano prefetch v resolved:piano shot Escape music:study:keys music:hall:room listen:keys door:study walk:w:3.5 listen:keys:resume v resolved:keys shot choose-music:birds listen:birds shot Escape bad-music:rain
pnpm play saved q listen:piano prefetch music:study:harp door:study walk:w:3.5 listen:harp v shot choose-music:bells listen:bells shot Escape door:yard listen:piano bad-music:rain music:hall:strings listen:strings music:yard:flute door:yard walk:w:4 listen:flute
pnpm play demo q listen:piano door:room-0 walk:w:3.5 listen:keys walk:s:3.5 listen:piano:resume door:yard walk:w:4 listen:birds shot
pnpm play saved q mp3 door:study walk:w:3.5 listen:upload painting shot v volume:37 click:Mute master:0 shot Escape reload q v click:Unmute Escape master:0.37
```

## Compare materials

Open `/?library`, press M, choose **bench**, then press L or click **Real materials**. L toggles the comparison during this Library visit. Refresh for the painted default. Other rooms and saved worlds keep their usual look.

Replay with `pnpm play library q m click:bench shot l materials shot l shot m click:table shot`. The `materials` step waits for the model, maps and light. The printed `showroom` field reports off, loading, ready or failed. With the built server running, `node scripts/draw-calls.mjs --showroom --budget` checks twelve directions at the bench room entrance. See [assets and costs](docs/assets.md) and [CC0 credits](src/game/showroom/CREDITS.md).

## Lists and dates

Use **checklist** for tasks, **list** for plain lines and **board** for a mix. The clipboard and the plain list grow around their centre and show the remaining overflow. The clipboard counts completed tasks. A sign's words are its face: its title shows only while it has no words. A **slate** keeps the question above the chalk writing. **Upcoming** shows deadlines nearest first. Timeline, month and the desk calendar share the same [dated entries](docs/world-format.md). Arrange → Change look labels the switches that move between a desk and a wall.

In the Library each interactive room has an empty example on the left, a typical one in the centre and a crowded one on the right. After building, run `node scripts/library-check.mjs` to check contrast and the painted title of every example. It also runs with the drawing budget. The `exhibit:kind:state` step faces one example. In saved mode `dates:kind` checks refusal of an undated event and keeps one set of dates across looks. `sign:repeat` and `sign:apart` hang a titled sign whose words do or don't open with its title. `clipboard` creates a six-task list and `tick` checks the first box in its open dialog and verifies it over MCP.

```sh
pnpm play library q m click:checklist walk:w:0.6 shot exhibit:checklist:full shot exhibit:slate:empty shot exhibit:upcoming:typical shot
pnpm play saved q m click:Study dates:upcoming shot dates:timeline shot e shot Escape dates:calendar shot dates:month shot clipboard shot e tick Escape shot
pnpm play saved q m click:Study sign:repeat shot sign:apart shot
```

## Study and counters

Choose Sign in B and use E → Arrange → Change look for plaque, banner, chalk or neon. Old posters, chalkboards and journals remain in the Library and in saved worlds. See [the MCP examples](docs/mcp.md#signs-study-and-counters).

E opens a deck on its first card. Space flips it and the left and right arrows change cards. Trays show a paper at a time. Set a jar, progress bar or gauge directly, or use −1 and +1. Set a timer in whole minutes, then Start. Reset to change the length.

In saved play, `piece:kind` makes a local deck, jar, timer or tray. `revise` turns every card by keyboard, `set:N` submits the number field and `verify:field:N` checks the stored value and one player event since creation. For an authorized local test, `piece:flashcards:0` takes the first of a JSON array of decks on stdin.

```sh
pnpm play saved q m click:Study piece:flashcards shot e shot revise shot ArrowLeft shot Escape piece:jar e click:+1 verify:value:8 Escape shot piece:timer e set:12 verify:minutes:12 click:Start shot Escape shot piece:tray shot e tick click:Next shot Escape shot
```

For keyboard regression checks, `card-keys` clicks the card, turns and navigates, checks Space with Next focused and types in the answer field. `plus-three` tabs to +1 and verifies three consecutive Space presses against the stored value and three player events. `tray-ends` checks that both end stops retain focus and ignore further presses.

```sh
pnpm play saved q m click:Study piece:flashcards e card-keys Space shot ArrowRight shot Escape piece:jar e plus-three shot Escape shot piece:tray e tray-ends shot tick Escape shot
pnpm play library q exhibit:documents:full shot e shot Escape exhibit:documents:typical shot exhibit:tray:typical shot
```
