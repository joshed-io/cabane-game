import { type PanelProps } from '../../ui/kit';

/** A gallery is replaced by its paintings when the world loads: one that's still here found no pictures. */
export default function GalleryPanel({ widget }: PanelProps<{ folder?: string }>) {
  return <p className="muted">This gallery has no pictures{widget.folder ? <> in <code>{widget.folder}</code></> : null}.</p>;
}
