import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

/**
 * A row that scrolls sideways on a phone, with a fade and a small arrow on the side where there is more to see,
 * so tabs and category chips past the edge are discoverable. The cue disappears at the end of the row.
 */
export function ScrollCue({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => {
      setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
      setBack(el.scrollLeft > 4);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    const watch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : undefined;
    watch?.observe(el);
    return () => {
      el.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      watch?.disconnect();
    };
  }, [children]);
  const nudge = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.7, behavior: 'smooth' });
  return (
    <div className={`scrollcue${more ? ' more' : ''}${back ? ' back' : ''}`}>
      <div ref={row} className={className} {...rest}>{children}</div>
      {back && <button type="button" className="scrollcue-btn left" tabIndex={-1} aria-hidden="true" onClick={() => nudge(-1)}>‹</button>}
      {more && <button type="button" className="scrollcue-btn right" tabIndex={-1} aria-hidden="true" onClick={() => nudge(1)}>›</button>}
    </div>
  );
}
