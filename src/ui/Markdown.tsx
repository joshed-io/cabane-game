import { useEffect, useMemo, useRef } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { cabaneLink, useGameContext } from '../game/context';
import { imageBlob } from '../game/images';

// Text from the workspace, as Cabane writes it: GitHub-flavoured Markdown.
// It's made safe before it touches the page; workspace links open in Cabane.

marked.setOptions({ gfm: true, breaks: false });

export function Markdown({ text, className }: { text: string; className?: string }) {
  const { source } = useGameContext();
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false }) as string, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'] }), [text]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const made: string[] = [];
    let alive = true;
    for (const a of root.querySelectorAll('a')) {
      const href = a.getAttribute('href') ?? '';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (/^https?:\/\//i.test(href) || href.startsWith('mailto:')) continue;
      // A link inside the workspace: a conversation, a task, a file.
      const base = source.workspace.url;
      const to = href.startsWith('?') ? (base ? `${base}${href}` : null) : href.startsWith('/') ? cabaneLink(source, { file: href }) : null;
      if (to) a.href = to;
      else a.removeAttribute('href');
    }
    for (const img of root.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? '';
      if (!src.startsWith('/')) continue;
      img.removeAttribute('src');
      imageBlob(source, decodeURIComponent(src)).then(
        (blob) => {
          if (!alive) return;
          const url = URL.createObjectURL(blob);
          made.push(url);
          img.src = url;
        },
        () => img.replaceWith(document.createTextNode(`[image: ${img.alt || src}]`)),
      );
    }
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [html, source]);

  return <div ref={ref} className={`md ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
