import { defineWidget, str } from '../kit';

export type FrameBody = { image: string; caption?: string };

export default defineWidget<FrameBody>({
  type: 'frame',
  mount: 'table',
  label: 'Photo',
  verb: 'Look at',
  top: 0.3,
  about: 'A photo in a frame, standing on the table. Opened, it shows the picture large, with its caption.',
  fields: {
    image: 'A workspace path to an image, or an `https://` address.',
    caption: 'Markdown under it in the panel.',
  },
  example: { type: 'frame', label: 'The orchard', image: '/pictures/orchard.svg', caption: 'The orchard in **May**, the year the shelf went up.' },
  read(o) {
    const image = str(o.image);
    if (!image) return null;
    return { image, caption: str(o.caption) };
  },
});
