import React, { useEffect, useRef } from 'react';
import { activeLine, type Words } from '../lib/lyrics';

interface Props {
  words: Words;
  /** Seconds into the track, for following along. */
  time: number;
  onSeek: (time: number) => void;
  auto: boolean;
  onAuto: (on: boolean) => void;
  /** Offered when the words come from a file beside the track and the track's own tags have none. */
  onSave?: () => void;
  saving: boolean;
  message: { text: string; ok: boolean } | null;
}

/** After the listener scrolls by hand, the list stays where they put it this long before following the music again. */
const FOLLOW_PAUSE_MS = 6000;

const BOX =
  'panel-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pb-3 text-base leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40';

/** The words of the current track as text (never markup). Timed lines follow the music and can be clicked to jump there. */
const LyricsView: React.FC<Props> = ({ words, time, onSeek, auto, onAuto, onSave, saving, message }) => {
  const current = useRef<HTMLButtonElement | null>(null);
  const heldUntil = useRef(0);
  const hold = () => {
    heldUntil.current = Date.now() + FOLLOW_PAUSE_MS;
  };
  const at = words.timed ? activeLine(words.timed, time) : -1;
  useEffect(() => {
    if (Date.now() < heldUntil.current) return; // reading ahead or back: leave it alone
    // `scrollIntoView` is missing in some test environments.
    current.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [at]);

  return (
    <div className="flex flex-col min-h-0">
      {words.timed ? (
        <div
          tabIndex={0}
          aria-label="Lyrics"
          onWheel={hold}
          onTouchMove={hold}
          onKeyDown={hold}
          onPointerDown={hold}
          className={`${BOX} space-y-0.5`}
        >
          {words.timed.map((line, i) => (
            <button
              key={i}
              ref={i === at ? current : undefined}
              type="button"
              dir="auto"
              aria-current={i === at ? 'true' : undefined}
              onClick={() => {
                heldUntil.current = 0; // jumping to a line means: follow from there
                onSeek(line.time ?? 0);
              }}
              className={`block w-full rounded-lg px-2 py-1 text-start break-words cursor-pointer transition-colors hover:bg-white/5 ${i === at ? 'font-semibold text-white' : 'text-slate-400'}`}
            >
              {line.text}
            </button>
          ))}
        </div>
      ) : (
        <div tabIndex={0} aria-label="Lyrics" className={`${BOX} break-words text-slate-100`}>
          {/* One paragraph per line, each choosing its own direction (Arabic and Hebrew run right to left). */}
          {words.text.split(/\r\n|\r|\n/).map((line, i) => (
            <p key={i} dir="auto" className="min-h-[1.5em] whitespace-pre-wrap">
              {line}
            </p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/5 px-5 py-3 text-slate-400">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} className="accent-emerald-500" />
          Open lyrics when a track has them
        </label>
        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            title="Writes these words, without the timing, into the file's lyrics tag"
            className="ml-auto rounded-full bg-white/10 px-3 py-1.5 text-slate-200 hover:bg-white/20 cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save into the file'}
          </button>
        )}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`w-full ${message.ok ? 'text-emerald-300' : 'text-red-400'}`}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
};

export default LyricsView;
