import type { SignBody } from './fields';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function SignPanel({ widget }: PanelProps<SignBody>) {
  return (
    <>
      <p className="sign-text">{widget.text}</p>
      {widget.detail && <Markdown text={widget.detail} />}
    </>
  );
}
