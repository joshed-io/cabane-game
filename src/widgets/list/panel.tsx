import type { ListBody } from './fields';
import { type PanelProps } from '../../ui/kit';

export default function ListPanel({ widget }: PanelProps<ListBody>) {
  if (!widget.items.length) return <p className="muted">Nothing on the list.</p>;
  return (
    <ul className="checklist">
      {widget.items.map((item, i) => {
        const it = typeof item === 'string' ? { text: item, detail: undefined, done: false } : item;
        return (
          <li key={i} className={it.done ? 'done' : ''}>
            <span className="tick">{it.done ? '✓' : '·'}</span>
            <span>
              {it.text}
              {it.detail && <small>{it.detail}</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
