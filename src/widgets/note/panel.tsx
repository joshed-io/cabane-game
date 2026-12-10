import { readText } from '../../source/api';
import type { NoteBody } from './fields';
import { CabaneLink, Loading, Markdown, cabaneLink, useAsync, useGameContext, type PanelProps } from '../../ui/kit';

export default function NotePanel({ widget }: PanelProps<NoteBody>) {
  const { source } = useGameContext();
  const state = useAsync(async () => widget.text ?? (widget.file ? await readText(source, widget.file) : null), [widget.id]);
  return (
    <>
      <Loading state={state} empty="Nothing is written here yet.">
        {(text) => <Markdown text={text ?? ''} />}
      </Loading>
      {widget.file && <CabaneLink to={cabaneLink(source, { file: widget.file })}>Open the file in Cabane</CabaneLink>}
    </>
  );
}
