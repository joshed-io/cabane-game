import { defineWidget, hex, isObj, num, parseCsv, str, unwrap, type FileRow } from '../kit';
import type { OpCall, OpResult, Source } from '../../source/types';

/**
 * One page of a photobook: a photo with its words, or a written page with no
 * photo (`text`, Markdown), which is what makes it a scrapbook.
 */
export type Leaf = { image?: string; text?: string; title?: string; caption?: string; date?: string };

/** What a captions file says about one photo, by its file name. */
export type Caption = { title?: string; caption?: string; date?: string };

export type PhotobookBody = {
  title?: string;
  colour?: string;
  cover?: string;
  folder?: string;
  pages?: Leaf[];
  captions?: string;
  limit?: number;
  // Set by the loader, never read from the level:
  /** Every page in order: the written ones, then the folder's photos by name. */
  leaves?: Leaf[];
  /** What went wrong, in plain words: a missing folder, a captions line for a photo that isn't there. */
  problems?: string[];
  /** The folder holds more than one listing returns: the panel lists the rest when the book is opened. */
  partial?: boolean;
  /** The captions file, by file name, for the photos the panel lists itself. */
  notes?: Record<string, Caption>;
};

/** The largest listing Cabane gives in one read. */
export const LIST_BYTES = 23 * 1024;

/** The listing of a folder's images, as one read. A listing too long for one read comes back `truncated`. */
export const listCall = (folder: string, extra: Record<string, unknown> = {}): OpCall => ({ op: 'files.list', args: { path: folder, mime: 'image/', maxBytes: LIST_BYTES, ...extra } });

/** A file name as a title: no extension, no leading date, spaces for dashes. */
export const prettyName = (file: string) =>
  file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}[-_ ]?/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || file;

/** A leading `2024-05-12` in a file name, as its date. */
const dateIn = (file: string) => /^(\d{4}-\d{2}-\d{2})/.exec(file)?.[1];

const nameOf = (path: string) => path.split('/').pop() ?? path;

/** A captions file (`file,title,caption,date`) by file name. A line's `file` may be a name or a whole path. */
export function readCaptions(text: string): Record<string, Caption> {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const head = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const hasHead = head.includes('file');
  const col = (name: string, fallback: number) => (hasHead ? head.indexOf(name) : fallback);
  const [f, t, c, d] = [col('file', 0), col('title', 1), col('caption', 2), col('date', 3)];
  const out: Record<string, Caption> = {};
  for (const r of hasHead ? rows.slice(1) : rows) {
    const file = r[f]?.trim();
    if (!file) continue;
    const pick = (i: number) => (i >= 0 ? str(r[i]?.trim()) : undefined);
    out[nameOf(file)] = { title: pick(t), caption: pick(c), date: pick(d) };
  }
  return out;
}

/** The folder's photos as pages, in name order, with their words from the captions file. */
export function photoLeaves(files: FileRow[], notes: Record<string, Caption> = {}): Leaf[] {
  return [...files]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((file) => {
      const note = notes[file.name] ?? {};
      return { image: file.path, title: note.title ?? prettyName(file.name), caption: note.caption, date: note.date ?? dateIn(file.name) };
    });
}

/** Captions lines naming a photo the folder doesn't hold. */
export function strayCaptions(files: FileRow[], notes: Record<string, Caption>): string[] {
  const names = new Set(files.map((f) => f.name));
  return Object.keys(notes).filter((n) => !names.has(n));
}

export const strayProblem = (captions: string, stray: string[]) =>
  `${captions} has words for ${stray.length === 1 ? 'a photo' : `${stray.length} photos`} that ${stray.length === 1 ? 'isn’t' : 'aren’t'} in the folder: ${stray.slice(0, 5).join(', ')}${stray.length > 5 ? ', …' : ''}.`;

/** The level's pages first, then the folder's photos, cut at `limit`. */
export const allLeaves = (w: PhotobookBody, photos: Leaf[]): Leaf[] => [...(w.pages ?? []), ...photos].slice(0, w.limit ?? Infinity);

function readLeaf(v: unknown): Leaf | null {
  if (typeof v === 'string') return str(v) ? { image: v } : null;
  if (!isObj(v)) return null;
  const leaf: Leaf = { image: str(v.image), text: str(v.text), title: str(v.title), caption: str(v.caption), date: str(v.date) };
  return leaf.image || leaf.text ? leaf : null;
}

