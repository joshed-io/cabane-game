import { SourceError, type OpCall, type OpResult, type Source, type WorkspaceInfo } from './types';

// The demo cabin: a small made-up workspace served as static files, answering
// the same operations a real Cabane does. It exists so the game can be walked
// with no token, and so every widget type has an example to look at.

export type DemoData = {
  workspace: WorkspaceInfo;
  rooms: Array<Record<string, unknown>>;
  /** Text files by workspace path. A value that isn't a string is served as JSON. */
  files: Record<string, unknown>;
  /** Image files by workspace path, each mapped to a static URL. */
  images: Record<string, string>;
  conversations: Array<Record<string, any>>;
  messages: Record<string, Array<Record<string, unknown>>>;
  asks?: Array<Record<string, unknown>>;
};

const notFound = (message: string): OpResult => ({ ok: false, error: { kind: 'not_found', code: 'not_found', message } });

export class DemoSource implements Source {
  readonly kind = 'demo' as const;
  readonly workspace: WorkspaceInfo;
  /** Writes made while playing. Kept in memory: the demo changes nothing. */
  private readonly written = new Map<string, string>();

  constructor(private readonly data: DemoData) {
    this.workspace = data.workspace;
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
      case 'rooms.list':
        return { ok: true, result: { rooms: this.data.rooms, more: null } };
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
        return { ok: true, result: { path: folder || '/', folders: [], files } };
      }
      case 'conversations.list': {
        const limit = typeof args.limit === 'number' ? args.limit : 25;
        const conversations = this.data.conversations.filter((c) => !args.roomSlug || c.roomSlug === args.roomSlug).slice(0, limit);
        return { ok: true, result: { conversations, more: null } };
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
    const path = String(args.path);
    if (op === 'files.write') {
      this.written.set(path, String(args.content));
      return { path } as T;
    }
    if (op === 'files.edit') {
      const current = this.text(path);
      if (current === null) throw new SourceError({ kind: 'not_found', code: 'not_found', message: `files.edit — no file at "${path}".` });
      const edit = args.edits as { mode?: string; content?: string };
      if (edit?.mode !== 'appendLines') throw new SourceError({ kind: 'refused', code: 'demo', message: 'The demo only appends lines.' });
      this.written.set(path, `${current}${current.endsWith('\n') ? '' : '\n'}${edit.content}\n`);
      return { path } as T;
    }
    throw new SourceError({ kind: 'refused', code: 'demo', message: `The demo doesn't run ${op}.` });
  }

  async imageBlob(path: string): Promise<Blob> {
    const url = this.data.images[path];
    if (!url) throw new Error(`The demo has no image at ${path}.`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Couldn't load ${url}.`);
    return res.blob();
  }

  /** What a write left behind, for tests. */
  readWritten(path: string): string | undefined {
    return this.written.get(path);
  }
}
