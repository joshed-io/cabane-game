import type { Place, Room, Thing } from '../src/world/schema';
export const epsilon: number;
export function nearest(room: Room, things: Thing[], kind: string, place: Place, skip?: string): Place | undefined;
