import React, { useState } from 'react';
import { HiCheck, HiPlus } from 'react-icons/hi2';
import type { PlaylistStore } from '../hooks/usePlaylists';
import { addToPlaylist, createPlaylist, removeFromPlaylist } from '../lib/playlists';
import PlaylistNameForm from './PlaylistNameForm';
import { button } from './ui';

/** Under a file row: tick the playlists it belongs to, or make a new one that starts with it. */
const PlaylistPicker: React.FC<{ path: string; store: PlaylistStore }> = ({ path, store }) => {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="panel-swap w-full space-y-2 px-1 pt-1 pb-1">
      {store.playlists.length > 0 && (
        <div role="group" aria-label="Playlists for this file" className="flex flex-wrap gap-1.5">
          {store.playlists.map((p) => {
            const has = p.items.includes(path);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={has}
                onClick={async () => setError(await store.apply((has ? removeFromPlaylist : addToPlaylist)(p.id, path)))}
                className={`${button(has ? 'primary' : 'secondary')} max-w-full`}
              >
                {has ? <HiCheck className="w-3.5 h-3.5 shrink-0" /> : <HiPlus className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{p.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <PlaylistNameForm
        label="New playlist name"
        submit="Create and add"
        autoFocus={store.playlists.length === 0}
        onSubmit={(name) => store.apply(createPlaylist(newId(), name, [path]))}
      />
    </div>
  );
};

/** `crypto.randomUUID` needs HTTPS or localhost; the app may be opened by address on a home network. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default PlaylistPicker;
