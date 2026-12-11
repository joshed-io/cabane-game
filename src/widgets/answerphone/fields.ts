import { defineWidget, isObj, parseResults, resultsCall, str, unwrap, type ResultRow } from '../kit';

/** One conversation as the answerphone knows it once the world has loaded. */
export type Recording = {
  id: string;
  title?: string;
  /** When its last message was written. */
  last?: string;
  /** Who wrote it, and how it starts. */
  by?: string;
  preview?: string;
  /** Something came in since it was last heard. */
  fresh?: boolean;
};

export type AnswerphoneBody = {
  title?: string;
  conversations: Recording[];
  /** Messages before this date are not new, for a conversation never heard here. */
  since?: string;
  /** A person's handle: a conversation whose last message is theirs is not new. */
  me?: string;
  /** Read only: `heard` lines an earlier game wrote here still count. What is heard now is the game's own memory. */
  results?: string;
  /** How many conversations have something new. Set when the world loads, never by a level. */
  count?: number;
};

const date = (v: unknown): string | undefined => {
  const s = str(v);
  return s && !Number.isNaN(Date.parse(s)) ? s : undefined;
};

const handle = (v: string | null | undefined) => (v ?? '').replace(/^@/, '').toLowerCase();

/** What is noted when a conversation is played in the panel. */
export const HEARD = 'heard';

/** The key the game remembers a conversation's last hearing under: one per conversation, whichever answerphone played it. */
export const heardKey = (conversationId: string): string => `heard:${conversationId}`;

/**
 * The conversations with this visit's `heard` lines counted: one heard after its
 * last message is no longer new. `count` was set when the cabin loaded; this is
 * what the look and the panel show until it loads again.
 */
export function heardThisVisit(w: AnswerphoneBody, rows: ResultRow[]): { conversations: Recording[]; count: number } {
  const heard = new Map<string, number>();
  for (const r of rows) {
    const t = Date.parse(r.date);
    if (r.result === HEARD && !Number.isNaN(t) && t > (heard.get(r.item) ?? 0)) heard.set(r.item, t);
  }
  const conversations = w.conversations.map((c) => {
    const at = heard.get(c.id);
    return c.fresh && at !== undefined && at >= Date.parse(c.last ?? '') ? { ...c, fresh: false } : c;
  });
  return { conversations, count: conversations.filter((c) => c.fresh).length };
}

export default defineWidget<AnswerphoneBody>({
  type: 'answerphone',
  mount: 'table',
  label: 'Answerphone',
  verb: 'Listen to',
  top: 0.16,
  about:
    'An answering machine for the conversations the level names. Its light blinks and it shows a count when one has something new, and it needs attention by itself. Opened, it lists them newest first and plays one as its last messages. What is played here stops counting at once, on the machine and for the attention marker, and the game remembers it for this player: it writes nothing in the workspace. New messages follow when the cabin next loads, up to two minutes later.',
  fields: {
    title: 'Its name, on the panel.',
    conversations: '`[{ id, title }]`: conversation ids, each with the name it goes by here. Plain ids work too.',
    results: 'No longer written. A CSV an earlier game added `heard` lines to is still read, so what was heard then stays heard.',
    since: 'A date, `2026-12-01`. A conversation never heard here counts as new only for messages after it. Without it, any message counts.',
    me: 'A person’s `@handle`: when the last message is theirs, it isn’t new.',
  },
  example: {
    type: 'answerphone',
    title: 'Messages',
    since: '2026-01-15',
    conversations: [
      { id: 'conv-study-1', title: 'Exercise of the day' },
      { id: 'conv-reading-1', title: 'The long novel' },
      { id: 'conv-reading-3', title: 'Poems' },
    ],
  },
  read(o, refuse) {
    if (!Array.isArray(o.conversations)) return null;
    const conversations = o.conversations.flatMap((c): Recording[] => {
      if (typeof c === 'string' && c.trim()) return [{ id: c.trim() }];
      if (isObj(c) && str(c.id)) return [{ id: str(c.id)!.trim(), title: str(c.title) }];
      return [];
    });
    if (!conversations.length) return refuse('An answerphone needs `conversations`: a list of conversation ids.');
    return { title: str(o.title), conversations, since: date(o.since), me: str(o.me), results: str(o.results) };
  },
  attention: (w, mine) => {
    const n = mine?.length ? heardThisVisit(w, mine).count : w.count;
    return n ? `${n} new` : null;
  },
  hydrate: {
    calls: (w) => [
      ...w.conversations.map((c) => ({ op: 'conversations.listMessages', args: { id: c.id, limit: 1, order: 'desc', maxBytes: 4096 } })),
      ...(w.results ? [resultsCall(w.results)] : []),
    ],
    apply(w, results, ctx) {
      // When each conversation was last heard: what the game remembers for this player, and any `heard` line an earlier game wrote.
      const heard = new Map<string, number>();
      for (const c of w.conversations) {
        const kept = ctx.memory?.[heardKey(c.id)];
        const t = typeof kept === 'string' ? Date.parse(kept) : NaN;
        if (!Number.isNaN(t)) heard.set(c.id, t);
      }
      if (w.results) {
        for (const l of parseResults(unwrap<{ content: string | null }>(results[w.conversations.length])?.content)) {
          const t = Date.parse(l.date);
          if (l.result === HEARD && !Number.isNaN(t) && t > (heard.get(l.item) ?? 0)) heard.set(l.item, t);
        }
      }
      const since = w.since ? Date.parse(w.since) : 0;
      const me = handle(w.me);
      const conversations = w.conversations.map((c, i): Recording => {
        const got = unwrap<{ messages: Array<{ createdAt?: string; author?: string | null; body?: string | null }> }>(results[i]);
        if (!got) ctx.warn(`The answerphone couldn't read the conversation ${c.id}.`);
        const m = got?.messages[0];
        if (!m?.createdAt) return { ...c, fresh: false };
        const at = Date.parse(m.createdAt);
        const mine = !!me && handle(m.author) === me;
        const preview = (m.body ?? '').replace(/[#*_`>[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
        return { ...c, last: m.createdAt, by: m.author ?? undefined, preview, fresh: !mine && at > Math.max(heard.get(c.id) ?? 0, since) };
      });
      return [{ ...w, conversations, count: conversations.filter((c) => c.fresh).length }];
    },
    remembers: true,
  },
});
