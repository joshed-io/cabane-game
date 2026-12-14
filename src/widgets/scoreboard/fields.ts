export type Figure = { value: string; label: string; unit?: string; detail?: string };

export type ScoreboardBody = { title?: string; figures: Figure[]; detail?: string };
