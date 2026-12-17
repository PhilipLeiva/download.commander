import React from 'react';
import type { StreamStatus } from '../lib/runner';

const LOOK = {
  starting: ['bg-slate-500', 'Starting'],
  good: ['bg-emerald-400', 'Stream is healthy'],
  low: ['bg-amber-400', 'Running low: listeners may hear a gap'],
  down: ['bg-red-400', 'Reconnecting to the streaming server: listeners may hear a gap'],
} as const;

const agoText = (seconds: number): string => {
  const m = Math.round(seconds / 60);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

/** How the stream is doing, for the host: what listeners would notice, and what went wrong since the show began. */
const StreamHealth: React.FC<{ health: StreamStatus['health'] }> = ({ health }) => {
  if (!health) return null;
  const { state, ahead, problems, levels } = health;
  const [dot, label] = LOOK[state];
  const last = problems.length > 0 && `Last problem: ${problems[0].text} (${agoText(problems[0].ago)})`;
  const reduced = levels.slice(1).filter((l) => l.listeners > 0);
  return (
    <div className="space-y-1 text-xs text-slate-400">
      <p className="flex flex-wrap items-center gap-x-2">
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
        {/* Only the state is announced: the seconds change all the time. */}
        <span role="status">{label}</span>
        {ahead !== null && (
          <span title="Music already sent ahead. It covers for short trouble; about 8 seconds is normal.">
            · {Math.round(ahead)} s in hand
          </span>
        )}
      </p>
      {reduced.length > 0 && (
        <p>On lower quality, by choice or because of a slow connection: {reduced.map((l) => `${l.listeners} on ${l.name}`).join(', ')}</p>
      )}
      {problems.length === 1 && problems[0].times === 1 && <p className="break-words">{last}</p>}
      {(problems.length > 1 || problems[0]?.times > 1) && (
        <details>
          <summary className="cursor-pointer break-words">{last}</summary>
          <ul aria-label="Problems in this show" className="mt-1 space-y-0.5 pl-4 text-slate-500">
            {problems.map((p) => (
              <li key={p.text} className="break-words">
                {p.text}
                {p.times > 1 && `, ${p.times} times`} · {agoText(p.ago)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default StreamHealth;
