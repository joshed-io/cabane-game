import { defineWidget, hex, oneOf, str } from '../kit';

/** How a sign is made. */
export const SIGN_LOOKS = ['plaque', 'banner', 'chalk', 'neon'] as const;
export type SignLook = (typeof SIGN_LOOKS)[number];

export type SignBody = {
  /** What it says. A line break in the text is a line break on the sign. */
  text: string;
  look: SignLook;
  /** A `#rrggbb`: a plaque's board, a banner's cloth, a chalk sign's slate, a neon's light. */
  colour?: string;
  /** More, in Markdown, read in the panel. */
  detail?: string;
};

export default defineWidget<SignBody>({
  type: 'sign',
  mount: 'wall',
  sizes: true,
  label: 'Sign',
  verb: 'Read',
  top: (span) => (span === 2 ? 0.55 : 0.42),
  about: 'Words on the wall, set as large as they fit, read from across the room. One face reads at up to about 6 words, a large one about 12.',
  fields: {
    text: 'What it says. `\\n` is a line break.',
    look: '`plaque` (default), `banner`, `chalk` or `neon`.',
    colour: 'A `#rrggbb` for the board, cloth or slate, or a neon’s light.',
    detail: 'Markdown, read when it’s opened.',
    size: '`large` or `small`.',
  },
  example: { type: 'sign', look: 'neon', colour: '#7fe0ff', text: 'Open late', detail: 'This part is only read here, in the panel.' },
  read(o) {
    const text = str(o.text);
    if (text) {
      const short = text.replace(/\s+/g, ' ').trim();
      return { text, look: oneOf(SIGN_LOOKS, o.look) ?? 'plaque', colour: hex(o.colour ?? o.color), detail: str(o.detail), label: short.length > 32 ? `${short.slice(0, 30)}…` : short };
    }
    // The first version of the format read `sign` as another word for `note`: one that points at a file still is.
    const file = str(o.file);
    if (!file) return null;
    return { type: 'note', title: str(o.title), file } as never;
  },
});
