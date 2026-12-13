import React, { useEffect, useRef, useState } from 'react';
import type { Player } from '../hooks/usePlayer';
import { nextIndex, previousIndex } from '../lib/queue';
import { resumeAt, savePosition } from '../lib/resume';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SKIP_SECONDS = 10;
const SAVE_EVERY_MS = 5000;
const BUTTON =
  'px-2 py-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';

/** Mini-player pinned to the bottom of the page: the browser's own controls plus queue, repeat, shuffle and speed. */
const PlayerBar: React.FC<{ player: Player }> = ({ player }) => {
  const { queue, repeat, current } = player;
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const lastSave = useRef(0);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [showQueue, setShowQueue] = useState(false);

  const previous = previousIndex(queue, repeat);
  const next = nextIndex(queue, repeat);

  const restart = () => {
    const el = mediaRef.current;
    if (!el) return;
    el.currentTime = 0;
    void el.play();
  };
  /** Moving to an entry with the same source would not reload the element, so start it again by hand. */
  const goTo = (index: number | null) => {
    if (index === null) return;
    if (queue.tracks[index].src === current?.src) restart();
    player.jump(index);
  };

  // Hardware media keys and the operating system's "now playing" panel.
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !current) return;
    if (typeof MediaMetadata !== 'undefined') session.metadata = new MediaMetadata({ title: current.title });
    const seekBy = (seconds: number) => {
      if (mediaRef.current) mediaRef.current.currentTime += seconds;
    };
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', () => void mediaRef.current?.play()],
      ['pause', () => mediaRef.current?.pause()],
      ['previoustrack', previous === null ? null : () => goTo(previous)],
      ['nexttrack', next === null ? null : () => goTo(next)],
      ['seekbackward', (d) => seekBy(-(d.seekOffset ?? SKIP_SECONDS))],
      ['seekforward', (d) => seekBy(d.seekOffset ?? SKIP_SECONDS)],
    ];
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // This browser does not know the action.
      }
    };
    handlers.forEach(([action, handler]) => set(action, handler));
    return () => {
      handlers.forEach(([action]) => set(action, null));
      session.metadata = null;
    };
  });

  if (!current) return null;

  const remember = (el: HTMLMediaElement) => {
    lastSave.current = Date.now();
    savePosition(current.id, el.currentTime, el.duration);
  };
  const mediaProps = {
    ref: (el: HTMLMediaElement | null) => {
      mediaRef.current = el;
    },
    src: current.src,
    controls: true,
    autoPlay: true,
    preload: 'metadata' as const,
    'aria-label': `Playing ${current.title}`,
    onError: () => setFailedSrc(current.src),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const el = e.currentTarget;
      el.defaultPlaybackRate = el.playbackRate = speed;
      const at = resumeAt(current.id);
      if (at > 0 && at < el.duration) el.currentTime = at;
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      if (Date.now() - lastSave.current >= SAVE_EVERY_MS) remember(e.currentTarget);
    },
    onPause: (e: React.SyntheticEvent<HTMLMediaElement>) => remember(e.currentTarget),
    onEnded: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      remember(e.currentTarget);
      goTo(nextIndex(queue, repeat, true));
    },
  };

  return (
    <section aria-label="Player" className="sticky bottom-0 z-30 border-t border-slate-700 bg-slate-900/95 backdrop-blur text-xs">
      <div className="max-w-4xl mx-auto px-4 py-3">
        {showQueue && (
          <ol aria-label="Queue" className="mb-3 max-h-48 overflow-auto space-y-1">
            {queue.tracks.map((t, i) => (
              <li
                key={`${i}-${t.id}`}
                className={`flex items-center justify-between gap-3 rounded px-3 py-1 ${i === queue.index ? 'bg-slate-700' : 'bg-slate-800/60'}`}
              >
                <button
                  onClick={() => goTo(i)}
                  aria-current={i === queue.index || undefined}
                  className="truncate text-left text-slate-200 hover:underline cursor-pointer"
                >
                  {t.title}
                </button>
                <button
                  onClick={() => player.remove(i)}
                  aria-label={`Remove ${t.title} from queue`}
                  className="shrink-0 text-slate-400 hover:text-slate-200 underline cursor-pointer"
                >
                  Remove
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex items-center justify-between gap-3 mb-2">
          <span className="truncate text-sm text-slate-200" title={current.id}>
            {current.title}
          </span>
          <button onClick={player.close} className="shrink-0 text-slate-400 hover:text-slate-200 underline cursor-pointer">
            Close
          </button>
        </div>
        {current.video ? (
          <video {...mediaProps} className="w-full max-h-64 rounded bg-black" />
        ) : (
          <audio {...mediaProps} className="w-full" />
        )}
        {failedSrc === current.src && (
          <p role="alert" className="mt-2 text-yellow-400">
            Your browser cannot play this file (common for .mkv or some codecs).{' '}
            {current.downloadUrl && (
              <>
                <a href={current.downloadUrl} download className="underline">
                  Download it
                </a>{' '}
                and open it in a media player instead.
              </>
            )}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button onClick={() => goTo(previous)} disabled={previous === null} className={BUTTON}>
            Previous
          </button>
          <button onClick={() => goTo(next)} disabled={next === null} className={BUTTON}>
            Next
          </button>
          <button onClick={player.toggleShuffle} aria-pressed={Boolean(queue.unshuffled)} className={BUTTON}>
            Shuffle: {queue.unshuffled ? 'on' : 'off'}
          </button>
          <button onClick={player.cycleRepeat} className={BUTTON}>
            Repeat: {repeat}
          </button>
          <label className="flex items-center gap-1 text-slate-300">
            Speed
            <select
              value={speed}
              onChange={(e) => {
                const value = Number(e.target.value);
                setSpeed(value);
                if (mediaRef.current) mediaRef.current.defaultPlaybackRate = mediaRef.current.playbackRate = value;
              }}
              className="bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-slate-200"
            >
              {SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => setShowQueue((v) => !v)} aria-expanded={showQueue} className={`${BUTTON} ml-auto`}>
            Queue ({queue.index + 1}/{queue.tracks.length})
          </button>
        </div>
      </div>
    </section>
  );
};

export default PlayerBar;
