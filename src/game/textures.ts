import * as THREE from 'three';
import type { ThemeName } from '../world/schema';

// Every surface in the game is painted here, in code, on a small canvas: no
// image files, nothing to license, and the same picture on every machine. A
// theme is three of them (wall, floor, ceiling) and a couple of colours.

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A colour made lighter (amount > 0) or darker (amount < 0). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amount)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx, r: () => number, w: number, h: number) => void;

/** Sprinkle every pixel a little lighter or darker: what makes a flat colour look like a material. */
function grain(ctx: Ctx, r: () => number, _w: number, _h: number, amount: number): void {
  // The whole canvas, which is finer than w by h when the pictures are drawn in detail.
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (r() - 0.5) * 2 * amount * 255;
    img.data[i] = Math.max(0, Math.min(255, img.data[i]! + d));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + d));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + d));
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * How many canvas pixels paint one pixel of a picture. At 1 every picture is
 * as small as it's written and shown in blocks: the pixel look. Above 1 the
 * same pictures are painted that many times finer and smoothed between pixels,
 * so edges and lettering come out clean.
 */
let detail = 1;

export function setTextureDetail(n: number): void {
  if (n === detail) return;
  detail = n;
  cache.forEach((t) => [t.wall, t.floor, t.ceiling].forEach((x) => x.dispose()));
  cache.clear();
}

/** `fine` multiplies the detail for a picture seen large and close: a wall, a floor. */
export function canvasTexture(w: number, h: number, seed: number, paint: Painter, repeat = true, fine = 1): THREE.CanvasTexture {
  const k = detail > 1 ? detail * fine : 1;
  const canvas = document.createElement('canvas');
  canvas.width = w * k;
  canvas.height = h * k;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.scale(k, k);
  paint(ctx, rng(seed), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = k > 1 ? THREE.LinearFilter : THREE.NearestFilter;
  tex.minFilter = k > 1 ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = k > 1 ? 16 : 4;
  return tex;
}

// ---- walls: 64 px across one cell, 104 px from floor to ceiling ---------------

const WALL_W = 64;
const WALL_PX = 104;

/** A dark board along the bottom of a wall. */
function skirting(ctx: Ctx, w: number, h: number, colour: string, px = 5): void {
  ctx.fillStyle = colour;
  ctx.fillRect(0, h - px, w, px);
  ctx.fillStyle = shade(colour, 0.08);
  ctx.fillRect(0, h - px, w, 1);
}

const logs =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    const rowH = 13;
    for (let y = 0; y < h; y += rowH) {
      for (let i = 0; i < rowH; i++) {
        // Round: lightest a third of the way down, darkest at the seam.
        const t = i / (rowH - 1);
        ctx.fillStyle = shade(base, 0.1 - Math.abs(t - 0.3) * 0.3);
        ctx.fillRect(0, y + i, w, 1);
      }
      ctx.fillStyle = shade(base, -0.26);
      ctx.fillRect(0, y + rowH - 1, w, 1);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = shade(base, -0.1);
        ctx.fillRect(Math.floor(r() * w), y + 2 + Math.floor(r() * (rowH - 5)), 3 + Math.floor(r() * 9), 1);
      }
      if (r() < 0.5) {
        ctx.fillStyle = shade(base, -0.18);
        const kx = Math.floor(r() * (w - 4));
        ctx.fillRect(kx, y + 4, 3, 2);
      }
    }
    grain(ctx, r, w, h, 0.035);
  };

const brick =
  (base: string, mortar: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = mortar;
    ctx.fillRect(0, 0, w, h);
    const bh = 8;
    const bw = 16;
    for (let row = 0, y = 0; y < h; y += bh, row++) {
      for (let x = row % 2 ? -bw / 2 : 0; x < w; x += bw) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.14);
        ctx.fillRect(x + 1, y + 1, bw - 1, bh - 1);
      }
    }
    grain(ctx, r, w, h, 0.04);
  };

const stone =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = shade(base, -0.22);
    ctx.fillRect(0, 0, w, h);
    const bh = 13;
    for (let row = 0, y = 0; y < h; y += bh, row++) {
      let x = row % 2 ? -10 : 0;
      while (x < w) {
        const bw = 14 + Math.floor(r() * 14);
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.16);
        ctx.fillRect(x + 1, y + 1, bw - 1, bh - 1);
        ctx.fillStyle = shade(base, 0.1);
        ctx.fillRect(x + 1, y + 1, bw - 1, 1);
        x += bw;
      }
    }
    grain(ctx, r, w, h, 0.05);
  };

