# A Cabanon world

The database owns the world. The [MCP guide](mcp.md) explains how to change it. Call `get_guide` for current schemas and [shared/kinds.mjs](../shared/kinds.mjs) for the corresponding kind definitions.

## Space

Rooms have stable ids, a name, kind, style, note, order, width and depth. One cell measures two metres. The house places ordinary rooms in order on the shorter side of the passage, rotating south rooms by half a turn. Room sizes stay fixed. The hall's stored dimensions define its entrance area, with the passage continuing beyond its back plane. The passage and foyer form one continuous placement area. The yard's rectangle extends from the porch toward the gate. Wall pieces in the garden get stands. Hiding the yard preserves its contents.

Each thing has its own id, optional unique ref, title, flag, kind, content and place. A place specifies a room, surface, centre x and y in metres, size multiplier and turn. From the doorway, floor x runs right and y runs away. A wall's x runs right as you face that wall. Its y is height. Floor turns count clockwise quarter turns. A table object brings a small table of its own. Both writers and automatic placement check the entire scaled footprint against other things on the same surface. The two-metre door bays (including the label above) and the first metre of floor on either side indoors stay clear. The front entrance stays reserved even with the yard hidden. Keep longer walking routes clear yourself.

## Hall coordinates

Use `hall` all the way down the passage. Left wall x and floor y measure distance from the entrance. Right wall x is twice the hall's stored depth in cells minus that distance, so x becomes negative in the passage. The hall-only `end` surface is the real far wall. Its x runs from the left as you look down the hall. It follows that wall as the hall grows or shrinks. The former `hall/back` plane is open. Old pieces there keep their posts until moved. Old pieces across openings remain visible and can be lifted with G.

For the exact length and openings, use `spaces(get_world.rooms)` in [shared/space.mjs](../shared/space.mjs). Both sides start at the stored foyer depth in cells. In display order, add each ordinary room's width plus one cell to the shorter side, left first on ties. The hall length is the larger total minus one, at least foyer depth plus two. A door occupies cell floor(width / 2) from the start of each room along the passage. A room edit that would strand a valid placement or put it in a doorway is refused with the thing id. Adding, reordering or resizing ordinary rooms preserves the other hall coordinates. Editing the foyer depth itself shifts the right wall origin with it.

## Content

| Shape | What appears in the world | Player action |
| --- | --- | --- |
| words | Text, optional link and one optional picture or url | Edit text and link |
| list | Items with optional ticks, dates, details and links | Add an item or tick a task |
| pages | Titled or dated entries | Append a page |
| feed | Latest 100 lines | Add a line |
| question | Prompt, options, cards and answer | Choose, answer or turn a card |
| series | Label and dated numeric points | Read the series |
| number | Label, value, optional maximum and unit | Set or change by one |
| duration | Whole minutes from 1 to 1440 | Set, start, pause or reset |
| pictures | Uploaded picture ids or HTTPS images with captions | View pictures |

Give public image servers permission to serve cross-origin requests for the 3D texture, or upload the bytes instead. The clock follows local time. Timers default to five minutes. The length persists and a countdown runs only in the current tab. Furniture and decor carry no content.

A flag lights a marker and the room's lantern. Either writer can change the flag independently of the content. Replacing the whole content also replaces any ticks and answers. Read the current thing before doing so.

## Live changes

The walking client reads the world and cursor, then fills content in batches. Every two seconds while visible it pages through events and reads the affected ids. Room and world changes refresh the plan metadata. A cursor reset reloads the snapshot. The player stays at the same spot when possible, falling back to the room entrance or the hall when the room goes away. Saved poses are private account settings.

## Ambience

Each room may set `sound` to a [built-in name](../shared/sounds.mjs) from `get_guide.sounds`, `none` or the id returned by a successful MP3 upload. An omitted sound follows the room kind. Legacy values `room`, `hall` and `yard` resolve to `keys`, `piano` and `birds` respectively. Optional `volume` runs from 0 to 1 and defaults to 1. The player's master volume and mute are private to the account. See [the recordings](../public/sounds/README.md).

## Photo cards

Use `{"kind":"card","title":"Berry pancakes","content":{"text":"**20 minutes**","url":"https://example.org/berries.jpg","link":"https://example.org/recipe"}}` with `create_thing`. For `upsert_things`, add a stable `ref` to each object in `things`. Replace `url` with `picture` for a completed image upload in this world. Public HTTPS images need CORS for the wall. Use at most one image and keep its field in whole content replacements.

Card reserves 1.2 × 1.5 m times size. A short title leaves a square centre crop below it. An untitled photo fills the face. With no available photo the face shows text. E shows the uncropped image, Markdown and optional HTTPS link for any words kind. Only Card puts the photo on the wall. Players can edit text and link. Set images through MCP.

## Written faces

A wall piece with the words shape always owns its catalogue footprint. Cards always keep this size. For other wall writing, once all these minimums are reserved, the game tries progressively smaller boards around each fixed centre, in stable thing id order. Existing expanded faces count as obstacles for placement. A change to the writing or room can change how much extra space is available. The saved centre and size never change on their own. Both services use `wallBoxes` from shared/space.mjs with the current text. The client also uses these dimensions for the carry preview and yard stands.

Before the player's scale, signs, posters, chalkboards and slates use 1.4 × 1, 2 × 1.2, 2.6 × 1.6 or 3.2 × 2.1 m. Notes use 1.4 × 1, 1.4 × 1.35, 1.55 × 1.7 or 1.8 × 2.1 m. The paper can be narrower than this reservation. An easel grows its canvas upward on its stand and keeps its floor footprint. Font metrics affect wrapping only. The wall is a preview and the dialog has the complete text.

## Lists and dates

A checklist or a plain list grows from 1.5 × 1.3 to 2.1 × 2.1 m at size one using the same clearance checks as signs. A sign, poster or chalkboard letters its words alone and shows its title only while it has no words. Its clipboard counts ticks and strikes out finished rows. Plain lists have no ticks. On a board, set `done: false` for a new task and omit done for a notice. A slate uses its title as the question and its text as the current answer.

A dated item has id, text and date (YYYY-MM-DD). Detail and link are optional. Timeline also supports years and year-months. The date field wins. Old entries can start the detail or text with a date, including punctuation after it. Upcoming leaves past dates off the wall. Calendar shows the next date on a desk. Month marks the month of the next date, falling back to the last recorded month. Old series months still read point t and retain the series dialog. A change to or from a desk requires an explicit move in [update_thing](mcp.md#dated-entries). The four list looks preserve all entries, including past events, in date order in the dialog.
