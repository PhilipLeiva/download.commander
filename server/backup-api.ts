// POST /api/backup: the HTTP side of "Back up now"; the copying itself is in backup.ts.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { runBackup } from './backup.ts';
import { readJson } from './json.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createBackupApi = (cfg: ServerConfig) => {
  let backingUp = false;

  /** POST /api/backup `{ settings? }`: copy to the mounted backup folder. Nothing is sent back but a summary. */
  const handleBackup = async (req: IncomingMessage, res: ServerResponse) => {
    if (!cfg.backupDir) return send(res, 404, { error: 'No backup folder is mounted' });
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let settings: unknown;
    try {
      settings = ((await readJson(req, 200_000)) as { settings?: unknown } | null)?.settings;
      if (settings !== undefined && (typeof settings !== 'string' || JSON.parse(settings)?.format !== 'dl-commander-settings'))
        throw new Error('Invalid settings');
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (backingUp) return send(res, 409, { error: 'A backup is already running' });
    backingUp = true;
    try {
      const { backupDir, dataDir, downloadDir } = cfg;
      return send(res, 200, await runBackup({ backupDir, dataDir, downloadDir, settings: settings as string | undefined }));
    } catch (e) {
      console.error('Backup:', (e as Error).message);
      return send(res, 500, { error: `Backup failed: ${(e as Error).message}` });
    } finally {
      backingUp = false;
    }
  };

  return { handle: handleBackup };
};
