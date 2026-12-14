// The user's own playlists of downloaded files (not yt-dlp's "playlist", which is a list on a site).
// Pure functions shared by the server (validation) and the browser (changes).
import { mediaType } from './media.ts';

export interface Playlist {
  id: string;
  name: string;
  /** Paths relative to the downloads folder, in playing order. */
  items: string[];
}

export interface Playlists {
  playlists: Playlist[];
  /** Goes up on every save, so a page holding an older copy cannot overwrite a newer one. */
  rev: number;
}

export const PLAYLIST_NAME_MAX = 80;
export const PLAYLISTS_MAX = 100;
export const PLAYLIST_ITEMS_MAX = 1000;
/** Size limit of the whole list as JSON. */
export const PLAYLISTS_MAX_CHARS = 1_000_000;

/** A change to the list: the new list, or why it cannot be made. */
export type Change = (all: Playlist[]) => Playlist[] | string;

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** The name as it will be stored, or why it cannot be used. `id` is the playlist being renamed. */
const checkName = (all: Playlist[], name: string, id?: string): { name: string } | string => {
  const clean = cleanName(name);
  if (!clean) return 'Give the playlist a name';
  if (clean.length > PLAYLIST_NAME_MAX) return `Use at most ${PLAYLIST_NAME_MAX} characters`;
  if (all.some((p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase())) return 'A playlist with that name already exists';
  return { name: clean };
};

export const createPlaylist =
  (id: string, name: string, items: string[] = []): Change =>
  (all) => {
    if (all.length >= PLAYLISTS_MAX) return `At most ${PLAYLISTS_MAX} playlists`;
    const checked = checkName(all, name);
    return typeof checked === 'string' ? checked : [...all, { id, name: checked.name, items }];
  };

export const renamePlaylist =
  (id: string, name: string): Change =>
  (all) => {
    const checked = checkName(all, name, id);
    return typeof checked === 'string' ? checked : all.map((p) => (p.id === id ? { ...p, name: checked.name } : p));
  };

export const deletePlaylist =
  (id: string): Change =>
  (all) =>
    all.filter((p) => p.id !== id);

/** A file is listed once per playlist. */
export const addToPlaylist =
  (id: string, path: string): Change =>
  (all) => {
    const target = all.find((p) => p.id === id);
    if (!target) return 'That playlist no longer exists';
    if (target.items.includes(path)) return all;
    if (target.items.length >= PLAYLIST_ITEMS_MAX) return `At most ${PLAYLIST_ITEMS_MAX} files in a playlist`;
    return all.map((p) => (p.id === id ? { ...p, items: [...p.items, path] } : p));
  };

export const removeFromPlaylist =
  (id: string, path: string): Change =>
  (all) =>
    all.map((p) => (p.id === id ? { ...p, items: p.items.filter((i) => i !== path) } : p));

/** One step up (-1) or down (1). By path, so it can be replayed on a newer copy of the list. */
export const movePlaylistItem =
  (id: string, path: string, step: -1 | 1): Change =>
  (all) =>
    all.map((p) => {
      const from = p.id === id ? p.items.indexOf(path) : -1;
      const to = from + step;
      if (from < 0 || to < 0 || to >= p.items.length) return p;
      const items = [...p.items];
      [items[from], items[to]] = [items[to], items[from]];
      return { ...p, items };
    });

const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** An extended M3U file. Paths are relative to the downloads folder, so save it there to play it elsewhere. */
export const toM3u8 = (p: Pick<Playlist, 'name' | 'items'>): string =>
  [
    '#EXTM3U',
    `#PLAYLIST:${oneLine(p.name)}`,
    ...p.items.flatMap((path) => [`#EXTINF:-1,${oneLine(baseName(path).replace(/\.[^.]+$/, ''))}`, path]),
    '',
  ].join('\n');

export const parseM3u8 = (text: string): { name?: string; entries: string[] } => {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    name: lines
      .find((l) => l.startsWith('#PLAYLIST:'))
      ?.slice('#PLAYLIST:'.length)
      .trim(),
    entries: lines.filter((l) => !l.startsWith('#')).map((l) => l.replace(/\\/g, '/').replace(/^\.\//, '')),
  };
};

/**
 * Turn the entries of an imported file into playlist items. With `known` (the downloads folder) an entry must match a
 * file there, by path or else by a file name only one of them has. Without it, the file name is kept, to be matched
 * when that file is opened.
 */
export const matchEntries = (entries: string[], known?: string[]): { items: string[]; skipped: number } => {
  const items: string[] = [];
  let skipped = 0;
  for (const entry of entries) {
    const named = known?.filter((k) => baseName(k) === baseName(entry)) ?? [];
    const found = !known ? baseName(entry) : known.includes(entry) ? entry : named.length === 1 ? named[0] : undefined;
    if (!found || !isItem(found) || items.length >= PLAYLIST_ITEMS_MAX) skipped++;
    else if (!items.includes(found)) items.push(found);
  }
  return { items, skipped };
};

/** `name`, or `name (2)` and so on if a playlist already has it. */
export const freeName = (all: Playlist[], name: string): string => {
  const base = cleanName(name).slice(0, PLAYLIST_NAME_MAX - 6) || 'Imported playlist';
  const taken = new Set(all.map((p) => p.name.toLowerCase()));
  let out = base;
  for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${base} (${n})`;
  return out;
};

const isItem = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 1000 && !v.startsWith('/') && !v.split('/').includes('..') && Boolean(mediaType(v));

/** Check a list received from a client or read from disk; undefined if anything in it is wrong. */
export const parsePlaylists = (raw: unknown): Playlist[] | undefined => {
  if (!Array.isArray(raw) || raw.length > PLAYLISTS_MAX) return undefined;
  const out: Playlist[] = [];
  for (const p of raw as Partial<Playlist>[]) {
    if (typeof p?.id !== 'string' || !/^[\w-]{1,64}$/.test(p.id) || out.some((o) => o.id === p.id)) return undefined;
    if (typeof p.name !== 'string' || !Array.isArray(p.items) || p.items.length > PLAYLIST_ITEMS_MAX || !p.items.every(isItem))
      return undefined;
    const checked = checkName(out, p.name);
    if (typeof checked === 'string') return undefined;
    out.push({ id: p.id, name: checked.name, items: [...p.items] });
  }
  return JSON.stringify(out).length > PLAYLISTS_MAX_CHARS ? undefined : out;
};
