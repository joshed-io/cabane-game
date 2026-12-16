import { title } from '../../game/lettering';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, wrapText } from '../../game/textures';

export default function Sheet({ p, style }: LookProps) {
  const { widget } = p;
  const clip = widget.kind === 'checklist';
  const items = widget.content?.items ?? [];
  const [W, H] = p.footprint ?? [1.5, 1.3];
  const tex = useTexture(
    () =>
      drawnTexture(Math.round(W * 110), Math.round(H * 110), widget.id, (ctx, r, w, h) => {
        ctx.fillStyle = clip ? '#955a31' : '#f6efdb';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fff9e9';
        ctx.fillRect(6, 9, w - 12, h - 15);
        ctx.fillStyle = '#283944';
        ctx.textBaseline = 'middle';
        title(ctx, widget.label, 12, 14, w - (clip ? 65 : 24), 32, 18, 8);
        if (clip) {
          ctx.font = 'bold 15px ' + FONT;
          ctx.fillStyle = '#126151';
          ctx.fillText(items.filter((i) => i.done).length + '/' + items.length, w - 48, 30, 38);
        }
        const capacity = Math.min(9, Math.floor((h - 58) / 18));
        const shown = items.length > capacity ? capacity - 1 : items.length;
        const pitch = Math.min(25, (h - 57) / Math.max(3, shown + (shown < items.length ? 1 : 0)));
        for (let i = 0; i < Math.max(3, shown); i++) {
          const y = 49 + pitch * (i + 0.5);
          ctx.fillStyle = '#d5cec0';
          ctx.fillRect(12, y + pitch / 2 - 1, w - 24, 1);
          const item = items[i];
          if (!item || i >= shown) continue;
          const done = clip && item.done;
          if (clip) {
            ctx.strokeStyle = '#316b60';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(14, y - 5, 10, 10);
            if (done) {
              ctx.beginPath();
              ctx.moveTo(15, y);
              ctx.lineTo(19, y + 4);
              ctx.lineTo(26, y - 6);
              ctx.stroke();
            }
          }
          const x = clip ? 31 : 15;
          ctx.fillStyle = done ? '#63756d' : '#202f39';
          const text = item.text.trim() || 'Untitled';
          for (let px = Math.floor(pitch * 0.68); px >= 10; px--) {
            ctx.font = 'bold ' + px + 'px ' + FONT;
            if (ctx.measureText(text).width <= w - x - 13) break;
          }
          const line = wrapText(ctx, text, w - x - 13, 1)[0]!;
          ctx.fillText(line, x, y, w - x - 13);
          if (done) ctx.fillRect(x, y, Math.min(w - x - 13, ctx.measureText(line).width), 1.5);
        }
        if (!items.length || shown < items.length) {
          ctx.fillStyle = '#6b5142';
          ctx.font = 'bold 12px ' + FONT;
          ctx.fillText(
            items.length ? '+' + (items.length - shown) + ' more' : clip ? 'No tasks yet' : 'No entries yet',
            15,
            49 + pitch * (shown + 0.5),
          );
        }
        grain(ctx, r, w, h, 0.018);
      }, W),
    [widget, W, H],
  );
  return (
    <Interactable p={p}>
      <Box size={[W, H, 0.04]} at={[0, 0, 0.02]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.043]} map={tex} glow={0.18} />
      {clip && (
        <>
          <Box size={[0.43, 0.1, 0.045]} at={[0, H / 2 - 0.055, 0.07]} color="#819195" />
          <Box size={[0.32, 0.035, 0.02]} at={[0, H / 2 - 0.035, 0.102]} color="#dce4df" />
        </>
      )}
    </Interactable>
  );
}
