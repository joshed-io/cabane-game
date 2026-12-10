import { defineWidget, isObj, str } from '../kit';

export type Flashcard = { front: string; back: string; image?: string; hint?: string };
export type FlashcardsBody = { title?: string; cards: Flashcard[]; results?: string };

export default defineWidget<FlashcardsBody>({
  type: 'flashcards',
  mount: 'floor',
  radius: 0.5,
  label: 'Flashcards',
  verb: 'Practise',
  top: 1.45,
  about: 'A lectern with a deck. Each card is turned over and marked known or again; with `results`, each answer is added to that file.',
  fields: {
    title: 'The deck’s name.',
    cards: '`[{ front, back, hint, image }]`. `front` and `back` are needed.',
    results: 'A CSV path: `date,widget,item,result` lines, `known` or `again`.',
  },
  example: { type: 'flashcards', title: "Today's words", cards: [{ front: 'la cabane', back: 'the cabin, the hut', hint: 'Where you are standing.' }, { front: 'le couloir', back: 'the corridor, the hall' }] },
  read(o) {
    if (!Array.isArray(o.cards)) return null;
    const cards = o.cards.flatMap((c): Flashcard[] => (isObj(c) && str(c.front) && str(c.back) ? [{ front: str(c.front)!, back: str(c.back)!, image: str(c.image), hint: str(c.hint) }] : []));
    if (!cards.length) return null;
    return { title: str(o.title), cards, results: str(o.results) };
  },
});
