import { CELL, DOOR_H, EAVE_H, GROUND, PORCH_H, type Layout, type Prop, type Yard } from '../world/layout';
import { Mesher, linear, type V3 } from './mesher';

// The outside of the house as geometry: the ground, the path, the porch, the
// house's outer walls and its roof, and the fence. One Mesher per material, so
// all of it is a handful of draws. Read off the layout's grid, like the rooms.
//
// No React and no textures: src/game/outside.tsx turns these into meshes.

export type OutsidePieces = {
  ground: Mesher;
  path: Mesher;
  porch: Mesher;
  /** The house's outer walls and its gable ends, in the house's cladding. */
  walls: Mesher;
  /** Both slopes of the roof, and the porch's. Drawn from both sides. */
  roof: Mesher;
  /** Everything of plain colours, with a colour per vertex: the fence and gate, posts, trim, the chimney. */
  plain: Mesher;
};

/** How steep the roof is, and how far it reaches past the walls. */
export const ROOF = { pitch: 0.7, overhang: 0.6, max: 10 } as const;
/** How far the ground runs past the fence, in metres: the fog and the hills take it from there. */
const GROUND_REACH = 180;

export function roofRidge(yard: Yard): number {
  const depth = (yard.house.z1 - yard.house.z0) * CELL;
  return EAVE_H + Math.min(ROOF.max, (depth / 2) * ROOF.pitch);
}

