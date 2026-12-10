import { defineWidget, oneOf, str } from '../kit';

export type PosterBody = {
  image: string;
  title: string;
  /** A smaller line beneath the title. */
  line?: string;
  /** Where the words go: on the paper under the picture, or across the bottom of it. */
  words: 'under' | 'over';
  detail?: string;
};

export default defineWidget<PosterBody>({
  type: 'poster',
  mount: 'wall',
  sizes: true,
  label: 'Poster',
  verb: 'Look at',
  top: 1.0,
  about: 'A paper poster taped to the wall: a picture with its title set large and a line beneath, read from across the room. Unlike a `painting`, the words are on the wall.',
  fields: {
    image: 'A workspace path to an image, or an `https://` address.',
    title: 'Set large, as large as fits.',
    line: 'A smaller line beneath the title.',
    words: '`under` (default): on the paper below the picture. `over`: across the bottom of the picture, on a dark band.',
    detail: 'Markdown, in the panel under the picture.',
    size: '`large` (two faces) or `small` (default, one).',
  },
  example: { type: 'poster', image: '/pictures/three-suns.svg', title: 'Three suns', line: 'Skies of the north, every weekend in March', detail: 'Opened, a poster shows its picture whole and this **detail**.' },
  read(o) {
    const image = str(o.image);
    const title = str(o.title) ?? str(o.text);
    if (!image || !title) return null;
    return { image, title, line: str(o.line), words: oneOf(['under', 'over'] as const, o.words) ?? 'under', detail: str(o.detail), label: title };
  },
});
