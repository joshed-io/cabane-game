import type { Place, Room, Thing } from '../src/world/schema';
export const epsilon: number;
export function nearest(room: Room, things: Thing[], kind: string, place: Place, skip?: string): Place | undefined;
export type Space = Room & { doors: [string,number][]; len?: number; side?: 'north'|'south'; start?: number };
export function spaces(rooms: Room[]): Map<string, Space>;
export function obstruction(room: Room, kind: string, place: Place): string;
