# The level format

The game draws what a workspace writes. A **level** is a JSON file kept in the workspace: the rooms, what each holds, how each looks, and what hangs in the hall. Whoever keeps the file designs the level. A running game looks at it every 15 seconds and redraws when it has changed, keeping the player where they stand.

The level says *what* and may hint *where*. The game decides the exact spot: a room's **kind** gives it a shape and a set of **slots** (wall faces, floor cells, corners), and widgets are handed slots in the level's order.

Two files, both optional. The paths are defaults, and both are settings on the game's start screen.

| File | Default path | Holds |
| --- | --- | --- |
| The level | `/game/world.json` | The rooms in order, the hall, and any room written inline. |
| A room file | `game.json` in a Cabane room's folder | What that one Cabane room adds. The level can say the same things about the room, and wins where both do. |

With neither file, every Cabane room the token can read becomes a game room holding what every room has: its charter (`ABOUT.md`), its chat, its conversations, and an easel if the room has a page (`index.html`).

## The level: `/game/world.json`

```json
{
  "version": 2,
  "name": "My cabin",
  "hall": {
    "style": "cabin",
    "widgets": [
      { "type": "board", "title": "Don't miss", "pins": [{ "kind": "todo", "text": "Renew the passport", "due": "2027-01-15" }] },
      { "type": "mailbox" }
    ]
  },
  "rooms": [
    { "cabaneRoom": "study", "name": "The study", "kind": "study" },
    { "cabaneRooms": "*" },
    { "file": "/game/gallery.json" },
    { "id": "cellar", "name": "Cellar", "style": "stone", "widgets": [] }
  ]
}
```

| Field | |
| --- | --- |
| `name` | The cabin's name. Default: the workspace's. |
| `hall` | What hangs in the hall: a list of widgets, or `{ "style", "widgets" }`. Wall widgets only. They hang in the foyer, the stretch of hall beside the player as they walk in, which grows to fit them; the welcome note follows them. Without `hall`, the hall holds a mailbox. |
| `rooms` | The rooms, in order along the hall. Without it, the level behaves as `[{ "cabaneRooms": "*" }]`. |

| Room entry | Makes |
| --- | --- |
| `{ "cabaneRoom": "slug" }` | That Cabane room, with its room file if it has one. Other fields here override the file's. |
| `{ "cabaneRooms": "*" }` | Every Cabane room not named elsewhere in the list. |
| `{ "file": "/path.json" }`, or a bare path | A room written in a file anywhere in the workspace, in the room shape below. |
| `{ "id", "name", ... }` | A room written inline, in the room shape below. A game room doesn't have to be a Cabane room. |

Keys the game doesn't know are ignored, so a level can carry notes for its own keeper (`"derived": true`, `"sources": [...]`, `"curated": "..."`).

## A room

The same shape in a room file, a file room, or inline.

```json
{
  "name": "Office",
  "kind": "room",
  "style": { "base": "parlour", "wall": "panels", "wallColour": "#5b4636", "floor": "carpet", "light": "bright" },
  "decor": ["window", { "type": "plant", "place": "back" }, { "type": "rug", "colour": "#7a2f35" }],
  "widgets": [
    { "type": "chart", "title": "Pages read", "values": [12, 30, 22, 41], "size": "large" },
    { "type": "documents", "folder": "/papers", "place": "centre" }
  ]
}
```

| Field | |
| --- | --- |
| `id`, `name` | `name` is shown above the door. For a Cabane room, both default to the room's. |
| `kind` | The room's shape and slots: see below. Default `room`. |
| `style` | How it looks: a preset's name, or an object. Default: the kind's own, or one picked from the room's id, the same every time. |
| `widgets` | What can be used, most important first. |
| `decor` | What is only there to be seen. |
| `furnish` | `false` leaves out the furniture a kind brings. |
| `standard` | Cabane rooms only: `false` leaves out the charter, chat, conversations and page. |

### Kinds

| `kind` | Shape | Slots, in the order they're handed out | Comes with |
| --- | --- | --- | --- |
| `room` | As small and square as holds everything: 3×3 cells (6 m × 6 m) up to 12×8. | The back wall from its middle outwards, the side walls from the back, then the door wall. Floor widgets from the middle of the room. | Nothing. |
| `gallery` | Long and shallow: 3 cells deep, as wide as its pictures need. | The back wall, then the door wall. The short end walls only when a widget asks, or the room can't grow. Floor widgets beside the way in. | Benches down the middle. Style `gallery`. |
| `study` | At least 4×4. | As `room`; floor widgets line up across the room, facing the door. | A rug, and a bookshelf either side of the door. Style `study`. |

A wall face is 2 m wide and takes one widget. A room holds up to 39 faces; past that, the last widgets are left out and the map says which.

### Place and size

Optional on every widget and every piece of decor:

- `"place"`: `back`, `left`, `right`, `front` or `centre`, as seen on walking in. For a wall widget it names the wall; for a floor widget, the part of the floor. Widgets that name a place choose first; the rest take the best slots left, in order. A room grows until each can have what it asked. In the hall, `left` and `right` are the foyer's walls and `back` is the far end.
- `"size"`: `large` or `small`, for the types that have two sizes (`painting`, `board`, `chart`). A large widget takes two faces side by side, 4 m of wall.

