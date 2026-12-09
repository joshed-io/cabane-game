import { createContext, useContext } from 'react';
import type { Source } from '../source/types';
import type { Layout } from '../world/layout';
import type { World } from '../world/schema';

export type GameContext = { source: Source; world: World; layout: Layout };

export const Ctx = createContext<GameContext | null>(null);

export function useGameContext(): GameContext {
  const c = useContext(Ctx);
  if (!c) throw new Error('No game here.');
  return c;
}

/** A link into the Cabane app, or null when the source has no address (the demo). */
export function cabaneLink(source: Source, target: { conversation?: string; file?: string }): string | null {
  const base = source.workspace.url;
  if (!base) return null;
  if (target.conversation) return `${base}?chat=1&chatConversation=${encodeURIComponent(target.conversation)}`;
  if (target.file) return `${base}/files/${target.file.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
  return base;
}
