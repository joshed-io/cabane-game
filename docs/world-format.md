# The level format

The game draws what a workspace writes. A **level** is a JSON file kept in the workspace: the rooms, what each holds, how each looks, and what hangs in the hall. Whoever keeps the file designs the level. A running game looks at it every 15 seconds and redraws when it has changed, keeping the player where they stand.

**The level decides everything that exists.** A room is in the cabin because the level wrote it, and it holds what the level put in it, nothing more. The game reads the level and the files it names. Beyond those, it reads from Cabane only what a widget points at: an image, a file, a folder, a conversation. It never asks Cabane for its list of rooms.

The level says *what* and may hint *where*. The game decides the exact spot: a room's **kind** gives it a shape and a set of **slots** (wall faces, floor cells, corners), and widgets are handed slots in the level's order.

| File | | Holds |
| --- | --- | --- |
| The level | `/game/world.json` by default, a setting on the start screen | The hall, the rooms in order, and any room written inline. |
| A room file | Anywhere, named by the level with `{ "file": ... }` | One room. A Cabane room's own `game.json`, in its folder, is the usual place: the level names it like any other. |

With no level, the cabin is an empty hall, and the map says why.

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
    { "file": "/rooms/study/game.json", "name": "The study" },
    { "file": "/game/gallery.json" },
    { "id": "cellar", "name": "Cellar", "style": "stone", "widgets": [] }
  ]
}
```

| Field | |
| --- | --- |
| `name` | The cabin's name. Default: the workspace's. |
| `hall` | What hangs in the hall: a list of widgets, or `{ "style", "widgets" }`. Wall widgets only. They hang in the foyer, the stretch of hall beside the player as they walk in, which grows to fit them; the welcome note follows them. Without `hall`, the hall holds only the welcome note. |
| `rooms` | The rooms, in order along the hall. |
| `outside` | The yard, the front door and the sky. See "Outside" below. Without it, the hall has no way out. |

| Room entry | Makes |
| --- | --- |
| `{ "file": "/path.json" }`, or a bare path | A room written in a file anywhere in the workspace, in the room shape below. Other fields in the entry override the file's: `{ "file": "/rooms/french/game.json", "id": "french" }`. Without an `id`, a file called `game.json` takes its folder's name and any other file its own. |
| `{ "id", "name", ... }` | A room written inline, in the room shape below. |

**From the first format,** and no longer read: `{ "cabaneRooms": "*" }` (every Cabane room) adds nothing; `{ "cabaneRoom": "slug" }` is read as `{ "file": "/rooms/slug/game.json", "id": "slug" }`, or as the entry alone when there's no such file; a room's `"standard"` is ignored. A level that has them still loads, and the map's notes say which to rewrite.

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
| `id`, `name` | `name` is shown above the door. |
| `kind` | The room's shape and slots: see below. Default `room`. |
| `style` | How it looks: a preset's name, or an object. Default: the kind's own, or one picked from the room's id, the same every time. |
| `widgets` | What can be used, most important first. |
| `decor` | What is only there to be seen. |
| `furnish` | `false` leaves out the furniture a kind brings. |

### Kinds

| `kind` | Shape | Slots, in the order they're handed out | Comes with |
| --- | --- | --- | --- |
| `room` | As small and square as holds everything: 3×3 cells (6 m × 6 m) up to 12×8. | The back wall from its middle outwards, the side walls from the back, then the door wall. Floor widgets from the middle of the room. | Nothing. |
| `gallery` | Long and shallow: 3 cells deep, as wide as its pictures need. | The back wall, then the door wall. The short end walls only when a widget asks, or the room can't grow. Floor widgets beside the way in. | Benches down the middle. Style `gallery`. |
| `study` | At least 4×4. | As `room`; floor widgets line up across the room, facing the door. | A rug, and a bookshelf either side of the door. Style `study`. |

A wall face is 2 m wide and takes one widget. A room holds up to 39 faces; past that, the last widgets are left out and the map says which.

### Place and size

Optional on every widget and every piece of decor:

- `"place"`: `back`, `left`, `right`, `front` or `centre`, as seen on walking in. For a wall widget it names the wall; for a floor widget or a thing on a table, the part of the floor. Widgets that name a place choose first; the rest take the best slots left, in order. A room grows until each can have what it asked. In the hall, `left` and `right` are the foyer's walls and `back` is the far end.
- `"size"`: `large` or `small`, for the types that have two sizes (`painting`, `board`, `chart`, `sign`). A large widget takes two faces side by side, 4 m of wall.

When a widget can't go where it asked, it goes where there's room, and the map's notes say so.

### Tables

Some widgets sit on a table: `documents`, `answerphone`, `book`, `photobook`, `frame`, `calendar`, `tray` and `jar`. A level lists them like any other widget, and the game puts tables in the room for them: in the level's order, those that asked for the same `place` together, three to a table. A table takes a floor cell, faces the door, and the room grows for tables as it does for walls. The hall has no floor for one.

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
| `window` | On a wall face. Its sky follows the player's own clock: day, dusk or night, or what `outside` pins. | |

Trees, hedges, flowers, rocks and lamp posts go outside only: see "Decor outside".

A bookshelf, a window or a bench takes a slot a widget could have had, so widgets are placed first. Decor the game doesn't know is left out, with a note.

## Outside

```json
"outside": {
  "style": { "ground": "grass", "path": "gravel", "fence": "picket", "house": "logs", "roof": "shingles", "roofColour": "#4a3326" },
  "sky": "clock",
  "widgets": [
    { "type": "sign", "id": "gate-sign", "text": "The cabin", "place": "gate" },
    { "type": "board", "id": "porch-board", "place": "porch" },
    { "type": "list", "id": "garden", "title": "Garden jobs", "items": ["Plant the bulbs"], "place": "path" }
  ],
  "decor": ["tree", "tree", { "type": "flowers", "place": "front" }, { "type": "hedge", "place": "left" }, "rock", { "type": "bench", "place": "front" }]
}
```

With `outside`, the west end of the hall is a front door, in the hall's first row, behind the player as a walk starts. Through it is a porch three cells wide, a path to a gate, and a yard round the house with a fence at its edge. The gate is closed: the yard is as far as the world goes. Round the horizon are hills, and overhead a sky. The house is seen from outside: its walls, a gable roof along the hall with a chimney, the porch's roof on two posts, and a window for each room. A lantern hangs under the porch roof, and lamp posts stand along the path, so the yard isn't dark at night.

A level without `outside` is the cabin as it always was: no front door, nothing drawn outside.

| Field | |
| --- | --- |
| `style` | The yard's look. Every part is optional. |
| `sky` | `clock` (default): day from 8 to 17, dusk either side, night the rest, by the player's own clock. Or `day`, `dusk`, `night` to pin it. A `window` inside shows the same sky. |
| `widgets` | What's outside, most important first, like a room's. Any widget can stand outside. |
| `decor` | What's only there to be seen. |

| `style` field | Values |
| --- | --- |
| `ground` | `grass` (default), `gravel`, `paving`, `snow`, `sand` |
| `path` | `gravel` (default), `flagstones`, `boards` |
| `fence` | `picket` (default), `rails`, `hedge`, `stone`, `none`. The gate is always there. |
| `house` | What the house is clad in outside: `logs`, `siding`, `brick`, `stone`, `plaster`. Default: what the hall's walls are (wallpaper and panels become siding). |
| `roof` | `shingles` (default), `tiles`, `slate`, `tin` |
| `groundColour`, `pathColour`, `fenceColour`, `houseColour`, `roofColour` | A `#rrggbb` for that part. |
| `trim` | The porch's posts, the door's frame, the windows' frames. |

