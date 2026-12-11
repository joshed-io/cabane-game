import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { readText } from '../source/api';
import { DemoSource, demoPath, type DemoData } from '../source/demo';
import { loadWorld } from '../world/load';
import { attentionOf } from '../world/schema';
import { tickedIds } from './checklist/fields';
import { pinDone, pinKey, type Pin } from './board/fields';
import { pickOf } from './choice/fields';
import { lastEntries } from './journal/fields';
import { todaysWords, weeksOf, shiftMonth } from './diary/fields';
import { heardKey } from './answerphone/fields';
import { addLine, addToPage, closeTask, lineEdit, pickLine, setTick } from './change';
import { csvRows, dayKey, fillDay, mdItems, monthCalls, monthDays, pagePath, parseLines, plain, readFrom, stampedLine, ticksCalls, ticksOf, type From } from './from';
import { num, type ResultRow } from './kit';
import { forgetVisit, remember, settle, visitRows } from './visit';

// The contract between a widget and the workspace: `from` says where a shape
// is found, and a change is written back to exactly that place.

const data = () => JSON.parse(readFileSync('public/demo/workspace.json', 'utf8')) as DemoData;

/** The demo workspace with some files of its own, and a level of one room holding `widgets`. */
function world(widgets: unknown[], files: Record<string, unknown> = {}, hall: unknown[] = []): DemoSource {
  const d = data();
  Object.assign(d.files, files, { '/game/world.json': JSON.stringify({ name: 'T', hall, rooms: [{ id: 'r', name: 'R', widgets }] }) });
  return new DemoSource(d);
}
const first = async (source: DemoSource) => (await loadWorld(source)).rooms[0]!.widgets[0]! as any;
const LIST = '# Jobs\n\nBefore the rain.\n\n## Roof\n\n- [x] Order the felt\n- [ ] Strip the old felt\n- [ ] Lay the **new** felt\n\n## Door\n\n- [ ] Oil the hinges\n* [ ] Strip the old felt\n\n```\n- [ ] not a line, this is code\n```\n';

beforeEach(() => forgetVisit());

describe('from', () => {
  it('reads each way a level can say where', () => {
    expect(readFrom({ file: '/a/list.md' })).toEqual({ kind: 'file', file: '/a/list.md' });
    expect(readFrom('/a/list.md')).toEqual({ kind: 'file', file: '/a/list.md' });
    expect(readFrom({ file: '/a/list.md', section: ' Roof ', item: 'Felt' })).toEqual({ kind: 'file', file: '/a/list.md', section: 'Roof', item: 'Felt' });
    expect(readFrom({ file: '/a/t.csv', columns: { value: 'kg', bad: 3 } })).toEqual({ kind: 'csv', file: '/a/t.csv', columns: { value: 'kg' } });
    expect(readFrom({ folder: '/notes/', pattern: '{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md' })).toEqual({ kind: 'folder', folder: '/notes', pattern: '{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md' });
    expect(readFrom({ folder: '/notes' })).toEqual({ kind: 'folder', folder: '/notes', pattern: '{yyyy}-{mm}-{dd}.md' });
    expect(readFrom({ tasks: { board: 'AD', tag: 'this-week' } })).toEqual({ kind: 'tasks', board: 'AD', tag: 'this-week' });
    expect(readFrom({ tasks: 'AD' })).toEqual({ kind: 'tasks', board: 'AD' });
    expect(readFrom({ task: 'AD91' })).toEqual({ kind: 'task', task: 'AD91' });
    for (const bad of [undefined, null, 3, {}, { file: 'no-slash.md' }, { tasks: {} }, []]) expect(readFrom(bad)).toBeUndefined();
  });

  it('reads the list lines of a Markdown text, by section, skipping code and the properties block', () => {
    const all = mdItems(`---\nkind: list\n---\n${LIST}`)!;
    expect(all.map((i) => [i.id, i.box, i.done])).toEqual([
      ['Order the felt', true, true],
      ['Strip the old felt', true, false],
      ['Lay the new felt', true, false],
      ['Oil the hinges', true, false],
      ['Strip the old felt (2)', true, false],
    ]);
    expect(mdItems(LIST, 'door')!.map((i) => i.id)).toEqual(['Oil the hinges', 'Strip the old felt']);
    expect(mdItems(LIST, 'Jobs')!).toHaveLength(5);
    expect(mdItems(LIST, 'Windows')).toBeNull();
    expect(mdItems('- plain\n- [ ] boxed\n1. numbered')!.map((i) => i.box)).toEqual([false, true, false]);
    expect(plain('Read [the **plan**](/plan.md) and `go`')).toBe('Read the plan and go');
  });

  it('names one line for a find-and-replace, even when two lines say the same', () => {
    const text = 'a\n- [ ] Water\n- [ ] Water the plants\nb\n- [ ] Water\n';
    expect(lineEdit(text, 2, '- [x] Water the plants')).toEqual({ find: '- [ ] Water the plants', replace: '- [x] Water the plants' });
    const second = lineEdit(text, 4, '- [x] Water');
    expect(text.split(second.find)).toHaveLength(2);
    expect(text.replace(second.find, second.replace)).toBe('a\n- [ ] Water\n- [ ] Water the plants\nb\n- [x] Water\n');
    const firstOne = lineEdit(text, 1, '- [x] Water');
    expect(text.replace(firstOne.find, firstOne.replace)).toBe('a\n- [x] Water\n- [ ] Water the plants\nb\n- [ ] Water\n');
    expect(lineEdit('x\nx\nx', 1, 'y')).toEqual({ find: 'x\nx\nx', replace: 'x\ny\nx' });
  });

  it('reads a number written as text, as a table holds it', () => {
    expect([num('12'), num(' 3.5 '), num('-2'), num('1e3'), num(''), num('12 kg'), num(7)]).toEqual([12, 3.5, -2, undefined, undefined, undefined, 7]);
  });
});

