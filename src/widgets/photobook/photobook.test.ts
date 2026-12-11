import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoSource, type DemoData } from '../../source/demo';
import type { OpCall, OpResult, Source } from '../../source/types';
import { buildLayout } from '../../world/layout';
import { loadWorld } from '../../world/load';
import { normalizeWidget } from '../../world/schema';
import type { FileRow } from '../kit';
import { listAll, readCaptions, type PhotobookBody } from './fields';

type Book = PhotobookBody & { id: string; type: string; label: string };

/** The demo workspace with `files` and `images` added, and a level of one room holding `widgets`. */
function withLevel(widgets: unknown[], files: Record<string, unknown> = {}, images: Record<string, string> = {}): DemoSource {
  const data = JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData;
  Object.assign(data.files, files, { '/game/world.json': JSON.stringify({ name: 'T', hall: [], rooms: [{ id: 'r', name: 'R', kind: 'gallery', widgets }] }) });
  Object.assign(data.images, images);
  return new DemoSource(data);
}

const booksOf = (world: Awaited<ReturnType<typeof loadWorld>>) => world.rooms[0]!.widgets.filter((w) => w.type === 'photobook') as unknown as Book[];

describe('photobook', () => {
  it('reads its fields, and refuses a book with neither a folder nor pages', () => {
    const w = normalizeWidget({ type: 'photobook', title: 'Summer', folder: '/p', colour: '#AABBCC', limit: 10.7, pages: ['/a.jpg', { text: 'Hello' }, { title: 'nothing' }, 4] }, 'r', 0) as unknown as Book;
    expect(w.type).toBe('photobook');
    expect(w.colour).toBe('#aabbcc');
    expect(w.limit).toBe(10);
    expect(w.pages).toEqual([{ image: '/a.jpg' }, { text: 'Hello', image: undefined, title: undefined, caption: undefined, date: undefined }]);
    expect(normalizeWidget({ type: 'photobook', title: 'Empty' }, 'r', 0).type).toBe('unknown');
  });

  it('puts three books listed one after another on one table, each with its own pages', async () => {
    const source = withLevel([
      { type: 'photobook', title: 'One', folder: '/pictures', limit: 3 },
      { type: 'photobook', title: 'Two', pages: [{ image: '/pictures/orchard.svg' }] },
      { type: 'photobook', title: 'Three', pages: [{ text: 'Only words' }, { text: 'More words' }] },
    ]);
    const world = await loadWorld(source);
    const books = booksOf(world);
    expect(books.map((b) => b.leaves?.length)).toEqual([3, 1, 2]);
    const layout = buildLayout(world);
    expect(layout.tables).toHaveLength(1);
    expect(layout.tables[0]!.places).toBe(3);
    const onTable = layout.placements.filter((p) => p.widget.type === 'photobook');
    expect(onTable.map((p) => p.mount)).toEqual(['table', 'table', 'table']);
    expect(new Set(onTable.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`)).size).toBe(3);
  });

  it('puts the written pages first, then the folder by name, with words from the captions file', async () => {
    const world = await loadWorld(withLevel([{ type: 'photobook', title: 'Orchard', folder: '/pictures', captions: '/pictures/captions.csv', pages: [{ text: 'Intro' }] }]));
    const [book] = booksOf(world);
    expect(book!.leaves![0]).toMatchObject({ text: 'Intro' });
    expect(book!.leaves!.slice(1).map((l) => l.image)).toEqual([...book!.leaves!.slice(1).map((l) => l.image!)].sort());
    expect(book!.leaves!.find((l) => l.image === '/pictures/lake-at-dawn.svg')).toMatchObject({ title: 'The lake at dawn', caption: 'First light, before anyone was up.', date: '2026-04-12' });
    expect(book!.leaves!.find((l) => l.image === '/pictures/low-tide.svg')).toMatchObject({ title: 'low tide' });
    expect(book!.problems).toEqual([]);
    expect(world.warnings).toEqual([]);
  });

  it('says plainly when the folder is missing or empty, or the captions name a missing photo, and still loads', async () => {
    const source = withLevel(
      [
        { type: 'photobook', title: 'Gone', folder: '/nowhere' },
        { type: 'photobook', title: 'Bare', folder: '/papers' },
        { type: 'photobook', title: 'Stray', folder: '/pictures', captions: '/stray.csv' },
        { type: 'photobook', title: 'No words', folder: '/pictures', captions: '/missing.csv' },
      ],
      { '/stray.csv': 'file,title,caption,date\norchard.svg,Orchard,,\nnot-here.jpg,Ghost,,\n' },
    );
    // Cabane answers a folder that isn't there with not_found; the demo lists it as empty.
    const real = source.batch.bind(source);
    source.batch = async (ops) => (await real(ops)).map((r, i) => (ops[i]!.args?.path === '/nowhere' ? { ok: false, error: { kind: 'not_found', code: 'not_found', message: 'no folder' } } : r));
    const world = await loadWorld(source);
    const books = booksOf(world);
    expect(books).toHaveLength(4);
    expect(books[0]!.problems).toEqual(['There is no folder at /nowhere.']);
    expect(books[1]!.problems).toEqual(['/papers holds no images yet.']);
    expect(books[2]!.problems).toEqual(['/stray.csv has words for a photo that isn’t in the folder: not-here.jpg.']);
    expect(books[2]!.leaves!.length).toBe(8);
    expect(books[3]!.problems).toEqual(['There is no captions file at /missing.csv.']);
    expect(world.warnings.filter((w) => w.startsWith('The photobook'))).toHaveLength(4);
  });

  it('reads a captions file with or without its header, quoted commas included', () => {
    expect(readCaptions('﻿file,title,caption,date\n/p/a.jpg,A,"One, two",2024-01-01\n')).toEqual({ 'a.jpg': { title: 'A', caption: 'One, two', date: '2024-01-01' } });
    expect(readCaptions('caption,file\nHi,b.jpg\n')).toEqual({ 'b.jpg': { title: undefined, caption: 'Hi', date: undefined } });
    expect(readCaptions('c.jpg,C\n')).toEqual({ 'c.jpg': { title: 'C', caption: undefined, date: undefined } });
  });

  it('lists a folder of 200 photos that one listing cuts short, in a few requests', async () => {
    const day = Date.parse('2026-06-01T10:00:00Z');
    const all: FileRow[] = Array.from({ length: 200 }, (_, i) => ({ name: `p${String(i).padStart(3, '0')}.jpg`, path: `/photos/p${String(i).padStart(3, '0')}.jpg`, mime: 'image/jpeg', size: 1, updatedAt: new Date(day + i * 7_000).toISOString() }));
    let batches = 0;
    let reads = 0;
    // A stand-in Cabane whose listing holds at most 120 files, by name, as the real one cuts at its byte budget.
    const source: Pick<Source, 'batch'> = {
      async batch(ops: OpCall[]): Promise<OpResult[]> {
        batches++;
        return ops.map(({ args = {} }) => {
          reads++;
          const after = args.updatedAfter ? Date.parse(String(args.updatedAfter)) : -Infinity;
          const before = args.updatedBefore ? Date.parse(String(args.updatedBefore)) : Infinity;
          const hit = all.filter((f) => Date.parse(f.updatedAt) >= after && Date.parse(f.updatedAt) <= before);
          return { ok: true, result: { path: '/photos', folders: [], files: hit.slice(0, 120), ...(hit.length > 120 ? { truncated: true } : {}) } };
        });
      },
    };
    const { files, complete, requests } = await listAll(source, '/photos', Date.parse('2026-12-11T12:00:00Z'));
    expect(complete).toBe(true);
    expect(files.map((f) => f.name).sort()).toEqual(all.map((f) => f.name));
    expect(requests).toBe(batches);
    expect(requests).toBeLessThanOrEqual(10);
    console.log(`200 photos listed in ${requests} requests (${reads} reads)`);
  });

  it('marks a book whose folder one listing cut short, so the panel lists the rest', async () => {
    const images = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`/many/p${i}.svg`, '/demo/images/orchard.svg']));
    const source = withLevel([{ type: 'photobook', title: 'Many', folder: '/many' }], {}, images);
    const real = source.batch.bind(source);
    source.batch = async (ops) => (await real(ops)).map((r, i) => (ops[i]!.op === 'files.list' && r.ok ? { ok: true, result: { ...(r.result as object), truncated: true } } : r));
    const [book] = booksOf(await loadWorld(source));
    expect(book!.partial).toBe(true);
    expect(book!.leaves).toHaveLength(5);
  });
});
