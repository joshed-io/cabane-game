import { useMemo } from 'react';
import { lastEntries, type JournalBody } from './fields';
import { Box, Face, HAND, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, fitText, wrapText } from '../../game/textures';
import { mergeRows, useVisitRows } from '../../ui/kit';

/** An open notebook with a pencil: the prompt on the left page, the newest entry on the right. */
export default function Journal({ p, style, source }: LookProps<JournalBody>) {
  const widget = p.widget;
  const mine = useVisitRows(widget, source);
  const last = useMemo(() => lastEntries(mergeRows(widget.rows ?? [], mine), 1)[0]?.result ?? '', [widget.rows, mine]);
  const tex = useTexture(
    () =>
      drawnTexture(160, 112, `journal:${widget.id}:${last}`, (ctx, _r, w, h) => {
        ctx.fillStyle = '#f5efdc';
        ctx.fillRect(0, 0, w, h);
        // Ruled lines on both pages, and the fold.
        ctx.fillStyle = 'rgba(80,110,160,0.25)';
        for (let y = 22; y < h - 6; y += 9) {
          ctx.fillRect(8, y, w / 2 - 14, 0.6);
          ctx.fillRect(w / 2 + 6, y, w / 2 - 14, 0.6);
        }
        ctx.fillStyle = 'rgba(60,40,20,0.25)';
        ctx.fillRect(w / 2 - 0.6, 0, 1.2, h);
        ctx.fillStyle = '#2b2118';
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'center';
        const head = fitText(ctx, widget.prompt ?? widget.title ?? widget.label, w / 2 - 18, 50, [10, 9, 8, 7], (px) => `bold ${px}px ${FONT}`);
        ctx.font = `bold ${head.px}px ${FONT}`;
        head.lines.forEach((line, i) => ctx.fillText(line, w / 4, 20 + i * 9));
        ctx.textAlign = 'left';
        ctx.font = `7px ${HAND}`;
        ctx.fillStyle = '#28324a';
        wrapText(ctx, last.replace(/\s+/g, ' '), w / 2 - 16, 10).forEach((line, i) => ctx.fillText(line, w / 2 + 8, 20 + i * 9));
      }),
    [widget.id, widget.prompt, widget.title, widget.label, last],
  );
  return (
    <Interactable p={p} box={{ size: [0.5, 0.2, 0.5], at: [0, 0.08, 0] }}>
      <Box size={[0.44, 0.02, 0.32]} at={[0, 0.01, 0]} color={style.accent} />
      <Face size={[0.42, 0.29]} at={[0, 0.022, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.18} />
      <group position={[0.16, 0.03, 0.05]} rotation={[0, 0.5, 0]}>
        <Box size={[0.012, 0.012, 0.17]} at={[0, 0, 0]} color="#d9a531" />
        <Box size={[0.013, 0.013, 0.02]} at={[0, 0, -0.09]} color="#c98a8a" />
      </group>
    </Interactable>
  );
}
