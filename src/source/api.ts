import type { FileRow } from '../widgets/kit';
import { SourceError, isNotFound, type OpCall, type OpResult, type Source } from './types';

// What the game reads from a Source, as typed calls. Every Cabane operation the
// game calls is named in this file, or in a widget's `hydrate` (its fields.ts).

export type Message = {
  id: string;
  role: 'user' | 'agent' | string;
  kind: string;
  createdAt: string;
  author: string | null;
  body: string;
};

export type { FileRow };

export async function query<T>(source: Source, op: string, args: Record<string, unknown> = {}): Promise<T> {
  const [r] = await source.batch([{ op, args }]);
  if (!r) throw new SourceError({ kind: 'internal_error', code: 'no_result', message: `${op} returned nothing.` });
  if (!r.ok) throw new SourceError(r.error);
  return r.result as T;
}

export const unwrap = <T>(r: OpResult | undefined): T | null => (r && r.ok ? (r.result as T) : null);

/** A text file, whole. `null` when there is no file at the path. */
export async function readText(source: Source, path: string): Promise<string | null> {
  let call: OpCall | null = { op: 'files.read', args: { path, maxBytes: 23 * 1024 } };
  let text = '';
  // A file larger than one page comes back in pieces: follow `more` to the end.
  for (let page = 0; call && page < 40; page++) {
    let r: { content: string | null; more: OpCall | null };
    try {
      r = await query(source, call.op, call.args);
    } catch (e) {
      if (isNotFound(e) && page === 0) return null;
      throw e;
    }
    if (r.content === null) return null;
    text += (page > 0 && !text.endsWith('\n') ? '\n' : '') + r.content;
    call = r.more;
  }
  return text;
}

/**
 * Independent reads, with every file read whole: a file longer than one page
 * comes back in pieces, and its newest lines are at its end.
 */
export async function batchWhole(source: Source, calls: OpCall[]): Promise<OpResult[]> {
  const results = calls.length ? await source.batch(calls) : [];
  await Promise.all(
    results.map(async (r, i) => {
      const read = calls[i]!;
      const first = r.ok ? (r.result as { content?: string | null; more?: unknown }) : null;
      if (read.op !== 'files.read' || !first?.more || typeof read.args?.path !== 'string') return;
      try {
        results[i] = { ok: true, result: { ...first, content: await readText(source, read.args.path), more: null } };
      } catch {
        // What the first page held is better than nothing.
      }
    }),
  );
  return results;
}

/** A JSON file. `null` when missing; throws when it isn't valid JSON. */
export async function readJson(source: Source, path: string): Promise<unknown | null> {
  const text = await readText(source, path);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${path} is not valid JSON: ${(e as Error).message}`);
  }
}

export async function listFolder(source: Source, path: string, mime?: string): Promise<FileRow[]> {
  try {
    const r = await query<{ files: FileRow[] }>(source, 'files.list', mime ? { path, mime } : { path });
    return r.files;
  } catch (e) {
    if (isNotFound(e)) return [];
    throw e;
  }
}

/** The newest `limit` messages of a conversation, oldest first. */
export async function listMessages(source: Source, conversationId: string, limit = 30): Promise<Message[]> {
  const r = await query<{ messages: Message[] }>(source, 'conversations.listMessages', {
    id: conversationId,
    limit,
    order: 'desc',
    maxBytes: 23 * 1024,
  });
  return [...r.messages].reverse();
}

export type Ask = {
  id: string;
  questions: string[];
  createdAt: string;
  conversationId: string;
  conversationTitle: string | null;
  messageId: string;
  asker: { handle?: string; name?: string } | null;
};

/** The exchanges still waiting for an answer. */
export async function listAsks(source: Source, target?: string): Promise<Ask[]> {
  const r = await query<{ asks: Ask[] }>(source, 'asks.list', { state: 'open', limit: 50, ...(target ? { target } : {}) });
  return r.asks;
}

/** Add one line to a text file, creating the file (with `header`) when it's missing. */
export async function appendLine(source: Source, path: string, line: string, header?: string): Promise<void> {
  try {
    await source.mutate('files.edit', { path, edits: { mode: 'appendLines', content: line } });
  } catch (e) {
    if (!isNotFound(e)) throw e;
    await source.mutate('files.write', { path, content: `${header ? `${header}\n` : ''}${line}\n` });
  }
}
