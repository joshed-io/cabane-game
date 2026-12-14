import * as THREE from 'three';

// What the centre square picks. The thing offered for E is the first thing drawn
// on the line from the eye through the square, when that thing is a widget in
// the player's room. Nothing invisible is aimed at, and anything drawn in front
// (a wall, a table, another widget) is in the way.
//
// A thin thing is hard to hold the square on, so a widget also counts when the
// line passes within AIM_MARGIN of one of its drawn pieces, as long as nothing
// drawn is hit before it. A widget the line actually touches always beats one it
// only passes close to.

/** How far from the eye something can be used, in metres. */
export const REACH = 3.6;

/** How far off a widget's drawn shape the centre square can be and still pick it, in metres. */
export const AIM_MARGIN = 0.05;

/** Set `userData.aim = false` on a mesh that's drawn but neither aimed at nor in the way (the attention marker). */
const ignored = (o: THREE.Object3D): boolean => o.userData.aim === false;

/** Drawn: a mesh, shown, and not opted out, with every parent shown. */
export function aimable(o: THREE.Object3D): boolean {
  if (!(o as THREE.Mesh).isMesh || ignored(o)) return false;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** The widget a drawn piece belongs to, if any. */
export function widgetOf(o: THREE.Object3D | null): string | null {
  for (; o; o = o.parent) if (typeof o.userData.widgetId === 'string') return o.userData.widgetId;
  return null;
}

/**
 * A baked mesh's pieces, in its own space: one box per `Box` it was made of
 * (parts.tsx). The margin is kept round each piece, as it was when each box was
 * a mesh of its own, rather than round the whole.
 */
export const PIECES = new WeakMap<THREE.Object3D, THREE.Box3[]>();

// Each baked BoxGeometry contributes twelve triangles. Keep its owner even in a shared room mesh.
export const OWNERS = new WeakMap<THREE.Object3D, (string|null)[]>();
const box = new THREE.Box3();
const point = new THREE.Vector3();
const at = new THREE.Vector3();

/** Each drawn piece of a widget's object, as a box in the world. */
function eachPiece(root: THREE.Object3D, visit: (b: THREE.Box3) => void): void {
  root.traverse((o) => {
    if (!aimable(o)) return;
    const pieces = PIECES.get(o);
    if (pieces) {
      for (const p of pieces) visit(box.copy(p).applyMatrix4(o.matrixWorld));
      return;
    }
    const g = (o as THREE.Mesh).geometry;
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(o.matrixWorld);
    visit(box);
  });
}

/**
 * What the ray hits, nearest first, among what's drawn. Unlike
 * `intersectObject`, a hidden group isn't entered: a room nobody can see costs
 * nothing here (rooms.tsx), and what's hidden is never aimed at anyway.
 */
function drawnHits(raycaster: THREE.Raycaster, root: THREE.Object3D): THREE.Intersection[] {
  const hits: THREE.Intersection[] = [];
  const visit = (o: THREE.Object3D) => {
    if (!o.visible) return;
    if (o.layers.test(raycaster.layers)) o.raycast(raycaster, hits);
    for (const c of o.children) visit(c);
  };
  visit(root);
  return hits.sort((a, b) => a.distance - b.distance);
}

/**
 * The widget the ray picks, or null.
 *
 * `scene` is everything drawn, which is what can be in the way; `widgets` the
 * widgets' objects by id; `usable` says whether a widget can be used from here
 * (the player's room). The ray's `far` is the reach.
 */
export function pick(raycaster: THREE.Raycaster, scene: THREE.Object3D, widgets: Iterable<[string, THREE.Object3D]>, usable: (id: string) => boolean = () => true): string | null {
  const far = raycaster.far;
  const origin = raycaster.ray.origin;

  // Each usable widget the line passes within the margin of, and how far along. When none are close,
  // the scene may still contain furniture baked into a shared mesh.
  const near: Array<{ id: string; d: number }> = [];
  for (const [id, root] of widgets) {
    if (!usable(id)) continue;
    if (root.getWorldPosition(at).distanceTo(origin) > far + 3) continue;
    let d = Infinity;
    eachPiece(root, (b) => {
      b.expandByScalar(AIM_MARGIN);
      if (raycaster.ray.intersectBox(b, point)) d = Math.min(d, point.distanceTo(origin));
    });
    if (d <= far) near.push({ id, d });
  }


  let first: THREE.Intersection | undefined;
  for (const hit of drawnHits(raycaster, scene)) {
    if (aimable(hit.object)) {
      first = hit;
      break;
    }
  }
  if (first) {
    const id = widgetOf(first.object) ?? OWNERS.get(first.object)?.[Math.floor((first.faceIndex ?? -1)/12)];
    // On it: that's the one. A widget from another room seen through a door is in the way, not offered.
    if (id) return usable(id) ? id : null;
  }

  // Not on any widget: the nearest one the line passes within the margin of, before anything drawn.
  const limit = first ? first.distance : far;
  let best: { id: string; d: number } | null = null;
  for (const c of near) if (c.d <= limit && (!best || c.d < best.d)) best = c;
  return best?.id ?? null;
}

/** The middle of what a widget draws, in the world, to stand and look at; null if it draws nothing yet. */
export function aimPoint(root: THREE.Object3D | undefined): THREE.Vector3 | null {
  if (!root) return null;
  root.updateWorldMatrix(true, true);
  const all = new THREE.Box3();
  eachPiece(root, (b) => all.union(b));
  return all.isEmpty() ? null : all.getCenter(new THREE.Vector3());
}
