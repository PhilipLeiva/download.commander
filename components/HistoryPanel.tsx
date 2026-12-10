import React from 'react';
import type { HistoryEntry } from '../lib/history';

interface Props {
  history: HistoryEntry[];
  onUse: (url: string) => void;
  onClear: () => void;
}

/** Recent links, kept in this browser only. Using one puts its URL back in the box; the command is rebuilt from current options. */
const HistoryPanel: React.FC<Props> = ({ history, onUse, onClear }) => {
  if (history.length === 0) return null;
  return (
    <details className="mt-6 bg-slate-800/50 border border-slate-700 rounded-xl text-left">
      <summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-slate-200 select-none">Recent ({history.length})</summary>
      <div className="px-4 pb-4">
        <ul className="divide-y divide-slate-700">
          {history.map((e) => (
            <li key={`${e.at}-${e.url}`} className="py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm text-slate-200" title={e.url}>
                  {e.url}
                </div>
                <div className="text-xs text-slate-400">
                  {e.via === 'run' ? 'Run in container' : 'Copied'} · {new Date(e.at).toLocaleString()}
                </div>
              </div>
              <button
                onClick={() => onUse(e.url)}
                className="shrink-0 px-3 py-1 rounded text-xs font-medium bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
              >
                Use again
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-400">
          Stored only in this browser.{' '}
          <button onClick={onClear} className="underline hover:text-slate-200 cursor-pointer">
            Clear history
          </button>
        </p>
      </div>
    </details>
  );
};

export default HistoryPanel;
