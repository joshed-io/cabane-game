import { defineWidget, str, unwrap } from '../kit';

export type MailboxBody = {
  /** Whose mail: a person's `@handle`. Without it, every open exchange in the workspace. */
  target?: string;
  /** How many exchanges are waiting. Set when the world loads, never by a level. */
  count?: number;
};

export default defineWidget<MailboxBody>({
  type: 'mailbox',
  mount: 'wall',
  label: 'Mailbox',
  verb: 'Check',
  top: 0.35,
  about: 'A letterbox for the exchanges waiting on someone. Its flag is up and it needs attention by itself when there are any.',
  fields: { target: 'A person’s `@handle`. Default: every open exchange.' },
  example: { type: 'mailbox' },
  read: (o) => ({ target: str(o.target) }),
  attention: (w) => (w.count ? `${w.count} waiting` : null),
  hydrate: {
    calls: (w) => [{ op: 'asks.list', args: { state: 'open', limit: 50, ...(w.target ? { target: w.target } : {}) } }],
    apply: (w, [asks]) => [{ ...w, count: unwrap<{ asks: unknown[] }>(asks)?.asks.length ?? 0 }],
  },
});
