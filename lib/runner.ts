// Browser-side client for the container API (server/index.ts).
import type { CommandConfig } from '../types';

export interface Health {
  ok: boolean;
  ytDlp: string | null;
  downloadDir: string;
  /** Folder on the user's machine that is mounted at downloadDir, if the compose file says so. */
  hostDownloadDir: string | null;
}

export interface FileInfo {
  path: string;
  size: number;
  modified: number;
}

export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled';

export const fetchHealth = async (signal?: AbortSignal): Promise<Health | null> => {
  try {
    const res = await fetch('/api/health', { signal });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return (await res.json()) as Health;
  } catch {
    return null;
  }
};

/** Only these fields are sent: paths and binaries are fixed by the container. */
export const startJob = async (config: CommandConfig): Promise<{ id: string }> => {
  const body = {
    url: config.url,
    isAudioOnly: config.isAudioOnly,
    embedMetadata: config.embedMetadata,
    embedThumbnail: config.embedThumbnail,
    stripUrlParams: config.stripUrlParams,
    listFormats: config.listFormats,
    useQuickJS: config.useQuickJS,
    enableRemoteSolvers: config.enableRemoteSolvers,
    outputTemplate: config.outputTemplate,
    videoQuality: config.videoQuality,
    videoContainer: config.videoContainer,
    playlistMode: config.playlistMode,
    playlistItems: config.playlistItems,
    subtitles: config.subtitles,
    subtitleLangs: config.subtitleLangs,
    embedSubtitles: config.embedSubtitles,
    sponsorBlock: config.sponsorBlock,
    rateLimit: config.rateLimit,
    useArchive: config.useArchive,
    proxy: config.proxy,
  };
  const res = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
};

export const cancelJob = (id: string) => fetch(`/api/jobs/${id}`, { method: 'DELETE' });

export const listFiles = async (): Promise<FileInfo[]> => {
  const res = await fetch('/api/files');
  return res.ok ? ((await res.json()) as FileInfo[]) : [];
};

export const fileUrl = (path: string) => `/api/file?path=${encodeURIComponent(path)}`;
