import React, { useState } from 'react';
import { HiPlay, HiPlus, HiQueueList } from 'react-icons/hi2';
import { trackFromLocal, type LocalFiles } from '../hooks/useLocalFiles';
import type { Player } from '../hooks/usePlayer';
import { usePlaylists } from '../hooks/usePlaylists';
import { browserStorage } from '../lib/playlistStore';
import PlaylistPicker from './PlaylistPicker';
import PlaylistSection from './PlaylistSection';
import { button, ICON_BUTTON } from './ui';

/** Without the container: play files from this computer, with playlists kept in this browser. */
const LocalLibrary: React.FC<{ local: LocalFiles; player: Player }> = ({ local, player }) => {
  const playlists = usePlaylists(browserStorage);
  const [picking, setPicking] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [over, setOver] = useState(false);
  const { files, add } = local;
  const find = (path: string) => {
    const file = files.find((f) => f.path === path);
    return file && trackFromLocal(file);
  };

  return (
    <section
      aria-label="Your files"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        setSkipped(add([...e.dataTransfer.files]));
      }}
      className={`mt-6 rounded-xl border p-4 text-left ${over ? 'border-emerald-400 bg-emerald-400/10' : 'border-slate-700 bg-slate-800/50'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Play your files</span> · choose or drop audio and video from this computer. Nothing
          is uploaded.
        </p>
        <label className={`${button('secondary', 'md')} focus-within:outline-2 focus-within:outline-emerald-400`}>
          Open files
          <input
            type="file"
            multiple
            accept="audio/*,video/*,.mkv,.opus,.flac,.m4a"
            aria-label="Open files"
            className="sr-only"
            onChange={(e) => {
              setSkipped(add([...(e.target.files ?? [])]));
              e.target.value = '';
            }}
          />
        </label>
      </div>
      {skipped > 0 && (
        <p role="status" className="mt-2 text-xs text-yellow-400">
          {skipped} {skipped === 1 ? 'file is' : 'files are'} not a playable type.
        </p>
      )}
      {files.length > 0 && (
        <ul aria-label="Opened files" className="panel-scroll mt-3 space-y-1 max-h-96 overflow-y-auto">
          {files.map((f, i) => (
            <li key={f.path} className="flex flex-wrap items-center gap-1 rounded-xl bg-white/[0.03] p-1.5">
              <button
                type="button"
                aria-label={`Play ${f.path}`}
                onClick={() => player.play(files.map(trackFromLocal), i)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
              >
                <span className="grid place-items-center w-9 h-9 shrink-0 rounded-lg bg-slate-800">
                  <HiPlay aria-hidden="true" className="w-4 h-4 text-white" />
                </span>
                <span className="min-w-0 line-clamp-2 break-words text-sm text-slate-200">{f.path}</span>
              </button>
              <button
                type="button"
                aria-label={`Add ${f.path} to queue`}
                title="Add to queue"
                onClick={() => player.enqueue(trackFromLocal(f))}
                className={ICON_BUTTON}
              >
                <HiPlus className="w-5 h-5" />
              </button>
              {playlists.available && (
                <button
                  type="button"
                  aria-label={`Add ${f.path} to a playlist`}
                  aria-expanded={picking === f.path}
                  title="Add to playlist"
                  onClick={() => setPicking(picking === f.path ? null : f.path)}
                  className={ICON_BUTTON}
                >
                  <HiQueueList className="w-5 h-5" />
                </button>
              )}
              {picking === f.path && <PlaylistPicker path={f.path} store={playlists} />}
            </li>
          ))}
        </ul>
      )}
      {playlists.available && <PlaylistSection files={files} player={player} store={playlists} local={find} />}
    </section>
  );
};

export default LocalLibrary;
