import { TABLE, type Table } from '../world/layout';
import type { Style } from '../world/style';
import { Box } from './parts';
import { shade } from './textures';

/** A table the game put in a room: a top and four legs. What's on it is drawn by each thing's own look. */
export function TableView({ t, style }: { t: Table; style: Style }) {
  const legX = TABLE.w / 2 - 0.08;
  const legZ = TABLE.d / 2 - 0.08;
  const leg = TABLE.top - 0.06;
  return (
    <group
      userData={{ widgetId: t.key }}
      scale={[t.size * (t.wide ? 1.6 : 1), t.size, t.size]}
      position={[t.x, 0, t.z]}
      rotation={[0, t.rotY, 0]}
    >
      <Box size={[TABLE.w, 0.06, TABLE.d]} at={[0, TABLE.top - 0.03, 0]} color={shade(style.wood, 0.1)} />
      {[-legX, legX].flatMap((x) =>
        [-legZ, legZ].map((z) => <Box key={`${x},${z}`} size={[0.07, leg, 0.07]} at={[x, leg / 2, z]} color={style.wood} />),
      )}
    </group>
  );
}
