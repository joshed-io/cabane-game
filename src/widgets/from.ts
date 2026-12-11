import type { OpCall, OpResult } from '../source/types';
import { isObj, parseCsv, str, unwrap, type FileRow, type Obj } from './kit';

// `from`: where in this workspace a widget finds what it shows.
//
// A widget has an opinion about the SHAPE of what it shows: a list of items
// that can be ticked, lines someone wrote, dated pages, rows. It has none
// about where that lives. The level says where, with one field:
//
//   "from": { "file": "/health/morning.md" }                    a Markdown file (a `.csv` is read as rows)
//   "from": { "file": "/health/routines.md", "section": "Morning" }   the part of it under one heading
//   "from": { "file": "/todo.md", "item": "Renew the passport" }      one line of it
//   "from": { "folder": "/notes", "pattern": "{yyyy}/{mm}/{yyyy}-{mm}-{dd}.md" }
//   "from": { "tasks": { "board": "AD", "tag": "this-week" } }  a board's open tasks
//   "from": { "task": "AD91" }                                  one task
//
// This file reads each of those into each shape, and src/widgets/change.ts
// writes a change back to where it came from. Both are shared: a source added
// here serves every widget that wants the shape.
//
// Plain TypeScript, and it runs in Node (the tests, check-level).

export type From =
  | { kind: 'file'; file: string; section?: string; item?: string }
  | { kind: 'csv'; file: string; columns?: Record<string, string> }
  | { kind: 'folder'; folder: string; pattern: string }
  | { kind: 'tasks'; board: string; tag?: string }
  | { kind: 'task'; task: string };

export const DEFAULT_PATTERN = '{yyyy}-{mm}-{dd}.md';

const path = (v: unknown): string | undefined => {
  const s = str(v)?.trim();
  return s && s.startsWith('/') ? s.replace(/\/+$/, '') || '/' : undefined;
};

/** What a level wrote in `from`, or undefined when it can't be read as one. A bare path is a file. */
export function readFrom(v: unknown): From | undefined {
  if (typeof v === 'string') return readFrom({ file: v });
  if (!isObj(v)) return undefined;
  const file = path(v.file) ?? path(v.csv);
  if (file) {
    if (/\.csv$/i.test(file) || v.csv !== undefined) {
      const columns = isObj(v.columns) ? Object.fromEntries(Object.entries(v.columns).flatMap(([k, h]) => (str(h) ? [[k, str(h)!]] : []))) : undefined;
      return { kind: 'csv', file, ...(columns && Object.keys(columns).length ? { columns } : {}) };
    }
    const section = str(v.section)?.trim();
    const item = str(v.item)?.trim();
    return { kind: 'file', file, ...(section ? { section } : {}), ...(item ? { item } : {}) };
  }
  const folder = path(v.folder);
  if (folder) return { kind: 'folder', folder, pattern: str(v.pattern)?.trim().replace(/^\/+/, '') || DEFAULT_PATTERN };
  if (isObj(v.tasks) || typeof v.tasks === 'string') {
    const t = isObj(v.tasks) ? v.tasks : { board: v.tasks };
    const board = (str(t.board) ?? str(t.boardPrefix))?.trim();
    const tag = str(t.tag)?.trim();
    return board ? { kind: 'tasks', board, ...(tag ? { tag } : {}) } : undefined;
  }
  const task = (str(v.task) ?? str(v.reference))?.trim();
  if (task) return { kind: 'task', task };
  return undefined;
}

/** A source in a few words, for a panel's small print and a note to the level's author. */
export function fromLabel(from: From): string {
  switch (from.kind) {
    case 'file':
      return `${from.file}${from.section ? `, under “${from.section}”` : ''}`;
    case 'csv':
      return from.file;
    case 'folder':
      return `${from.folder}/${from.pattern}`;
    case 'tasks':
      return `the open tasks on ${from.board}${from.tag ? ` tagged ${from.tag}` : ''}`;
    case 'task':
      return `the task ${from.task}`;
  }
}

/** The file whose change changes what the widget shows, when the source is one: the running game watches it. */
export const watchOf = (from: From | undefined): string[] => (from && (from.kind === 'file' || from.kind === 'csv') ? [from.file] : []);

const PAGE = 23 * 1024;
const readCall = (file: string): OpCall => ({ op: 'files.read', args: { path: file, maxBytes: PAGE } });
const problemOf = (r: OpResult | undefined, what: string): string => (!r ? `${what} wasn't read.` : r.ok ? '' : r.error.kind === 'not_found' ? `There is nothing at ${what}.` : `${what} couldn't be read: ${r.error.message}`);

// ---- Markdown: the lines of a list --------------------------------------------------------

