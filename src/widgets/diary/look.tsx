import { todaysWords, type DiaryBody } from './fields';
import { dayKey } from '../from';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, fitText, shade, wrapText } from '../../game/textures';
import { useVisitRows } from '../../ui/kit';

/**
 * A diary lying open, with a ribbon: the date on the left page, and on the
 * right the start of today's page, or ruled lines waiting when there is none.
 */
export default function Diary({ p, style, source }: LookProps<DiaryBody>) {
  const widget = p.widget;
  const mine = useVisitRows(widget, source);
  const day = dayKey();
  const words = todaysWords(widget, mine, day).replace(/^#+\s.*$/gm, '').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 260);
  const cover = widget.colour ?? style.accent;
  const tex = useTexture(
    () =>
      drawnTexture(176, 120, `diary:${widget.id}`, (ctx, _r, w, h) => {
        ctx.fillStyle = '#f4eedb';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(80,110,160,0.22)';
        for (let y = 26; y < h - 6; y += 9) ctx.fillRect(w / 2 + 7, y, w / 2 - 15, 0.6);
        ctx.fillStyle = 'rgba(60,40,20,0.28)';
        ctx.fillRect(w / 2 - 0.7, 0, 1.4, h);
        // The left page: the book's name, the weekday, the day large, the month.
        const d = new Date(`${day}T12:00:00`);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const name = fitText(ctx, widget.title ?? widget.label, w / 2 - 16, 18, [9, 8, 7], (px) => `bold ${px}px ${FONT}`);
        ctx.font = `bold ${name.px}px ${FONT}`;
        ctx.globalAlpha = 0.7;
        name.lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, w / 4, 13 + i * name.lh));
        ctx.globalAlpha = 1;
        ctx.font = `10px ${FONT}`;
        ctx.fillText(d.toLocaleDateString('en-GB', { weekday: 'long' }), w / 4, 42);
        ctx.font = `bold 40px ${FONT}`;
        ctx.fillText(String(d.getDate()), w / 4, 70);
        ctx.font = `10px ${FONT}`;
        ctx.fillText(d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), w / 4, 98);
        // The right page: today's words, in a hand.
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.font = `7px ${HAND}`;
        ctx.fillStyle = '#28324a';
        wrapText(ctx, words, w / 2 - 18, 11).forEach((line, i) => ctx.fillText(line, w / 2 + 9, 24 + i * 9));
      }),
    [widget.id, widget.title, widget.label, day, words],
  );
  return (
    <Interactable p={p}>
      <Box size={[0.5, 0.014, 0.35]} at={[0, 0.007, 0]} color={shade(cover, -0.1)} />
      <Box size={[0.235, 0.02, 0.32]} at={[-0.121, 0.024, 0]} color="#ece3cc" />
      <Box size={[0.235, 0.02, 0.32]} at={[0.121, 0.024, 0]} color="#ece3cc" />
      <Face size={[0.476, 0.32]} at={[0, 0.0345, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.18} />
      {/* The ribbon, out over the bottom edge. */}
      <Box size={[0.018, 0.004, 0.1]} at={[0.03, 0.036, 0.19]} color="#a3342c" />
    </Interactable>
  );
}
