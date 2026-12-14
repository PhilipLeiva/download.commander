import React, { useState } from 'react';
import { HiChevronDown, HiPencil, HiPlay, HiTrash, HiXMark } from 'react-icons/hi2';
import { trackFromFile, type Player } from '../hooks/usePlayer';
import type { PlaylistStore } from '../hooks/usePlaylists';
import { createPlaylist, deletePlaylist, removeFromPlaylist, renamePlaylist, type Playlist } from '../lib/playlists';
import type { FileInfo } from '../lib/runner';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';
import { button, ICON_BUTTON } from './ui';

/** The server lists at most this many files; past it, a file not in the list may still exist. */
const LIST_LIMIT = 500;
const title = (path: string) => trackFromFile(path).title;

interface Props {
  files: FileInfo[];
  player: Player;
  store: PlaylistStore;
}

const Row: React.FC<Props & { playlist: Playlist }> = ({ playlist, files, player, store }) => {
  const [mode, setMode] = useState<'closed' | 'open' | 'rename' | 'delete'>('closed');
  const [error, setError] = useState<string | null>(null);
  const known = new Set(files.map((f) => f.path));
  const missing = (path: string) => files.length < LIST_LIMIT && !known.has(path);
  const playable = playlist.items.filter((i) => !missing(i));
  const { name, items } = playlist;

  const play = (path?: string) => player.play(playable.map(trackFromFile), path ? playable.indexOf(path) : 0);

  return (
    <li className="rounded-xl bg-white/[0.03] p-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Play playlist ${name}`}
          title="Play"
          disabled={!playable.length}
          onClick={() => play()}
          className={`${ICON_BUTTON} disabled:opacity-30 disabled:cursor-default`}
        >
          <HiPlay className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-expanded={mode === 'open'}
          onClick={() => setMode(mode === 'open' ? 'closed' : 'open')}
          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm text-slate-200">{name}</span>
            <span className="block text-xs text-slate-500">
              {items.length} {items.length === 1 ? 'file' : 'files'}
            </span>
          </span>
          <HiChevronDown
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${mode === 'open' ? 'rotate-180' : ''}`}
          />
        </button>
        <button
          type="button"
          aria-label={`Rename ${name}`}
          title="Rename"
          onClick={() => setMode(mode === 'rename' ? 'closed' : 'rename')}
          className={ICON_BUTTON}
        >
          <HiPencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label={`Delete ${name}`}
          title="Delete"
          onClick={() => setMode(mode === 'delete' ? 'closed' : 'delete')}
          className={ICON_BUTTON}
        >
          <HiTrash className="w-4 h-4" />
        </button>
      </div>
      {mode === 'rename' && (
        <div className="panel-swap px-1 pt-2 pb-1">
          <PlaylistNameForm
            label={`New name for ${name}`}
            submit="Save"
            initial={name}
            autoFocus
            onSubmit={async (next) => {
              const problem = await store.apply(renamePlaylist(playlist.id, next));
              if (!problem) setMode('closed');
              return problem;
            }}
          />
        </div>
      )}
      {mode === 'delete' && (
        <div className="panel-swap flex flex-wrap items-center gap-2 px-1 pt-2 pb-1 text-xs text-slate-300">
          <span>Delete this playlist? The files stay.</span>
          <button type="button" onClick={async () => setError(await store.apply(deletePlaylist(playlist.id)))} className={button('danger')}>
            Delete
          </button>
          <button type="button" onClick={() => setMode('closed')} className={button('quiet')}>
            Keep
          </button>
        </div>
      )}
      {mode === 'open' && (
        <ol aria-label={`Files in ${name}`} className="panel-swap pt-1">
          {items.length === 0 && (
            <li className="px-2 py-1 text-xs text-slate-500">Empty. Use the playlist button next to a downloaded file.</li>
          )}
          {items.map((path) => (
            <li key={path} className="flex items-center gap-1 pl-2">
              <button
                type="button"
                disabled={missing(path)}
                onClick={() => play(path)}
                title={path}
                className="min-w-0 flex-1 truncate py-1.5 text-left text-sm text-slate-300 cursor-pointer hover:text-white disabled:text-slate-600 disabled:cursor-default"
              >
                {title(path)}
                {missing(path) && ' (file not found)'}
              </button>
              <button
                type="button"
                aria-label={`Remove ${title(path)} from ${name}`}
                title="Remove"
                onClick={async () => setError(await store.apply(removeFromPlaylist(playlist.id, path)))}
                className={ICON_BUTTON}
              >
                <HiXMark className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {error && (
        <p role="alert" className="px-1 pt-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </li>
  );
};

/** The user's own playlists of downloaded files. */
const PlaylistSection: React.FC<Props> = (props) => (
  <section aria-label="Playlists" className="mt-4 space-y-2">
    <h4 className="text-xs font-semibold text-slate-300">Playlists ({props.store.playlists.length})</h4>
    <PlaylistNameForm
      label="Playlist name"
      submit="Create playlist"
      onSubmit={(name) => props.store.apply(createPlaylist(newId(), name))}
    />
    {props.store.playlists.length > 0 && (
      <ul className="space-y-1">
        {props.store.playlists.map((p) => (
          <Row key={p.id} playlist={p} {...props} />
        ))}
      </ul>
    )}
  </section>
);

export default PlaylistSection;
