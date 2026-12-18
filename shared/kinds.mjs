// Shared by the world service and the renderer. Footprints in metres,
// at size one, including a table where an object brings its own.
export const walls = ['back', 'left', 'right', 'front', 'end'];
export const styles = ['cabin', 'gallery', 'study', 'stone', 'workshop', 'parlour'];
export const rooms = ['room', 'study', 'gallery'];
export const kinds = {};
function group(shape, names, width, height, surfaces = walls) {
  for (const name of names.split(' ')) kinds[name] = { shape, surfaces, footprint: [width, height] };
}
const floor = ['floor'];
group('words', 'sign note poster chalkboard slate', 1.4, 1);
group('words', 'easel', 1, 0.8, floor);
group('list', 'list board checklist timeline', 1.5, 1.3);
group('list', 'tray calendar', 1, 0.8, floor);
group('number', 'gauge progress', 1.2, 0.8);
group('number', 'jar', 1, 0.8, floor);
group('series', 'chart month scoreboard', 1.6, 1.2);
group('pictures', 'painting gallery', 1.6, 1.2);
group('pictures', 'frame photobook', 1, 0.8, floor);
group('pages', 'book documents diary', 1, 0.8, floor);
group('feed', 'mailbox', 1.2, 1);
group('feed', 'answerphone journal', 1, 0.8, floor);
group('question', 'choice', 1.4, 1);
group('question', 'quiz flashcards', 1, 0.8, floor);
group(null, 'clock', 0.6, 0.6);
group(null, 'window bookshelf', 1.6, 2);
group(null, 'timer lamp plant tree rock flowers lamppost', 1, 1, floor);
group(null, 'table bench hedge', 1.6, 0.8, floor);
group(null, 'rug', 2, 1.4, floor);

// Append to preserve existing library room ids.
group('list', 'upcoming', 1.5, 1.3);
group('words', 'card', 1.2, 1.5);
kinds.timer.shape = 'duration';
export const signLooks = ['plaque', 'banner', 'chalk', 'neon'];
export const catalogue = Object.keys(kinds).filter(k => !['poster','chalkboard','journal'].includes(k));
kinds.month.shape = 'list';
kinds.month.legacyShape = 'series';
for (const kind of ['timeline', 'upcoming', 'month', 'calendar']) kinds[kind].requires = ['date'];
export function shapeOf(kind, content) {
  return (content?.points && kinds[kind].legacyShape) || kinds[kind].shape;
}