describe('a checklist pointed at a file', () => {
  const widget = { type: 'checklist', id: 'jobs', title: 'Jobs', from: { file: '/lists/jobs.md' } };

  it('takes its items and ticks from the file, and watches it', async () => {
    const source = world([widget], { '/lists/jobs.md': LIST });
    const loaded = await loadWorld(source);
    const w = loaded.rooms[0]!.widgets[0] as any;
    expect(w.type).toBe('checklist');
    expect(w.items.map((i: any) => [i.id, i.done])).toEqual([['Order the felt', true], ['Strip the old felt', false], ['Lay the new felt', false], ['Oil the hinges', false], ['Strip the old felt (2)', false]]);
    expect([...tickedIds(w, [])]).toEqual(['Order the felt']);
    expect(loaded.sources).toContain('/lists/jobs.md');
    expect(loaded.warnings).toEqual([]);
  });

  it('writes a tick into the file itself, on the right line, and unticks it', async () => {
    const source = world([widget], { '/lists/jobs.md': LIST });
    const from = readFrom(widget.from)!;
    await setTick(source, from, 'Strip the old felt (2)', true);
    await setTick(source, from, 'Lay the new felt', true);
    await setTick(source, from, 'Order the felt', false);
    expect(await readText(source, '/lists/jobs.md')).toBe(LIST.replace('- [x] Order', '- [ ] Order').replace('- [ ] Lay', '- [x] Lay').replace('* [ ] Strip', '* [x] Strip'));
    expect([...tickedIds(await first(source), [])].sort()).toEqual(['Lay the new felt', 'Strip the old felt (2)']);
    // Ticking what is already ticked writes nothing and is no error.
    await setTick(source, from, 'Lay the new felt', true);
    await expect(setTick(source, from, 'No such line', true)).rejects.toThrow(/no longer has a line/);
  });

  it('keeps to one section when the level names one', async () => {
    const source = world([{ ...widget, from: { file: '/lists/jobs.md', section: 'Door' } }], { '/lists/jobs.md': LIST });
    expect((await first(source)).items.map((i: any) => i.id)).toEqual(['Oil the hinges', 'Strip the old felt']);
    await setTick(source, { kind: 'file', file: '/lists/jobs.md', section: 'Door' }, 'Strip the old felt', true);
    expect(await readText(source, '/lists/jobs.md')).toBe(LIST.replace('* [ ] Strip', '* [x] Strip'));
  });

  it('shows what this visit ticked at once, and lets go of it once the file has been read again', async () => {
    const w = await first(world([widget], { '/lists/jobs.md': LIST }));
    const at = Date.now();
    remember('k', { date: new Date(at).toISOString(), widget: w.id, item: 'Oil the hinges', result: 'ticked', change: true });
    remember('k', { date: new Date(at).toISOString(), widget: w.id, item: 'logged', result: 'x' });
    expect([...tickedIds(w, visitRows('k'))].sort()).toEqual(['Oil the hinges', 'Order the felt']);
    // A read that began just after the change may not hold it yet: it is kept.
    settle(at + 1000);
    expect(visitRows('k')).toHaveLength(2);
    // One that began well after does: the change goes, the logged line stays.
    settle(at + 60_000);
    expect(visitRows('k').map((r) => r.item)).toEqual(['logged']);
  });

  it('says why when the file or its lines are missing, and stays a checklist', async () => {
    const none = await loadWorld(world([widget]));
    expect((none.rooms[0]!.widgets[0] as any).type).toBe('checklist');
    expect(none.warnings.join(' ')).toMatch(/nothing at \/lists\/jobs\.md/);
    const empty = await loadWorld(world([widget], { '/lists/jobs.md': '# Jobs\n\nNone yet.' }));
    expect(empty.warnings.join(' ')).toMatch(/no `- \[ \]` lines/);
    expect((await first(world([{ type: 'checklist', from: { folder: '/x' } }]))).type).toBe('unknown');
  });

  it('still reads a level that writes its items and logs its ticks', async () => {
    const w = await first(world([{ type: 'checklist', id: 'old', items: ['a', 'b'], results: '/r.csv' }], { '/r.csv': 'date,widget,item,result\n2026-12-10T08:00:00Z,r/old,a,ticked\n' }));
    expect(w.from).toBeUndefined();
    expect([...tickedIds(w, w.rows)]).toEqual(['a']);
  });
});

