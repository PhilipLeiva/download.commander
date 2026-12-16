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
import { loadAutoLyrics, saveAutoLyrics } from '../lib/lyricsPref';
import { chooseWords, parseSidecar } from '../lib/lyrics';
import { getMediaInfo, getSidecar, saveTags } from '../lib/runner';
import type { Sidecar } from '../lib/lyrics';
import type { MediaInfo } from '../lib/tags';
import { useConvert } from '../hooks/useConvert';
import { convertedUrl } from '../lib/runner';
import Artwork, { useArtwork } from './Artwork';
import FullControls from './FullControls';
import LyricsView from './LyricsView';
import PlayerPanel, { type Panel } from './PlayerPanel';
import QueueList from './QueueList';
import SeekBar from './SeekBar';
import TrackDetails from './TrackDetails';
import { button } from './ui';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const SKIP_SECONDS = 10;
const SAVE_EVERY_MS = 5000;
/** Matches the exit animation in index.css. */
const PANEL_EXIT_MS = 180;
const BUTTON = `${button()} aria-expanded:bg-white aria-expanded:text-slate-900`;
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
  /** "Play anyway": a file the browser could not play, converted by the container. */
  const convert = useConvert(current?.file);
  const [speed, setSpeed] = useState(1);
  const [size, setSize] = useState<Size>('bar');
  /** What our own controls show (minimized and full window); the bar uses the browser's. */
  const [status, setStatus] = useState({ paused: true, muted: false, time: 0, duration: 0 });
  const [panel, setPanel] = useState<Panel | null>(null);
  const [closing, setClosing] = useState(false);
  const [autoLyrics, setAutoLyrics] = useState(loadAutoLyrics);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Tags of the last file read; `info` is null if reading failed. */
  const [loaded, setLoaded] = useState<{ file: string; info: MediaInfo | null } | null>(null);
  /** Where to carry on after the file under the player was rewritten. */
  const reloadAt = useRef<{ src: string; at: number } | null>(null);

  const showPanel = (which: Panel | null) => {
    clearTimeout(closeTimer.current);
    setClosing(false);
    setPanel(which);
  };
  const closePanel = () => {
    setClosing(true);
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => showPanel(null), PANEL_EXIT_MS);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const file = current?.file;
  useEffect(() => {
    if (!file) return;
    let live = true;
    getMediaInfo(file)
      .then((info) => live && setLoaded({ file, info }))
      .catch(() => live && setLoaded({ file, info: null })); // no tags: the file name is shown instead
    return () => {
      live = false;
    };
  }, [file]);
  const pending = Boolean(file) && loaded?.file !== file;
  const info = (!pending && file && loaded?.info) || undefined;
  const title = info?.tags.title || current?.title || '';
  const byline = [info?.tags.artist, info?.tags.album, info?.tags.genre].filter(Boolean).join(' · ');
  /** Bumped when a save may have changed the picture, so it is fetched again. */
  const [artRev, setArtRev] = useState(0);
  const art = info?.hasArtwork && current?.artworkUrl ? (artRev ? `${current.artworkUrl}&v=${artRev}` : current.artworkUrl) : undefined;
  const [sidecar, setSidecar] = useState<{ file: string; found: Sidecar | null } | null>(null);
  const [savingLyrics, setSavingLyrics] = useState(false);
  const [lyricsMessage, setLyricsMessage] = useState<{ file: string; text: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!file) return;
    let live = true;
    getSidecar(file)
      .then((found) => live && setSidecar({ file, found }))
      .catch(() => live && setSidecar({ file, found: null }));
    return () => {
      live = false;
    };
  }, [file]);
  /** A `.lrc` file was just written beside the track: read it again. */
  const refreshSidecar = () => {
    if (file) void getSidecar(file).then((found) => setSidecar({ file, found }));
  };
  // Captions belong to what is said, not sung, so they are only offered as lyrics for audio. An .lrc file always is.
  const found = sidecar?.file === file ? sidecar?.found : null;
  const beside = found && (found.kind === 'lrc' || !current?.video) ? found : null;
  const words = file && !pending ? chooseWords(info?.tags.lyrics, beside ? parseSidecar(beside) : []) : null;
  const lyrics = words?.text;
  // What is on screen: the last picture stays until the next track's is ready.
  const picture = useArtwork(pending ? null : art);

  // Opt-in: bring up the lyrics when a track with lyrics loads, but never take over a panel that is already open.
  const autoShown = useRef<string>('');
  useEffect(() => {
    if (!autoLyrics || !lyrics || !file || autoShown.current === file) return;
    autoShown.current = file;
    setPanel((open) => open ?? 'lyrics');
  }, [autoLyrics, lyrics, file]);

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
  const panelOpen = Boolean(current) && size !== 'mini' && panel !== null && !closing;
  // While the player covers the window: no scrolling behind it.
  useEffect(() => {
    if (!covering) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [covering]);
  // Escape closes the panel first, then leaves the full window.
  useEffect(() => {
    if (!covering && !panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (panelOpen) closePanel();
      else setSize('bar');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!current) return null;
  const playingConverted = convert.ready && Boolean(current.file);
  const src = playingConverted ? convertedUrl(current.file!) : current.src;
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
    src,
    controls: size === 'bar' || (full && current.video),
    autoPlay: true,
    preload: 'metadata' as const,
    'aria-label': `Playing ${title}`,
    onError: () => setFailedSrc(src),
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

  const backdrop = full ? picture?.backdrop : undefined;
  /** The full window shows music as a large cover; everything else has the small one beside the title. */
  const cover = full && !current.video;
  // While the next track is read, its predecessor's form stays (inert) so the open panel does not collapse.
  const details = file && loaded?.info ? { file: loaded.file, info: loaded.info } : undefined;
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
    showPanel(null);
    player.close();
  };
  const togglePanel = (which: Panel) => (panel === which && !closing ? closePanel() : showPanel(which));
  /** A file without a path has no tags to show, so only the queue is offered. */
  const shown: Panel | null = (panel === 'details' && !file) || (panel === 'lyrics' && !lyrics) ? 'queue' : panel;
  const openPanel = closing ? null : shown;
  // The visible pill matches the other buttons; the real select lies invisibly over it, so the whole pill opens it.
  const speedSelect = (
    <label
      className={`relative flex items-center gap-1.5 rounded-full bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer transition active:scale-95 focus-within:outline-2 focus-within:outline-emerald-400 ${full ? 'px-3.5 py-2' : 'px-3 py-1.5'}`}
    >
      Speed
      <span aria-hidden="true" className="tabular-nums">
        {speed}×
      </span>
      <HiChevronDown aria-hidden="true" className="w-3 h-3 text-slate-400" />
      <select
        aria-label="Speed"
        value={speed}
        onChange={(e) => {
          const value = Number(e.target.value);
          setSpeed(value);
          if (mediaRef.current) mediaRef.current.defaultPlaybackRate = mediaRef.current.playbackRate = value;
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s} className="bg-slate-900 text-slate-200">
            {s}×
          </option>
        ))}
      </select>
    </label>
  );

  /** The server replaced the file, so fetch it again from the same position. */
  const onSaved = (saved: MediaInfo) => {
    setArtRev((n) => n + 1);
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
      className={`text-xs ${full ? 'player-rise fixed inset-0 z-50 overflow-hidden bg-slate-950' : 'sticky bottom-0 z-30 border-t border-slate-700 bg-slate-900/95 backdrop-blur'}`}
    >
      {backdrop && (
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none">
          <img src={backdrop} alt="" className="w-full h-full object-cover scale-125 opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/30 via-slate-950/70 to-slate-950" />
        </div>
      )}
      {!mini && shown && (
        <PlayerPanel
          panel={shown}
          hasDetails={Boolean(file)}
          hasLyrics={Boolean(lyrics)}
          closing={closing}
          sheet={full}
          onPanel={showPanel}
          onClose={closePanel}
        >
          {shown === 'queue' ? (
            <QueueList
              queue={queue}
              playing={!status.paused}
              onPlay={goTo}
              onMove={player.move}
              onRemove={player.remove}
              onClear={clearQueue}
            />
          ) : shown === 'lyrics' && words ? (
            <LyricsView
              words={words}
              time={status.time}
              onSeek={seek}
              saving={savingLyrics}
              message={lyricsMessage?.file === file ? lyricsMessage : null}
              onSave={
                words.fromSidecar && !info?.tags.lyrics && file
                  ? async () => {
                      setSavingLyrics(true);
                      setLyricsMessage(null);
                      try {
                        onSaved(await saveTags(file, { lyrics: words.text }));
                        setLyricsMessage({ file, text: 'Saved into the file.', ok: true });
                      } catch (err) {
                        setLyricsMessage({ file, text: err instanceof Error ? err.message : 'Could not save', ok: false });
                      } finally {
                        setSavingLyrics(false);
                      }
                    }
                  : undefined
              }
              auto={autoLyrics}
              onAuto={(on) => {
                setAutoLyrics(on);
                saveAutoLyrics(on);
              }}
            />
          ) : details && (pending || info) ? (
            <div key={details.file} inert={pending} className="flex flex-col min-h-0">
              <TrackDetails
                file={details.file}
                info={details.info}
                artworkUrl={pending ? picture?.src : (picture?.src ?? current.artworkUrl)}
                onSaved={onSaved}
                duration={status.duration || undefined}
                onLrcSaved={refreshSidecar}
              />
            </div>
          ) : (
            <p className="px-5 pb-4 text-slate-400">No details could be read for this file.</p>
          )}
        </PlayerPanel>
      )}
      <div className={full ? 'relative h-full overflow-x-hidden overflow-y-auto overscroll-contain' : ''}>
        <div
          className={
            full
              ? 'relative mx-auto w-full max-w-[min(32rem,max(20rem,48vh))] min-h-full flex flex-col justify-center pt-14 pb-[max(1.5rem,env(safe-area-inset-bottom))]'
              : `max-w-4xl mx-auto px-4 ${mini ? 'py-2' : 'py-3'}`
          }
        >
          {cover && (
            <div className="mb-5">
              <Artwork picture={picture} playing={!status.paused} />
            </div>
          )}
          <div className={`flex items-center gap-3 ${mini ? '' : 'mb-2'} ${full ? 'h-14 px-5 sm:px-0' : ''}`}>
            {cover ? null : picture ? (
              <img src={picture.src} alt="" className={`${mini ? 'w-9 h-9' : 'w-14 h-14'} shrink-0 rounded object-cover bg-black`} />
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
              {/* The full window keeps this line even when empty, so nothing below it moves. */}
              {(byline || full) && <div className={`truncate text-slate-400 ${full ? 'text-sm mt-0.5 h-5' : ''}`}>{byline}</div>}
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
          {/* A fixed shape, so loading the next video does not resize it. Full window: the same square as cover art. */}
          {current.video ? (
            <video
              {...mediaProps}
              className={`w-full rounded ${mini ? 'hidden' : full ? 'aspect-square mb-5' : 'aspect-video max-h-64 bg-black'}`}
            />
          ) : (
            <audio {...mediaProps} className={size === 'bar' ? 'w-full' : 'hidden'} />
          )}
          {failedSrc === src && (
            <div role="alert" className="mt-2 text-yellow-400">
              {playingConverted ? (
                <p>Even the converted copy would not play here.</p>
              ) : (
                <p>Your browser cannot play this file (common for .mkv or some codecs).</p>
              )}
              {!playingConverted && current.file && (
                <p className="mt-1 flex flex-wrap items-center gap-2">
                  {convert.status?.state === 'running' ? (
                    <>
                      <span aria-live="polite">Converting so it plays here... {convert.status.percent}%</span>
                      <button type="button" onClick={convert.cancel} className={BUTTON}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={convert.start} className={BUTTON}>
                      {convert.status?.state === 'failed' ? 'Try converting again' : 'Play anyway'}
                    </button>
                  )}
                  {convert.status?.state === 'failed' && <span>{convert.status.error ?? 'Could not convert this file.'}</span>}
                </p>
              )}
              {current.downloadUrl && (
                <p className="mt-1">
                  <a href={current.downloadUrl} download className="underline">
                    Download it
                  </a>{' '}
                  and open it in a media player instead.
                </p>
              )}
            </div>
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
              {lyrics && (
                <button onClick={() => togglePanel('lyrics')} aria-expanded={openPanel === 'lyrics'} className={`${BUTTON} ml-auto`}>
                  Lyrics
                </button>
              )}
              {file && (
                <button
                  onClick={() => togglePanel('details')}
                  aria-expanded={openPanel === 'details'}
                  className={`${BUTTON} ${lyrics ? '' : 'ml-auto'}`}
                >
                  Details
                </button>
              )}
              <button
                onClick={() => togglePanel('queue')}
                aria-expanded={openPanel === 'queue'}
                className={`${BUTTON} ${file ? '' : 'ml-auto'}`}
              >
                Queue ({queue.index + 1}/{queue.tracks.length})
              </button>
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
                panel={openPanel}
                onPanel={togglePanel}
                hasDetails={Boolean(file)}
                hasLyrics={Boolean(lyrics)}
                position={`${queue.index + 1}/${queue.tracks.length}`}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default PlayerBar;
