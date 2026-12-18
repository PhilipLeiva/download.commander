// Files in the download folder: the list, a download, and delete (which moves a file to a trash folder).
import { type ServerResponse } from 'node:http';
import { createReadStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { EDIT_PREFIX } from './tags.ts';
import type { ServerConfig } from './config.ts';
import type { PlaylistStore } from './playlists.ts';
import { send } from './http.ts';

export interface FileInfo {
  path: string;
  size: number;
  modified: number;
}

export const createFiles = (cfg: ServerConfig, { playlists, editing }: { playlists: PlaylistStore; editing: Set<string> }) => {
  /** Deleting moves a file here, inside the downloads folder, so a slip can be undone by moving it back. */
  const TRASH = '.trash';
  const listFiles = async (): Promise<FileInfo[]> => {
    const out: FileInfo[] = [];
    const walk = async (dir: string, depth: number) => {
      for (const e of await readdir(dir, { withFileTypes: true })) {
        if (out.length >= 500) return;
        const full = join(dir, e.name);
        if (e.isDirectory() && depth === 0 && e.name === TRASH) continue; // deleted files wait here
        if (e.isDirectory() && depth < 4) await walk(full, depth + 1);
        else if (e.isFile() && !e.name.endsWith('.part') && !e.name.endsWith('.ytdl') && !e.name.startsWith(EDIT_PREFIX)) {
          const st = await stat(full);
          out.push({ path: relative(cfg.downloadDir, full).split(sep).join('/'), size: st.size, modified: st.mtimeMs });
        }
      }
    };
    await walk(cfg.downloadDir, 0).catch(() => undefined);
    return out.sort((a, b) => b.modified - a.modified);
  };

  /** Real path of a regular file inside the download directory, or undefined (missing, a directory, or outside via `..`/symlink). */
  const resolveInside = async (rel: string): Promise<{ real: string; size: number } | undefined> => {
    if (!rel) return undefined;
    try {
      const real = await realpath(resolve(cfg.downloadDir, rel));
      const root = await realpath(cfg.downloadDir);
      if (!real.startsWith(root + sep)) return undefined;
      const st = await stat(real);
      return st.isFile() ? { real, size: st.size } : undefined;
    } catch {
      return undefined;
    }
  };

  const sendFile = async (res: ServerResponse, rel: string) => {
    const found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    const real = found.real;
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': (await stat(real)).size,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(basename(real))}`,
      'X-Content-Type-Options': 'nosniff',
    });
    createReadStream(real).pipe(res);
  };

  /** DELETE /api/file?path=: move one file to the trash folder and take it out of every playlist. */
  const handleDeleteFile = async (res: ServerResponse, rel: string) => {
    const found = await resolveInside(rel);
    const root = await realpath(cfg.downloadDir).catch(() => '');
    if (!found || !root || relative(root, found.real).split(sep)[0] === TRASH) return send(res, 404, { error: 'Not found' });
    if (editing.has(found.real)) return send(res, 409, { error: 'This file is being saved. Try again in a moment.' });
    const dest = join(root, TRASH, `${Date.now()}-${basename(found.real)}`);
    try {
      mkdirSync(dirname(dest), { recursive: true });
      renameSync(found.real, dest);
    } catch (e) {
      console.error('Delete:', (e as Error).message);
      return send(res, 500, { error: 'Could not move the file to the trash' });
    }
    // The file is gone either way; a playlist file that cannot be read is left alone rather than rewritten.
    let removedFrom = 0;
    try {
      if (playlists.file && existsSync(playlists.file)) {
        const current = playlists.read();
        const next = current.playlists.map((p) => ({ ...p, items: p.items.filter((item) => item !== rel) }));
        removedFrom = next.filter((p, i) => p.items.length !== current.playlists[i].items.length).length;
        if (removedFrom) playlists.write(next, current.rev + 1);
      }
    } catch (e) {
      console.error('Delete: playlists not updated:', (e as Error).message);
    }
    return send(res, 200, { moved: `${TRASH}/${basename(dest)}`, removedFromPlaylists: removedFrom });
  };

  return { list: listFiles, resolveInside, sendFile, deleteFile: handleDeleteFile };
};
