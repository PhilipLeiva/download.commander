// Where playlists are kept: on the server with the container, otherwise in this browser.
import { parsePlaylists, type Playlists } from './playlists';
import { getPlaylists, savePlaylists } from './runner';

export interface PlaylistStorage {
  load: () => Promise<Playlists>;
  /** null: a newer copy was saved in between. */
  save: (next: Playlists) => Promise<Playlists | null>;
}

export const PLAYLISTS_KEY = 'dl-commander-playlists';

export const serverStorage: PlaylistStorage = { load: getPlaylists, save: savePlaylists };

/** Throws on stored data it cannot read, so that it is never overwritten with an empty list. */
const readLocal = (): Playlists => {
  const text = localStorage.getItem(PLAYLISTS_KEY);
  if (text === null) return { playlists: [], rev: 0 };
  const raw = JSON.parse(text) as Partial<Playlists> | null;
  const playlists = parsePlaylists(raw?.playlists);
  if (!playlists || typeof raw?.rev !== 'number') throw new Error('Stored playlists are not valid');
  return { playlists, rev: raw.rev };
};

export const browserStorage: PlaylistStorage = {
  load: async () => readLocal(),
  save: async (next) => {
    if (readLocal().rev !== next.rev) return null; // another tab saved first
    const saved = { playlists: next.playlists, rev: next.rev + 1 };
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(saved));
    return saved;
  },
};
