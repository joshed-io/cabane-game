import { defineWidget, str } from '../kit';

export type EaselBody = { title?: string; path: string };

export default defineWidget<EaselBody>({
  type: 'easel',
  // It was `page` while it meant a Cabane room's page.
  aliases: ['page'],
  mount: 'floor',
  radius: 0.45,
  label: 'Easel',
  verb: 'Look at',
  top: 1.7,
  about: 'An easel with a sketch on it, standing for a file the game doesn’t draw, such as an HTML page. Opening it links out to the file in Cabane.',
  fields: { path: 'The workspace path it links to.', title: 'Its name.' },
  example: { type: 'easel', title: 'The reading list, as a page', path: '/rooms/reading/index.html' },
  read(o) {
    const path = str(o.path) ?? str(o.file);
    if (!path) return null;
    return { title: str(o.title), path };
  },
});
