import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AIM_MARGIN, REACH, aimPoint, pick } from './aim';

// A small room: the eye at 1.6 m looking north (-z), a wall 3 m away.

function scene() {
  const s = new THREE.Scene();
  const widgets = new Map<string, THREE.Object3D>();
  const mesh = (size: [number, number, number], at: [number, number, number], parent: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    m.position.set(...at);
    parent.add(m);
    return m;
  };
  const widget = (id: string, size: [number, number, number], at: [number, number, number]) => {
    const g = new THREE.Group();
    g.userData.widgetId = id;
    mesh(size, at, g);
    s.add(g);
    widgets.set(id, g);
    return g;
  };
  const wall = mesh([10, 4, 0.2], [0, 2, -3.1], s);
  return { s, widgets, mesh, widget, wall };
}

function aim(s: THREE.Scene, from: [number, number, number], to: [number, number, number]): THREE.Raycaster {
  s.updateMatrixWorld(true);
  const r = new THREE.Raycaster();
  r.far = REACH;
  const o = new THREE.Vector3(...from);
  r.set(o, new THREE.Vector3(...to).sub(o).normalize());
  return r;
}

const EYE: [number, number, number] = [0, 1.6, 0];

describe('the centre square picks what is used', () => {
  it('picks the frame looked at over the crate nearer by', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    widget('crate', [0.8, 0.8, 0.8], [0, 0.4, -1.2]); // below the line of sight, much nearer
    expect(pick(aim(s, EYE, [0, 1.6, -3]), s, widgets)).toBe('frame');
  });

  it('looking at the crate picks the crate', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    widget('crate', [0.8, 0.8, 0.8], [0, 0.4, -1.2]);
    expect(pick(aim(s, EYE, [0, 0.5, -1.2]), s, widgets)).toBe('crate');
  });

  it('a widget behind something drawn is not picked', () => {
    const { s, widgets, widget, mesh } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    mesh([1, 1, 0.1], [0, 1.6, -2], s); // a cupboard in the way
    expect(pick(aim(s, EYE, [0, 1.6, -3]), s, widgets)).toBeNull();
  });

  it('a widget in front of the one looked at blocks it, and is picked instead', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    widget('easel', [1, 1, 0.1], [0, 1.6, -2]);
    expect(pick(aim(s, EYE, [0, 1.6, -3]), s, widgets)).toBe('easel');
  });

  it('off the widget shows nothing, even close to it', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    // 15 cm to the right of the frame's edge, on the wall.
    expect(pick(aim(s, EYE, [0.4, 1.6, -3]), s, widgets)).toBeNull();
  });

  it('just off a thin thing, within the margin, still picks it', () => {
    const { s, widgets, widget } = scene();
    widget('postit', [0.08, 0.08, 0.01], [0, 1.6, -2.995]);
    const edge = 0.04 + AIM_MARGIN / 2;
    expect(pick(aim(s, EYE, [edge, 1.6, -3]), s, widgets)).toBe('postit');
    expect(pick(aim(s, EYE, [0.04 + AIM_MARGIN * 2, 1.6, -3]), s, widgets)).toBeNull();
  });

  it('an invisible mesh is not aimed at and not in the way', () => {
    const { s, widgets, widget, mesh } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    const crate = widget('crate', [0.8, 0.8, 0.8], [0, 0.4, -1.2]);
    mesh([0.95, 1.9, 0.95], [0, 0.95, -1.2], crate).visible = false; // an old generous aim box
    expect(pick(aim(s, EYE, [0, 1.6, -3]), s, widgets)).toBe('frame');
  });

  it('out of reach is not picked', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    expect(pick(aim(s, [0, 1.6, 1], [0, 1.6, -3]), s, widgets)).toBeNull();
  });

  it('a widget that cannot be used from here is not offered, and still blocks', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.6, -2.98]);
    widget('other', [1, 1, 0.1], [0, 1.6, -2]);
    expect(pick(aim(s, EYE, [0, 1.6, -3]), s, widgets, (id) => id !== 'other')).toBeNull();
  });

  it('aimPoint is the middle of what is drawn', () => {
    const { s, widgets, widget } = scene();
    widget('frame', [0.5, 0.4, 0.04], [0, 1.2, -2.98]);
    s.updateMatrixWorld(true);
    const c = aimPoint(widgets.get('frame'))!;
    expect(c.y).toBeCloseTo(1.2);
    expect(c.z).toBeCloseTo(-2.98);
  });
});
