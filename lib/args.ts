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

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'igshid',
  'igsh',
  'si',
  'feature',
  'pp',
  'ref_src',
  'ref_url',
  'mc_cid',
  'mc_eid',
]);
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);

/**
 * Remove tracking and playlist noise from a URL.
 * YouTube: keep only `v` (or only `list` on /playlist pages). Other sites: drop known tracking parameters
 * and keep everything else, since some sites need their query (e.g. an id). Unparseable input is returned trimmed.
 */
export const cleanUrl = (url: string, strip: boolean): string => {
  const trimmed = url.trim();
  if (!strip) return trimmed;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return trimmed;
  }
  const host = u.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) {
    const keep = u.pathname === '/playlist' ? ['list'] : ['v'];
    for (const key of [...u.searchParams.keys()]) if (!keep.includes(key)) u.searchParams.delete(key);
  } else {
    const twitter = host.endsWith('twitter.com') || host.endsWith('x.com');
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key) || key.startsWith('utm_') || (twitter && (key === 's' || key === 't'))) {
        u.searchParams.delete(key);
      }
    }
  }
  u.hash = '';
  return u.toString();
};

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
