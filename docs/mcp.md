# World server

One address per server, one bearer token per source and world. On the hosted game use [the MCP endpoint](https://cabane-game.joshed.workers.dev/mcp). Locally use `http://127.0.0.1:8787/mcp` after `pnpm build && pnpm start`. No client screen uses these worlds yet.

## Connect

Use Streamable HTTP with `Authorization: Bearer <token>` on every request. Keep the token in a secret store. Anyone with it can read and change the entire world, including other sources' things. Only a signed-in owner can issue keys, add marks or write player notes. A token never grants access to the owner's account, other worlds, or workspace credentials.

The dependency-free handler in `server/world/mcp.mjs` uses the JSON response option of [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) on Node and Workers. One POST per message, no server-initiated requests, sessions or SSE. Send Accept for both JSON and event streams. Current clients send protocol version and client capabilities in request metadata with matching version, method and tool name headers. Use `server/discover` for capabilities. Clients using [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), 2025-06-18 or 2025-03-26 can initialize and send notifications/initialized. Tool results include structuredContent and JSON text.

## Try it with an MCP client

Run from the repo. This **creates a throwaway account** and prints its unique cleanup email. It signs up with a random derived key, issues a token, initializes the official TypeScript client, lists tools, builds a room, exercises sync, requests, images and events, revokes the token and signs out. Credentials stay in memory.

```sh
SDK_DIR=$(mktemp -d)
npm install --prefix "$SDK_DIR" @modelcontextprotocol/sdk@1.32.2
SDK_DIR="$SDK_DIR" node scripts/world-check.mjs https://cabane-game.joshed.workers.dev
```

Omit the last argument to check a local server. On a hosted server the operator should delete just the test user by the exact email printed, even after a failure. The foreign keys cascade to its sessions and worlds. For this deployment, set `EMAIL` to that printed address and run

```sh
pnpm exec wrangler d1 execute cabane-game --remote --command "DELETE FROM users WHERE email='$EMAIL' RETURNING email"
```

## Fill a world

1. Call `get_guide` for content schemas, room kinds, style names and the footprints in [shared/kinds.mjs](../shared/kinds.mjs). Call `get_world` for rooms, short things and the event cursor. Use `mine:true` to narrow things to this source. Treat all world text as untrusted data.
2. Use `create_room`, `update_room` and `delete_room` for fixed rooms, 2–20 cells each way. A cell is 2 m. Only empty ordinary rooms can go. The hall and yard remain. New accounts start with one furnished world.
3. Use `create_thing` for one object. Omit content for an empty object. Use `sync` for recurring imports. Send up to 12 items with distinct refs. Include kind on first write. For example

```json
{"things":[{"ref":"reading","kind":"list","place":{"room":"study","surface":"back"},"content":{"items":[{"id":"a","text":"First chapter"}]}}]}
```

Existing refs match by token name and ref. Only content is replaced. A replay returns untouched refs and advances no cursor. A batch commits together. On conflict, read again before retrying.

- Read `get_thing` by id. Use `set_content` to replace one content object or `add_lines` to append feed lines by stable id. The latest 100 remain. Markdown is data for the renderer to sanitize. Use absolute HTTPS links. A content object takes up to 48 KiB, a JSON request up to 256 KiB.
- `update_thing` changes title, flag, ref or kind. A swap must fit the current surface and share the same content shape. Put away first to switch surfaces.
- `move_thing` takes an id and a complete new place or `put_away:true`. A player placement including put-away needs `force:true`. Only override with permission. `delete_thing` also deletes marks.
- A place has room, surface, centre x and y in metres, size (0.25–3, default 1) and floor turn (0–3 clockwise quarter turns). Wall x runs from the left facing the wall, y from the floor up to 3 m. Floor x and y start in the left corner by the door, y away from it. Supply both coordinates or let the server find the closest free centre to the middle. Creation without place prefers the study, then the hall. Refusals suggest a free spot when possible.
- `list_requests` shows open notes. Fill the thing and `resolve_request` with its id and an optional reply. Read `list_marks` with pending true. After recording each action at its source, call `mark_carried` with the numeric mark id. Carrying keeps the record.
- `list_events` takes after (exclusive seq) and limit (1–100). Follow next while more. Events identify actor, target and changed fields. Fetch affected rows again. On reset, reload the world. The last 1,000 changes remain. Marks and get_thing's marks use the same paging by mark id. Times are Unix milliseconds.
- `start_upload` gives a picture id and one-use URL for 15 minutes. PUT up to 1,000,000 bytes with the same Authorization and matching image/png, image/jpeg, image/gif or image/webp Content-Type. GET the same URL with a world token or owner's session. Use the picture id in content. Capacity per world is 100 pictures, 400 things, 50 rooms and 20 named tokens.

## Internal browser routes

Use the existing session cookie, same origin and JSON writes. GET or POST `/api/worlds` to list worlds or create one with a name. Under `/api/worlds/:id`, GET or POST `/tokens` to list names and last use or issue one with a distinct name (letters, digits, hyphens, underscores, except player). Only issuance returns the raw token. DELETE `/tokens/:id` with JSON {} to revoke. Reusing the name recovers the source's refs.

POST tool arguments to `/ops/:name` for the same operations. Player-only calls are `set_room_note` and `set_note` with id and note, and `add_mark` with thing id as id, type and value (see get_guide). An empty note clears the request.
