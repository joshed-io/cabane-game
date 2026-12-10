import { listAsks, type Ask } from '../../source/api';
import type { MailboxBody } from './fields';
import { Loading, useAsync, useGameContext, when, type PanelProps } from '../../ui/kit';

export default function MailboxPanel({ widget }: PanelProps<MailboxBody>) {
  const { source } = useGameContext();
  const state = useAsync(() => listAsks(source, widget.target), [widget.id]);
  const base = source.workspace.url;
  return (
    <Loading state={state} empty="Nothing is waiting on you.">
      {(asks: Ask[]) => (
        <ul className="rows letters">
          {asks.map((a) => (
            <li key={a.id}>
              <div className="letter">
                {a.questions.map((q, i) => (
                  <span key={i} className="row-title">
                    {q}
                  </span>
                ))}
                <span className="row-meta">
                  {a.asker?.name ?? a.asker?.handle ?? 'An agent'} · {when(a.createdAt)} · in {a.conversationTitle ?? 'a conversation'}
                </span>
                {base && (
                  <a className="out" href={`${base}?chat=1&chatConversation=${a.conversationId}&chatMessage=${a.messageId}`} target="_blank" rel="noopener noreferrer">
                    Answer in Cabane ↗
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Loading>
  );
}
