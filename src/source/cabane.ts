import { SourceError, type OpCall, type OpResult, type Source, type WorkspaceInfo } from './types';

// A real Cabane, reached through this app's own server (server/index.mjs).
// A browser can't call Cabane's API from another origin, so the server forwards
// each request, with the person's token, and adds nothing of its own.

/** Cabane's limit on reads in one request. */
const BATCH = 16;

export type ServerConfig = {
  cabaneUrl: string;
  /** True when the server has a token of its own (local development only). */
  serverToken: boolean;
};

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

function headers(token: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function post(path: string, token: string | null, body: unknown): Promise<any> {
  const res = await fetch(path, { method: 'POST', headers: headers(token), body: JSON.stringify(body) });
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

export async function fetchServerConfig(): Promise<ServerConfig> {
  const res = await fetch('/api/config');
  if (!res.ok) throw new HttpError(res.status, 'The game server is not answering at /api/config.');
  return res.json();
}

/** The workspaces a token reaches. */
export async function listWorkspaces(token: string | null): Promise<WorkspaceInfo[]> {
  const res = await fetch('/api/workspaces', { headers: headers(token) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res.status, json?.error ?? res.statusText);
  return (json.workspaces as any[]).map((w) => ({ id: w.id, name: w.name, url: w.url }));
}

export class CabaneSource implements Source {
  readonly kind = 'cabane' as const;

  constructor(
    readonly workspace: WorkspaceInfo,
    private readonly token: string | null,
  ) {}

  private get base(): string {
    return `/api/ops/${this.workspace.id}`;
  }

  async batch(ops: OpCall[]): Promise<OpResult[]> {
    const out: OpResult[] = [];
    for (let i = 0; i < ops.length; i += BATCH) {
      const chunk = ops.slice(i, i + BATCH).map((o) => ({ op: o.op, args: o.args ?? {} }));
      const json = await post(`${this.base}/query`, this.token, { ops: chunk });
      if (!json?.ok || !Array.isArray(json.results)) {
        throw new SourceError(json?.error ?? { kind: 'internal_error', code: 'bad_response', message: 'Unexpected answer from Cabane.' });
      }
      const results = json.results as OpResult[];
      // A batch shares one size budget. A read that didn't fit is sent again alone.
      for (let j = 0; j < results.length; j++) {
        const r = results[j]!;
        if (!r.ok && r.error.kind === 'output_too_large' && chunk.length > 1) {
          const alone = await post(`${this.base}/query`, this.token, chunk[j]);
          results[j] = alone?.ok ? { ok: true, result: alone.result } : { ok: false, error: alone?.error ?? r.error };
        }
      }
      out.push(...results);
    }
    return out;
  }

  async mutate<T>(op: string, args: Record<string, unknown>): Promise<T> {
    const json = await post(`${this.base}/mutate`, this.token, { op, args });
    if (!json?.ok) throw new SourceError(json?.error ?? { kind: 'internal_error', code: 'bad_response', message: 'Unexpected answer from Cabane.' });
    return json.result as T;
  }

  async imageBlob(path: string): Promise<Blob> {
    const res = await fetch(`/api/image/${this.workspace.id}?path=${encodeURIComponent(path)}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) throw new HttpError(res.status, `Couldn't load the image at ${path}.`);
    return res.blob();
  }
}
