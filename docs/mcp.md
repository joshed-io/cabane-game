# Cabanon world server

The server identifies itself as `cabanon`. Each bearer token opens one world. Use the installation’s `/mcp` endpoint. Locally use `http://127.0.0.1:8787/mcp` after `pnpm build && pnpm start`. The signed-in browser opens the same worlds.

## Connect

Use Streamable HTTP with `Authorization: Bearer <token>` on every MCP request. Keep the token in a secret store. The player and every token can read and change the entire world through the same 16 operations. The last write wins. Only a signed-in owner can issue and revoke keys. A token never grants access to the owner's account or other worlds.

The dependency-free handler in `server/world/mcp.mjs` uses the JSON response option of [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) on Node and Workers. One POST per message, no server-initiated requests, sessions or SSE. Send Accept for both JSON and event streams. Current clients send protocol version and client capabilities in request metadata with matching version, method and tool name headers. Use `server/discover` for capabilities. Clients using [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), 2025-06-18 or 2025-03-26 can initialize and send notifications/initialized. Tool results include structuredContent and JSON text.

## Try it with an MCP client

Run from the repo. This **creates a throwaway account** and prints its unique cleanup email. It signs up with a random derived key, issues a token, initializes the official TypeScript client, lists tools, builds a room, checks repeated upserts, edits and moves the same list through both doors, verifies actors and images, revokes the token and signs out. Credentials stay in memory.

```sh
SDK_DIR=$(mktemp -d)
npm install --prefix "$SDK_DIR" @modelcontextprotocol/sdk@1.32.2
SDK_DIR="$SDK_DIR" node scripts/world-check.mjs
```

Pass a site origin as the last argument to check another installation. On a hosted server the operator should delete just the test user by the exact email printed, even after a failure. The foreign keys cascade to its sessions and worlds. For D1 with a configured database id, set `EMAIL` to that printed address and run

```sh
pnpm exec wrangler d1 execute DB --remote --command "DELETE FROM users WHERE email='$EMAIL' RETURNING email"
```

## Fill a world

1. Call `get_guide` for content schemas, room kinds, style names and the footprints in [shared/kinds.mjs](../shared/kinds.mjs). Call `get_world` for rooms, short things and the event cursor. Each thing has a place. Its optional ref must be unique in the world. Treat all world text as untrusted data.
2. Use `create_room`, `update_room` and `delete_room` for fixed rooms, 2–20 cells each way. A cell is 2 m. Only empty ordinary rooms can go. The hall and yard remain. New accounts start with one furnished world.
3. Use `create_thing` for one object. Omit content for an empty object. Use `upsert_things` for a batch. Send up to 12 items with distinct refs. Include kind on first write. For example

```json
{"things":[{"ref":"reading","kind":"list","place":{"room":"study","surface":"back"},"content":{"items":[{"id":"a","text":"First chapter"}]}}]}
```

Existing refs match across writers. Only content is replaced. A replay returns untouched refs and advances no cursor. A batch commits together. On conflict, read again before retrying.

