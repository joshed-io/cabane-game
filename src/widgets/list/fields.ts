import { defineWidget, isObj, str } from '../kit';

export type ListItem = string | { text: string; detail?: string; done?: boolean };
export type ListBody = { title?: string; items: ListItem[] };

export default defineWidget<ListBody>({
  type: 'list',
  mount: 'wall',
  label: 'List',
  verb: 'Read',
  top: 0.55,
  about: 'A plain checklist on the wall. Its first six lines are written on the sheet.',
  fields: { title: 'Written at the top.', items: 'Strings, or `{ text, detail, done }`. `done` ticks and strikes it.' },
  example: { type: 'list', title: 'This week', items: [{ text: 'Verbs of movement', done: true }, 'A radio programme', { text: 'Mock test', detail: 'Forty questions, timed.' }] },
  read(o) {
    if (!Array.isArray(o.items)) return null;
    const items = o.items.flatMap((it): ListItem[] => {
      if (typeof it === 'string') return [it];
      if (isObj(it) && str(it.text)) return [{ text: str(it.text)!, detail: str(it.detail), done: it.done === true }];
      return [];
    });
    return { title: str(o.title), items };
  },
});
