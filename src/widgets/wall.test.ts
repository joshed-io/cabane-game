import { describe, expect, it } from 'vitest';
import { attentionOf, normalizeWidget } from '../world/schema';
import { daysBetween, isoDay, nextAnnual, readDate, today } from './dates';
import { markedDays } from './month/fields';
import { dated } from './timeline/fields';

// The wall widgets that read dates (clock, month, timeline) and the ones with
// figures (scoreboard, progress, poster). Dates are the player's own clock, so
// every test here is written relative to today.

const inDays = (n: number): string => {
  const t = today();
  return isoDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n));
};
const w = (o: Record<string, unknown>) => normalizeWidget(o, 'r', 0) as never as Record<string, unknown> & { type: string };

describe('dates on the player’s clock', () => {
  it('reads a day, a month or a year as a local midnight, and refuses the rest', () => {
    expect(readDate('2027-03-12')).toMatchObject({ precision: 'day' });
    expect(readDate('2027-03-12')!.date.getDate()).toBe(12);
    expect(readDate('2027-03')).toMatchObject({ precision: 'month' });
    expect(readDate(2027)).toMatchObject({ precision: 'year' });
    expect(readDate('2027-02-31')).toBeNull();
    expect(readDate('soon')).toBeNull();
    expect(daysBetween(today(), readDate(inDays(10))!.date)).toBe(10);
  });

  it('counts a yearly day to its next coming, today included', () => {
    const t = today();
    const md = `${t.getMonth() + 1}-${t.getDate()}`;
    expect(daysBetween(t, nextAnnual(md)!)).toBe(0);
    expect(nextAnnual('02-29')!.getDate()).toBe(29);
  });
});

describe('clock', () => {
  it('needs attention by itself from two days before, and not once it has passed', () => {
    expect(attentionOf(w({ type: 'clock', until: inDays(0) }) as never)).toBe('Today');
    expect(attentionOf(w({ type: 'clock', until: inDays(2) }) as never)).toBe('2 days left');
    expect(attentionOf(w({ type: 'clock', until: inDays(3) }) as never)).toBeNull();
    expect(attentionOf(w({ type: 'clock', until: inDays(-1) }) as never)).toBeNull();
  });

  it('takes another number of days, or none, from `warn` or `"attention": false`', () => {
    expect(attentionOf(w({ type: 'clock', until: inDays(6), warn: 7 }) as never)).toBe('6 days left');
    expect(attentionOf(w({ type: 'clock', until: inDays(1), warn: false }) as never)).toBeNull();
    expect(attentionOf(w({ type: 'clock', until: inDays(1), attention: false }) as never)).toBeNull();
    expect(attentionOf(w({ type: 'clock', until: inDays(30), attention: 'Book it' }) as never)).toBe('Book it');
  });

  it('becomes a crate that says why when `until` is no date', () => {
    expect(w({ type: 'clock', until: 'someday' })).toMatchObject({ type: 'unknown' });
  });
});

describe('month', () => {
  it('reads a day’s number as that day of the month shown, and leaves out other months', () => {
    const m = w({ type: 'month', month: '2027-02', days: [{ date: 30 }, { date: 14, text: 'Valentine' }, { date: '2027-02-03', colour: 'blue' }, { date: '2027-03-01' }, 5] });
    expect(markedDays(m as never).map((d) => d.day)).toEqual([3, 5, 14]);
    expect(markedDays(m as never)[0]!.colour).toBe('#5f8fc8');
  });
});

describe('timeline, scoreboard, progress, poster', () => {
  it('orders a timeline’s events by date, whatever the level’s order', () => {
    const t = w({ type: 'timeline', events: [{ date: '2030', text: 'c' }, { date: '2026-05-02', text: 'a' }, { date: 'never', text: 'x' }, { date: '2027-01', text: 'b' }] });
    expect(dated(t as never).map((e) => e.text)).toEqual(['a', 'b', 'c']);
  });

  it('reads a scoreboard’s figures as written, numbers or not', () => {
    expect(w({ type: 'scoreboard', figures: [{ value: 3.14159, label: 'pi' }, { value: '3:42' }, { label: 'none' }] })).toMatchObject({ figures: [{ value: '3.14' }, { value: '3:42' }] });
  });

  it('refuses a progress bar with no goal, and a poster with no title', () => {
    expect(w({ type: 'progress', value: 3 })).toMatchObject({ type: 'unknown' });
    expect(w({ type: 'progress', value: 3, goal: 5 })).toMatchObject({ type: 'progress', value: 3, goal: 5 });
    expect(w({ type: 'poster', image: '/a.png' })).toMatchObject({ type: 'unknown' });
    expect(w({ type: 'poster', image: '/a.png', title: 'A' })).toMatchObject({ type: 'poster', words: 'under', label: 'A' });
  });
});
