import type { PosterBody } from './fields';
import { CabaneLink, Markdown, WorkspaceImage, cabaneLink, useGameContext, type PanelProps } from '../../ui/kit';

export default function PosterPanel({ widget }: PanelProps<PosterBody>) {
  const { source } = useGameContext();
  return (
    <>
      <WorkspaceImage path={widget.image} alt={widget.title} />
      {widget.line && <p><b>{widget.line}</b></p>}
      {widget.detail && <Markdown text={widget.detail} />}
      {widget.image.startsWith('/') && <CabaneLink to={cabaneLink(source, { file: widget.image })}>Open the picture in Cabane</CabaneLink>}
    </>
  );
}
