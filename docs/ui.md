# Pages and dialogs

The shared layer is plain CSS in `src/styles.css` and React in `src/ui/controls.tsx` and `src/ui/Dialog.tsx`. Keep these modules independent of the scene. The account entry loads Walk lazily.

## Type and space

Use inherited `--sans` for the whole interface. The map canvas reads that computed family once per drawing effect. Reserve `--mono` for preformatted values, code, URL inputs and key caps. Sizes in ascending order are `--small`, `--body`, `--lead`, `--heading` and `--title` (14, 16, 18, 22 and 30 at the default root size). Spacing runs from `--xs` through `--sm`, `--md`, `--lg` and `--xl` (4, 8, 12, 16 and 24).

Use `--ink` and `--dim` on `--wood` or `--wood-2`, `--edge` for borders, `--gold` for focus and emphasis and `--bad` for errors and destructive actions. Pair `--paper` with `--paper-ink` on notes.

## Controls

- Use an anchor with an href for navigation. Use a button for actions. The default is outlined. Add `primary` for the main action, `quiet` for a secondary action or `danger` for destructive work. Set type to button inside forms unless submitting. Group related controls in a wrapping `div.row`.
- `Field` accepts input props, a label, an optional hint and an error. It links the description to the input and announces changes. The error replaces the hint.
- `Copy` takes a label and value. The pre wraps within the available width. Optional children such as Hide join the copy button in the same row. The status reports clipboard success or a manual fallback. In grid parents use a zero minimum track size.
- `Confirm` takes an action verb, consequences as children, optional cancel text and an async onConfirm. The inline question focuses the safe choice. Only explicit confirmation runs the callback. Report failures in the caller and keep the affected object available. Revoke and Delete share this pattern.

## Dialog contract

Mount one Dialog while the corresponding store flag is set. Supply label for the accessible name, context and title for the heading, shortcut (E, M, V or B), children for the scrollable body and onClose to clear the flag. Optional type selects a paper or slate treatment. Keep the instance mounted through live content refreshes.

The native showModal call makes the background inert. On mount, focus the first action in the body without scrolling past the reading, or the dialog when the body is read-only or its only action is the editor: a caret there would turn the closing letter into text. The dialog sits in the middle of the screen, at most 90% of its height, and its width stays fixed while the body scrolls. Leave Arrange collapsed after widget content. Furniture shows its kind, mounting and scale above the same fold. Tab and Shift+Tab wrap at the ends. Escape, the displayed shortcut, the close button and a backdrop click all dismiss. Letters in fields remain text. Closing the native dialog during unmount restores the opener when still present. Player observes pause transitions, clears movement and releases and restores a previously held pointer. Keep closing keys here and walking actions in `src/game/actions.ts`. Avoid a second Escape listener.

In a flashcard dialog, Space turns the card and the left and right arrows change cards even after clicking the reading or tabbing to another button. Enter operates the focused button. Text fields retain normal typing and cursor movement. Counter presses queue in order and tray navigation stays focusable at the ends.

In full screen the dialog requests Keyboard Lock for Escape only, releasing it on unmount. If unavailable or denied, the browser may also exit full screen or consume Escape. Use the displayed shortcut or Close in that case. The browser retains its emergency exit.

After building, run `node scripts/reload-check.mjs` and, with `pnpm start` running, `node scripts/dialog-check.mjs`. Automated Escape does not exercise the physical browser exit gesture. Check that separately on a desktop.

## Account pages

Keep account navigation in the shared header and give each route a PageTitle. The account column scrolls inside main. Measure main and its blocks at 360, 768, 1280 and 1440 px, including a freshly issued token. Use dummy values in screenshots. Use Field errors on submit and keep saved settings visible. Show a new secret once above the other content it relates to, with Copy and Hide together. Move focus to it when it appears and back to the form when it's hidden. Clear it on pagehide so history navigation cannot show it again. Successful clipboard feedback clears after 2.5 seconds.

## In-game controls

Words and answers open for reading. Edit replaces the text with its source. Escape returns to reading with the draft kept until close, Cancel discards it and Save returns to reading. Pages, feeds and lists keep an empty append field below existing entries. On checklists, trays and board tasks, Space toggles a native checkbox by item id without clearing an unfinished item. Enter activates options. Ctrl or Command with Enter requests the same form submit as the button. Plain Enter inserts a newline.

The map buttons use the same destinations as the floor plan. The catalogue opens on its filter. Down moves into results, Left and Right step between pieces and Up and Down use the nearest column in the rendered rows. Up from the first row returns to the filter. Enter in the filter takes the first match. Tab still reaches every piece.

## Walking and arranging

The centre square turns gold when a piece is in reach. E opens it. Arrange offers Change look and Delete. G lifts a piece and G sets it down, including pieces taken from the catalogue. Escape cancels the carry. The carry hint shows the placement result or the reason a spot is blocked.

While walking, Escape with empty hands and a free pointer uses the same exit as Leave. Let the browser release pointer lock or full screen first. Player ignores key repeats and guards against an Escape delivered just after a native release. Q explicitly releases or recaptures the pointer. To check a saved move, cancellation and resume, run the following after building.

```sh
pnpm play saved q m click:Study b type:note ArrowDown Enter g approach:w shot g walk:d:1 shot g events shot e arrange shot Escape g Escape walk:d:0.4 turn:ArrowLeft:0.3 q leave resume shot reload shot
```

For text editing and the wall preview, replay the notice steps in the README. A single line break survives both the sanitized Markdown view and the canvas. Headings, emphasis and list markers have a canvas rendering. Open E for the full reading and links. Kind and shape controls stay above Arrange on every kind.
