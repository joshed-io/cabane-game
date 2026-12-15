import { useMemo } from 'react';
type TrayBody = { count: number };
import { Box, Face, Interactable, useCard, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, hash, rng, shade } from '../../game/textures';

/** A wooden in-tray, its pile of papers as high as there are papers waiting. */
export default function Tray({ p, style }: LookProps<TrayBody>) {
  const widget = p.widget;
  // A paper marked in this visit leaves the pile at once, not when the cabin next loads.

  const n = widget.content?.items?.filter((i) => !i.done).length ?? 0;
  const card = useCard(widget, n + ' waiting');
  const sheets = useMemo(() => {
    const r = rng(hash(widget.id));
    // One sheet a centimetre, so three papers are a small pile and twelve a tall one; the top few sit askew.
    return Array.from({ length: Math.min(n, 14) }, (_, i) => ({ y: 0.016 + i * 0.01, turn: (r() - 0.5) * 0.12, dx: (r() - 0.5) * 0.015 }));
  }, [widget.id, n]);
  const sheet = useTexture(
    () =>
      drawnTexture(48, 64, `tray:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4efdf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.fillRect(6, 7, 20 + Math.floor(r() * 12), 3);
        ctx.fillStyle = '#8b7d6a';
        for (let y = 16; y < h - 8; y += 5) ctx.fillRect(6, y, 14 + Math.floor(r() * 22), 1.5);
      }),
    [widget.id],
  );
  const wood = shade(style.wood, 0.04);
  const rim = 0.045;
  return (
    <Interactable p={p} box={{ size: [0.44, 0.3, 0.5], at: [0, 0.1, 0] }}>
      <Box size={[0.3, 0.012, 0.38]} at={[0, 0.006, 0]} color={wood} />
      <Box size={[0.3, rim, 0.012]} at={[0, rim / 2, 0.185]} color={wood} />
      <Box size={[0.3, rim, 0.012]} at={[0, rim / 2, -0.185]} color={wood} />
      <Box size={[0.012, rim, 0.38]} at={[0.145, rim / 2, 0]} color={wood} />
      <Box size={[0.012, rim, 0.38]} at={[-0.145, rim / 2, 0]} color={wood} />
      <Face size={[0.43, 0.2]} at={[0, 0.095, 0.25]} rot={[-0.55, 0, 0]} map={card} glow={0.26} />
      {sheets.map((s, i) => (
        <group key={i} position={[s.dx, s.y, 0]} rotation={[0, s.turn, 0]}>
          <Box size={[0.24, 0.008, 0.33]} at={[0, 0, 0]} color="#e9e2cd" />
          {i === sheets.length - 1 && <Face size={[0.24, 0.33]} at={[0, 0.0045, 0]} rot={[-Math.PI / 2, 0, 0]} map={sheet} glow={0.2} />}
        </group>
      ))}
    </Interactable>
  );
}
