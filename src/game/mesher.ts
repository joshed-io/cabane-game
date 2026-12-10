// Geometry gathered into one piece per material, as the walls and floors are:
// whatever is outside is drawn in a handful of meshes however much of it there
// is. Boxes and quads go in; a BufferGeometry comes out. A piece made of plain
// colours keeps its colour per vertex, so a whole fence, every tree and the
// porch's posts are a single draw.
//
// No React and no textures here: it runs in the tests too.

export type V3 = [number, number, number];

export class Mesher {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];

  indices: number[] = [];

  get empty(): boolean {
    return this.indices.length === 0;
  }

  /** Four corners in order round the quad, the normal it faces along, and a colour (linear RGB) or the uv of each corner. */
  quad(corners: [V3, V3, V3, V3], n: V3, uv: Array<[number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]], color?: V3): void {
    const base = this.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      this.positions.push(...corners[i]!);
      this.normals.push(...n);
      this.uvs.push(...uv[i]!);
      if (color) this.colors.push(...color);
    }
    const [a, b, c] = corners;
    if (facing(a, b, c, n)) this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  tri(corners: [V3, V3, V3], n: V3, uv: Array<[number, number]>, color?: V3): void {
    const base = this.positions.length / 3;
    for (let i = 0; i < 3; i++) {
      this.positions.push(...corners[i]!);
      this.normals.push(...n);
      this.uvs.push(...uv[i]!);
      if (color) this.colors.push(...color);
    }
    const [a, b, c] = corners;
    if (facing(a, b, c, n)) this.indices.push(base, base + 1, base + 2);
    else this.indices.push(base, base + 2, base + 1);
  }

  /** A box centred at `at`, turned `rotY` about its own vertical axis. Uvs run one per metre, so a textured box tiles. */
  box(at: V3, size: V3, color?: V3, rotY = 0): void {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const p = (x: number, y: number, z: number): V3 => [at[0] + x * cos + z * sin, at[1] + y, at[2] - x * sin + z * cos];
    const r = (x: number, z: number): V3 => [x * cos + z * sin, 0, -x * sin + z * cos];
    const uv = (a: number, b: number): Array<[number, number]> => [[0, 0], [a, 0], [a, b], [0, b]];
    // +y, -y
    this.quad([p(-hx, hy, -hz), p(hx, hy, -hz), p(hx, hy, hz), p(-hx, hy, hz)], [0, 1, 0], uv(size[0], size[2]), color);
    if (at[1] - hy > 0.001) this.quad([p(-hx, -hy, -hz), p(hx, -hy, -hz), p(hx, -hy, hz), p(-hx, -hy, hz)], [0, -1, 0], uv(size[0], size[2]), color);
    // +z, -z
    this.quad([p(-hx, -hy, hz), p(hx, -hy, hz), p(hx, hy, hz), p(-hx, hy, hz)], r(0, 1), uv(size[0], size[1]), color);
    this.quad([p(hx, -hy, -hz), p(-hx, -hy, -hz), p(-hx, hy, -hz), p(hx, hy, -hz)], r(0, -1), uv(size[0], size[1]), color);
    // +x, -x
    this.quad([p(hx, -hy, hz), p(hx, -hy, -hz), p(hx, hy, -hz), p(hx, hy, hz)], r(1, 0), uv(size[2], size[1]), color);
    this.quad([p(-hx, -hy, -hz), p(-hx, -hy, hz), p(-hx, hy, hz), p(-hx, hy, -hz)], r(-1, 0), uv(size[2], size[1]), color);
  }
}

function facing(a: V3, b: V3, c: V3, n: V3): boolean {
  const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  return cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0;
}

/** A `#rrggbb` as linear RGB, which is what a vertex colour is read as. */
export function linear(hex: string, amount = 0): V3 {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const s = Math.max(0, Math.min(1, v / 255 + amount));
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
