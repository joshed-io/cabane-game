import { title } from './lettering';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import type { Placement } from '../world/layout';
import type { Widget } from '../world/schema';
import type { Style } from '../world/style';
import { picture, type Picture } from './images';
import { FONT, drawnTexture } from './textures';
import { interactables, useGame } from './store';
import { bake, type Colour } from './bake';
import { shown } from './rooms';

// The pieces a widget's look is built from: boxes, painted faces, a picture
// from the world, and the box the player aims at. A look is in its widget's
// folder (src/widgets/<type>/look.tsx) and builds its object from these.
//
// A widget's front faces +z. A wall widget has its origin on the wall, at the
// height it hangs; a floor widget on the floor; a table thing on the table's top.

/** What a widget's look is given. `p.widget` is the widget; `p.span` the wall faces it got. */
export type LookProps<B extends object = Record<string, unknown>> = {
  p: Placement & { widget: Widget<B> };
  style: Style;
  source: Source;
  glow?: boolean;
};

/** The font small handwriting is set in: post-its, lists, notes. */
export const HAND = '"Helvetica Neue", Helvetica, Arial, sans-serif';

/**
 * Registers a widget so the player can look at it. Every look is wrapped in one.
 * What's aimed at is what the look draws, within a small margin (src/game/aim.ts);
 * `box` is no longer used and is kept so existing looks need no change.
 */
const wallFit: Record<string, number> = {
  board: 0.86,
  month: 0.74,
  gauge: 0.95,
  progress: 0.79,
  choice: 0.76,
  chart: 0.98,
  scoreboard: 0.92,
  painting: 0.92,
  gallery: 0.92,
};
export function Interactable({
  p,
  children,
}: {
  p: Placement;
  box?: { size: [number, number, number]; at: [number, number, number] };
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = ref.current!;
    interactables.set(p.widget.id, g);
    return () => {
      interactables.delete(p.widget.id);
    };
  }, [p.widget.id]);
  return (
    <group
      ref={ref}
      scale={p.widget.place.size * (wallFit[p.widget.type] ?? 1)}
      position={[p.x, p.y, p.z]}
      rotation={[0, p.rotY, 0]}
      userData={{ widgetId: p.widget.id }}
    >
      <Bake>{children}{plates[p.widget.kind] && <Plate widget={p.widget} at={plates[p.widget.kind]!}/>}</Bake>
    </group>
  );
}

export type { Colour };

/**
 * A plain box: the piece most looks are built from. Inside a `Bake`, which every
 * widget's `Interactable` is, the box isn't drawn by itself: it's baked into the
 * one mesh its `Bake` draws, so a widget's boxes are a single draw however many
 * there are. A box therefore never moves by itself: to animate a piece, draw it
 * with a `<mesh>` of its own, as the answerphone's light is.
 *
 * `unlit` draws it in its own colour whatever the light, as a lamp's shade or a
 * lit lantern is; it casts no shadow.
 */
export function Box({
  size,
  at,
  color,
  rot,
  unlit = false,
}: {
  size: [number, number, number];
  at: [number, number, number];
  color: Colour;
  rot?: [number, number, number];
  unlit?: boolean;
}) {
  const bake = useContext(BakeCtx);
  // Every render may have moved it or changed its colour, or a group above it: the bake is made again after the commit.
  useLayoutEffect(() => bake?.dirty());
  useEffect(() => () => bake?.dirty(), [bake]);
  if (bake) {
    return (
      <mesh
        position={at}
        rotation={rot}
        visible={false}
        matrixAutoUpdate={false}
        raycast={NO_RAYCAST}
        userData={{ bake: unlit ? 'unlit' : 'lit', colour: color }}
      >
        <boxGeometry args={size} />
      </mesh>
    );
  }
  return (
    <mesh position={at} rotation={rot} castShadow={!unlit} receiveShadow={!unlit}>
      <boxGeometry args={size} />
      {unlit ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshLambertMaterial color={color} />}
    </mesh>
  );
}

const NO_RAYCAST = () => {};
const NO_AIM = { aim: false } as const;
/** Marks a bake's own meshes. One object for all of them: R3F sets `userData` again whenever it's a new one. */
const BAKED = { baked: true } as const;

type BakeScope = { dirty: () => void };
const BakeCtx = createContext<BakeScope | null>(null);

/**
 * Draws every `Box` inside it as one mesh, or two when some are `unlit`: a
 * widget, a room's tables and decor, the hall's door signs. Each box stays in the
 * scene, hidden and never visited for its matrix, as the record of where it is;
 * the bake reads them after any of them renders and builds one geometry with a
 * colour per vertex, as the yard's fences are (mesher.ts).
 *
 * The baked mesh keeps each box as a piece (`userData.pieces`), so the centre
 * square aims at a widget's boxes and not the space between them (aim.ts).
 */
export function Bake({ children }: { children: ReactNode }) {
  const root = useRef<THREE.Group>(null);
  const lit = useRef<THREE.Mesh>(null);
  const unlit = useRef<THREE.Mesh>(null);
  const scope = useMemo<BakeScope>(() => {
    let queued = false;
    return {
      dirty() {
        if (queued) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          if (root.current && lit.current && unlit.current) bake(root.current, lit.current, unlit.current);
        });
      },
    };
  }, []);
  useEffect(
    () => () => {
      lit.current?.geometry.dispose();
      unlit.current?.geometry.dispose();
    },
    [],
  );
  return (
    <group ref={root}>
      <BakeCtx.Provider value={scope}>{children}</BakeCtx.Provider>
      <mesh ref={lit} visible={false} castShadow receiveShadow userData={BAKED}>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh ref={unlit} visible={false} userData={BAKED}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
    </group>
  );
}

