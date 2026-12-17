import React, { useEffect } from 'react';
import type { NotesState } from '../../hooks/useNotes';
import { NOTES_MAX_CHARS, findLinks } from '../../lib/notes';
import { button, FIELD } from '../ui';

interface Props {
  notes: NotesState;
  /** Put a link into the generator's URL box. */
  onUse: (url: string) => void;
  /** Start downloading a link in the container. Left out where there is no container to run it. */
  onRun?: (url: string) => void;
}

const NotesView: React.FC<Props> = ({ notes, onUse, onRun }) => {
  const { text, setText, place, locked, unsaved, problem, reload, keepMine } = notes;
  // Pick up changes made in another tab or on another device.
  useEffect(() => void reload(), [reload]);
  const links = findLinks(text);

  if (locked)
    return (
      <section className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 text-sm text-slate-300">
        Sign in on the main page to see your notes.
      </section>
    );

  return (
    <section className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
      <label htmlFor="notes" className="block text-lg font-semibold text-slate-100">
        Notes
      </label>
      <p className="mt-1 text-sm text-slate-400">Links and anything else to come back to. Saved as you type.</p>
      <textarea
        id="notes"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={!place}
        maxLength={NOTES_MAX_CHARS}
        rows={14}
        className={`${FIELD} mt-4 w-full p-3 font-mono text-sm resize-y`}
      />
      <p role="status" className="mt-2 text-xs text-slate-400">
        {problem === 'load' && 'Could not load your notes.'}
        {problem === 'save' && 'Not saved. Type again to retry.'}
        {problem === 'conflict' && 'Not saved: the notes were changed somewhere else.'}
        {!problem && !place && 'Loading…'}
        {!problem && place && (unsaved ? 'Saving…' : place === 'server' ? 'Saved on the server.' : 'Saved in this browser only.')}
      </p>
      {problem === 'load' && (
        <button onClick={() => void reload()} className={`mt-2 ${button()}`}>
          Try again
        </button>
      )}
      {problem === 'conflict' && (
        <div className="mt-2 flex gap-2">
          <button onClick={() => void reload(true)} className={button()}>
            Load the other version
          </button>
          <button onClick={() => void keepMine()} className={button()}>
            Keep mine
          </button>
        </div>
      )}
      {links.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-semibold text-slate-200">Links ({links.length})</h2>
          {onRun && (
            <p className="mt-1 text-xs text-slate-400">Run here downloads in the container, with the options set on the Download tab.</p>
          )}
          <ul className="mt-2 divide-y divide-slate-700">
            {links.map((link) => (
              <li key={link} className="py-2 flex items-center justify-between gap-3">
                <a href={link} target="_blank" rel="noreferrer" className="min-w-0 truncate text-sm text-blue-300 hover:underline">
                  {link}
                </a>
                <span className="shrink-0 flex items-center gap-2">
                  <button onClick={() => onUse(link)} aria-label={`Use ${link}`} className={button()}>
                    Use
                  </button>
                  {onRun && (
                    <button onClick={() => onRun(link)} aria-label={`Run ${link} here`} className={button('primary')}>
                      Run here
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

export default NotesView;
