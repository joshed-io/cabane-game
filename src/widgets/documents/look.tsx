import { useMemo } from 'react';
type DocumentsBody = { count: number; files: object[] };
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, hash, rng } from '../../game/textures';

/** Papers on a table: one pile, or two side by side, higher the more documents there are. */
export default function Documents({ p }: LookProps<DocumentsBody>) {
  const widget = p.widget;
  const n = Math.max(1, widget.count ?? widget.files?.length ?? 3);
  const stacks = useMemo(() => {
    const r = rng(hash(widget.id));
    // Each sheet is a centimetre, so a long run of files reads as a real pile.
    const per = n > 6 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n];
    return per.map((k, i) => ({
      x: per.length === 1 ? 0 : -0.1 + i * 0.2,
      z: (r() - 0.5) * 0.05,
      turn: (r() - 0.5) * 0.3,
      h: Math.min(0.22, 0.01 * k + 0.008),
    }));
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
  const one = stacks.length === 1;
  return (
    <Interactable p={p} box={{ size: [0.46, 0.5, 0.6], at: [0, 0.2, 0] }}>
      {stacks.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.turn, 0]}>
          <Box size={one ? [0.22, s.h, 0.3] : [0.17, s.h, 0.24]} at={[0, s.h / 2, 0]} color="#e9e2cd" />
          <Face size={one ? [0.22, 0.3] : [0.17, 0.24]} at={[0, s.h + 0.002, 0]} rot={[-Math.PI / 2, 0, 0]} map={sheet} glow={0.2} />
        </group>
      ))}
    </Interactable>
  );
}
