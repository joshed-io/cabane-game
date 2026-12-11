import { dayKey, fromLabel, pagePath, pageText, readFrom, type From } from '../from';
import { defineWidget, hex, str, unwrap, type ResultRow } from '../kit';

export type DiaryFrom = Extract<From, { kind: 'folder' }>;

export type DiaryBody = {
  /** On the cover and the panel. */
  title?: string;
  colour?: string;
  /** The folder of dated pages, and how a day's page is named in it. */
  from: DiaryFrom;
  /** Above the box on today's page. */
  prompt?: string;
  /** What a new page starts with, with the day put in: `# {yyyy}-{mm}-{dd}`. */
  starts?: string;
  /** False when the book is only read. */
  write: boolean;
  detail?: string;
  /** Today's page as the cabin loaded it: the day, and its text, or null when the day has no page yet. Never written by a level. */
  today?: { day: string; text: string | null };
};

/** Today's words as the book lying open shows them: what was loaded, then what this visit added. */
export function todaysWords(w: Pick<DiaryBody, 'today'>, mine: ResultRow[], day = dayKey()): string {
  const loaded = w.today?.day === day ? (w.today.text ?? '') : '';
  const added = mine.filter((r) => r.item === day).map((r) => r.result);
  return [pageText(loaded).trim(), ...added].filter(Boolean).join('\n\n');
}

/** A month back or forward from `2026-12`. */
export function shiftMonth(month: string, by: number): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The weeks of a month, Monday first: each a row of seven days, `null` outside the month. */
export function weeksOf(month: string): Array<Array<string | null>> {
  const [y = 0, m = 1] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const cells: Array<string | null> = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export default defineWidget<DiaryBody>({
  type: 'diary',
  mount: 'table',
  label: 'Diary',
  verb: 'Open',
  top: 0.14,
  about:
    'A diary lying open on a table, for a workspace that keeps a page a day. The level says where the pages are and how they are named; the book shows today’s. Opened, a small calendar marks the days that have a page, any of them reads as a page, and what is typed on today’s is added to the end of that day’s file, which is made when the day has none. It never rewrites a page.',
  fields: {
    title: 'On the panel, and above the date on the page.',
    from: '`{ "folder": "/notes", "pattern": "{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md" }`: the folder, and a day’s file under it. `{yyyy}`, `{yy}`, `{mm}`, `{m}`, `{dd}` and `{d}` are the day’s parts. Default pattern: `{yyyy}-{mm}-{dd}.md`.',
    prompt: 'Above the box on today’s page, such as “What happened today?”.',
    starts: 'What a new page starts with, with the same `{…}` parts: `# {yyyy}-{mm}-{dd}`. Without it, a new page starts with what was typed.',
    write: '`false` makes it a book to read only.',
    colour: 'The cover, `#rrggbb`.',
    detail: 'Markdown, above the calendar.',
  },
  example: { type: 'diary', title: 'Day by day', prompt: 'What happened today?', from: { folder: '/daybook', pattern: '{yyyy}-{mm}-{dd}.md' } },
  read(o, refuse) {
    const from = readFrom(o.from);
    if (from?.kind !== 'folder') return refuse(`A diary needs \`from\`: \`{ "folder": "/notes", "pattern": "{yyyy}-{mm}-{dd}.md" }\`${from ? `; ${fromLabel(from)} isn’t a folder of dated pages` : ''}.`);
    if (!/\{d{1,2}\}/i.test(from.pattern)) return refuse('A diary’s `pattern` needs the day in it, `{dd}`: one page a day.');
    return { title: str(o.title), colour: hex(o.colour ?? o.color), from, prompt: str(o.prompt), starts: str(o.starts), write: o.write !== false, detail: str(o.detail) };
  },
  hydrate: {
    // Today's page, so the open book can show it. Only its start: the panel reads the whole page.
    calls: (w) => [{ op: 'files.read', args: { path: pagePath(w.from, dayKey()), maxBytes: 2048 } }],
    apply(w, [r]) {
      const day = dayKey();
      const content = unwrap<{ content: string | null }>(r)?.content;
      return [{ ...w, today: { day, text: typeof content === 'string' ? content.slice(0, 600) : null } }];
    },
    // A page written today from anywhere else shows here within seconds.
    watch: (w) => [pagePath(w.from, dayKey())],
  },
});
