// Media types the container may stream inline and the browser may play. Shared by server/app.ts and the UI,
// so it must stay free of DOM and `import.meta.env`. Anything not listed (html, svg, ...) is never served inline.
export const MEDIA_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

const extOf = (path: string) => {
  const i = path.lastIndexOf('.');
  return i < 0 ? '' : path.slice(i).toLowerCase();
};

/** MIME type for a file the player can attempt, or undefined. */
export const mediaType = (path: string): string | undefined => MEDIA_TYPES[extOf(path)];

export const isVideo = (path: string) => mediaType(path)?.startsWith('video/') ?? false;

/** Audio files a new cover can be written into (the server refuses the rest). */
export const canReplaceCover = (path: string): boolean => ['.mp3', '.m4a', '.flac', '.ogg', '.oga', '.opus'].includes(extOf(path));
