import { CELL, DOOR_H, WALL_H, type Layout } from '../world/layout';
import type { Style } from '../world/style';

// The floor plan as triangles. For every floor cell: a floor, a ceiling, and a
// wall on each side where the neighbour is solid or lower. Surfaces are grouped
// by zone, style and kind: a room's walls are one mesh, drawn only when the room
// can be seen (rooms.tsx), and the hall's another.

export type SurfaceKind = 'wall' | 'floor' | 'ceiling';

export type Surface = {
  /** The zone whose cells these are: 0 the hall, n the room `plans[n - 1]`. */
  zone: number;
  style: Style;
  kind: SurfaceKind;
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
};

type V = [number, number, number];

function pushQuad(s: Surface, corners: [V, V, V, V], uv: [number, number][], n: V): void {
  const base = s.positions.length / 3;
  for (let i = 0; i < 4; i++) {
    s.positions.push(...corners[i]!);
    s.normals.push(...n);
    s.uvs.push(...uv[i]!);
  }
  // Wind the triangles so they face along the normal, whichever way the corners ran.
  const [a, b, c] = corners;
  const e1: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross: V = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const facing = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0;
  if (facing) s.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else s.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

export function buildSurfaces(layout: Layout): Surface[] {
  const { cols, rows, floor, zone, door } = layout;
  const surfaces = new Map<string, Surface>();
  let at = 0;
  const surface = (style: Style, kind: SurfaceKind): Surface => {
    const key = `${at}/${style.key}/${kind}`;
    let s = surfaces.get(key);
    if (!s) surfaces.set(key, (s = { zone: at, style, kind, positions: [], normals: [], uvs: [], indices: [] }));
    return s;
  };
  const styleOf = (z: number): Style => layout.styles[Math.max(0, z)]!;
  // Outside has no ceiling: nothing inside ever puts up a wall against it. The yard is drawn in house.ts.
  const outside = layout.yard?.ground;
  const heightAt = (cx: number, cz: number): number => {
    if (cx < 0 || cz < 0 || cx >= cols || cz >= rows) return 0;
    const i = cz * cols + cx;
    return outside?.[i] ? Infinity : !floor[i] ? 0 : door[i] ? DOOR_H : WALL_H;
  };

  for (let cz = 0; cz < rows; cz++) {
    for (let cx = 0; cx < cols; cx++) {
      const i = cz * cols + cx;
      if (!floor[i] || outside?.[i]) continue;
      at = Math.max(0, zone[i]!);
      const style = styleOf(zone[i]!);
      const h = heightAt(cx, cz);
      const x0 = cx * CELL;
      const x1 = x0 + CELL;
      const z0 = cz * CELL;
      const z1 = z0 + CELL;

      pushQuad(surface(style, 'floor'), [[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], [[0, 0], [0, 1], [1, 1], [1, 0]], [0, 1, 0]);
      pushQuad(surface(style, 'ceiling'), [[x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0]], [[0, 0], [0, 1], [1, 1], [1, 0]], [0, -1, 0]);

      // A wall wherever the neighbour is lower than this cell: solid (0), or a doorway.
      const sides: Array<{ nx: number; nz: number; a: [number, number]; b: [number, number]; n: V }> = [
        { nx: cx, nz: cz - 1, a: [x0, z0], b: [x1, z0], n: [0, 0, 1] },
        { nx: cx, nz: cz + 1, a: [x1, z1], b: [x0, z1], n: [0, 0, -1] },
        { nx: cx - 1, nz: cz, a: [x0, z1], b: [x0, z0], n: [1, 0, 0] },
        { nx: cx + 1, nz: cz, a: [x1, z0], b: [x1, z1], n: [-1, 0, 0] },
      ];
      for (const side of sides) {
        const low = heightAt(side.nx, side.nz);
        if (low >= h) continue;
        // v runs once from floor to ceiling, so a wall's painted skirting stays at the floor.
        const v0 = low / WALL_H;
        const v1 = h / WALL_H;
        pushQuad(
          surface(style, 'wall'),
          [[side.a[0], low, side.a[1]], [side.b[0], low, side.b[1]], [side.b[0], h, side.b[1]], [side.a[0], h, side.a[1]]],
          [[0, v0], [1, v0], [1, v1], [0, v1]],
          side.n,
        );
      }
    }
  }
  return [...surfaces.values()];
}
