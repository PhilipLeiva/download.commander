import React, { useState } from 'react';
import { PLAYLIST_NAME_MAX } from '../lib/playlists';
import { button, FIELD } from './ui';

interface Props {
  label: string;
  submit: string;
  initial?: string;
  autoFocus?: boolean;
  /** Answers with a message if the name could not be used. */
  onSubmit: (name: string) => Promise<string | null>;
}

const PlaylistNameForm: React.FC<Props> = ({ label, submit, initial = '', autoFocus, onSubmit }) => {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const problem = await onSubmit(name);
    setBusy(false);
    setError(problem);
    if (!problem) setName('');
  };

  return (
    <form onSubmit={send} className="w-full">
      <div className="flex gap-2">
        <input
          aria-label={label}
          placeholder={label}
          value={name}
          maxLength={PLAYLIST_NAME_MAX}
          autoFocus={autoFocus}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          className={`${FIELD} min-w-0 flex-1 px-3 py-1.5 text-sm`}
        />
        <button type="submit" disabled={busy || !name.trim()} className={button('secondary')}>
          {submit}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </form>
  );
};

export default PlaylistNameForm;
