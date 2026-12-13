// Where playback stopped in long files, kept in this browser. Storage may be disabled, so every access is guarded.
export const POSITIONS_KEY = 'dl-commander-positions';
/** Shorter files (songs) always start from the beginning. */
export const RESUME_MIN_DURATION = 300;
const EDGE_SECONDS = 15;
const LIMIT = 100;

type Positions = [id: string, seconds: number][];

const load = (): Positions => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'number')
      : [];
  } catch {
    return [];
  }
};

/** Remember (newest first), or forget when near the start or the end. */
export const savePosition = (id: string, seconds: number, duration: number) => {
  if (!(duration >= RESUME_MIN_DURATION)) return;
  const others = load().filter(([k]) => k !== id);
  const keep = seconds > EDGE_SECONDS && seconds < duration - EDGE_SECONDS;
  try {
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(keep ? [[id, Math.floor(seconds)], ...others].slice(0, LIMIT) : others));
  } catch {
    // Storage full or disabled: nothing to resume from next time.
  }
};

export const resumeAt = (id: string): number => load().find(([k]) => k === id)?.[1] ?? 0;
