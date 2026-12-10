// Pure argument construction shared by the browser (command text) and the server (spawn argv).
// Must not import anything that touches import.meta.env or the DOM: the Node server imports it too.

/** A plain string is a fixed flag; `{ value }` is user-controlled data that must be quoted for a shell. */
export type Arg = string | { value: string };

export interface YtDlpOptions {
  url: string;
  isAudioOnly: boolean;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  stripUrlParams: boolean;
  listFormats: boolean;
  outputTemplate: string;
  useQuickJS: boolean;
  enableRemoteSolvers: boolean;
  /** Already validated against the allowed list; omit or 'none' for no cookies. */
  cookiesBrowser?: string;
  /** Omit to let yt-dlp find ffmpeg on PATH. */
  ffmpegPath?: string;
  outputPath?: string;
  /** Path separator for joining outputPath and outputTemplate. */
  separator?: string;
}

/** Keep only the part before the first '&' (see backlog #14 for a better approach). */
export const cleanUrl = (url: string, strip: boolean) => (strip ? url.trim().split('&')[0] : url.trim());

export const buildYtDlpArgs = (o: YtDlpOptions): Arg[] => {
  const args: Arg[] = [];
  if (o.cookiesBrowser && o.cookiesBrowser !== 'none') args.push('--cookies-from-browser', o.cookiesBrowser);
  if (o.useQuickJS) args.push('--js-runtimes', 'quickjs');
  if (o.enableRemoteSolvers) args.push('--remote-components', 'ejs:github');

  if (o.listFormats) {
    args.push('--list-formats');
  } else {
    if (o.isAudioOnly) args.push('-x', '--audio-format', 'mp3');
    if (o.embedMetadata) args.push('--embed-metadata');
    if (o.embedThumbnail) args.push('--embed-thumbnail');
    if (o.ffmpegPath) args.push('--ffmpeg-location', { value: o.ffmpegPath });
    if (o.outputTemplate) {
      const base = (o.outputPath || '.').replace(/[/\\]$/, '');
      args.push('--output', { value: `${base}${o.separator ?? '/'}${o.outputTemplate}` });
    }
  }
  // A URL is always last; "--" stops a URL starting with "-" from being read as an option.
  args.push('--', { value: cleanUrl(o.url, o.stripUrlParams) });
  return args;
};

export const argValues = (args: Arg[]): string[] => args.map((a) => (typeof a === 'string' ? a : a.value));
