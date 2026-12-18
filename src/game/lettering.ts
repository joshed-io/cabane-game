import { Lexer, type Token } from 'marked';

type Run = { text: string; bold: boolean; italic: boolean };
function inline(tokens: Token[], bold = false, italic = false): Run[] {
  return tokens.flatMap((t): Run[] => {
    if (t.type === 'html') return [];
    if ('tokens' in t && t.tokens) return inline(t.tokens, bold || t.type === 'strong', italic || t.type === 'em');
    return [
      {
        bold,
        italic,
        text: ('text' in t ? t.text : t.raw)
          .replace(/&amp;/g, '&')
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"'),
      },
    ];
  });
}

// Keep authored lines separate. Measure styled words at the actual canvas
// font, never using platform font metrics to decide a physical footprint.
export function letter(
  ctx: CanvasRenderingContext2D,
  text: string,
  family: string,
  x: number,
  y: number,
  width: number,
  height: number,
  max: number,
  min: number,
  left = false,
) {
  const source = text
    .slice(0, 2048)
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const heading = line.match(/^ *(#{1,6})\s+/)?.[1]?.length;
      const bullet = line.match(/^\s*([-*+]|\d+[.)])\s+/);
      const body = line.replace(/^ *#{1,6}\s+/, '').replace(/^\s*[-*+]\s+/, '• ');
      return { heading, bullet, runs: inline(Lexer.lexInline(body), !!heading) };
    });
  const centred = !left && source.length <= 2 && !source.some((s) => s.bullet) && text.length <= 55;
  type Word = { font: string; x: number; text: string };
  type Row = { words: Word[]; width: number; height: number };
  function wrap(px: number) {
    const rows: Row[] = [];
    let used = 0;
    for (const { heading, bullet, runs } of source) {
      const size = px * (heading === 1 ? 1.48 : heading ? 1.2 : 1);
      const lh = runs.length ? size * 1.22 : px * 0.6;
      const start = (indent: number): Row => {
        const row = { words: [], width: indent, height: lh };
        rows.push(row);
        used += lh;
        return row;
      };
      let row = start(0);
      for (const run of runs) {
        const font =
          (run.italic ? 'italic ' : '') +
          (run.bold || (centred && source.length === 1 && runs.length === 1 && !run.italic) ? 'bold ' : '') +
          size +
          'px ' +
          family;
        ctx.font = font;
        for (const part of run.text.match(/\s+|\S+/gu) ?? []) {
          if (used > height) break;
          const space = !part.trim();
          if (space && !row.words.length) continue;
          const length = ctx.measureText(part).width;
          if (!space && row.words.length && row.width + length > width) row = start(bullet ? px : 0);
          const pieces = length > width - row.width && !space ? Array.from(part) : [part];
          for (const piece of pieces) {
            const w = pieces.length === 1 ? length : ctx.measureText(piece).width;
            if (!space && row.width + w > width && row.words.length) row = start(0);
            if (used > height) break;
            if (!space) row.words.push({ font, text: piece, x: row.width });
            row.width += w;
          }
        }
      }
      if (used > height) break;
    }
    return { rows, used };
  }
  let px = max;
  let layout = wrap(px);
  while (layout.used > height && px > min) layout = wrap(--px);
  const { rows } = layout;
  let used = layout.used;
  if (used > height || text.length > 2048) {
    while (rows.length && used + px * 1.2 > height) used -= rows.pop()!.height;
    rows.push({ words: [{ font: 'bold ' + px + 'px ' + family, x: 0, text: '…' }], width: px, height: px * 1.2 });
    used += px * 1.2;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let top = y + (left ? 0 : (height - used) / 2);
  for (const row of rows) {
    const offset = centred ? (width - row.width) / 2 : 0;
    for (const word of row.words) {
      ctx.font = word.font;
      ctx.fillText(word.text, x + offset + word.x, top + row.height / 2);
    }
    top += row.height;
  }
}

// Titles are literal, even when the writing underneath is Markdown.
// Measure in face units so the same words fit in Retro and Smooth.
export function title(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number, max = 14, min = 6, wrapAll = false) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = text.trim().split(/\s+/);
  let lines: string[] = [];
  for (let px = max; px >= min; px--) {
    ctx.font = 'bold ' + px + 'px Arial, sans-serif';
    const fits = (s: string) => ctx.measureText(s).width <= width;
    const lh = px * 1.14;
    const limit = Math.max(1, Math.floor(height / lh));
    lines = [];
    let line = '';
    for (const word of words) {
      // Cards request the entire title. Break even a single long token.
      if (wrapAll && !fits(word)) {
        if (line) lines.push(line);
        line = '';
        for (const char of word) {
          if (!fits(line + char)) {
            lines.push(line);
            line = '';
          }
          line += char;
        }
        continue;
      }
      const next = line ? line + ' ' + word : word;
      if (line && !fits(next)) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (lines.length > limit || !lines.every(fits)) {
      if (px > min) continue;
      const end = lines.findIndex((l) => !fits(l));
      lines = lines.slice(0, Math.min(limit, end < 0 ? limit : end + 1));
      const last = lines.pop()!.split(' ');
      while (last.length && !fits(last.join(' ') + ' …')) last.pop();
      if (!last.length && !lines.length) {
        // An unbroken title still needs a recognizable start.
        const chars = Array.from(words[0]!);
        while (chars.length && !fits(chars.join('') + '…')) chars.pop();
        lines.push(chars.join('') + '…');
      } else lines.push(last.length ? last.join(' ') + ' …' : '…');
    }
    lines.forEach((s, i) => ctx.fillText(s, x + width / 2, y + height / 2 + (i - (lines.length - 1) / 2) * lh));
    break;
  }
  ctx.restore();
}
