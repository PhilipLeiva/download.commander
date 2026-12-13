import React, { useEffect, useRef, useState } from 'react';
import {
  HiArrowsPointingIn,
  HiArrowsPointingOut,
  HiBackward,
  HiChevronDown,
  HiChevronUp,
  HiForward,
  HiMusicalNote,
  HiPause,
  HiPlay,
  HiSpeakerWave,
  HiSpeakerXMark,
} from 'react-icons/hi2';
import type { Player } from '../hooks/usePlayer';
import { nextIndex, previousIndex } from '../lib/queue';
import { resumeAt, savePosition } from '../lib/resume';
import { getMediaInfo } from '../lib/runner';
import type { MediaInfo } from '../lib/tags';
import Artwork, { type ArtworkShape } from './Artwork';
import FullControls from './FullControls';
import SeekBar from './SeekBar';
import TrackDetails from './TrackDetails';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SKIP_SECONDS = 10;
const SAVE_EVERY_MS = 5000;
const BUTTON =
  'px-2 py-1 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer disabled:opacity-40 disabled:cursor-default';
const ICON_BUTTON =
  'shrink-0 p-1.5 rounded text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer disabled:opacity-30 disabled:cursor-default';

/** Minimized: one row. Bar: the normal player. Full: covers the window. */
type Size = 'mini' | 'bar' | 'full';

const IconButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }> = ({ label, children, ...props }) => (
  <button type="button" aria-label={label} title={label} className={ICON_BUTTON} {...props}>
    {children}
  </button>
);

