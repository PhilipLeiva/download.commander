// API + static file server as a factory, so tests can start it with a fake yt-dlp.
// Runs yt-dlp with an argv array (never through a shell). Node >= 22.18 runs .ts directly (type stripping).
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { runBackup } from './backup.ts';
import { argValues, buildYtDlpArgs } from '../lib/args.ts';
import { isTimed, parseLrc, SIDECAR_EXTENSIONS, SIDECAR_MAX_BYTES, type Sidecar } from '../lib/lyrics.ts';
import { applyOp, parseHistory, parseOp, type HistoryEntry } from '../lib/history.ts';
import { isVideo, mediaType } from '../lib/media.ts';
import { findLinks, NOTES_MAX_CHARS, type Notes } from '../lib/notes.ts';
import { isLink, isPublicLink, cleanLine, REQUEST_MAX } from '../lib/party.ts';
import { addToPlaylist, parsePlaylists, PLAYLISTS_MAX_CHARS, type Playlist, type Playlists } from '../lib/playlists.ts';
import { cacheKey, createConverter } from './convert.ts';
import {
  ARTWORK_MAX_BYTES,
  EDIT_PREFIX,
  parseTagChanges,
  readArtwork,
  readDuration,
  readHasVideo,
  readInfo,
  TagError,
  writeArtwork,
  writeTags,
} from './tags.ts';
import { DEFAULT_SOURCES, lookup, parseLookup, type LookupSources } from './lookup.ts';
import { lookupLyrics, parseLyricsLookup } from './lyricsLookup.ts';
import { lookupLink } from './linkinfo.ts';
import { readBytes, readJson } from './json.ts';
import { createParty } from './party.ts';
import { yieldToStream } from './priority.ts';
import { createSchedule, MAX_AHEAD_MS } from './schedule.ts';
import { createListenServer, createStation } from './stream.ts';
import { createThumbs } from './thumbs.ts';
import { parseRunRequest, type RunRequest } from './validate.ts';

/** Lyrics make a tag save much larger than the other tags: 20,000 characters, each up to six bytes once JSON-escaped. */
const TAG_BODY_LIMIT = 160 * 1024;
/** A .lrc file of up to SIDECAR_MAX_BYTES, with its line breaks escaped. */
const LRC_BODY_LIMIT = SIDECAR_MAX_BYTES * 2 + 1024;

export interface ServerConfig {
  port: number;
  host: string;
  downloadDir: string;
  staticDir: string;
  ytDlpBin: string;
  /** Arguments placed before yt-dlp's own (used by tests to run a script through `node`). */
  ytDlpPrefix: string[];
  /** Used to read and rewrite tags and cover art. */
  ffmpegBin: string;
  ffprobeBin: string;
  /** Where tag lookups are sent (tests point these at a local fake). */
  lookupSources: LookupSources;
  /** Tests only: let link pictures come from this machine, which is otherwise refused. */
  allowPrivatePictures?: boolean;
  /** Shown in the UI: where downloadDir lives on the user's machine. */
  hostDownloadHint: string;
  maxRunning: number;
  /** Pause before running yt-dlp again after YouTube's bot check. */
  retryDelayMs: number;
  /** Hostnames the browser may use to reach this server (DNS-rebinding / cross-site protection). */
  allowedHosts: string[];
  /** If non-empty, the API requires signing in with this token. */
  authToken: string;
  /** Path of a mounted Netscape cookies file; used only when the request asks for it. */
  cookiesFile: string;
  /** Where job history is kept across restarts; empty disables persistence. */
  dataDir: string;
  /** Mounted folder for "Back up now"; empty disables it. */
  backupDir: string;
  /** Shown in the UI: where backupDir lives on the user's machine. */
  hostBackupHint: string;
  /** Icecast server for the live stream; empty (or no password) disables streaming. */
  icecastUrl: string;
  icecastPassword: string;
  /** Listener-only port, and the address it has for people elsewhere (empty: this computer). */
  streamPort: number;
  streamPublicUrl: string;
}

