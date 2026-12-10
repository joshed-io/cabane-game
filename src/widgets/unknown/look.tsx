import { Interactable, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, FONT, grain, shade } from '../../game/textures';

/** What the game draws for a type it doesn't know. */
export default function Crate({ p }: LookProps) {
  const tex = useTexture(
    () =>
      drawnTexture(64, 64, `crate:${p.widget.id}`, (ctx, r, w, h) => {
        const base = '#9a6f3f';
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 16) {
          ctx.fillStyle = shade(base, (r() - 0.5) * 0.1);
          ctx.fillRect(0, y, w, 16);
          ctx.fillStyle = shade(base, -0.2);
          ctx.fillRect(0, y, w, 1);
        }
        ctx.fillStyle = shade(base, -0.14);
        ctx.fillRect(0, 0, w, 6);
        ctx.fillRect(0, h - 6, w, 6);
        ctx.fillRect(0, 0, 6, h);
        ctx.fillRect(w - 6, 0, 6, h);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 30px ${FONT}`;
        ctx.fillText('?', w / 2, h / 2 + 2);
        grain(ctx, r, w, h, 0.04);
      }),
    [p.widget.id],
  );
  return (
    <Interactable p={p} box={{ size: [0.95, 1.9, 0.95], at: [0, 0.95, 0] }}>
      <mesh position={[0, 0.4, 0]} rotation={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.8, 0.8]} />
        <meshLambertMaterial map={tex} />
      </mesh>
    </Interactable>
  );
}