/** Player pinned to the bottom of the page, in three sizes. The media element stays put, so changing size never restarts it. */
const PlayerBar: React.FC<{ player: Player }> = ({ player }) => {
  const { queue, repeat, current } = player;
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const lastSave = useRef(0);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [size, setSize] = useState<Size>('bar');
  const [shape, setShape] = useState<{ src: string; value: ArtworkShape } | null>(null);
  /** What our own controls show (minimized and full window); the bar uses the browser's. */
  const [status, setStatus] = useState({ paused: true, muted: false, time: 0, duration: 0 });
  const [panel, setPanel] = useState<'queue' | 'details' | null>(null);
  const [loaded, setLoaded] = useState<{ file: string; info: MediaInfo } | null>(null);
  const dragFrom = useRef<number | null>(null);
  const queueRef = useRef<HTMLOListElement>(null);
  /** The arrow to focus again once its row has moved, so it can be pressed repeatedly from the keyboard. */
  const refocus = useRef<{ at: number; up: boolean } | null>(null);
  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    const buttons = queueRef.current?.children[target.at]?.querySelectorAll<HTMLButtonElement>('button[data-move]');
    if (!buttons) return;
    const [up, down] = buttons;
    const wanted = target.up ? up : down;
    (wanted.disabled ? (target.up ? down : up) : wanted).focus();
  });
  /** Where to carry on after the file under the player was rewritten. */
  const reloadAt = useRef<{ src: string; at: number } | null>(null);

  const file = current?.file;
  useEffect(() => {
    if (!file) return;
    let live = true;
    getMediaInfo(file)
      .then((info) => live && setLoaded({ file, info }))
      .catch(() => undefined); // no tags: the file name is shown instead
    return () => {
      live = false;
    };
  }, [file]);
  const info = loaded && loaded.file === file ? loaded.info : undefined;
  const title = info?.tags.title || current?.title || '';
  const byline = [info?.tags.artist, info?.tags.album, info?.tags.genre].filter(Boolean).join(' · ');
  const art = info?.hasArtwork ? current?.artworkUrl : undefined;

  // A paused reload switches autoplay off; a new track must have it on again.
  useEffect(() => {
    if (mediaRef.current) mediaRef.current.autoplay = true;
  }, [current?.src]);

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
    if (typeof MediaMetadata !== 'undefined')
      session.metadata = new MediaMetadata({
        title,
        artist: info?.tags.artist ?? '',
        album: info?.tags.album ?? '',
        artwork: art ? [{ src: art }] : [],
      });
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

  const covering = size === 'full' && Boolean(current);
  // While the player covers the window: no scrolling behind it, and Escape goes back.
  useEffect(() => {
    if (!covering) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setSize('bar');
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [covering]);

  if (!current) return null;
  const mini = size === 'mini';
  const full = size === 'full';

  const remember = (el: HTMLMediaElement) => {
    lastSave.current = Date.now();
    savePosition(current.id, el.currentTime, el.duration);
  };
  const mediaProps = {
    ref: (el: HTMLMediaElement | null) => {
      mediaRef.current = el;
    },
    src: current.src,
    controls: size === 'bar' || (full && current.video),
    autoPlay: true,
    preload: 'metadata' as const,
    'aria-label': `Playing ${title}`,
    onError: () => setFailedSrc(current.src),
    onPlay: () => setStatus((v) => ({ ...v, paused: false })),
    onEmptied: () => setStatus((v) => ({ ...v, paused: true, time: 0, duration: 0 })),
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const { duration } = e.currentTarget;
      setStatus((v) => ({ ...v, duration }));
    },
    onVolumeChange: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const { muted } = e.currentTarget;
      setStatus((v) => ({ ...v, muted }));
    },
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const el = e.currentTarget;
      el.defaultPlaybackRate = el.playbackRate = speed;
      const reload = reloadAt.current?.src === current.src ? reloadAt.current.at : 0;
      reloadAt.current = null;
      const at = reload || resumeAt(current.id);
      if (at > 0 && at < el.duration) el.currentTime = at;
    },
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const { currentTime } = e.currentTarget;
      setStatus((v) => ({ ...v, time: currentTime }));
      if (Date.now() - lastSave.current >= SAVE_EVERY_MS) remember(e.currentTarget);
    },
    onPause: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setStatus((v) => ({ ...v, paused: true }));
      remember(e.currentTarget);
    },
    onEnded: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      remember(e.currentTarget);
      goTo(nextIndex(queue, repeat, true));
    },
  };

  const backdrop = full && art && shape?.src === art ? shape.value.backdrop : undefined;
  const playPause = () => (status.paused ? void mediaRef.current?.play() : mediaRef.current?.pause());
  const seek = (time: number) => {
    if (mediaRef.current) mediaRef.current.currentTime = time;
    setStatus((v) => ({ ...v, time }));
  };
  const mute = () => {
    if (mediaRef.current) mediaRef.current.muted = !mediaRef.current.muted;
  };
  const clearQueue = () => {
    setSize('bar');
    player.close();
  };
  const togglePanel = (which: 'queue' | 'details') => setPanel((v) => (v === which ? null : which));
  const speedSelect = (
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
  );

  /** The server replaced the file, so fetch it again from the same position. */
  const onSaved = (saved: MediaInfo) => {
    if (file) setLoaded({ file, info: saved });
    const el = mediaRef.current;
    if (!el) return;
    reloadAt.current = { src: current.src, at: el.currentTime };
    el.autoplay = !el.paused;
    el.load();
  };

  return (
    <section
      aria-label="Player"
      className={`text-xs ${full ? 'player-rise fixed inset-0 z-50 overflow-x-hidden overflow-y-auto overscroll-contain bg-slate-950' : 'sticky bottom-0 z-30 border-t border-slate-700 bg-slate-900/95 backdrop-blur'}`}
    >
      {backdrop && (
        <div aria-hidden="true" className="fixed inset-0 overflow-hidden pointer-events-none">
          <img src={backdrop} alt="" className="w-full h-full object-cover scale-125 opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/30 via-slate-950/70 to-slate-950" />
        </div>
      )}
      <div
        className={
          full
            ? 'relative mx-auto w-full max-w-[min(32rem,max(20rem,48vh))] min-h-full flex flex-col justify-center pt-14 pb-[max(1.5rem,env(safe-area-inset-bottom))]'
            : `max-w-4xl mx-auto px-4 ${mini ? 'py-2' : 'py-3'}`
        }
      >
        {!mini && panel === 'details' && (
          <div className={full ? 'order-last mt-4 px-5 sm:px-0' : ''}>
            {info && file ? (
              <TrackDetails key={file} file={file} info={info} artworkUrl={full ? undefined : current.artworkUrl} onSaved={onSaved} />
            ) : (
              <p className="mb-3 text-slate-400">No details could be read for this file.</p>
            )}
          </div>
        )}
        {!mini && panel === 'queue' && (
          <ol
            ref={queueRef}
            aria-label="Queue"
            className={`max-h-48 overflow-auto space-y-1 ${full ? 'order-last mt-4 shrink-0 px-5 sm:px-0' : 'mb-3'}`}
          >
            {queue.tracks.map((t, i) => (
              <li
                // The same file may be queued twice, so number the repeats; a key by position would not follow a move.
                key={`${t.id}#${queue.tracks.slice(0, i).filter((o) => o.id === t.id).length}`}
                draggable
                onDragStart={(e) => {
                  dragFrom.current = i;
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer?.setData('text/plain', t.title); // Firefox starts no drag without data
                }}
                onDragOver={(e) => {
                  if (dragFrom.current !== null) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom.current !== null) player.move(dragFrom.current, i);
                  dragFrom.current = null;
                }}
                onDragEnd={() => {
                  dragFrom.current = null;
                }}
                className={`flex items-center gap-3 rounded px-3 py-1 cursor-grab ${i === queue.index ? 'bg-slate-700' : 'bg-slate-800/60'}`}
              >
                <span aria-hidden="true" title="Drag to reorder" className="text-slate-500">
                  ⋮⋮
                </span>
                <button
                  onClick={() => goTo(i)}
                  aria-current={i === queue.index || undefined}
                  className="min-w-0 flex-1 truncate text-left text-slate-200 hover:underline cursor-pointer"
                >
                  {t.title}
                </button>
                {([true, false] as const).map((up) => (
                  <button
                    key={String(up)}
                    data-move
                    onClick={() => {
                      const to = up ? i - 1 : i + 1;
                      refocus.current = { at: to, up };
                      player.move(i, to);
                    }}
                    disabled={up ? i === 0 : i === queue.tracks.length - 1}
                    aria-label={`Move ${t.title} ${up ? 'up' : 'down'}`}
                    className="shrink-0 px-1 text-slate-300 hover:text-white cursor-pointer disabled:opacity-30 disabled:cursor-default"
                  >
                    {up ? '↑' : '↓'}
                  </button>
                ))}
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
        {full && !current.video && art && (
          <div key={art} className="player-rise mb-5">
            <Artwork src={art} playing={!status.paused} onShape={(value) => setShape({ src: art, value })} />
          </div>
        )}
        <div className={`flex items-center gap-3 ${mini ? '' : 'mb-2'} ${full ? 'px-5 sm:px-0' : ''}`}>
          {full && !current.video && art ? null : art ? (
            <img src={art} alt="" className={`${mini ? 'w-9 h-9' : 'w-14 h-14'} shrink-0 rounded object-cover bg-black`} />
          ) : (
            <span
              aria-hidden="true"
              className={`${mini ? 'w-9 h-9' : 'w-14 h-14'} shrink-0 rounded bg-slate-800 flex items-center justify-center text-slate-500`}
            >
              <HiMusicalNote className={mini ? 'w-4 h-4' : 'w-6 h-6'} />
            </span>
          )}
          <div className="min-w-0 flex-1" title={current.id}>
            <div className={`truncate ${full ? 'text-2xl font-bold text-white' : 'text-sm text-slate-200'}`}>{title}</div>
            {byline && <div className={`truncate text-slate-400 ${full ? 'text-sm mt-0.5' : ''}`}>{byline}</div>}
          </div>
          {mini && (
            <div className="flex items-center">
              <IconButton label="Previous" onClick={() => goTo(previous)} disabled={previous === null}>
                <HiBackward className="w-4 h-4" />
              </IconButton>
              <IconButton label={status.paused ? 'Play' : 'Pause'} onClick={playPause}>
                {status.paused ? <HiPlay className="w-5 h-5" /> : <HiPause className="w-5 h-5" />}
              </IconButton>
              <IconButton label="Next" onClick={() => goTo(next)} disabled={next === null}>
                <HiForward className="w-4 h-4" />
              </IconButton>
              <IconButton label={status.muted ? 'Unmute' : 'Mute'} onClick={mute}>
                {status.muted ? <HiSpeakerXMark className="w-4 h-4" /> : <HiSpeakerWave className="w-4 h-4" />}
              </IconButton>
            </div>
          )}
          <div className={full ? 'absolute top-3 right-3 flex items-center gap-1' : 'flex items-center self-start'}>
            {mini ? (
              <IconButton label="Restore player" onClick={() => setSize('bar')}>
                <HiChevronUp className="w-4 h-4" />
              </IconButton>
            ) : (
              <IconButton label="Minimize player" onClick={() => setSize('mini')}>
                <HiChevronDown className="w-4 h-4" />
              </IconButton>
            )}
            {full ? (
              <IconButton label="Exit full screen" onClick={() => setSize('bar')}>
                <HiArrowsPointingIn className="w-4 h-4" />
              </IconButton>
            ) : (
              <IconButton label="Maximize player" onClick={() => setSize('full')}>
                <HiArrowsPointingOut className="w-4 h-4" />
              </IconButton>
            )}
          </div>
        </div>
        {mini && <SeekBar time={status.time} duration={status.duration} onSeek={seek} />}
        {current.video ? (
          <video {...mediaProps} className={`w-full rounded bg-black ${mini ? 'hidden' : full ? 'max-h-[60vh]' : 'max-h-64'}`} />
        ) : (
          <audio {...mediaProps} className={size === 'bar' ? 'w-full' : 'hidden'} />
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
        {size === 'bar' && (
          <div className="mt-2 flex flex-wrap items-center gap-2 select-none">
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
            {speedSelect}
            {file && (
              <button onClick={() => togglePanel('details')} aria-expanded={panel === 'details'} className={`${BUTTON} ml-auto`}>
                Details
              </button>
            )}
            <button onClick={() => togglePanel('queue')} aria-expanded={panel === 'queue'} className={`${BUTTON} ${file ? '' : 'ml-auto'}`}>
              Queue ({queue.index + 1}/{queue.tracks.length})
            </button>
            {panel === 'queue' && (
              <button onClick={clearQueue} className={BUTTON}>
                Clear queue
              </button>
            )}
          </div>
        )}
        {full && (
          <div className="px-5 sm:px-0">
            <FullControls
              video={current.video}
              status={status}
              onSeek={seek}
              onPlayPause={playPause}
              onMute={mute}
              onPrevious={previous === null ? undefined : () => goTo(previous)}
              onNext={next === null ? undefined : () => goTo(next)}
              shuffle={Boolean(queue.unshuffled)}
              onShuffle={player.toggleShuffle}
              repeat={repeat}
              onRepeat={player.cycleRepeat}
              speedSelect={speedSelect}
              panel={panel}
              onPanel={togglePanel}
              hasDetails={Boolean(file)}
              position={`${queue.index + 1}/${queue.tracks.length}`}
              onClear={clearQueue}
            />
          </div>
        )}
      </div>
    </section>
  );
};

export default PlayerBar;
