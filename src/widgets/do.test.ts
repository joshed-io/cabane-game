import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoSource, type DemoData } from '../source/demo';
import { appendLine, readText } from '../source/api';
import { loadWorld } from '../world/load';
import { attentionOf, normalizeWidget } from '../world/schema';
import type { OpCall, OpResult, Source } from '../source/types';
import { RESULTS_HEADER, parseResults, resultLine, type ResultRow } from './kit';
import { tickedIds } from './checklist/fields';
import { pickOf } from './choice/fields';
import { cleanEntry, lastEntries } from './journal/fields';
import { clock, today } from './timer/fields';

// The four widgets to do things with: what each writes as a line, and what it reads back.

const demo = () => new DemoSource(JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData);
const row = (date: string, item: string, result: string, widget = 'w'): ResultRow => ({ date, widget, item, result });

/** A demo workspace whose level is one room holding `widgets`. */
function withLevel(widgets: unknown[]): DemoSource {
  const data = JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData;
  data.files['/game/world.json'] = JSON.stringify({ name: 'T', hall: [], rooms: [{ id: 'r', name: 'R', widgets }] });
  return new DemoSource(data);
}

/** Writes `rows` the way a panel does: each a line appended to the file. */
async function write(source: Source, path: string, rows: ResultRow[]) {
  for (const r of rows) await appendLine(source, path, resultLine(r), RESULTS_HEADER);
}

describe('checklist', () => {
  const list = { items: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] };

  it('reads items with an id, or the text as the id, and refuses none', () => {
    const w = normalizeWidget({ type: 'checklist', items: [{ id: 'water', text: 'Water' }, 'Walk', { text: 'Walk' }, 3] }, 'r', 0) as unknown as { type: string; items: unknown[] };
    expect(w.type).toBe('checklist');
    expect(w.items).toEqual([{ id: 'water', text: 'Water', detail: undefined }, { id: 'Walk', text: 'Walk', detail: undefined }]);
    expect(normalizeWidget({ type: 'checklist', items: [] }, 'r', 0).type).toBe('unknown');
  });

  it('ticks what was ticked last, and unticks what was unticked last', () => {
    const rows = [row('2026-12-01T08:00:00Z', 'a', 'ticked'), row('2026-12-01T08:01:00Z', 'b', 'ticked'), row('2026-12-01T08:02:00Z', 'b', 'unticked'), row('2026-12-01T08:03:00Z', 'gone', 'ticked')];
    expect([...tickedIds(list, rows, new Date('2026-12-10T12:00:00'))]).toEqual(['a']);
  });

  it('with resets: daily, counts only today’s ticks', () => {
    const now = new Date(2026, 11, 10, 12);
    const yesterday = new Date(2026, 11, 9, 9).toISOString();
    const morning = new Date(2026, 11, 10, 7).toISOString();
    const rows = [row(yesterday, 'a', 'ticked'), row(yesterday, 'b', 'ticked'), row(morning, 'c', 'ticked')];
    expect([...tickedIds({ ...list, resets: 'daily' }, rows, now)]).toEqual(['c']);
    expect([...tickedIds(list, rows, now)].sort()).toEqual(['a', 'b', 'c']);
  });

  it('writes a tick as one line and reads it back when the world loads', async () => {
    const source = withLevel([{ type: 'checklist', id: 'morning', items: [{ id: 'water', text: 'Water' }, { id: 'walk', text: 'A walk, then coffee' }], results: '/results/m.csv' }]);
    await write(source, '/results/m.csv', [row('2026-12-10T08:00:00Z', 'walk', 'ticked', 'r/morning'), row('2026-12-10T08:00:01Z', 'water', 'ticked', 'other')]);
    expect(await readText(source, '/results/m.csv')).toBe('date,widget,item,result\n2026-12-10T08:00:00Z,r/morning,walk,ticked\n2026-12-10T08:00:01Z,other,water,ticked\n');
    const w = (await loadWorld(source)).rooms[0]!.widgets[0] as unknown as { rows: ResultRow[]; items: Array<{ id: string }> };
    expect(w.rows).toEqual([row('2026-12-10T08:00:00Z', 'walk', 'ticked', 'r/morning')]);
    expect([...tickedIds(w as never, w.rows)]).toEqual(['walk']);
  });

  it('reads a results file with no file yet as nothing ticked', async () => {
    const w = (await loadWorld(withLevel([{ type: 'checklist', items: ['x'], results: '/none.csv' }]))).rooms[0]!.widgets[0] as unknown as { rows: ResultRow[] };
    expect(w.rows).toEqual([]);
  });
});

