import { useState } from 'react';
import { isVideo, mediaType } from '../lib/media';
import type { Track } from '../lib/queue';

export interface LocalFile {
  /** The file's name: a browser does not say where a file is, so this is what playlists remember. */
  path: string;
  url: string;
}

export const trackFromLocal = (f: LocalFile): Track => ({
  id: f.path,
  title: f.path.replace(/\.[^.]+$/, ''),
  src: f.url,
  video: isVideo(f.path),
});

/** Files chosen on this computer. Nothing is uploaded; they are forgotten when the page is closed. */
export const useLocalFiles = () => {
  const [files, setFiles] = useState<LocalFile[]>([]);
  /** Returns how many could not be played. */
  const add = (chosen: File[]): number => {
    const playable = chosen.filter((f) => mediaType(f.name));
    const added = playable.map((f) => ({ path: f.name, url: URL.createObjectURL(f) }));
    // A file opened again replaces the earlier one. Its old address stays valid for a queue that still uses it.
    setFiles((old) => [...new Map([...old, ...added].map((f) => [f.path, f])).values()]);
    return chosen.length - playable.length;
  };
  return { files, add };
};

export type LocalFiles = ReturnType<typeof useLocalFiles>;
