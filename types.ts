export interface CommandConfig {
  url: string;
  isAudioOnly: boolean;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  listFormats: boolean;
  binaryPath: string;
  ffmpegPath: string;
  outputTemplate: string;
}

export type PresetType = 'mp3' | 'video' | 'custom';