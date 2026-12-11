import { useCallback, useEffect, useState } from 'react';
import { fetchHealth, type Health } from '../lib/runner';

/**
 * Whether this page is served by the container server.
 * `undefined` while checking, `null` when there is no server (static page, dev server, demo), otherwise its health.
 */
export const useHealth = () => {
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const reload = useCallback(() => {
    fetchHealth().then(setHealth);
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then((h) => {
      if (!ctrl.signal.aborted) setHealth(h);
    });
    return () => ctrl.abort();
  }, []);
  return { health, reload };
};
