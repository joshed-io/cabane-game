import type { MailboxBody } from './fields';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain } from '../../game/textures';

/** A letterbox on the wall. Its flag is up, and it says how many, when something is waiting. */
export default function Mailbox({ p }: LookProps<MailboxBody>) {
  const widget = p.widget;
  const n = widget.count ?? 0;
  const tex = useTexture(
    () =>
      drawnTexture(64, 40, `mailbox:${widget.id}:${n}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#24405a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0f1c28';
        ctx.fillRect(8, 7, w - 16, 4);
        ctx.fillStyle = n ? '#ffe9a8' : '#8fa3b5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 20px ${FONT}`;
        ctx.fillText(n ? String(n) : '–', w / 2, 27);
        grain(ctx, r, w, h, 0.03);
      }),
    [widget.id, n],
  );
  return (
    <Interactable p={p} box={{ size: [0.9, 0.9, 0.5], at: [0, -0.05, 0.25] }}>
      <Box size={[0.62, 0.42, 0.3]} at={[0, -0.1, 0.15]} color="#24405a" />
      <Box size={[0.66, 0.05, 0.34]} at={[0, 0.13, 0.15]} color="#1a3046" />
      <Face size={[0.56, 0.35]} at={[0, -0.1, 0.302]} map={tex} glow={n ? 0.5 : 0.15} />
      <group position={[0.34, -0.2, 0.15]} rotation={[0, 0, n ? 0 : -Math.PI / 2]}>
        <Box size={[0.03, 0.4, 0.03]} at={[0, 0.2, 0]} color="#2a2a2a" />
        <Box size={[0.03, 0.14, 0.2]} at={[0, 0.34, 0.08]} color={n ? '#d8402e' : '#7a3a32'} />
      </group>
    </Interactable>
  );
}
