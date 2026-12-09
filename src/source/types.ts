// A Source is where a world's data comes from. The game only ever talks to this
// interface, so the same game draws a real Cabane (through the proxy) or the
// bundled demo (static files), and a test can hand it a fake.

export type OpCall = { op: string; args?: Record<string, unknown> };

export type OpError = { kind: string; code: string; message: string };

export type OpResult<T = unknown> = { ok: true; result: T } | { ok: false; error: OpError };

export type WorkspaceInfo = {
  id: string;
  name: string;
  /** The workspace's address in Cabane, for "open in Cabane" links. */
  url?: string;
};

export interface Source {
  readonly kind: 'cabane' | 'demo';
  readonly workspace: WorkspaceInfo;
  /** Independent reads, answered in order. One failing doesn't fail the others. */
  batch(ops: OpCall[]): Promise<OpResult[]>;
  /** One write. Rejects with a SourceError when Cabane refuses it. */
  mutate<T = unknown>(op: string, args: Record<string, unknown>): Promise<T>;
  /** The bytes of an image file, by workspace path. */
  imageBlob(path: string): Promise<Blob>;
}

export class SourceError extends Error {
  readonly kind: string;
  readonly code: string;
  constructor(error: OpError) {
    super(error.message);
    this.name = 'SourceError';
    this.kind = error.kind;
    this.code = error.code;
  }
}

export const isNotFound = (e: unknown): boolean => e instanceof SourceError && e.kind === 'not_found';