const plaster =
  (base: string, trim: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = shade(base, -0.04);
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2 + Math.floor(r() * 6), 1);
    }
    grain(ctx, r, w, h, 0.02);
    skirting(ctx, w, h, trim, 6);
  };

/** Striped paper above, wooden panels below, and a rail between them. */
const wallpaper =
  (paper: string, stripe: string, wood: string): Painter =>
  (ctx, r, w, h) => {
    const dado = Math.round(h * 0.66);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, dado);
    ctx.fillStyle = stripe;
    for (let x = 0; x < w; x += 16) ctx.fillRect(x + 5, 0, 6, dado);
    ctx.fillStyle = shade(paper, 0.14);
    for (let y = 6; y < dado - 4; y += 16) for (let x = 0; x < w; x += 16) ctx.fillRect(x + (y % 32 === 6 ? 0 : 8), y, 2, 2);
    ctx.fillStyle = wood;
    ctx.fillRect(0, dado, w, h - dado);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = shade(wood, -0.1);
      ctx.fillRect(x + 4, dado + 6, 24, h - dado - 14);
      ctx.fillStyle = shade(wood, 0.05);
      ctx.fillRect(x + 6, dado + 8, 20, h - dado - 18);
    }
    ctx.fillStyle = shade(wood, 0.12);
    ctx.fillRect(0, dado, w, 3);
    grain(ctx, r, w, h, 0.025);
    skirting(ctx, w, h, shade(wood, -0.16), 4);
  };

// ---- floors and ceilings: 64 px square, one cell ------------------------------

const boards =
  (base: string, vertical = false): Painter =>
  (ctx, r, w, h) => {
    const n = 16;
    for (let i = 0; i < (vertical ? w : h); i += n) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 0.1);
      if (vertical) ctx.fillRect(i, 0, n, h);
      else ctx.fillRect(0, i, w, n);
      ctx.fillStyle = shade(base, -0.2);
      if (vertical) ctx.fillRect(i, 0, 1, h);
      else ctx.fillRect(0, i, w, 1);
      // Where one board ends and the next begins.
      const cut = Math.floor(r() * (vertical ? h : w));
      if (vertical) ctx.fillRect(i, cut, n, 1);
      else ctx.fillRect(cut, i, 1, n);
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = shade(base, -0.07);
        if (vertical) ctx.fillRect(i + 2 + Math.floor(r() * (n - 4)), Math.floor(r() * h), 1, 4 + Math.floor(r() * 10));
        else ctx.fillRect(Math.floor(r() * w), i + 2 + Math.floor(r() * (n - 4)), 4 + Math.floor(r() * 10), 1);
      }
    }
    grain(ctx, r, w, h, 0.03);
  };

const parquet =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    const n = 16;
    for (let y = 0; y < h; y += n) {
      for (let x = 0; x < w; x += n) {
        const across = (x / n + y / n) % 2 === 0;
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = shade(base, (r() - 0.5) * 0.12);
          if (across) ctx.fillRect(x, y + k * 4, n, 4);
          else ctx.fillRect(x + k * 4, y, 4, n);
          ctx.fillStyle = shade(base, -0.14);
          if (across) ctx.fillRect(x, y + k * 4, n, 1);
          else ctx.fillRect(x + k * 4, y, 1, n);
        }
      }
    }
    grain(ctx, r, w, h, 0.025);
  };

const flagstones =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = shade(base, -0.2);
    ctx.fillRect(0, 0, w, h);
    const n = 32;
    for (let y = 0; y < h; y += n) {
      for (let x = 0; x < w; x += n) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.14);
        ctx.fillRect(x + 1, y + 1, n - 2, n - 2);
      }
    }
    grain(ctx, r, w, h, 0.05);
  };

const checker =
  (a: string, b: string): Painter =>
  (ctx, r, w, h) => {
    const n = 16;
    for (let y = 0; y < h; y += n) {
      for (let x = 0; x < w; x += n) {
        ctx.fillStyle = (x / n + y / n) % 2 ? a : b;
        ctx.fillRect(x, y, n, n);
      }
    }
    grain(ctx, r, w, h, 0.03);
  };

const concrete =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 30; k++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 0.12);
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 5), 1 + Math.floor(r() * 3));
    }
    ctx.fillStyle = shade(base, -0.12);
    ctx.fillRect(0, 0, w, 1);
    ctx.fillRect(0, 0, 1, h);
    grain(ctx, r, w, h, 0.05);
  };

