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
