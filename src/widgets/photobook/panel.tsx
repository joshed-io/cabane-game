import { useEffect, useMemo, useRef, useState } from 'react';
import { allLeaves, listAll, photoLeaves, strayCaptions, strayProblem, type Leaf, type PhotobookBody } from './fields';
import { pageImage, thumbImage } from './images';
import { CabaneLink, Markdown, cabaneLink, useAsync, useGameContext, type PanelProps } from '../../ui/kit';
import type { Source } from '../../source/types';

/** The page each book was left open at, for this visit: opening it again goes back there. */
const leftAt = new Map<string, number>();

/** The book's pages: what the world loaded, and, when its folder was too long for one listing, the rest once listed. */
function useLeaves(widget: PhotobookBody & { id: string }, source: Source) {
  const rest = useAsync(async () => (widget.partial && widget.folder ? listAll(source, widget.folder) : null), [widget.partial, widget.folder, source]);
  return useMemo(() => {
    const leaves = widget.leaves ?? widget.pages ?? [];
    const problems = [...(widget.problems ?? [])];
    if (!widget.partial) return { leaves, problems, listing: false };
    if (rest.status === 'loading') return { leaves, problems, listing: true };
    if (rest.status === 'error' || !rest.value) {
      problems.push(`${widget.folder} holds more photos than one listing gives, and the rest couldn't be listed: this book shows the first ${leaves.length}.`);
      return { leaves, problems, listing: false };
    }
    const { files, complete } = rest.value;
    if (!complete) problems.push(`Some photos in ${widget.folder} couldn't be listed: too many changed at the same moment.`);
    const stray = widget.captions ? strayCaptions(files, widget.notes ?? {}) : [];
    if (stray.length) problems.push(strayProblem(widget.captions!, stray));
    return { leaves: allLeaves(widget, photoLeaves(files, widget.notes)), problems, listing: false };
  }, [widget, rest]);
}

