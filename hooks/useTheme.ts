import { useEffect, useState } from 'react';
import type { Theme } from '../types';

const QUERY = '(prefers-color-scheme: dark)';

/** Resolve the chosen theme to what to draw; "system" follows the OS and updates live. */
export const useResolvedTheme = (theme: Theme): 'vivid' | 'dark' => {
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia?.(QUERY).matches ?? false);

  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  if (theme === 'system') return prefersDark ? 'dark' : 'vivid';
  return theme;
};
