import { useMemo } from 'react';
type PhotobookBody = { title?: string; cover?: string; colour?: string; leaves: { image?: string }[]; pages?: { image?: string }[] };
import { Box, Face, Interactable, usePicture, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, FONT, grain, hash, inkOn, rng, shade } from '../../game/textures';

const COVERS = ['#35553a', '#6b2f2a', '#2f4a6b', '#7a5a2e', '#4a2f5a', '#2e5a5a'];

/** The album's size lying flat: landscape, wider than a book. */
const W = 0.38;
const D = 0.28;
/** Thickness: a thin album, thicker the more pages it holds, up to `PAGES_THICK` pages. */
const THIN = 0.022;
const THICK = 0.062;
const PAGES_THICK = 200;

/**
 * A closed album lying on the table, a little askew, its title on the cover and
 * its cover photo above the title when it has one. The cover is one painted
 * face and the rest is boxes, so it costs a room what a `book` does.
 */
export default function Photobook({ p, source }: LookProps<PhotobookBody>) {
  const widget = p.widget;
  const name = widget.title ?? widget.label;
  const cloth = widget.colour ?? COVERS[hash(widget.id) % COVERS.length]!;
  const { pic } = usePicture(source, widget.cover, p.zone);
  const [turn, slide] = useMemo(() => {
    const r = rng(hash(widget.id));
    return [(r() - 0.5) * 0.24, (r() - 0.5) * 0.04];
  }, [widget.id]);
  const n = widget.leaves?.length ?? widget.pages?.length ?? 0;
  const t = THIN + (THICK - THIN) * Math.min(1, n / PAGES_THICK);
  const photo = pic?.texture.image as CanvasImageSource | undefined;

  const tex = useTexture(
    () =>
      drawnTexture(96, 72, `photobook:${widget.id}:${cloth}:${name}:${photo ? 'photo' : ''}`, (ctx, r, w, h) => {
        ctx.fillStyle = cloth;
        ctx.fillRect(0, 0, w, h);
        grain(ctx, r, w, h, 0.06);
        const ink = inkOn(cloth, '#2b2118', '#efe2bc');
        // The spine's band down the left, as albums have.
        ctx.fillStyle = shade(cloth, -0.1);
        ctx.fillRect(0, 0, 9, h);
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.5;
        ctx.strokeRect(12.5, 3.5, w - 16, h - 7);
        ctx.globalAlpha = 1;
        const left = 12;
        const inner = w - left;
        let plateTop = h * 0.3;
        if (photo) {
          // The photo set into the cover, fitted to its shape, above a label.
          const pw = (photo as { width: number }).width || 4;
          const ph = (photo as { height: number }).height || 3;
          const k = Math.min((inner - 24) / pw, (h * 0.44) / ph);
          const dw = pw * k;
          const dh = ph * k;
          const x = left + (inner - dw) / 2;
          const y = 6;
          ctx.fillStyle = '#f3ecdc';
          ctx.fillRect(x - 2, y - 2, dw + 4, dh + 4);
          ctx.drawImage(photo, x, y, dw, dh);
          plateTop = y + dh + 4;
        }
        // The title on a paper label, as large as it fits.
        const plateH = photo ? h - plateTop - 5 : h * 0.42;
        const plateW = inner - 12;
        const px0 = left + 6;
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(px0, plateTop, plateW, plateH);
        ctx.strokeStyle = shade(cloth, -0.2);
        ctx.strokeRect(px0 + 1.5, plateTop + 1.5, plateW - 3, plateH - 3);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const tx = fitText(ctx, name, plateW - 8, plateH - 5, [18, 16, 14, 13, 12, 11, 10, 9, 8], (px) => `bold ${px}px ${FONT}`, 1.1);
        const y0 = plateTop + (plateH - tx.lines.length * tx.lh) / 2 + 1;
        tx.lines.forEach((l, i) => ctx.fillText(l, px0 + plateW / 2, y0 + i * tx.lh));
      }),
    [widget.id, cloth, name, photo],
  );

  const board = 0.006;
  return (
    <Interactable p={p}>
      <group rotation={[0, turn, 0]} position={[slide, 0, 0]}>
        {/* The back board, the block of pages, the front board, and the spine. */}
        <Box size={[W, board, D]} at={[0, board / 2, 0]} color={shade(cloth, -0.08)} />
        <Box size={[W - 0.012, t - 2 * board, D - 0.012]} at={[0.004, t / 2, 0]} color="#efe8d6" />
        <Box size={[W, board, D]} at={[0, t - board / 2, 0]} color={cloth} />
        <Box size={[0.014, t + 0.002, D + 0.002]} at={[-W / 2 + 0.005, t / 2, 0]} color={shade(cloth, -0.14)} />
        <Face size={[W - 0.006, D - 0.006]} at={[0, t + 0.0005, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.1} />
      </group>
    </Interactable>
  );
}
