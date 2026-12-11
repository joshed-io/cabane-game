import { SourceError, type OpCall, type OpResult, type Source, type WorkspaceInfo } from './types';

// The demo cabin: a small made-up workspace served as static files, answering
// the same operations a real Cabane does. It exists so the game can be walked
// with no token, and so every widget type has an example to look at.

export type DemoData = {
  workspace: WorkspaceInfo;
  /** Text files by workspace path. A value that isn't a string is served as JSON. */
  files: Record<string, unknown>;
  /** Image files by workspace path, each mapped to a static URL. */
  images: Record<string, string>;
  /** Kept for the demo's links; no widget lists conversations. */
  conversations?: Array<Record<string, any>>;
  messages: Record<string, Array<Record<string, unknown>>>;
  asks?: Array<Record<string, unknown>>;
  /** A few tasks, for a widget pointed at a board or at one task. */
  tasks?: DemoTask[];
};

export type DemoTask = { reference: string; title: string; state: 'open' | 'done' | 'dropped'; tags?: string[]; descriptionPath?: string };

const two = (n: number) => String(n).padStart(2, '0');

/**
 * A demo path with its day put in: `{day}` is today and `{day-3}` three days
 * ago, as `2026-12-11`, so a made-up journal always has pages near today.
 */
export const demoPath = (path: string, now = new Date()): string =>
  path.replace(/\{day(?:-(\d+))?\}/g, (_, back?: string) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(back ?? 0));
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  });

/** One edit of `files.edit`, applied to a text as Cabane applies it. */
function applyEdit(path: string, current: string, edit: { mode?: string; content?: string; find?: string; replace?: string; replaceAll?: boolean }): string {
  if (edit?.mode === 'appendLines') return `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}${edit.content ?? ''}\n`;
  if (edit?.mode === 'overwrite') return String(edit.content ?? '');
  if (typeof edit?.find === 'string' && typeof edit.replace === 'string') {
    const first = current.indexOf(edit.find);
    if (edit.find === '' || first < 0) throw new SourceError({ kind: 'not_found', code: 'find_not_found', message: `files.edit — find string not found in "${path}".` });
    if (edit.replaceAll) return current.split(edit.find).join(edit.replace);
    if (current.indexOf(edit.find, first + 1) >= 0) throw new SourceError({ kind: 'ambiguous', code: 'find_not_unique', message: 'files.edit — find string occurs more than once.' });
    return current.slice(0, first) + edit.replace + current.slice(first + edit.find.length);
  }
  throw new SourceError({ kind: 'refused', code: 'demo', message: "The demo doesn't make that edit." });
}

const notFound = (message: string): OpResult => ({ ok: false, error: { kind: 'not_found', code: 'not_found', message } });

export class DemoSource implements Source {
  readonly kind = 'demo' as const;
  readonly workspace: WorkspaceInfo;
  /** Writes made while playing. Kept in memory: the demo changes nothing. */
  private readonly written = new Map<string, string>();
  /** Tasks closed while playing, and what the game was asked to remember: in memory too. */
  private readonly closed = new Set<string>();
  private readonly memory = new Map<string, unknown>();
  private readonly data: DemoData;

  constructor(data: DemoData) {
    // A path may name a day counted back from today: it is filled in now.
    const files = Object.fromEntries(Object.entries(data.files).map(([path, v]) => [demoPath(path), v]));
    this.data = { ...data, files };
    this.workspace = data.workspace;
  }

  private task(reference: string) {
    const t = (this.data.tasks ?? []).find((x) => x.reference.toLowerCase() === reference.toLowerCase());
    return t ? { id: t.reference, reference: t.reference, title: t.title, state: this.closed.has(t.reference) ? 'done' : t.state, version: this.closed.has(t.reference) ? 2 : 1, tags: (t.tags ?? []).map((name) => ({ id: name, name })), descriptionPath: t.descriptionPath ?? `/tasks/${t.reference}.md` } : null;
  }

