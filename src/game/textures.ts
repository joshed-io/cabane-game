import * as THREE from 'three';
import type { CladdingName, GroundName, OutsideStyle, PathName, RoofName } from '../world/outside';
import type { CeilingName, FloorName, Style, WallName } from '../world/style';

// Every surface in the game is painted here, in code, on a small canvas: no
// image files, nothing to license, and the same picture on every machine. A
// style names three of them (wall, floor, ceiling), each a material in a colour.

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
  outsideCache.forEach((t) => Object.values(t).forEach((x) => x.dispose()));
  outsideCache.clear();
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

/** Wooden panelling from floor to ceiling, with a rail at shoulder height. */
const panelling =
  (base: string, trim: string): Painter =>
  (ctx, r, w, h) => {
    boards(base, true)(ctx, r, w, h);
    ctx.fillStyle = shade(base, -0.12);
    ctx.fillRect(0, Math.round(h * 0.42), w, 3);
    ctx.fillStyle = shade(base, 0.08);
    ctx.fillRect(0, Math.round(h * 0.42), w, 1);
    skirting(ctx, w, h, trim, 6);
  };

/** A fitted carpet: one colour, a soft pile, a faint weave. */
const carpet =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = shade(base, 0.035);
    for (let y = 0; y < h; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < w; x += 4) ctx.fillRect(x, y, 2, 2);
    grain(ctx, r, w, h, 0.045);
  };

// What each material's name paints, in a style's colours.
const WALL: Record<WallName, (s: Style) => Painter> = {
  logs: (s) => logs(s.wallColour),
  brick: (s) => brick(s.wallColour, s.trim),
  stone: (s) => stone(s.wallColour),
  plaster: (s) => plaster(s.wallColour, s.trim),
  wallpaper: (s) => wallpaper(s.wallColour, shade(s.wallColour, 0.04), s.trim),
  panels: (s) => panelling(s.wallColour, s.trim),
};
const FLOOR: Record<FloorName, (s: Style) => Painter> = {
  boards: (s) => boards(s.floorColour),
  parquet: (s) => parquet(s.floorColour),
  flagstones: (s) => flagstones(s.floorColour),
  checker: (s) => checker(s.floorColour, '#44424a'),
  concrete: (s) => concrete(s.floorColour),
  carpet: (s) => carpet(s.floorColour),
};
const CEILING: Record<CeilingName, (s: Style) => Painter> = {
  beams: (s) => beams(s.ceilingColour),
  flat: (s) => flat(s.ceilingColour),
};

export type StyleTextures = { wall: THREE.Texture; floor: THREE.Texture; ceiling: THREE.Texture };

const cache = new Map<string, StyleTextures>();

/** A style's three surfaces, painted once and kept: two rooms that look the same share them. */
export function styleTextures(style: Style): StyleTextures {
  let t = cache.get(style.key);
  if (!t) {
    const seed = hash(style.key);
    t = {
      wall: canvasTexture(WALL_W, WALL_PX, seed, WALL[style.wall](style), true, 2),
      floor: canvasTexture(64, 64, seed + 1, FLOOR[style.floor](style), true, 2),
      ceiling: canvasTexture(64, 64, seed + 2, CEILING[style.ceiling](style), true, 2),
    };
    cache.set(style.key, t);
  }
  return t;
}

// ---- outside: the ground, the path, the house's cladding and its roof ------------

/** Short grass: a green ground with blades of lighter and darker green, and a few flowers' worth of specks. */
const grass =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 0.08);
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 4 + Math.floor(r() * 10), 3 + Math.floor(r() * 8));
    }
    for (let k = 0; k < 260; k++) {
      ctx.fillStyle = shade(base, r() < 0.5 ? 0.09 : -0.1);
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 2 + Math.floor(r() * 2));
    }
    grain(ctx, r, w, h, 0.04);
  };

/** Loose stones: a speckle of lighter and darker grains. */
const gravel =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 420; k++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 0.3);
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 2), 1 + Math.floor(r() * 2));
    }
    grain(ctx, r, w, h, 0.05);
  };

/** Snow, faintly blue in its hollows. */
const snow =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 30; k++) {
      ctx.fillStyle = 'rgba(150,175,205,0.12)';
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 6 + Math.floor(r() * 14), 2 + Math.floor(r() * 4));
    }
    grain(ctx, r, w, h, 0.025);
  };

