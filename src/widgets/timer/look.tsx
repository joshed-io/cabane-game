import { clock, type TimerBody } from './fields';
import { left, useSession } from './session';
import { Box, Face, Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, fitText, shade } from '../../game/textures';

/** A desk timer: a wedge with a display, lit while a session runs, showing the time left. */
export default function Timer({ p, style, glow }: LookProps<TimerBody>) {
  const widget = p.widget;
  const session = useSession(widget.id);
  const running = session?.since != null;
  const shown = clock(session ? left(session) : widget.minutes * 60_000);
  const tex = useTexture(
    () =>
      drawnTexture(120, 64, `timer:${widget.id}:${shown}:${running}`, (ctx, _r, w, h) => {
        ctx.fillStyle = running ? '#16261b' : '#1d1a17';
        ctx.fillRect(0, 0, w, h);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = running ? '#7dffa0' : session ? '#e8c46a' : '#c9bfa8';
        ctx.font = `bold 30px ${FONT}`;
        ctx.fillText(shown, w / 2, 26);
        ctx.fillStyle = '#9d9483';
        const label = fitText(ctx, widget.label, w - 12, 14, [10, 9, 8], (px) => `${px}px ${FONT}`);
        ctx.font = `${label.px}px ${FONT}`;
        ctx.fillText(label.lines[0] ?? '', w / 2, h - 11);
      }),
    [widget.id, widget.label, shown, running, session !== null],
  );
  return (
    <Interactable p={p} box={{ size: [0.4, 0.3, 0.4], at: [0, 0.12, 0] }}>
      <Box size={[0.3, 0.04, 0.2]} at={[0, 0.02, 0]} color={shade(style.wood, -0.1)} />
      <group position={[0, 0.11, 0]} rotation={[-0.35, 0, 0]}>
        <Box size={[0.3, 0.17, 0.08]} at={[0, 0, 0]} color="#3a3530" />
        <Face size={[0.26, 0.138]} at={[0, 0, 0.041]} map={tex} glow={running && glow ? 0.6 : 0.3} />
      </group>
      <Box size={[0.06, 0.025, 0.04]} at={[0.09, 0.2, -0.01]} color={running ? '#c4553f' : '#8a8178'} />
    </Interactable>
  );
}
