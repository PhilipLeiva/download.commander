// API + static file server as a factory, so tests can start it with a fake yt-dlp. This file holds the server, sign-in,
// the Host/Origin check and the route table; everything else lives in its own module (see "the parts" in createApp).
// Node >= 22.18 runs .ts directly (type stripping): import types with `type`, and use no enums.
import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { readJson } from './json.ts';
import { createNotes } from './notes.ts';
import { createPlaylists } from './playlists.ts';
import { createBackupApi } from './backup-api.ts';
import { createHistory } from './history.ts';
import { createLookups } from './lookups.ts';
import { createFiles } from './files.ts';
import { createPlayback, parseRange } from './playback.ts';
import { createTagApi } from './tag-api.ts';
import { createLyrics } from './lyrics.ts';
import { createJobs, type Job } from './jobs.ts';
import { createLive } from './live.ts';
import { configFromEnv, type ServerConfig } from './config.ts';
import { send } from './http.ts';

export { configFromEnv, parseRange, type ServerConfig };

const COOKIE_NAME = 'dlc_session';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.map': 'application/json',
  // Firefox offers to install the extension only with this type.
  '.xpi': 'application/x-xpinstall',
};

const hostnameOf = (hostHeader: string | undefined) => (hostHeader ?? '').replace(/:\d+$/, '').toLowerCase();

const digest = (s: string) => createHash('sha256').update(s).digest();

export interface App {
  server: Server;
  /** Serves the live stream and nothing else; only when streaming is configured. */
  listener?: Server;
  jobs: Map<string, Job>;
  /** Stop all jobs (process groups) and close the server. */
  close: () => Promise<void>;
}

