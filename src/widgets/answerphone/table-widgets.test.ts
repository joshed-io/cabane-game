import { describe, expect, it } from 'vitest';
import type { OpResult } from '../../source/types';
import { attentionOf, normalizeWidget } from '../../world/schema';
import { defOf } from '../registry';
import { heardThisVisit } from './fields';
import { waitingAfter } from '../tray/fields';
import { chapters } from '../book/fields';
import { daysTo, upcoming } from '../calendar/fields';

// The six widgets that sit on a table (batch C1): what counts as new, what is
// still waiting, where chapters fall, which date is next.

const ok = (result: unknown): OpResult => ({ ok: true, result });
const ctx = { warn: () => {} };
const last = (createdAt: string, author = 'sage') => ok({ messages: [{ createdAt, author, body: 'Hello **there**' }] });
const csv = (...lines: string[]) => ok({ content: ['date,widget,item,result', ...lines].join('\n'), more: null });

describe('answerphone', () => {
  const def = defOf('answerphone')!;
  const w = (extra: object = {}) => normalizeWidget({ type: 'answerphone', conversations: ['a', { id: 'b', title: 'B' }, 'c'], results: '/r.csv', ...extra }, 'r', 0) as any;

  it('counts a conversation as new until a heard line is later than its last message', () => {
    const [out] = def.hydrate!.apply(w(), [last('2026-12-10T10:00:00Z'), last('2026-12-10T10:00:00Z'), ok({ messages: [] }), csv('2026-12-10T11:00:00Z,x,a,heard')], ctx) as any[];
    expect(out.conversations.map((c: any) => c.fresh)).toEqual([false, true, false]);
    expect(out.count).toBe(1);
    expect(def.attention!(out)).toBe('1 new');
    expect(out.conversations[1]).toMatchObject({ title: 'B', preview: 'Hello there', by: 'sage' });
  });

  it('counts from `since` when nothing was heard, and never counts the last word of `me`', () => {
    const [out] = def.hydrate!.apply(w({ since: '2026-12-05', me: '@Sage' }), [last('2026-12-01T10:00:00Z', 'alex'), last('2026-12-09T10:00:00Z', 'alex'), last('2026-12-09T10:00:00Z')], ctx) as any[];
    expect(out.conversations.map((c: any) => c.fresh)).toEqual([false, true, false]);
  });

  it('asks for one message per conversation and the results file', () => {
    expect(def.hydrate!.calls(w()).map((c) => c.op)).toEqual(['conversations.listMessages', 'conversations.listMessages', 'conversations.listMessages', 'files.read']);
  });

  it('takes a conversation heard in this visit out of the count, until a later message', () => {
    const [out] = def.hydrate!.apply(w(), [last('2026-12-10T10:00:00Z'), last('2026-12-10T10:00:00Z'), ok({ messages: [] }), csv()], ctx) as any[];
    expect(out.count).toBe(2);
    const row = (item: string, date: string) => ({ date, widget: out.id, item, result: 'heard' });
    const now = heardThisVisit(out, [row('a', '2026-12-10T12:00:00Z')]);
    expect(now.conversations.map((c) => c.fresh)).toEqual([false, true, false]);
    expect(now.count).toBe(1);
    // A line from before its last message doesn't count; the loaded count stands with no lines.
    expect(heardThisVisit(out, [row('b', '2026-12-10T09:00:00Z')]).count).toBe(2);
    expect(heardThisVisit(out, []).count).toBe(2);
  });

  it('stops asking for attention once this visit has heard every new conversation', () => {
    const [out] = def.hydrate!.apply(w(), [last('2026-12-10T10:00:00Z'), last('2026-12-10T10:00:00Z'), ok({ messages: [] }), csv()], ctx) as any[];
    const row = (item: string) => ({ date: '2026-12-10T12:00:00Z', widget: out.id, item, result: 'heard' });
    expect(attentionOf(out)).toBe('2 new');
    expect(attentionOf(out, [])).toBe('2 new');
    expect(attentionOf(out, [row('a')])).toBe('1 new');
    expect(attentionOf(out, [row('a'), row('b')])).toBeNull();
  });

  it('becomes a crate with no conversations', () => {
    expect(normalizeWidget({ type: 'answerphone', conversations: [] }, 'r', 0).type).toBe('unknown');
  });
});