describe('choice', () => {
  it('needs a question and two options, and keeps five at most', () => {
    expect(normalizeWidget({ type: 'choice', question: 'Q', options: ['one'] }, 'r', 0).type).toBe('unknown');
    const w = normalizeWidget({ type: 'choice', question: 'Q', options: ['1', '2', '3', '4', '5', '6', '2'] }, 'r', 0) as unknown as { options: string[] };
    expect(w.options).toEqual(['1', '2', '3', '4', '5']);
  });

  it('shows the latest pick for this question, and asks for attention until there is one', async () => {
    const def = { type: 'choice', id: 'sunday', question: 'Where on Sunday?', options: ['Lake', 'Market'], results: '/results/c.csv' };
    const source = withLevel([def]);
    let w = (await loadWorld(source)).rooms[0]!.widgets[0]!;
    expect(attentionOf(w)).toBe('Not answered yet');
    await write(source, '/results/c.csv', [row('2026-12-10T08:00:00Z', 'Where on Sunday?', 'Lake', 'r/sunday'), row('2026-12-10T09:00:00Z', 'Where on Sunday?', 'Market', 'r/sunday'), row('2026-12-10T10:00:00Z', 'An older question', 'Lake', 'r/sunday')]);
    w = (await loadWorld(source)).rooms[0]!.widgets[0]!;
    expect(attentionOf(w)).toBeNull();
    expect(pickOf(w as never, (w as unknown as { rows: ResultRow[] }).rows)).toEqual({ option: 'Market', date: '2026-12-10T09:00:00Z' });
  });

  it('stops asking for attention once this visit has picked, before the file is read again', async () => {
    const source = withLevel([{ type: 'choice', id: 'sunday', question: 'Where on Sunday?', options: ['Lake', 'Market'], results: '/results/c.csv' }]);
    const w = (await loadWorld(source)).rooms[0]!.widgets[0]!;
    expect(attentionOf(w)).toBe('Not answered yet');
    expect(attentionOf(w, [])).toBe('Not answered yet');
    // A pick for an older wording of the question doesn't answer this one.
    expect(attentionOf(w, [row('2026-12-10T08:00:00Z', 'Where on Saturday?', 'Lake', 'r/sunday')])).toBe('Not answered yet');
    expect(attentionOf(w, [row('2026-12-10T08:00:00Z', 'Where on Sunday?', 'Lake', 'r/sunday')])).toBeNull();
  });

  it('never asks for attention without a results file, which could never be answered', () => {
    expect(attentionOf(normalizeWidget({ type: 'choice', question: 'Q', options: ['a', 'b'] }, 'r', 0))).toBeNull();
  });
});

describe('journal', () => {
  it('writes what was typed as one safe field, quotes, commas and line breaks included', async () => {
    const source = demo();
    const typed = cleanEntry('  Said "non", then, after a pause,\r\nlaughed.\n\n ');
    expect(typed).toBe('Said "non", then, after a pause,\nlaughed.');
    const r = row('2026-12-10T21:00:00.000Z', 'One good thing?', typed, 'hall/0-journal');
    await write(source, '/results/j.csv', [r, row('2026-12-10T21:01:00.000Z', 'One good thing?', 'plain', 'hall/0-journal')]);
    const text = (await readText(source, '/results/j.csv'))!;
    expect(text).toBe('date,widget,item,result\n2026-12-10T21:00:00.000Z,hall/0-journal,One good thing?,"Said ""non"", then, after a pause,\nlaughed."\n2026-12-10T21:01:00.000Z,hall/0-journal,One good thing?,plain\n');
    expect(parseResults(text)[0]).toEqual(r);
  });

  it('reads the last entries back, newest first, as many as it shows', async () => {
    const source = withLevel([{ type: 'journal', id: 'book', prompt: 'Today?', show: 2, results: '/results/j.csv' }]);
    await write(source, '/results/j.csv', ['one', 'two, with a comma', 'three\nlines'].map((t, i) => row(`2026-12-1${i}T20:00:00Z`, 'Today?', t, 'r/book')));
    const w = (await loadWorld(source)).rooms[0]!.widgets[0] as unknown as { rows: ResultRow[]; show: number };
    expect(w.show).toBe(2);
    expect(lastEntries(w.rows, w.show).map((r) => r.result)).toEqual(['three\nlines', 'two, with a comma']);
  });

  it('keeps an entry to its longest, and writes nothing for an empty one', () => {
    expect(cleanEntry('   \n ')).toBe('');
    expect(cleanEntry('x'.repeat(5000)).length).toBe(2000);
  });
});

