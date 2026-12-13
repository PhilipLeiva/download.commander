import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HiBars2, HiChevronDown, HiChevronUp, HiMusicalNote, HiXMark } from 'react-icons/hi2';
import type { Queue, Track } from '../lib/queue';

/** Row height plus the gap, for when the page cannot be measured. */
const ROW = 56;
const SMALL_BUTTON =
  'shrink-0 grid place-items-center w-7 h-8 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer transition active:scale-90 disabled:opacity-20 disabled:cursor-default disabled:hover:bg-transparent';

interface Props {
  queue: Queue;
  playing: boolean;
  onPlay: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onClear: () => void;
}

/** Cover art when the file has some, a note when it does not. Loaded only once scrolled into view. */
const Thumb: React.FC<{ track: Track }> = ({ track }) => {
  const [missing, setMissing] = useState(false);
  return missing || !track.artworkUrl ? (
    <HiMusicalNote aria-hidden="true" className="w-4 h-4 text-slate-500" />
  ) : (
    <img
      src={track.artworkUrl}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setMissing(true)}
      className="w-full h-full object-cover"
    />
  );
};

const kind = (track: Track) => (track.file ?? track.src).split('.').pop()?.toUpperCase();

const QueueList: React.FC<Props> = ({ queue, playing, onPlay, onMove, onRemove, onClear }) => {
  const listRef = useRef<HTMLOListElement>(null);
  /** The arrow to focus again once its row has moved, so it can be pressed repeatedly from the keyboard. */
  const refocus = useRef<{ at: number; up: boolean } | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; row: number } | null>(null);
  const grabbedAt = useRef(0);
  const tops = useRef(new Map<string, number>());

  // The same file may be queued twice, so number the repeats; a key by position would not follow a move.
  const keys = queue.tracks.map((t, i) => `${t.id}#${queue.tracks.slice(0, i).filter((o) => o.id === t.id).length}`);

  // Rows that changed place slide there from where they were.
  useLayoutEffect(() => {
    const rows = Array.from(listRef.current?.children ?? []) as HTMLElement[];
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const now = new Map<string, number>();
    rows.forEach((row) => {
      const key = row.dataset.key!;
      now.set(key, row.offsetTop);
      const before = tops.current.get(key);
      if (!still && before !== undefined && before !== row.offsetTop)
        row.animate?.([{ transform: `translateY(${before - row.offsetTop}px)` }, { transform: 'none' }], {
          duration: 260,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
    });
    tops.current = now;
  });

  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    const buttons = listRef.current?.children[target.at]?.querySelectorAll<HTMLButtonElement>('button[data-move]');
    if (!buttons) return;
    const [up, down] = buttons;
    const wanted = target.up ? up : down;
    (wanted.disabled ? (target.up ? down : up) : wanted).focus();
  });

  // Open on the entry that is playing.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  /** Pointer events rather than HTML drag and drop, which touch screens largely lack. */
  const startDrag = (e: React.PointerEvent, from: number) => {
    if (e.button > 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // No such pointer (a synthetic event): the drag still works while it stays over the handle.
    }
    const row = e.currentTarget.closest('li')!.getBoundingClientRect().height;
    grabbedAt.current = e.clientY + (listRef.current?.scrollTop ?? 0);
    setDrag({ from, to: from, dy: 0, row: row ? row + 4 : ROW });
  };
  const moveDrag = (e: React.PointerEvent) => {
    const list = listRef.current;
    if (!drag || !list) return;
    const box = list.getBoundingClientRect();
    if (e.clientY > box.bottom - 24) list.scrollTop += 8;
    else if (e.clientY < box.top + 24) list.scrollTop -= 8;
    const dy = e.clientY + list.scrollTop - grabbedAt.current;
    const to = Math.min(queue.tracks.length - 1, Math.max(0, drag.from + Math.round(dy / drag.row)));
    setDrag({ ...drag, to, dy });
  };
  const endDrag = () => {
    if (drag && drag.to !== drag.from) {
      tops.current.clear(); // the rows are already where they are going
      onMove(drag.from, drag.to);
    }
    setDrag(null);
  };
  /** How far a row steps aside to leave room for the one being dragged. */
  const offset = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.row;
    if (i < drag.from && i >= drag.to) return drag.row;
    return 0;
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-5 pb-1 text-slate-400">
        <span>
          {queue.index + 1} of {queue.tracks.length}
        </span>
        <button
          type="button"
          onClick={onClear}
          className="rounded-full px-3 py-1 text-slate-300 hover:bg-red-500/15 hover:text-red-300 cursor-pointer transition"
        >
          Clear queue
        </button>
      </div>
      <ol ref={listRef} aria-label="Queue" className="panel-scroll relative min-h-0 overflow-y-auto overscroll-contain space-y-1 px-2 pb-3">
        {queue.tracks.map((t, i) => {
          const active = i === queue.index;
          const dragged = drag?.from === i;
          return (
            <li
              key={keys[i]}
              data-key={keys[i]}
              data-title={t.title}
              style={offset(i) ? { transform: `translateY(${offset(i)}px)` } : undefined}
              className={`group flex items-center gap-2 h-13 rounded-xl pr-1 ${
                dragged
                  ? 'relative z-10 bg-slate-700 shadow-xl shadow-black/50'
                  : `${drag ? 'transition-transform duration-200' : 'transition-colors'} ${active ? 'bg-emerald-400/10' : 'hover:bg-white/5'}`
              }`}
            >
              <span
                aria-hidden="true"
                title="Drag to reorder"
                onPointerDown={(e) => startDrag(e, i)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={() => setDrag(null)}
                className={`self-stretch grid place-items-center w-8 shrink-0 touch-none text-slate-600 group-hover:text-slate-400 ${drag ? 'cursor-grabbing' : 'cursor-grab'}`}
              >
                <HiBars2 className="w-4 h-4" />
              </span>
              <button
                type="button"
                onClick={() => onPlay(i)}
                aria-current={active || undefined}
                className="flex min-w-0 flex-1 items-center gap-3 self-stretch text-left cursor-pointer"
              >
                <span className="relative grid place-items-center w-10 h-10 shrink-0 overflow-hidden rounded-lg bg-slate-800">
                  <Thumb track={t} />
                  {active && (
                    <span aria-hidden="true" className={`eq absolute inset-0 ${playing ? '' : 'eq-paused'}`}>
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-sm ${active ? 'font-semibold text-emerald-300' : 'text-slate-200'}`}>
                    {t.title}
                  </span>
                  <span className="block truncate text-slate-500">
                    {active ? `${playing ? 'Now playing' : 'Paused'} · ` : ''}
                    {kind(t)}
                  </span>
                </span>
              </button>
              {([true, false] as const).map((up) => (
                <button
                  key={String(up)}
                  type="button"
                  data-move
                  onClick={() => {
                    const to = up ? i - 1 : i + 1;
                    refocus.current = { at: to, up };
                    onMove(i, to);
                  }}
                  disabled={up ? i === 0 : i === queue.tracks.length - 1}
                  aria-label={`Move ${t.title} ${up ? 'up' : 'down'}`}
                  title={up ? 'Move up' : 'Move down'}
                  className={SMALL_BUTTON}
                >
                  {up ? <HiChevronUp className="w-4 h-4" /> : <HiChevronDown className="w-4 h-4" />}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onRemove(i)}
                aria-label={`Remove ${t.title} from queue`}
                title="Remove"
                className={SMALL_BUTTON}
              >
                <HiXMark className="w-4 h-4" />
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
};

export default QueueList;
