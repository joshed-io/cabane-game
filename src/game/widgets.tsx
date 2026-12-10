import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Source } from '../source/types';
import type { Placement } from '../world/layout';
import type { Pin, SignLook, Widget, WidgetType } from '../world/schema';
import type { Style } from '../world/style';
import { picture, type Picture } from './images';
import { interactables, useGame } from './store';
import { FONT, drawnTexture, fitText, grain, hash, inkOn, plainText, rng, shade, textTexture, wrapText } from './textures';

// What each type of widget looks like in a room. Everything is built from boxes
// and flat panels with a painted face: no model files. A widget's front faces +z;
// wall widgets have their origin on the wall, floor widgets on the floor.

type Props = { p: Placement; style: Style; source: Source; glow?: boolean };

/** Registers a widget so the player can look at it, and gives it a generous box to aim at. */
function Interactable({ p, box, children }: { p: Placement; box: { size: [number, number, number]; at: [number, number, number] }; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = ref.current!;
    interactables.set(p.widget.id, g);
    return () => {
      interactables.delete(p.widget.id);
    };
  }, [p.widget.id]);
  return (
    <group ref={ref} position={[p.x, p.y, p.z]} rotation={[0, p.rotY, 0]} userData={{ widgetId: p.widget.id }}>
      {children}
      <mesh visible={false} position={box.at}>
        <boxGeometry args={box.size} />
      </mesh>
    </group>
  );
}

