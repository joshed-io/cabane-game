import { describe, expect, it } from 'vitest';
import { RESULTS_HEADER, csvField, dayOf, parseCsv, parseResults, resultLine, resultsCall, resultsOf, type ResultRow } from './kit';
import type { OpResult } from '../source/types';

describe('results read back', () => {
  it('writes any text as one field and reads it back the same', () => {
    const awkward = ['plain', 'a, b', 'she said "hello"', 'two\nlines', 'cr\r\nlf', '"', ',', '', ' spaced '];
    for (const text of awkward) {
      const row: ResultRow = { date: '2026-12-10T20:00:00.000Z', widget: 'study/0-journal', item: 'Today', result: text };
      expect(parseResults(`${RESULTS_HEADER}\n${resultLine(row)}\n`), JSON.stringify(text)).toEqual([row]);
    }
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "x"')).toBe('"say ""x"""');
  });

  it('reads a file of several lines, quoted or not, with or without a header or a last line break', () => {
    const text = 'date,widget,item,result\n2026-12-10T08:00:00Z,a,one,ticked\r\n2026-12-10T09:00:00Z,a,"two, three","multi\nline ""quoted"""\n2026-12-10T10:00:00Z,b,x,y';
    expect(parseResults(text)).toEqual([
      { date: '2026-12-10T08:00:00Z', widget: 'a', item: 'one', result: 'ticked' },
      { date: '2026-12-10T09:00:00Z', widget: 'a', item: 'two, three', result: 'multi\nline "quoted"' },
      { date: '2026-12-10T10:00:00Z', widget: 'b', item: 'x', result: 'y' },
    ]);
    expect(parseCsv('a,,c\n\n')).toEqual([['a', '', 'c']]);
    expect(parseResults('')).toEqual([]);
    expect(parseResults(null)).toEqual([]);
    // A line someone wrote by hand with too few fields is skipped, not an error.
    expect(parseResults('date,widget,item,result\nnonsense\n')).toEqual([]);
  });

  it('keeps only the widget’s own rows, and treats a missing file as none', () => {
    const ok: OpResult = { ok: true, result: { content: 'date,widget,item,result\nt,a,i,r\nt,b,i,r\n' } };
    expect(resultsOf(ok, 'a')).toEqual([{ date: 't', widget: 'a', item: 'i', result: 'r' }]);
    expect(resultsOf({ ok: false, error: { kind: 'not_found', code: 'not_found', message: '' } }, 'a')).toEqual([]);
    expect(resultsCall('/r.csv')).toEqual({ op: 'files.read', args: { path: '/r.csv', maxBytes: 23 * 1024 } });
  });

  it('gives the day on this device’s calendar', () => {
    const d = new Date(2026, 11, 10, 23, 30);
    expect(dayOf(d.toISOString())).toBe('2026-12-10');
  });
});
