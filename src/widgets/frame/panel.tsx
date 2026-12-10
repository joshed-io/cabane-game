import type { FrameBody } from './fields';
import { CabaneLink, Markdown, WorkspaceImage, cabaneLink, useGameContext, type PanelProps } from '../../ui/kit';

export default function FramePanel({ widget }: PanelProps<FrameBody>) {
  const { source } = useGameContext();
  return (
    <>
      <WorkspaceImage path={widget.image} alt={widget.label} />
      {widget.caption && <Markdown text={widget.caption} />}
      {widget.image.startsWith('/') && <CabaneLink to={cabaneLink(source, { file: widget.image })}>Open the file in Cabane</CabaneLink>}
    </>
  );
}
