import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
export function Markdown({ text }: { text: string }) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }), {
        ALLOWED_TAGS: [
          'p',
          'strong',
          'em',
          'ul',
          'ol',
          'li',
          'pre',
          'code',
          'h1',
          'h2',
          'h3',
          'h4',
          'blockquote',
          'br',
          'hr',
          'a',
          'del',
          'table',
          'thead',
          'tbody',
          'th',
          'tr',
          'td',
        ],
        ALLOWED_ATTR: ['href'],
        ALLOWED_URI_REGEXP: /^https:\/\//i,
      }),
    [text],
  );
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
}