describe('tasks', () => {
  it('lists a board’s open tasks as items, and a tick closes the task', async () => {
    const source = world([{ type: 'checklist', id: 'week', from: { tasks: { board: 'SH', tag: 'this-week' } } }]);
    const w = await first(source);
    expect(w.items.map((i: any) => [i.id, i.text, i.done])).toEqual([['SH2', 'Buy brackets and oil', false], ['SH3', 'Put the shelf up in the hall', false]]);
    await setTick(source, w.from, 'SH2', true);
    expect((await first(source)).items.map((i: any) => i.id)).toEqual(['SH3']);
    // Closing a closed task is no error; opening one again is not done from the game.
    await closeTask(source, 'SH2');
    await expect(setTick(source, w.from, 'SH2', false)).rejects.toThrow(/opened again in Cabane/);
    await expect(closeTask(source, 'SH99')).rejects.toThrow();
  });

  it('reads one task for a pin: done when it is closed', async () => {
    const from: From = { kind: 'task', task: 'SH1' };
    const source = world([]);
    expect(ticksOf(from, await source.batch(ticksCalls(from))).items).toEqual([{ id: 'SH1', text: 'Collect the offcuts from the carpenter', done: true, file: '/tasks/SH1.md' }]);
  });
});

describe('a board whose todos point at the real thing', () => {
  const board = {
    type: 'board',
    id: 'b',
    title: 'Board',
    pins: [
      { kind: 'todo', text: 'Brackets', urgent: true, from: { task: 'SH2' } },
      { text: 'Hinges, this week', from: { file: '/lists/jobs.md', item: 'Oil the hinges' } },
      { kind: 'todo', text: 'Offcuts', from: { task: 'SH1' } },
      { kind: 'todo', text: 'Loose', done: true },
      { kind: 'todo', text: 'Gone', from: { task: 'SH99' } },
      'A note',
    ],
  };

  it('reads each tick from where it lives, and never from the level', async () => {
    const loaded = await loadWorld(world([board], { '/lists/jobs.md': LIST }));
    const w = loaded.rooms[0]!.widgets[0] as any;
    expect(w.pins.map((p: Pin) => [p.kind, p.done ?? null])).toEqual([['todo', false], ['todo', false], ['todo', true], ['todo', true], ['todo', false], ['note', null]]);
    expect(w.pins[4].problem).toBeTruthy();
    expect(loaded.warnings.join(' ')).toMatch(/Gone/);
    expect(loaded.sources).toContain('/lists/jobs.md');
    expect(attentionOf(w)).toBe('Brackets');
  });

  it('writes a tick to the task or the line, and the board follows at once', async () => {
    const source = world([board], { '/lists/jobs.md': LIST });
    const w = await first(source);
    const mine: ResultRow[] = [{ date: new Date().toISOString(), widget: w.id, item: pinKey(w.pins[0]), result: 'done' }];
    expect(pinDone(w.pins[0], mine)).toBe(true);
    expect(attentionOf(w, mine)).toBeNull();
    await setTick(source, w.pins[0].from, 'Brackets', true);
    await setTick(source, w.pins[1].from, 'Oil the hinges', true);
    const again = await first(source);
    expect(again.pins.slice(0, 2).map((p: Pin) => p.done)).toEqual([true, true]);
    expect(await readText(source, '/lists/jobs.md')).toContain('- [x] Oil the hinges');
  });
});

