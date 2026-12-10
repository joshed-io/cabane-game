import { defineWidget, hex, str } from '../kit';

export type BookBody = { file: string; title?: string; colour?: string };

export type Chapter = { title: string; text: string };

/**
 * A text file cut into chapters at its headings. A file with one `#` heading at
 * the top and `##` headings below is a book with a title: its chapters are the
 * `##` ones. Otherwise the chapters are the shallowest headings in it. Words
 * before the first chapter are a chapter of their own.
 */
export function chapters(text: string, fallback = 'Opening'): { title?: string; chapters: Chapter[] } {
  const lines = text.split(/\r?\n/);
  const heads: Array<{ at: number; depth: number; title: string }> = [];
  let fence = false;
  lines.forEach((l, at) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m) heads.push({ at, depth: m[1]!.length, title: m[2]! });
  });
  if (!heads.length) return { chapters: [{ title: fallback, text: text.trim() }] };
  let title: string | undefined;
  let usable = heads;
  const ones = heads.filter((h) => h.depth === 1);
  if (ones.length === 1 && heads[0]!.depth === 1 && heads.length > 1) {
    title = heads[0]!.title;
    usable = heads.slice(1);
  }
  const depth = Math.min(...usable.map((h) => h.depth));
  const cuts = usable.filter((h) => h.depth === depth);
  const out: Chapter[] = [];
  const firstBody = lines.slice(title ? heads[0]!.at + 1 : 0, cuts[0]!.at).join('\n').trim();
  if (firstBody) out.push({ title: title ? 'Before the first chapter' : fallback, text: firstBody });
  cuts.forEach((h, i) => out.push({ title: h.title, text: lines.slice(h.at + 1, cuts[i + 1]?.at ?? lines.length).join('\n').trim() }));
  return { title, chapters: out };
}

export default defineWidget<BookBody>({
  type: 'book',
  mount: 'table',
  label: 'Book',
  verb: 'Read',
  top: 0.08,
  about:
    'One long text file, as a book lying on the table. Opened, it has a contents list made from the file’s headings, and is read a chapter at a time with next and previous.',
  fields: {
    file: 'A workspace path to a text file. Its headings are the chapters: with one `#` title at the top, the `##` headings.',
    title: 'What the cover says. Default: the label, else the file’s `#` title in the panel.',
    colour: 'The cover, `#rrggbb`.',
  },
  example: { type: 'book', title: 'Building the shelf', file: '/books/building-the-shelf.md', colour: '#6b2f2a' },
  read(o) {
    const file = str(o.file) ?? str(o.path);
    if (!file) return null;
    return { file, title: str(o.title), colour: hex(o.colour) ?? hex(o.color) };
  },
});