describe('tray', () => {
  const def = defOf('tray')!;
  const w = normalizeWidget({ type: 'tray', results: '/r.csv', items: ['One', { title: 'Two', id: 'two' }, 'Three'] }, 'r', 0) as any;

  it('keeps what has no mark or was marked later, by the newest mark', () => {
    const [out] = def.hydrate!.apply(w, [csv('2026-12-01,x,One,yes', '2026-12-01,x,two,no', '2026-12-02,x,two,later')], ctx) as any[];
    expect(out.waiting).toEqual(['two', 'Three']);
    expect(def.attention!(out)).toBe('2 to decide');
    expect(def.attention!({ ...out, waiting: [] })).toBeNull();
  });

  it('takes a paper marked in this visit out of the count, and keeps one marked later', () => {
    const [out] = def.hydrate!.apply(w, [csv()], ctx) as any[];
    const row = (item: string, result: string, date = '2026-12-10T12:00:00Z') => ({ date, widget: out.id, item, result });
    expect(waitingAfter(out, []).map((p) => p.id)).toEqual(['One', 'two', 'Three']);
    expect(waitingAfter(out, [row('One', 'yes'), row('two', 'later')]).map((p) => p.id)).toEqual(['two', 'Three']);
    // The newest mark wins: no, then later, leaves it waiting.
    expect(waitingAfter(out, [row('Three', 'no', '2026-12-10T12:00:00Z'), row('Three', 'later', '2026-12-10T12:05:00Z')]).map((p) => p.id)).toEqual(['One', 'two', 'Three']);
  });

  it('stops asking for attention once this visit has marked every paper', () => {
    const [out] = def.hydrate!.apply(w, [csv('2026-12-01,x,One,yes')], ctx) as any[];
    const row = (item: string, result: string) => ({ date: '2026-12-10T12:00:00Z', widget: out.id, item, result });
    expect(attentionOf(out)).toBe('2 to decide');
    expect(attentionOf(out, [])).toBe('2 to decide');
    expect(attentionOf(out, [row('two', 'no'), row('Three', 'later')])).toBe('1 to decide');
    expect(attentionOf(out, [row('two', 'no'), row('Three', 'yes')])).toBeNull();
  });

  it('marks yes, no and later by default', () => {
    expect(w.marks).toEqual(['yes', 'no', 'later']);
  });
});

describe('book', () => {
  it('takes a lone # as the title and cuts at ##', () => {
    const b = chapters('# Title\n\nIntro\n\n## One\n\na\n\n### deep\n\n## Two\n\nb');
    expect(b.title).toBe('Title');
    expect(b.chapters.map((c) => c.title)).toEqual(['Before the first chapter', 'One', 'Two']);
    expect(b.chapters[1]!.text).toContain('### deep');
  });

  it('cuts at the shallowest heading, ignoring code, and keeps a file with none whole', () => {
    expect(chapters('# A\n```\n# not\n```\n# B').chapters.map((c) => c.title)).toEqual(['A', 'B']);
    expect(chapters('just words').chapters).toEqual([{ title: 'Opening', text: 'just words' }]);
  });
});

describe('calendar', () => {
  const now = new Date(2026, 11, 10, 15);
  const dates = [
    { date: '2026-12-20', text: 'later' },
    { date: '2026-12-11', text: 'tomorrow' },
    { date: '2026-12-01', text: 'gone' },
  ];

  it('orders the dates and finds the next one to come', () => {
    const { sorted, next } = upcoming(dates, now);
    expect(sorted.map((d) => d.text)).toEqual(['gone', 'tomorrow', 'later']);
    expect(next?.text).toBe('tomorrow');
    expect(daysTo('2026-12-10', now)).toBe(0);
    expect(daysTo('2026-12-01', now)).toBe(-9);
  });

  it('drops a date it cannot read', () => {
    const w = normalizeWidget({ type: 'calendar', dates: [{ date: 'soon', text: 'x' }, { date: '2027-01-01', text: 'y' }] }, 'r', 0) as any;
    expect(w.dates).toHaveLength(1);
  });
});

describe('jar', () => {
  it('fills towards 30 by default', () => {
    expect(normalizeWidget({ type: 'jar', value: 4 }, 'r', 0)).toMatchObject({ value: 4, max: 30 });
  });
});