/** Boards laid one above the other, each overlapping the one below: what a clapboard house is clad in. */
const siding =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    const n = 9;
    for (let y = 0; y < h; y += n) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = shade(base, -0.08 + (i / n) * 0.1);
        ctx.fillRect(0, y + i, w, 1);
      }
      ctx.fillStyle = shade(base, -0.22);
      ctx.fillRect(0, y + n - 1, w, 1);
    }
    grain(ctx, r, w, h, 0.025);
  };

/** Rows of tabs, each row set half a tab over from the last. */
const shingles =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = shade(base, -0.18);
    ctx.fillRect(0, 0, w, h);
    const rowH = 8;
    const tab = 10;
    for (let row = 0, y = 0; y < h; y += rowH, row++) {
      for (let x = row % 2 ? -tab / 2 : 0; x < w; x += tab) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.12);
        ctx.fillRect(x + 1, y, tab - 1, rowH - 1);
        ctx.fillStyle = shade(base, -0.1);
        ctx.fillRect(x + 1, y + rowH - 2, tab - 1, 1);
      }
    }
    grain(ctx, r, w, h, 0.04);
  };

/** Clay tiles: rounded rows, light on their crowns. */
const tiles =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    const n = 8;
    for (let x = 0; x < w; x += n) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = shade(base, 0.08 - Math.abs(i / (n - 1) - 0.4) * 0.3);
        ctx.fillRect(x + i, 0, 1, h);
      }
    }
    for (let y = 0; y < h; y += 10) {
      ctx.fillStyle = shade(base, -0.22);
      ctx.fillRect(0, y, w, 1);
    }
    grain(ctx, r, w, h, 0.04);
  };

/** Slate: dark rectangles, a little uneven. */
const slate =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    ctx.fillStyle = shade(base, -0.12);
    ctx.fillRect(0, 0, w, h);
    for (let row = 0, y = 0; y < h; y += 8, row++) {
      for (let x = row % 2 ? -6 : 0; x < w; x += 12) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.1);
        ctx.fillRect(x + 1, y + 1, 11, 7);
      }
    }
    grain(ctx, r, w, h, 0.03);
  };

/** Corrugated tin: ribs running down the slope. */
const tin =
  (base: string): Painter =>
  (ctx, r, w, h) => {
    for (let x = 0; x < w; x++) {
      ctx.fillStyle = shade(base, Math.sin((x / 6) * Math.PI * 2) * 0.08);
      ctx.fillRect(x, 0, 1, h);
    }
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = 'rgba(120,70,40,0.12)';
      ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2, 4 + Math.floor(r() * 10));
    }
    grain(ctx, r, w, h, 0.03);
  };

const GROUND: Record<GroundName, (c: string) => Painter> = { grass, gravel, paving: flagstones, snow, sand: gravel };
const PATH: Record<PathName, (c: string) => Painter> = { gravel, flagstones, boards: (c) => boards(c, true) };
const CLAD: Record<CladdingName, (s: OutsideStyle) => Painter> = {
  logs: (s) => logs(s.houseColour),
  siding: (s) => siding(s.houseColour),
  brick: (s) => brick(s.houseColour, '#b8ada0'),
  stone: (s) => stone(s.houseColour),
  plaster: (s) => plaster(s.houseColour, shade(s.houseColour, -0.25)),
};
const ROOF: Record<RoofName, (c: string) => Painter> = { shingles, tiles, slate, tin };

export type OutsideTextures = { ground: THREE.Texture; path: THREE.Texture; porch: THREE.Texture; walls: THREE.Texture; roof: THREE.Texture };
const outsideCache = new Map<string, OutsideTextures>();

/** The yard's surfaces, painted once per look. Each covers one cell (2 m) and repeats. */
export function outsideTextures(s: OutsideStyle): OutsideTextures {
  let t = outsideCache.get(s.key);
  if (!t) {
    const seed = hash(s.key);
    t = {
      ground: canvasTexture(64, 64, seed, GROUND[s.ground](s.groundColour), true, 2),
      path: canvasTexture(64, 64, seed + 1, PATH[s.path](s.pathColour), true, 2),
      porch: canvasTexture(64, 64, seed + 2, boards('#8a6a48', true), true, 2),
      walls: canvasTexture(WALL_W, WALL_PX, seed + 3, CLAD[s.house](s), true, 2),
      roof: canvasTexture(64, 64, seed + 4, ROOF[s.roof](s.roofColour), true, 2),
    };
    outsideCache.set(s.key, t);
  }
  return t;
}

// ---- signs and faces: text and drawings on widgets ------------------------------

const FONT = '"Courier New", ui-monospace, monospace';

