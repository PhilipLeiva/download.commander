// Tags the player may show and edit. Shared by the server and the UI, so no DOM and no `import.meta.env`.
export const TAG_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'artist', label: 'Artist' },
  { key: 'album', label: 'Album' },
  { key: 'album_artist', label: 'Album artist' },
  { key: 'genre', label: 'Genre' },
  { key: 'date', label: 'Year / date' },
  { key: 'track', label: 'Track' },
  { key: 'composer', label: 'Composer' },
  { key: 'comment', label: 'Comment' },
  { key: 'lyrics', label: 'Lyrics' },
] as const;

export type TagKey = (typeof TAG_FIELDS)[number]['key'];
export type Tags = Partial<Record<TagKey, string>>;

export const MAX_TAG_LENGTH = 1000;
/** Lyrics run to many lines, so they get a longer limit than the one-line tags. */
export const MAX_LYRICS_LENGTH = 20000;

export const maxLength = (key: TagKey): number => (key === 'lyrics' ? MAX_LYRICS_LENGTH : MAX_TAG_LENGTH);

export interface MediaInfo {
  tags: Tags;
  hasArtwork: boolean;
}
