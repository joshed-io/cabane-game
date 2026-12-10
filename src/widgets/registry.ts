import type { WidgetDef } from './kit';

// Every widget the game knows, found by looking for src/widgets/*/fields.ts.
// Nobody keeps a list: a folder added is a widget known, in the game, the
// tests, check-level and the widget library alike.

const found = import.meta.glob<{ default: WidgetDef<any> }>('./*/fields.ts', { eager: true });

/** The folder a glob key names: `./board/fields.ts` is `board`. */
export const folderOf = (key: string): string => /\/([^/]+)\/[^/]+$/.exec(key)?.[1] ?? key;

const byType = new Map<string, WidgetDef<any>>();
const byName = new Map<string, WidgetDef<any>>();
for (const [key, mod] of Object.entries(found)) {
  const def = mod.default;
  if (!def || typeof def.type !== 'string') {
    console.warn(`${key} has no widget in its default export, so it was skipped.`);
    continue;
  }
  if (def.type !== folderOf(key)) console.warn(`${key} names its widget "${def.type}": a widget's folder and its type should be the same word.`);
  byType.set(def.type, def);
  byName.set(def.type, def);
}
// Old names last, so an alias never hides a type.
for (const def of byType.values()) for (const a of def.aliases ?? []) if (!byName.has(a)) byName.set(a, def);

/** What the game draws for anything it can't read. */
export const CRATE = 'unknown';

/** The widget a level's `type` names, by its name or an old one. */
export const defOf = (type: string): WidgetDef<any> | undefined => byName.get(type);

/** Every widget, crate last, the rest by name. */
export const allDefs = (): Array<WidgetDef<any>> => [...byType.values()].sort((a, b) => Number(a.type === CRATE) - Number(b.type === CRATE) || a.type.localeCompare(b.type));

/**
 * Types that were in the game and have gone, with what a level's author should
 * know. A level that still has one loads: the widget becomes a crate that says this.
 */
export const RETIRED: Record<string, string> = {
  notebooks:
    "The `notebooks` widget showed a Cabane room's conversations, and it is gone: a widget no longer means something in Cabane's own terms. In its place, an `answerphone` on a table is pointed at the conversations themselves: `{ \"type\": \"answerphone\", \"conversations\": [{ \"id\": \"…\", \"title\": \"…\" }] }`.",
};
