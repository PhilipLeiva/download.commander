// API + static file server as a factory, so tests can start it with a fake yt-dlp.
// Runs yt-dlp with an argv array (never through a shell). Node >= 22.18 runs .ts directly (type stripping).
import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { basename, extname, join, normalize, sep } from 'node:path';
import { mediaType } from '../lib/media.ts';
import { isLink, isPublicLink, cleanLine, REQUEST_MAX } from '../lib/party.ts';
import { addToPlaylist } from '../lib/playlists.ts';
import { readArtwork, readDuration, readInfo } from './tags.ts';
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
import { createParty } from './party.ts';
import { configFromEnv, type ServerConfig } from './config.ts';
import { send } from './http.ts';
import { createSchedule, MAX_AHEAD_MS } from './schedule.ts';
import { createListenServer, createStation } from './stream.ts';
import { parseRunRequest, type RunRequest } from './validate.ts';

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

  const notes = createNotes(cfg);

  const playlists = createPlaylists(cfg);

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

  const runner = createJobs(cfg, { notes });
  const { launch, busy } = runner;

  const files = createFiles(cfg, { playlists, editing });
  const { resolveInside } = files;

  const playback = createPlayback(cfg, { resolveInside, tools });

  const tagApi = createTagApi({ resolveInside, tools, editing });

  const lyrics = createLyrics({ resolveInside });

  const lookups = createLookups(cfg);
  const history = createHistory(cfg);
  const backupApi = createBackupApi(cfg);

  // ---- live stream ----
  const party = cfg.icecastUrl && cfg.icecastPassword ? createParty(cfg.dataDir ? join(cfg.dataDir, 'party.json') : '') : undefined;
  const station =
    cfg.icecastUrl && cfg.icecastPassword
      ? createStation({
          party,
          startsAt: (): number | undefined => schedule?.get()?.at,
          ffmpeg: cfg.ffmpegBin,
          icecastUrl: cfg.icecastUrl,
          password: cfg.icecastPassword,
          tokenFile: cfg.dataDir ? join(cfg.dataDir, 'stream.json') : '',
          showFile: cfg.dataDir ? join(cfg.dataDir, 'onair.json') : '',
          resolve: async (item) => (mediaType(item) ? (await resolveInside(item))?.real : undefined),
          artwork: (file) => readArtwork(tools, file),
          duration: (file) => readDuration(tools, file),
          tags: async (file) => (await readInfo(tools, file)).tags,
        })
      : undefined;
  const listener = station && createListenServer(station);

  /** A saved playlist with something in it. */
  const playlistToPlay = (id: unknown) => {
    const playlist = playlists.file ? playlists.read().playlists.find((p) => p.id === id) : undefined;
    return playlist?.items.length ? playlist : undefined;
  };
  const schedule =
    station &&
    createSchedule(cfg.dataDir ? join(cfg.dataDir, 'schedule.json') : '', ({ playlistId }) => {
      const { live, playlistId: onNow } = station.status();
      if (live && onNow === playlistId) return; // the host went live early
      try {
        const playlist = playlistToPlay(playlistId);
        if (playlist) station.start(playlist.name, playlist.items, playlist.id);
        else station.report('The planned start did not happen: the playlist is empty or gone');
      } catch (e) {
        console.error('Planned start:', (e as Error).message);
        station.report('The planned start did not happen: the playlists could not be read');
      }
    });

  /** GET: what is on. POST `{ action }`: start a playlist, skip, stop, or make a new listen link. */
  const handleStream = async (req: IncomingMessage, res: ServerResponse) => {
    if (!station) return send(res, 404, { error: 'Streaming is not set up' });
    const reply = () =>
      send(res, 200, {
        ...station.status(),
        planned: schedule?.get() ?? null,
        port: cfg.streamPort,
        publicUrl: cfg.streamPublicUrl || null,
      });
    if (req.method === 'GET') return reply();
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: { action?: unknown; playlistId?: unknown; at?: unknown } | null;
    try {
      body = (await readJson(req)) as typeof body;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (body?.action === 'start') {
      const playlist = playlistToPlay(body.playlistId);
      if (!playlist) return send(res, 400, { error: 'Choose a playlist with files in it' });
      station.start(playlist.name, playlist.items, playlist.id);
    } else if (body?.action === 'schedule') {
      const { at } = body;
      const playlist = playlistToPlay(body.playlistId);
      if (!playlist) return send(res, 400, { error: 'Choose a playlist with files in it' });
      if (typeof at !== 'number' || !(at > Date.now())) return send(res, 400, { error: 'Choose a time that is still to come' });
      if (at > Date.now() + MAX_AHEAD_MS) return send(res, 400, { error: 'Choose a time within the next 14 days' });
      schedule?.set({ at, playlistId: playlist.id });
    } else if (body?.action === 'unschedule') schedule?.set(undefined);
    else if (body?.action === 'skip') station.skip();
    else if (body?.action === 'stop') station.stop();
    else if (body?.action === 'newLink') station.newLink();
    else return send(res, 400, { error: 'Unknown action' });
    return reply();
  };

  /** Download a listener's request and put it in the playlist, next up if that playlist is on. Throws if it cannot start. */
  const approveRequest = (id: number, from: string, text: string, playlistId: string) => {
    const run: RunRequest = {
      ...parseRunRequest({
        url: isLink(text) ? text : 'https://www.youtube.com/',
        isAudioOnly: true,
        embedMetadata: true,
        embedThumbnail: true,
      }),
      // One song, even if the link turns out to be a whole playlist.
      ...{ playlistMode: 'single', playlistItems: '1', stripUrlParams: isLink(text) },
      ...(isLink(text) ? {} : { url: `ytsearch1:${text}` }),
    };
    const job = launch(run, (ended) => {
      try {
        const [file] = ended.files;
        if (ended.status !== 'done' || !file) return party?.setRequest(id, 'failed');
        const current = playlists.read();
        const next = addToPlaylist(playlistId, file)(current.playlists);
        if (typeof next === 'string') return party?.setRequest(id, 'failed');
        playlists.write(next, current.rev + 1);
        station?.playNext(playlistId, file);
        party?.setRequest(id, 'added');
        party?.note(`${from}'s request was added: ${basename(file, extname(file))}`);
      } catch (e) {
        console.error('Request:', (e as Error).message);
        party?.setRequest(id, 'failed');
      }
    });
    party?.setRequest(id, 'downloading');
    return job;
  };

  /** GET: who is here, the chat and the requests. POST `{ action }`: the host's side of them. */
  const handleParty = async (req: IncomingMessage, res: ServerResponse) => {
    if (!party) return send(res, 404, { error: 'Streaming is not set up' });
    if (req.method === 'GET') return send(res, 200, party.status());
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: {
      action?: unknown;
      id?: unknown;
      text?: unknown;
      playlistId?: unknown;
      settings?: { chat?: unknown; requests?: unknown; upNext?: unknown };
    } | null;
    try {
      body = (await readJson(req)) as typeof body;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    const action = body?.action;
    if (action === 'say') {
      if (!party.hostSays(body?.text)) return send(res, 400, { error: 'Write something first' });
    } else if (action === 'delete') party.remove(body?.id);
    else if (action === 'settings') {
      const { chat, requests, upNext } = body?.settings ?? {};
      if (typeof chat !== 'boolean' || typeof requests !== 'boolean' || typeof upNext !== 'boolean')
        return send(res, 400, { error: 'Invalid settings' });
      party.setSettings({ chat, requests, upNext });
    } else if (action === 'decline' || action === 'approve') {
      const asked = party.request(body?.id);
      if (!asked || (asked.state !== 'waiting' && asked.state !== 'failed'))
        return send(res, 409, { error: 'That request was already answered' });
      if (action === 'decline') party.setRequest(asked.id, 'declined');
      else {
        const text = cleanLine(body?.text, REQUEST_MAX);
        if (text.length < 2) return send(res, 400, { error: 'Enter a title or a link' });
        if (isLink(text) && !isPublicLink(text)) return send(res, 400, { error: 'That link is not a public web address' });
        if (!playlists.file || !playlists.read().playlists.some((p) => p.id === body?.playlistId))
          return send(res, 400, { error: 'Choose a playlist for it' });
        if (busy()) return send(res, 429, { error: 'Too many running jobs. Try again when one has finished.' });
        try {
          approveRequest(asked.id, asked.from, text, body?.playlistId as string);
        } catch (e) {
          return send(res, 400, { error: (e as Error).message });
        }
      }
    } else return send(res, 400, { error: 'Unknown action' });
    return send(res, 200, party.status());
  };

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
    if (path === '/api/stream' && (method === 'GET' || method === 'POST')) return await handleStream(req, res);
    if (path === '/api/party' && (method === 'GET' || method === 'POST')) return await handleParty(req, res);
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
      station?.suspend();
      playback.close();
      party?.close();
      schedule?.close();
      listener?.closeAllConnections();
      listener?.close();
      server.closeAllConnections();
      server.close(() => ok());
    });

  station?.resume(); // last: it looks up files at once, with what is set up above
  return { server, listener, jobs: runner.jobs, close };
};
