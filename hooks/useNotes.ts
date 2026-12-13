import { useCallback, useEffect, useState } from 'react';
import type { Health } from '../lib/runner';
import { NotesConflict, loadNotes, storeNotes, type Place } from '../lib/notesStore';

const SAVE_DELAY_MS = 600;

interface State {
  text: string;
  /** The text as last loaded or saved. */
  saved: string;
  rev: number;
  /** null until loaded. */
  place: Place | null;
  saving: boolean;
  problem: 'load' | 'save' | 'conflict' | null;
}

const EMPTY: State = { text: '', saved: '', rev: 0, place: null, saving: false, problem: null };

/** The notepad's text, saved shortly after you stop typing. Kept in App so switching tabs never drops an edit. */
export const useNotes = (health: Health | null | undefined) => {
  const [state, setState] = useState<State>(EMPTY);
  const checking = health === undefined;
  const locked = Boolean(health && !health.loggedIn);
  const hasServer = Boolean(health);
  const ready = !checking && !locked;

  /** Read again, unless there are edits that are not saved yet (`discard` drops them). */
  const reload = useCallback(
    async (discard = false) => {
      if (!ready) return;
      try {
        const { text, rev, place } = await loadNotes(hasServer);
        setState((s) => (!discard && s.text !== s.saved ? s : { ...EMPTY, text, saved: text, rev, place }));
      } catch {
        setState((s) => ({ ...s, problem: 'load' }));
      }
    },
    [ready, hasServer],
  );

  // Signing out drops what was on screen.
  if (locked && state !== EMPTY) setState(EMPTY);

  const { text, saved, rev, place, saving, problem } = state;
  const unsaved = text !== saved;

  useEffect(() => {
    if (!ready || !place || !unsaved || saving || problem) return;
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, saving: true }));
      storeNotes(place, { text, rev }).then(
        (next) => setState((s) => ({ ...s, saved: text, rev: next, saving: false })),
        (e) => setState((s) => ({ ...s, saving: false, problem: e instanceof NotesConflict ? 'conflict' : 'save' })),
      );
    }, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, place, unsaved, saving, problem, text, rev]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Typing again retries a failed save; a conflict needs a choice first.
  const setText = useCallback(
    (next: string) => setState((s) => ({ ...s, text: next, problem: s.problem === 'save' ? null : s.problem })),
    [],
  );

  /** After a conflict: save what is on screen over the newer copy. */
  const keepMine = useCallback(async () => {
    try {
      const latest = await loadNotes(hasServer);
      setState((s) => ({ ...s, rev: latest.rev, saved: latest.text, problem: null }));
    } catch {
      setState((s) => ({ ...s, problem: 'conflict' }));
    }
  }, [hasServer]);

  return { text, setText, place, locked, unsaved, problem, reload, keepMine };
};

export type NotesState = ReturnType<typeof useNotes>;