export function Box({ size, at, color, rot }: { size: [number, number, number]; at: [number, number, number]; color: string; rot?: [number, number, number] }) {
  return (
    <mesh position={at} rotation={rot} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

/** A flat panel showing a texture, lit like everything else. */
export function Face({ size, at, map, rot, glow = 0 }: { size: [number, number]; at: [number, number, number]; map: THREE.Texture; rot?: [number, number, number]; glow?: number }) {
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

/** A small shape that turns and bobs above a widget that has something to do. */
function Marker({ y, color }: { y: number; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    m.rotation.y = clock.elapsedTime * 1.6;
    m.position.y = y + Math.sin(clock.elapsedTime * 2.2) * 0.06;
  });
  return (
    <mesh ref={ref} position={[0, y, 0]}>
      <octahedronGeometry args={[0.11, 0]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

// ---- wall widgets -----------------------------------------------------------------

function Note({ p, style }: Props) {
  const written = p.widget.type === 'note' && p.widget.text ? plainText(p.widget.text) : '';
  const tex = useTexture(
    () =>
      drawnTexture(96, 128, `note:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 13px ${FONT}`;
        const lines = wrapText(ctx, p.widget.label, w - 14, 2);
        lines.forEach((l, i) => ctx.fillText(l, w / 2, 9 + i * 14));
        const top = 14 + lines.length * 15;
        if (written && written !== '-') {
          // What the note says, as far as the paper goes. The panel has all of it.
          ctx.textAlign = 'left';
          const body = fitText(ctx, written, w - 16, h - top - 8, [8, 7, 6], (px) => `${px}px ${HAND}`, 1.25);
          ctx.fillStyle = '#3a2f25';
          body.lines.forEach((l, i) => ctx.fillText(l, 8, top + i * body.lh));
        } else {
          // A note kept in a file isn't read until it's opened: lines stand in for its words.
          ctx.fillStyle = '#8b7d6a';
          for (let y = top + 2; y < h - 12; y += 7) ctx.fillRect(10, y, 20 + Math.floor(r() * (w - 34)), 2);
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [p.widget.id, p.widget.label, written],
  );
  return (
    <Interactable p={p} box={{ size: [0.9, 1.1, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[0.74, 0.96, 0.03]} at={[0, 0, 0.015]} color={style.wood} />
      <Face size={[0.64, 0.86]} at={[0, 0, 0.034]} map={tex} glow={0.12} />
      <Box size={[0.05, 0.05, 0.03]} at={[0, 0.39, 0.05]} color="#b3402e" />
    </Interactable>
  );
}

function Chalkboard({ p, style }: Props) {
  const tex = useTexture(
    () =>
      drawnTexture(192, 116, `chalk:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#243b30';
        ctx.fillRect(0, 0, w, h);
        // Old chalk, wiped but not washed.
        for (let k = 0; k < 16; k++) {
          ctx.fillStyle = `rgba(230,236,226,${0.03 + r() * 0.04})`;
          ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 20 + Math.floor(r() * 50), 2 + Math.floor(r() * 5));
        }
        ctx.fillStyle = '#eef2e6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 17px ${FONT}`;
        ctx.fillText(wrapText(ctx, p.widget.label, w - 16, 1)[0] ?? '', w / 2, 9);
        ctx.fillRect(w / 2 - 34, 30, 68, 2);
        ctx.fillStyle = 'rgba(238,242,230,0.75)';
        for (let y = 44; y < h - 14; y += 12) {
          let x = 14 + Math.floor(r() * 8);
          const end = w - 18 - Math.floor(r() * 60);
          while (x < end) {
            const len = 6 + Math.floor(r() * 16);
            ctx.fillRect(x, y + Math.floor(r() * 2), len, 2);
            x += len + 4;
          }
        }
        grain(ctx, r, w, h, 0.02);
      }),
    [p.widget.id, p.widget.label],
  );
  return (
    <Interactable p={p} box={{ size: [1.9, 1.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.8, 1.16, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[1.66, 1.02]} at={[0, 0, 0.055]} map={tex} glow={0.1} />
      <Box size={[1.5, 0.04, 0.1]} at={[0, -0.6, 0.07]} color={shade(style.wood, 0.06)} />
      <Box size={[0.12, 0.03, 0.03]} at={[0.4, -0.57, 0.08]} color="#f1f1ea" />
    </Interactable>
  );
}

/** An image from the workspace as a texture, fetched when the player first steps into the room it hangs in. */
function usePicture(source: Source, image: string | undefined, zone: number): { pic: Picture | null; failed: boolean } {
  const here = useGame((s) => s.zone === zone);
  const [wanted, setWanted] = useState(false);
  const [pic, setPic] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (here) setWanted(true);
  }, [here]);
  useEffect(() => {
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

function Painting({ p, style, source }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'painting' }>;
  const { pic, failed } = usePicture(source, widget.image, p.zone);
  // Fit the canvas in its share of the wall, whatever the picture's shape: one face, or two for a large one.
  const [maxW, maxH] = p.span === 2 ? [2.9, 1.9] : [1.3, 1.15];
  const aspect = pic?.aspect ?? 4 / 3;
  const w = Math.min(maxW, maxH * aspect);
  const h = w / aspect;
  const blank = failed ? '#6d5f55' : '#b9ae99';
  return (
    <Interactable p={p} box={{ size: [w + 0.3, h + 0.3, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[w + 0.14, h + 0.14, 0.05]} at={[0, 0, 0.025]} color={shade(style.wood, -0.04)} />
      <Box size={[w + 0.06, h + 0.06, 0.02]} at={[0, 0, 0.052]} color="#b8944a" />
      <mesh position={[0, 0, 0.066]}>
        <planeGeometry args={[w, h]} />
        {pic ? <meshBasicMaterial map={pic.texture} color="#d9d4cc" /> : <meshLambertMaterial color={blank} />}
      </mesh>
    </Interactable>
  );
}

// ---- the board: post-its, todos and photos on cork ------------------------------------

const PAPER: Record<Pin['colour'], string> = { yellow: '#f6e27a', pink: '#f4b3c2', green: '#bde0ae', blue: '#b0d2ee', orange: '#f5c084', white: '#f4f0e2' };
const HAND = '"Helvetica Neue", Helvetica, Arial, sans-serif';

/** True when a pin's date is today, tomorrow or already past. */
export function dueSoon(pin: Pin, now = Date.now()): boolean {
  if (!pin.due || pin.done) return false;
  return new Date(pin.due).getTime() - now < 2 * 86_400_000;
}

type Rect = { x: number; y: number; w: number; h: number };

/** Where each pin sits on a board's face, in the face's own pixels (100 to the metre), and how many didn't fit. */
function pinRects(n: number, wide: boolean): { W: number; H: number; top: number; rects: Rect[]; more: number } {
  const W = wide ? 320 : 160;
  const H = wide ? 150 : 120;
  const top = wide ? 24 : 20;
  const cols = wide ? (n <= 8 ? 4 : 5) : n <= 4 ? 2 : 3;
  const rows = 2;
  const shown = Math.min(n, cols * rows);
  const pitchX = (W - 12) / cols;
  const pitchY = (H - top - 4) / rows;
  const rects = Array.from({ length: shown }, (_, i) => ({ x: 6 + (i % cols) * pitchX + 3, y: top + Math.floor(i / cols) * pitchY + 3, w: pitchX - 6, h: pitchY - 7 }));
  return { W, H, top, rects, more: n - shown };
}

function Board({ p, style, source }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'board' }>;
  const wide = p.span === 2;
  const lay = useMemo(() => pinRects(widget.pins.length, wide), [widget.pins.length, wide]);
  const tex = useTexture(
    () =>
      drawnTexture(lay.W, lay.H, `board:${widget.id}`, (ctx, r, w, h) => {
        // Cork, with the board's name on a strip of paper along the top.
        ctx.fillStyle = '#b98b57';
        ctx.fillRect(0, 0, w, h);
        for (let k = 0; k < 220; k++) {
          ctx.fillStyle = r() < 0.5 ? 'rgba(90,58,28,0.22)' : 'rgba(236,200,150,0.2)';
          ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2));
        }
        grain(ctx, r, w, h, 0.05);
        ctx.fillStyle = '#efe6cf';
        const tw = Math.min(w - 24, 150);
        ctx.fillRect(w / 2 - tw / 2, 4, tw, lay.top - 8);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold ${wide ? 12 : 11}px ${FONT}`;
        ctx.fillText(wrapText(ctx, widget.label.toUpperCase(), tw - 8, 1)[0] ?? '', w / 2, lay.top / 2 + 1);

        lay.rects.forEach((rect, i) => {
          const pin = widget.pins[i]!;
          const last = i === lay.rects.length - 1 && lay.more > 0;
          const hot = pin.urgent || dueSoon(pin);
          ctx.save();
          ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
          ctx.rotate((r() - 0.5) * 0.09);
          const x = -rect.w / 2;
          const y = -rect.h / 2;
          // A soft shadow, then the paper.
          ctx.fillStyle = 'rgba(40,24,10,0.3)';
          ctx.fillRect(x + 1.5, y + 2, rect.w, rect.h);
          ctx.fillStyle = last ? '#efe6cf' : PAPER[pin.colour];
          ctx.fillRect(x, y, rect.w, rect.h);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          if (last) {
            // The last place says how many more there are, instead of holding one of them.
            ctx.fillStyle = '#5a4a36';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `bold 15px ${HAND}`;
            ctx.fillText(`+${lay.more + 1}`, 0, 0);
          } else if (pin.kind === 'photo') {
            // A white border with room for a word underneath; the picture itself is laid over this once it has loaded.
            ctx.fillStyle = '#8f8676';
            ctx.fillRect(x + 3, y + 3, rect.w - 6, rect.h - 13);
            ctx.fillStyle = '#4a4034';
            ctx.font = `bold 7px ${HAND}`;
            ctx.textAlign = 'center';
            ctx.fillText(wrapText(ctx, pin.text, rect.w - 6, 1)[0] ?? '', 0, y + rect.h - 9);
          } else {
            const todo = pin.kind === 'todo';
            const indent = todo ? 10 : 0;
            // A few words are written large; more are written smaller, down to what can still be read up close.
            const fit = fitText(ctx, pin.text, rect.w - 8 - indent, rect.h - 11, rect.w > 60 ? [10, 9, 8, 7, 6, 5] : [8, 7, 6, 5], (px) => `bold ${px}px ${HAND}`, 1.12);
            ctx.fillStyle = pin.done ? 'rgba(43,33,24,0.45)' : '#2b2118';
            fit.lines.forEach((l, k) => ctx.fillText(l, x + 4 + indent, y + 8 + k * fit.lh));
            if (todo) {
              ctx.strokeStyle = '#2b2118';
              ctx.lineWidth = 1;
              ctx.strokeRect(x + 4.5, y + 8.5, 6, 6);
              if (pin.done) {
                ctx.strokeStyle = '#2f7d43';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x + 5, y + 11);
                ctx.lineTo(x + 7.5, y + 14);
                ctx.lineTo(x + 12, y + 7);
                ctx.stroke();
              }
            }
          }
          if (hot && !last) {
            ctx.strokeStyle = '#c0392b';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 0.75, y + 0.75, rect.w - 1.5, rect.h - 1.5);
          }
          // The pin.
          ctx.fillStyle = hot && !last ? '#d8402e' : '#3a3a40';
          ctx.beginPath();
          ctx.arc(0, y + 3.5, hot && !last ? 3 : 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }),
    [widget.id, widget.label, widget.pins, lay],
  );
  const W = lay.W / 100;
  const H = lay.H / 100;
  const urgent = widget.pins.some((pin) => !pin.done && (pin.urgent || dueSoon(pin)));
  return (
    <Interactable p={p} box={{ size: [W + 0.2, H + 0.2, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.12, H + 0.12, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.1} />
      {lay.rects.map((rect, i) => {
        const pin = widget.pins[i]!;
        if (pin.kind !== 'photo' || !pin.image || (i === lay.rects.length - 1 && lay.more > 0)) return null;
        // The photo's window on the board's face, turned from the face's pixels into metres.
        const win = { w: (rect.w - 6) / 100, h: (rect.h - 13) / 100 };
        const at: [number, number, number] = [(rect.x + rect.w / 2) / 100 - W / 2, H / 2 - (rect.y + 3 + (rect.h - 13) / 2) / 100, 0.058];
        return <PinnedPhoto key={i} image={pin.image} source={source} zone={p.zone} at={at} win={win} />;
      })}
      {urgent && <Marker y={H / 2 + 0.22} color="#ff6b4a" />}
    </Interactable>
  );
}

/** A photo pinned to a board: the image, fitted inside the space the board's face left for it. */
function PinnedPhoto({ image, source, zone, at, win }: { image: string; source: Source; zone: number; at: [number, number, number]; win: { w: number; h: number } }) {
  const { pic } = usePicture(source, image, zone);
  if (!pic) return null;
  const w = Math.min(win.w, win.h * pic.aspect);
  return (
    <mesh position={at}>
      <planeGeometry args={[w, w / pic.aspect]} />
      <meshBasicMaterial map={pic.texture} color="#d9d4cc" />
    </mesh>
  );
}

/** A chart on paper, in a frame: the line or the bars, the level to reach, and the latest figure. */
function Chart({ p, style }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'chart' }>;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [290, 150] : [150, 104];
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `chart:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f1ead6';
        ctx.fillRect(0, 0, w, h);
        const { values, goal } = widget;
        const lo = Math.min(...values, goal ?? Infinity);
        const hi = Math.max(...values, goal ?? -Infinity);
        const pad = (hi - lo || 1) * 0.12;
        const box = { x: 10, y: 24, w: w - 20, h: h - 36 };
        const px = (i: number) => box.x + (values.length === 1 ? box.w / 2 : (i / (values.length - 1)) * box.w);
        const py = (v: number) => box.y + box.h - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * box.h;
        ctx.fillStyle = '#2b2118';
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.font = `bold 11px ${FONT}`;
        const last = `${values[values.length - 1]}${widget.unit ? ` ${widget.unit}` : ''}`;
        ctx.fillText(wrapText(ctx, widget.label.toUpperCase(), w - 26 - ctx.measureText(last).width, 1)[0] ?? '', 8, 7);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#b3402e';
        ctx.fillText(last, w - 8, 7);
        // Faint rules, then the axis.
        ctx.fillStyle = '#d8cdb2';
        for (let k = 1; k < 4; k++) ctx.fillRect(box.x, Math.round(box.y + (box.h * k) / 4), box.w, 1);
        ctx.fillStyle = '#7d705e';
        ctx.fillRect(box.x, box.y + box.h, box.w, 1.5);
        if (goal !== undefined) {
          ctx.fillStyle = '#3f7d4d';
          for (let x = box.x; x < box.x + box.w; x += 8) ctx.fillRect(x, Math.round(py(goal)), 5, 1.5);
        }
        if (widget.draw === 'bars') {
          const bw = Math.max(2, Math.min(18, (box.w / values.length) * 0.66));
          const step = box.w / values.length;
          values.forEach((v, i) => {
            ctx.fillStyle = i === values.length - 1 ? '#b3402e' : '#4f6f8f';
            const x = box.x + step * (i + 0.5) - bw / 2;
            ctx.fillRect(x, py(v), bw, box.y + box.h - py(v));
          });
        } else {
          ctx.strokeStyle = '#33506b';
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          values.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
          ctx.stroke();
          ctx.fillStyle = '#b3402e';
          ctx.beginPath();
          ctx.arc(px(values.length - 1), py(values[values.length - 1]!), 3, 0, Math.PI * 2);
          ctx.fill();
        }
        grain(ctx, r, w, h, 0.015);
      }),
    [widget.id, widget.label, widget.values, widget.goal, widget.unit, widget.draw, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  return (
    <Interactable p={p} box={{ size: [W + 0.25, H + 0.25, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[W + 0.12, H + 0.12, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}

function Gauge({ p, style }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'gauge' }>;
  const tex = useTexture(
    () =>
      drawnTexture(128, 128, `gauge:${widget.id}`, (ctx, _r, w, h) => {
        const max = widget.max ?? Math.max(widget.value, 1);
        const t = Math.max(0, Math.min(1, widget.value / max));
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(0, 0, w, h);
        const cx = w / 2;
        const cy = 70;
        const R = 46;
        // The scale: a half circle, filled as far as the value.
        ctx.lineWidth = 9;
        ctx.strokeStyle = '#cfc2a4';
        ctx.beginPath();
        ctx.arc(cx, cy, R, Math.PI, 2 * Math.PI);
        ctx.stroke();
        ctx.strokeStyle = '#b3402e';
        ctx.beginPath();
        ctx.arc(cx, cy, R, Math.PI, Math.PI * (1 + t));
        ctx.stroke();
        const a = Math.PI * (1 + t);
        ctx.strokeStyle = '#2b2118';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8));
        ctx.stroke();
        ctx.fillStyle = '#2b2118';
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = `bold 22px ${FONT}`;
        ctx.fillText(String(widget.value), cx, 78);
        ctx.font = `bold 12px ${FONT}`;
        ctx.fillText(wrapText(ctx, widget.label.toUpperCase(), w - 10, 1)[0] ?? '', cx, 106);
      }),
    [widget.id, widget.value, widget.max, widget.label],
  );
  return (
    <Interactable p={p} box={{ size: [0.95, 0.95, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[0.84, 0.84, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[0.72, 0.72]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
    </Interactable>
  );
}

function List({ p, style }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'list' }>;
  const tex = useTexture(
    () =>
      drawnTexture(160, 120, `list:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#b98b57';
        ctx.fillRect(0, 0, w, h);
        grain(ctx, r, w, h, 0.07);
        ctx.fillStyle = '#efe6cf';
        ctx.fillRect(w / 2 - 50, 6, 100, 18);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 12px ${FONT}`;
        ctx.fillText(wrapText(ctx, widget.label, 94, 1)[0] ?? '', w / 2, 16);
        // A sheet with a line per item, ticked and struck through when it's done. The last line counts what's left over.
        ctx.fillStyle = '#f4f0e2';
        ctx.fillRect(10, 29, w - 20, h - 36);
        const ROWS = 6;
        const over = widget.items.length - ROWS;
        ctx.textAlign = 'left';
        ctx.font = `8px ${HAND}`;
        widget.items.slice(0, over > 0 ? ROWS - 1 : ROWS).forEach((item, i) => {
          const y = 40 + i * 13;
          const done = typeof item !== 'string' && item.done === true;
          const text = wrapText(ctx, typeof item === 'string' ? item : item.text, w - 48, 1)[0] ?? '';
          ctx.strokeStyle = '#5a4a36';
          ctx.lineWidth = 1;
          ctx.strokeRect(16.5, y - 3.5, 7, 7);
          if (done) {
            ctx.fillStyle = '#3f7d4d';
            ctx.fillRect(18, y - 2, 4, 4);
          }
          ctx.fillStyle = done ? 'rgba(43,33,24,0.45)' : '#2b2118';
          ctx.fillText(text, 29, y + 0.5);
          if (done) ctx.fillRect(29, y, ctx.measureText(text).width, 0.8);
        });
        if (over > 0) {
          ctx.fillStyle = '#7d705e';
          ctx.fillText(`+ ${over + 1} more`, 29, 40 + (ROWS - 1) * 13 + 0.5);
        }
      }),
    [widget.id, widget.label, widget.items],
  );
  return (
    <Interactable p={p} box={{ size: [1.4, 1.1, 0.3], at: [0, 0, 0.15] }}>
      <Box size={[1.3, 1.0, 0.05]} at={[0, 0, 0.025]} color={style.wood} />
      <Face size={[1.2, 0.9]} at={[0, 0, 0.055]} map={tex} glow={0.08} />
    </Interactable>
  );
}

const SIGN_FONT: Record<SignLook, string> = {
  plaque: 'Georgia, "Times New Roman", serif',
  banner: 'Georgia, "Times New Roman", serif',
  chalk: '"Chalkboard SE", "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive',
  neon: '"Arial Rounded MT Bold", "Helvetica Neue", Helvetica, Arial, sans-serif',
};

/** Words on the wall, as large as the sign allows: a painted plaque, a cloth banner, a chalked slate or a neon. */
function Sign({ p, style, glow }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'sign' }>;
  const wide = p.span === 2;
  const [PW, PH] = wide ? [360, 96] : [172, 66];
  const { look } = widget;
  const ground = look === 'neon' ? '#17141c' : (widget.colour ?? (look === 'plaque' ? '#3b2a1c' : look === 'banner' ? '#efe6cf' : '#27302c'));
  const ink = look === 'neon' ? (widget.colour ?? '#ff6fae') : look === 'chalk' ? '#eef2e6' : inkOn(ground, '#2b2118', '#f3e2b8');
  const tex = useTexture(
    () =>
      drawnTexture(PW, PH, `sign:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, w, h);
        const m = look === 'plaque' ? 9 : 7;
        if (look === 'plaque') {
          // Boards, and a painted line inside the edge.
          for (let y = 0; y < h; y += 22) {
            ctx.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.08})`;
            ctx.fillRect(0, y, w, 1);
          }
          ctx.strokeStyle = ink;
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(4.5, 4.5, w - 9, h - 9);
          ctx.globalAlpha = 1;
        } else if (look === 'banner') {
          // A hem top and bottom in the room's colour, and the fall of the cloth.
          ctx.fillStyle = style.accent;
          ctx.fillRect(0, 0, w, 4);
          ctx.fillRect(0, h - 4, w, 4);
          for (let x = 0; x < w; x += 24) {
            ctx.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.05})`;
            ctx.fillRect(x, 0, 12, h);
          }
        } else if (look === 'chalk') {
          for (let k = 0; k < 10; k++) {
            ctx.fillStyle = `rgba(230,236,226,${0.03 + r() * 0.04})`;
            ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 20 + Math.floor(r() * 50), 2 + Math.floor(r() * 4));
          }
        }
        const max = wide ? 44 : 30;
        const sizes = Array.from({ length: Math.floor((max - 7) / 1.5) + 1 }, (_, i) => max - i * 1.5);
        const fit = fitText(ctx, widget.text, w - 2 * m - 6, h - 2 * m - 2, sizes, (px) => `bold ${px}px ${SIGN_FONT[look]}`, 1.12);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = ink;
        if (look === 'neon') {
          // The tube's halo, then the tube.
          ctx.shadowColor = ink;
          ctx.shadowBlur = fit.px * 0.5 * (ctx.canvas.width / w);
          fit.lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (fit.lines.length - 1) / 2) * fit.lh));
          ctx.shadowBlur = 0;
        }
        fit.lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (fit.lines.length - 1) / 2) * fit.lh + 1));
        if (look !== 'neon') grain(ctx, r, w, h, look === 'chalk' ? 0.02 : 0.03);
      }),
    [widget.id, widget.text, look, ground, ink, style.accent, PW, PH],
  );
  const W = PW / 100;
  const H = PH / 100;
  const frame = look === 'chalk' ? style.wood : shade(ground, -0.08);
  return (
    <Interactable p={p} box={{ size: [W + 0.2, H + 0.3, 0.3], at: [0, 0, 0.15] }}>
      {look === 'banner' ? (
        <>
          {/* A rod on two brackets, and the cloth hanging from it. */}
          <Box size={[W + 0.2, 0.04, 0.04]} at={[0, H / 2 + 0.03, 0.06]} color={style.wood} />
          {[-W / 2 - 0.04, W / 2 + 0.04].map((x) => (
            <Box key={x} size={[0.04, 0.04, 0.08]} at={[x, H / 2 + 0.03, 0.04]} color="#2a2520" />
          ))}
          <Face size={[W, H]} at={[0, 0, 0.045]} map={tex} glow={0.14} />
        </>
      ) : look === 'neon' ? (
        <>
          <Box size={[W + 0.06, H + 0.06, 0.04]} at={[0, 0, 0.02]} color="#17141c" />
          <mesh position={[0, 0, 0.042]}>
            <planeGeometry args={[W, H]} />
            {/* Brighter than white where the letters are, which is what the glow picks up. */}
            <meshBasicMaterial map={tex} color={glow ? [2.3, 2.3, 2.3] : '#ffffff'} toneMapped={!glow} />
          </mesh>
        </>
      ) : (
        <>
          <Box size={[W + 0.1, H + 0.1, 0.05]} at={[0, 0, 0.025]} color={frame} />
          <Face size={[W, H]} at={[0, 0, 0.055]} map={tex} glow={0.14} />
        </>
      )}
    </Interactable>
  );
}

/** A letterbox on the wall. Its flag is up, and it says how many, when something is waiting. */
function Mailbox({ p }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'mailbox' }>;
  const n = widget.count ?? 0;
  const tex = useTexture(
    () =>
      drawnTexture(64, 40, `mailbox:${widget.id}:${n}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#24405a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0f1c28';
        ctx.fillRect(8, 7, w - 16, 4);
        ctx.fillStyle = n ? '#ffe9a8' : '#8fa3b5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 20px ${FONT}`;
        ctx.fillText(n ? String(n) : '–', w / 2, 27);
        grain(ctx, r, w, h, 0.03);
      }),
    [widget.id, n],
  );
  return (
    <Interactable p={p} box={{ size: [0.9, 0.9, 0.5], at: [0, -0.05, 0.25] }}>
      <Box size={[0.62, 0.42, 0.3]} at={[0, -0.1, 0.15]} color="#24405a" />
      <Box size={[0.66, 0.05, 0.34]} at={[0, 0.13, 0.15]} color="#1a3046" />
      <Face size={[0.56, 0.35]} at={[0, -0.1, 0.302]} map={tex} glow={n ? 0.5 : 0.15} />
      <group position={[0.34, -0.2, 0.15]} rotation={[0, 0, n ? 0 : -Math.PI / 2]}>
        <Box size={[0.03, 0.4, 0.03]} at={[0, 0.2, 0]} color="#2a2a2a" />
        <Box size={[0.03, 0.14, 0.2]} at={[0, 0.34, 0.08]} color={n ? '#d8402e' : '#7a3a32'} />
      </group>
      {n > 0 && <Marker y={0.55} color="#ff8a5c" />}
    </Interactable>
  );
}

// ---- floor widgets ------------------------------------------------------------------

const COVERS = ['#8c2f2f', '#2f5d8c', '#3f7d4d', '#b8862b', '#6a3f8c', '#2f8c86', '#8c5a2f', '#4a4a55'];

function Notebooks({ p, style }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'notebooks' }>;
  const books = useMemo(() => {
    const r = rng(hash(widget.id));
    const n = Math.max(1, Math.min(10, widget.count ?? 4));
    // Laid out along the table in two rows; the newest is nearest the door.
    return Array.from({ length: n }, (_, i) => ({
      x: -0.5 + (i % 5) * 0.25 + (r() - 0.5) * 0.04,
      z: (i < 5 ? 0.18 : -0.18) + (r() - 0.5) * 0.05,
      turn: (r() - 0.5) * 0.5,
      color: COVERS[i % COVERS.length]!,
    }));
  }, [widget.id, widget.count]);
  const top = 0.78;
  return (
    <Interactable p={p} box={{ size: [1.6, 1.9, 1.1], at: [0, 0.95, 0] }}>
      <Box size={[1.5, 0.07, 0.9]} at={[0, top - 0.035, 0]} color={shade(style.wood, 0.1)} />
      {[-0.66, 0.66].flatMap((x) => [-0.37, 0.37].map((z) => <Box key={`${x},${z}`} size={[0.08, top - 0.07, 0.08]} at={[x, (top - 0.07) / 2, z]} color={style.wood} />))}
      {books.map((b, i) => (
        <group key={i} position={[b.x, top + 0.02, b.z]} rotation={[0, b.turn, 0]}>
          <Box size={[0.19, 0.035, 0.26]} at={[0, 0, 0]} color={b.color} />
          <Box size={[0.17, 0.037, 0.24]} at={[0.012, 0, 0]} color="#efe6cf" />
          <Box size={[0.19, 0.008, 0.26]} at={[0, 0.02, 0]} color={b.color} />
        </group>
      ))}
    </Interactable>
  );
}

/** A writing desk with the room's papers on it: the more documents, the higher the stacks. */
function Documents({ p, style }: Props) {
  const widget = p.widget as Extract<Widget, { type: 'documents' }>;
  const n = Math.max(1, widget.count ?? widget.files?.length ?? 3);
  const stacks = useMemo(() => {
    const r = rng(hash(widget.id));
    // Up to three stacks; each sheet is a centimetre, so a long shelf of files reads as a real pile.
    const per = [Math.ceil(n / 2), Math.floor(n / 3), Math.floor(n / 6)].filter((k) => k > 0);
    return per.map((k, i) => ({ x: -0.38 + i * 0.36 + (r() - 0.5) * 0.03, z: (r() - 0.5) * 0.08, turn: (r() - 0.5) * 0.3, h: Math.min(0.34, 0.012 * k + 0.01) }));
  }, [widget.id, n]);
  const sheet = useTexture(
    () =>
      drawnTexture(48, 64, `sheet:${widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4efdf';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3a2f25';
        ctx.fillRect(6, 7, 22 + Math.floor(r() * 10), 3);
        ctx.fillStyle = '#8b7d6a';
        for (let y = 16; y < h - 8; y += 5) ctx.fillRect(6, y, 16 + Math.floor(r() * 20), 1.5);
      }),
    [widget.id],
  );
  const top = 0.76;
  return (
    <Interactable p={p} box={{ size: [1.5, 1.7, 0.95], at: [0, 0.85, 0] }}>
      <Box size={[1.4, 0.06, 0.75]} at={[0, top - 0.03, 0]} color={shade(style.wood, 0.1)} />
      <Box size={[1.3, 0.14, 0.04]} at={[0, top - 0.13, 0.33]} color={style.wood} />
      {[-0.62, 0.62].flatMap((x) => [-0.3, 0.3].map((z) => <Box key={`${x},${z}`} size={[0.07, top - 0.06, 0.07]} at={[x, (top - 0.06) / 2, z]} color={style.wood} />))}
      {stacks.map((s, i) => (
        <group key={i} position={[s.x, top, s.z]} rotation={[0, s.turn, 0]}>
          <Box size={[0.24, s.h, 0.32]} at={[0, s.h / 2, 0]} color="#e9e2cd" />
          <Face size={[0.24, 0.32]} at={[0, s.h + 0.002, 0]} rot={[-Math.PI / 2, 0, 0]} map={sheet} glow={0.2} />
        </group>
      ))}
      {/* A tray for what's been read. */}
      <Box size={[0.3, 0.03, 0.36]} at={[0.5, top + 0.015, -0.12]} color="#5b6470" />
      <Box size={[0.3, 0.07, 0.02]} at={[0.5, top + 0.05, -0.3]} color="#5b6470" />
    </Interactable>
  );
}

function standTexture(key: string, glyph: string, bg: string, fg: string): THREE.CanvasTexture {
  return drawnTexture(64, 64, key, (ctx, r, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillText(glyph, w / 2, h / 2 + 2);
    grain(ctx, r, w, h, 0.02);
  });
}

/** A lectern with a deck of cards on it. */
function Flashcards({ p, style }: Props) {
  const tex = useTexture(() => standTexture(`cards:${p.widget.id}`, 'Aa', '#efe6cf', '#2b2118'), [p.widget.id]);
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.5, 0.06, 0.5]} at={[0, 0.03, 0]} color={style.wood} />
      <Box size={[0.12, 1.0, 0.12]} at={[0, 0.55, 0]} color={style.wood} />
      <group position={[0, 1.1, 0.02]} rotation={[-0.5, 0, 0]}>
        <Box size={[0.66, 0.05, 0.5]} at={[0, 0, 0]} color={shade(style.wood, 0.1)} />
        <Box size={[0.3, 0.06, 0.22]} at={[0, 0.055, 0]} color="#d9cfb6" />
        <Face size={[0.3, 0.22]} at={[0, 0.087, 0]} rot={[-Math.PI / 2, 0, 0]} map={tex} glow={0.25} />
      </group>
      <Marker y={1.75} color="#f2c14e" />
    </Interactable>
  );
}

/** A plinth with a question on it. */
function Quiz({ p, style }: Props) {
  const tex = useTexture(() => standTexture(`quiz:${p.widget.id}`, '?', '#28445c', '#f1e3c4'), [p.widget.id]);
  return (
    <Interactable p={p} box={{ size: [0.9, 1.9, 0.9], at: [0, 0.95, 0] }}>
      <Box size={[0.56, 0.1, 0.56]} at={[0, 0.05, 0]} color={shade(style.wood, -0.04)} />
      <Box size={[0.44, 0.8, 0.44]} at={[0, 0.5, 0]} color={style.wood} />
      <Box size={[0.56, 0.06, 0.56]} at={[0, 0.93, 0]} color={shade(style.wood, 0.08)} />
      <Box size={[0.5, 0.5, 0.06]} at={[0, 1.24, 0]} color="#1d3346" />
      <Face size={[0.46, 0.46]} at={[0, 1.24, 0.032]} map={tex} glow={0.25} />
      <Face size={[0.46, 0.46]} at={[0, 1.24, -0.032]} rot={[0, Math.PI, 0]} map={tex} glow={0.25} />
      <Marker y={1.75} color="#7fc8f0" />
    </Interactable>
  );
}

/** An easel holding a picture of a page. */
function Page({ p, style }: Props) {
  const tex = useTexture(
    () =>
      drawnTexture(96, 72, `page:${p.widget.id}`, (ctx, r, w, h) => {
        ctx.fillStyle = '#f4f1e8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3d4a5c';
        ctx.fillRect(0, 0, w, 9);
        ctx.fillStyle = '#c9c2b0';
        ctx.fillRect(6, 15, 40, 4);
        const tiles = ['#d9b36c', '#8fb3a1', '#c98a7a', '#9aa7c2'];
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = tiles[i]!;
          ctx.fillRect(6 + (i % 2) * 44, 25 + Math.floor(i / 2) * 22, 40, 18);
        }
        grain(ctx, r, w, h, 0.015);
      }),
    [p.widget.id],
  );
  return (
    <Interactable p={p} box={{ size: [1.0, 1.9, 0.8], at: [0, 0.95, 0] }}>
      <Box size={[0.05, 1.7, 0.05]} at={[-0.32, 0.84, 0.05]} color={style.wood} rot={[0.12, 0, 0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0.32, 0.84, 0.05]} color={style.wood} rot={[0.12, 0, -0.12]} />
      <Box size={[0.05, 1.7, 0.05]} at={[0, 0.84, -0.22]} color={style.wood} rot={[-0.2, 0, 0]} />
      <Box size={[0.8, 0.04, 0.08]} at={[0, 0.92, 0.12]} color={shade(style.wood, 0.08)} />
      <group position={[0, 1.27, 0.1]} rotation={[-0.12, 0, 0]}>
        <Box size={[0.9, 0.68, 0.03]} at={[0, 0, 0]} color="#d8d0bd" />
        <Face size={[0.86, 0.64]} at={[0, 0, 0.017]} map={tex} glow={0.2} />
      </group>
    </Interactable>
  );
}

/** What the game draws for a type it doesn't know. */
function Crate({ p }: Props) {
  const tex = useTexture(
    () =>
      drawnTexture(64, 64, `crate:${p.widget.id}`, (ctx, r, w, h) => {
        const base = '#9a6f3f';
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 16) {
          ctx.fillStyle = shade(base, (r() - 0.5) * 0.1);
          ctx.fillRect(0, y, w, 16);
          ctx.fillStyle = shade(base, -0.2);
          ctx.fillRect(0, y, w, 1);
        }
        ctx.fillStyle = shade(base, -0.14);
        ctx.fillRect(0, 0, w, 6);
        ctx.fillRect(0, h - 6, w, 6);
        ctx.fillRect(0, 0, 6, h);
        ctx.fillRect(w - 6, 0, 6, h);
        ctx.fillStyle = '#2b2118';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 30px ${FONT}`;
        ctx.fillText('?', w / 2, h / 2 + 2);
        grain(ctx, r, w, h, 0.04);
      }),
    [p.widget.id],
  );
  return (
    <Interactable p={p} box={{ size: [0.95, 1.9, 0.95], at: [0, 0.95, 0] }}>
      <mesh position={[0, 0.4, 0]} rotation={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.8, 0.8]} />
        <meshLambertMaterial map={tex} />
      </mesh>
    </Interactable>
  );
}

const VIEW: Record<WidgetType, (props: Props) => ReactNode> = {
  note: Note,
  chalkboard: Chalkboard,
  painting: Painting,
  gauge: Gauge,
  list: List,
  notebooks: Notebooks,
  flashcards: Flashcards,
  quiz: Quiz,
  page: Page,
  mailbox: Mailbox,
  board: Board,
  chart: Chart,
  sign: Sign,
  documents: Documents,
  unknown: Crate,
  // A gallery is replaced by its paintings when the world loads; one that
  // reaches the scene has no images, and gets a crate like anything else unused.
  gallery: Crate,
};

export function WidgetView(props: Props) {
  const View = VIEW[props.p.widget.type] ?? Crate;
  return <View {...props} />;
}

/** How recent counts as "something is going on in there". */
const RECENT_MS = 24 * 3600 * 1000;

/** A room's name above its door, and a lantern beside it that's lit when the room has been busy lately. */
export function DoorSign({ name, pose, style, activeAt, glow = false }: { name: string; pose: { x: number; y: number; z: number; rotY: number }; style: Style; activeAt?: string; glow?: boolean }) {
  const lit = activeAt !== undefined && Date.now() - new Date(activeAt).getTime() < RECENT_MS;
  const tex = useTexture(() => textTexture(name.toUpperCase(), { w: 256, h: 56, bg: '#241a12', fg: '#f1dfb6', size: 30, border: style.accent }), [name, style.accent]);
  return (
    <group position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
      <Box size={[1.7, 0.42, 0.05]} at={[0, pose.y, 0.02]} color={style.wood} />
      <Face size={[1.6, 0.35]} at={[0, pose.y, 0.05]} map={tex} glow={0.3} />
      <Box size={[0.04, 0.04, 0.2]} at={[1.2, 2.0, 0.1]} color="#1c1612" />
      <mesh position={[1.2, 1.86, 0.2]}>
        <boxGeometry args={[0.16, 0.22, 0.16]} />
        {lit && glow ? <meshBasicMaterial color={[2.0, 1.35, 0.3]} toneMapped={false} /> : <meshBasicMaterial color={lit ? '#ffd24a' : '#3d3329'} />}
      </mesh>
    </group>
  );
}
