import type { EaselBody } from './fields';
import { CabaneLink, cabaneLink, useGameContext, type PanelProps } from '../../ui/kit';

export default function EaselPanel({ widget }: PanelProps<EaselBody>) {
  const { source } = useGameContext();
  const link = cabaneLink(source, { file: widget.path });
  return (
    <>
      <p>
        This easel stands for <code>{widget.path}</code>. The game doesn't draw pages: it links out to them.
      </p>
      {link ? <CabaneLink to={link}>Open it in Cabane</CabaneLink> : <p className="muted">The demo has no Cabane to open it in.</p>}
    </>
  );
}