### Places outside

A widget's or a piece of decor's `place` outside is seen from the gate, looking at the house:

| `place` | A wall widget hangs | A floor widget, a table, decor stands |
| --- | --- | --- |
| `porch` | On the house, beside the front door, under the porch roof. Two faces. | On the porch. |
| `front` | On the house's front wall, either side of the porch. | On the grass between the gate and the house, beside the path first. |
| `path` | On a stand beside the path, facing it. | Beside the path. |
| `gate` | On a stand by the fence, either side of the gate. | By the gate. |
| `left`, `right` | On that side of the house, then on stands along that side's fence. | On that side, out by the fence, facing the house. |
| `back` | On the back of the house, then on stands along the back fence. | Behind the house. |

`centre` is read as `front`. Without a `place`, a wall widget tries the porch, the front, the path, the gate, the sides and the back, in that order; a floor widget stands beside the path. A stand is two legs, a board and a little roof, put there by the game for what has no wall. A widget on a table gets a garden table. The yard starts 12 m deep at the front and 6 m at the sides and back, and grows, as a room does, until each widget has the place it asked for. The porch and the house's front wall are the size the house makes them: what doesn't fit there goes elsewhere, with a note.

### Decor outside

| `type` | Goes | `colour` sets |
| --- | --- | --- |
| `tree` | On the grass, out of the way: the corners of the front, the sides, the back. A broad tree or a conifer. | Its leaves. |
| `hedge` | Inside the fence, 2 m of it. | Its leaves. |
| `flowers` | A bed along the house (`front`, `porch`, `left`, `right`, `back`) or along the path (`path`, `gate`). | Its flowers; mixed without. |
| `rock` | On the grass. | The stone. |
| `lamppost` | Beside the path, or where it asks. It gives light. | |
| `bench` | On the grass, beside the path; or on the porch. | |
| `plant`, `lamp` | On the porch, by its posts and beside the door. | Its pot, its shade. |