export default defineWidget<PhotobookBody>({
  type: 'photobook',
  mount: 'table',
  label: 'Photobook',
  verb: 'Page through',
  top: 0.07,
  about:
    'An album lying closed on the table, its title on the cover. Opened, it shows one page at a time, the photo as large as it fits, paged through with the arrows; its contents are every page as a small picture. Bound to a folder: a photo added there is in the book on the next reload.',
  fields: {
    title: 'What the cover says. Default: the label.',
    colour: 'The cover, `#rrggbb`.',
    cover: 'An image on the cover, a workspace path or an `https://` address. Without it, the title alone.',
    folder: 'A workspace folder: every image in it is a page, in name order. A leading `2024-05-12` in a file’s name is its date.',
    pages: 'And/or pages written in the level, before the folder’s: `{ image, title, caption, date }`, or `{ text }` (Markdown) for a written page with no photo.',
    captions: 'A workspace path to a CSV, `file,title,caption,date`, giving the folder’s photos their words by file name.',
    limit: 'How many pages at most. Default: all of them.',
  },
  example: {
    type: 'photobook',
    title: 'The orchard year',
    colour: '#35553a',
    cover: '/pictures/orchard.svg',
    folder: '/pictures',
    captions: '/pictures/captions.csv',
    pages: [{ title: 'Before the first page', text: 'A year of pictures from the orchard and around it, **one folder** of them.\n\nAdd a picture to the folder and it is in the book on the next reload.' }],
  },
  read(o, refuse) {
    const folder = str(o.folder);
    const pages = Array.isArray(o.pages) ? o.pages.map(readLeaf).filter((l): l is Leaf => l !== null) : undefined;
    if (!folder && !pages?.length) return refuse('A photobook needs a `folder` of images or some `pages`.');
    const limit = num(o.limit);
    return {
      title: str(o.title),
      colour: hex(o.colour) ?? hex(o.color),
      cover: str(o.cover),
      folder,
      pages: pages?.length ? pages : undefined,
      captions: str(o.captions),
      limit: limit !== undefined && limit > 0 ? Math.floor(limit) : undefined,
    };
  },
  hydrate: {
    calls: (w) => [...(w.folder ? [listCall(w.folder)] : []), ...(w.captions ? [{ op: 'files.read', args: { path: w.captions, maxBytes: LIST_BYTES } }] : [])],
    apply(w, results, { warn }) {
      const problems: string[] = [];
      const [listed, read] = w.folder ? [results[0], results[1]] : [undefined, results[0]];
      const listing = unwrap<{ files: FileRow[]; truncated?: boolean }>(listed as OpResult | undefined);
      const files = listing?.files ?? [];
      if (w.folder && !listing) problems.push(`There is no folder at ${w.folder}.`);
      else if (w.folder && !files.length) problems.push(`${w.folder} holds no images yet.`);
      let notes: Record<string, Caption> = {};
      if (w.captions) {
        const text = unwrap<{ content: string | null }>(read as OpResult | undefined)?.content;
        if (text == null) problems.push(`There is no captions file at ${w.captions}.`);
        else notes = readCaptions(text);
      }
      const partial = !!listing?.truncated;
      // A partial listing can't tell a stray line from a photo it didn't reach: the panel says so once it has them all.
      const stray = w.captions && listing && !partial ? strayCaptions(files, notes) : [];
      if (stray.length) problems.push(strayProblem(w.captions!, stray));
      for (const p of problems) warn(`The photobook "${w.title ?? w.label}": ${p}`);
      return [{ ...w, leaves: allLeaves(w, photoLeaves(files, notes)), problems, partial: partial || undefined, notes }];
    },
  },
});

/** Ranges of time searched at once when a folder is too long for one listing. */
const SPLIT = 8;
/** How many times a range is split before giving up. */
const DEPTH = 10;

/**
 * Every image in a folder, however many. Cabane's listing doesn't page: one too
 * long for a read comes back cut short, so the folder is listed again by when
 * its files changed, in ranges that are split until none is cut short. Each
 * round is one request. `complete` is false when some range could not be split
 * small enough, or a read failed.
 */
export async function listAll(source: Pick<Source, 'batch'>, folder: string, now = Date.now()): Promise<{ files: FileRow[]; complete: boolean; requests: number }> {
  const seen = new Map<string, FileRow>();
  let ranges: Array<[number, number]> = [[0, now + 86_400_000]];
  let complete = true;
  let requests = 0;
  for (let depth = 0; ranges.length && depth <= DEPTH; depth++) {
    const results = await source.batch(ranges.map(([a, b]) => listCall(folder, depth ? { updatedAfter: new Date(a).toISOString(), updatedBefore: new Date(b).toISOString() } : {})));
    requests++;
    const next: Array<[number, number]> = [];
    results.forEach((r, i) => {
      const listing = unwrap<{ files: FileRow[]; truncated?: boolean }>(r);
      if (!listing) {
        complete = false;
        return;
      }
      for (const f of listing.files) seen.set(f.path, f);
      if (!listing.truncated) return;
      const [a, b] = ranges[i]!;
      const step = Math.ceil((b - a + 1) / SPLIT);
      if (step < 2) {
        complete = false;
        return;
      }
      for (let s = a; s <= b; s += step) next.push([s, Math.min(b, s + step - 1)]);
    });
    ranges = next;
  }
  if (ranges.length) complete = false;
  return { files: [...seen.values()], complete, requests };
}
