import type { CrateBody } from '../../world/schema';
import { Markdown, type PanelProps } from '../../ui/kit';

export default function CratePanel({ widget }: PanelProps<CrateBody>) {
  return (
    <>
      {widget.why ? (
        <Markdown text={widget.why} />
      ) : (
        <p>
          The level lists a widget of type <code>{widget.originalType}</code>. This version of the game doesn't know how to draw that type, or the entry is missing a field it needs, so it's a crate.
        </p>
      )}
      <p>This is what the level says:</p>
      <pre>{JSON.stringify(widget.raw, null, 2)}</pre>
    </>
  );
}