When a widget can't go where it asked, it goes where there's room, and the map's notes say so.

### Style

A style is a preset, or a preset with parts changed.

| Preset | Walls | Floor | Ceiling |
| --- | --- | --- | --- |
| `cabin` | logs | boards | beams |
| `study` | green wallpaper over wood panels | dark boards | flat |
| `gallery` | pale plaster | parquet | flat |
| `stone` | stone blocks | flagstones | flat |
| `workshop` | brick | concrete | beams |
| `parlour` | red wallpaper over cream panels | checker | flat |

| Field | Values |
| --- | --- |
| `base` | The preset the rest is filled in from. |
| `wall` | `logs`, `brick`, `stone`, `plaster`, `wallpaper`, `panels` |
| `floor` | `boards`, `parquet`, `flagstones`, `checker`, `concrete`, `carpet` |
| `ceiling` | `beams`, `flat` |
| `wallColour`, `floorColour`, `ceilingColour` | A `#rrggbb` for that surface. |
| `trim` | Skirting, panelling under wallpaper, mortar between bricks, window frames. |
| `wood` | Frames and furniture. |
| `accent` | The room's colour on the map, and the border of its door sign. |
| `light` | `warm` (default), `cool`, `bright`, `dim`: the colour and strength of the room's lamps. |

### Decor

`"decor"` is a list of names, or objects with `type` and optionally `place` and `colour`.

| `type` | Goes | `colour` sets |
| --- | --- | --- |
| `plant` | In a corner. | Its pot. |
| `lamp` | In a corner. A standing lamp whose shade glows. | Its shade. |
| `rug` | Flat in the middle of the floor. One per room. | Its wool. |
| `bench` | On a floor cell. | |
| `bookshelf` | Against a wall face. | |
| `window` | On a wall face. Its sky follows the player's own clock: day, dusk or night. | |

A bookshelf, a window or a bench takes a slot a widget could have had, so widgets are placed first. Decor the game doesn't know is left out, with a note.

## The widget library

Every widget has a `type`. Optional on all of them: `id` (stable across edits; otherwise its position in the list), `label` (what the prompt says; default: its `title`), `place` and `size`.

A **bound** widget points at live workspace data, read when the player uses it. A **prepared** widget carries its content in the level, written by whoever keeps it.

### To read

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `sign` | wall, two sizes | `text`, `look` (`plaque`, `banner`, `chalk`, `neon`), `colour`, `detail` (Markdown) | Words on the wall, set as large as fit: a painted board, a cloth on a rod, a slate, or a light. A line break in `text` is a line break on the sign. `colour` is a `#rrggbb` for the board, cloth or slate, or for a neon's light. Using it opens `detail`. See "Words in the room". |
| `note` | wall | `text` (Markdown) or `file` (a path), `title` | A sheet of paper. Prepared, or bound to a file. A note with `text` shows the start of it on the paper. |
| `board` | wall, large by default | `title`, `pins`, `results` | A bulletin board: post-its, todos and photos on cork. See below. |
| `documents` | floor | `folder` (every text file in it, newest first) and/or `files: [{ file, title }]`, `limit` (default 12) | A desk with the papers on it; the stacks grow with the count. Bound. |
| `list` | wall | `title`, `items`: strings or `{ text, detail, done }` | A plain checklist, its first six lines written on the sheet. Prepared. |
| `page` | floor | `path`, `title` | An easel. A link out to a Cabane page: the game doesn't draw HTML. |

### To look at

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `painting` | wall, two sizes | `image` (a workspace path or an `https://` address), `title`, `caption` | One framed picture. |
| `gallery` | wall | `folder` (every image in it) and/or `images: [{ image, title, caption }]`, `limit` (default 24) | One painting per image. Bound: add a file to the folder and a painting appears. |

### To check at a glance

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `gauge` | wall | `label`, `value`, `max`, `unit`, `detail` (Markdown) | A dial. |
| `chart` | wall, two sizes | `title`, `values` with optional `labels`, or `points: [{ label, value }]`; `unit`, `draw` (`line` or `bars`), `goal`, `detail` | A framed chart, with the latest figure beside its title. At least two values. |
| `mailbox` | wall | `target` (a person's `@handle`; default: everyone's) | The exchanges waiting for an answer. Its flag is up when there are any. Bound. |

### To do

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `flashcards` | floor | `title`, `cards: [{ front, back, hint, image }]`, `results` | A lectern with a deck. |
| `quiz` | floor | `title`, `questions: [{ prompt, options, answer, explain, image }]`, `results` | A plinth. `answer` is the index of the right option, from 0. |

### Live from Cabane

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `chalkboard` | wall | `chat: { "room": slug }` or `conversation: id` | The last 30 messages. |
| `notebooks` | floor | `conversations: { "room": slug, "limit": 12 }` | A table with a notebook per conversation. |

Anything else is a crate on the floor. Using it shows what the file said, so a level can be written ahead of the game.