export const configFromEnv = (env: NodeJS.ProcessEnv): ServerConfig => ({
  port: Number(env.PORT ?? 8080),
  host: env.HOST ?? '0.0.0.0',
  downloadDir: resolve(env.DOWNLOAD_DIR ?? './downloads'),
  staticDir: resolve(env.STATIC_DIR ?? './dist'),
  ytDlpBin: env.YTDLP_BIN ?? 'yt-dlp',
  ytDlpPrefix: [],
  ffmpegBin: env.FFMPEG_BIN ?? 'ffmpeg',
  ffprobeBin: env.FFPROBE_BIN ?? 'ffprobe',
  lookupSources: DEFAULT_SOURCES,
  hostDownloadHint: env.HOST_DOWNLOAD_HINT ?? '',
  maxRunning: Number(env.MAX_RUNNING_JOBS ?? 2),
  retryDelayMs: 3000,
  allowedHosts: (env.ALLOWED_HOSTS ?? 'localhost,127.0.0.1,[::1]').split(',').map((h) => h.trim()),
  authToken: env.AUTH_TOKEN ?? '',
  cookiesFile: env.COOKIES_FILE ?? '',
  dataDir: env.DATA_DIR ?? '',
  backupDir: env.BACKUP_DIR ?? '',
  hostBackupHint: env.HOST_BACKUP_HINT ?? '',
  icecastUrl: env.STREAM_ICECAST_URL ?? '',
  icecastPassword: env.STREAM_SOURCE_PASSWORD ?? '',
  streamPort: Number(env.STREAM_PORT ?? 8002),
  streamPublicUrl: (env.STREAM_PUBLIC_URL ?? '').replace(/\/+$/, ''),
});

const MAX_LOG_LINES = 5000;
const SAVED_LOG_LINES = 300;
const MAX_JOBS_KEPT = 50;
const KILL_GRACE_MS = 5000;
const COOKIE_NAME = 'dlc_session';

// YouTube's bot check is intermittent: the same link often works on another try. Retries also ask one
// more player client (web_safari), which gets through noticeably more often than yt-dlp's defaults.
const BOT_CHECK = /confirm you.{1,3}re not a bot/i;
const MAX_ATTEMPTS = 3;
/** A link that has failed this many tries in a row is written into the notes, to try again later. */
const FAILS_BEFORE_NOTE = 3;
const RETRY_ARGS = ['--extractor-args', 'youtube:player_client=default,web_safari'];

type Status = 'running' | 'done' | 'failed' | 'cancelled';
interface Job {
  id: string;
  url: string;
  status: Status;
  startedAt: number;
  exitCode: number | null;
  lines: string[];
  /** Media files this run produced, relative to the download folder, in the order they were finished. */
  files: string[];
  child?: ChildProcess;
  cancelRequested?: boolean;
  /** How many times yt-dlp has been started for this job. */
  tries?: number;
  /** Set while waiting to run yt-dlp again. */
  retry?: NodeJS.Timeout;
  /** Private copy of cookies.txt for this run: yt-dlp rewrites the file it is given, and the mounted one is read-only. */
  cookiesCopy?: string;
  listeners: Set<ServerResponse>;
  /** Called once when the run is over, whatever the outcome. */
  onEnd?: (job: Job) => void;
}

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

const send = (res: ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};

const hostnameOf = (hostHeader: string | undefined) => (hostHeader ?? '').replace(/:\d+$/, '').toLowerCase();

const digest = (s: string) => createHash('sha256').update(s).digest();

interface FileInfo {
  path: string;
  size: number;
  modified: number;
}

const isStatus = (v: unknown): v is Status => v === 'running' || v === 'done' || v === 'failed' || v === 'cancelled';

export interface App {
  server: Server;
  /** Serves the live stream and nothing else; only when streaming is configured. */
  listener?: Server;
  jobs: Map<string, Job>;
  /** Stop all jobs (process groups) and close the server. */
  close: () => Promise<void>;
}

