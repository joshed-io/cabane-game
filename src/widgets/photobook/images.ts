import type { Source } from '../../source/types';

// The photobook's own image loading. A book can hold hundreds of photos at
// full size, so it keeps only the few pages around the one open (`PAGES_KEPT`),
// and its contents view keeps small copies, made once each and only for the
// thumbnails that come into view. Nothing here is fetched before it's wanted.

/** Full-size pages kept as object URLs: the open one, its neighbours, and a few just left. */
const PAGES_KEPT = 7;
/** The longest side of a thumbnail, in pixels. */
const THUMB = 220;
/** Thumbnails fetched at once. */
const PARALLEL = 4;

const fetchImage = async (source: Source, path: string): Promise<Blob> => {
  if (/^https?:\/\//.test(path)) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Couldn't load ${path}.`);
    return res.blob();
  }
  return source.imageBlob(path);
};

const pages = new WeakMap<Source, Map<string, Promise<string>>>();

/** A page's image as an object URL. The least recently asked for are let go beyond `PAGES_KEPT`. */
export function pageImage(source: Source, path: string): Promise<string> {
  let kept = pages.get(source);
  if (!kept) pages.set(source, (kept = new Map()));
  let p = kept.get(path);
  if (p) {
    // Asked again: the most recent, so the last to go.
    kept.delete(path);
    kept.set(path, p);
    return p;
  }
  p = fetchImage(source, path).then((blob) => URL.createObjectURL(blob));
  p.catch(() => kept!.delete(path));
  kept.set(path, p);
  while (kept.size > PAGES_KEPT) {
    const [oldest, gone] = kept.entries().next().value as [string, Promise<string>];
    kept.delete(oldest);
    // An <img> already showing it keeps its picture.
    gone.then((url) => URL.revokeObjectURL(url), () => {});
  }
  return p;
}

let running = 0;
const queue: Array<() => void> = [];
async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((go) => queue.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    queue.shift()?.();
  }
}

function shrink(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth || THUMB;
      const h = img.naturalHeight || THUMB;
      const k = Math.min(1, THUMB / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((small) => (small ? resolve(URL.createObjectURL(small)) : reject(new Error('The thumbnail could not be made.'))), 'image/jpeg', 0.8);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The image could not be decoded.'));
    };
    img.src = url;
  });
}

const thumbs = new WeakMap<Source, Map<string, Promise<string>>>();

/**
 * A small copy of an image, as an object URL, kept for the visit. `wanted` is
 * asked again when its turn comes: a thumbnail scrolled past before then isn't
 * fetched at all.
 */
export function thumbImage(source: Source, path: string, wanted: () => boolean): Promise<string> {
  let made = thumbs.get(source);
  if (!made) thumbs.set(source, (made = new Map()));
  const have = made.get(path);
  if (have) return have;
  const p = limited(async () => {
    if (!wanted()) throw new Error('not wanted');
    return shrink(await fetchImage(source, path));
  });
  p.catch(() => made!.delete(path));
  made.set(path, p);
  return p;
}
