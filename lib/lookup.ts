// Tag lookup: what is asked, and how the answers are ordered. Shared by the server and the UI, so no DOM.
import type { Tags } from './tags.ts';

export const MAX_QUERY_LENGTH = 200;

export interface Candidate {
  source: 'Apple' | 'MusicBrainz';
  tags: Tags;
  /** Whether the found title and artist are the ones asked for. A remix or cover usually is not. */
  titleMatches: boolean;
  artistMatches: boolean;
}

export interface LookupResult {
  candidates: Candidate[];
  /** Databases that could not be asked this time. */
  unavailable: string[];
}

/** Drop the decorations video titles carry, keeping anything that names a version (remix, live, edit). */
export const cleanTitle = (title: string): string =>
  title
    .replace(/\s*[([](official[^)\]]*|lyrics?( video)?|audio|visuali[sz]er|hd|hq|4k)[)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

export const normalize = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** "Artist - Title" becomes "Title" when the left side is the artist being searched for. */
export const searchTitle = (artist: string, title: string): string => {
  const cleaned = cleanTitle(title);
  const [first, ...rest] = cleaned.split(' - ');
  return rest.length && normalize(first) === normalize(artist) ? rest.join(' - ') : cleaned;
};

/**
 * Mark how well each result fits, and put the best first. A video title such as "Song - Album" counts either half as the
 * title, and an album it names ranks that release higher.
 */
export const rank = (artist: string, title: string, found: Pick<Candidate, 'source' | 'tags'>[]): Candidate[] => {
  const wanted = searchTitle(artist, title);
  const titles = new Set([wanted, ...wanted.split(' - ')].map(normalize).filter(Boolean));
  const who = normalize(artist);
  const padded = ` ${normalize(wanted)} `;
  return found
    .map((c, i) => {
      const titleMatches = titles.has(normalize(c.tags.title ?? ''));
      const artistMatches = who !== '' && ` ${normalize(c.tags.artist ?? '')} `.includes(` ${who} `);
      const album = normalize(c.tags.album ?? '');
      const namesAlbum = album.length > 3 && album !== normalize(c.tags.title ?? '') && padded.includes(` ${album} `);
      const score = (titleMatches ? 4 : 0) + (artistMatches ? 2 : 0) + (namesAlbum ? 1 : 0);
      return { candidate: { ...c, titleMatches, artistMatches }, score, i };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.candidate);
};
