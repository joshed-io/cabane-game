import { defineWidget, isObj, num, str } from '../kit';

export type QuizQuestion = { prompt: string; image?: string; options: string[]; answer: number; explain?: string };
export type QuizBody = { title?: string; questions: QuizQuestion[]; results?: string };

export default defineWidget<QuizBody>({
  type: 'quiz',
  mount: 'floor',
  radius: 0.5,
  label: 'Quiz',
  verb: 'Take',
  top: 1.55,
  about: 'A plinth with questions to answer. With `results`, each answer is added to that file.',
  fields: {
    title: 'The quiz’s name.',
    questions: '`[{ prompt, options, answer, explain, image }]`. `answer` is the index of the right option, from 0.',
    results: 'A CSV path: `right` or `wrong: <the option picked>`.',
  },
  example: { type: 'quiz', title: 'Highway code', questions: [{ prompt: 'A triangular sign with a red border means…', options: ['An obligation', 'A danger ahead', 'A prohibition'], answer: 1, explain: 'Triangles warn.' }] },
  read(o) {
    if (!Array.isArray(o.questions)) return null;
    const questions = o.questions.flatMap((q): QuizQuestion[] => {
      if (!isObj(q) || !str(q.prompt) || !Array.isArray(q.options)) return [];
      const options = q.options.filter((x): x is string => typeof x === 'string');
      const answer = num(q.answer);
      if (options.length < 2 || answer === undefined || answer < 0 || answer >= options.length) return [];
      return [{ prompt: str(q.prompt)!, image: str(q.image), options, answer, explain: str(q.explain) }];
    });
    if (!questions.length) return null;
    return { title: str(o.title), questions, results: str(o.results) };
  },
});
