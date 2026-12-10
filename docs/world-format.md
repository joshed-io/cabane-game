# The world format

The game draws what a workspace writes. Two kinds of file, both optional, both JSON, both kept in the workspace by whoever keeps the room up to date.

With neither file, every Cabane room the token can read becomes a game room holding what every room has: its charter (`ABOUT.md`), its chat, its conversations, and an easel if the room has a page (`index.html`).

The paths below are defaults. Both are settings on the game's start screen.

## The room file: `game.json` in a room's folder

What one Cabane room adds to its game room. Its widgets come first, so they get the wall facing the door; the standard four follow.

```json
{
  "theme": "study",
  "widgets": [
    { "type": "flashcards", "title": "Today's words", "results": "/rooms/study/reviews.csv",
      "cards": [{ "front": "la cabane", "back": "the cabin", "hint": "Where you are standing." }] },
    { "type": "gauge", "label": "Streak", "value": 12, "max": 30, "unit": "days" }
  ]
}
```

| Field | |
| --- | --- |
| `name` | Shown above the door. Default: the Cabane room's name. |
| `theme` | `cabin`, `study`, `gallery`, `stone`, `workshop` or `parlour`. Default: picked from the room's id, the same every time. |
| `standard` | `false` leaves out the charter, chat, conversations and page. |
| `widgets` | The list below. |

## The index: `/game/world.json`

The list of game rooms, in order along the hall. A game room doesn't have to be a Cabane room.

```json
{
  "version": 1,
  "name": "My cabin",
  "rooms": [
    { "cabaneRoom": "study", "name": "The study" },
    { "cabaneRooms": "*" },
    { "file": "/game/gallery.json" },
    { "id": "cellar", "name": "Cellar", "theme": "stone", "widgets": [] }
  ]
}
```

| Entry | Makes |
| --- | --- |
| `{ "cabaneRoom": "slug" }` | That Cabane room, with its room file if it has one. Other fields here override the file's. |
| `{ "cabaneRooms": "*" }` | Every Cabane room not named elsewhere in the list. |
| `{ "file": "/path.json" }`, or a bare path | A room written in a file anywhere in the workspace, in the room-file shape plus `id` and `name`. |
| `{ "id", "name", "widgets" }` | A room written inline. |

Without a `rooms` list, the index behaves as `[{ "cabaneRooms": "*" }]`.

The index can also say what hangs in the hall, as `"hall": [ ...widgets ]`: up to three wall widgets, beside the welcome note. Without it, the hall holds a mailbox.

## Widgets

Every widget has a `type`. Optional on all of them: `id` (stable across edits; otherwise its position in the list) and `label` (what the prompt says).

A **bound** widget points at live Cabane data, read when the player uses it. A **prepared** widget carries its content in the file, written by whoever keeps the file.

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `note` | wall | `text` (Markdown) or `file` (a path), `title` | Prepared or bound. A sheet of paper. |
| `chalkboard` | wall | `chat: { "room": slug }` or `conversation: id` | Bound. The last 30 messages. |
| `notebooks` | floor | `conversations: { "room": slug, "limit": 12 }` | Bound. A table with a notebook per conversation. |
| `gallery` | wall | `folder` (every image in it) and/or `images: [{ image, title, caption }]`, `limit` (default 24) | Bound. One painting per image. |
| `painting` | wall | `image` (a path or an `https://` address), `title`, `caption` | Prepared. |
| `gauge` | wall | `label`, `value`, `max`, `unit`, `detail` (Markdown) | Prepared. A dial. |
| `list` | wall | `title`, `items`: strings or `{ text, detail, done }` | Prepared. A corkboard. |
| `flashcards` | floor | `title`, `cards: [{ front, back, hint, image }]`, `results` | Prepared. A lectern. |
| `quiz` | floor | `title`, `questions: [{ prompt, options, answer, explain, image }]`, `results` | Prepared. `answer` is the index of the right option, from 0. |
| `mailbox` | wall | `target` (a person's `@handle`; default: everyone's) | Bound. The exchanges waiting for an answer. Its flag is up when there are any. |
| `page` | floor | `path`, `title` | A link out to a Cabane page. The game doesn't draw HTML. |
| anything else | floor | | A crate. Using it shows what the file said. |

A room grows to fit its widgets, up to 39 on the walls. Past that, the last ones are left out and the console says which.

## Results

An activity with a `results` path appends one line per answer to that file when it ends, or when the player leaves early, creating the file if it's missing:

```csv
date,widget,item,result
2026-12-09T22:16:47.555Z,practice/0-flashcards,la cabane,known
2026-12-09T22:17:05.036Z,practice/1-quiz,"In a built-up area, the speed limit is…",wrong: 30 km/h
```

`widget` is the room's id and the widget's `id`. `result` is `known` or `again` for a card, `right` or `wrong: <the option picked>` for a question. Whoever prepares tomorrow's cards reads this file.

## Adding a widget type

1. Its fields and how to read them: `src/world/schema.ts` (`WidgetBody`, `MOUNT`, `normalizeWidget`).
2. What it looks like in the room: a component in `src/game/widgets.tsx`, added to `VIEW`.
3. What opens when it's used: a panel in `src/ui/panels.tsx`, added to `Panel` and `VERB`.
4. An example in `scripts/make-demo-workspace.mjs`, so the demo and the tests cover it.
