// Saved history, the small pictures of checked links, and the link check (what a site says a link is, without downloading it).
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOp, parseHistory, parseOp, type HistoryEntry } from '../lib/history.ts';
import { lookupLink } from './linkinfo.ts';
import { readJson } from './json.ts';
import { createThumbs } from './thumbs.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createHistory = (cfg: ServerConfig) => {
  const historyFile = cfg.dataDir ? join(cfg.dataDir, 'history.json') : '';
  const thumbs = cfg.dataDir
    ? createThumbs(join(cfg.dataDir, 'thumbs'), cfg.ffmpegBin, { allowPrivate: cfg.allowPrivatePictures })
    : undefined;
  /** Throws if the file exists but cannot be read, so that it is never overwritten with an empty list. */
  const readHistory = (): HistoryEntry[] =>
    existsSync(historyFile) ? parseHistory(JSON.parse(readFileSync(historyFile, 'utf8')) as unknown) : [];

  /** GET: the list. POST one change (`add`, `info`, `pin`, `remove`, `clear`); the server applies it to its own copy. */
  const handleHistory = async (req: IncomingMessage, res: ServerResponse) => {
    if (!historyFile) return send(res, 404, { error: 'No data folder to keep history in' });
    if (req.method === 'GET') return send(res, 200, { entries: readHistory() });
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let op;
    try {
      op = parseOp(await readJson(req, 64 * 1024));
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (!op) return send(res, 400, { error: 'Invalid change' });
    // No await between reading and writing: two changes cannot interleave.
    const before = readHistory();
    const entries = applyOp(before, op);
    mkdirSync(cfg.dataDir, { recursive: true });
    writeFileSync(`${historyFile}.tmp`, JSON.stringify(entries));
    renameSync(`${historyFile}.tmp`, historyFile);
    thumbs?.tidy(before, entries, op.op === 'clear');
    return send(res, 200, { entries });
  };

  /** GET /api/thumb?id=: the small picture of a checked link. */
  const handleThumb = (res: ServerResponse, id: string) => {
    const data = thumbs?.read(id);
    if (!data) return send(res, 404, { error: 'No picture' });
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Content-Length': data.length,
      // An id always names the same picture. Not for long, so a cleared history does not linger in the browser.
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    });
    return res.end(data);
  };

  const webLink = (value: unknown): string | undefined => {
    try {
      const parsed = new URL(String(value ?? ''));
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
    } catch {
      return undefined;
    }
  };
  const checks: number[] = [];
  let checking = 0;
  /**
   * POST `{ url, useCookiesFile?, picture? }`: what the site says the link is. Starts no download. `picture` also keeps a
   * small copy of the site's picture; without it nothing is stored.
   */
  const handleLinkInfo = async (req: IncomingMessage, res: ServerResponse) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: { url?: unknown; useCookiesFile?: unknown; picture?: unknown } | null;
    try {
      body = (await readJson(req, 8 * 1024)) as typeof body;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    const url = webLink(body?.url);
    if (!url) return send(res, 400, { error: 'Enter a web link (http or https).' });
    const useCookies = body?.useCookiesFile === true;
    if (useCookies && !(cfg.cookiesFile && existsSync(cfg.cookiesFile)))
      return send(res, 400, { error: 'No cookies file is mounted in the container' });
    const now = Date.now();
    while (checks.length && now - checks[0] > 60_000) checks.shift();
    if (checks.length >= 20 || checking >= 2) return send(res, 429, { error: 'Too many checks. Wait a moment.' });
    checks.push(now);
    checking += 1;
    // yt-dlp may rewrite the cookie file it is given, and the mount is read-only: work on a private copy.
    const copy = useCookies ? join(tmpdir(), `dlc-cookies-${randomUUID()}.txt`) : undefined;
    try {
      if (copy) {
        copyFileSync(cfg.cookiesFile, copy);
        chmodSync(copy, 0o600);
      }
      const { info, picture } = await lookupLink({ bin: cfg.ytDlpBin, prefix: cfg.ytDlpPrefix, url, cookiesFile: copy });
      const thumb = body?.picture === true && picture ? await thumbs?.add(picture) : undefined;
      return send(res, 200, thumb ? { ...info, thumb } : info);
    } catch (e) {
      return send(res, 502, { error: (e as Error).message });
    } finally {
      checking -= 1;
      if (copy) rmSync(copy, { force: true });
    }
  };

  return { handle: handleHistory, thumb: handleThumb, linkInfo: handleLinkInfo };
};
