// Lyrics lookup: what comes back and how the answers are ordered. Shared by the server and the UI, so no DOM.
import { normalize, searchTitle } from './lookup.ts';

export interface LyricsCandidate {
  source: 'LRCLIB';
  title: string;
  artist: string;
  album?: string;
  /** Length of the recording in seconds. */
  duration?: number;
  /** Words only. */
  plain?: string;
  /** `.lrc` text with a time for every line. */
  synced?: string;
  titleMatches: boolean;
  artistMatches: boolean;
  /** Within a few seconds of the track being asked about; false when the length is unknown. */
  durationMatches: boolean;
}

export interface LyricsLookupResult {
  candidates: LyricsCandidate[];
  /** The database could not be asked this time. */
  unavailable: boolean;
}

/** Recordings of the same song differ by a second or two, so a few seconds still counts as the same one. */
export const DURATION_TOLERANCE = 4;

/** Mark how well each result fits and put the best first: a matching length, then title, artist, then timed lyrics. */
export const rankLyrics = (
  artist: string,
  title: string,
  duration: number | undefined,
  found: Omit<LyricsCandidate, 'titleMatches' | 'artistMatches' | 'durationMatches'>[],
): LyricsCandidate[] => {
  const wanted = searchTitle(artist, title);
  const titles = new Set([wanted, ...wanted.split(' - ')].map(normalize).filter(Boolean));
  const who = normalize(artist);
  return found
    .map((c, i) => {
      const titleMatches = titles.has(normalize(c.title));
      const artistMatches = who !== '' && ` ${normalize(c.artist)} `.includes(` ${who} `);
      const durationMatches = Boolean(duration && c.duration && Math.abs(c.duration - duration) <= DURATION_TOLERANCE);
      const score = (durationMatches ? 4 : 0) + (titleMatches ? 4 : 0) + (artistMatches ? 2 : 0) + (c.synced ? 1 : 0);
      return { candidate: { ...c, titleMatches, artistMatches, durationMatches }, score, i };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.candidate);
};
