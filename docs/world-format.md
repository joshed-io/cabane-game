# A Cabanon world

The database owns the world. The [MCP guide](mcp.md) explains how to change it. Call `get_guide` for current schemas and [shared/kinds.mjs](../shared/kinds.mjs) for the corresponding kind definitions.

## Space

Rooms have stable ids, a name, kind, style, note, order, width and depth. One cell measures two metres. The house places ordinary rooms in order on the shorter side of the passage, rotating south rooms by half a turn. Room sizes stay fixed. The hall's stored dimensions define its entrance area, with the passage continuing beyond its back plane. Back signs there have posts. The yard's rectangle extends from the porch toward the gate. Wall pieces in the garden get stands. Hiding the yard preserves its contents.

Each thing has its own id, optional unique ref, title, flag, kind, content and place. A place specifies a room, surface, centre x and y in metres, size multiplier and turn. From the doorway, floor x runs right and y runs away. A wall's x runs right as you face that wall. Its y is height. Floor turns count clockwise quarter turns. A table object brings a small table of its own. Leave entrances clear when furnishing a room. Automatic placement checks other things on the same surface. It does not check the player's path.

## Content

| Shape | What appears in the world | Player action |
| --- | --- | --- |
| words | Text, optional link | Edit text |
| list | Items, ticks, optional details and links | Tick or add one item by id |
| pages | Titled or dated entries | Append a page |
| feed | Latest 100 lines | Add a line |
| question | Prompt, options, cards and answer | Choose an option or write an answer |
| series | Label and dated numeric points | Read the series |
| number | Label, value, optional maximum and unit | Read the value |
| pictures | Uploaded picture ids or HTTPS images with captions | View pictures |

Use an ISO date in a calendar or timeline item's detail or at the start of its text. For a month use ISO dates in point t. Give public image servers permission to serve cross-origin requests for the 3D texture, or upload the bytes instead. The clock follows local time. Each timer runs for five minutes in the current tab. Furniture and decor carry no content.

A flag lights a marker and the room's lantern. Either writer can change the flag independently of the content. Replacing the whole content also replaces any ticks and answers. Read the current thing before doing so.

## Live changes

The walking client reads the world and cursor, then fills content in batches. Every two seconds while visible it pages through events and reads the affected ids. Room and world changes refresh the plan metadata. A cursor reset reloads the snapshot. The player stays at the same spot when possible, falling back to the room entrance or the hall when the room goes away. Saved poses are private account settings.

## Ambience

Each room may set `sound` to `hall`, `room`, `yard`, `none` or the id returned by a successful MP3 upload. An omitted sound follows the room kind. Optional `volume` runs from 0 to 1 and defaults to 1. The player's master volume and mute are private to the account. See [the recordings](../public/sounds/README.md).