/** A flat panel showing a texture, lit like everything else. */
export function Face({
  size,
  at,
  map,
  rot,
  glow = 0,
}: {
  size: [number, number];
  at: [number, number, number];
  map: THREE.Texture;
  rot?: [number, number, number];
  glow?: number;
}) {
  return (
    <mesh position={at} rotation={rot} receiveShadow>
      <planeGeometry args={size} />
      <meshLambertMaterial map={map} emissive="#ffffff" emissiveMap={map} emissiveIntensity={glow} />
    </mesh>
  );
}

export function useTexture(make: () => THREE.Texture, deps: unknown[]): THREE.Texture {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(make, deps);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

type MarkerRec = { anchor: THREE.Object3D; color: string };
const markers = new Set<MarkerRec>();

/**
 * A small shape that turns and bobs above something that needs attention. It
 * marks the spot; `Markers` draws every marker in the cabin as one instanced
 * mesh, and only those that can be seen.
 */
export function Marker({ y, color }: { y: number; color: string }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const rec = { anchor: ref.current!, color };
    markers.add(rec);
    return () => {
      markers.delete(rec);
    };
  }, [color]);
  return <group ref={ref} position={[0, y, 0]} />;
}

const at = new THREE.Vector3();
const spin = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const placed = new THREE.Matrix4();
const tint = new THREE.Color();

/** Every `Marker` that's shown, in one draw. Mounted once, by the scene. */
export function Markers() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const [room, setRoom] = useState(32);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    let n = 0;
    for (const rec of markers) {
      if (n >= room) break;
      if (!shown(rec.anchor)) continue;
      rec.anchor.getWorldPosition(at);
      at.y += Math.sin(t * 2.2) * 0.06;
      placed.compose(at, spin.setFromAxisAngle(UP, t * 1.6), ONE);
      m.setMatrixAt(n, placed);
      m.setColorAt(n, tint.set(rec.color));
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (markers.size > room) setRoom(room * 2);
  });
  return (
    <instancedMesh key={room} ref={ref} args={[undefined, undefined, room]} frustumCulled={false} raycast={NO_RAYCAST} userData={NO_AIM}>
      <octahedronGeometry args={[0.11, 0]} />
      <meshBasicMaterial />
    </instancedMesh>
  );
}

/** An image from the world as a texture, fetched when the player first steps into the room it hangs in. */
export function usePicture(source: Source, image: string | undefined, zone: number): { pic: Picture | null; failed: boolean } {
  const here = useGame((s) => s.zone === zone);
  const [wanted, setWanted] = useState(false);
  const [pic, setPic] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (here) setWanted(true);
  }, [here]);
  useEffect(() => {
    setPic(null);
    if (!wanted || !image) return;
    let alive = true;
    setFailed(false);
    picture(source, image).then(
      (pp) => alive && setPic(pp),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [wanted, source, image]);
  return { pic, failed };
}

// Where the object itself has no writing surface, use the frame or table edge.
const plates: Record<string, [number, number, number]> = {
  painting: [0.94, -0.49, 0.072],
  gallery: [0.94, -0.49, 0.072],
  clock: [0.54, -0.22, 0.065],
  mailbox: [0.72, -0.39, 0.16],
  choice: [1, 0.55, 0.045],
};
const tablePlate: [number, number, number] = [0.69, -0.046, 0.406];
for (const name of ['answerphone', 'frame']) plates[name] = tablePlate;

function Plate({ widget, at: [width, y, z] }: { widget: Widget; at: [number, number, number] }) {
  const c = widget.content;
  const count = c?.pictures?.length ?? 0;
  const hint =
    widget.shape === 'pictures' && !count
      ? 'No pictures yet'
      : widget.kind === 'gallery'
        ? '1 of ' + count
        : widget.shape === 'question' && !c?.prompt
          ? 'No question yet'
          : '';
  const tex = useTexture(
    () =>
      drawnTexture(168, 36, widget.id, (ctx, _r, w, h) => {
        ctx.fillStyle = '#382818';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ffedbe';
        title(ctx, widget.label, 4, 1, w - 8, hint ? 22 : 34, 17);
        if (hint) {
          ctx.font = '11px ' + FONT;
          ctx.textAlign = 'center';
          ctx.fillText(hint, w / 2, 33);
        }
      }),
    [widget.label, hint],
  );
  return (
    <>
      <Box size={[width, 0.145, 0.016]} at={[0, y, z]} color="#947446" />
      <Face size={[width - 0.016, 0.13]} at={[0, y, z + 0.01]} map={tex} glow={0.25} />
    </>
  );
}

// A paper heading with an optional count or question underneath.
export function useCard(widget: Widget, detail: string, dark = false) {
  return useTexture(
    () =>
      drawnTexture(168, 104, widget.id, (ctx, _r, w, h) => {
        ctx.fillStyle = dark ? '#203e54' : '#fff4da';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = dark ? '#f5cb84' : '#853523';
        ctx.fillRect(12, 56, w - 24, 2);
        title(ctx, widget.label, 6, 3, w - 12, 50, 22);
        ctx.fillStyle = dark ? '#fff4da' : '#282019';
        title(ctx, detail, 6, 60, w - 12, 40, 20);
      }),
    [widget.id, widget.label, detail, dark],
  );
}