/** One line of a Markdown list. */
export type MdItem = {
  /** What names it: its text with the markup taken off, and ` (2)` on a second line saying the same. */
  id: string;
  /** Its text as written, markup and all. */
  text: string;
  /** A `- [ ]` line has a box; a plain `- ` line has none. */
  box: boolean;
  done: boolean;
  /** Its line in the file, from 0. */
  line: number;
};

/** Inline Markdown as plain words: `**bold**`, `[a link](there)` and the like, without the marks. */
export const plain = (md: string): string =>
  md
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|[\s(])[*_]([^*_]+)[*_](?=$|[\s).,;:!?])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BOX = /^(\s*)(?:[-*+]|\d+[.)])\s+\[( |x|X)\]\s+(.*?)\s*$/;
const BULLET = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*?)\s*$/;
const same = (a: string, b: string) => plain(a).toLowerCase() === plain(b).toLowerCase();

/** The lines `[start, end)` a section covers: the whole file, or what is under the heading named. Null when there is no such heading. */
export function sectionRange(lines: string[], section?: string): [number, number] | null {
  let start = 0;
  // A leading properties block is not part of the text.
  if (lines[0]?.trim() === '---') {
    const close = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (close > 0) start = close + 1;
  }
  if (!section) return [start, lines.length];
  let fenced = false;
  for (let i = start; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i]!)) fenced = !fenced;
    const h = fenced ? null : HEADING.exec(lines[i]!);
    if (!h || !same(h[2]!, section)) continue;
    let end = lines.length;
    let inner = false;
    for (let j = i + 1; j < lines.length; j++) {
      if (/^\s*(```|~~~)/.test(lines[j]!)) inner = !inner;
      const next = inner ? null : HEADING.exec(lines[j]!);
      if (next && next[1]!.length <= h[1]!.length) {
        end = j;
        break;
      }
    }
    return [i + 1, end];
  }
  return null;
}

/** The list lines of a Markdown text, or of one section of it. Null when the section isn't there. */
export function mdItems(text: string, section?: string): MdItem[] | null {
  const lines = text.split('\n');
  const range = sectionRange(lines, section);
  if (!range) return null;
  const items: MdItem[] = [];
  const seen = new Map<string, number>();
  let fenced = false;
  for (let i = range[0]; i < range[1]; i++) {
    const line = lines[i]!.replace(/\r$/, '');
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const box = BOX.exec(line);
    const bullet = box ? null : BULLET.exec(line);
    const written = box ? box[3]! : bullet ? bullet[2]! : '';
    const name = plain(written);
    if (!name) continue;
    const n = (seen.get(name.toLowerCase()) ?? 0) + 1;
    seen.set(name.toLowerCase(), n);
    items.push({ id: n === 1 ? name : `${name} (${n})`, text: written, box: !!box, done: !!box && box[2] !== ' ', line: i });
  }
  return items;
}

/** The line as it reads once ticked or unticked. */
export const tickedLine = (line: string, done: boolean): string => line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)( |x|X)(\])/, `$1${done ? 'x' : ' '}$3`);

/** The item a name points at: by its id, or by its words whatever their case. */
export const findItem = <T extends { id: string }>(items: T[], name: string): T | undefined => items.find((i) => i.id === name) ?? items.find((i) => same(i.id, name));

// ---- ticks: a list of items that can be ticked ------------------------------------------------

/** One item that can be ticked, wherever it lives. */
export type Tick = {
  /** What names it in its source: a list line's words, a task's reference. */
  id: string;
  text: string;
  detail?: string;
  done: boolean;
  /** A workspace file that goes with it: a task's description. */
  file?: string;
};

export type Ticks = { items: Tick[]; problem?: string };

/** Whether an item from this source can be unticked again. A closed task can't be opened again from the game. */
export const canUntick = (from: From): boolean => from.kind === 'file';

/** Whether a tick here does something bigger than marking a line, which a panel asks about first. */
export const tickCloses = (from: From): boolean => from.kind === 'tasks' || from.kind === 'task';

type TaskRow = { reference?: string; title?: string; state?: string; descriptionPath?: string };
const taskTick = (t: TaskRow, fallback = ''): Tick => ({ id: t.reference ?? fallback, text: t.title ?? t.reference ?? fallback, done: !!t.state && t.state !== 'open', ...(t.descriptionPath ? { file: t.descriptionPath } : {}) });

/** The reads that give a source's tickable items. */
export function ticksCalls(from: From): OpCall[] {
  switch (from.kind) {
    case 'file':
      return [readCall(from.file)];
    case 'tasks':
      return [{ op: 'tasks.list', args: { boardPrefix: from.board, state: 'open', limit: 50, maxBytes: PAGE, ...(from.tag ? { tagNames: [from.tag] } : {}) } }];
    case 'task':
      return [{ op: 'tasks.read', args: { reference: from.task } }];
    default:
      return [];
  }
}

/** A source's tickable items, from what `ticksCalls` read. */
export function ticksOf(from: From, results: Array<OpResult | undefined>): Ticks {
  const r = results[0];
  switch (from.kind) {
    case 'file': {
      const content = unwrap<{ content: string | null }>(r)?.content;
      if (typeof content !== 'string') return { items: [], problem: problemOf(r, from.file) || `There is nothing at ${from.file}.` };
      const all = mdItems(content, from.section);
      if (!all) return { items: [], problem: `${from.file} has no heading “${from.section}”.` };
      const boxes = all.filter((i) => i.box).map((i): Tick => ({ id: i.id, text: plain(i.text), done: i.done }));
      if (from.item) {
        const one = findItem(boxes, from.item);
        return one ? { items: [one] } : { items: [], problem: `${fromLabel(from)} has no \`- [ ]\` line saying “${from.item}”.` };
      }
      return boxes.length ? { items: boxes } : { items: [], problem: `${fromLabel(from)} has no \`- [ ]\` lines.` };
    }
    case 'tasks': {
      const got = unwrap<{ tasks: TaskRow[] }>(r);
      if (!got) return { items: [], problem: problemOf(r, `The board ${from.board}`) || `The board ${from.board} wasn't read.` };
      return { items: got.tasks.filter((t) => t.reference).map((t) => taskTick(t)) };
    }
    case 'task': {
      const got = unwrap<{ task: TaskRow }>(r);
      if (!got?.task) return { items: [], problem: problemOf(r, `The task ${from.task}`) || `The task ${from.task} wasn't read.` };
      return { items: [taskTick(got.task, from.task)] };
    }
    case 'csv':
      return { items: [], problem: `${from.file} is a table: its rows can be shown, not ticked.` };
    case 'folder':
      return { items: [], problem: `${from.folder} is a folder: its files can be shown, not ticked.` };
  }
}

