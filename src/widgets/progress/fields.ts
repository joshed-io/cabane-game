export type ProgressBody = { value: number; goal: number; unit?: string; colour?: string; detail?: string };

/** `34 of 50 km`, as the wall and the panel write it. */
export const fmt = (v: number): string => (Number.isInteger(v) ? v.toLocaleString() : (Math.round(v * 10) / 10).toLocaleString());
export const ofGoal = (w: ProgressBody): string => `${fmt(w.value)} of ${fmt(w.goal)}${w.unit ? ` ${w.unit}` : ''}`;
export const share = (w: ProgressBody): number => (w.goal > 0 ? Math.max(0, w.value / w.goal) : 0);
