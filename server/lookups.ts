// Searches that leave this machine (tag lookup, lyrics lookup). They share one rate limit.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { lookup, parseLookup } from './lookup.ts';
import { lookupLyrics, parseLyricsLookup } from './lyricsLookup.ts';
import { readJson } from './json.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createLookups = (cfg: ServerConfig) => {
  const lookups: number[] = [];
  /** Shared by every lookup that leaves this machine. Apple allows about 20 searches a minute. */
  const tooManyLookups = () => {
    const now = Date.now();
    while (lookups.length && now - lookups[0] > 60_000) lookups.shift();
    if (lookups.length >= 15) return true;
    lookups.push(now);
    return false;
  };

  /** POST /api/lyrics-lookup: lyrics for an artist and title from LRCLIB. JSON only, like the tag lookup. */
  const handleLyricsLookup = async (req: IncomingMessage, res: ServerResponse) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let query;
    try {
      query = parseLyricsLookup(await readJson(req));
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (tooManyLookups()) return send(res, 429, { error: 'Too many lookups. Wait a minute.' });
    return send(res, 200, await lookupLyrics(cfg.lookupSources.lrclib, query.artist, query.title, query.duration));
  };

  /** POST /api/lookup. A POST with JSON, so another site cannot make the browser send searches. */
  const handleLookup = async (req: IncomingMessage, res: ServerResponse) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let query;
    try {
      query = parseLookup(await readJson(req));
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (tooManyLookups()) return send(res, 429, { error: 'Too many lookups. Wait a minute.' });
    return send(res, 200, await lookup(cfg.lookupSources, query.artist, query.title));
  };

  return { lyrics: handleLyricsLookup, tags: handleLookup };
};
