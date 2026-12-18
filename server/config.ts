import { resolve } from 'node:path';
import { DEFAULT_SOURCES, type LookupSources } from './lookup.ts';

export interface ServerConfig {
  port: number;
  host: string;
  downloadDir: string;
  staticDir: string;
  ytDlpBin: string;
  /** Arguments placed before yt-dlp's own (used by tests to run a script through `node`). */
  ytDlpPrefix: string[];
  /** Used to read and rewrite tags and cover art. */
  ffmpegBin: string;
  ffprobeBin: string;
  /** Where tag lookups are sent (tests point these at a local fake). */
  lookupSources: LookupSources;
  /** Tests only: let link pictures come from this machine, which is otherwise refused. */
  allowPrivatePictures?: boolean;
  /** Shown in the UI: where downloadDir lives on the user's machine. */
  hostDownloadHint: string;
  maxRunning: number;
  /** Pause before running yt-dlp again after YouTube's bot check. */
  retryDelayMs: number;
  /** Hostnames the browser may use to reach this server (DNS-rebinding / cross-site protection). */
  allowedHosts: string[];
  /** If non-empty, the API requires signing in with this token. */
  authToken: string;
  /** Path of a mounted Netscape cookies file; used only when the request asks for it. */
  cookiesFile: string;
  /** Where job history is kept across restarts; empty disables persistence. */
  dataDir: string;
  /** Mounted folder for "Back up now"; empty disables it. */
  backupDir: string;
  /** Shown in the UI: where backupDir lives on the user's machine. */
  hostBackupHint: string;
  /** Icecast server for the live stream; empty (or no password) disables streaming. */
  icecastUrl: string;
  icecastPassword: string;
  /** Listener-only port, and the address it has for people elsewhere (empty: this computer). */
  streamPort: number;
  streamPublicUrl: string;
}

export const configFromEnv = (env: NodeJS.ProcessEnv): ServerConfig => ({
  port: Number(env.PORT ?? 8080),
  host: env.HOST ?? '0.0.0.0',
  downloadDir: resolve(env.DOWNLOAD_DIR ?? './downloads'),
  staticDir: resolve(env.STATIC_DIR ?? './dist'),
  ytDlpBin: env.YTDLP_BIN ?? 'yt-dlp',
  ytDlpPrefix: [],
  ffmpegBin: env.FFMPEG_BIN ?? 'ffmpeg',
  ffprobeBin: env.FFPROBE_BIN ?? 'ffprobe',
  lookupSources: DEFAULT_SOURCES,
  hostDownloadHint: env.HOST_DOWNLOAD_HINT ?? '',
  maxRunning: Number(env.MAX_RUNNING_JOBS ?? 2),
  retryDelayMs: 3000,
  allowedHosts: (env.ALLOWED_HOSTS ?? 'localhost,127.0.0.1,[::1]').split(',').map((h) => h.trim()),
  authToken: env.AUTH_TOKEN ?? '',
  cookiesFile: env.COOKIES_FILE ?? '',
  dataDir: env.DATA_DIR ?? '',
  backupDir: env.BACKUP_DIR ?? '',
  hostBackupHint: env.HOST_BACKUP_HINT ?? '',
  icecastUrl: env.STREAM_ICECAST_URL ?? '',
  icecastPassword: env.STREAM_SOURCE_PASSWORD ?? '',
  streamPort: Number(env.STREAM_PORT ?? 8002),
  streamPublicUrl: (env.STREAM_PUBLIC_URL ?? '').replace(/\/+$/, ''),
});
