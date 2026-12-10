import { defineWidget, isObj, num, str, unwrap, type FileRow } from '../kit';

export type DocumentsBody = {
  title?: string;
  /** Every text file in this folder, newest first. */
  folder?: string;
  files?: Array<{ file: string; title?: string }>;
  limit?: number;
  /** How many documents there are. Set when the world loads, never by a level. */
  count?: number;
};

export default defineWidget<DocumentsBody>({
  type: 'documents',
  mount: 'floor',
  radius: 0.75,
  label: 'Documents',
  verb: 'Go through',
  top: 1.2,
  about: 'Papers to read one by one: the text files in a folder, newest first, and any listed. The stacks grow with the count.',
  fields: {
    title: 'The pile’s name.',
    folder: 'A workspace folder: every text file in it.',
    files: 'Or as well: `[{ file, title }]`, listed first.',
    limit: 'How many at most. Default 12.',
  },
  example: { type: 'documents', title: 'Papers', folder: '/papers' },
  read(o) {
    const folder = str(o.folder);
    const files = Array.isArray(o.files)
      ? o.files.flatMap((f) => {
          if (typeof f === 'string' && f) return [{ file: f }];
          if (isObj(f) && str(f.file)) return [{ file: str(f.file)!, title: str(f.title) }];
          return [];
        })
      : undefined;
    if (!folder && !files?.length) return null;
    return { title: str(o.title), folder, files, limit: num(o.limit) };
  },
  hydrate: {
    calls: (w) => (w.folder ? [{ op: 'files.list', args: { path: w.folder, mime: 'text/' } }] : []),
    apply(w, results) {
      const listed = (w.folder && unwrap<{ files: FileRow[] }>(results[0])?.files) || [];
      return [{ ...w, count: Math.min(w.limit ?? 12, (w.files?.length ?? 0) + listed.length) }];
    },
  },
});