describe('timer', () => {
  it('needs minutes from 1 to 240', () => {
    expect(normalizeWidget({ type: 'timer', label: 'Piano' }, 'r', 0).type).toBe('unknown');
    expect(normalizeWidget({ type: 'timer', minutes: 0 }, 'r', 0).type).toBe('unknown');
    expect(normalizeWidget({ type: 'timer', label: 'Piano', minutes: 20 }, 'r', 0)).toMatchObject({ type: 'timer', label: 'Piano', minutes: 20 });
  });

  it('adds up today’s sessions from the lines it wrote', async () => {
    const source = withLevel([{ type: 'timer', id: 'piano', label: 'Piano', minutes: 20, results: '/results/t.csv' }]);
    const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
    await write(source, '/results/t.csv', [row(at(9, 9), 'finished', '20', 'r/piano'), row(at(10, 9), 'finished', '20', 'r/piano'), row(at(10, 11), 'stopped', '7', 'r/piano')]);
    const w = (await loadWorld(source)).rooms[0]!.widgets[0] as unknown as { rows: ResultRow[] };
    const t = today(w.rows, new Date(2026, 11, 10, 12));
    expect(t.minutes).toBe(27);
    expect(t.sessions.map((s) => [s.minutes, s.finished])).toEqual([[20, true], [7, false]]);
  });

  it('shows the time left as minutes and seconds', () => {
    expect(clock(20 * 60_000)).toBe('20:00');
    expect(clock(61_001)).toBe('1:02');
    expect(clock(0)).toBe('0:00');
    expect(clock(90 * 60_000)).toBe('1:30:00');
  });
});

describe('a long results file', () => {
  it('is followed to its end when the world loads, so the newest lines count', async () => {
    const lines = Array.from({ length: 5 }, (_, i) => `2026-12-10T0${i}:00:00Z,r/c,item${i},ticked`);
    const pages = [`${RESULTS_HEADER}\n${lines.slice(0, 2).join('\n')}\n`, `${lines.slice(2).join('\n')}\n`];
    const level = { name: 'T', hall: [], rooms: [{ id: 'r', name: 'R', widgets: [{ type: 'checklist', id: 'c', items: [{ id: 'item4', text: 'Four' }], results: '/r.csv' }] }] };
    const answer = (call: OpCall): OpResult => {
      const path = call.args?.path;
      if (path === '/game/world.json') return { ok: true, result: { content: JSON.stringify(level), more: null } };
      if (path === '/r.csv') {
        const second = call.args?.startLine === 4;
        return { ok: true, result: { content: pages[second ? 1 : 0], more: second ? null : { op: 'files.read', args: { path, startLine: 4 } } } };
      }
      return { ok: false, error: { kind: 'not_found', code: 'not_found', message: 'none' } };
    };
    const source: Source = {
      kind: 'demo',
      workspace: { id: 'w', name: 'W' },
      batch: async (ops) => ops.map(answer),
      mutate: async () => {
        throw new Error('no writes');
      },
      imageBlob: async () => new Blob(),
    };
    const w = (await loadWorld(source)).rooms[0]!.widgets[0] as unknown as { rows: ResultRow[] };
    expect(w.rows.map((r) => r.item)).toEqual(['item0', 'item1', 'item2', 'item3', 'item4']);
  });
});