// ---- lines: things written one after another, each with when ---------------------------------

/** One written line: when (`2026-12-11T14:02`, on the writer's own clock), and what. */
export type Line = { date: string; text: string };
export type Lines = { lines: Line[]; problem?: string };

const STAMPED = /^[-*+]\s+\*\*(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})\*\*\s?(.*)$/;

const two = (n: number) => String(n).padStart(2, '0');

/** A moment as it is stamped on a line: `2026-12-11 14:02`, on this device's clock. */
export const stamp = (at: number | Date = Date.now()): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** What is added to the file for one written line: a list item stamped with when, later lines of it indented under it. */
export const stampedLine = (text: string, at: number | Date = Date.now()): string => `- **${stamp(at)}** ${text.replace(/\r\n?/g, '\n').split('\n').join('\n  ')}`;

/** The stamped lines of a Markdown text, oldest first. Anything else in the file is left alone. */
export function parseLines(text: string): Line[] {
  const out: Line[] = [];
  let open: Line | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const m = STAMPED.exec(line);
    if (m) {
      open = { date: `${m[1]}T${m[2]}`, text: m[3]! };
      out.push(open);
    } else if (open && /^ {2,}\S/.test(line)) open.text += `\n${line.replace(/^ {2}/, '')}`;
    else if (line.trim() !== '') open = null;
  }
  return out;
}

export const linesCalls = (from: From): OpCall[] => (from.kind === 'file' ? [readCall(from.file)] : []);

/** The lines written in a source, oldest first. A file that isn't there yet holds none. */
export function linesOf(from: From, results: Array<OpResult | undefined>): Lines {
  if (from.kind !== 'file') return { lines: [], problem: `Lines are kept in a Markdown file; ${fromLabel(from)} isn't one.` };
  const r = results[0];
  if (r && !r.ok && r.error.kind !== 'not_found') return { lines: [], problem: problemOf(r, from.file) };
  return { lines: parseLines(unwrap<{ content: string | null }>(r)?.content ?? '') };
}

// ---- pages: one file a day, laid out the workspace's own way ---------------------------------

/** A day as `2026-12-11`, on this device's calendar. */
export const dayKey = (at: number | Date = Date.now()): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

/** A pattern with a day put in: `{yyyy}`, `{yy}`, `{mm}`, `{m}`, `{dd}`, `{d}`. */
export function fillDay(pattern: string, day: string): string {
  const [y = '', m = '', d = ''] = day.split('-');
  const parts: Record<string, string> = { yyyy: y, yy: y.slice(2), mm: m, m: String(Number(m)), dd: d, d: String(Number(d)) };
  return pattern.replace(/\{(yyyy|yy|mm|m|dd|d)\}/gi, (_, k: string) => parts[k.toLowerCase()] ?? '');
}

