/** How a sign is made. */
import { signLooks as SIGN_LOOKS } from '../../../shared/kinds.mjs';
export { SIGN_LOOKS };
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