`rug`, `bookshelf` and `window` belong in a room and are left out of the yard, with a note. The outdoor ones are left out of a room, with a note.

### What's flagged inside, seen from outside

Each room has a window on its side of the house, in line with its door. It is dark glass by day and dimly warm at night, and it glows, with a turning marker in front of it, when something in the room needs attention. The lantern beside the front door is lit when anything inside does: a room, or the hall. So from the gate you see which windows are lit, and the lantern leads the way in. A flagged widget outside has its own marker, and the map lists it under **Outside**, with where in the yard it is.

**The light follows where you stand.** Inside, the lamps and a warm light from everywhere, in a dark fog. Outside, the sun (or the moon) and the sky, in a fog the colour of the horizon. Crossing the front door fades one into the other. The sun casts no shadow yet.

**Coming:** `"weather"` (rain, snow, fog, clouds) is not drawn yet; a level that sets it gets a note. Upstairs, and rooms with a door of their own onto the garden, are later stages of the house.

## The widget library

Every widget has a `type`. A widget is a thing to look at or a thing to do, never something of Cabane's own: a charter is a `note` pointed at the file, a conversation is a `chalkboard` pointed at its id. **The game has a showroom of them:** "Widget library" on the start screen opens a cabin with one of each, each beside a sign with its name and a card with its fields and a sample to copy. It is built from the widgets themselves, so it is never behind.

Optional on every widget:

| Field | |
| --- | --- |
| `id` | Stable across edits, which keeps results attributable. Otherwise its position in the list. |
| `label` | What the prompt says. Default: its `title`, or the type's name. |
| `place`, `size` | Where it would like to be, and how large. See above. |
| `attention` | `true`, or a few words saying why: this needs looking at. See "Attention" below. |

A **bound** widget points at workspace data, read when the player uses it. A **prepared** widget carries its content in the level, written by whoever keeps it. A widget that changes something is pointed at the thing itself with `from`: see "Where a widget's data lives".

