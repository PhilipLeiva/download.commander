// Saved playlists: a list kept in DATA_DIR/playlists.json, saved with a revision like the notepad.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlaylists, PLAYLISTS_MAX_CHARS, type Playlist, type Playlists } from '../lib/playlists.ts';
import { readJson } from './json.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createPlaylists = (cfg: ServerConfig) => {
  const playlistsFile = cfg.dataDir ? join(cfg.dataDir, 'playlists.json') : '';
  /** Throws if the file exists but cannot be read, so that it is never overwritten with an empty list. */
  const readPlaylists = (): Playlists => {
    if (!existsSync(playlistsFile)) return { playlists: [], rev: 0 };
    const raw = JSON.parse(readFileSync(playlistsFile, 'utf8')) as Partial<Playlists> | null;
    const playlists = parsePlaylists(raw?.playlists);
    if (!playlists || typeof raw?.rev !== 'number') throw new Error('playlists.json is not valid');
    return { playlists, rev: raw.rev };
  };

  const writePlaylists = (playlists: Playlist[], rev: number): Playlists => {
    const next: Playlists = { playlists, rev };
    mkdirSync(cfg.dataDir, { recursive: true });
    writeFileSync(`${playlistsFile}.tmp`, JSON.stringify(next));
    renameSync(`${playlistsFile}.tmp`, playlistsFile);
    return next;
  };

  const handlePlaylists = async (req: IncomingMessage, res: ServerResponse) => {
    if (!playlistsFile) return send(res, 404, { error: 'No data folder to keep playlists in' });
    if (req.method === 'GET') return send(res, 200, readPlaylists());
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: Partial<Playlists> | null;
    try {
      // Room for the longest list with every character escaped.
      body = (await readJson(req, PLAYLISTS_MAX_CHARS * 6 + 1024)) as Partial<Playlists> | null;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    const playlists = parsePlaylists(body?.playlists);
    if (!playlists) return send(res, 400, { error: 'Invalid playlists' });
    // No await between reading and writing: two saves cannot interleave.
    const current = readPlaylists();
    if (body?.rev !== current.rev) return send(res, 409, { error: 'The playlists were changed somewhere else' });
    return send(res, 200, writePlaylists(playlists, current.rev + 1));
  };

  return { file: playlistsFile, read: readPlaylists, write: writePlaylists, handle: handlePlaylists };
};

export type PlaylistStore = ReturnType<typeof createPlaylists>;
