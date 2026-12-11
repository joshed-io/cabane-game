import { SourceError, type OpCall, type OpResult, type Source, type WorkspaceInfo } from './types';

// A real Cabane, reached through this app's own server (server/api.mjs), as
// one of the signed-in person's games. A browser can't call Cabane's API from
// another origin, so the server forwards each request to the game's workspace
// with the game's token, which it keeps and the browser never sees.

/** Cabane's limit on reads in one request. */
const BATCH = 16;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

async function post(path: string, body: unknown): Promise<any> {
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON: reported below */
  }
  if (!res.ok) {
    const reason = json?.error?.message ?? json?.error ?? text.slice(0, 200) ?? res.statusText;
    throw new HttpError(res.status, typeof reason === 'string' ? reason : JSON.stringify(reason));
  }
  return json;
}

export class CabaneSource implements Source {
  readonly kind = 'cabane' as const;

  constructor(
    readonly workspace: WorkspaceInfo,
    /** The game this reads for: the server knows its workspace and token. */
    private readonly gameId: string,
  ) {}

  private get base(): string {
    return `/api/games/${this.gameId}`;
  }

  async batch(ops: OpCall[]): Promise<OpResult[]> {
    const out: OpResult[] = [];
    for (let i = 0; i < ops.length; i += BATCH) {
      const chunk = ops.slice(i, i + BATCH).map((o) => ({ op: o.op, args: o.args ?? {} }));
      const json = await post(`${this.base}/ops/query`, { ops: chunk });
      if (!json?.ok || !Array.isArray(json.results)) {
        throw new SourceError(json?.error ?? { kind: 'internal_error', code: 'bad_response', message: 'Unexpected answer from Cabane.' });
      }
      const results = json.results as OpResult[];
      // A batch shares one size budget. A read that didn't fit is sent again alone.
      for (let j = 0; j < results.length; j++) {
        const r = results[j]!;
        if (!r.ok && r.error.kind === 'output_too_large' && chunk.length > 1) {
          const alone = await post(`${this.base}/ops/query`, chunk[j]);
          results[j] = alone?.ok ? { ok: true, result: alone.result } : { ok: false, error: alone?.error ?? r.error };
        }
      }
      out.push(...results);
    }
    return out;
  }

  async mutate<T>(op: string, args: Record<string, unknown>): Promise<T> {
    const json = await post(`${this.base}/ops/mutate`, { op, args });
    if (!json?.ok) throw new SourceError(json?.error ?? { kind: 'internal_error', code: 'bad_response', message: 'Unexpected answer from Cabane.' });
    return json.result as T;
  }

  async recall(): Promise<Record<string, unknown>> {
    const res = await fetch(`${this.base}/memory`, { credentials: 'same-origin' });
    if (!res.ok) throw new HttpError(res.status, "The game's memory couldn't be read.");
    const json = await res.json().catch(() => null);
    return json && typeof json.memory === 'object' && json.memory ? (json.memory as Record<string, unknown>) : {};
  }

  async keep(key: string, value: unknown): Promise<void> {
    const res = await fetch(`${this.base}/memory`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) });
    if (!res.ok) throw new HttpError(res.status, "The game couldn't remember that.");
  }

  async imageBlob(path: string): Promise<Blob> {
    const res = await fetch(`${this.base}/image?path=${encodeURIComponent(path)}`, { credentials: 'same-origin' });
    if (!res.ok) throw new HttpError(res.status, `Couldn't load the image at ${path}.`);
    return res.blob();
  }
}