### To read

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `sign` | wall, two sizes | `text`, `look` (`plaque`, `banner`, `chalk`, `neon`), `colour`, `detail` (Markdown) | Words on the wall, set as large as fit: a painted board, a cloth on a rod, a slate, or a light. A line break in `text` is a line break on the sign. `colour` is a `#rrggbb` for the board, cloth or slate, or for a neon's light. Using it opens `detail`. See "Words in the room". |
| `note` | wall | `text` (Markdown) or `file` (a path), `title` | A sheet of paper. Prepared, or bound to a file. A note with `text` shows the start of it on the paper. |
| `board` | wall, large by default | `title`, `pins`, `results` | A bulletin board: post-its, todos and photos on cork. A todo can point at a task or a line of a file with `from`, and its tick then lives there. See below. |
| `documents` | table | `folder` (every text file in it, newest first) and/or `files: [{ file, title }]`, `limit` (default 12) | Papers on a table; the pile grows with the count. Bound. |
| `list` | wall | `title`, `items`: strings or `{ text, detail, done }` | A plain checklist, its first six lines written on the sheet. Prepared. |
| `chalkboard` | wall | `conversation` (an id) | A slate showing a conversation's last 30 messages, live. |
| `easel` | floor | `path`, `title` | An easel standing for a file the game doesn't draw, such as an HTML page: it links out to it in Cabane. Was `page`, which still reads. |
| `book` | table | `file` (a text file), `title` (on the cover), `colour` | A book lying on the table. Opened, a contents list from the file's headings, read a chapter at a time with next and previous (or the arrows). With one `#` title at the top, the chapters are the `##` headings; otherwise the shallowest headings. Bound. |

