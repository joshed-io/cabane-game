import { title } from '../../game/lettering';
import type { Source } from '../../source/types';
type Pin = {
  colour: 'yellow' | 'pink' | 'green' | 'blue' | 'orange' | 'white';
  done?: boolean;
  kind: string;
  text: string;
  image?: string;
};
type BoardBody = { pins: Pin[] };
import { Box, Face, HAND, Interactable, usePicture, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, fitText, grain, wrapText } from '../../game/textures';
import { useMemo } from 'react';

// A cork board: post-its, todos and photos, the urgent ones with a red pin.

const PAPER: Record<Pin['colour'], string> = {
  yellow: '#f6e27a',
  pink: '#f4b3c2',
  green: '#bde0ae',
  blue: '#b0d2ee',
  orange: '#f5c084',
  white: '#f4f0e2',
};

type Rect = { x: number; y: number; w: number; h: number };

/** Where each pin sits on a board's face, in the face's own pixels (100 to the metre), and how many didn't fit. */
function pinRects(n: number, wide: boolean): { W: number; H: number; top: number; rects: Rect[]; more: number } {
  const W = wide ? 320 : 160;
  const H = wide ? 150 : 120;
  const top = wide ? 32 : 30;
  const cols = wide ? (n <= 8 ? 4 : 5) : n <= 4 ? 2 : 3;
  const rows = 2;
  const shown = Math.min(n, cols * rows);
  const pitchX = (W - 12) / cols;
  const pitchY = (H - top - 4) / rows;
  const rects = Array.from({ length: shown }, (_, i) => ({
    x: 6 + (i % cols) * pitchX + 3,
    y: top + Math.floor(i / cols) * pitchY + 3,
    w: pitchX - 6,
    h: pitchY - 7,
  }));
  return { W, H, top, rects, more: n - shown };
}

export default function Board({ p, style, source }: LookProps<BoardBody>) {
  const wide = p.span === 2;
  const widget = p.widget;
  const lay = useMemo(() => pinRects(widget.pins.length, wide), [widget.pins.length, wide]);
  const tex = useTexture(
    () =>
      drawnTexture(lay.W, lay.H, `board:${widget.id}`, (ctx, r, w, h) => {
        // Cork, with the board's name on a strip of paper along the top.
        ctx.fillStyle = '#b98b57';
        ctx.fillRect(0, 0, w, h);
        for (let k = 0; k < 220; k++) {
          ctx.fillStyle = r() < 0.5 ? 'rgba(90,58,28,0.22)' : 'rgba(236,200,150,0.2)';
          ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2));
        }
        grain(ctx, r, w, h, 0.05);
        ctx.fillStyle = '#efe6cf';
        const tw = w - 16;
        ctx.fillRect(w / 2 - tw / 2, 4, tw, lay.top - 8);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        title(ctx, widget.label, 10, 4, w - 20, lay.top - 8, 13);
        if (!widget.pins.length) ctx.fillText('No cards yet', w / 2, h / 2);
        lay.rects.forEach((rect, i) => {
          const pin = widget.pins[i]!;
          const last = i === lay.rects.length - 1 && lay.more > 0;
          const hot = widget.flag;
          ctx.save();
          ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
          ctx.rotate((r() - 0.5) * 0.09);
          const x = -rect.w / 2;
          const y = -rect.h / 2;
          // A soft shadow, then the paper.
          ctx.fillStyle = 'rgba(40,24,10,0.3)';
          ctx.fillRect(x + 1.5, y + 2, rect.w, rect.h);
          ctx.fillStyle = last ? '#efe6cf' : PAPER[pin.colour];
          ctx.fillRect(x, y, rect.w, rect.h);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          if (last) {
            // The last place says how many more there are, instead of holding one of them.
            ctx.fillStyle = '#5a4a36';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `bold 15px ${HAND}`;
            ctx.fillText(`+${lay.more + 1}`, 0, 0);
          } else if (pin.kind === 'photo') {
            // A white border with room for a word underneath; the picture itself is laid over this once it has loaded.
            ctx.fillStyle = '#8f8676';
            ctx.fillRect(x + 3, y + 3, rect.w - 6, rect.h - 13);
            ctx.fillStyle = '#4a4034';
            ctx.font = `bold 7px ${HAND}`;
            ctx.textAlign = 'center';
            ctx.fillText(wrapText(ctx, pin.text, rect.w - 6, 1)[0] ?? '', 0, y + rect.h - 9);
          } else {
            const todo = pin.kind === 'todo';
            const indent = todo ? 10 : 0;
            // A few words are written large; more are written smaller, down to what can still be read up close.
            const fit = fitText(
              ctx,
              pin.text.trim() || 'Untitled',
              rect.w - 8 - indent,
              rect.h - 11,
              rect.w > 60 ? [10, 9, 8, 7, 6, 5] : [8, 7, 6, 5],
              (px) => `bold ${px}px ${HAND}`,
              1.12,
            );
            ctx.fillStyle = pin.done ? 'rgba(43,33,24,0.45)' : '#2b2118';
            fit.lines.forEach((l, k) => ctx.fillText(l, x + 4 + indent, y + 8 + k * fit.lh));
            if (todo) {
              ctx.strokeStyle = '#2b2118';
              ctx.lineWidth = 1;
              ctx.strokeRect(x + 4.5, y + 8.5, 6, 6);
              if (pin.done) {
                ctx.strokeStyle = '#2f7d43';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x + 5, y + 11);
                ctx.lineTo(x + 7.5, y + 14);
                ctx.lineTo(x + 12, y + 7);
                ctx.stroke();
              }
            }
          }
          if (hot && !last) {
            ctx.strokeStyle = '#c0392b';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 0.75, y + 0.75, rect.w - 1.5, rect.h - 1.5);
          }
          // The pin.
          ctx.fillStyle = hot && !last ? '#d8402e' : '#3a3a40';
          ctx.beginPath();
          ctx.arc(0, y + 3.5, hot && !last ? 3 : 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }, lay.W / 100),
    [widget.id, widget.label, widget.pins, widget.flag, lay],
  );
  const W = lay.W / 100;
  const H = lay.H / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.2, H + 0.2, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.12, H + 0.12, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.1} />
      {lay.rects.map((rect, i) => {
        const pin = widget.pins[i]!;
        if (pin.kind !== 'photo' || !pin.image || (i === lay.rects.length - 1 && lay.more > 0)) return null;
        // The photo's window on the board's face, turned from the face's pixels into metres.
        const win = { w: (rect.w - 6) / 100, h: (rect.h - 13) / 100 };
        const at: [number, number, number] = [(rect.x + rect.w / 2) / 100 - W / 2, H / 2 - (rect.y + 3 + (rect.h - 13) / 2) / 100, 0.058];
        return <PinnedPhoto key={i} image={pin.image} source={source} zone={p.zone} at={at} win={win} />;
      })}
    </Interactable>
  );
}

/** A photo pinned to a board: the image, fitted inside the space the board's face left for it. */
function PinnedPhoto({
  image,
  source,
  zone,
  at,
  win,
}: {
  image: string;
  source: Source;
  zone: number;
  at: [number, number, number];
  win: { w: number; h: number };
}) {
  const { pic } = usePicture(source, image, zone);
  if (!pic) return null;
  const w = Math.min(win.w, win.h * pic.aspect);
  return (
    <mesh position={at}>
      <planeGeometry args={[w, w / pic.aspect]} />
      <meshBasicMaterial map={pic.texture} color="#d9d4cc" />
    </mesh>
  );
}
