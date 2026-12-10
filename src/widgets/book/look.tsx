import { useMemo } from 'react';
import type { BookBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain, hash, inkOn, rng, shade } from '../../game/textures';

const COVERS = ['#6b2f2a', '#2f4a6b', '#35553a', '#5a4a2a', '#4a2f5a'];

/** A closed book lying on the table, a little askew, its title on the cover. */
export default function Book({ p }: LookProps<BookBody>) {
  const widget = p.widget;
  const name = widget.title ?? widget.label;
  const cover = widget.colour ?? COVERS[hash(widget.id) % COVERS.length]!;
  const turn = useMemo(() => (rng(hash(widget.id))() - 0.5) * 0.5, [widget.id]);
  const tex = useTexture(
    () =>
      drawnTexture(64, 88, `book:${widget.id}:${cover}:${name}`, (ctx, r, w, h) => {
        ctx.fillStyle = cover;
        ctx.fillRect(0, 0, w, h);
        const ink = inkOn(cover, '#2b2118', '#e9d9a8');
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 1;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.globalAlpha = 1;
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const t = fitText(ctx, name, w - 14, h * 0.55, [12, 10, 9, 8, 7], (px) => `bold ${px}px ${FONT}`, 1.15);
        const y0 = h * 0.38 - (t.lines.length * t.lh) / 2;
        t.lines.forEach((l, i) => ctx.fillText(l, w / 2, y0 + i * t.lh));
        grain(ctx, r, w, h, 0.05);
      }),
    [widget.id, cover, name],
  );
  return (
    <Interactable p={p} box={{ size: [0.42, 0.2, 0.5], at: [0, 0.08, 0] }}>
      <group rotation={[0, turn, 0]}>
        {/* Boards, and the pages between them. */}
        <Box size={[0.24, 0.006, 0.33]} at={[0, 0.003, 0]} color={shade(cover, -0.08)} />
        <Box size={[0.23, 0.044, 0.32]} at={[0.004, 0.028, 0]} color="#ece3cc" />
        <Box size={[0.24, 0.006, 0.33]} at={[0, 0.053, 0]} color={cover} />
        <Box size={[0.012, 0.056, 0.33]} at={[-0.123, 0.028, 0]} color={shade(cover, -0.12)} />
        <Face size={[0.22, 0.31]} at={[0.002, 0.0565, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.1} />
      </group>
    </Interactable>
  );
}
