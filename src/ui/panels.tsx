import type { ComponentType } from 'react';
import { CRATE, folderOf } from '../widgets/registry';
import type { Widget } from '../world/schema';
import type { PanelProps } from './kit';

// What opens when the player uses a widget is in its own folder,
// src/widgets/<type>/panel.tsx, found here by itself. The world shows that
// something is there; the panel is where it's read.

const panels = import.meta.glob<{ default: ComponentType<PanelProps<any>> }>('../widgets/*/panel.tsx', { eager: true });
const PANEL = new Map(Object.entries(panels).map(([key, mod]) => [folderOf(key), mod.default]));

export function Panel({ widget }: { widget: Widget }) {
  const View = PANEL.get(widget.type) ?? PANEL.get(CRATE)!;
  return <View widget={widget} />;
}