/** Break text into lines no wider than `maxWidth`, at most `maxLines` of them. */
export function wrapText(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  // A line break in the text is kept; within a line, words wrap.
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/.{2}$/, '')}…`;
  }
  return lines;
}

/** Text centred on a plain ground: a door sign, a chalk heading. */
/**
 * Text set as large as fits a box: the first of `sizes` (largest first) at which
 * every wrapped line fits. At the smallest, what's left over is cut with an ellipsis.
 * It leaves the context's font set to the size it chose.
 */
export function fitText(ctx: Ctx, text: string, maxW: number, maxH: number, sizes: number[], font: (px: number) => string, leading = 1.18): { px: number; lh: number; lines: string[] } {
  for (const px of sizes) {
    ctx.font = font(px);
    const lh = px * leading;
    const lines = wrapText(ctx, text, maxW, 99);
    if (lines.length * lh <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) return { px, lh, lines };
  }
  const px = sizes[sizes.length - 1]!;
  ctx.font = font(px);
  const lh = px * leading;
  return { px, lh, lines: wrapText(ctx, text, maxW, Math.max(1, Math.floor(maxH / lh))) };
}

/** Markdown as plain words, for text painted on something in a room. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*>\s?/gm, '')
    .replace(/(\*\*|__|\*|_|`|~~)/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** Dark ink on a light ground, light ink on a dark one. */
export function inkOn(hex: string, dark = '#2b2118', light = '#f6ecd4'): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? dark : light;
}

type TextOpts = { w?: number; h?: number; bg?: string; fg?: string; size?: number; border?: string; lines?: number };

/** Words on a ground, in a box `w` by `h` at the canvas's origin: what `textTexture` paints, and each cell of `textAtlas`. */
function paintText(ctx: Ctx, text: string, opts: TextOpts): void {
  const { w = 256, h = 64, bg = '#2b2118', fg = '#f1e3c4', size = 30, border, lines: maxLines = 1 } = opts;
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
}

export function textTexture(text: string, opts: TextOpts = {}): THREE.CanvasTexture {
  return canvasTexture(opts.w ?? 256, opts.h ?? 64, hash(text), (ctx) => paintText(ctx, text, opts), false);
}

/**
 * Several `textTexture`s on one canvas, `cols` across, each in a cell `w` by
 * `h`, so things lettered alike (the door signs) are one texture and one draw.
 * Returns the texture and, for each entry, its cell as uv bounds.
 */
export function textAtlas(entries: Array<{ text: string } & TextOpts>, w: number, h: number, cols = 4): { tex: THREE.CanvasTexture; cells: Array<[number, number, number, number]> } {
  const rows = Math.max(1, Math.ceil(entries.length / cols));
  const tex = canvasTexture(w * cols, h * rows, hash(entries.map((e) => e.text).join('|')), (ctx) => {
    entries.forEach((e, i) => {
      ctx.save();
      ctx.translate((i % cols) * w, Math.floor(i / cols) * h);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      paintText(ctx, e.text, { ...e, w, h });
      ctx.restore();
    });
  }, false);
  const cells = entries.map((_, i): [number, number, number, number] => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    // v runs up from the bottom of the canvas.
    return [c / cols, 1 - (r + 1) / rows, (c + 1) / cols, 1 - r / rows];
  });
  return { tex, cells };
}

/** The most canvas pixels one face is painted with in Smooth: 8 MB of picture before its smaller copies. */
const FACE_PIXELS = 2 ** 21;
/** Canvas pixels to a metre that a lettered face aims for in Smooth: enough to read crisply from a step away. */
const FACE_DENSITY = 600;

/**
 * A free drawing on a canvas, for a widget's face. `metres` is how wide the
 * face hangs. A wall piece is drawn at about 100 units to the metre, which at
 * the 4× of Smooth is soft to read from close by, so a face that gives its
 * width is painted finer in Smooth, up to 8×, until it reaches FACE_DENSITY (6× for most).
 * A large face takes the finest whole step that keeps it under FACE_PIXELS.
 */
export function drawnTexture(w: number, h: number, key: string, paint: Painter, metres?: number): THREE.CanvasTexture {
  const wanted = metres ? Math.max(4, Math.min(8, Math.ceil((FACE_DENSITY * metres) / w))) : 4;
  const k = Math.max(2, Math.min(wanted, Math.floor(Math.sqrt(FACE_PIXELS / (w * h)))));
  return canvasTexture(w, h, hash(key), paint, false, k / 4);
}

export { FONT, grain };
