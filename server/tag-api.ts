// Tags and cover art over HTTP: read and write the tags of a media file, read and replace its cover picture.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { stat } from 'node:fs/promises';
import { mediaType } from '../lib/media.ts';
import { ARTWORK_MAX_BYTES, parseTagChanges, readArtwork, readInfo, TagError, writeArtwork, writeTags } from './tags.ts';
import { readBytes, readJson } from './json.ts';
import { send } from './http.ts';
import type { ResolveInside } from './playback.ts';
import type { Tools } from './tags.ts';

/** Lyrics make a tag save much larger than the other tags: 20,000 characters, each up to six bytes once JSON-escaped. */
const TAG_BODY_LIMIT = 160 * 1024;

export const createTagApi = ({ resolveInside, tools, editing }: { resolveInside: ResolveInside; tools: Tools; editing: Set<string> }) => {
  /** GET/POST /api/tags and GET /api/artwork for one media file inside the download directory. */
  const handleTags = async (req: IncomingMessage, res: ServerResponse, path: string, rel: string) => {
    if (!mediaType(rel)) return send(res, 415, { error: 'Not a playable media file' });
    const found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    try {
      if (req.method === 'GET' && path === '/api/tags') return send(res, 200, await readInfo(tools, found.real));
      if (req.method === 'GET') {
        // Let the browser keep the picture: an unchanged file answers 304 without running ffmpeg again.
        const { mtimeMs, ctimeMs, size } = await stat(found.real);
        const etag = `"${Math.round(mtimeMs)}-${Math.round(ctimeMs)}-${size}"`;
        const caching = { ETag: etag, 'Cache-Control': 'private, no-cache' };
        if (req.headers['if-none-match'] === etag) return res.writeHead(304, caching).end();
        const art = await readArtwork(tools, found.real);
        if (!art) return send(res, 404, { error: 'No cover art' });
        res.writeHead(200, {
          'Content-Type': art.type,
          'Content-Length': art.data.length,
          ...caching,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': 'sandbox',
        });
        return res.end(art.data);
      }
      if (path === '/api/artwork') {
        // POST: a new cover, sent as the picture itself.
        const type = (req.headers['content-type'] ?? '').split(';')[0].trim();
        if (type !== 'image/jpeg' && type !== 'image/png') return send(res, 415, { error: 'Send a JPEG or PNG picture' });
        const declared = Number(req.headers['content-length']);
        if (declared > ARTWORK_MAX_BYTES) {
          // Let a modest upload finish so the browser can read the answer; cut off anything far larger.
          if (declared <= 4 * ARTWORK_MAX_BYTES)
            await new Promise((ok) => {
              req.on('end', ok);
              req.on('error', ok);
              req.resume();
            });
          return send(res, 413, { error: 'That picture is too large' }, { Connection: 'close' });
        }
        let image: Buffer;
        try {
          image = await readBytes(req, ARTWORK_MAX_BYTES);
        } catch (e) {
          return send(res, 413, { error: (e as Error).message });
        }
        if (editing.has(found.real)) return send(res, 409, { error: 'This file is already being saved' });
        editing.add(found.real);
        try {
          return send(res, 200, await writeArtwork(tools, found.real, image));
        } finally {
          editing.delete(found.real);
        }
      }
      if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
        return send(res, 415, { error: 'Content-Type must be application/json' });
      let changes;
      try {
        changes = parseTagChanges(await readJson(req, TAG_BODY_LIMIT));
      } catch (e) {
        return send(res, 400, { error: (e as Error).message });
      }
      if (editing.has(found.real)) return send(res, 409, { error: 'This file is already being saved' });
      editing.add(found.real);
      try {
        return send(res, 200, await writeTags(tools, found.real, changes));
      } finally {
        editing.delete(found.real);
      }
    } catch (e) {
      if (e instanceof TagError) return send(res, 422, { error: e.message });
      console.error('Tags:', (e as Error).message);
      return send(res, 422, { error: 'Could not read or save this file' });
    }
  };

  return { handle: handleTags };
};