/** Planks with a heavy beam across them. */
const beams =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    boards(base, true)(ctx, r, w, h);
    ctx.fillStyle = shade(base, -0.16);
    ctx.fillRect(0, 26, w, 12);
    ctx.fillStyle = shade(base, -0.26);
    ctx.fillRect(0, 37, w, 1);
    ctx.fillStyle = shade(base, -0.06);
    ctx.fillRect(0, 26, w, 1);
  };

const flat =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    grain(ctx, r, w, h, 0.018);
  };

export type Theme = {
  wall: Painter;
  floor: Painter;
  ceiling: Painter;
  /** A colour for this room on the map, and for small trims. */
  accent: string;
  /** The colour of woodwork in this room: frames, door signs. */
  wood: string;
};

export const THEME: Record<ThemeName, Theme> = {
  cabin: { wall: logs('#8f5f38'), floor: boards('#7a5230'), ceiling: beams('#5a3d26'), accent: '#c98b4a', wood: '#5a3a20' },
  study: { wall: wallpaper('#33584a', '#3b6454', '#5b3a22'), floor: boards('#5c3a24'), ceiling: flat('#d2c8ae'), accent: '#4f8a72', wood: '#4a2e1a' },
  gallery: { wall: plaster('#e9e4d6', '#8a7a62'), floor: parquet('#b98d58'), ceiling: flat('#f0ece2'), accent: '#d8cfb6', wood: '#6e5a3c' },
  stone: { wall: stone('#7d7970'), floor: flagstones('#66625b'), ceiling: flat('#4c4a46'), accent: '#8f8b82', wood: '#4d4034' },
  workshop: { wall: brick('#96503a', '#b8ada0'), floor: concrete('#85827c'), ceiling: beams('#4e4035'), accent: '#b86a4c', wood: '#54402c' },
  parlour: { wall: wallpaper('#6d3340', '#7b3e4b', '#e6dcc6'), floor: checker('#d9d0b9', '#44424a'), ceiling: flat('#e4dccb'), accent: '#a4505f', wood: '#5d3b28' },
};

export type ThemeTextures = { wall: THREE.Texture; floor: THREE.Texture; ceiling: THREE.Texture };

const cache = new Map<ThemeName, ThemeTextures>();

export function themeTextures(name: ThemeName): ThemeTextures {
  let t = cache.get(name);
  if (!t) {
    const theme = THEME[name];
    const seed = hash(name);
    t = {
      wall: canvasTexture(WALL_W, WALL_PX, seed, theme.wall, true, 2),
      floor: canvasTexture(64, 64, seed + 1, theme.floor, true, 2),
      ceiling: canvasTexture(64, 64, seed + 2, theme.ceiling, true, 2),
    };
    cache.set(name, t);
  }
  return t;
}

// ---- signs and faces: text and drawings on widgets ------------------------------

const FONT = '"Courier New", ui-monospace, monospace';

/** Break text into lines no wider than `maxWidth`, at most `maxLines` of them. */
export function wrapText(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/.{2}$/, '')}…`;
  }
  return lines;
}

/** Text centred on a plain ground: a door sign, a chalk heading. */
export function textTexture(text: string, opts: { w?: number; h?: number; bg?: string; fg?: string; size?: number; border?: string; lines?: number } = {}): THREE.CanvasTexture {
  const { w = 256, h = 64, bg = '#2b2118', fg = '#f1e3c4', size = 30, border, lines: maxLines = 1 } = opts;
  return canvasTexture(
    w,
    h,
    hash(text),
    (ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      }
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let px = size;
      ctx.font = `bold ${px}px ${FONT}`;
      // One line shrinks to fit; several lines wrap.
      if (maxLines === 1) {
        while (px > 10 && ctx.measureText(text).width > w - 24) {
          px -= 2;
          ctx.font = `bold ${px}px ${FONT}`;
        }
        ctx.fillText(text, w / 2, h / 2 + 1);
      } else {
        const lines = wrapText(ctx, text, w - 24, maxLines);
        const lh = px * 1.15;
        lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * lh));
      }
    },
    false,
  );
}

/** A free drawing on a canvas, for a widget's face. */
export function drawnTexture(w: number, h: number, key: string, paint: Painter): THREE.CanvasTexture {
  return canvasTexture(w, h, hash(key), paint, false);
}

export { FONT, grain };
