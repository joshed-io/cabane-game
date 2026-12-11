import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PIECES, REACH, pick } from './aim';
import { bake } from './bake';

// A widget's boxes, as `Box` leaves them inside a `Bake`: hidden meshes marked
// with what they are, under whatever groups the look put them in.

function box(size: [number, number, number], at: [number, number, number], colour: string | [number, number, number], kind: 'lit' | 'unlit' = 'lit'): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size));
  m.position.set(...at);
  m.visible = false;
  m.userData = { bake: kind, colour };
  return m;
}

function baked(): { root: THREE.Group; lit: THREE.Mesh; unlit: THREE.Mesh } {
  const root = new THREE.Group();
  const lit = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const unlit = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  lit.userData.baked = unlit.userData.baked = true;
  root.add(lit, unlit);
  return { root, lit, unlit };
}

describe('baking boxes into one mesh', () => {
  it('puts each box where it was, under the groups above it, in its colour', () => {
    const { root, lit, unlit } = baked();
    root.add(box([1, 1, 1], [0, 0.5, 0], '#ff0000'));
    const turned = new THREE.Group();
    turned.position.set(2, 0, 0);
    turned.rotation.y = Math.PI / 2;
    turned.add(box([2, 0.2, 0.2], [0, 1, 0], '#00ff00'));
    root.add(turned);
    root.add(box([0.1, 0.1, 0.1], [0, 3, 0], [2, 1, 0.5], 'unlit'));
    bake(root, lit, unlit);

    expect(lit.visible).toBe(true);
    expect(lit.geometry.attributes.position!.count).toBe(48);
    const bounds = lit.geometry.boundingBox!;
    // The turned bar runs along z at x = 2.
    expect(bounds.max.x).toBeCloseTo(2.1);
    expect(bounds.min.z).toBeCloseTo(-1);
    expect(bounds.max.z).toBeCloseTo(1);
    // Colours are linear, as a material's would be.
    const colour = lit.geometry.attributes.color!;
    expect([colour.getX(0), colour.getY(0), colour.getZ(0)]).toEqual([1, 0, 0]);
    expect([colour.getX(24), colour.getY(24), colour.getZ(24)]).toEqual([0, 1, 0]);
    // A glowing colour stays above white.
    expect(unlit.visible).toBe(true);
    expect(unlit.geometry.attributes.color!.getX(0)).toBe(2);
    expect(PIECES.get(lit)).toHaveLength(2);
  });

  it('builds nothing when nothing changed, and again when a box did', () => {
    const { root, lit, unlit } = baked();
    const b = box([1, 1, 1], [0, 0, 0], '#ff0000');
    root.add(b);
    bake(root, lit, unlit);
    const first = lit.geometry;
    bake(root, lit, unlit);
    expect(lit.geometry).toBe(first);
    b.userData.colour = '#0000ff';
    bake(root, lit, unlit);
    expect(lit.geometry).not.toBe(first);
    expect(lit.geometry.attributes.color!.getZ(0)).toBe(1);
  });

  it('leaves a nested bake to itself, and hides a mesh with nothing in it', () => {
    const outer = baked();
    const inner = baked();
    inner.root.add(box([1, 1, 1], [0, 0, 0], '#ffffff'));
    outer.root.add(inner.root);
    bake(outer.root, outer.lit, outer.unlit);
    expect(outer.lit.visible).toBe(false);
    expect(outer.unlit.visible).toBe(false);
    bake(inner.root, inner.lit, inner.unlit);
    expect(inner.lit.geometry.attributes.position!.count).toBe(24);
  });

  it('aims at a baked widget by its boxes, not the gap between them', () => {
    const s = new THREE.Scene();
    const g = new THREE.Group();
    g.userData.widgetId = 'easel';
    const { root, lit, unlit } = baked();
    // Two legs a metre apart, and nothing between them.
    root.add(box([0.1, 1.6, 0.1], [-0.5, 0.8, 0], '#884422'));
    root.add(box([0.1, 1.6, 0.1], [0.5, 0.8, 0], '#884422'));
    g.add(root);
    g.position.set(0, 0, -2);
    s.add(g);
    bake(root, lit, unlit);
    s.updateMatrixWorld(true);
    const ray = (x: number) => {
      const r = new THREE.Raycaster();
      r.far = REACH;
      const o = new THREE.Vector3(0, 1.2, 0);
      r.set(o, new THREE.Vector3(x, 1.2, -2).sub(o).normalize());
      return r;
    };
    const widgets = new Map([['easel', g as THREE.Object3D]]);
    expect(pick(ray(0.5), s, widgets)).toBe('easel');
    expect(pick(ray(0), s, widgets)).toBe(null);
  });
});
