export type ChartBody = {
  title?: string;
  values: number[];
  /** One per value, when given. */
  labels?: string[];
  unit?: string;
  draw: 'line' | 'bars';
  /** A level to reach, drawn as a dashed line. */
  goal?: number;
  detail?: string;
};
