import { useMemo } from 'react';
import type { DocumentsBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, hash, rng, shade } from '../../game/textures';

/** A writing desk with the room's papers on it: the more documents, the higher the stacks. */
export default function Documents({ p, style }: LookProps<DocumentsBody>) {
  const widget = p.widget;
  const n = Math.max(1, widget.count ?? widget.files?.length ?? 3);
  const stacks = useMemo(() => {
    const r = rng(hash(widget.id));
    // Up to three stacks; each sheet is a centimetre, so a long shelf of files reads as a real pile.
    const per = [Math.ceil(n / 2), Math.floor(n / 3), Math.floor(n / 6)].filter((k) => k > 0);
    return per.map((k, i) => ({ x: -0.38 + i * 0.36 + (r() - 0.5) * 0.03, z: (r() - 0.5) * 0.08, turn: (r() - 0.5) * 0.3, h: Math.min(0.34, 0.012 * k + 0.01) }));
  }, [widget.id, n]);
  const sheet = useTexture(
    () =>
      drawnTexture(48, 64, `sheet:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4efdf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.fillRect(6, 7, 22 + Math.floor(r() * 10), 3);
        ctx.fillStyle = '#8b7d6a';
        for (let y = 16; y < h - 8; y += 5) ctx.fillRect(6, y, 16 + Math.floor(r() * 20), 1.5);
      }),
    [widget.id],
  );
  const top = 0.76;
  return (
    <Interactable p={p} box={{ size: [1.5, 1.7, 0.95], at: [0, 0.85, 0] }}>
      <Box size={[1.4, 0.06, 0.75]} at={[0, top - 0.03, 0]} color={shade(style.wood, 0.1)} />
      <Box size={[1.3, 0.14, 0.04]} at={[0, top - 0.13, 0.33]} color={style.wood} />
      {[-0.62, 0.62].flatMap((x) => [-0.3, 0.3].map((z) => <Box key={`${x},${z}`} size={[0.07, top - 0.06, 0.07]} at={[x, (top - 0.06) / 2, z]} color={style.wood} />))}
      {stacks.map((s, i) => (
        <group key={i} position={[s.x, top, s.z]} rotation={[0, s.turn, 0]}>
          <Box size={[0.24, s.h, 0.32]} at={[0, s.h / 2, 0]} color="#e9e2cd" />
          <Face size={[0.24, 0.32]} at={[0, s.h + 0.002, 0]} rot={[-Math.PI / 2, 0, 0]} map={sheet} glow={0.2} />
        </group>
      ))}
      {/* A tray for what's been read. */}
      <Box size={[0.3, 0.03, 0.36]} at={[0.5, top + 0.015, -0.12]} color="#5b6470" />
      <Box size={[0.3, 0.07, 0.02]} at={[0.5, top + 0.05, -0.3]} color="#5b6470" />
    </Interactable>
  );
}
