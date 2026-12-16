// Ask LRCLIB (a community lyrics database with an open API, no key needed) about one song. Only the artist, the title
// and, when known, the length are sent. Nothing is saved until the person picks an answer.
import { MAX_QUERY_LENGTH, searchTitle } from '../lib/lookup.ts';
import { rankLyrics, type LyricsCandidate, type LyricsLookupResult } from '../lib/lyricsLookup.ts';
import { SIDECAR_MAX_BYTES } from '../lib/lyrics.ts';
import { MAX_LYRICS_LENGTH } from '../lib/tags.ts';

const USER_AGENT = 'Download Commander (lyrics lookup)';
const MAX_RESULTS = 6;

interface Row {
  trackName?: unknown;
  artistName?: unknown;
  albumName?: unknown;
  duration?: unknown;
  instrumental?: unknown;
  plainLyrics?: unknown;
  syncedLyrics?: unknown;
}

/** The answers come from outside: keep text only, drop NULs, and refuse anything bigger than we would ever store. */
const text = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const clean = value.replaceAll('\0', '').replace(/\r\n?/g, '\n').trim();
  return clean && clean.length <= max ? clean : undefined;
};

export const parseLyricsLookup = (body: unknown): { artist: string; title: string; duration?: number } => {
  const { artist = '', title, duration } = (body ?? {}) as { artist?: unknown; title?: unknown; duration?: unknown };
  if (typeof title !== 'string' || !title.trim()) throw new Error('Enter a title to look up');
  if (typeof artist !== 'string' || artist.length > MAX_QUERY_LENGTH || title.length > MAX_QUERY_LENGTH) {
    throw new Error('Artist or title is too long');
  }
  const seconds = typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && duration < 86_400 ? duration : undefined;
  return { artist: artist.trim(), title: title.trim(), duration: seconds };
};

export const lookupLyrics = async (base: string, artist: string, title: string, duration?: number): Promise<LyricsLookupResult> => {
  const wanted = searchTitle(artist, title);
  const query = new URLSearchParams({ track_name: wanted });
  if (artist) query.set('artist_name', artist);
  let rows: Row[];
  try {
    const res = await fetch(`${base}?${query}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: unknown = await res.json();
    rows = Array.isArray(data) ? (data as Row[]) : [];
  } catch {
    return { candidates: [], unavailable: true };
  }
  const found: Omit<LyricsCandidate, 'titleMatches' | 'artistMatches' | 'durationMatches'>[] = [];
  for (const r of rows) {
    if (r.instrumental === true) continue;
    const plain = text(r.plainLyrics, MAX_LYRICS_LENGTH);
    const synced = text(r.syncedLyrics, SIDECAR_MAX_BYTES);
    const name = text(r.trackName, 300);
    if (!name || (!plain && !synced)) continue;
    found.push({
      source: 'LRCLIB',
      title: name,
      artist: text(r.artistName, 300) ?? '',
      album: text(r.albumName, 300),
      duration: typeof r.duration === 'number' && r.duration > 0 ? Math.round(r.duration) : undefined,
      plain,
      synced,
    });
  }
  return { candidates: rankLyrics(artist, title, duration, found).slice(0, MAX_RESULTS), unavailable: false };
};
