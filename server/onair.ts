// The show that is on air, kept in a file so that it goes on by itself after a restart or a crash of the app. The file
// is there only while a show is on: when the host stops it, or it fails for good, there is nothing to go on with.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface SavedShow {
  name: string;
  playlistId: string;
  items: string[];
  /** How many of the next items were put there by a request. */
  queued: number;
  index: number;
  /** Seconds of the file that had been sent. Listeners play those out of what they have in hand. */
  position: number;
  /** When this was saved (ms since epoch): the show was on until then. */
  at: number;
  /** Times it was started again without then running for a while. */
  tries: number;
}

/** Off for longer than this, the show is over: nobody expects music to start by itself hours later. As for a planned start. */
const LATE_MS = 10 * 60_000;
/** After this many tries the show itself may be what brings the app down. */
const TRIES_MAX = 3;

const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

/** `file` empty: nothing is kept. */
export const createShowFile = (file: string) => ({
  /** The show to go on with, if there is one. */
  read: (now = Date.now()): SavedShow | undefined => {
    try {
      if (!file || !existsSync(file)) return undefined;
      const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<SavedShow> | null;
      if (!raw || typeof raw.name !== 'string' || typeof raw.playlistId !== 'string') return undefined;
      const { name, playlistId, items, queued, index, position, at, tries } = raw;
      if (!Array.isArray(items) || !items.every((i) => typeof i === 'string')) return undefined;
      if (!whole(index) || index >= items.length || !whole(queued) || !whole(tries) || tries >= TRIES_MAX) return undefined;
      if (typeof position !== 'number' || !(position >= 0) || typeof at !== 'number') return undefined;
      if (Math.abs(now - at) > LATE_MS) return undefined;
      return { name, playlistId, items, queued, index, position, at, tries };
    } catch {
      return undefined;
    }
  },
  write: (show: SavedShow) => {
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(show));
      renameSync(`${file}.tmp`, file);
    } catch (e) {
      console.error('Could not save the show on air:', (e as Error).message);
    }
  },
  clear: () => {
    try {
      if (file) rmSync(file, { force: true });
    } catch (e) {
      console.error('Could not forget the show on air:', (e as Error).message);
    }
  },
});
