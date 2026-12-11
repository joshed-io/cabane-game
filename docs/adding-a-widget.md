# Adding a widget

A widget is one folder. Adding one is adding a folder under `src/widgets/`, named after its type, and nothing else: no list to add it to, no shared file to edit. The game, the tests, `pnpm check-level` and the widget library in the game all find it by themselves. Two people can each add a widget at the same time and never touch the same file.

This page is the contract. [world-format.md](world-format.md) is the level format as a level's author sees it; add your widget to its tables when you're done.

## What a widget is

A widget is **a thing to look at or a thing to do**: a sign, a dial, a deck of cards, a letterbox. It is never a Cabane concept. There is no "charter" widget or "room chat" widget: a charter is shown when a level hangs a `note` pointed at that file, and a conversation when a level points a `chalkboard` at its id. A widget that reads from Cabane reads only what the level points it at: a path, a folder, a conversation id. It never goes looking for things by itself (no list of rooms, no "this room's" anything).

## The folder

```
src/widgets/clock/
  fields.ts     what the level writes, how to read it, its example     (Node and browser: no React)
  look.tsx      what it looks like in a room                           (React Three Fiber)
  panel.tsx     what opens when it's used                              (React, plain HTML)
```

All three are required. The folder's name and the `type` in `fields.ts` are the same word. A test fails otherwise.

## fields.ts

```ts
import { defineWidget, num, str } from '../kit';

export type ClockBody = { until: string; detail?: string };

export default defineWidget<ClockBody>({
  type: 'clock',
  mount: 'wall',
  label: 'Clock',
  verb: 'Read',
  about: 'A clock face counting down to a date.',
  fields: { until: 'The date it counts down to, `2027-01-15`.', detail: 'Markdown, in the panel.' },
  example: { type: 'clock', label: 'Passport', until: '2027-01-15' },
  read(o, refuse) {
    const until = str(o.until);
    if (!until || Number.isNaN(Date.parse(until))) return null;
    return { until, detail: str(o.detail) };
  },
});
```

| Field | |
| --- | --- |
| `type` | The word a level writes. |
| `aliases` | Older names, so a level written before a rename still loads. A rename always keeps the old name here. |
| `mount` | `wall`: hung on a wall face. `floor`: stands on a floor cell. `table`: sits on a table, which the game puts in the room; a table has three places. |
| `span`, `sizes` | Wall widgets: how many faces (2 m each) it takes, 1 by default. With `sizes: true` the level's `"size": "large"` takes two and `"small"` one. |
| `radius` | Floor widgets: how much floor it blocks around its centre, in metres. Default 0.5. |
| `top` | How far above its origin its top is, in metres, so the attention marker floats just above it. A number, or `(span) => number`. |
| `label`, `verb` | Its name when the level gives none, and what the prompt says: "**E** Read *Passport*". |
| `about` | One or two sentences, for the widget library and the docs. |
| `fields` | Every field a level can write, and what it does. The widget library shows this table beside the widget. |
| `example` | A working example, exactly as a level would write it. The widget library hangs exactly this, and a test reads it. See "Examples" below. |
| `read(o, refuse)` | Reads the type's own fields from what the level wrote. Return `null` when something it needs is missing, and the widget becomes a crate; return `refuse('why')` to tell the level's author why. Never throw. |
| `attention(w, mine)` | Optional. When the widget needs looking at by itself, why, in a few words; otherwise `null`. A mailbox with mail and a board with an urgent pin do this. `mine` is what the widget wrote to `results` in this visit, which `w` doesn't hold until the cabin loads again; it may be missing. A widget whose attention follows its results counts it (`mergeRows(w.rows ?? [], mine ?? [])`), so the marker, the lantern and the map go out as soon as it's done: `choice`, `answerphone` and `tray` do. |
| `hydrate` | Optional. What it reads from the workspace when the world loads: see below. |