describe('a choice among the lines of a file', () => {
  const choice = { type: 'choice', id: 'c', question: 'Where on Sunday?', from: { file: '/lists/sunday.md' } };

  it('takes its answers from the file, asks until one is ticked, and ticks exactly one', async () => {
    const source = world([choice]);
    let w = await first(source);
    expect(w.options).toEqual(['The lake', 'The market', 'Stay in']);
    expect(pickOf(w, [])).toBeNull();
    expect(attentionOf(w)).toBe('Not answered yet');
    await pickLine(source, w.from, 'The market');
    await pickLine(source, w.from, 'Stay in');
    expect(await readText(source, '/lists/sunday.md')).toBe('# Sunday\n\n- [ ] The lake\n- [ ] The market\n- [x] Stay in\n');
    w = await first(source);
    expect(pickOf(w, [])).toEqual({ option: 'Stay in', date: '' });
    expect(attentionOf(w)).toBeNull();
    // A pick made in this visit counts before the file is read again, and a pick taken back counts as none.
    expect(pickOf(w, [{ date: '2026-12-11T10:00:00Z', widget: w.id, item: w.question, result: 'The lake' }])?.option).toBe('The lake');
    expect(pickOf({ ...w, picked: undefined }, [{ date: '2026-12-11T10:00:00Z', widget: w.id, item: w.question, result: '' }])).toBeNull();
  });
});

describe('a journal that writes lines in a file', () => {
  it('stamps each line, keeps what is in the file, and reads the lines back', async () => {
    const source = world([{ type: 'journal', id: 'j', title: 'Good things', prompt: 'One good thing?', from: { file: '/journal/good.md' } }]);
    const from = readFrom({ file: '/journal/good.md' })!;
    const at = new Date(2026, 11, 11, 14, 2, 30).getTime();
    expect(stampedLine('one\ntwo', at)).toBe('- **2026-12-11 14:02** one\n  two');
    await addLine(source, from, 'The first, with a "quote", a comma', { title: 'Good things', at });
    await addLine(source, from, 'Two lines\nof it', { at: at + 60_000 });
    const text = (await readText(source, '/journal/good.md'))!;
    expect(text).toBe('# Good things\n\n- **2026-12-11 14:02** The first, with a "quote", a comma\n- **2026-12-11 14:03** Two lines\n  of it\n');
    expect(parseLines(`${text}\nSomething else written here by hand.\n`)).toEqual([
      { date: '2026-12-11T14:02', text: 'The first, with a "quote", a comma' },
      { date: '2026-12-11T14:03', text: 'Two lines\nof it' },
    ]);
    const loaded = await loadWorld(source);
    const w = loaded.rooms[0]!.widgets[0] as any;
    expect(lastEntries(w.rows, 5).map((r: ResultRow) => r.result)).toEqual(['Two lines\nof it', 'The first, with a "quote", a comma']);
    expect(w.rows[0].date).toBe(new Date(2026, 11, 11, 14, 2).toISOString());
    expect(loaded.sources).toContain('/journal/good.md');
  });

  it('holds nothing, and says nothing, before its file exists', async () => {
    const loaded = await loadWorld(world([{ type: 'journal', from: { file: '/journal/none.md' } }]));
    expect((loaded.rooms[0]!.widgets[0] as any).rows).toEqual([]);
    expect(loaded.warnings).toEqual([]);
  });
});

