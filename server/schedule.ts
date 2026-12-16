// One planned start of the live stream. Kept in a file, so a restart of the container does not lose it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Planned {
  /** ms since epoch */
  at: number;
  playlistId: string;
}

export const MAX_AHEAD_MS = 14 * 24 * 3600_000;
/** If the server was down at the time, it still starts when it is back within this long; later, the plan is dropped. */
const LATE_MS = 10 * 60_000;
/** Never sleeps longer than this, so a computer that was asleep or had its clock changed is not far off. */
const STEP_MS = 30_000;
/** After a restart, give the streaming server time to come up as well. */
const SETTLE_MS = 5_000;

const read = (file: string): Planned | undefined => {
  try {
    const raw = file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<Planned> | null) : null;
    if (typeof raw?.at !== 'number' || typeof raw.playlistId !== 'string') return undefined;
    return Date.now() - raw.at > LATE_MS ? undefined : { at: raw.at, playlistId: raw.playlistId };
  } catch {
    return undefined;
  }
};

export interface Schedule {
  get: () => Planned | undefined;
  set: (next: Planned | undefined) => void;
  close: () => void;
}

/** `file` empty keeps the plan in memory. `fire` runs once when the time comes. */
export const createSchedule = (file: string, fire: (planned: Planned) => void): Schedule => {
  let planned = read(file);
  let timer: NodeJS.Timeout | undefined;

  const save = () => {
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(planned ?? null));
      renameSync(`${file}.tmp`, file);
    } catch (e) {
      console.error('Could not save the planned start:', (e as Error).message);
    }
  };
  const wait = (least = 0) => {
    clearTimeout(timer);
    if (!planned) return;
    timer = setTimeout(
      () => {
        if (!planned) return;
        if (Date.now() < planned.at) return wait();
        const due = planned;
        planned = undefined;
        save();
        fire(due);
      },
      Math.max(least, Math.min(STEP_MS, planned.at - Date.now())),
    );
    timer.unref();
  };
  wait(SETTLE_MS);

  return {
    get: () => planned,
    set: (next: Planned | undefined) => {
      planned = next;
      save();
      wait();
    },
    close: () => clearTimeout(timer),
  };
};
