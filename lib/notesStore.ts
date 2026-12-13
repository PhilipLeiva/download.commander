// Where the browser reads and writes the notepad: the container server if there is one, otherwise this browser.
import { NOTES_KEY, type Notes } from './notes';

export type Place = 'server' | 'browser';

export class NotesConflict extends Error {}

const readBrowser = (): Notes => {
  try {
    return { text: window.localStorage.getItem(NOTES_KEY) ?? '', rev: 0 };
  } catch {
    return { text: '', rev: 0 };
  }
};

/** A server without a data folder answers 404: notes then stay in the browser. */
export const loadNotes = async (hasServer: boolean): Promise<Notes & { place: Place }> => {
  if (hasServer) {
    const res = await fetch('/api/notes');
    if (res.ok) return { ...((await res.json()) as Notes), place: 'server' };
    if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
  }
  return { ...readBrowser(), place: 'browser' };
};

/** Returns the new revision. */
export const storeNotes = async (place: Place, { text, rev }: Notes): Promise<number> => {
  if (place === 'browser') {
    window.localStorage.setItem(NOTES_KEY, text);
    return 0;
  }
  const res = await fetch('/api/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, rev }),
  });
  if (res.status === 409) throw new NotesConflict();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as Notes).rev;
};
