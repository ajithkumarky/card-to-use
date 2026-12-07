import { useEffect, useState } from 'react';
import { recallTheme, rememberTheme, type ThemeChoice } from './memory';

function systemDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Applies a manual theme override (or removes it to follow the OS setting). */
export function applyTheme(choice: ThemeChoice | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (choice) root.setAttribute('data-theme', choice);
  else root.removeAttribute('data-theme');
  const dark = choice ? choice === 'dark' : systemDark();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#090e1a' : '#0f172a');
}

/** Sun/moon button in the top header. One tap toggles immediately between Light and Dark, saved in localStorage. */
export function ThemeToggle({ theme, onTheme }: { theme: ThemeChoice | null; onTheme: (next: ThemeChoice) => void }) {
  const [sysDark, setSysDark] = useState(systemDark);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSysDark(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const dark = theme ? theme === 'dark' : sysDark;
  const next: ThemeChoice = dark ? 'light' : 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      className="theme-btn"
      data-state={dark ? 'dark' : 'light'}
      aria-pressed={dark}
      aria-label={label}
      title={label}
      onClick={() => {
        rememberTheme(next);
        applyTheme(next);
        onTheme(next);
      }}
    >
      <svg className="ic-sun" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg className="ic-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
      </svg>
    </button>
  );
}

export { recallTheme };
