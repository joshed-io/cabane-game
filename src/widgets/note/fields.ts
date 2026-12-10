import { defineWidget, str } from '../kit';

export type NoteBody = { title?: string; text?: string; file?: string };

export default defineWidget<NoteBody>({
  type: 'note',
  mount: 'wall',
  label: 'Note',
  verb: 'Read',
  top: 0.48,
  about: 'A sheet of paper on the wall: one thing to read. Written in the level, or pointed at a file the game reads when it is opened.',
  fields: {
    text: 'What it says, in Markdown. The start of it is written on the paper.',
    file: 'Or a workspace path: the file is read when the note is opened, and the paper shows ruled lines.',
    title: 'Written at the top of the paper.',
  },
  example: { type: 'note', title: 'About this room', text: 'A note says **one thing**.\n\nThe start of it is written on the paper; the rest is read here.' },
  read(o) {
    const text = str(o.text);
    const file = str(o.file);
    if (!text && !file) return null;
    return { title: str(o.title), text, file };
  },
});
