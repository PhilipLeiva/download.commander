// Playing a file in the browser: inline streaming with Range requests, and "play anyway" (a converted copy for formats the browser cannot play).
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isVideo, mediaType } from '../lib/media.ts';
import { cacheKey, createConverter } from './convert.ts';
import { readDuration, readHasVideo } from './tags.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';
import type { Tools } from './tags.ts';

/** One `bytes=a-b`, `bytes=a-` or `bytes=-n` range. undefined: no header (send all); 'invalid': answer 416. */
export const parseRange = (header: string | undefined, size: number): { start: number; end: number } | 'invalid' | undefined => {
  if (!header) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '') || size === 0) return 'invalid';
  let start: number;
  let end: number;
  if (m[1] === '') {
    const n = Number(m[2]); // last n bytes
    if (n === 0) return 'invalid';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start >= size || start > end ? 'invalid' : { start, end };
};

export type ResolveInside = (rel: string) => Promise<{ real: string; size: number } | undefined>;

export const createPlayback = (cfg: ServerConfig, { resolveInside, tools }: { resolveInside: ResolveInside; tools: Tools }) => {
  const converter = createConverter({
    ffmpeg: cfg.ffmpegBin,
    dir: join(cfg.dataDir || tmpdir(), 'converted'),
    duration: (file) => readDuration(tools, file),
    hasVideo: (file) => readHasVideo(tools, file),
  });
  const convertKey = async (real: string) => {
    const st = await stat(real);
    return cacheKey(real, st.size, st.mtimeMs);
  };

  /** Stream a media file inline with Range support (seeking). Only allow-listed extensions, with a fixed Content-Type. */
  const sendMedia = async (req: IncomingMessage, res: ServerResponse, rel: string, converted = false) => {
    let type = mediaType(rel);
    if (!type) return send(res, 415, { error: 'Not a playable media file' });
    let found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    if (converted) {
      // The MP4 made from this file by "Play anyway", not the file itself.
      const copy = converter.output(await convertKey(found.real));
      if (!copy) return send(res, 404, { error: 'Not converted yet' });
      found = { real: copy.path, size: copy.size };
      type = isVideo(rel) ? 'video/mp4' : 'audio/mp4';
    }
    const range = parseRange(req.headers.range, found.size);
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(basename(found.real))}`,
    };
    if (range === 'invalid') {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${found.size}` });
      return res.end();
    }
    const { start, end } = range ?? { start: 0, end: found.size - 1 };
    res.writeHead(range ? 206 : 200, {
      ...headers,
      'Content-Length': found.size === 0 ? 0 : end - start + 1,
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${found.size}` } : {}),
    });
    if (req.method === 'HEAD' || found.size === 0) return res.end();
    const stream = createReadStream(found.real, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };

  /** POST starts a conversion (or says it is done), GET reports on it, DELETE stops it. The file is named in the query. */
  const handleConvert = async (req: IncomingMessage, res: ServerResponse) => {
    const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
    if (!mediaType(rel)) return send(res, 415, { error: 'Not a playable media file' });
    const found = await resolveInside(rel);
    if (!found) return send(res, 404, { error: 'Not found' });
    const key = await convertKey(found.real);
    if (req.method === 'DELETE') {
      converter.cancel(key);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET') return send(res, 200, converter.status(key) ?? { state: 'none', percent: 0 });
    const started = converter.start(key, found.real);
    if (started === 'busy') return send(res, 429, { error: 'Another file is being converted. Try again when it is done.' });
    return send(res, 200, started);
  };

  return { sendMedia, handleConvert, close: () => converter.close() };
};