describe('a diary of dated pages', () => {
  const from = { kind: 'folder', folder: '/notes', pattern: '{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md' } as const;

  it('finds a day’s page by the workspace’s own pattern', () => {
    expect(pagePath(from, '2026-12-05')).toBe('/notes/2026/12/2026-12-05.md');
    expect(fillDay('{d}.{m}.{yy}', '2026-03-05')).toBe('5.3.26');
    expect(pagePath({ folder: '/', pattern: '{yyyy}-{mm}-{dd}.md' }, '2026-12-05')).toBe('/2026-12-05.md');
    expect(monthCalls(from, '2026-12')).toEqual([{ op: 'files.list', args: { path: '/notes/2026/12', maxBytes: 23552 } }]);
    expect(weeksOf('2026-12')[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weeksOf('2026-12')).toHaveLength(5);
    expect([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1)]).toEqual(['2027-01', '2025-12']);
  });

  it('marks the days of a month that have a page, creates a page, and only ever adds to one', async () => {
    const source = world([], { '/notes/2026/12/2026-12-03.md': 'Third.', '/notes/2026/12/2026-12-09.md': 'Ninth.', '/notes/2026/12/other.md': 'x' });
    expect([...monthDays(from, '2026-12', await source.batch(monthCalls(from, '2026-12')))]).toEqual(['2026-12-03', '2026-12-09']);
    expect([...monthDays(from, '2026-11', await source.batch(monthCalls(from, '2026-11')))]).toEqual([]);
    await addToPage(source, from, '2026-12-11', '  First words.  ', '# {yyyy}-{mm}-{dd}');
    expect(await readText(source, '/notes/2026/12/2026-12-11.md')).toBe('# 2026-12-11\n\nFirst words.\n');
    await addToPage(source, from, '2026-12-11', 'More, later.');
    expect(await readText(source, '/notes/2026/12/2026-12-11.md')).toBe('# 2026-12-11\n\nFirst words.\n\nMore, later.\n');
    await addToPage(source, from, '2026-12-09', 'Added to an old page.');
    expect(await readText(source, '/notes/2026/12/2026-12-09.md')).toBe('Ninth.\n\nAdded to an old page.\n');
    expect([...monthDays(from, '2026-12', await source.batch(monthCalls(from, '2026-12')))]).toEqual(['2026-12-03', '2026-12-09', '2026-12-11']);
  });

  it('shows today’s page on the open book, watches it, and needs a pattern with the day in it', async () => {
    const today = dayKey();
    const source = world([{ type: 'diary', id: 'd', from: { folder: '/daybook2' } }], { [`/daybook2/${today}.md`]: '---\nkind: note\n---\nWords of today.' });
    const loaded = await loadWorld(source);
    const w = loaded.rooms[0]!.widgets[0] as any;
    expect(w.type).toBe('diary');
    expect(w.today).toEqual({ day: today, text: '---\nkind: note\n---\nWords of today.' });
    expect(todaysWords(w, [{ date: 'x', widget: w.id, item: today, result: 'And more.' }], today)).toBe('Words of today.\n\nAnd more.');
    expect(loaded.sources).toContain(`/daybook2/${today}.md`);
    expect((await first(world([{ type: 'diary', from: { folder: '/n', pattern: '{yyyy}-{mm}.md' } }]))).type).toBe('unknown');
    expect((await first(world([{ type: 'diary', from: { file: '/n.md' } }]))).type).toBe('unknown');
    expect((await first(world([{ type: 'diary', from: { folder: '/empty' } }]))).today.text).toBeNull();
  });

  it('gives the demo pages near today', () => {
    const now = new Date(2026, 11, 11);
    expect(demoPath('/daybook/{day}.md', now)).toBe('/daybook/2026-12-11.md');
    expect(demoPath('/daybook/{day-11}.md', now)).toBe('/daybook/2026-11-30.md');
  });
});

