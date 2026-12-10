import { useMemo, type ReactNode } from 'react';
import type { Prop } from '../world/layout';
import type { DecorType } from '../world/schema';
import type { Style } from '../world/style';
import { drawnTexture, grain, hash, rng, shade } from './textures';
import { Box, Face, useTexture } from './widgets';

// Decor: what a room has for the look of it. Built like everything else, from
// boxes and painted faces, and never something to use. A piece's front faces
// +z; one against a wall has its origin on the wall, at the floor.

type Props = { p: Prop; style: Style; glow: boolean };

const GREENS = ['#3f7d4d', '#4f9160', '#2f6a3f', '#5fa06a'];

function Plant({ p }: Props) {
  const leaves = useMemo(() => {
    const r = rng(hash(p.key));
    return Array.from({ length: 7 }, (_, i) => ({
      at: [(r() - 0.5) * 0.3, 0.55 + i * 0.11 + r() * 0.05, (r() - 0.5) * 0.3] as [number, number, number],
      size: 0.2 + r() * 0.16,
      turn: r() * Math.PI,
      color: GREENS[i % GREENS.length]!,
    }));
  }, [p.key]);
  const pot = p.decor.colour ?? '#a8583a';
  return (
    <>
      <Box size={[0.34, 0.3, 0.34]} at={[0, 0.15, 0]} color={pot} />
      <Box size={[0.38, 0.05, 0.38]} at={[0, 0.3, 0]} color={shade(pot, 0.08)} />
      <Box size={[0.04, 0.5, 0.04]} at={[0, 0.55, 0]} color="#5a4a2c" />
      {leaves.map((l, i) => (
        <Box key={i} size={[l.size, l.size * 0.55, l.size]} at={l.at} rot={[0.3, l.turn, 0.2]} color={l.color} />
      ))}
    </>
  );
}

/** A standing lamp. Its shade glows; the room's own lamps do the lighting. */
function Lamp({ p, glow }: Props) {
  const shadeColour = p.decor.colour ?? '#ffdf9e';
  return (
    <>
      <Box size={[0.3, 0.04, 0.3]} at={[0, 0.02, 0]} color="#2a2520" />
      <Box size={[0.035, 1.45, 0.035]} at={[0, 0.76, 0]} color="#2a2520" />
      <mesh position={[0, 1.6, 0]}>
        <boxGeometry args={[0.34, 0.3, 0.34]} />
        {glow ? <meshBasicMaterial color={[1.9, 1.45, 0.8]} toneMapped={false} /> : <meshBasicMaterial color={shadeColour} />}
      </mesh>
    </>
  );
}

function Rug({ p }: Props) {
  const w = p.w ?? 3;
  const d = p.d ?? 2;
  const base = p.decor.colour ?? '#7a2f35';
  const tex = useTexture(
    () =>
      drawnTexture(96, 64, `rug:${p.key}:${base}`, (ctx, r, tw, th) => {
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, tw, th);
        // A border, an inner line, and a row of diamonds down the middle.
        ctx.strokeStyle = shade(base, 0.32);
        ctx.lineWidth = 3;
        ctx.strokeRect(4.5, 4.5, tw - 9, th - 9);
        ctx.strokeStyle = shade(base, -0.14);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(10, 10, tw - 20, th - 20);
        ctx.fillStyle = shade(base, 0.22);
        for (let x = 24; x <= tw - 24; x += 16) {
          ctx.beginPath();
          ctx.moveTo(x, th / 2 - 8);
          ctx.lineTo(x + 6, th / 2);
          ctx.lineTo(x, th / 2 + 8);
          ctx.lineTo(x - 6, th / 2);
          ctx.fill();
        }
        grain(ctx, r, tw, th, 0.05);
      }),
    [p.key, base],
  );
  return <Face size={[w, d]} at={[0, 0.012, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} />;
}

function Bench({ style }: Props) {
  return (
    <>
      <Box size={[1.5, 0.08, 0.46]} at={[0, 0.44, 0]} color={shade(style.wood, 0.12)} />
      {[-0.62, 0.62].map((x) => (
        <Box key={x} size={[0.08, 0.4, 0.4]} at={[x, 0.2, 0]} color={style.wood} />
      ))}
      <Box size={[1.2, 0.05, 0.06]} at={[0, 0.2, 0]} color={style.wood} />
    </>
  );
}

const SPINES = ['#8c2f2f', '#2f5d8c', '#3f7d4d', '#b8862b', '#6a3f8c', '#2f8c86', '#8c5a2f', '#d9cfb6', '#4a4a55'];

