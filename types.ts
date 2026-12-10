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
}

export type PresetType = 'mp3' | 'video' | 'custom';

export type Theme = 'system' | 'vivid' | 'dark';
export const THEMES: Theme[] = ['system', 'vivid', 'dark'];

/** Everything the user can configure in the UI (persisted in the browser). */
export interface AppConfig extends CommandConfig {
  apiKey: string;
  theme: Theme;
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