describe('a list field read from the workspace', () => {
  it('reads a table, a Markdown list, a folder and a board into any widget’s list', async () => {
    const source = world(
      [
        { type: 'chart', id: 'pages', title: 'Pages', points: { from: { file: '/lists/pages-read.csv', columns: { label: 'day', value: 'pages' } } } },
        { type: 'list', id: 'jobs', title: 'Jobs', items: { from: { file: '/lists/jobs.md', section: 'Roof' } } },
        { type: 'tray', id: 'tray', items: { from: { tasks: { board: 'SH' } }, limit: 2 } },
        { type: 'documents', id: 'docs', files: { from: { folder: '/papers' } } },
        { type: 'flashcards', id: 'cards', cards: { from: { file: '/cards.csv' } } },
        { type: 'list', id: 'none', items: { from: { file: '/nowhere.md' } } },
      ],
      { '/lists/jobs.md': LIST, '/cards.csv': 'front,back,hint\nla cabane,the cabin,\n"oui, mais","yes, but",said slowly\n' },
    );
    const loaded = await loadWorld(source);
    const [chart, list, tray, docs, cards, none] = loaded.rooms[0]!.widgets as any[];
    expect(chart.values).toEqual([12, 30, 22, 41, 35]);
    expect(chart.labels).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(list.items).toEqual([{ text: 'Order the felt', detail: undefined, done: true }, { text: 'Strip the old felt', detail: undefined, done: false }, { text: 'Lay the new felt', detail: undefined, done: false }]);
    expect(tray.items.map((i: any) => [i.id, i.title])).toEqual([['SH2', 'Buy brackets and oil'], ['SH3', 'Put the shelf up in the hall']]);
    expect(docs.type).toBe('documents');
    expect(cards.cards).toEqual([{ front: 'la cabane', back: 'the cabin', image: undefined, hint: undefined }, { front: 'oui, mais', back: 'yes, but', image: undefined, hint: 'said slowly' }]);
    expect(none.items).toEqual([]);
    expect(loaded.warnings).toEqual(['"none": There is nothing at /nowhere.md.']);
    // A file a list is read from is watched like the level itself.
    for (const p of ['/lists/pages-read.csv', '/lists/jobs.md', '/cards.csv']) expect(loaded.sources).toContain(p);
    expect(csvRows('a,b\n1,"x, y"\n', { c: 'b' })).toEqual([{ a: '1', b: 'x, y', c: 'x, y' }]);
  });
});

describe('what the game remembers', () => {
  it('counts a conversation as heard from the game’s own memory, and writes nothing in the workspace', async () => {
    const phone = { type: 'answerphone', id: 'p', conversations: [{ id: 'conv-study-1' }, { id: 'conv-reading-1' }] };
    const source = world([phone]);
    expect((await first(source)).count).toBe(2);
    await source.keep(heardKey('conv-study-1'), new Date().toISOString());
    const w = await first(source);
    expect(w.count).toBe(1);
    expect(w.conversations.map((c: any) => c.fresh)).toEqual([false, true]);
    await source.keep(heardKey('conv-study-1'), null);
    expect((await first(source)).count).toBe(2);
  });

  it('still counts a `heard` line an earlier game wrote', async () => {
    const phone = { type: 'answerphone', id: 'p', results: '/heard.csv', conversations: [{ id: 'conv-study-1' }] };
    const source = world([phone], { '/heard.csv': `date,widget,item,result\n${new Date().toISOString()},r/p,conv-study-1,heard\n` });
    expect((await first(source)).count).toBe(0);
  });
});
