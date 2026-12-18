import React, { useEffect, useRef, useState } from 'react';
import { HiArrowDownTray, HiCheck, HiDocument, HiPlay, HiPlus, HiQueueList, HiTrash } from 'react-icons/hi2';
import { trackFromFile, type Player } from '../hooks/usePlayer';
import { mediaType } from '../lib/media';
import { fileUrl, type FileInfo } from '../lib/runner';
import type { PlaylistStore } from '../hooks/usePlaylists';
import PlaylistPicker from './PlaylistPicker';
import Thumb from './Thumb';
import { button, ICON_BUTTON, iconButton } from './ui';

/** How long the tick stays after a file was queued. */
const ADDED_MS = 1500;
const TILE = 'relative grid place-items-center w-11 h-11 shrink-0 overflow-hidden rounded-lg bg-slate-800';

/** The downloads folder: media rows play on a tap, and every file can be saved. */
interface Props {
  files: FileInfo[];
  player: Player;
  playlists?: PlaylistStore;
  /** Move a file to the trash folder. Resolves with a message when it could not be done. */
  onDelete?: (path: string) => Promise<string | null>;
}

const FileList: React.FC<Props> = ({ files, player, playlists, onDelete }) => {
  /** The file waiting for "Move to trash" to be confirmed, and one being moved. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [problem, setProblem] = useState('');
  const move = async (path: string) => {
    setMoving(true);
    const message = await onDelete!(path);
    setMoving(false);
    setProblem(message ?? '');
    setConfirming(null);
  };
  /** The file whose "Add to playlist" choices are open. */
  const [picking, setPicking] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const playable = files.filter((f) => mediaType(f.path));

  const enqueue = (path: string) => {
    player.enqueue(trackFromFile(path));
    setAdded(path);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(null), ADDED_MS);
  };

  return (
    <>
      {problem && (
        <p role="alert" className="mb-1 text-xs text-red-400">
          {problem}
        </p>
      )}
      <ul aria-label="Downloaded files" className="panel-scroll space-y-1 max-h-96 overflow-y-auto">
        {files.map((f) => {
          const slash = f.path.lastIndexOf('/');
          const name = f.path.slice(slash + 1);
          const media = Boolean(mediaType(f.path));
          const current = player.current?.file === f.path;
          const details = [
            current ? 'In the player' : '',
            name.includes('.') ? name.split('.').pop()!.toUpperCase() : '',
            `${(f.size / 1_048_576).toFixed(1)} MB`,
            f.path.slice(0, Math.max(0, slash)),
          ]
            .filter(Boolean)
            .join(' · ');
          const text = (
            <span className="min-w-0">
              <span className={`line-clamp-2 break-words text-sm ${current ? 'font-semibold text-emerald-300' : 'text-slate-200'}`}>
                {name}
              </span>
              <span className="block truncate text-xs text-slate-500">{details}</span>
            </span>
          );
          return (
            <li
              key={f.path}
              className={`flex flex-wrap items-center gap-1 rounded-xl p-1.5 transition-colors ${current ? 'bg-emerald-400/10' : 'bg-white/[0.03] hover:bg-white/[0.07]'}`}
            >
              {media ? (
                <button
                  type="button"
                  aria-label={`Play ${f.path}`}
                  title={f.path}
                  onClick={() =>
                    player.play(
                      playable.map((p) => trackFromFile(p.path)),
                      playable.indexOf(f),
                    )
                  }
                  className="group flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                >
                  <span className={TILE}>
                    <Thumb src={trackFromFile(f.path).artworkUrl} />
                    {/* Always shown on touch screens, where there is no hover to reveal it. */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 grid place-items-center bg-black/35 transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                    >
                      <HiPlay className="w-5 h-5 text-white" />
                    </span>
                  </span>
                  {text}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-3" title={f.path}>
                  <span className={TILE}>
                    <HiDocument aria-hidden="true" className="w-4 h-4 text-slate-500" />
                  </span>
                  {text}
                </div>
              )}
              {media && (
                <button
                  type="button"
                  onClick={() => enqueue(f.path)}
                  aria-label={`Add ${f.path} to queue`}
                  title={added === f.path ? 'Added to queue' : 'Add to queue'}
                  className={iconButton(added === f.path ? 'text-emerald-300' : undefined)}
                >
                  {added === f.path ? <HiCheck className="panel-swap w-5 h-5" /> : <HiPlus className="w-5 h-5" />}
                </button>
              )}
              {media && playlists?.available && (
                <button
                  type="button"
                  onClick={() => setPicking(picking === f.path ? null : f.path)}
                  aria-expanded={picking === f.path}
                  aria-label={`Add ${f.path} to a playlist`}
                  title="Add to playlist"
                  className={ICON_BUTTON}
                >
                  <HiQueueList className="w-5 h-5" />
                </button>
              )}
              <a href={fileUrl(f.path)} download aria-label={`Download ${f.path}`} title="Download" className={ICON_BUTTON}>
                <HiArrowDownTray className="w-5 h-5" />
              </a>
              {onDelete && (
                <button
                  type="button"
                  onClick={() => setConfirming(confirming === f.path ? null : f.path)}
                  aria-expanded={confirming === f.path}
                  aria-label={`Delete ${f.path}`}
                  title="Move to trash"
                  className={ICON_BUTTON}
                >
                  <HiTrash className="w-5 h-5" />
                </button>
              )}
              {confirming === f.path && (
                <div
                  role="group"
                  aria-label={`Confirm deleting ${name}`}
                  className="flex w-full flex-wrap items-center gap-2 px-1 pb-1 text-xs text-slate-300"
                >
                  <span className="grow">
                    Move <b className="break-all">{name}</b> to the <code>.trash</code> folder? It leaves playlists too. You can move it
                    back by hand.
                  </span>
                  <button type="button" disabled={moving} onClick={() => move(f.path)} className={button('danger')}>
                    {moving ? 'Moving...' : 'Move to trash'}
                  </button>
                  <button type="button" disabled={moving} onClick={() => setConfirming(null)} className={button('quiet')}>
                    Keep it
                  </button>
                </div>
              )}
              {picking === f.path && playlists && <PlaylistPicker path={f.path} store={playlists} />}
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default FileList;