export function buildOutside(layout: Layout): OutsidePieces | null {
  const yard = layout.yard;
  if (!yard) return null;
  const { cols, rows } = layout;
  const out: OutsidePieces = { ground: new Mesher(), path: new Mesher(), porch: new Mesher(), walls: new Mesher(), roof: new Mesher(), plain: new Mesher() };
  const s = yard.style;
  const X0 = yard.house.x0 * CELL;
  const X1 = yard.house.x1 * CELL;
  const Z0 = yard.house.z0 * CELL;
  const Z1 = yard.house.z1 * CELL;
  const W = cols * CELL;
  const D = rows * CELL;

  // The ground: one plane under everything, a little below the floors so they never fight.
  const cx = W / 2;
  const cz = D / 2;
  const R = GROUND_REACH;
  const g = (x: number, z: number): [number, number] => [x / CELL, z / CELL];
  out.ground.quad([[cx - R, -0.02, cz - R], [cx + R, -0.02, cz - R], [cx + R, -0.02, cz + R], [cx - R, -0.02, cz + R]], [0, 1, 0], [g(cx - R, cz - R), g(cx + R, cz - R), g(cx + R, cz + R), g(cx - R, cz + R)]);

  // The path: from the gate to the porch, narrower than its cells.
  const pz = (yard.door.cz + 0.5) * CELL;
  const half = 0.75;
  const px1 = yard.porch.x0 * CELL;
  out.path.quad([[0, 0.004, pz - half], [px1, 0.004, pz - half], [px1, 0.004, pz + half], [0, 0.004, pz + half]], [0, 1, 0], [[0, 0], [px1 / CELL, 0], [px1 / CELL, (2 * half) / CELL], [0, (2 * half) / CELL]]);

  // The porch: a deck, two posts, a beam, and a roof sloping down from the house.
  const p = yard.porch;
  const pX0 = p.x0 * CELL;
  const pZ0 = p.z0 * CELL;
  const pZ1 = (p.z0 + p.w) * CELL;
  out.porch.box([(pX0 + X0) / 2, 0.03, (pZ0 + pZ1) / 2], [X0 - pX0, 0.06, pZ1 - pZ0]);
  const trim = linear(s.trim);
  for (const post of yard.posts) out.plain.box([post.x, PORCH_H / 2, post.z], [0.16, PORCH_H, 0.16], trim);
  out.plain.box([pX0 + 0.15, PORCH_H + 0.07, (pZ0 + pZ1) / 2], [0.18, 0.14, pZ1 - pZ0], trim);
  const low = PORCH_H + 0.14;
  const high = Math.min(EAVE_H - 0.1, low + (X0 - pX0) * 0.22);
  const ov = 0.35;
  const slope: V3 = norm([-(high - low), X0 - pX0 + ov, 0]);
  const run = Math.hypot(X0 - pX0 + ov, high - low) / CELL;
  out.roof.quad([[pX0 - ov, low, pZ0 - ov], [X0, high, pZ0 - ov], [X0, high, pZ1 + ov], [pX0 - ov, low, pZ1 + ov]], slope, [[0, 0], [run, 0], [run, (pZ1 - pZ0 + 2 * ov) / CELL], [0, (pZ1 - pZ0 + 2 * ov) / CELL]]);

  // The house's outer walls: wherever a yard cell meets a cell of the house, up to the eaves. Over the front door, only above it.
  const isYard = (x: number, z: number) => x >= 0 && z >= 0 && x < cols && z < rows && layout.yard!.ground[z * cols + x]! !== GROUND.none;
  const isHouse = (x: number, z: number) => x >= yard.house.x0 && x < yard.house.x1 && z >= yard.house.z0 && z < yard.house.z1;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      if (!isYard(x, z)) continue;
      const x0 = x * CELL;
      const x1 = x0 + CELL;
      const z0 = z * CELL;
      const z1 = z0 + CELL;
      const sides: Array<{ nx: number; nz: number; a: [number, number]; b: [number, number]; n: V3 }> = [
        { nx: x, nz: z - 1, a: [x0, z0], b: [x1, z0], n: [0, 0, 1] },
        { nx: x, nz: z + 1, a: [x1, z1], b: [x0, z1], n: [0, 0, -1] },
        { nx: x - 1, nz: z, a: [x0, z1], b: [x0, z0], n: [1, 0, 0] },
        { nx: x + 1, nz: z, a: [x1, z0], b: [x1, z1], n: [-1, 0, 0] },
      ];
      for (const side of sides) {
        if (!isHouse(side.nx, side.nz)) continue;
        const bottom = side.nx === yard.door.cx && side.nz === yard.door.cz ? DOOR_H : 0;
        const u0 = side.n[0] !== 0 ? side.a[1] / CELL : side.a[0] / CELL;
        const u1 = u0 + (side.n[0] !== 0 ? (side.b[1] - side.a[1]) / CELL : (side.b[0] - side.a[0]) / CELL);
        const v = (y: number) => y / 3.2;
        out.walls.quad([[side.a[0], bottom, side.a[1]], [side.b[0], bottom, side.b[1]], [side.b[0], EAVE_H, side.b[1]], [side.a[0], EAVE_H, side.a[1]]], side.n, [[u0, v(bottom)], [u1, v(bottom)], [u1, v(EAVE_H)], [u0, v(EAVE_H)]]);
      }
    }
  }

  // The gable ends, front and back, under a roof whose ridge runs along the hall.
  const ridge = roofRidge(yard);
  const zm = (Z0 + Z1) / 2;
  for (const [x, nx] of [[X0, -1], [X1, 1]] as const) {
    out.walls.tri([[x, EAVE_H, Z0], [x, EAVE_H, Z1], [x, ridge, zm]], [nx, 0, 0], [[Z0 / CELL, EAVE_H / 3.2], [Z1 / CELL, EAVE_H / 3.2], [zm / CELL, ridge / 3.2]]);
  }
  const o = ROOF.overhang;
  const drop = o * ((ridge - EAVE_H) / (zm - Z0));
  const len = Math.hypot(zm - Z0 + o, ridge - EAVE_H + drop) / CELL;
  const along = (X1 - X0 + 2 * o) / CELL;
  for (const side of [-1, 1] as const) {
    const ze = side < 0 ? Z0 - o : Z1 + o;
    const n = norm([0, zm - Z0, side * (ridge - EAVE_H)]);
    out.roof.quad([[X0 - o, EAVE_H - drop, ze], [X1 + o, EAVE_H - drop, ze], [X1 + o, ridge, zm], [X0 - o, ridge, zm]], n, [[0, 0], [along, 0], [along, len], [0, len]]);
  }
  // A ridge board, and a chimney through the back of the north slope.
  out.plain.box([(X0 + X1) / 2, ridge + 0.04, zm], [X1 - X0 + 2 * o, 0.12, 0.22], linear(s.roofColour, -0.08));
  const chX = X1 - Math.min(4, (X1 - X0) * 0.2);
  const chZ = Z0 + (zm - Z0) * 0.55;
  const chY = EAVE_H + (chZ - Z0) * ((ridge - EAVE_H) / (zm - Z0));
  out.plain.box([chX, (chY + ridge + 1.2) / 2, chZ], [1.0, ridge + 1.2 - chY + 0.6, 1.0], linear('#7e4a38'));
  out.plain.box([chX, ridge + 1.25, chZ], [1.16, 0.14, 1.16], linear('#5e5650'));

  // The front door's frame, on the outside.
  const dz0 = yard.door.cz * CELL;
  out.plain.box([X0 - 0.05, DOOR_H + 0.08, dz0 + CELL / 2], [0.12, 0.16, CELL + 0.24], trim);
  for (const z of [dz0 - 0.04, dz0 + CELL + 0.04]) out.plain.box([X0 - 0.05, DOOR_H / 2, z], [0.12, DOOR_H, 0.1], trim);

  fence(out.plain, yard, W, D);

  // Stands for what hangs outside, away from the house.
  for (const st of yard.stands) stand(out.plain, st);
  // The windows' frames (their panes are drawn in outside.tsx, lit or not), and the bracket of the lantern by the door.
  for (const w of yard.windows) windowFrame(out.plain, w, trim);
  out.plain.box([X0 - 0.1, 2.27, dz0 + CELL + 0.45], [0.2, 0.04, 0.04], linear('#1c1612'));
  // Trees, hedges, flowers and rocks.
  for (const p of layout.props) if (p.zone === yard.zone) yardDecor(out.plain, p);
  return out;
}

