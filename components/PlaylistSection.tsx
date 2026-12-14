import React, { useState } from 'react';
import { HiArrowDownTray, HiChevronDown, HiChevronUp, HiPencil, HiPlay, HiSignal, HiTrash, HiXMark } from 'react-icons/hi2';
import { IS_DEMO } from '../constants';
import { trackFromFile, type Player } from '../hooks/usePlayer';
import type { PlaylistStore } from '../hooks/usePlaylists';
import {
  createPlaylist,
  deletePlaylist,
  freeName,
  matchEntries,
  movePlaylistItem,
  parseM3u8,
  removeFromPlaylist,
  renamePlaylist,
  toM3u8,
  type Change,
  type Playlist,
} from '../lib/playlists';
import type { Track } from '../lib/queue';
import PlaylistNameForm from './PlaylistNameForm';
import { newId } from './PlaylistPicker';
import { button, ICON_BUTTON } from './ui';

/** The server lists at most this many files; past it, a file not in the list may still exist. */
const LIST_LIMIT = 500;
const title = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
const DIMMED = 'disabled:opacity-30 disabled:cursor-default';
const MOVE_BUTTON = `shrink-0 grid place-items-center w-7 h-8 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer ${DIMMED}`;

interface Props {
  files: { path: string }[];
  player: Player;
  store: PlaylistStore;
  /** Set when `files` are the ones opened on this computer: names are kept, and play once their file is open. */
  local?: (path: string) => Track | undefined;
  /** Set when the container can broadcast. */
  onGoLive?: (playlistId: string) => void;
}

const download = (playlist: Playlist) => {
  const url = URL.createObjectURL(new Blob([toM3u8(playlist)], { type: 'audio/x-mpegurl' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${playlist.name.replace(/[\\/:*?"<>|]/g, '_')}.m3u8`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const Row: React.FC<Props & { playlist: Playlist }> = ({ playlist, files, player, store, local, onGoLive }) => {
  const [mode, setMode] = useState<'closed' | 'open' | 'rename' | 'delete'>('closed');
  const [error, setError] = useState<string | null>(null);
  const known = new Set(files.map((f) => f.path));
  const missing = (path: string) => Boolean(local || files.length < LIST_LIMIT) && !known.has(path);
  const playable = playlist.items.filter((i) => !missing(i));
  const { name, items } = playlist;

  const track = (path: string) => local?.(path) ?? trackFromFile(path);
  const play = (path?: string) => player.play(playable.map(track), path ? playable.indexOf(path) : 0);
  const change = async (next: Change) => setError(await store.apply(next));
  const toggle = (next: typeof mode) => setMode(mode === next ? 'closed' : next);

  return (
    <li className="rounded-xl bg-white/[0.03] p-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Play playlist ${name}`}
          title="Play"
          disabled={!playable.length}
          onClick={() => play()}
          className={`${ICON_BUTTON} ${DIMMED}`}
        >
          <HiPlay className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-expanded={mode === 'open'}
          onClick={() => toggle('open')}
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
        {onGoLive && (
          <button
            type="button"
            aria-label={`Go live with ${name}`}
            title="Go live: stream this playlist"
            disabled={!playable.length}
            onClick={() => onGoLive(playlist.id)}
            className={`${ICON_BUTTON} ${DIMMED}`}
          >
            <HiSignal className="w-4 h-4" />
          </button>
        )}
        {!IS_DEMO && (
          <button
            type="button"
            aria-label={`Export ${name}`}
            title="Export as M3U8"
            disabled={!items.length}
            onClick={() => download(playlist)}
            className={`${ICON_BUTTON} ${DIMMED}`}
          >
            <HiArrowDownTray className="w-4 h-4" />
          </button>
        )}
        <button type="button" aria-label={`Rename ${name}`} title="Rename" onClick={() => toggle('rename')} className={ICON_BUTTON}>
          <HiPencil className="w-4 h-4" />
        </button>
        <button type="button" aria-label={`Delete ${name}`} title="Delete" onClick={() => toggle('delete')} className={ICON_BUTTON}>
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
          <button type="button" onClick={() => change(deletePlaylist(playlist.id))} className={button('danger')}>
            Delete
          </button>
          <button type="button" onClick={() => setMode('closed')} className={button('quiet')}>
            Keep
          </button>
        </div>
      )}
      {mode === 'open' && (
        <ol aria-label={`Files in ${name}`} className="panel-swap pt-1">
          {items.length === 0 && <li className="px-2 py-1 text-xs text-slate-500">Empty. Use the playlist button next to a file.</li>}
          {items.map((path, i) => (
            <li key={path} className="flex items-center gap-1 pl-2">
              <button
                type="button"
                disabled={missing(path)}
                onClick={() => play(path)}
                title={path}
                className="min-w-0 flex-1 truncate py-1.5 text-left text-sm text-slate-300 cursor-pointer hover:text-white disabled:text-slate-600 disabled:cursor-default"
              >
                {title(path)}
                {missing(path) && (local ? ' (open the file to play it)' : ' (file not found)')}
              </button>
              {([-1, 1] as const).map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-label={`Move ${title(path)} ${step < 0 ? 'up' : 'down'} in ${name}`}
                  title={step < 0 ? 'Move up' : 'Move down'}
                  disabled={step < 0 ? i === 0 : i === items.length - 1}
                  onClick={() => change(movePlaylistItem(playlist.id, path, step))}
                  className={MOVE_BUTTON}
                >
                  {step < 0 ? <HiChevronUp className="w-4 h-4" /> : <HiChevronDown className="w-4 h-4" />}
                </button>
              ))}
              <button
                type="button"
                aria-label={`Remove ${title(path)} from ${name}`}
                title="Remove"
                onClick={() => change(removeFromPlaylist(playlist.id, path))}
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

const ImportButton: React.FC<Props> = ({ files, store, local }) => {
  const [message, setMessage] = useState('');

  const load = async (file: File) => {
    if (file.size > 1_000_000) return setMessage('That file is too large to be a playlist');
    const { name, entries } = parseM3u8(await file.text());
    const { items, skipped } = matchEntries(entries, local ? undefined : files.map((f) => f.path));
    if (!items.length) return setMessage('None of the files in that playlist were found');
    const wanted = name || file.name.replace(/\.[^.]+$/, '');
    let used = wanted;
    const problem = await store.apply((all) => {
      used = freeName(all, wanted);
      return createPlaylist(newId(), used, items)(all);
    });
    setMessage(problem ?? `Imported "${used}"${skipped ? `; ${skipped} not found` : ''}`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={`${button('quiet')} focus-within:outline-2 focus-within:outline-emerald-400`}>
        Import M3U8
        <input
          type="file"
          accept=".m3u8,.m3u"
          aria-label="Import M3U8"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void load(file);
          }}
        />
      </label>
      <span role="status" className="text-xs text-slate-400">
        {message}
      </span>
    </div>
  );
};

/** The user's own playlists. */
const PlaylistSection: React.FC<Props> = (props) => (
  <section aria-label="Playlists" className="mt-4 space-y-2">
    <h4 className="text-xs font-semibold text-slate-300">Playlists ({props.store.playlists.length})</h4>
    <PlaylistNameForm
      label="Playlist name"
      submit="Create playlist"
      onSubmit={(name) => props.store.apply(createPlaylist(newId(), name))}
    />
    <ImportButton {...props} />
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
