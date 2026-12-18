export interface CommandConfig {
  url: string;
  isAudioOnly: boolean;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  listFormats: boolean;
  binaryPath: string;
  ffmpegPath: string;
  outputPath: string;
  outputTemplate: string;
  cookiesBrowser: string;
  stripUrlParams: boolean;
  hasConfirmedInstall: boolean;
  useQuickJS: boolean;
  enableRemoteSolvers: boolean;
  videoQuality: VideoQuality;
  videoContainer: VideoContainer;
  playlistMode: PlaylistMode;
  /** yt-dlp --playlist-items syntax, e.g. "1-3,7". Empty means all. */
  playlistItems: string;
  subtitles: boolean;
  /** Comma-separated language codes, e.g. "en,de". */
  subtitleLangs: string;
  embedSubtitles: boolean;
  sponsorBlock: boolean;
  /** e.g. "2M" or "500K". Empty means unlimited. */
  rateLimit: string;
  /** Skip files already downloaded, tracked in archive.txt inside the output folder. */
  useArchive: boolean;
  /** http(s) or socks proxy URL. Empty means none. */
  proxy: string;
  /** macOS only: move the finished audio file into Apple Music's auto-add folder. */
  addToAppleMusic: boolean;
}

export const VIDEO_QUALITIES = ['best', '2160', '1440', '1080', '720', '480'] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];
export const VIDEO_CONTAINERS = ['auto', 'mp4', 'mkv', 'webm'] as const;
export type VideoContainer = (typeof VIDEO_CONTAINERS)[number];
export const PLAYLIST_MODES = ['default', 'single', 'playlist'] as const;
export type PlaylistMode = (typeof PLAYLIST_MODES)[number];

export type Theme = 'system' | 'vivid' | 'dark';
export const THEMES: Theme[] = ['system', 'vivid', 'dark'];

/** How the Download page works when there is a container: copy the command, or run it there. */
export const DOWNLOAD_MODES = ['copy', 'run'] as const;
export type DownloadMode = (typeof DOWNLOAD_MODES)[number];

/** Everything the user can configure in the UI (persisted in the browser). */
export interface AppConfig extends CommandConfig {
  apiKey: string;
  /** Remember the links used (and what the site says about them). Off: nothing new is recorded. */
  keepHistory: boolean;
  theme: Theme;
  /** Only used with a container; without one the page can only copy. */
  downloadMode: DownloadMode;
}

export interface PathSettings {
  binaryPath: string;
  ffmpegPath: string;
  outputPath: string;
}

export interface MetadataFields {
  title: string;
  artist: string;
  album_artist: string;
  album: string;
  track: string;
  disc: string;
  year: string;
  genre: string;
  bpm: string;
  grouping: string;
  composer: string;
  copyright: string;
  description: string;
}

export const EMPTY_METADATA: MetadataFields = {
  title: '',
  artist: '',
  album_artist: '',
  album: '',
  track: '',
  disc: '',
  year: '',
  genre: '',
  bpm: '',
  grouping: '',
  composer: '',
  copyright: '',
  description: '',
};