/** A point `lx` along and `lz` out from something turned `rotY`, standing at (x, z). */
const local = (x: number, z: number, rotY: number, lx: number, lz: number): [number, number] => [x + lx * Math.cos(rotY) + lz * Math.sin(rotY), z - lx * Math.sin(rotY) + lz * Math.cos(rotY)];

/** Where the lantern by the front door hangs. */
export function doorLantern(yard: Yard): { x: number; y: number; z: number } {
  return { x: yard.house.x0 * CELL - 0.2, y: 2.08, z: yard.door.cz * CELL + CELL + 0.45 };
}

/** Two legs, a board behind the widget, and a little roof over it. */
function stand(m: Mesher, st: Yard['stands'][number]): void {
  const w = st.span === 2 ? 3.8 : 1.8;
  const wood = linear('#6e5236');
  const dark = linear('#4e3a26');
  const top = 1.55 + 0.8;
  for (const lx of [-w / 2 + 0.06, w / 2 - 0.06]) {
    const [x, z] = local(st.x, st.z, st.rotY, lx, -0.07);
    m.box([x, top / 2, z], [0.09, top, 0.09], dark, st.rotY);
  }
  const [bx, bz] = local(st.x, st.z, st.rotY, 0, -0.045);
  m.box([bx, 1.55, bz], [w, 1.5, 0.05], wood, st.rotY);
  const [rx, rz] = local(st.x, st.z, st.rotY, 0, 0.02);
  m.box([rx, top + 0.03, rz], [w + 0.2, 0.06, 0.32], dark, st.rotY);
}

