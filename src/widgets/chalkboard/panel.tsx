import type { ChalkboardBody } from './fields';
import { CabaneLink, Messages, cabaneLink, useGameContext, type PanelProps } from '../../ui/kit';

export default function ChalkboardPanel({ widget }: PanelProps<ChalkboardBody>) {
  const { source } = useGameContext();
  return (
    <>
      <Messages conversationId={widget.conversation} />
      <CabaneLink to={cabaneLink(source, { conversation: widget.conversation })}>Open the conversation in Cabane</CabaneLink>
    </>
  );
}