### To look at

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `painting` | wall, two sizes | `image` (a workspace path or an `https://` address), `title`, `caption` | One framed picture. |
| `gallery` | wall | `folder` (every image in it) and/or `images: [{ image, title, caption }]`, `limit` (default 24) | One painting per image. Bound: add a file to the folder and a painting appears. |
| `frame` | table | `image` (a workspace path or an `https://` address), `caption` (Markdown) | A photo standing on the table. Opened, the picture large with its caption. |
| `photobook` | table | `title`, `colour` (`#rrggbb`), `cover` (an image), `folder` (every image in it, by name) and/or `pages: [{ image, title, caption, date }]` or `[{ text }]` (Markdown, a written page), written pages first; `captions` (a CSV, `file,title,caption,date`, words for the folder's photos by file name), `limit` (default all) | An album lying closed on the table, its title on the cover, thicker the more pages it holds. Opened, one page at a time, the photo as large as it fits, uncropped, with its title, date and caption; arrows or buttons turn the pages, and Contents shows every page as a thumbnail. Bound: a photo added to the folder is in the book on the next reload. Only the page shown and its neighbours are fetched, and thumbnails only as they scroll into view. A missing folder or captions file, or captions for a photo that isn't there, is said on the map and in the book. |
| `poster` | wall, two sizes | `image` (a workspace path or an `https://` address), `title`, `line`, `words` (`under` or `over`), `detail` (Markdown) | A paper poster taped to the wall: the picture, its `title` set large and `line` smaller beneath, on the paper under it or on a dark band across its foot (`over`). Unlike a painting, its words are on the wall. Default one face; `large` takes two. |

### To check at a glance

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `gauge` | wall | `label`, `value`, `max`, `unit`, `detail` (Markdown) | A dial. |
| `chart` | wall, two sizes | `title`, `values` with optional `labels`, or `points: [{ label, value }]`; `unit`, `draw` (`line` or `bars`), `goal`, `detail` | A framed chart, with the latest figure beside its title. At least two values. |
| `mailbox` | wall | `target` (a person's `@handle`; default: everyone's) | The exchanges waiting for an answer. Its flag is up, and it needs attention by itself, when there are any. Bound. |
| `answerphone` | table | `conversations: [{ id, title }]` (or plain ids), `since` (a date), `me` (a person's `@handle`), `title` | An answering machine for the conversations named. Its light blinks and its display shows how many have something new, and it needs attention by itself. Opened, it lists them newest first and plays one as its last 30 messages. "New" is a last message later than when the conversation was last played here, or later than `since` when it never was; one whose last message is by `me` isn't new. What was played is the game's own memory, kept with the player's game and never written in the workspace (a `results` CSV an earlier game wrote `heard` lines to is still read). New messages are counted when the cabin loads, so up to two minutes old; one played in this visit stops counting at once, on the machine, in the panel, and for the attention marker, the lantern and the map. Bound. |
| `calendar` | table | `title`, `dates: [{ date, text, detail }]` (`date` as `2027-01-15`) | A desk calendar showing the nearest date to come and what it is. Opened, every date in order. A date today or tomorrow raises attention by itself. |
| `jar` | table | `label` (on the jar), `value`, `max` (default 30), `unit`, `colour`, `detail` (Markdown) | A glass jar filled as far as the count has come: a streak, or anything counted towards a number. |
| `clock` | wall | `label` (what it counts to), `until` (`2027-01-15`, or `01-15` for the next one every year), `warn`, `detail` (Markdown) | A countdown card: the days left, large, under a band with its label. Opened, the date, the weeks and the detail. From `warn` days before (default 2) until the day itself it needs attention by itself; `warn: 0` is the day only, `warn: false` or `"attention": false` never. Once the day has passed it counts the days since, without attention. |
| `month` | wall | `month` (`2027-03`; default the player's current month, which turns over by itself), `title`, `days: [{ date, text, colour, detail }]`, `detail` | A wall calendar of one month, weeks from Monday. Marked days are filled in their `colour` (`red`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `grey` or `#rrggbb`), today is ringed, and the next marked days are written under the grid. `date` is `2027-03-12`, or a day's number (`12`) for that day of whichever month is shown; days in other months are left out. Opened, the marked days with their detail. |
| `timeline` | wall, two sizes | `title`, `events: [{ date, text, detail }]` (`date` as `2027-03-12`, `2027-03` or `2027`), `detail` | Events along a line, spaced by date, in any order. Each `text` is written above or below its dot as long as it stays clear of its neighbours; the rest are dots, and the panel lists every one with its detail. A red mark for today when it falls between the first and the last event. Default two faces; `small` takes one. |
| `scoreboard` | wall, two sizes | `title`, `figures: [{ value, label, unit, detail }]` (`value` a number or a few characters such as `3:42`), `detail` | A lit board of up to four large figures, each with its label under it, glowing in Smooth. The panel repeats every figure with its detail. Default two faces, side by side; `small` is one face, two by two. |
| `progress` | wall, two sizes | `label`, `value`, `goal`, `unit`, `colour` (`#rrggbb`, the bar), `detail` (Markdown) | A long bar towards a goal with the numbers written out, "34 of 50 logs", and the share in the bar. Past the goal it's full and ticked. Unlike a `gauge`, wide and in words. Default one face; `large` takes two. |

### To do

| `type` | Where | Fields | |
| --- | --- | --- | --- |
| `flashcards` | floor | `title`, `cards: [{ front, back, hint, image }]`, `results` | A lectern with a deck. |
| `quiz` | floor | `title`, `questions: [{ prompt, options, answer, explain, image }]`, `results` | A plinth. `answer` is the index of the right option, from 0. |
| `tray` | table | `title`, `items: [{ title, detail, file, id }]` (or plain titles), `marks` (default `yes`, `no`, `later`), `results` | An in-tray of papers waiting for a decision. Each is marked in the panel (or with `1`, `2`, `3`…), and each mark is a `date,widget,item,result` line, the item being the paper's `id` (default its title). A paper marked anything but `later` leaves the pile, the panel, and the count behind the attention marker, the lantern and the map at once. The pile follows the count, and a tray with papers in it needs attention by itself. |
| `checklist` | wall | `title`, `from`, or `items: [{ id, text, detail }]` (or strings) with `results` and `resets` (`daily`); `detail` | A clipboard of things to tick. With `from: { "file": … }` its items are the `- [ ]` lines of that Markdown file (of one `section` of it, if named) and a tick changes the line to `- [x]` in the file; with `from: { "tasks": { "board", "tag" } }` each open task is an item and a tick closes the task, after asking. Without `from`, the level writes the `items`, each tick or untick is a line in `results` (`item` the id, `result` `ticked` or `unticked`) and the ticks are read back from it; `daily` then counts only today's, for a routine. |
| `choice` | wall | `question`, `options` (two to five), `detail`, `results`; or `from` | A card: pick one answer. The pick is a line in `results` (`item` the question, `result` the answer); the card shows the latest pick and when. With `from: { "file": … }` the answers are that file's `- [ ]` lines, the ticked one is the pick, and picking ticks it there and unticks the others. Unanswered, it needs attention by itself. |
| `journal` | table | `prompt`, `title`, `show` (default 5), `detail`, `from` or `results` | An open notebook. A line typed in the panel is added to the end of the Markdown file `from` names, as `- **2026-12-11 14:02** the text`, and the file is made when it isn't there; the last few are read back, and the newest is written on the page. Without `from`, the line goes to `results` (`item` the prompt, `result` the text, quoted when it needs to be). |
| `diary` | table | `from: { "folder", "pattern" }`, `title`, `prompt`, `starts`, `write` (`false`: read only), `colour`, `detail` | A diary lying open, for a workspace that keeps a page a day: the level says the folder and how a day's file is named in it (`{yyyy}`, `{yy}`, `{mm}`, `{m}`, `{dd}`, `{d}`; default `{yyyy}-{mm}-{dd}.md`). The book shows the date and the start of today's page. Opened, a small calendar marks the days of a month that have a page; any of them reads as a page; and what is typed on today's is added to the end of that day's file, after a blank line, or makes the file (starting with `starts`, when given) when the day has none. It never rewrites a page. |
| `slate` | wall, two sizes | `title`, `prompt` (default the title), `text`, `results`, `show` (default 10), `detail` | A chalk slate on a frame with a ledge, chalk and a duster, saying the last line written on it in a hand, as large as fits, with "since 11 December" under it. A line typed in the panel is added (`item` the prompt, `result` the text) and is on the wall at once; Wipe adds a line with an empty `result` and leaves the slate blank. The panel lists the earlier lines, newest first. Before anything is written, and without `results`, it says `text`, or its title faintly. Lines are kept apart by the widget's `id`, so every room's slate can share one file. It never needs attention by itself. |
| `timer` | table | `label`, `minutes` (1 to 240), `detail`, `results` | A desk timer: start, pause, stop. A finished or stopped session is a line (`item` `finished` or `stopped`, `result` the whole minutes). It keeps running with the panel closed; a session the page is closed on isn't kept. The panel shows today's sessions. |

Anything else is a crate on the floor. Using it shows what the file said, so a level can be written ahead of the game.

**Gone:** `notebooks` (a Cabane room's conversations) is no longer a widget; an `answerphone` pointed at the conversations takes its place. A chalkboard's `chat: { "room": slug }` is no longer read: give it the chat's `conversation` id. Either becomes a crate that says so.

### Attention

Any widget can say it needs looking at: `"attention": true`, or `"attention": "why"` in a few words. It gets a turning marker above it, the lantern beside its room's door is lit, and the map (`M`) lists it first, with the why: a click there stands the player in front of it. Some widgets raise it by themselves: a mailbox with mail, a board with a pin that's `urgent` or due within two days, an answerphone with something new, a calendar with a date today or tomorrow, a tray with papers in it, and a clock two days or fewer from its date.

This is the daily walk: follow the lanterns. If everything is flagged, nothing is.

```json
{ "type": "gauge", "label": "Code: cards seen", "value": 3, "max": 40, "attention": "Behind: ten a day to be ready" }
```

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
| `urgent` | `true` gives it a red pin and a red edge, and the board needs attention. |
| `due` | A date. The panel says how far off it is; from two days before, the pin turns red and the board needs attention by itself. |
| `from` | The real thing a todo stands for: `{ "task": "AD91" }`, or `{ "file": "/todo.md", "item": "Renew the passport" }` for one `- [ ]` line of a Markdown file (without `item`, the line that says the pin's `text`). Whether it's done is read from there when the cabin loads, and ticking it closes the task (after asking) or ticks the line in the file. The words on the pin stay the level's. |
| `done` | Without `from`: `true` shows a todo ticked and faded. With `from`, the level never writes it. |
| `image` | A photo's picture. |
| `file`, `conversation` | Where it came from: a workspace path or a conversation id, linked from the panel. |

A large board shows up to 10 pins on the wall and a small one 6; the panel shows them all. The order is the level's.

A todo with `from` needs no carrying back: its tick is the task's or the line's own. A todo without one is the older form: with a `results` path, ticking it appends a line to that file, as an activity does, and the level's keeper reads it there.

### Words in the room

A room can be read without opening anything. What's written in the level is painted where it hangs:

| | What shows in the room | How much |
| --- | --- | --- |
| `sign` | All of `text`, as large as fits. | One face (1.7 m) reads from across a room at up to about 6 words; `"size": "large"` (3.6 m) at up to about 12. More words are set smaller, down to a floor, and then cut. |
| `slate` | The last line written on it, as large as fits, its title above and since when below. | As a `sign` of the same size; the panel shows the line whole. |
| `board` | Each pin's `text`. | About 20 words a post-it. |
| `note` | Its title and the start of `text`, Markdown marks removed. | About 60 words; the panel has the rest. A note bound to a `file` shows ruled lines until it's opened. |
| `list` | Its title and items. | Six lines, each cut to the sheet's width. |
| `chart`, `gauge` | The title and the latest figure. | |
| `clock` | Its label, the days left large, and the date. | |
| `month` | The month's name, the grid, and the next marked days' `text`. | As many as fit under the grid, about three. |
| `timeline` | The title, and each event's date and `text`. | Two lines of about 12 characters an event; labels that would touch are left to the panel. |
| `scoreboard` | The title, and each figure, unit and label. | Four figures. |
| `progress` | The label and "34 of 50" with the unit. | One line each. |
| `poster` | Its `title`, as large as fits, and `line`. | A few words of title; the line takes two small lines. |

```json
{ "type": "sign", "look": "neon", "colour": "#7fe0ff", "text": "Open late", "place": "front" }
{ "type": "sign", "look": "chalk", "size": "large", "text": "This week\nThe passé composé", "detail": "What the cards on the lectern cover, and why." }
```

In the pixel pictures (Chunky, Retro) only large lettering can be read; small writing is there to be opened.

## Where a widget's data lives

The workspace holds the data, in whatever shape is natural for the workspace. The game never says where data must live. A widget has an opinion about the **shape** of what it shows (a list of things to tick, lines someone wrote, a page a day, rows), and the level says **where** that shape is found in this workspace, with one field: `from`. So the game can be put on a workspace that already exists: add a level, change nothing else.

| `from` | What it is |
| --- | --- |
| `{ "file": "/health/morning.md" }` | A Markdown file. Its `- [ ]` lines are items that can be ticked; a `.csv` is a table of rows. |
| `{ "file": "/health/routines.md", "section": "Morning" }` | The part of a Markdown file under one heading. |
| `{ "file": "/todo.md", "item": "Renew the passport" }` | One line of it. |
| `{ "folder": "/notes", "pattern": "{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md" }` | A folder of dated pages, and how a day's file is named. |
| `{ "tasks": { "board": "AD", "tag": "this-week" } }` | A board's open tasks, all of them or those with one tag. |
| `{ "task": "AD91" }` | One task. |

A widget does four things with data, and uses the ones it needs:

| | What it does | Who |
| --- | --- | --- |
| **Read** | Gets what the level points at when the cabin loads, and again when its panel opens. A file a widget is pointed at is watched like the level itself: change it in Cabane and the room follows within 15 seconds. | Every bound widget. |
| **Change** | Writes to the thing itself, where it lives: ticks one line of a file, adds to the end of a file or of a day's page, makes a file that isn't there, closes a task. Open the file in Cabane and the tick is there. A change names exactly the line it replaces, so something written elsewhere in the same file at the same moment is not lost; a page is only ever added to. | `checklist`, a board's todos, `choice`, `journal`, `diary`, each with `from`. |
| **Log** | Adds a line of history to a `results` CSV, which changes nothing else: an answer, a session, a mark. See "Results". | `flashcards`, `quiz`, `timer`, `tray`, `slate`, and the widgets above when they have no `from`. |
| **Remember** | Keeps something private to the player in the game's own database, never in the workspace: where they stood, what they have heard. | The saved place; `answerphone`. |

Closing a task is the one change that is more than a mark on paper, so its panel asks first. A closed task is opened again in Cabane, not from the game.

**A list from the workspace, for any widget.** Any field that takes a list can be `{ "from": … }` instead of the list, and the rows are read in when the cabin loads, before the widget is:

```json
{ "type": "chart", "title": "Weight", "unit": "kg", "points": { "from": { "file": "/health/weight.csv", "columns": { "label": "date", "value": "kg" } } } }
{ "type": "flashcards", "title": "Today", "cards": { "from": { "file": "/french/cards.csv" }, "limit": 10 } }
{ "type": "list", "title": "The shed", "items": { "from": { "file": "/lists/shed.md", "section": "Roof" } } }
{ "type": "tray", "title": "To decide", "items": { "from": { "tasks": { "board": "AD", "tag": "decide" } } } }
```

A CSV's row is its columns by their header, and `columns` names a field after a header when they differ; a number written in a cell reads as a number. A Markdown list's line is `{ text, done }`; a task is `{ id, text, title, file }`; a file in a folder is `{ title, file }`, with `image` when it is a picture and `date` when its name starts with one. `limit` keeps the first so many. This is Read only: a `list` shows a file's ticks and a `checklist` changes them.

When what `from` points at isn't there, the widget stays what it is, says so in its panel, and the map's notes say so to the level's author.

## Results

A widget with a `results` path appends one line per answer to that file when its panel closes, creating the file if it's missing. This is the Log: history for whoever keeps the level, which changes nothing else.

```csv
date,widget,item,result
2026-12-09T22:16:47.555Z,practice/0-flashcards,la cabane,known
2026-12-09T22:17:05.036Z,practice/1-quiz,"In a built-up area, the speed limit is…",wrong: 30 km/h
2026-12-10T08:02:11.120Z,hall/0-board,Renew the passport,done
```

`widget` is the room's id and the widget's `id`. `result` is `known` or `again` for a card, `right` or `wrong: <the option picked>` for a question, `done` or `not done` for a todo that points at nothing. Whoever prepares tomorrow's level reads this file. A widget whose history is the thing itself reads its own lines back: a slate says its newest line, a timer shows today's sessions, a `daily` checklist counts today's ticks.

## How a change reaches a running game

Every 15 seconds the game asks Cabane for the hash of each level file: the level itself, every room file it names, and every file a widget is pointed at with `from` (a checklist's Markdown file, a chart's CSV, a diary's page for today), whether or not it exists yet. That is one small request. When a hash has changed it reads the world again and redraws, and the player stays in the room they were in. Every two minutes it reads the world again anyway, for what no level file says: new mail, a new image in a gallery's folder.

## Bad data

Nothing in a level can stop the game. A widget with an unknown type or a missing field becomes a crate. An unknown kind is a plain room, an unknown preset or material falls back to the default, and unknown decor is left out. Each of these, and every widget that was moved or didn't fit, is listed under the map (`M`), as notes for whoever wrote the level.

## Adding to the game

**A widget type:** a folder of its own. [adding-a-widget.md](adding-a-widget.md) is the contract.

**A kind:** an entry in `KINDS` (`schema.ts`) and in `KIND` (`src/world/layout.ts`): its sizes, its wall order, how it ranks floor cells, and in `furnish` whatever it brings.

**Decor:** an entry in `DECOR` and `DECOR_MOUNT` (`schema.ts`), and a component in `src/game/decor.tsx`. Outdoor decor is built into the yard's one mesh in `src/game/house.ts` (`yardDecor`), and placed by `furnishYard` in `layout.ts`; name it in `OUTDOOR_ONLY` if a room shouldn't have it.

**A material or preset:** its name in `src/world/style.ts`, and for a material a painter in `src/game/textures.ts`. An outside material is named in `src/world/outside.ts` and painted in the same file, `outsideTextures`.
