import type { ResultRow } from './kit';

// What this visit did, by widget: the rows a widget logged and the changes it
// made, kept in memory so the room, the panel, the lanterns and the map show
// them at once, before the workspace has been read again.
//
// A logged row stays for the whole visit: reading the log back finds the same
// row and counts it once. A change is different, because the thing changed is
// read again as it now stands, and someone else may have changed it since. So a
// change is dropped once the world has been read again after it (`settle`).
//
// Plain TypeScript, no React: src/ui/kit.tsx has the hooks over it.

/** A row of this visit. `change` marks one that changed the thing itself, where a plain row is a line of history. */
export type VisitRow = ResultRow & { change?: true };

const visit = new Map<string, VisitRow[]>();
const watchers = new Set<() => void>();
const NONE: VisitRow[] = [];
/** Goes up whenever a row is added or dropped, so something reading many widgets' rows knows to look again. */
let version = 0;

export const visitKey = (source: { workspace: { id: string } }, widget: { id: string }): string => `${source.workspace.id}|${widget.id}`;

const tell = () => {
  version++;
  for (const w of [...watchers]) w();
};

/** Adds a row to this visit. */
export function remember(key: string, row: VisitRow): void {
  visit.set(key, [...(visit.get(key) ?? []), row]);
  tell();
}

/** The rows of one widget in this visit, oldest first. The same array until one is added or dropped. */
export const visitRows = (key: string): VisitRow[] => visit.get(key) ?? NONE;

export const visitVersion = (): number => version;

export function watchVisit(update: () => void): () => void {
  watchers.add(update);
  return () => void watchers.delete(update);
}

/** How long before a read began a change may have been made and still not be in what was read. */
export const SETTLE_MARGIN_MS = 10_000;

/**
 * The world was read again, starting at `readStarted`: changes made well before
 * that are in what was read, so they stop being counted on top of it.
 */
export function settle(readStarted: number): void {
  const before = readStarted - SETTLE_MARGIN_MS;
  let dropped = false;
  for (const [key, rows] of visit) {
    const kept = rows.filter((r) => !r.change || !(Date.parse(r.date) < before));
    if (kept.length === rows.length) continue;
    dropped = true;
    if (kept.length) visit.set(key, kept);
    else visit.delete(key);
  }
  if (dropped) tell();
}

/** Forgets everything, for tests. */
export function forgetVisit(): void {
  visit.clear();
  tell();
}
