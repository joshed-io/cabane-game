import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoSource, type DemoData } from '../../source/demo';
import { appendLine, readText } from '../../source/api';
import { loadWorld } from '../../world/load';
import { attentionOf, normalizeWidget } from '../../world/schema';
import { RESULTS_HEADER, parseResults, resultLine, type ResultRow } from '../kit';
import { cleanEntry } from '../journal/fields';
import { currentLine, itemOf, newestFirst, onSlate, sinceDay } from './fields';

type SlateW = { id: string; results?: string; text?: string; rows: ResultRow[]; show: number; attention?: unknown };

const row = (date: string, result: string, widget = 'r/slate', item = 'Top of mind'): ResultRow => ({ date, widget, item, result });

function withRooms(rooms: { id: string; widgets: unknown[] }[]): DemoSource {
  const data = JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData;
  data.files['/game/world.json'] = JSON.stringify({ name: 'T', hall: [], rooms: rooms.map((r) => ({ ...r, name: r.id })) });
  return new DemoSource(data);
}

const write = async (source: DemoSource, path: string, rows: ResultRow[]) => {
  for (const r of rows) await appendLine(source, path, resultLine(r), RESULTS_HEADER);
};

describe('slate', () => {
  it('reads its fields, with ten earlier lines by default and the prompt falling back to the title', () => {
    const w = normalizeWidget({ type: 'slate', title: 'Top of mind', results: '/r.csv' }, 'r', 0) as never as SlateW & { label: string; prompt?: string; title?: string };
    expect(w).toMatchObject({ type: 'slate', label: 'Top of mind', show: 10 });
    expect(itemOf(w)).toBe('Top of mind');
    expect(itemOf({ prompt: 'What’s top of mind here?', title: 'Top of mind' })).toBe('What’s top of mind here?');
    expect(itemOf({})).toBe('slate');
  });

  it('says the newest line, since when; a wipe leaves it blank; without results it says its text', () => {
    const w = { results: '/r.csv', text: 'Before anything' };
    expect(onSlate(w, [])).toEqual({ text: 'Before anything' });
    expect(onSlate({ results: '/r.csv' }, [])).toBeNull();
    const rows = [row('2026-12-11T09:00:00Z', 'Sleep'), row('2026-12-10T09:00:00Z', 'Older')];
    expect(onSlate(w, rows)).toEqual({ text: 'Sleep', since: '2026-12-11T09:00:00Z' });
    expect(onSlate(w, [...rows, row('2026-12-12T09:00:00Z', '')])).toBeNull();
    expect(onSlate({ text: 'No file' }, rows)).toEqual({ text: 'No file' });
    expect(currentLine([])).toBeNull();
    expect(newestFirst(rows).map((r) => r.result)).toEqual(['Sleep', 'Older']);
    expect(sinceDay('2026-12-11T12:00:00Z', new Date('2026-12-20T12:00:00Z'))).toBe('11 December');
    expect(sinceDay('2025-12-11T12:00:00Z', new Date('2026-12-20T12:00:00Z'))).toBe('11 December 2025');
  });

  it('keeps two rooms’ slates apart in one shared file, and a line with commas, quotes and a line break whole', async () => {
    const slate = { type: 'slate', id: 'top', title: 'Top of mind', results: '/results/top.csv' };
    const source = withRooms([
      { id: 'office', widgets: [slate] },
      { id: 'study', widgets: [slate] },
    ]);
    const typed = cleanEntry('Say "oui", then, slowly,\r\nmean it. ');
    await write(source, '/results/top.csv', [
      row('2026-12-10T08:00:00Z', 'Ship the slate', 'office/top'),
      row('2026-12-10T09:00:00Z', typed, 'study/top'),
      row('2026-12-11T08:00:00Z', '', 'office/top'),
    ]);
    const text = (await readText(source, '/results/top.csv'))!;
    expect(text).toContain('study/top,Top of mind,"Say ""oui"", then, slowly,\nmean it."');
    expect(text).toContain('2026-12-11T08:00:00Z,office/top,Top of mind,\n');
    expect(parseResults(text)).toHaveLength(3);
    const world = await loadWorld(source);
    const [office, study] = world.rooms.map((r) => r.widgets[0] as unknown as SlateW);
    expect(office!.rows.map((r) => r.result)).toEqual(['Ship the slate', '']);
    expect(onSlate(office!, office!.rows)).toBeNull();
    expect(onSlate(study!, study!.rows)).toEqual({ text: 'Say "oui", then, slowly,\nmean it.', since: '2026-12-10T09:00:00Z' });
  });

  it('raises no attention by itself; the level’s attention still works', () => {
    expect(attentionOf(normalizeWidget({ type: 'slate', results: '/r.csv' }, 'r', 0) as never)).toBeNull();
    expect(attentionOf(normalizeWidget({ type: 'slate', results: '/r.csv', attention: 'Rewrite me' }, 'r', 0) as never)).toBe('Rewrite me');
  });
});
