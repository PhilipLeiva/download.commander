import { useCallback, useEffect, useRef, useState } from 'react';
import type { Change, Playlists } from '../lib/playlists';
import { getPlaylists, savePlaylists } from '../lib/runner';

/** The saved playlists. `apply` answers with a message when the change could not be made. */
export const usePlaylists = (ready: boolean) => {
  const [data, setData] = useState<Playlists | null>(null);
  const latest = useRef<Playlists | null>(null);
  /** Saves run one after another, so quick clicks do not conflict with each other. */
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const keep = useCallback((next: Playlists | null) => {
    latest.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    if (ready) getPlaylists().then(keep, () => keep(null));
  }, [ready, keep]);

  const save = async (change: Change): Promise<string | null> => {
    try {
      // A second round if another device saved in between: make the same change to the newer list.
      for (let attempt = 0; attempt < 2; attempt++) {
        const current = latest.current;
        if (!current) return 'Playlists are not available';
        const next = change(current.playlists);
        if (typeof next === 'string') return next;
        const saved = await savePlaylists({ playlists: next, rev: current.rev });
        if (saved) {
          keep(saved);
          return null;
        }
        keep(await getPlaylists());
      }
      return 'The playlists were changed somewhere else. Try again.';
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not save';
    }
  };

  const apply = (change: Change): Promise<string | null> => {
    const result = chain.current.then(() => save(change));
    chain.current = result;
    return result;
  };

  // Signed out: show nothing, though the last copy is still held.
  return { available: ready && data !== null, playlists: data?.playlists ?? [], apply };
};

export type PlaylistStore = ReturnType<typeof usePlaylists>;
