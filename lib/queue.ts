// Pure play-queue logic for the mini-player. A track only needs URLs, so files picked on this computer can use it too.
export interface Track {
  /** Stable identity (the file's path), used to remember the position. */
  id: string;
  title: string;
  src: string;
  video: boolean;
  downloadUrl?: string;
  artworkUrl?: string;
  /** Path in the container's download folder, when tags can be read and edited there. */
  file?: string;
}

export type Repeat = 'off' | 'all' | 'one';

export interface Queue {
  /** In play order. */
  tracks: Track[];
  index: number;
  /** The order before shuffling; null while shuffle is off. */
  unshuffled: Track[] | null;
}

export const EMPTY_QUEUE: Queue = { tracks: [], index: 0, unshuffled: null };

const shuffled = <T>(list: T[], random: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Replace the queue and start at `index`. Shuffle stays on if it was: the chosen track plays first. */
export const startQueue = (q: Queue, tracks: Track[], index: number, random = Math.random): Queue => {
  if (!q.unshuffled) return { tracks, index, unshuffled: null };
  const rest = tracks.filter((_, i) => i !== index);
  return { tracks: [tracks[index], ...shuffled(rest, random)], index: 0, unshuffled: tracks };
};

export const enqueue = (q: Queue, track: Track): Queue => ({
  ...q,
  tracks: [...q.tracks, track],
  unshuffled: q.unshuffled && [...q.unshuffled, track],
});

/** Remove one entry. The current track stays current; removing it moves on to the one that takes its place. */
export const removeAt = (q: Queue, at: number): Queue => {
  const gone = q.tracks[at];
  if (!gone) return q;
  const tracks = q.tracks.filter((_, i) => i !== at);
  const index = Math.max(0, Math.min(at < q.index ? q.index - 1 : q.index, tracks.length - 1));
  const was = q.unshuffled?.indexOf(gone) ?? -1;
  return { tracks, index, unshuffled: q.unshuffled && q.unshuffled.filter((_, i) => i !== was) };
};

export const toggleShuffle = (q: Queue, random = Math.random): Queue => {
  if (q.unshuffled) {
    const current = q.tracks[q.index];
    return { tracks: q.unshuffled, index: Math.max(0, q.unshuffled.indexOf(current)), unshuffled: null };
  }
  const upcoming = q.tracks.slice(q.index + 1);
  return { ...q, tracks: [...q.tracks.slice(0, q.index + 1), ...shuffled(upcoming, random)], unshuffled: q.tracks };
};

/** Move one entry to another position. Whatever was playing stays current. Only the play order changes, not the unshuffled one. */
export const moveTrack = (q: Queue, from: number, to: number): Queue => {
  if (from === to || !q.tracks[from] || !q.tracks[to]) return q;
  const tracks = [...q.tracks];
  tracks.splice(to, 0, ...tracks.splice(from, 1));
  let index = q.index;
  if (from === q.index) index = to;
  else if (from < q.index && to >= q.index) index--;
  else if (from > q.index && to <= q.index) index++;
  return { ...q, tracks, index };
};

/** Index to move to, or null to stop. `ended` means the track finished by itself (so "repeat one" applies). */
export const nextIndex = (q: Queue, repeat: Repeat, ended = false): number | null => {
  if (ended && repeat === 'one') return q.index;
  if (q.index + 1 < q.tracks.length) return q.index + 1;
  return repeat === 'all' && q.tracks.length > 0 ? 0 : null;
};

export const previousIndex = (q: Queue, repeat: Repeat): number | null => {
  if (q.index > 0) return q.index - 1;
  return repeat === 'all' && q.tracks.length > 0 ? q.tracks.length - 1 : null;
};
