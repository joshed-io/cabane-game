import { readDate, type Precision } from '../dates';

export type TimelineEvent = { date: string; text: string; detail?: string };

export type TimelineBody = { title?: string; events: TimelineEvent[]; detail?: string };

/** The events with their dates read, oldest first. */
export function dated(w: TimelineBody): Array<TimelineEvent & { at: Date; precision: Precision }> {
  return w.events
    .flatMap((e) => {
      const d = readDate(e.date);
      return d ? [{ ...e, at: d.date, precision: d.precision }] : [];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}
