import { useEffect, useMemo, useRef, useState } from 'react';
import { CELL, GROUND, isYard, type Layout, type Placement } from '../world/layout';
import { Panel } from '../ui/panels';
import { useVisitRowsOf } from '../ui/kit';
import { attentionOf, specOf } from '../world/schema';
import { levelNotice } from '../world/notice';
import { useGameContext } from './context';
import { poseFacing } from './Player';
import { aimPoint } from './aim';
import { game, interactables, player, useGame } from './store';
import { canFullscreen, toggleFullscreen, useFullscreen } from './fullscreen';

// Everything drawn over the 3D view, in ordinary HTML: the prompt, the panel a
// widget opens, and the map.

export function zoneName(layout: Layout, zone: number): string {
  if (zone === 0) return 'Hall';
  if (isYard(layout, zone)) return 'Outside';
  return layout.plans[zone - 1]?.room.name ?? '';
}

/** Where a widget is, for the map's list: its room, or outside and where in the yard. */
export function whereIs(layout: Layout, p: Placement): string {
  const place = isYard(layout, p.zone) ? layout.yard!.placed[p.widget.id] : undefined;
  return place ? `${zoneName(layout, p.zone)} · ${place}` : zoneName(layout, p.zone);
}

export function Hud({ onExit }: { onExit: () => void }) {
  const { world, layout, source } = useGameContext();
  const notice = levelNotice(world, source.kind === 'cabane');
  // Said for a few seconds when the level was redrawn under the player's feet.
  const [changed, setChanged] = useState(false);
  const first = useRef(world);
  useEffect(() => {
    if (first.current === world) return;
    first.current = world;
    setChanged(true);
    const t = window.setTimeout(() => setChanged(false), 5000);
    return () => window.clearTimeout(t);
  }, [world]);
  const target = useGame((s) => s.target);
  const zone = useGame((s) => s.zone);
  const locked = useGame((s) => s.locked);
  const busy = useGame((s) => s.open !== null || s.mapOpen);
  const full = useFullscreen();
  return (
    <div className="hud" aria-hidden={busy}>
      <div className="hud-top">
        <span className="where">
          <b>{world.name}</b> › {zoneName(layout, zone)}
        </span>
        <span className="hud-buttons">
          <button onClick={() => game.set({ mapOpen: true })} title="Map (M)">
            Map <kbd>M</kbd>
          </button>
          {canFullscreen() && (
            <button onClick={(e) => { e.currentTarget.blur(); toggleFullscreen(); }} title={full ? 'Leave full screen (F or Esc)' : 'Full screen (F)'}>
              {full ? 'Exit full screen' : 'Full screen'} <kbd>F</kbd>
            </button>
          )}
          <button onClick={onExit} title="Leave this cabin">
            Leave
          </button>
        </span>
      </div>
      {changed && <div className="toast">The cabin was rearranged.</div>}
      {notice && !busy && (
        <div className="level-notice" role="alert">
          <b>{notice.title}</b>
          {notice.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      )}
      {!busy && <div className="crosshair" data-on={target ? 'true' : 'false'} />}
      {!busy && target && (
        <div className="prompt-line">
          <kbd>E</kbd> {specOf(target.type).verb} <b>{target.label}</b>
        </div>
      )}
      {!busy && (
        <div className="hint">
          {locked ? (
            <>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> move · mouse looks · <kbd>Shift</kbd> run · <kbd>Q</kbd> or <kbd>Esc</kbd> frees the mouse
            </>
          ) : (
            <>
              Click the view or press <kbd>Q</kbd> to look around with the mouse · <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> or arrows to move
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Modal() {
  const { layout } = useGameContext();
  const widget = useGame((s) => s.open);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!widget) return;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        game.set({ open: null });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [widget]);
  if (!widget) return null;
  const placement = layout.placements.find((p) => p.widget.id === widget.id);
  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && game.set({ open: null })}>
      <div className="panel" role="dialog" aria-modal="true" aria-label={widget.label} tabIndex={-1} ref={box} data-type={widget.type}>
        <header className="panel-head">
          <div>
            <span className="panel-room">{placement ? zoneName(layout, placement.zone) : ''}</span>
            <h2>{(typeof widget.title === 'string' && widget.title) || widget.label}</h2>
          </div>
          <button className="close" onClick={() => game.set({ open: null })} aria-label="Close">
            <kbd>Esc</kbd> Close
          </button>
        </header>
        <div className="panel-body">
          <Panel key={widget.id} widget={widget} />
        </div>
      </div>
    </div>
  );
}

/** The floor plan from above, and what needs attention. Click a room to go to its door, or a flagged widget to stand in front of it. */
export function MapOverlay() {
  const { layout, world, source } = useGameContext();
  const rowsOf = useVisitRowsOf(source);
  const open = useGame((s) => s.mapOpen);
  const canvas = useRef<HTMLCanvasElement>(null);
  const S = Math.max(8, Math.min(44, Math.floor(Math.min(1000 / layout.cols, 560 / layout.rows))));
  // Drawn at the screen's own resolution, so the names on it are as sharp as the page's text.
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const flagged = useMemo(
    () =>
      layout.placements.flatMap((p) => {
        const why = attentionOf(p.widget, rowsOf(p.widget));
        return why === null ? [] : [{ p, why: why === true ? null : why }];
      }),
    [layout, rowsOf],
  );

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') game.set({ mapOpen: false });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  useEffect(() => {
    const c = canvas.current;
    if (!open || !c) return;
    const ctx = c.getContext('2d')!;
    let frame = 0;
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#15100c';
      ctx.fillRect(0, 0, c.width, c.height);
      const yard = layout.yard;
      for (let cz = 0; cz < layout.rows; cz++) {
        for (let cx = 0; cx < layout.cols; cx++) {
          const i = cz * layout.cols + cx;
          if (!layout.floor[i]) continue;
          const g = yard?.ground[i] ?? 0;
          if (g) {
            // The yard in its ground's colour; the path and the porch in theirs.
            ctx.fillStyle = g === GROUND.path ? yard!.style.pathColour : g === GROUND.porch ? '#8a6a48' : yard!.style.groundColour;
            ctx.globalAlpha = g === GROUND.grass ? 0.4 : 0.75;
            ctx.fillRect(cx * S, cz * S, S, S);
            continue;
          }
          const z = layout.zone[i]!;
          ctx.fillStyle = layout.styles[z]!.accent;
          ctx.globalAlpha = layout.door[i] ? 0.55 : z === 0 ? 0.45 : 0.9;
          ctx.fillRect(cx * S, cz * S, S, S);
        }
      }
      ctx.globalAlpha = 1;
      if (yard) {
        // The house's outline, and the fence round the edge with a gap at the gate.
        const h = yard.house;
        ctx.strokeStyle = 'rgba(255,246,223,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(h.x0 * S + 1, h.z0 * S + 1, (h.x1 - h.x0) * S - 2, (h.z1 - h.z0) * S - 2);
        ctx.strokeStyle = yard.style.fence === 'none' ? 'rgba(255,246,223,0.2)' : '#d9cfb6';
        ctx.beginPath();
        ctx.moveTo(1, yard.gate.cz * S);
        ctx.lineTo(1, 1);
        ctx.lineTo(layout.cols * S - 1, 1);
        ctx.lineTo(layout.cols * S - 1, layout.rows * S - 1);
        ctx.lineTo(1, layout.rows * S - 1);
        ctx.lineTo(1, (yard.gate.cz + 1) * S);
        ctx.stroke();
      }
      // Widgets: a light dot each, and a ring around each that needs attention.
      ctx.fillStyle = '#fff6df';
      for (const p of layout.placements) ctx.fillRect((p.x / CELL) * S - 1.5, (p.z / CELL) * S - 1.5, 3, 3);
      ctx.strokeStyle = '#ff8a5c';
      ctx.lineWidth = 2;
      for (const { p } of flagged) {
        ctx.beginPath();
        ctx.arc((p.x / CELL) * S, (p.z / CELL) * S, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.max(10, Math.min(14, S * 0.6))}px "Courier New", monospace`;
      for (const plan of layout.plans) {
        const x = (plan.x0 + plan.w / 2) * S;
        const y = (plan.z0 + plan.d / 2) * S;
        ctx.fillStyle = 'rgba(20,14,10,0.78)';
        const w = ctx.measureText(plan.room.name).width + 10;
        ctx.fillRect(x - w / 2, y - 9, w, 18);
        ctx.fillStyle = '#fff6df';
        ctx.fillText(plan.room.name, x, y + 1);
      }
      // The player: an arrow pointing the way they face.
      const px = (player.x / CELL) * S;
      const pz = (player.z / CELL) * S;
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-player.yaw);
      ctx.fillStyle = '#ffd24a';
      ctx.strokeStyle = '#15100c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6, 7);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [open, layout, S, dpr, flagged]);

  if (!open) return null;
  const go = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = Math.floor(((e.clientX - rect.left) / rect.width) * layout.cols);
    const cz = Math.floor(((e.clientY - rect.top) / rect.height) * layout.rows);
    const z = cx >= 0 && cz >= 0 && cx < layout.cols && cz < layout.rows ? layout.zone[cz * layout.cols + cx]! : -1;
    if (z < 0) return;
    const to = z === 0 ? layout.spawn : isYard(layout, z) ? layout.yard!.entry : layout.plans[z - 1]?.entry;
    if (!to) return;
    Object.assign(player, { x: to.x, z: to.z, yaw: to.yaw, pitch: 0 });
    game.set({ mapOpen: false });
  };
  const goTo = (p: (typeof flagged)[number]['p']) => {
    Object.assign(player, poseFacing(p, undefined, aimPoint(interactables.get(p.widget.id))));
    game.set({ mapOpen: false });
  };
  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && game.set({ mapOpen: false })}>
      <div className="panel map" role="dialog" aria-modal="true" aria-label="Map">
        <header className="panel-head">
          <div>
            <span className="panel-room">Map</span>
            <h2>{world.name}</h2>
          </div>
          <button className="close" onClick={() => game.set({ mapOpen: false })}>
            <kbd>M</kbd> Close
          </button>
        </header>
        <div className="panel-body">
          {flagged.length > 0 && (
            <section className="attention">
              <h3>Needs attention</h3>
              {[false, true].map((out) => {
                const rows = flagged.filter(({ p }) => isYard(layout, p.zone) === out);
                if (!rows.length) return null;
                return (
                  <div key={String(out)}>
                    {out && <h3>Outside</h3>}
                    <ul className="rows">
                      {rows.map(({ p, why }) => (
                        <li key={p.widget.id}>
                          <button onClick={() => goTo(p)}>
                            <span className="row-title">{p.widget.label}</span>
                            <span className="row-meta">
                              {whereIs(layout, p)}
                              {why ? ` · ${why}` : ''}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </section>
          )}
          <canvas ref={canvas} width={layout.cols * S * dpr} height={layout.rows * S * dpr} style={{ width: layout.cols * S }} onClick={go} />
          <p className="muted">Click a room to walk straight to its door{flagged.length ? ', or something above to stand in front of it' : ''}.</p>
          {world.warnings.length + layout.notes.length > 0 && (
            <details className="summary">
              <summary>
                {world.warnings.length + layout.notes.length} {world.warnings.length + layout.notes.length === 1 ? 'note' : 'notes'} for whoever wrote this level
              </summary>
              <ul>
                {[...world.warnings, ...layout.notes].map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
