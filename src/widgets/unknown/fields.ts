import { defineWidget } from '../kit';

// Not a widget a level asks for: what the game draws for one it can't read.
// It is in the library so a level's author knows what a crate means.

export default defineWidget({
  type: 'unknown',
  mount: 'floor',
  radius: 0.5,
  label: 'Crate',
  verb: 'Open',
  top: 1.0,
  about: 'What the game draws for a widget it can’t read: a type it doesn’t know, or one missing a field it needs. Opening it shows what the level said, and the map lists it under its notes. A level can be written ahead of the game.',
  fields: { '(any)': 'Whatever the level wrote.' },
  example: { type: 'jukebox', label: 'Jukebox', tracks: ['One', 'Two'] },
  read: () => null,
});
