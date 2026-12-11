// Pure argument construction shared by the browser (command text) and the server (spawn argv).
// Must not import anything that touches import.meta.env or the DOM: the Node server imports it too.
import type { PlaylistMode, VideoContainer, VideoQuality } from '../types.ts';

/** A plain string is a fixed flag; `{ value }` is user-controlled data that must be quoted for a shell. */
export type Arg = string | { value: string };

/** Where the Music app watches for new files on macOS. $HOME is expanded by the shell that runs the command. */
export const APPLE_MUSIC_FOLDER = '$HOME/Music/Music/Media/Automatically Add to Music.localized';

export interface YtDlpExtras {
  videoQuality: VideoQuality;
  videoContainer: VideoContainer;
  playlistMode: PlaylistMode;
  playlistItems: string;
  subtitles: boolean;
  subtitleLangs: string;
  embedSubtitles: boolean;
  sponsorBlock: boolean;
  rateLimit: string;
  useArchive: boolean;
  proxy: string;
  addToAppleMusic: boolean;
}

export const DEFAULT_EXTRAS: YtDlpExtras = {
  videoQuality: 'best',
  videoContainer: 'auto',
  playlistMode: 'default',
  playlistItems: '',
  subtitles: false,
  subtitleLangs: 'en',
  embedSubtitles: false,
  sponsorBlock: false,
  rateLimit: '',
  useArchive: false,
  proxy: '',
  addToAppleMusic: false,
};

// Validators for free-text options. Invalid values are left out of the command (the UI shows why).
export const isValidPlaylistItems = (v: string) => v === '' || /^\d*(:\d*)?(:\d+)?(-\d+)?(,\d*(:\d*)?(:\d+)?(-\d+)?)*$/.test(v);
export const isValidSubtitleLangs = (v: string) => /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*(,[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})*)*$/.test(v);
export const isValidRateLimit = (v: string) => v === '' || /^\d+(\.\d+)?[KMGkmg]?$/.test(v);
export const isValidProxy = (v: string) => v === '' || /^(https?|socks4a?|socks5h?):\/\/[^\s"'`$;&|<>\\]+$/.test(v);

export interface YtDlpOptions extends Partial<YtDlpExtras> {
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
  /** Server-side path of a mounted cookies.txt; takes precedence over cookiesBrowser. */
  cookiesFile?: string;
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
  if (o.cookiesFile) args.push('--cookies', { value: o.cookiesFile });
  else if (o.cookiesBrowser && o.cookiesBrowser !== 'none') args.push('--cookies-from-browser', o.cookiesBrowser);
  if (o.useQuickJS) args.push('--js-runtimes', 'quickjs');
  if (o.enableRemoteSolvers) args.push('--remote-components', 'ejs:github');

  if (o.listFormats) {
    args.push('--list-formats');
  } else {
    if (o.isAudioOnly) {
      args.push('-x', '--audio-format', 'mp3');
    } else {
      const q = o.videoQuality;
      if (q && q !== 'best') args.push('-f', { value: `bv*[height<=${Number(q)}]+ba/b[height<=${Number(q)}]` });
      if (o.videoContainer && o.videoContainer !== 'auto') args.push('--merge-output-format', o.videoContainer);
      if (o.subtitles && o.subtitleLangs && isValidSubtitleLangs(o.subtitleLangs)) {
        args.push('--write-subs', '--write-auto-subs', '--sub-langs', { value: o.subtitleLangs });
        if (o.embedSubtitles) args.push('--embed-subs');
      }
    }
    if (o.addToAppleMusic && o.isAudioOnly) {
      // Fixed text on purpose: yt-dlp runs it through a shell, so no user input may go in here.
      args.push('--exec', { value: `after_move:mv -n -- {} "${APPLE_MUSIC_FOLDER}/"` });
    }
    if (o.sponsorBlock) args.push('--sponsorblock-remove', 'sponsor');
    if (o.playlistMode === 'single') args.push('--no-playlist');
    else if (o.playlistMode === 'playlist') args.push('--yes-playlist');
    if (o.playlistItems && isValidPlaylistItems(o.playlistItems)) args.push('--playlist-items', { value: o.playlistItems });
    if (o.rateLimit && isValidRateLimit(o.rateLimit)) args.push('--limit-rate', { value: o.rateLimit });
    if (o.proxy && isValidProxy(o.proxy)) args.push('--proxy', { value: o.proxy });
    if (o.useArchive) {
      const base = (o.outputPath || '.').replace(/[/\\]$/, '');
      args.push('--download-archive', { value: `${base}${o.separator ?? '/'}archive.txt` });
    }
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

/**
 * Would running this URL with these options download a whole playlist? Used to ask before starting.
 * A YouTube link that still carries `list` is a playlist to yt-dlp unless told otherwise; "Strip URL Parameters" removes `list` from watch links.
 */
export const looksLikePlaylist = (url: string, o: Pick<YtDlpOptions, 'stripUrlParams' | 'playlistMode' | 'playlistItems'>): boolean => {
  if (o.playlistMode === 'single') return false;
  if (o.playlistItems) return false; // the user already narrowed it
  let u: URL;
  try {
    u = new URL(cleanUrl(url, o.stripUrlParams ?? true));
  } catch {
    return false;
  }
  if (o.playlistMode === 'playlist') return true;
  const host = u.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host)) return u.pathname === '/playlist' || u.searchParams.has('list');
  return /\/(playlist|sets|album|albums)\//.test(u.pathname) || u.pathname.endsWith('/playlist');
};
