import type { JarBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function JarPanel({ widget }: PanelProps<JarBody>) {
  const left = widget.max - widget.value;
  return (
    <>
      <p className="big-number">
        {widget.value}
        <small>
          {' '}
          / {widget.max}
          {widget.unit ? ` ${widget.unit}` : ''}
        </small>
      </p>
      <p className="muted">{left > 0 ? `${left} more to fill it.` : 'Full.'}</p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
