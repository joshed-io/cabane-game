import * as THREE from 'three';
import { PIECES, OWNERS, widgetOf } from './aim';

// Baking: the plain boxes of a widget, a room's decor or the hall's signs made
// into one geometry with a colour per vertex, so they are one draw. `Bake` in
// parts.tsx calls this whenever one of its boxes renders. No React here, so the
// tests can run it.

/** A colour as `#rrggbb`, or as linear RGB, which may go above 1 to glow under bloom (see `GLOW`). */
export type Colour = string | [number, number, number];

/**
 * The boxes under `root` into the two meshes: `lit` for those lit like anything
 * else, `unlit` for those in their own colour. A box is a mesh with
 * `userData.bake` ('lit' or 'unlit') and `userData.colour`; a group holding a
 * baked mesh is a nested bake, which bakes its own.
 */
export function bake(root: THREE.Object3D, lit: THREE.Mesh, unlit: THREE.Mesh): void {
  const parts = { lit: [] as THREE.Mesh[], unlit: [] as THREE.Mesh[] };
  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (c === lit || c === unlit) continue;
      const kind = c.userData.bake as 'lit' | 'unlit' | undefined;
      if (kind) parts[kind].push(c as THREE.Mesh);
      else if (!c.children.some((k) => k.userData.baked)) visit(c);
    }
  };
  visit(root);
  fill(root, lit, parts.lit);
  fill(root, unlit, parts.unlit);
}

const colourOf = new THREE.Color();
const local = new THREE.Matrix4();
const normalMatrix = new THREE.Matrix3();
const v = new THREE.Vector3();

/** What each bake was last made from: where each box is, its size and its colour. The same again builds nothing. */
const made = new WeakMap<THREE.Mesh, number[]>();

/** Each box's place relative to `root`, into `local`. */
function placeOf(b: THREE.Mesh, root: THREE.Object3D): THREE.Matrix4 {
  b.updateMatrix();
  local.copy(b.matrix);
  for (let o = b.parent; o && o !== root; o = o.parent) {
    o.updateMatrix();
    local.premultiply(o.matrix);
  }
  return local;
}

function colourOfBox(b: THREE.Mesh): THREE.Color {
  const c = b.userData.colour as Colour;
  return typeof c === 'string' ? colourOf.set(c) : colourOf.setRGB(c[0], c[1], c[2]);
}

function fill(root: THREE.Object3D, out: THREE.Mesh, boxes: THREE.Mesh[]): void {
  // A look renders again whenever the scene does, which is mostly with nothing changed.
  const sig: number[] = [];
  for (const b of boxes) {
    const p = (b.geometry as THREE.BoxGeometry).parameters;
    const c = colourOfBox(b);
    sig.push(...placeOf(b, root).elements, p?.width ?? NaN, p?.height ?? NaN, p?.depth ?? NaN, c.r, c.g, c.b);
  }
  OWNERS.set(out, boxes.map(widgetOf));
  const was = made.get(out);
  if (was && was.length === sig.length && was.every((x, i) => x === sig[i])) return;
  made.set(out, sig);

  let verts = 0;
  let idx = 0;
  for (const b of boxes) {
    verts += b.geometry.attributes.position!.count;
    idx += b.geometry.index?.count ?? 0;
  }
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 3);
  const index = new Uint32Array(idx);
  const pieces: THREE.Box3[] = [];
  let vo = 0;
  let io = 0;
  for (const b of boxes) {
    // Where the box is relative to the bake: its own matrix and every group's between them.
    placeOf(b, root);
    normalMatrix.getNormalMatrix(local);
    colourOfBox(b);
    const g = b.geometry;
    const pos = g.attributes.position!;
    const nor = g.attributes.normal!;
    const piece = new THREE.Box3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(local);
      piece.expandByPoint(v);
      position.set([v.x, v.y, v.z], (vo + i) * 3);
      v.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
      normal.set([v.x, v.y, v.z], (vo + i) * 3);
      color.set([colourOf.r, colourOf.g, colourOf.b], (vo + i) * 3);
    }
    const gi = g.index!;
    for (let i = 0; i < gi.count; i++) index[io + i] = gi.getX(i) + vo;
    pieces.push(piece);
    vo += pos.count;
    io += gi.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  out.geometry.dispose();
  out.geometry = geometry;
  out.visible = boxes.length > 0;
  PIECES.set(out, pieces);
}