  static async load(url = '/demo/workspace.json'): Promise<DemoSource> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`The demo data is missing at ${url}.`);
    return new DemoSource(await res.json());
  }

  private text(path: string): string | null {
    if (this.written.has(path)) return this.written.get(path)!;
    const v = this.data.files[path];
    if (v === undefined) return null;
    return typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  }

  private run({ op, args = {} }: OpCall): OpResult {
    switch (op) {
      case 'files.read': {
        const path = String(args.path);
        const content = this.text(path);
        if (content === null) return notFound(`files.read — no file at "${path}".`);
        // Not a real SHA-256: only something that changes when the content does.
        let h = 2166136261;
        for (let i = 0; i < content.length; i++) h = Math.imul(h ^ content.charCodeAt(i), 16777619);
        return { ok: true, result: { path, content, sha256: `demo-${(h >>> 0).toString(16)}-${content.length}`, more: null } };
      }
      case 'files.list': {
        const folder = String(args.path ?? '/').replace(/\/+$/, '');
        const mime = typeof args.mime === 'string' ? args.mime : '';
        const inFolder = (p: string) => p.startsWith(`${folder}/`) && !p.slice(folder.length + 1).includes('/');
        const row = (path: string, m: string) => ({ name: path.split('/').pop()!, path, mime: m, size: 0, updatedAt: '2026-01-01T00:00:00.000Z' });
        const files = [
          ...Object.keys(this.data.files)
            .filter(inFolder)
            .map((p) => row(p, p.endsWith('.json') ? 'application/json' : p.endsWith('.html') ? 'text/html' : p.endsWith('.csv') ? 'text/csv' : 'text/markdown')),
          ...Object.keys(this.data.images)
            .filter(inFolder)
            .map((p) => row(p, 'image/svg+xml')),
        ].filter((f) => f.mime.startsWith(mime));
        if (!files.length && !Object.keys(this.data.files).some((p) => p.startsWith(`${folder}/`)) && !Object.keys(this.data.images).some((p) => p.startsWith(`${folder}/`)) && ![...this.written.keys()].some((p) => p.startsWith(`${folder}/`)))
          return notFound(`files.list — no folder at "${folder}".`);
        const mine = [...this.written.keys()].filter((p) => inFolder(p) && !(p in this.data.files)).map((p) => row(p, p.endsWith('.csv') ? 'text/csv' : 'text/markdown'));
        return { ok: true, result: { path: folder || '/', folders: [], files: [...files, ...mine.filter((f) => f.mime.startsWith(mime))] } };
      }
      case 'tasks.list': {
        const board = String(args.boardPrefix ?? '').toLowerCase();
        const tags = Array.isArray(args.tagNames) ? args.tagNames.map((t) => String(t).toLowerCase()) : [];
        const states = args.state === undefined ? null : (Array.isArray(args.state) ? args.state : [args.state]).map(String);
        const tasks = (this.data.tasks ?? [])
          .filter((t) => t.reference.toLowerCase().startsWith(board))
          .map((t) => this.task(t.reference)!)
          .filter((t) => (!states || states.includes(t.state)) && (!tags.length || t.tags.some((g) => tags.includes(g.name.toLowerCase()))));
        return { ok: true, result: { tasks, total: tasks.length, more: null } };
      }
      case 'tasks.read': {
        const t = this.task(String(args.reference ?? args.id ?? ''));
        return t ? { ok: true, result: { task: t, more: null } } : notFound(`tasks.read — no task "${String(args.reference ?? args.id)}".`);
      }
      case 'conversations.listMessages': {
        const all = this.data.messages[String(args.id)];
        if (!all) return notFound(`conversations.listMessages — no conversation "${String(args.id)}".`);
        const limit = typeof args.limit === 'number' ? args.limit : 20;
        const newestFirst = [...all].reverse().slice(0, limit);
        return { ok: true, result: { messages: args.order === 'asc' ? newestFirst.reverse() : newestFirst, more: null } };
      }
      case 'asks.list':
        return { ok: true, result: { asks: this.data.asks ?? [], more: null } };
      default:
        return { ok: false, error: { kind: 'unknown_op', code: 'unknown_op', message: `The demo doesn't answer ${op}.` } };
    }
  }

  async batch(ops: OpCall[]): Promise<OpResult[]> {
    return ops.map((o) => this.run(o));
  }

  async mutate<T>(op: string, args: Record<string, unknown>): Promise<T> {
    if (op === 'tasks.close') {
      const t = this.task(String(args.reference ?? args.id ?? ''));
      if (!t) throw new SourceError({ kind: 'not_found', code: 'not_found', message: `tasks.close — no task "${String(args.reference ?? args.id)}".` });
      if (args.ifVersion !== t.version) throw new SourceError({ kind: 'conflict', code: 'version_conflict', message: 'tasks.close — the task changed since it was read.' });
      this.closed.add(t.reference);
      return { task: this.task(t.reference) } as T;
    }
    const path = String(args.path);
    if (op === 'files.write') {
      this.written.set(path, String(args.content));
      return { path } as T;
    }
    if (op === 'files.edit') {
      const current = this.text(path);
      if (current === null) throw new SourceError({ kind: 'not_found', code: 'not_found', message: `files.edit — no file at "${path}".` });
      // One edit or several in order, all or none, as Cabane does it.
      const edits = (Array.isArray(args.edits) ? args.edits : [args.edits]) as Array<Parameters<typeof applyEdit>[2]>;
      this.written.set(path, edits.reduce((text, edit) => applyEdit(path, text, edit), current));
      return { path } as T;
    }
    throw new SourceError({ kind: 'refused', code: 'demo', message: `The demo doesn't run ${op}.` });
  }

  async recall(): Promise<Record<string, unknown>> {
    return Object.fromEntries(this.memory);
  }

  async keep(key: string, value: unknown): Promise<void> {
    if (value === null || value === undefined) this.memory.delete(key);
    else this.memory.set(key, value);
  }

  async imageBlob(path: string): Promise<Blob> {
    const url = this.data.images[path];
    if (!url) throw new Error(`The demo has no image at ${path}.`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Couldn't load ${url}.`);
    return res.blob();
  }

  /** The same workspace under another name, with some files replaced: how the widget library runs on the demo's files. */
  withFiles(name: string, files: Record<string, unknown>): DemoSource {
    return new DemoSource({ ...this.data, workspace: { ...this.data.workspace, name }, files: { ...this.data.files, ...files } });
  }

  /** What a write left behind, for tests. */
  readWritten(path: string): string | undefined {
    return this.written.get(path);
  }
}
