// Lyrics beside a media file: read the .lrc or caption file that shares its name, and save a timed .lrc next to it.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { isTimed, parseLrc, SIDECAR_EXTENSIONS, SIDECAR_MAX_BYTES, type Sidecar } from '../lib/lyrics.ts';
import { mediaType } from '../lib/media.ts';
import { readJson } from './json.ts';
import { send } from './http.ts';
import type { ResolveInside } from './playback.ts';

/** A .lrc file of up to SIDECAR_MAX_BYTES, with its line breaks escaped. */
const LRC_BODY_LIMIT = SIDECAR_MAX_BYTES * 2 + 1024;

export const createLyrics = ({ resolveInside }: { resolveInside: ResolveInside }) => {
  /** GET /api/lyrics?path=: the .lrc (or else .srt/.vtt) that sits beside a media file and shares its name. */
  const handleSidecar = async (res: ServerResponse, rel: string) => {
    if (!mediaType(rel)) return send(res, 415, { error: 'Not a playable media file' });
    const found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    const stem = basename(rel, extname(rel));
    const order = (name: string) =>
      SIDECAR_EXTENSIONS.indexOf(extname(name).toLowerCase() as '.lrc') +
      (name.startsWith(`${stem}.`) && name.slice(stem.length + 1).includes('.') ? 10 : 0);
    const names = (await readdir(dirname(found.real)).catch(() => []))
      .filter((n) => n.startsWith(`${stem}.`) && SIDECAR_EXTENSIONS.includes(extname(n).toLowerCase() as '.lrc'))
      .sort((a, b) => order(a) - order(b) || a.localeCompare(b));
    for (const name of names) {
      // Through the same check as every other file, so a link pointing outside the downloads folder is never followed.
      const side = await resolveInside(join(dirname(rel), name));
      if (!side || side.size > SIDECAR_MAX_BYTES) continue;
      const kind = extname(name).toLowerCase() === '.lrc' ? 'lrc' : 'captions';
      const body: Sidecar = { kind, name, text: (await readFile(side.real, 'utf8')).replaceAll('\0', '') };
      return send(res, 200, body);
    }
    return send(res, 404, { error: 'No lyrics file' });
  };

  /** POST /api/lyrics?path=: write `{ lrc }` as the .lrc file beside a media file. It never replaces a file. */
  const handleSaveLrc = async (req: IncomingMessage, res: ServerResponse, rel: string) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    if (!mediaType(rel)) return send(res, 415, { error: 'Not a playable media file' });
    const found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    let lrc: unknown;
    try {
      lrc = ((await readJson(req, LRC_BODY_LIMIT)) as { lrc?: unknown } | null)?.lrc;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (typeof lrc !== 'string' || lrc.includes('\0') || Buffer.byteLength(lrc) > SIDECAR_MAX_BYTES || !isTimed(parseLrc(lrc))) {
      return send(res, 400, { error: 'Not a timed lyrics file' });
    }
    const name = `${basename(found.real, extname(found.real))}.lrc`;
    try {
      await writeFile(join(dirname(found.real), name), `${lrc.replace(/\r\n?/g, '\n').trim()}\n`, { flag: 'wx' }); // wx: fail if it exists
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return send(res, 409, { error: `${name} already exists beside this file` });
      console.error('Save lrc:', (e as Error).message);
      return send(res, 500, { error: 'Could not save the lyrics file' });
    }
    return send(res, 201, { name });
  };

  return { sidecar: handleSidecar, save: handleSaveLrc };
};