/** A window's frame on the house's outer wall: four bars, a sill, and a cross over the pane. */
function windowFrame(m: Mesher, w: Yard['windows'][number], trim: V3): void {
  const W = 1.2;
  const H = 1.4;
  const y = 1.75;
  const at = (lx: number, ly: number, lz: number): V3 => {
    const [x, z] = local(w.x, w.z, w.rotY, lx, lz);
    return [x, ly, z];
  };
  m.box(at(0, y + H / 2 + 0.05, 0.04), [W + 0.2, 0.1, 0.08], trim, w.rotY);
  m.box(at(0, y - H / 2 - 0.05, 0.08), [W + 0.3, 0.08, 0.16], trim, w.rotY);
  for (const lx of [-W / 2 - 0.05, W / 2 + 0.05]) m.box(at(lx, y, 0.04), [0.1, H, 0.08], trim, w.rotY);
  m.box(at(0, y, 0.07), [0.05, H, 0.03], trim, w.rotY);
  m.box(at(0, y + 0.12, 0.07), [W, 0.05, 0.03], trim, w.rotY);
}

const LEAVES = ['#3f7d4d', '#4f9160', '#2f6a3f', '#5a9a52'];
const BLOOMS = ['#e5534b', '#f2c84b', '#f29bd2', '#ffffff', '#9b7bea', '#f08a3c'];