The game reads the fields every widget has, so `read` never does: `id`, `label`, `place`, `size` and `attention`. `read` may return a `label` as a default (a sign's is its text); what the level wrote wins.

`kit.ts` has the readers: `str`, `num`, `hex`, `oneOf`, `isObj`, `place`. Each returns `undefined` for anything it can't use. Bad data in a level must never stop the game.

**Only `import type` from outside `src/widgets/`** in `fields.ts`. It runs in Node too: the tests and `check-level` load every one.

### Reading from the workspace when the world loads

Most widgets read nothing until they're opened: the panel fetches. A widget that must know something to draw itself (how many letters, which images) says so in `hydrate`, and the loader asks for every widget's calls in one request:

```ts
hydrate: {
  calls: (w) => [{ op: 'asks.list', args: { state: 'open', limit: 50 } }],
  apply: (w, [asks]) => [{ ...w, count: unwrap<{ asks: unknown[] }>(asks)?.asks.length ?? 0 }],
},
```

`apply` returns what the widget becomes: itself with something counted, or several widgets (a `gallery` becomes one `painting` per image). A field the loader sets, like `count`, is never read from the level. Read only what the level pointed at.

## look.tsx

```tsx
import type { ClockBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { FONT, drawnTexture } from '../../game/textures';

export default function Clock({ p, style }: LookProps<ClockBody>) {
  const tex = useTexture(() => drawnTexture(128, 128, `clock:${p.widget.id}`, (ctx, r, w, h) => { /* paint it */ }), [p.widget.id, p.widget.until]);
  return (
    <Interactable p={p}>
      <Box size={[0.8, 0.8, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[0.7, 0.7]} at={[0, 0, 0.055]} map={tex} glow={0.12} />
    </Interactable>
  );
}
```

- The default export is the component. It's given `p` (the placement: `p.widget`, and `p.span`, the wall faces it got), `style` (the room's colours: `wood`, `trim`, `accent`), `source`, and `glow` (true in Smooth, where something brighter than white blooms).
- **Wrap everything in `<Interactable p={p}>`.** It puts the object where the layout placed it and registers it to be aimed at. What the player aims at is what the look draws: the centre square picks a widget when it's on one of its visible meshes or within `AIM_MARGIN` (5 cm) of one, with nothing drawn in front, within `REACH` (3.6 m). Both numbers are in `src/game/aim.ts`. An invisible mesh is never aimed at, so there's no hit box to size; a drawn piece that should be neither aimed at nor in the way takes `userData={{ aim: false }}`. The old `box` prop is ignored.
- **Where its origin is.** A wall widget's origin is on the wall at the height it hangs (1.55 m), its front facing +z: build it from z = 0 outwards. A floor widget's origin is on the floor at its centre, its front facing the door. A thing on a table has its origin on the table's top (0.76 m up), at the middle of its place, its front facing the door: build it from y = 0 upwards, and don't draw the table.
- **Sizes.** A wall face is 2 m wide: a one-face widget fits in about 1.4 m, a two-face one in about 3.2 m. A floor cell is 2 m square. A place on a table is about 0.45 m wide and 0.7 m deep; the player looks down at it from 1.5 m away.
- **Built from boxes and painted faces**, no model files. `parts.tsx` has `Box`, `Face`, `useTexture`, `usePicture` (a workspace image as a texture, fetched when the player first enters the room), `glyphTexture` and `HAND`. `textures.ts` has `drawnTexture` (a canvas painted in code; paint in its logical size, never read `w`/`h` as canvas pixels), `fitText` and `wrapText` for lettering, `grain` and `shade`.
- A new mesh that should cast and take shadows in Smooth needs `castShadow receiveShadow`; `Box` has them.
- **Don't draw the attention marker.** The game draws it above any widget that needs attention, at the height `top` says.

### What a look costs

A cabin can hold hundreds of widgets, and the CPU's share of each frame is the number of separate meshes it draws. So:

- **Use `Box` for every plain-coloured piece.** Inside `Interactable`, a widget's boxes are baked into one mesh (`Bake` in `parts.tsx`, `bake.ts`): ten boxes cost the same as one. A box glowing in its own colour is `<Box unlit color={[2, 1.4, 0.4]} />`, which is baked too. A box can be under groups the look turns or moves, and its colour and size can follow the widget's data: the bake is made again when the look renders with something changed.
- **A box never moves by itself.** Anything animated (a blinking light, a hand that turns) is a `<mesh>` of its own, and its `useFrame` returns at once when the piece isn't shown: `if (!shown(ref.current)) return;` (`shown` is in `rooms.tsx`). A widget in a room nobody is in or looking into is hidden, and so is a widget the doorway hides. A look never needs to know which: it's hidden as a whole.
- **Each `Face` is a draw.** Paint what you can on one texture rather than three faces side by side. A `<mesh>` with a material of its own (glass, a cylinder) is a draw too; that's fine for one or two pieces, not for a row of them.
- **Check it on the stress cabin** (`?stress`, 30 rooms and 300 widgets of every type, `src/widgets/stress.ts`), which picks up a new widget by itself: with the game running, `node scripts/draw-calls.mjs --budget` fails when a frame anywhere asks for more than 100 draw calls or walks more than 800 objects. The `ship` workflow runs it on every push.

