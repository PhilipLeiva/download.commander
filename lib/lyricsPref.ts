// Whether the lyrics panel opens by itself when a track that has lyrics starts. Off unless the listener turns it on.
const KEY = 'dlc.lyrics.auto';

export const loadAutoLyrics = (): boolean => {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false; // storage disabled
  }
};

export const saveAutoLyrics = (on: boolean): void => {
  try {
    window.localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* not persisted: the choice still holds until the page is reloaded */
  }
};
