import { defineWidget, str } from '../kit';

export type PaintingBody = { image: string; title?: string; caption?: string };

export default defineWidget<PaintingBody>({
  type: 'painting',
  aliases: ['picture', 'photo'],
  mount: 'wall',
  sizes: true,
  label: 'Painting',
  verb: 'Look at',
  top: (span) => (span === 2 ? 1.05 : 0.68),
  about: 'One framed picture. `"size": "large"` hangs it across two faces of wall.',
  fields: {
    image: 'A workspace path to an image, or an `https://` address.',
    title: 'Its name, in the panel.',
    caption: 'Markdown under it in the panel.',
    size: '`large` or `small`.',
  },
  example: { type: 'painting', image: '/pictures/harbour-grid.svg', title: 'Harbour grid', caption: 'Opened, a painting shows its **caption**.' },
  read(o) {
    const image = str(o.image);
    if (!image) return null;
    return { image, title: str(o.title), caption: str(o.caption) };
  },
});
