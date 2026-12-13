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
] as const;

export type TagKey = (typeof TAG_FIELDS)[number]['key'];
export type Tags = Partial<Record<TagKey, string>>;

export const MAX_TAG_LENGTH = 1000;

export interface MediaInfo {
  tags: Tags;
  hasArtwork: boolean;
}