/** A small random sequence that is the same for the same key. */
function seq(key: string): () => number {
  let a = 0;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Outdoor decor, built from boxes into the yard's one mesh of plain colours. */
function yardDecor(m: Mesher, p: Prop): void {
  const r = seq(p.key);
  const c = p.decor.colour;
  switch (p.decor.type) {
    case 'tree': {
      const conifer = r() < 0.4;
      const leaf = (i: number) => linear(c ?? LEAVES[(i + Math.floor(r() * 4)) % LEAVES.length]!, (r() - 0.5) * 0.04);
      const s = 0.85 + r() * 0.35;
      if (conifer) {
        m.box([p.x, 0.6 * s, p.z], [0.24, 1.2 * s, 0.24], linear('#5b3f27'));
        const tiers = [2.3, 1.8, 1.3, 0.8];
        tiers.forEach((w, i) => m.box([p.x, (1.35 + i * 0.85) * s, p.z], [w * s, 0.95 * s, w * s], leaf(i), i * 0.4 + r()));
      } else {
        m.box([p.x, 1.1 * s, p.z], [0.3, 2.2 * s, 0.3], linear('#6b4a2e'));
        m.box([p.x, 2.7 * s, p.z], [2.3 * s, 1.4 * s, 2.3 * s], leaf(0), r());
        m.box([p.x + (r() - 0.5) * 0.4, 3.55 * s, p.z + (r() - 0.5) * 0.4], [1.75 * s, 1.0 * s, 1.75 * s], leaf(1), r() * 2);
        m.box([p.x, 4.25 * s, p.z], [1.1 * s, 0.8 * s, 1.1 * s], leaf(2), r() * 3);
      }
      return;
    }
    case 'hedge': {
      const green = c ?? '#3f6b35';
      m.box([p.x, 0.58, p.z], [1.9, 1.16, 0.8], linear(green), p.rotY);
      m.box([p.x, 1.18, p.z], [1.8, 0.08, 0.7], linear(green, 0.05), p.rotY);
      return;
    }
    case 'flowers': {
      m.box([p.x, 0.05, p.z], [1.6, 0.1, 0.55], linear('#5a3f2a'), p.rotY);
      for (let i = 0; i < 16; i++) {
        const [x, z] = local(p.x, p.z, p.rotY, (r() - 0.5) * 1.45, (r() - 0.5) * 0.4);
        const h = 0.22 + r() * 0.16;
        m.box([x, 0.1 + h / 2, z], [0.035, h, 0.035], linear('#4f8a3c'));
        m.box([x, 0.13 + h, z], [0.12, 0.09, 0.12], linear(c ?? BLOOMS[Math.floor(r() * BLOOMS.length)]!), r());
      }
      return;
    }
    case 'rock': {
      const grey = c ?? '#8a867e';
      m.box([p.x, 0.27, p.z], [0.95, 0.55, 0.75], linear(grey), r() * 3);
      m.box([p.x + (r() - 0.5) * 0.3, 0.6, p.z + (r() - 0.5) * 0.3], [0.6, 0.35, 0.5], linear(grey, 0.05), r() * 3);
      m.box([p.x + 0.5, 0.13, p.z - 0.3], [0.35, 0.26, 0.3], linear(grey, -0.05), r() * 3);
      return;
    }
    default:
      return;
  }
}

function norm(v: V3): V3 {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** The fence round the grid's edge, with a closed gate where the path meets it. */
function fence(m: Mesher, yard: Yard, W: number, D: number): void {
  const s = yard.style;
  const gz0 = yard.gate.cz * CELL;
  const gz1 = gz0 + CELL;
  const c = linear(s.fenceColour);
  const dark = linear(s.fenceColour, -0.12);
  // Each side of the yard as a run of 2 m panels, from a to b; the west side skips the gate's cell.
  type Run = { from: [number, number]; to: [number, number]; rotY: number };
  const runs: Run[] = [
    { from: [0, 0], to: [W, 0], rotY: 0 },
    { from: [0, D], to: [W, D], rotY: 0 },
    { from: [W, 0], to: [W, D], rotY: Math.PI / 2 },
    { from: [0, 0], to: [0, gz0], rotY: Math.PI / 2 },
    { from: [0, gz1], to: [0, D], rotY: Math.PI / 2 },
  ];
  const inset = 0.08;
  for (const r of runs) {
    const len = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]);
    if (len < 0.01) continue;
    const dx = (r.to[0] - r.from[0]) / len;
    const dz = (r.to[1] - r.from[1]) / len;
    // Pushed a little into the yard, so the fence stands on its own ground.
    const ix = r.from[0] === 0 && r.to[0] === 0 ? inset : r.from[0] === W && r.to[0] === W ? -inset : 0;
    const iz = r.from[1] === 0 && r.to[1] === 0 ? inset : r.from[1] === D && r.to[1] === D ? -inset : 0;
    const at = (t: number, y: number): V3 => [r.from[0] + dx * t + ix, y, r.from[1] + dz * t + iz];
    const mid = at(len / 2, 0);
    switch (s.fence) {
      case 'none':
        break;
      case 'hedge':
        m.box([mid[0], 0.65, mid[2]], [len, 1.3, 0.7], c, r.rotY);
        m.box([mid[0], 1.33, mid[2]], [len - 0.1, 0.08, 0.6], linear(s.fenceColour, 0.05), r.rotY);
        break;
      case 'stone':
        m.box([mid[0], 0.4, mid[2]], [len, 0.8, 0.45], c, r.rotY);
        m.box([mid[0], 0.84, mid[2]], [len + 0.04, 0.08, 0.52], dark, r.rotY);
        break;
      case 'rails':
        for (let t = 0; t <= len + 0.01; t += CELL) m.box(at(t, 0.55), [0.14, 1.1, 0.14], dark, r.rotY);
        for (const y of [0.3, 0.62, 0.94]) m.box([mid[0], y, mid[2]], [len, 0.08, 0.06], c, r.rotY);
        break;
      case 'picket':
        for (let t = 0; t <= len + 0.01; t += CELL) m.box(at(t, 0.58), [0.11, 1.16, 0.11], c, r.rotY);
        for (const y of [0.3, 0.78]) m.box([mid[0], y, mid[2]], [len, 0.07, 0.04], dark, r.rotY);
        for (let t = 0.12; t < len - 0.06; t += 0.17) m.box(at(t, 0.5), [0.085, 1.0, 0.025], c, r.rotY);
        break;
    }
  }
  // The gate: two taller posts, and a gate of boards with a brace, closed.
  const wood = s.fence === 'picket' || s.fence === 'rails' ? s.fenceColour : '#7a5634';
  const post = linear(wood, -0.1);
  for (const z of [gz0, gz1]) m.box([inset, 0.7, z], [0.16, 1.4, 0.16], post);
  const gw = linear(wood);
  for (let z = gz0 + 0.16; z < gz1 - 0.1; z += 0.17) m.box([inset, 0.55, z], [0.03, 1.0, 0.09], gw);
  for (const y of [0.28, 0.82]) m.box([inset + 0.03, y, (gz0 + gz1) / 2], [0.04, 0.08, CELL - 0.2], linear(wood, -0.15));
}
