export type Shape = 'list' | 'words' | 'number' | 'series' | 'pictures' | 'pages' | 'feed' | 'question';
export const kinds: Record<string, { shape: Shape | null; surfaces: string[]; footprint: [number, number] }>;
export const styles: string[], rooms: string[], walls: string[];
