import React from 'react';
import { HiStar, HiXMark } from 'react-icons/hi2';
import type { HistoryEntry } from '../lib/history';
import { thumbUrl } from '../lib/runner';
import { describe } from './LinkCheck';
import Thumb from './Thumb';
import { button, ICON_BUTTON, iconButton } from './ui';

interface Props {
  history: HistoryEntry[];
  /** Where it is kept, for the note at the bottom. */
  where: 'container' | 'browser';
  keep: boolean;
  error?: string;
  onUse: (entry: HistoryEntry) => void;
  onPin: (entry: HistoryEntry, pinned: boolean) => void;
  onRemove: (entry: HistoryEntry) => void;
  onClear: () => void;
}

/** Saved links: pinned ones first, then the most recent. "Use again" puts back the link and the options it was used with. */
const HistoryPanel: React.FC<Props> = ({ history, where, keep, error, onUse, onPin, onRemove, onClear }) => {
  if (history.length === 0 && keep) return null;
  const sorted = [...history.filter((e) => e.pinned), ...history.filter((e) => !e.pinned)];
  const pinned = history.filter((e) => e.pinned).length;
  // Only the container keeps pictures. Until one link has one, the rows stay as they are.
  const pictures = where === 'container' && history.some((e) => e.info?.thumb);
  return (
    <details className="mt-6 bg-slate-800/50 border border-slate-700 rounded-xl text-left">
      <summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-slate-200 select-none">
        History ({history.length}
        {pinned ? `, ${pinned} pinned` : ''})
      </summary>
      <div className="px-4 pb-4">
        {!keep && <p className="mb-2 text-xs text-amber-300">History is off in Settings: new links are not recorded.</p>}
        <ul className="divide-y divide-slate-700">
          {sorted.map((e) => (
            <li key={`${e.at}-${e.url}-${e.command}`} className="py-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onPin(e, !e.pinned)}
                aria-label={e.pinned ? `Unpin ${e.info?.title ?? e.url}` : `Pin ${e.info?.title ?? e.url}`}
                aria-pressed={Boolean(e.pinned)}
                title={e.pinned ? 'Pinned: kept until you unpin it' : 'Pin to keep it'}
                className={iconButton(e.pinned ? 'text-amber-300' : undefined)}
              >
                <HiStar className="w-4 h-4" />
              </button>
              {/* On a phone the picture goes above the text, which would otherwise have no room left. */}
              <div className="min-w-0 grow flex flex-col sm:flex-row sm:items-center gap-x-3 gap-y-1">
                {pictures && (
                  <span
                    className={`${e.info?.thumb ? 'flex' : 'hidden sm:flex'} shrink-0 w-16 h-9 items-center justify-center overflow-hidden rounded bg-slate-900`}
                  >
                    <Thumb src={e.info?.thumb && thumbUrl(e.info.thumb)} />
                  </span>
                )}
                <div className="min-w-0 max-w-full">
                  <div dir="auto" className="truncate text-left text-sm text-slate-200" title={e.url}>
                    {e.info?.title ?? e.url}
                  </div>
                  <div className="truncate text-xs text-slate-400">
                    {e.info ? `${describe(e.info) ? `${describe(e.info)} · ` : ''}` : ''}
                    {e.via === 'run' ? 'Run in container' : 'Copied'} · {new Date(e.at).toLocaleString()}
                  </div>
                  {e.info && (
                    <div className="truncate text-xs text-slate-500" title={e.url}>
                      {e.url}
                    </div>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => onUse(e)} className={`shrink-0 ${button()}`}>
                Use again
              </button>
              <button type="button" onClick={() => onRemove(e)} aria-label={`Remove ${e.info?.title ?? e.url}`} className={ICON_BUTTON}>
                <HiXMark className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-400">
          {where === 'container' ? 'Kept on your container, shared by every device you use it from.' : 'Stored only in this browser.'}{' '}
          <button type="button" onClick={onClear} className={button('quietDanger')}>
            Clear history
          </button>
        </p>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
    </details>
  );
};

export default HistoryPanel;