export default function PhotobookPanel({ widget }: PanelProps<PhotobookBody>) {
  const { source } = useGameContext();
  const { leaves, problems, listing } = useLeaves(widget, source);
  const n = leaves.length;
  const [at, setAtState] = useState(() => Math.min(leftAt.get(widget.id) ?? 0, Math.max(0, n - 1)));
  const [contents, setContents] = useState(false);
  const page = Math.min(at, Math.max(0, n - 1));
  const setAt = (i: number) => {
    const to = Math.max(0, Math.min(n - 1, i));
    leftAt.set(widget.id, to);
    setAtState(to);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (contents || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (e.code === 'ArrowRight') setAt(page + 1);
      else if (e.code === 'ArrowLeft') setAt(page - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // The pages either side are fetched while this one is looked at, so turning is instant.
  useEffect(() => {
    if (contents) return;
    for (const i of [page + 1, page - 1]) {
      const image = leaves[i]?.image;
      if (image) pageImage(source, image).catch(() => {});
    }
  }, [page, leaves, source, contents]);

  const said = problems.length > 0 && (
    <ul className="photobook-problems">
      {problems.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );

  if (!n) {
    return (
      <>
        <p className="muted">{listing ? 'Listing the photos…' : 'This photobook has no pages yet.'}</p>
        {said}
        {widget.folder && <CabaneLink to={cabaneLink(source, { file: widget.folder })}>Open the folder in Cabane</CabaneLink>}
      </>
    );
  }

  if (contents) {
    return (
      <>
        <div className="photobook-bar">
          <button className="back" onClick={() => setContents(false)}>
            ← Back to page {page + 1}
          </button>
          <p className="progress">
            {n} page{n === 1 ? '' : 's'}
            {listing ? ', listing the rest…' : ''}
          </p>
        </div>
        <Contents leaves={leaves} current={page} source={source} open={(i) => (setAt(i), setContents(false))} />
        {said}
      </>
    );
  }

  const leaf = leaves[page]!;
  return (
    <>
      <div className="photobook-bar">
        <button onClick={() => setContents(true)}>Contents</button>
        <p className="progress">
          {page + 1} of {n}
          {listing ? '+' : ''}
        </p>
      </div>
      <Page leaf={leaf} source={source} />
      <div className="choices">
        <button disabled={page === 0} onClick={() => setAt(page - 1)}>
          <kbd>←</kbd> Previous
        </button>
        <button disabled={page === n - 1} onClick={() => setAt(page + 1)}>
          Next <kbd>→</kbd>
        </button>
      </div>
      {said}
    </>
  );
}

/** One page: the photo as large as it fits, uncropped, and its words under it; or a written page. */
function Page({ leaf, source }: { leaf: Leaf; source: Source }) {
  const words = (
    <>
      {(leaf.title || leaf.date) && (
        <h3 className="photobook-title">
          {leaf.title}
          {leaf.date && <time>{leaf.date}</time>}
        </h3>
      )}
      {leaf.caption && <Markdown text={leaf.caption} />}
    </>
  );
  if (!leaf.image) {
    return (
      <article className="photobook-written">
        {words}
        {leaf.text && <Markdown text={leaf.text} />}
      </article>
    );
  }
  return (
    <figure className="photobook-page">
      <Photo key={leaf.image} path={leaf.image} alt={leaf.title ?? ''} source={source} />
      <figcaption>
        {words}
        {leaf.text && <Markdown text={leaf.text} />}
      </figcaption>
    </figure>
  );
}

function Photo({ path, alt, source }: { path: string; alt: string; source: Source }) {
  const state = useAsync(() => pageImage(source, path), [source, path]);
  // Fetched but not a picture this browser can draw (a HEIC from a phone, a damaged file).
  const [unreadable, setUnreadable] = useState(false);
  if (state.status === 'error' || unreadable)
    return (
      <div className="photobook-missing">
        <p className="error">{unreadable ? `This browser can't show this photo: ${path}` : `This photo didn't load: ${path}`}</p>
        {path.startsWith('/') && <CabaneLink to={cabaneLink(source, { file: path })}>Open the file in Cabane</CabaneLink>}
      </div>
    );
  if (state.status === 'loading') return <div className="photobook-missing muted">Fetching…</div>;
  return <img className="photobook-photo" src={state.value} alt={alt} onError={() => setUnreadable(true)} />;
}

/** Every page as a small picture, one click to open it. A thumbnail is fetched only when it scrolls into view. */
function Contents({ leaves, current, source, open }: { leaves: Leaf[]; current: number; source: Source; open: (i: number) => void }) {
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers' scrollIntoView returns a promise, which React would take for a cleanup.
    here.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <ol className="photobook-contents">
      {leaves.map((leaf, i) => (
        <li key={i}>
          <button ref={i === current ? here : undefined} className={i === current ? 'here' : undefined} onClick={() => open(i)} title={leaf.title}>
            {leaf.image ? <Thumb path={leaf.image} source={source} /> : <span className="photobook-thumb-text">{leaf.title ?? (leaf.text ?? '').slice(0, 60)}</span>}
            <span className="photobook-number">{i + 1}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Thumb({ path, source }: { path: string; source: Source }) {
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const inView = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new IntersectionObserver(
      ([e]) => {
        inView.current = !!e?.isIntersecting;
        if (inView.current) setSeen(true);
      },
      { rootMargin: '200px' },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!seen || url) return;
    let alive = true;
    thumbImage(source, path, () => alive && inView.current).then(
      (u) => alive && setUrl(u),
      (e: Error) => {
        if (!alive) return;
        if (e.message === 'not wanted') setSeen(false);
        else setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [seen, url, source, path]);
  return (
    <span ref={box} className="photobook-thumb">
      {url ? <img src={url} alt="" /> : failed ? <span className="error">✕</span> : null}
    </span>
  );
}
