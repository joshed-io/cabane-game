import { letter, title } from '../../game/lettering';
import { Box, Face, HAND, Interactable, usePicture, useTexture, type LookProps } from '../../game/parts';
import { drawnTexture, grain } from '../../game/textures';

export default function Card({ p, source, style }: LookProps<{ image?: string; text: string }>) {
  const { id, title: heading, image, text } = p.widget;
  const { pic } = usePicture(source, image, p.zone);
  const W = 1.16, H = 1.46;
  const header = heading.trim() ? 38 : 0;
  const body = pic ? '' : text || (image ? 'Picture unavailable' : 'Add a picture or text');
  const paper = useTexture(() => drawnTexture(160, 200, 'card:' + id, (ctx, random, w, h) => {
    ctx.fillStyle = '#fff3d8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#382519';
    if (header) title(ctx, heading, 6, 3, w - 12, header - 6, 21, 1, true);
    if (body) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      letter(ctx, body, HAND, 10, header + 6, w - 20, h - header - 16, 16, 10, true);
    }
    grain(ctx, random, w, h, 0.02);
  }, W), [id, heading, body, header]);
  const top = H * header / 200;
  const height = H - top;
  const ratio = (pic?.aspect ?? 1) * height / W;
  return (
    <Interactable p={p}>
      <Box size={[1.2, 1.5, 0.04]} at={[0, 0, 0.02]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.043]} map={paper} glow={0.18} />
      {pic && (
        <mesh position={[0, -top / 2, 0.047]} name="card-photo">
          {/* Crop the plane's UVs. The cached texture may also be on a painting. */}
          <planeGeometry key={ratio} args={[W, height]} onUpdate={geometry => {
            const uv = geometry.getAttribute('uv');
            const u = Math.min(1, 1 / ratio), v = Math.min(1, ratio);
            for (let i = 0; i < 4; i++)
              uv.setXY(i, 0.5 + (i % 2 - 0.5) * u, 0.5 + (i < 2 ? 0.5 : -0.5) * v);
            uv.needsUpdate = true;
          }} />
          <meshBasicMaterial map={pic.texture} />
        </mesh>
      )}
    </Interactable>
  );
}