function Bookshelf({ p, style }: Props) {
  const W = 1.6;
  const H = 2.1;
  const D = 0.32;
  const books = useMemo(() => {
    const r = rng(hash(p.key));
    const out: Array<{ x: number; y: number; w: number; h: number; color: string; lean: number }> = [];
    for (let shelf = 0; shelf < 4; shelf++) {
      const y0 = 0.1 + shelf * 0.5;
      let x = -W / 2 + 0.08;
      while (x < W / 2 - 0.14) {
        // Now and then a gap, where a book has been taken down.
        if (r() < 0.12) {
          x += 0.1 + r() * 0.12;
          continue;
        }
        const w = 0.04 + r() * 0.05;
        const h = 0.26 + r() * 0.14;
        out.push({ x: x + w / 2, y: y0 + h / 2, w, h, color: SPINES[Math.floor(r() * SPINES.length)]!, lean: r() < 0.08 ? 0.18 : 0 });
        x += w + 0.006;
      }
    }
    return out;
  }, [p.key]);
  return (
    <>
      <Box size={[W, H, 0.03]} at={[0, H / 2, 0.015]} color={shade(style.wood, -0.06)} />
      {[-W / 2 + 0.025, W / 2 - 0.025].map((x) => (
        <Box key={x} size={[0.05, H, D]} at={[x, H / 2, D / 2]} color={style.wood} />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <Box key={i} size={[W, 0.04, D]} at={[0, i === 4 ? H - 0.02 : 0.08 + i * 0.5, D / 2]} color={style.wood} />
      ))}
      {books.map((b, i) => (
        <Box key={i} size={[b.w, b.h, 0.2]} at={[b.x, b.y, D / 2 + 0.02]} rot={[0, 0, b.lean]} color={b.color} />
      ))}
    </>
  );
}

/** A window onto the weather outside, which follows the clock of whoever is playing: day, dusk or night. */
function Window({ p, style, glow }: Props) {
  const hour = new Date().getHours();
  const sky = hour >= 8 && hour < 17 ? 'day' : (hour >= 6 && hour < 8) || (hour >= 17 && hour < 20) ? 'dusk' : 'night';
  const tex = useTexture(
    () =>
      drawnTexture(64, 80, `window:${p.key}:${sky}`, (ctx, r, w, h) => {
        const bands = sky === 'day' ? ['#6fb1e8', '#9ccbf0', '#cfe6f6'] : sky === 'dusk' ? ['#3b4a7a', '#c96f5a', '#f2b06a'] : ['#0c1226', '#141d3a', '#1d2a4d'];
        const g = ctx.createLinearGradient(0, 0, 0, h);
        bands.forEach((c, i) => g.addColorStop(i / (bands.length - 1), c));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        if (sky === 'night') {
          ctx.fillStyle = '#f4f0dc';
          for (let k = 0; k < 26; k++) ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h * 0.8), 1, 1);
          ctx.beginPath();
          ctx.arc(w * 0.72, h * 0.24, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = sky === 'day' ? 'rgba(255,255,255,0.85)' : 'rgba(255,214,170,0.7)';
          for (let k = 0; k < 3; k++) {
            const cx = 10 + r() * (w - 20);
            const cy = 12 + r() * h * 0.4;
            ctx.fillRect(cx - 9, cy, 18, 4);
            ctx.fillRect(cx - 5, cy - 3, 12, 4);
          }
        }
        // The line of the hills.
        ctx.fillStyle = sky === 'night' ? '#070a14' : sky === 'dusk' ? '#2a2233' : '#4d7a55';
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h - 12 - Math.sin(x * 0.09 + r()) * 5 - r() * 3);
        ctx.lineTo(w, h);
        ctx.fill();
      }),
    [p.key, sky],
  );
  const W = 1.1;
  const H = 1.4;
  const y = 1.7;
  const frame = shade(style.trim, 0.1);
  return (
    <>
      <Face size={[W, H]} at={[0, y, 0.03]} map={tex} glow={glow ? (sky === 'night' ? 0.5 : 1.1) : 0.7} />
      <Box size={[W + 0.16, 0.08, 0.08]} at={[0, y + H / 2 + 0.04, 0.04]} color={frame} />
      <Box size={[W + 0.24, 0.07, 0.16]} at={[0, y - H / 2 - 0.035, 0.08]} color={frame} />
      {[-W / 2 - 0.04, W / 2 + 0.04].map((x) => (
        <Box key={x} size={[0.08, H, 0.08]} at={[x, y, 0.04]} color={frame} />
      ))}
      <Box size={[0.04, H, 0.04]} at={[0, y, 0.045]} color={frame} />
      <Box size={[W, 0.04, 0.04]} at={[0, y + 0.1, 0.045]} color={frame} />
    </>
  );
}

const VIEW: Record<DecorType, (props: Props) => ReactNode> = { plant: Plant, lamp: Lamp, rug: Rug, bench: Bench, bookshelf: Bookshelf, window: Window };

export function DecorView(props: Props) {
  const View = VIEW[props.p.decor.type];
  return (
    <group position={[props.p.x, 0, props.p.z]} rotation={[0, props.p.rotY, 0]}>
      <View {...props} />
    </group>
  );
}
