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