## panel.tsx

```tsx
import type { ClockBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function ClockPanel({ widget }: PanelProps<ClockBody>) {
  const days = Math.ceil((Date.parse(widget.until) - Date.now()) / 86_400_000);
  return (
    <>
      <p className="big-number">{days}<small> days</small></p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
```

- The default export is the component, given `widget`. The panel's frame, its title (the widget's `title`, else its `label`) and closing it (`Esc`, `E`, a click outside) are the game's.
- It's plain HTML. `ui/kit.tsx` has the pieces: `Markdown` (workspace links open in Cabane, images load), `Loading` with `useAsync` for a fetch, `Messages` (a conversation's last messages), `WorkspaceImage`, `CabaneLink` with `cabaneLink`, `when` for dates, and `useResults` with `SavedNote` for writing results.
- The classes in `src/styles.css` (`big-number`, `rows`, `checklist`, `muted`, `error`, `activity`, `choices`) give it the game's look. Add a class there only when none fits.
- Keys: the panel may use `Space`, `Enter`, digits and arrows. `E` and `Esc` close it, except while typing in a field.

### Writing

A widget that keeps what was done appends lines to a CSV the level names in `results`, with `useResults(widget)`: `record(item, result)` while the panel is open, and the lines are written when it closes. The columns are `date,widget,item,result`, and the agent who keeps the level reads them. That is the only way the game writes, and the server allows only `files.edit` (to append) and `files.write` (to create the file). A widget that needs any other write is a change to `server/api.mjs` and something Josh hears about first.

**Reading results back.** A widget that shows what was done (a checklist's ticks, the last pick) reads its own lines from the same file, from `kit.ts` and `ui/kit.tsx`:

- In `hydrate`: `calls: (w) => (w.results ? [resultsCall(w.results)] : [])` and `apply: (w, [r]) => [{ ...w, rows: resultsOf(r, w.id) }]`. The loader follows a long file to its end, so the newest lines are there. `rows` is set by the loader, never read from the level; `attention` and the look can use it.
- In the panel: `const { record, flush, rows } = useResults(widget, { readBack: true })`. `rows` is the file read again when the panel opens (another device may have written), with the lines this visit recorded and not yet in the file; until the read lands it is the hydrated `rows`, or `null`. `record` returns the row it added.
- In the look: `useVisitRows(widget, source)` gives what this visit wrote, so a tick shows in the room at once rather than at the next reload.
- `writeResult(source, widget, item, result)` writes one line at once, outside a panel. `parseResults` reads any CSV text, quoted fields with commas, quotes and line breaks included, and `dayOf` gives a time's day on the player's calendar.

## Examples

The `example` is what the widget library hangs, and the library runs on the demo workspace, so an example that points at the workspace points at what the demo has:

| | |
| --- | --- |
| Images | `/pictures/harbour-grid.svg`, `lake-at-dawn.svg`, `low-tide.svg`, `market-day.svg`, `orchard.svg`, `pine-ridge.svg`, `red-roofs.svg`, `three-suns.svg` |
| Text files | `/papers/cutting-list.md`, `/papers/summer-books.md`, `/papers/letter-to-the-carpenter.md`, `/rooms/reading/ABOUT.md` |
| Conversations | `conv-reading-1`, `conv-reading-2`, `conv-reading-3`, `conv-study-1`, `conv-workshop-1` |
| Open exchanges | one, from `sage` |

A widget that needs something the demo doesn't have adds it in `scripts/make-demo-workspace.mjs` and runs `node scripts/make-demo-workspace.mjs`. That file is shared, so add to the end of a list, and keep it to what the example needs.

## Checks

```sh
pnpm test        # every folder has its three files, its type is its folder's name, its example reads as itself
pnpm build       # the typecheck
pnpm dev         # then "Widget library" on the start screen: the new widget has a room of its own
node scripts/draw-calls.mjs --budget   # with the built game running (pnpm build && pnpm start): the stress cabin stays within its budget
```

Then a row in the tables of [world-format.md](world-format.md) and the cabane-level skill, which is where a level's author looks.

## Retiring a widget

Move its folder out, and add its type to `RETIRED` in `src/widgets/registry.ts` with a sentence for the level's author. A level that still has it loads: the widget becomes a crate that says that sentence.
