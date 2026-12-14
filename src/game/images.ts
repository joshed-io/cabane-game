import * as THREE from 'three';
import type { Source } from '../source/types';

// Images from the world, fetched once each and at most a few at a time, so
// walking into a gallery of thirty paintings doesn't fire thirty requests at once.

const MAX_PARALLEL = 4;
/** The longest side of a painting's texture: plenty at the game's resolution. */
const MAX_SIDE = 512;

let running = 0;
const waiting: Array<() => void> = [];

async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const blobs = new WeakMap<Source, Map<string, Promise<Blob>>>();

/** An image's bytes. An `https://` path is fetched directly; anything else is a world path. */
export function imageBlob(source: Source, path: string): Promise<Blob> {
  let bySource = blobs.get(source);
  if (!bySource) blobs.set(source, (bySource = new Map()));
  let p = bySource.get(path);
  if (!p) {
    p = limited(async () => {
      if (/^https?:\/\//.test(path)) {
        const res = await fetch(path, { referrerPolicy: 'no-referrer', credentials: 'omit' });
        if (!res.ok) throw new Error(`Couldn't load ${path}.`);
        return res.blob();
      }
      return source.imageBlob(path);
    });
    // A failure isn't remembered: the next look tries again.
    p.catch(() => bySource!.delete(path));
    bySource.set(path, p);
  }
  return p;
}

function decode(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The image could not be decoded.'));
    };
    img.src = url;
  });
}

export type Picture = { texture: THREE.Texture; aspect: number };

const pictures = new WeakMap<Source, Map<string, Promise<Picture>>>();

/** An image as a texture, scaled down to what a painting needs. */
export function picture(source: Source, path: string): Promise<Picture> {
  let bySource = pictures.get(source);
  if (!bySource) pictures.set(source, (bySource = new Map()));
  let p = bySource.get(path);
  if (!p) {
    p = imageBlob(source, path)
      .then(decode)
      .then((img) => {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 300;
        const k = Math.min(1, MAX_SIDE / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * k));
        canvas.height = Math.max(1, Math.round(h * k));
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        return { texture, aspect: w / h };
      });
    p.catch(() => bySource!.delete(path));
    bySource.set(path, p);
  }
  return p;
}