### The board

```json
{ "type": "board", "title": "Don't miss", "results": "/resources/game/ticked.csv",
  "pins": [
    { "kind": "todo", "text": "Renew the passport", "due": "2027-01-15", "urgent": true,
      "detail": "The form is filled in. **Two photos** still to take.", "file": "/resources/paperwork/passport.md" },
    { "text": "Léa's recital is Saturday", "colour": "pink" },
    { "kind": "photo", "image": "/resources/pictures/harbour.jpg", "text": "Last summer" },
    "A bare string is a post-it too"
  ] }
```

| Pin field | |
| --- | --- |
| `kind` | `note` (a post-it), `todo` (with a box to tick) or `photo`. Default: `todo` when `done` is given, `photo` when there's only an `image`, else `note`. |
| `text` | What's written on the post-it in the room. A few words are written large; up to about twenty are written smaller to fit; past that the end is cut. |
| `detail` | The rest, in Markdown. Read in the panel. |
| `colour` | `yellow`, `pink`, `green`, `blue`, `orange`, `white`. Default: they take turns. |
| `urgent` | `true` gives it a red pin and a red edge, and puts a marker above the board. |
| `due` | A date. The panel says how far off it is; from two days before, the pin turns red by itself. |
| `done` | `true` shows a todo ticked and faded. |
| `image` | A photo's picture. |
| `file`, `conversation` | Where it came from: a workspace path or a conversation id, linked from the panel. |

A large board shows up to 10 pins on the wall and a small one 6; the panel shows them all. The order is the level's.

With a `results` path, ticking a todo in the panel appends a line to that file, as an activity does. That is how the level's keeper learns what was done.

### Words in the room

A room can be read without opening anything. What's written in the level is painted where it hangs:

| | What shows in the room | How much |
| --- | --- | --- |
| `sign` | All of `text`, as large as fits. | One face (1.7 m) reads from across a room at up to about 6 words; `"size": "large"` (3.6 m) at up to about 12. More words are set smaller, down to a floor, and then cut. |
| `board` | Each pin's `text`. | About 20 words a post-it. |
| `note` | Its title and the start of `text`, Markdown marks removed. | About 60 words; the panel has the rest. A note bound to a `file` shows ruled lines until it's opened. |
| `list` | Its title and items. | Six lines, each cut to the sheet's width. |
| `chart`, `gauge` | The title and the latest figure. | |

```json
{ "type": "sign", "look": "neon", "colour": "#7fe0ff", "text": "Open late", "place": "front" }
{ "type": "sign", "look": "chalk", "size": "large", "text": "This week\nThe passé composé", "detail": "What the cards on the lectern cover, and why." }
```

In the pixel pictures (Chunky, Retro) only large lettering can be read; small writing is there to be opened.

## Results

A widget with a `results` path appends one line per answer to that file when its panel closes, creating the file if it's missing:

```csv
date,widget,item,result
2026-12-09T22:16:47.555Z,practice/0-flashcards,la cabane,known
2026-12-09T22:17:05.036Z,practice/1-quiz,"In a built-up area, the speed limit is…",wrong: 30 km/h
2026-12-10T08:02:11.120Z,hall/0-board,Renew the passport,done
```

`widget` is the room's id and the widget's `id`. `result` is `known` or `again` for a card, `right` or `wrong: <the option picked>` for a question, `done` or `not done` for a todo. Whoever prepares tomorrow's level reads this file.

## How a change reaches a running game

Every 15 seconds the game asks Cabane for the hash of each level file: the level itself, every Cabane room's room file (whether or not it exists yet), and every file room. That is one small request. When a hash has changed it reads the world again and redraws, and the player stays in the room they were in. Every two minutes it reads the world again anyway, for what no level file says: a new Cabane room, a new conversation, new mail, a new image in a gallery's folder.

## Bad data

Nothing in a level can stop the game. A widget with an unknown type or a missing field becomes a crate. An unknown kind is a plain room, an unknown preset or material falls back to the default, and unknown decor is left out. Each of these, and every widget that was moved or didn't fit, is listed under the map (`M`), as notes for whoever wrote the level.

## Adding to the game

**A widget type:**

1. Its fields and how to read them: `src/world/schema.ts` (a type in `WidgetBody`, an entry in `WIDGETS`, a case in `normalizeWidget`).
2. What it looks like in the room: a component in `src/game/widgets.tsx`, added to `VIEW`. It is given `p.span`, the faces it got.
3. What opens when it's used: a panel in `src/ui/panels.tsx`, added to `Panel`.
4. An example in `scripts/make-demo-workspace.mjs`, so the demo and the tests cover it, and a row in the tables above.

**A kind:** an entry in `KINDS` (`schema.ts`) and in `KIND` (`src/world/layout.ts`): its sizes, its wall order, how it ranks floor cells, and in `furnish` whatever it brings.

**Decor:** an entry in `DECOR` and `DECOR_MOUNT` (`schema.ts`), and a component in `src/game/decor.tsx`.

**A material or preset:** its name in `src/world/style.ts`, and for a material a painter in `src/game/textures.ts`.
