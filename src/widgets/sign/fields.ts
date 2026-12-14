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