/** Where a day's page is, in a folder of dated pages. */
export const pagePath = (from: { folder: string; pattern: string }, day: string): string => `${from.folder === '/' ? '' : from.folder}/${fillDay(from.pattern, day)}`;

/** The days of a month, `2026-12`, each as `2026-12-01`. */
export function daysOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return [];
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${y}-${two(m)}-${two(i + 1)}`);
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/')) || '/';

/** The folders a month's pages are in: usually one. */
const monthDirs = (from: { folder: string; pattern: string }, month: string): string[] => [...new Set(daysOfMonth(month).map((d) => dirOf(pagePath(from, d))))];

/** The reads that say which days of a month have a page: one listing per folder the month's pages are in. */
export const monthCalls = (from: { folder: string; pattern: string }, month: string): OpCall[] => monthDirs(from, month).map((dir) => ({ op: 'files.list', args: { path: dir, maxBytes: PAGE } }));

/** The days of a month that have a page, from what `monthCalls` read. A folder that isn't there has none. */
export function monthDays(from: { folder: string; pattern: string }, month: string, results: Array<OpResult | undefined>): Set<string> {
  const there = new Set<string>();
  for (const r of results) for (const f of unwrap<{ files: FileRow[] }>(r)?.files ?? []) there.add(f.path);
  return new Set(daysOfMonth(month).filter((d) => there.has(pagePath(from, d))));
}

/** A page's text without a leading properties block. */
export const pageText = (text: string): string => text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');

// ---- rows: a list read in for any widget's list field ----------------------------------------

/** A CSV's rows as records by its header. `columns` names a field after a header: `{ "value": "kg" }`. */
export function csvRows(text: string, columns?: Record<string, string>): Obj[] {
  const [header, ...records] = parseCsv(text);
  if (!header) return [];
  const names = header.map((h) => h.trim());
  return records.map((cells) => {
    const row: Obj = {};
    names.forEach((n, i) => {
      if (n) row[n] = cells[i] ?? '';
    });
    for (const [field, from] of Object.entries(columns ?? {})) if (from in row) row[field] = row[from];
    return row;
  });
}

const IMAGE = /^image\//;
const LEADING_DAY = /^(\d{4}-\d{2}-\d{2})/;

/** The reads that give a source as a list of rows. */
export function rowsCalls(from: From): OpCall[] {
  switch (from.kind) {
    case 'file':
    case 'csv':
      return [readCall(from.file)];
    case 'folder':
      return [{ op: 'files.list', args: { path: from.folder, maxBytes: PAGE } }];
    default:
      return ticksCalls(from);
  }
}

/**
 * A source as rows, for a widget's list field. Each row carries the names
 * widgets already read: a list line is `{ text, done }`, a task `{ id, text,
 * title, file }`, a file in a folder `{ title, file, image, date }`, and a CSV's
 * row is its columns.
 */
export function rowsOf(from: From, results: Array<OpResult | undefined>): { rows: Obj[]; problem?: string } {
  const r = results[0];
  switch (from.kind) {
    case 'csv': {
      const content = unwrap<{ content: string | null }>(r)?.content;
      if (typeof content !== 'string') return { rows: [], problem: problemOf(r, from.file) || `There is nothing at ${from.file}.` };
      return { rows: csvRows(content, from.columns) };
    }
    case 'file': {
      const content = unwrap<{ content: string | null }>(r)?.content;
      if (typeof content !== 'string') return { rows: [], problem: problemOf(r, from.file) || `There is nothing at ${from.file}.` };
      const all = mdItems(content, from.section);
      if (!all) return { rows: [], problem: `${from.file} has no heading “${from.section}”.` };
      const picked = from.item ? all.filter((i) => same(i.id, from.item!)) : all;
      return { rows: picked.map((i) => ({ id: i.id, text: plain(i.text), title: plain(i.text), ...(i.box ? { done: i.done } : {}) })) };
    }
    case 'folder': {
      const got = unwrap<{ files: FileRow[] }>(r);
      if (!got) return r && !r.ok && r.error.kind === 'not_found' ? { rows: [], problem: `There is no folder at ${from.folder}.` } : { rows: [], problem: problemOf(r, from.folder) };
      return {
        rows: [...got.files]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => {
            const title = f.name.replace(/\.[^.]+$/, '');
            const day = LEADING_DAY.exec(f.name)?.[1];
            return { id: f.path, title, text: title, name: f.name, file: f.path, ...(IMAGE.test(f.mime) ? { image: f.path } : {}), ...(day ? { date: day } : {}) };
          }),
      };
    }
    default: {
      const t = ticksOf(from, results);
      return { rows: t.items.map((i) => ({ id: i.id, text: i.text, title: i.text, done: i.done, ...(i.file ? { file: i.file } : {}) })), ...(t.problem ? { problem: t.problem } : {}) };
    }
  }
}
