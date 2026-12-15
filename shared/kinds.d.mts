export type Shape = 'list' | 'words' | 'number' | 'series' | 'pictures' | 'pages' | 'feed' | 'question';
export const kinds: Record<
  string,
  { requires?: string[]; legacyShape?: Shape; shape: Shape | null; surfaces: string[]; footprint: [number, number] }
>;
export const styles: string[], rooms: string[], walls: string[];
export function shapeOf(kind: string, content?: { points?: unknown } | null): Shape | null;
