import type { SkyName } from '../world/outside';

// The sky, by the player's own clock or as the level pins it: what a window
// shows inside, and what the yard has overhead. One source, so a window and the
// yard always agree.

export type Phase = 'day' | 'dusk' | 'night';

/** Day from 8 to 17, dusk either side of it, night the rest. */
export function phaseAt(sky: SkyName | undefined, at = new Date()): Phase {
  if (sky && sky !== 'clock') return sky;
  const hour = at.getHours();
  return hour >= 8 && hour < 17 ? 'day' : (hour >= 6 && hour < 8) || (hour >= 17 && hour < 20) ? 'dusk' : 'night';
}

/** Overhead to the horizon. */
export const SKY_BANDS: Record<Phase, [string, string, string]> = {
  day: ['#4f93d8', '#86b9e6', '#cfe3f2'],
  dusk: ['#2f3c6e', '#9a5f7a', '#f0a86a'],
  night: ['#060a18', '#0c1530', '#1a2648'],
};

/** The light outside, by phase: the sun (or the moon), the sky's own light, and what comes from everywhere. */
export const DAYLIGHT: Record<Phase, { sun: string; sunI: number; sky: string; ground: string; hemiI: number; ambient: string; ambientI: number; lampK: number; hills: [string, string] }> = {
  day: { sun: '#fff1d8', sunI: 2.3, sky: '#cde3ff', ground: '#6b7a4a', hemiI: 1.15, ambient: '#ffffff', ambientI: 0.45, lampK: 0.2, hills: ['#86a58c', '#5d7f4f'] },
  dusk: { sun: '#ffb070', sunI: 1.25, sky: '#f2b48a', ground: '#4a3a3a', hemiI: 0.8, ambient: '#ffe2cc', ambientI: 0.4, lampK: 0.75, hills: ['#6a5368', '#3d3042'] },
  night: { sun: '#a8b8ff', sunI: 0.4, sky: '#3a4a7a', ground: '#101418', hemiI: 0.5, ambient: '#b8c4ff', ambientI: 0.4, lampK: 1, hills: ['#141d34', '#0b1122'] },
};

/**
 * Where the sun is (or the moon, at night), as a direction towards it: up the
 * east at dawn, over the south at midday, down the west at dusk. East is +x,
 * the way the hall runs; south is +z.
 */
export function sunDirection(phase: Phase, sky: SkyName | undefined, at = new Date()): [number, number, number] {
  let h = at.getHours() + at.getMinutes() / 60;
  if (sky && sky !== 'clock') h = sky === 'day' ? 13 : sky === 'dusk' ? 18.5 : 1;
  const daylit = phase !== 'night';
  // Across the sky from 6 to 20 by day; the moon crosses from 20 to 6.
  const t = daylit ? Math.max(0.04, Math.min(0.96, (h - 6) / 14)) : (((h - 20 + 24) % 24) / 10) % 1;
  const a = Math.PI * t;
  const elev = Math.max(0.12, Math.sin(a)) * (daylit ? 0.95 : 0.8);
  const x = Math.cos(a);
  const z = Math.sin(a) * 0.6;
  const k = Math.hypot(x, z) || 1;
  const flat = Math.cos(elev);
  return [(x / k) * flat, Math.sin(elev), (z / k) * flat];
}

type Ctx = CanvasRenderingContext2D;

/** The sky in a window: bands from overhead to the horizon, stars or clouds, and the line of the hills. */
export function paintWindowSky(ctx: Ctx, r: () => number, w: number, h: number, phase: Phase): void {
  const bands = phase === 'day' ? ['#6fb1e8', '#9ccbf0', '#cfe6f6'] : phase === 'dusk' ? ['#3b4a7a', '#c96f5a', '#f2b06a'] : ['#0c1226', '#141d3a', '#1d2a4d'];
  const g = ctx.createLinearGradient(0, 0, 0, h);
  bands.forEach((c, i) => g.addColorStop(i / (bands.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (phase === 'night') {
    ctx.fillStyle = '#f4f0dc';
    for (let k = 0; k < 26; k++) ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h * 0.8), 1, 1);
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.24, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = phase === 'day' ? 'rgba(255,255,255,0.85)' : 'rgba(255,214,170,0.7)';
    for (let k = 0; k < 3; k++) {
      const cx = 10 + r() * (w - 20);
      const cy = 12 + r() * h * 0.4;
      ctx.fillRect(cx - 9, cy, 18, 4);
      ctx.fillRect(cx - 5, cy - 3, 12, 4);
    }
  }
  ctx.fillStyle = phase === 'night' ? '#070a14' : phase === 'dusk' ? '#2a2233' : '#4d7a55';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h - 12 - Math.sin(x * 0.09 + r()) * 5 - r() * 3);
  ctx.lineTo(w, h);
  ctx.fill();
}

/** The dome overhead, wrapped round a sphere: the top half is the sky, the horizon is the middle line. */
export function paintDome(ctx: Ctx, r: () => number, w: number, h: number, phase: Phase): void {
  const [top, mid, horizon] = SKY_BANDS[phase];
  const g = ctx.createLinearGradient(0, 0, 0, h / 2);
  g.addColorStop(0, top);
  g.addColorStop(0.6, mid);
  g.addColorStop(1, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = horizon;
  ctx.fillRect(0, h / 2, w, h / 2);
  if (phase === 'night') {
    for (let k = 0; k < 900; k++) {
      const y = r() ** 1.4 * h * 0.44;
      ctx.fillStyle = `rgba(244,240,220,${0.3 + r() * 0.7})`;
      const s = r() < 0.08 ? 1.5 : 1;
      ctx.fillRect(r() * w, y, s, s);
    }
  } else {
    // Long thin clouds, low in the sky.
    ctx.fillStyle = phase === 'day' ? 'rgba(255,255,255,0.55)' : 'rgba(255,200,160,0.45)';
    for (let k = 0; k < 40; k++) {
      const cx = r() * w;
      const cy = h * (0.24 + r() * 0.2);
      const cw = 30 + r() * 90;
      ctx.fillRect(cx, cy, cw, 5);
      ctx.fillRect(cx + cw * 0.2, cy - 4, cw * 0.5, 5);
    }
  }
}

/** Two ridges of hills round the horizon, far ones paler, on a clear ground. */
export function paintHills(ctx: Ctx, r: () => number, w: number, h: number, phase: Phase): void {
  ctx.clearRect(0, 0, w, h);
  const [far, near] = DAYLIGHT[phase].hills;
  const ridge = (colour: string, base: number, amp: number, f: number) => {
    const o1 = r() * 10;
    const o2 = r() * 10;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, h);
    // Whole waves round the ring, so the ends meet.
    for (let x = 0; x <= w; x += 2) {
      const a = (x / w) * Math.PI * 2;
      const y = base - amp * (0.55 * Math.sin(a * f + o1) + 0.3 * Math.sin(a * (f * 2 + 1) + o2) + 0.15 * Math.sin(a * 17 + o1));
      ctx.lineTo(x, Math.max(1, y));
    }
    ctx.lineTo(w, h);
    ctx.fill();
  };
  ridge(far, h * 0.5, h * 0.3, 3);
  ridge(near, h * 0.72, h * 0.22, 5);
}