export const createApp = (cfg: ServerConfig): App => {
  const failedLogins: number[] = [];
  /** What reads and rewrites tags, cover art and durations. */
  const tools = { ffmpeg: cfg.ffmpegBin, ffprobe: cfg.ffprobeBin };
  /** Files being saved right now: a delete or a second save of the same file has to wait. */
  const editing = new Set<string>();

  // ---- auth ----
  const sessionValue = cfg.authToken ? createHmac('sha256', cfg.authToken).update('dl-commander-session').digest('hex') : '';
  const cookieOf = (req: IncomingMessage): string => {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === COOKIE_NAME) return v.join('=');
    }
    return '';
  };
  const isAuthed = (req: IncomingMessage) => {
    if (!cfg.authToken) return true;
    const got = cookieOf(req);
    return got.length === sessionValue.length && timingSafeEqual(Buffer.from(got), Buffer.from(sessionValue));
  };
  const cookieHeader = (value: string, maxAge: number) => `${COOKIE_NAME}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

  const originAllowed = (req: IncomingMessage) => {
    if (!cfg.allowedHosts.includes(hostnameOf(req.headers.host))) return false;
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host.toLowerCase() !== (req.headers.host ?? '').toLowerCase()) return false;
      } catch {
        return false;
      }
    }
    return true;
  };

  // ---- the parts: each one is a module that owns its own files and routes ----
  const notes = createNotes(cfg);
  const playlists = createPlaylists(cfg);
  const runner = createJobs(cfg, { notes });
  const files = createFiles(cfg, { playlists, editing });
  const { resolveInside } = files;
  const playback = createPlayback(cfg, { resolveInside, tools });
  const tagApi = createTagApi({ resolveInside, tools, editing });
  const lyrics = createLyrics({ resolveInside });
  const lookups = createLookups(cfg);
  const history = createHistory(cfg);
  const backupApi = createBackupApi(cfg);
  const live = createLive(cfg, { playlists, resolveInside, tools, runner });
  const { station, listener } = live;

  // ---- routes ----
  const versionCache: { ytDlp?: string } = {};
  const probeVersion = () =>
    new Promise<string | undefined>((ok) =>
      execFile(cfg.ytDlpBin, [...cfg.ytDlpPrefix, '--version'], { timeout: 10_000 }, (e, out) => ok(e ? undefined : out.trim())),
    );

  const handleApi = async (req: IncomingMessage, res: ServerResponse, path: string) => {
    const method = req.method ?? 'GET';
    const authed = isAuthed(req);

    if (path === '/api/health' && method === 'GET') {
      if (!authed) return send(res, 200, { ok: true, authRequired: true, loggedIn: false });
      versionCache.ytDlp ??= await probeVersion(); // retried on the next call while undefined
      return send(res, 200, {
        ok: true,
        authRequired: Boolean(cfg.authToken),
        loggedIn: true,
        ytDlp: versionCache.ytDlp ?? null,
        downloadDir: cfg.downloadDir,
        hostDownloadDir: cfg.hostDownloadHint || null,
        cookiesFile: Boolean(cfg.cookiesFile && existsSync(cfg.cookiesFile)),
        backup: Boolean(cfg.backupDir),
        stream: Boolean(station),
        hostBackupDir: cfg.hostBackupHint || null,
      });
    }
    if (path === '/api/login' && method === 'POST') {
      if (!cfg.authToken) return send(res, 200, { ok: true });
      if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
        return send(res, 415, { error: 'Content-Type must be application/json' });
      const now = Date.now();
      while (failedLogins.length && now - failedLogins[0] > 60_000) failedLogins.shift();
      if (failedLogins.length >= 5) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
      let body: unknown;
      try {
        body = await readJson(req);
      } catch (e) {
        return send(res, 400, { error: (e as Error).message });
      }
      const token = typeof (body as { token?: unknown })?.token === 'string' ? (body as { token: string }).token : '';
      if (!timingSafeEqual(digest(token), digest(cfg.authToken))) {
        failedLogins.push(now);
        return send(res, 401, { error: 'Wrong token' });
      }
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(sessionValue, 30 * 24 * 3600) });
    }
    if (path === '/api/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) });

    if (!authed) return send(res, 401, { error: 'Sign in required' });

    if (path === '/api/notes' && (method === 'GET' || method === 'POST')) return await notes.handle(req, res);
    if (path === '/api/playlists' && (method === 'GET' || method === 'POST')) return await playlists.handle(req, res);
    if (path === '/api/stream' && (method === 'GET' || method === 'POST')) return await live.handleStream(req, res);
    if (path === '/api/party' && (method === 'GET' || method === 'POST')) return await live.handleParty(req, res);
    if (path === '/api/backup' && method === 'POST') return await backupApi.handle(req, res);
    if (path === '/api/lyrics-lookup' && method === 'POST') return await lookups.lyrics(req, res);
    if (path === '/api/lyrics' && method === 'POST') {
      return await lyrics.save(req, res, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    if (path === '/api/lyrics' && method === 'GET') {
      return await lyrics.sidecar(res, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    if (path === '/api/lookup' && method === 'POST') return await lookups.tags(req, res);
    if (path === '/api/history' && (method === 'GET' || method === 'POST')) return await history.handle(req, res);
    if (path === '/api/thumb' && method === 'GET')
      return history.thumb(res, new URL(req.url ?? '', 'http://x').searchParams.get('id') ?? '');
    if (path === '/api/linkinfo' && method === 'POST') return await history.linkInfo(req, res);
    if (path === '/api/jobs' && method === 'GET') return runner.handleList(res);
    if (path === '/api/jobs' && method === 'POST') return await runner.handleStart(req, res);
    if (path === '/api/files' && method === 'GET') return send(res, 200, await files.list());
    if (path === '/api/file' && method === 'GET') {
      const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
      return await files.sendFile(res, rel);
    }
    if (path === '/api/file' && method === 'DELETE') {
      const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
      return await files.deleteFile(res, rel);
    }
    if (path === '/api/media' && (method === 'GET' || method === 'HEAD')) {
      const query = new URL(req.url ?? '', 'http://x').searchParams;
      return await playback.sendMedia(req, res, query.get('path') ?? '', query.get('as') === 'mp4');
    }
    if (path === '/api/convert' && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
      return await playback.handleConvert(req, res);
    }
    if (
      (path === '/api/tags' && (method === 'GET' || method === 'POST')) ||
      (path === '/api/artwork' && (method === 'GET' || method === 'POST'))
    ) {
      return await tagApi.handle(req, res, path, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    if (runner.handleOne(req, res, path)) return;
    return send(res, 404, { error: 'Not found' });
  };

  const serveStatic = (res: ServerResponse, path: string) => {
    let rel: string;
    try {
      rel = decodeURIComponent(path);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = normalize(join(cfg.staticDir, rel));
    if (file !== cfg.staticDir && !file.startsWith(cfg.staticDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      // A missing extension must not come back as the page, which Firefox would report as a broken add-on.
      if (extname(file) === '.xpi') {
        res.writeHead(404).end('Not found');
        return;
      }
      file = join(cfg.staticDir, 'index.html'); // SPA fallback
    }
    if (!existsSync(file)) {
      res.writeHead(404).end('Frontend not built. Run `npm run build`.');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  };

  const server = createServer(async (req, res) => {
    try {
      if (!originAllowed(req)) return send(res, 403, { error: 'Host or origin not allowed' });
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      if (path.startsWith('/api/')) return await handleApi(req, res, path);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
      serveStatic(res, path);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: 'Internal error' });
    }
  });

  const close = () =>
    new Promise<void>((ok) => {
      runner.stopAll();
      live.close();
      playback.close();
      server.closeAllConnections();
      server.close(() => ok());
    });

  live.resume(); // last: it looks up files at once, with what is set up above
  return { server, listener, jobs: runner.jobs, close };
};