export const createApp = (cfg: ServerConfig): App => {
  const jobs = new Map<string, Job>();
  const failedLogins: number[] = [];

  // ---- persistence ----
  const jobsFile = cfg.dataDir ? join(cfg.dataDir, 'jobs.json') : '';
  const persist = () => {
    if (!jobsFile) return;
    try {
      mkdirSync(cfg.dataDir, { recursive: true });
      const data = [...jobs.values()].map((j) => ({
        id: j.id,
        url: j.url,
        status: j.status,
        startedAt: j.startedAt,
        exitCode: j.exitCode,
        lines: j.lines.slice(-SAVED_LOG_LINES),
        files: j.files,
        tries: j.tries,
      }));
      writeFileSync(`${jobsFile}.tmp`, JSON.stringify(data));
      renameSync(`${jobsFile}.tmp`, jobsFile);
    } catch (e) {
      console.error('Could not save job history:', (e as Error).message);
    }
  };
  if (jobsFile && existsSync(jobsFile)) {
    try {
      const raw: unknown = JSON.parse(readFileSync(jobsFile, 'utf8'));
      for (const r of Array.isArray(raw) ? raw.slice(-MAX_JOBS_KEPT) : []) {
        if (typeof r?.id !== 'string' || typeof r.url !== 'string' || !isStatus(r.status) || !/^[0-9a-f-]{36}$/.test(r.id)) continue;
        const interrupted = r.status === 'running';
        const lines: string[] = Array.isArray(r.lines) ? r.lines.filter((l: unknown) => typeof l === 'string') : [];
        if (interrupted) lines.push('(interrupted: the server restarted while this was running)');
        jobs.set(r.id, {
          id: r.id,
          url: r.url,
          status: interrupted ? 'failed' : r.status,
          startedAt: Number(r.startedAt) || 0,
          exitCode: typeof r.exitCode === 'number' ? r.exitCode : null,
          lines,
          files: Array.isArray(r.files) ? r.files.filter((f: unknown) => typeof f === 'string') : [],
          tries: Number(r.tries) || undefined,
          listeners: new Set(),
        });
      }
    } catch {
      // Unreadable history: start empty.
    }
  }

  // ---- notes ----
  const notesFile = cfg.dataDir ? join(cfg.dataDir, 'notes.json') : '';
  /** Throws if the file exists but cannot be read, so that it is never overwritten with an empty notepad. */
  const readNotes = (): Notes => {
    if (!existsSync(notesFile)) return { text: '', rev: 0 };
    const raw = JSON.parse(readFileSync(notesFile, 'utf8')) as Partial<Notes> | null;
    if (typeof raw?.text !== 'string' || typeof raw.rev !== 'number') throw new Error('notes.json is not valid');
    return { text: raw.text, rev: raw.rev };
  };

  /** Append a link that keeps failing to the notes, unless it is already there. Returns whether it was added. */
  const noteFailedLink = (url: string, tries: number): boolean => {
    if (!notesFile) return false;
    try {
      const { text, rev } = readNotes();
      if (findLinks(text).includes(url) || text.split(/\s+/).includes(url)) return false;
      const line = `${url} (failed ${tries} times, ${new Date().toISOString().slice(0, 10)})`;
      const next: Notes = { text: `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`, rev: rev + 1 };
      if (next.text.length > NOTES_MAX_CHARS) return false;
      writeNotes(next);
      return true;
    } catch (e) {
      console.error('Could not add a failed link to the notes:', (e as Error).message);
      return false;
    }
  };

  const writeNotes = (next: Notes) => {
    mkdirSync(cfg.dataDir, { recursive: true });
    writeFileSync(`${notesFile}.tmp`, JSON.stringify(next));
    renameSync(`${notesFile}.tmp`, notesFile);
  };

  const handleNotes = async (req: IncomingMessage, res: ServerResponse) => {
    if (!notesFile) return send(res, 404, { error: 'No data folder to keep notes in' });
    if (req.method === 'GET') return send(res, 200, readNotes());
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: Partial<Notes> | null;
    try {
      // Room for the longest notepad with every character escaped.
      body = (await readJson(req, NOTES_MAX_CHARS * 6 + 1024)) as Partial<Notes> | null;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (typeof body?.text !== 'string' || body.text.length > NOTES_MAX_CHARS) return send(res, 400, { error: 'Invalid notes' });
    // No await between reading and writing: two saves cannot interleave.
    const current = readNotes();
    if (body.rev !== current.rev) return send(res, 409, { error: 'The notes were changed somewhere else' });
    const next: Notes = { text: body.text, rev: current.rev + 1 };
    writeNotes(next);
    return send(res, 200, { rev: next.rev });
  };

  // ---- playlists ----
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
    const playlist = playlistsFile ? readPlaylists().playlists.find((p) => p.id === id) : undefined;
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
        const current = readPlaylists();
        const next = addToPlaylist(playlistId, file)(current.playlists);
        if (typeof next === 'string') return party?.setRequest(id, 'failed');
        writePlaylists(next, current.rev + 1);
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
        if (!playlistsFile || !readPlaylists().playlists.some((p) => p.id === body?.playlistId))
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

  // ---- jobs ----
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

  const emit = (job: Job, event: string, data: unknown) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const l of job.listeners) l.write(msg);
  };

  const addLine = (job: Job, line: string) => {
    if (!line) return;
    job.lines.push(line);
    if (job.lines.length > MAX_LOG_LINES) job.lines.shift();
    emit(job, 'line', line);
  };

  /** yt-dlp appends each finished file's path here (--print-to-file). */
  const producedList = (id: string) => join(tmpdir(), `dlc-files-${id}`);
  const collectFiles = (job: Job) => {
    try {
      const paths = readFileSync(producedList(job.id), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => relative(cfg.downloadDir, resolve(cfg.downloadDir, line)).split(sep).join('/'))
        .filter((path) => !path.startsWith('../') && mediaType(path));
      job.files = [...new Set(paths)];
      rmSync(producedList(job.id), { force: true });
    } catch {
      // Nothing was finished.
    }
  };

  /** Failed tries for this link since it last downloaded, across this job and earlier ones. Cancelled runs do not count. */
  const failedTries = (url: string) => {
    let total = 0;
    for (const j of [...jobs.values()].reverse()) {
      if (j.url !== url) continue;
      if (j.status === 'done') break;
      if (j.status === 'failed') total += j.tries ?? 1;
    }
    return total;
  };

  const finish = (job: Job, status: Status, code: number | null) => {
    if (job.status !== 'running') return;
    job.status = status;
    job.exitCode = code;
    job.child = undefined;
    if (job.cookiesCopy) rmSync(job.cookiesCopy, { force: true });
    job.cookiesCopy = undefined;
    collectFiles(job);
    if (status === 'failed') {
      const tries = failedTries(job.url);
      if (tries >= FAILS_BEFORE_NOTE && noteFailedLink(job.url, tries))
        addLine(job, `(Failed ${tries} times. The link is saved in Notes to try again later.)`);
    }
    emit(job, 'end', { status, exitCode: code, files: job.files });
    for (const l of job.listeners) l.end();
    job.listeners.clear();
    const finished = [...jobs.values()].filter((j) => j.status !== 'running');
    for (const j of finished.slice(0, Math.max(0, finished.length - MAX_JOBS_KEPT))) jobs.delete(j.id);
    persist();
    job.onEnd?.(job);
  };

  /** Signal yt-dlp and everything it started (ffmpeg, the PyInstaller child): they share a process group. */
  const killGroup = (child: ChildProcess, signal: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch {
      // Already gone.
    }
  };

  const cancel = (job: Job) => {
    if (job.retry) {
      clearTimeout(job.retry);
      job.retry = undefined;
      finish(job, 'cancelled', null);
      return;
    }
    const child = job.child;
    if (!child) return;
    job.cancelRequested = true;
    killGroup(child, 'SIGTERM');
    setTimeout(() => {
      if (job.child === child) killGroup(child, 'SIGKILL');
    }, KILL_GRACE_MS).unref();
  };

  const busy = () => [...jobs.values()].filter((j) => j.status === 'running').length >= cfg.maxRunning;
  const startJob = (body: unknown): Job => launch(parseRunRequest(body)); // throws on invalid input

  const launch = ({ useCookiesFile, ...opts }: RunRequest, onEnd?: Job['onEnd']): Job => {
    if (useCookiesFile && !(cfg.cookiesFile && existsSync(cfg.cookiesFile))) throw new Error('No cookies file is mounted in the container');
    const id = randomUUID();
    let cookiesCopy: string | undefined;
    if (useCookiesFile) {
      cookiesCopy = join(tmpdir(), `dlc-cookies-${id}.txt`);
      copyFileSync(cfg.cookiesFile, cookiesCopy);
      chmodSync(cookiesCopy, 0o600);
    }
    const report = ['--print-to-file', 'after_move:filepath', producedList(id)];
    const argv = [
      ...cfg.ytDlpPrefix,
      '--newline',
      '--color',
      'never',
      ...report,
      ...argValues(
        buildYtDlpArgs({
          ...opts,
          cookiesFile: cookiesCopy,
          ffmpegPath: undefined,
          outputPath: cfg.downloadDir,
          separator: '/',
        }),
      ),
    ];
    const job: Job = {
      id,
      url: opts.url,
      status: 'running',
      startedAt: Date.now(),
      exitCode: null,
      lines: [],
      files: [],
      listeners: new Set(),
      cookiesCopy,
      onEnd,
    };
    jobs.set(job.id, job);
    const run = (attempt: number) => {
      job.retry = undefined;
      job.tries = attempt;
      const end = argv.lastIndexOf('--'); // options must come before the URL separator
      const args = attempt === 1 ? argv : [...argv.slice(0, end), ...RETRY_ARGS, ...argv.slice(end)];
      addLine(
        job,
        `$ ${cfg.ytDlpBin} ${args
          .slice(cfg.ytDlpPrefix.length)
          .filter((a) => !report.includes(a))
          .join(' ')}`,
      );
      const child = spawn(cfg.ytDlpBin, args, {
        cwd: cfg.downloadDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        detached: process.platform !== 'win32', // own process group, so cancel can stop ffmpeg too
      });
      job.child = yieldToStream(child);
      let blocked = false;
      const read = (line: string) => {
        blocked ||= BOT_CHECK.test(line);
        addLine(job, line);
      };
      for (const stream of [child.stdout, child.stderr]) {
        let tail = '';
        stream.setEncoding('utf8');
        stream.on('data', (chunk: string) => {
          const parts = (tail + chunk).split(/\r?\n|\r/);
          tail = parts.pop() ?? '';
          parts.forEach(read);
        });
        stream.on('end', () => read(tail));
      }
      child.on('error', (err) => {
        addLine(job, `Failed to start: ${err.message}`);
        finish(job, 'failed', null);
      });
      child.on('close', (code, signal) => {
        if (signal || job.cancelRequested) return finish(job, 'cancelled', null);
        if (code === 0) return finish(job, 'done', code);
        if (blocked && job.status === 'running') {
          if (attempt < MAX_ATTEMPTS) {
            job.child = undefined;
            addLine(job, `(YouTube's bot check blocked this try; retrying, ${attempt + 1} of ${MAX_ATTEMPTS})`);
            job.retry = setTimeout(() => run(attempt + 1), cfg.retryDelayMs);
            return;
          }
          addLine(job, `(Still blocked after ${MAX_ATTEMPTS} tries. Try again later, or add a cookies.txt: see the README.)`);
        }
        finish(job, 'failed', code);
      });
    };
    run(1);
    return job;
  };

  /** Why a run failed: yt-dlp's last error, or else the last thing the log says. */
  const failureOf = (j: Job) => ([...j.lines].reverse().find((l) => l.startsWith('ERROR:')) ?? j.lines.at(-1))?.slice(0, 300);
  const summary = (j: Job) => ({
    id: j.id,
    url: j.url,
    status: j.status,
    startedAt: j.startedAt,
    exitCode: j.exitCode,
    ...(j.status === 'failed' ? { error: failureOf(j) } : {}),
  });

  // ---- files ----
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

  // ---- tags and cover art ----
  const tools = { ffmpeg: cfg.ffmpegBin, ffprobe: cfg.ffprobeBin };
  const editing = new Set<string>();

  // ---- play anyway: convert what the browser cannot play ----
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
      if (playlistsFile && existsSync(playlistsFile)) {
        const current = readPlaylists();
        const next = current.playlists.map((p) => ({ ...p, items: p.items.filter((item) => item !== rel) }));
        removedFrom = next.filter((p, i) => p.items.length !== current.playlists[i].items.length).length;
        if (removedFrom) writePlaylists(next, current.rev + 1);
      }
    } catch (e) {
      console.error('Delete: playlists not updated:', (e as Error).message);
    }
    return send(res, 200, { moved: `${TRASH}/${basename(dest)}`, removedFromPlaylists: removedFrom });
  };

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

  // ---- lyrics beside the file ----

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

  // ---- tag lookup ----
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

  // ---- saved history and link check ----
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

  // ---- backup ----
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

    if (path === '/api/notes' && (method === 'GET' || method === 'POST')) return await handleNotes(req, res);
    if (path === '/api/playlists' && (method === 'GET' || method === 'POST')) return await handlePlaylists(req, res);
    if (path === '/api/stream' && (method === 'GET' || method === 'POST')) return await handleStream(req, res);
    if (path === '/api/party' && (method === 'GET' || method === 'POST')) return await handleParty(req, res);
    if (path === '/api/backup' && method === 'POST') return await handleBackup(req, res);
    if (path === '/api/lyrics-lookup' && method === 'POST') return await handleLyricsLookup(req, res);
    if (path === '/api/lyrics' && method === 'POST') {
      return await handleSaveLrc(req, res, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    if (path === '/api/lyrics' && method === 'GET') {
      return await handleSidecar(res, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    if (path === '/api/lookup' && method === 'POST') return await handleLookup(req, res);
    if (path === '/api/history' && (method === 'GET' || method === 'POST')) return await handleHistory(req, res);
    if (path === '/api/thumb' && method === 'GET') return handleThumb(res, new URL(req.url ?? '', 'http://x').searchParams.get('id') ?? '');
    if (path === '/api/linkinfo' && method === 'POST') return await handleLinkInfo(req, res);
    if (path === '/api/jobs' && method === 'GET') return send(res, 200, [...jobs.values()].map(summary).reverse());
    if (path === '/api/jobs' && method === 'POST') {
      if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
        return send(res, 415, { error: 'Content-Type must be application/json' });
      if (busy()) return send(res, 429, { error: 'Too many running jobs' });
      let body: unknown;
      try {
        body = await readJson(req);
      } catch (e) {
        return send(res, 400, { error: (e as Error).message });
      }
      try {
        return send(res, 201, summary(startJob(body)));
      } catch (e) {
        return send(res, 400, { error: (e as Error).message });
      }
    }
    if (path === '/api/files' && method === 'GET') return send(res, 200, await listFiles());
    if (path === '/api/file' && method === 'GET') {
      const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
      return await sendFile(res, rel);
    }
    if (path === '/api/file' && method === 'DELETE') {
      const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
      return await handleDeleteFile(res, rel);
    }
    if (path === '/api/media' && (method === 'GET' || method === 'HEAD')) {
      const query = new URL(req.url ?? '', 'http://x').searchParams;
      return await sendMedia(req, res, query.get('path') ?? '', query.get('as') === 'mp4');
    }
    if (path === '/api/convert' && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
      return await handleConvert(req, res);
    }
    if (
      (path === '/api/tags' && (method === 'GET' || method === 'POST')) ||
      (path === '/api/artwork' && (method === 'GET' || method === 'POST'))
    ) {
      return await handleTags(req, res, path, new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '');
    }
    const m = path.match(/^\/api\/jobs\/([0-9a-f-]{36})(\/events)?$/);
    const job = m ? jobs.get(m[1]) : undefined;
    if (m && !job) return send(res, 404, { error: 'Unknown job' });
    if (job && m![2] && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      for (const l of job.lines) res.write(`event: line\ndata: ${JSON.stringify(l)}\n\n`);
      if (job.status !== 'running') {
        res.write(`event: end\ndata: ${JSON.stringify({ status: job.status, exitCode: job.exitCode, files: job.files })}\n\n`);
        return res.end();
      }
      job.listeners.add(res);
      req.on('close', () => job.listeners.delete(res));
      return;
    }
    if (job && !m![2] && method === 'GET') return send(res, 200, { ...summary(job), lines: job.lines, files: job.files });
    if (job && !m![2] && method === 'DELETE') {
      cancel(job);
      return send(res, 202, summary(job));
    }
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
      for (const j of jobs.values()) {
        clearTimeout(j.retry);
        if (j.child) killGroup(j.child, 'SIGTERM');
      }
      station?.suspend();
      converter.close();
      party?.close();
      schedule?.close();
      listener?.closeAllConnections();
      listener?.close();
      server.closeAllConnections();
      server.close(() => ok());
    });

  station?.resume(); // last: it looks up files at once, with what is set up above
  return { server, listener, jobs, close };
};
