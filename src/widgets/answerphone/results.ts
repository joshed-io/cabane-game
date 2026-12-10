import type { OpCall, OpResult } from '../../source/types';
import type { HydrateContext } from '../kit';

// Reading back a `results` CSV when the world loads: the lines `useResults`
// wrote, `date,widget,item,result`. The answerphone reads what was heard, the
// tray what was marked. Runs in Node too, so no React here.

export type ResultLine = { date: string; widget: string; item: string; result: string };

/** The largest slice a read returns: lines past it are not read when the world loads. */
const MAX = 23 * 1024;

export const resultsCall = (path: string): OpCall => ({ op: 'files.read', args: { path, maxBytes: MAX } });

/** CSV rows, with quoted fields (commas, quotes and line breaks inside them). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** The lines of a results file, oldest first. A missing file is no lines; one too long to read whole is said once. */
export function resultLines(r: OpResult | undefined, path: string, ctx: HydrateContext): ResultLine[] {
  if (!r || !r.ok) return [];
  const read = r.result as { content?: string | null; more?: unknown };
  if (read.more) ctx.warn(`${path} is longer than the game reads when it loads (23 KiB): lines past that are not counted. Give the widget a results file of its own, or move old lines out.`);
  return parseCsv(read.content ?? '')
    .filter((f) => f[0] !== 'date')
    .map(([date = '', widget = '', item = '', result = '']) => ({ date, widget, item, result }));
}
