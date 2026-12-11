import { appendLine, readText } from '../source/api';
import { isNotFound, isRefusal, SourceError, type Source } from '../source/types';
import { fillDay, findItem, fromLabel, mdItems, pagePath, stampedLine, tickedLine, type From } from './from';

// Change: writing to the thing itself, where it lives.
//
// A widget never writes a path of its own choosing. It changes what its level
// pointed it at with `from`: a line of a Markdown file, the end of a file, a
// day's page, a task. Each change here is small and names exactly what it
// replaces, so something written elsewhere in the same file at the same moment
// is never lost: when the file moved under it, it reads again and tries again.
//
// These are every write the game makes to a workspace besides a line of
// results (src/ui/kit.tsx), and server/api.mjs allows exactly these operations.

/** What Cabane answers when the file was changed between the read and the write. */
const MOVED = ['find_not_found', 'find_not_unique', 'content_conflict'];

const refused = (message: string) => new SourceError({ kind: 'refused', code: 'cannot_change', message });

/**
 * The shortest run of lines round `index` that appears once in the text, with
 * that line replaced: what a find-and-replace needs to change one line and no
 * other, even when two lines say the same.
 */
export function lineEdit(text: string, index: number, replacement: string): { find: string; replace: string } {
  const lines = text.split('\n');
  let a = index;
  let b = index;
  for (;;) {
    const find = lines.slice(a, b + 1).join('\n');
    const first = text.indexOf(find);
    if (find !== '' && first >= 0 && text.indexOf(find, first + 1) < 0) {
      const replace = [...lines.slice(a, index), replacement, ...lines.slice(index + 1, b + 1)].join('\n');
      return { find, replace };
    }
    if (a === 0 && b === lines.length - 1) return { find: text, replace: [...lines.slice(0, index), replacement, ...lines.slice(index + 1)].join('\n') };
    if (b < lines.length - 1) b++;
    if (a > 0) a--;
  }
}

/** Ticks or unticks one `- [ ]` line of a Markdown file. */
async function tickLine(source: Source, from: Extract<From, { kind: 'file' }>, id: string, done: boolean): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const text = await readText(source, from.file);
    if (text === null) throw refused(`There is nothing at ${from.file}.`);
    const item = findItem((mdItems(text, from.section) ?? []).filter((i) => i.box), id);
    if (!item) throw refused(`${fromLabel(from)} no longer has a line saying “${id}”.`);
    if (item.done === done) return;
    const lines = text.split('\n');
    const edit = lineEdit(text, item.line, tickedLine(lines[item.line]!, done));
    try {
      await source.mutate('files.edit', { path: from.file, edits: edit });
      return;
    } catch (e) {
      // The file changed between the read and the write: look again.
      if (attempt < 3 && MOVED.some((name) => isRefusal(e, name))) continue;
      throw e;
    }
  }
}

/** Closes a task as done. Already closed counts as done. */
export async function closeTask(source: Source, reference: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const [r] = await source.batch([{ op: 'tasks.read', args: { reference } }]);
    if (!r?.ok) throw new SourceError(r?.error ?? { kind: 'internal_error', code: 'no_result', message: `The task ${reference} wasn't read.` });
    const task = (r.result as { task?: { state?: string; version?: number } }).task;
    if (!task) throw refused(`The task ${reference} wasn't read.`);
    if (task.state && task.state !== 'open') return;
    try {
      await source.mutate('tasks.close', { reference, kind: 'done', ifVersion: task.version ?? 0 });
      return;
    } catch (e) {
      if (attempt < 2 && (isRefusal(e, 'version_conflict') || isRefusal(e, 'conflict'))) continue;
      throw e;
    }
  }
}

/**
 * Ticks or unticks one item where it lives: a line of the file, or the task
 * itself. A task is closed by a tick and can't be opened again from here.
 */
export async function setTick(source: Source, from: From, id: string, done: boolean): Promise<void> {
  if (from.kind === 'file') return tickLine(source, from, id, done);
  if (from.kind === 'tasks' || from.kind === 'task') {
    if (!done) throw refused('A closed task is opened again in Cabane, not from here.');
    return closeTask(source, from.kind === 'task' ? from.task : id);
  }
  throw refused(`${fromLabel(from)} can't be ticked.`);
}

/**
 * Ticks exactly one line of a list and unticks the others, in one write: a pick
 * among the `- [ ]` lines of a file.
 */
export async function pickLine(source: Source, from: From, id: string): Promise<void> {
  if (from.kind !== 'file') throw refused(`${fromLabel(from)} isn't a list of lines to pick from.`);
  for (let attempt = 0; ; attempt++) {
    const text = await readText(source, from.file);
    if (text === null) throw refused(`There is nothing at ${from.file}.`);
    const boxes = (mdItems(text, from.section) ?? []).filter((i) => i.box);
    const picked = findItem(boxes, id);
    if (!picked) throw refused(`${fromLabel(from)} no longer has a line saying “${id}”.`);
    const lines = text.split('\n');
    const wrong = boxes.filter((i) => i.done !== (i === picked));
    if (!wrong.length) return;
    // One edit per line that changes, each naming its own line, sent together so they land as one.
    let working = text;
    const edits = wrong.map((i) => {
      const edit = lineEdit(working, i.line, tickedLine(lines[i.line]!, i === picked));
      working = working.replace(edit.find, () => edit.replace);
      return edit;
    });
    try {
      await source.mutate('files.edit', { path: from.file, edits });
      return;
    } catch (e) {
      if (attempt < 3 && MOVED.some((name) => isRefusal(e, name))) continue;
      throw e;
    }
  }
}

/**
 * Adds one written line to the end of a Markdown file, stamped with when. The
 * file is made, under `title`, when it isn't there. Nothing already in it is touched.
 */
export async function addLine(source: Source, from: From, text: string, options: { title?: string; at?: number } = {}): Promise<void> {
  if (from.kind !== 'file') throw refused(`${fromLabel(from)} isn't a file to write a line in.`);
  await appendLine(source, from.file, stampedLine(text, options.at), options.title ? `# ${options.title}\n` : undefined);
}

/**
 * Adds to a day's page in a folder of dated pages: to the end of the page, a
 * blank line after what is there, or as a new page (starting with `starts`,
 * when the level gives one) when the day has none yet.
 */
export async function addToPage(source: Source, from: From, day: string, text: string, starts?: string): Promise<void> {
  if (from.kind !== 'folder') throw refused(`${fromLabel(from)} isn't a folder of dated pages.`);
  const path = pagePath(from, day);
  const body = text.replace(/\r\n?/g, '\n').trim();
  try {
    await source.mutate('files.edit', { path, edits: { mode: 'appendLines', content: `\n${body}` } });
  } catch (e) {
    if (!isNotFound(e)) throw e;
    const head = starts ? `${fillDay(starts, day).replace(/\\n/g, '\n').trimEnd()}\n\n` : '';
    await source.mutate('files.write', { path, content: `${head}${body}\n` });
  }
}
