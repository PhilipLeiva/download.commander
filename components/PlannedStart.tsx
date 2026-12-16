import React, { useState } from 'react';
import type { Playlist } from '../lib/playlists';
import type { StreamCommand, StreamStatus } from '../lib/runner';
import { button, FIELD } from './ui';

interface Props {
  planned: StreamStatus['planned'];
  playlists: Playlist[];
  send: (command: StreamCommand) => Promise<void>;
}

/** The value of a date and time field, which is in local time. */
const fieldValue = (ms: number) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const HOUR = 3600_000;

/** Pick a playlist and a time; the listener page counts down and the stream starts itself. */
const PlannedStart: React.FC<Props> = ({ planned, playlists, send }) => {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState('');
  const [chosen, setChosen] = useState('');
  const playable = playlists.filter((p) => p.items.length > 0);
  const playlistId = playable.some((p) => p.id === chosen) ? chosen : (playable[0]?.id ?? '');

  if (planned) {
    const name = playlists.find((p) => p.id === planned.playlistId)?.name ?? 'a playlist that is gone';
    const time = new Date(planned.at).toLocaleString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <span>
          Starts by itself on {time} with {name}.
        </span>
        <button type="button" onClick={() => send({ action: 'unschedule' })} className={button('quiet')}>
          Cancel planned start
        </button>
      </p>
    );
  }
  if (!playable.length) return null;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setWhen(fieldValue(Math.ceil((Date.now() + HOUR / 2) / (HOUR / 2)) * (HOUR / 2)));
          setOpen(true);
        }}
        className={button('quiet')}
      >
        Plan a start time
      </button>
    );
  return (
    <form
      aria-label="Plan a start time"
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        void send({ action: 'schedule', playlistId, at: new Date(when).getTime() });
      }}
    >
      <select
        aria-label="Playlist to start"
        value={playlistId}
        onChange={(e) => setChosen(e.target.value)}
        className={`${FIELD} px-3 py-1.5 text-xs`}
      >
        {playable.map((p) => (
          <option key={p.id} value={p.id} className="bg-slate-900">
            {p.name}
          </option>
        ))}
      </select>
      <input
        type="datetime-local"
        aria-label="Start time"
        required
        value={when}
        onChange={(e) => setWhen(e.target.value)}
        className={`${FIELD} px-3 py-1.5 text-xs scheme-dark`}
      />
      <button type="submit" className={button('primary')}>
        Plan start
      </button>
      <button type="button" onClick={() => setOpen(false)} className={button('quiet')}>
        Close
      </button>
    </form>
  );
};

export default PlannedStart;
