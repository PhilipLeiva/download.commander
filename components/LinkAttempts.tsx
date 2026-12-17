import React from 'react';
import type { Attempt, LinkState } from '../lib/attempts';

const STATE: Record<LinkState, [label: string, style: string]> = {
  done: ['Downloaded', 'text-green-400'],
  running: ['Running', 'text-yellow-400'],
  failed: ['Failed', 'text-red-400'],
  cancelled: ['Cancelled', 'text-slate-400'],
  unknown: ['Tried, result unknown', 'text-slate-300'],
  untried: ['Not tried yet', 'text-slate-400'],
};

/** How one saved link stands, with every attempt behind a disclosure. */
const LinkAttempts: React.FC<{ state: LinkState; attempts: Attempt[] }> = ({ state, attempts }) => {
  const [label, style] = STATE[state];
  if (attempts.length === 0) return <p className={`mt-1 text-xs ${style}`}>{label}</p>;
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer select-none text-slate-400">
        <span className={style}>{label}</span> · {attempts.length} {attempts.length === 1 ? 'attempt' : 'attempts'}
      </summary>
      <ul className="mt-1 space-y-1 text-slate-400">
        {attempts.map((a, i) => (
          <li key={`${a.at}-${i}`} className="rounded bg-slate-900/60 px-3 py-1.5">
            {new Date(a.at).toLocaleString()} · {a.via === 'run' ? 'Run here' : 'Copied command'} ·{' '}
            {a.status ? <span className={STATE[a.status][1]}>{a.status}</span> : 'result unknown'}
            {a.error && (
              <span dir="auto" className="block text-red-300 break-words [overflow-wrap:anywhere]">
                {a.error}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
};

export default LinkAttempts;
