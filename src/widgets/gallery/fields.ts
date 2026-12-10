import { defineWidget, isObj, num, str, unwrap, type FileRow, type Widget } from '../kit';
import type { PaintingBody } from '../painting/fields';

export type GalleryBody = { folder?: string; images?: Array<{ image: string; title?: string; caption?: string }>; limit?: number };

const prettyName = (file: string) =>
  file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}[-_ ]?/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || file;

export default defineWidget<GalleryBody>({
  type: 'gallery',
  mount: 'wall',
  label: 'Gallery',
  verb: 'Open',
  about: 'A painting for every image in a folder, and any listed. Add a file to the folder and a painting appears.',
  fields: {
    folder: 'A workspace folder: every image in it hangs, by file name.',
    images: 'Or as well: `[{ image, title, caption }]`, hung first.',
    limit: 'How many at most. Default 24.',
  },
  example: { type: 'gallery', folder: '/pictures', limit: 2 },
  read(o) {
    const folder = str(o.folder);
    const images = Array.isArray(o.images)
      ? o.images.flatMap((im) => {
          if (typeof im === 'string') return [{ image: im }];
          if (isObj(im) && str(im.image)) return [{ image: str(im.image)!, title: str(im.title), caption: str(im.caption) }];
          return [];
        })
      : undefined;
    if (!folder && !images?.length) return null;
    return { folder, images, limit: num(o.limit) };
  },
  hydrate: {
    calls: (w) => (w.folder ? [{ op: 'files.list', args: { path: w.folder, mime: 'image/' } }] : []),
    // A gallery is replaced by its paintings.
    apply(w, results, { warn }) {
      const listed = (w.folder && unwrap<{ files: FileRow[] }>(results[0])?.files) || [];
      if (w.folder && !listed.length && !w.images?.length) warn(`The gallery "${w.label}" found no images in ${w.folder}.`);
      const images = [...(w.images ?? []), ...[...listed].sort((a, b) => a.name.localeCompare(b.name)).map((f) => ({ image: f.path, title: prettyName(f.name), caption: undefined }))].slice(0, w.limit ?? 24);
      return images.map(
        (im, i): Widget<PaintingBody> => ({
          type: 'painting',
          place: w.place,
          size: w.size,
          attention: i === 0 ? w.attention : undefined,
          id: `${w.id}/${i}`,
          label: im.title ?? `${w.label} ${i + 1}`,
          image: im.image,
          title: im.title,
          caption: im.caption,
        }),
      );
    },
  },
});
