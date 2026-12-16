// Ask Apple's iTunes Search and MusicBrainz about one song. Only the artist and title are sent.
// Text fields only: Apple's artwork and previews are licensed for promoting its store, so they are not used.
import { MAX_QUERY_LENGTH, rank, searchTitle, type Candidate, type LookupResult } from '../lib/lookup.ts';
import { MAX_TAG_LENGTH, type TagKey, type Tags } from '../lib/tags.ts';

export interface LookupSources {
  apple: string;
  musicBrainz: string;
  /** Lyrics (see lyricsLookup.ts). */
  lrclib: string;
}

export const DEFAULT_SOURCES: LookupSources = {
  apple: 'https://itunes.apple.com/search',
  musicBrainz: 'https://musicbrainz.org/ws/2/recording/',
  lrclib: 'https://lrclib.net/api/search',
};

const USER_AGENT = 'media-tag-lookup/1.0';
const MAX_RESULTS = 8;

type Found = Pick<Candidate, 'source' | 'tags'>;

/** Keep non-empty strings only: the answers come from outside. */
const tagsFrom = (values: Partial<Record<TagKey, unknown>>): Tags => {
  const out: Tags = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'string') continue;
    const clean = value.replaceAll('\0', '').trim().slice(0, MAX_TAG_LENGTH);
    if (clean) out[key as TagKey] = clean;
  }
  return out;
};

const getJson = async (url: string): Promise<unknown> => {
  const ask = () => fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) });
  let res = await ask();
  // MusicBrainz often answers "temporarily unavailable" once; wait out its one-request-a-second limit and try again.
  if (res.status === 503) {
    await new Promise((ok) => setTimeout(ok, 1500));
    res = await ask();
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const year = (date: unknown) => (typeof date === 'string' ? date.slice(0, 4) : undefined);

interface AppleSong {
  trackName?: unknown;
  artistName?: unknown;
  collectionName?: unknown;
  collectionArtistName?: unknown;
  primaryGenreName?: unknown;
  releaseDate?: unknown;
  trackNumber?: number;
  trackCount?: number;
}

const fromApple = async (base: string, artist: string, title: string): Promise<Found[]> => {
  const query = new URLSearchParams({ term: `${artist} ${title}`.trim(), entity: 'song', limit: '10' });
  const data = (await getJson(`${base}?${query}`)) as { results?: AppleSong[] };
  return (data.results ?? []).map((s) => ({
    source: 'Apple',
    tags: tagsFrom({
      title: s.trackName,
      artist: s.artistName,
      album: s.collectionName,
      album_artist: s.collectionArtistName ?? s.artistName,
      genre: s.primaryGenreName,
      date: year(s.releaseDate),
      track: s.trackNumber ? [s.trackNumber, s.trackCount].filter(Boolean).join('/') : undefined,
    }),
  }));
};

interface Release {
  title?: unknown;
  date?: string;
  'release-group'?: { 'primary-type'?: string; 'secondary-types'?: string[] };
  media?: { track?: { number?: unknown }[] }[];
}
interface Recording {
  title?: unknown;
  releases?: Release[];
  'artist-credit'?: { name?: string; joinphrase?: string }[];
}

/** A studio album before a single, a compilation or a live set; then the oldest. */
const bestRelease = (releases: Release[]): Release | undefined => {
  const studioAlbum = (r: Release) =>
    r['release-group']?.['primary-type'] === 'Album' && !r['release-group']['secondary-types']?.length ? 0 : 1;
  return [...releases].sort((a, b) => studioAlbum(a) - studioAlbum(b) || (a.date || '9999').localeCompare(b.date || '9999'))[0];
};

const fromMusicBrainz = async (base: string, artist: string, title: string): Promise<Found[]> => {
  const phrase = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;
  const lucene = [`recording:${phrase(title)}`, artist && `artist:${phrase(artist)}`].filter(Boolean).join(' AND ');
  const data = (await getJson(`${base}?${new URLSearchParams({ query: lucene, fmt: 'json', limit: '10' })}`)) as {
    recordings?: Recording[];
  };
  return (data.recordings ?? []).map((r) => {
    const release = bestRelease(r.releases ?? []);
    const credit = (r['artist-credit'] ?? []).map((c) => `${c.name ?? ''}${c.joinphrase ?? ''}`).join('');
    return {
      source: 'MusicBrainz',
      tags: tagsFrom({
        title: r.title,
        artist: credit,
        album: release?.title,
        date: year(release?.date),
        track: release?.media?.[0]?.track?.[0]?.number,
      }),
    };
  });
};

export const parseLookup = (body: unknown): { artist: string; title: string } => {
  const { artist = '', title } = (body ?? {}) as { artist?: unknown; title?: unknown };
  if (typeof title !== 'string' || !title.trim()) throw new Error('Enter a title to look up');
  if (typeof artist !== 'string' || artist.length > MAX_QUERY_LENGTH || title.length > MAX_QUERY_LENGTH) {
    throw new Error('Artist or title is too long');
  }
  return { artist: artist.trim(), title: title.trim() };
};

export const lookup = async (sources: LookupSources, artist: string, title: string): Promise<LookupResult> => {
  const wanted = searchTitle(artist, title);
  const asked = await Promise.allSettled([fromApple(sources.apple, artist, wanted), fromMusicBrainz(sources.musicBrainz, artist, wanted)]);
  const names = ['Apple', 'MusicBrainz'];
  const found = asked.flatMap((a) => (a.status === 'fulfilled' ? a.value : []));
  // The same release often appears several times; show it once.
  const unique = new Map(found.filter((c) => c.tags.title).map((c) => [JSON.stringify(c), c]));
  return {
    candidates: rank(artist, title, [...unique.values()]).slice(0, MAX_RESULTS),
    unavailable: names.filter((_, i) => asked[i].status === 'rejected'),
  };
};