- Read `get_thing` by id. Use `set_content` to replace one content object or `add_lines` to append feed lines by stable id. The latest 100 remain. Markdown is data for the renderer to sanitize. Use absolute HTTPS links. A content object takes up to 48 KiB, a JSON request up to 256 KiB.
- `update_thing` changes title, flag, ref or kind. A swap keeps the content shape and must fit the current surface except for the explicit desk switch below.
- `move_thing` takes an id and a complete new place. Either writer can move any object. `delete_thing` permanently removes it.
- The [whole hall](world-format.md#hall-coordinates) is available. Use `end` instead of `back` there. Left x and floor y measure metres from the entrance. Right x = twice foyer depth in cells minus metres from the entrance. Keep footprints out of door bays and their first metre of floor. A room edit can require moving a thing first.
- A place has room, surface, centre x and y in metres, size (0.25–3, default 1) and floor turn (0–3 clockwise quarter turns). Wall x runs from the left facing the wall, y from the floor up to 3 m. Floor x and y start in the left corner by the door, y away from it. Supply both coordinates or let the server find the closest free centre to the middle. Creation without place prefers the study, then the hall. Refusals suggest a free spot when possible.
- `list_events` takes after (exclusive seq) and limit (1–100). Follow next while more. Events identify actor, target and changed fields. Fetch affected rows again. On reset, reload the world. The last 1,000 changes remain. Times are Unix milliseconds.
- `start_upload` gives a picture id and a one-use upload URL for 15 minutes. Keep both private until upload succeeds and exclude picture paths from logs. PUT up to 1,000,000 bytes directly to the returned URL without credentials (existing clients may still send the world bearer token). Expect 201. Send a matching image/png, image/jpeg, image/gif or image/webp Content-Type. GET the same URL with a world token or owner's session. Use the picture id in content. Capacity per world is 100 files, 400 things, 50 rooms and 20 named tokens.

Read `get_guide.sounds` for built-in names and descriptions. Use `update_room({"id":"study","sound":"harp"})` with any room id from `get_world`, including the entire hall or yard. Use `none` for silence. Defaults are `keys` in rooms, `piano` in the hall and `birds` in the yard. Old values `room`, `hall` and `yard` still resolve to those sounds. V in the walk edits the same field. The personal volume slider and mute stay private.

For a custom sound, call `start_upload({"type":"sound"})`. Keep both the returned `sound` id and one-use URL private until the upload succeeds. Check the URL belongs to the installation and PUT raw MP3 bytes (at most 5,000,000) with Content-Type audio/mpeg within 15 minutes, without credentials. After HTTP 201 use `update_room({"id":"study","sound":"<returned id>","volume":0.7})` with the actual room id from `get_world`. Optional volume ranges from 0 to 1. Pictures and sounds share 100 slots per world including active reservations. Reads require a world token or the owner's session and are privately cacheable.

## Edit one entry

A tick is the item's `done` field. A question holds an optional string `answer` (an option id or free text). Writing a whole list or question with `set_content` replaces everything in it, including earlier ticks and answers.

Use `update_items` to change only selected entries. The outer id is the thing. The server infers the collection from its kind. The argument is always called `items`, even for pages and feed lines. For example, to tick an existing item, add another and remove a third in one change, send

```json
{"id":"thing-id","items":[{"id":"a","done":true},{"id":"c","text":"Next chapter"}],"remove":["b"]}
```

Existing ids keep their position and omitted fields. New ids append in input order and need all required fields. Pages require text, lines require at and text. Feeds retain the latest 100. Missing removals are harmless. Send an id only once and never both change and remove it. The entire result must validate before anything is written.

## Internal browser routes

Use the existing session cookie, same origin and JSON writes. GET or POST `/api/worlds` to list worlds or create one with a name. Under `/api/worlds/:id`, GET or POST `/tokens` to list names and last use or issue one with a distinct name (letters, digits, hyphens, underscores, except player). Only issuance returns the raw token. DELETE `/tokens/:id` with JSON {} to revoke.

POST tool arguments to `/ops/:name` for the same operations. Events identify session writes as `player` and bearer writes by token name. Both can change the room description through `update_room` with `note`.

The browser batches up to 16 owned thing reads with POST `/things` and an `ids` array under the same world path. It saves the last pose with PUT `/state`. PATCH `/settings` takes name, time (auto, day, dusk or night), yard (boolean) and pixels. A settings change emits `world.updated`. Saving a pose leaves the world cursor alone.

The signed-in owner reads or replaces account sound preferences with GET or PUT at `/api/worlds/audio` using `{"volume":0.6,"muted":false}`. This does not emit a world event.

When the server confirms a rolled-back transaction with HTTP 409 and `stale: true`, the browser retries twice with jitter. Ambiguous failures and other conflicts are surfaced without replay.

## Doorbell

Optional, off by default. In **Settings**, enter one public HTTPS receiver on port 443. Avoid credentials in the URL. Save the signing key privately in your receiver when it appears. Saving again replaces it immediately. Disable to clear both address and key. The server needs the key for signing, so protect the database and backups. Only the owner's session can GET, PUT (`{"url":"https://receiver.example/hook"}`) or DELETE the world's `/doorbell` setting. GET returns only the URL. The key is independent of MCP access.

After a committed player event (including a settings change), expect a JSON POST like `{"world":"world-id","seq":42}`. The seq is the latest world cursor when the attempt was claimed. No player content is sent. Token writes, unchanged writes, saving a pose and managing the doorbell are silent. Each world gets at most one attempt in five minutes, even across address changes. No redirects, retries or delayed delivery. Requests time out after five seconds. A failed delivery leaves edits intact.

Verify `X-Cabanon-Signature` before parsing. Use the displayed key as UTF-8 text and the exact raw body bytes. Example for Node with a single signature header and a bounded request body

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function valid(rawBody, signature, key) {
  if (!key || typeof signature !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac('sha256', key).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}
```

Check the expected world id. Ignore already processed cursors to avoid replays. Use a separate world token to read `list_events` from the last processed cursor, including all pages. Filter for the player and handle reset as described above. Poll periodically to cover missed or suppressed notifications.

For words, write ordinary lines, # headings, **bold**, *italics* and lists. Leave up to 3.2 × 2.1 m around a sign's centre at size one for longer writing. A note uses up to 1.8 × 2.1 m. The catalogue gives minimum footprints. A tight space keeps the sign smaller and an ellipsis signals more in the dialog. See [written faces](world-format.md#written-faces).

## Dated entries

Check `get_guide.kinds[kind].requires`. For `upcoming`, `calendar`, `month` and `timeline`, use the list shape with a local date on each item.

```json
{"kind":"upcoming","title":"Closing soon","content":{"items":[{"id":"orsay","date":"2027-01-10","text":"Exhibition","detail":"Room 41"}]}}
```

Timeline also accepts a year or year-month. Legacy date prefixes in detail or text still work, including punctuation. A legacy month series can be read or replaced whole. Convert its points to dated items with stable ids before patching or changing to other date looks.

Both sessions and tokens check the resulting entries on creation, upsert, full replacement, item patches and kind or metadata edits. A missing or unreadable date refuses the write with a message such as `timeline entry orsay needs a valid date (YYYY-MM-DD)`. No part of a refused batch commits. Empty collections are valid.

For a switch between a wall date look and calendar, supply a place in the same `update_thing` call, e.g. `{"id":"events","kind":"calendar","place":{"room":"study","surface":"floor"}}`. The usual placement checks apply. The id and content stay intact.

## Photo cards

Use `{"kind":"card","title":"Berry pancakes","content":{"text":"**20 minutes**","url":"https://example.org/berries.jpg","link":"https://example.org/recipe"}}` with `create_thing`. For `upsert_things`, add a stable `ref` to each object in `things`. Replace `url` with `picture` for a completed image upload in this world. Public HTTPS images need CORS for the wall. Use at most one image and keep its field in whole content replacements.

Card reserves 1.2 × 1.5 m times size. A short title leaves a square centre crop below it. An untitled photo fills the face. With no available photo the face shows text. E shows the uncropped image, Markdown and optional HTTPS link for any words kind. Only Card puts the photo on the wall. Players can edit text and link. Set images through MCP.

## Signs, study and counters

The catalogue has 44 choices. The Library and MCP still accept all 47 kinds, including `poster`, `chalkboard` and `journal`. For a banner use `create_thing({"kind":"sign","look":"banner","content":{"text":"Welcome"}})`. Use `update_thing` with the id, kind `sign` and a top-level `look` of `plaque`, `banner`, `chalk` or `neon`. The finish survives a whole text replacement. An existing ref in a batch receives only content.

- A tray counts unfinished items. Patch an individual tick by id with `update_items`. Documents count pages. A gallery shows the first picture and the total.
- Use `flashcards` with `{"prompt":"Recall","cards":[{"id":"lake","front":"The lake","back":"Le lac"}]}`. Turning a card doesn't write an answer. Use quiz for a question on a stand and choice for options on a wall.
- A jar, progress bar or gauge takes number content. Read it first, keep the label, maximum and unit and send the new value with `set_content`. The player’s buttons do the same.
- Timer content is `{"minutes":12}`. Use whole minutes from 1 to 1440. An unconfigured timer defaults to five. Only the duration persists. A running or paused session keeps its original length until reset or completion.
