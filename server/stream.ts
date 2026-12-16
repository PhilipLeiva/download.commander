// Live stream of a playlist. One long-running ffmpeg encodes to the Icecast server; a short-lived ffmpeg per file
// decodes into it, so listeners stay connected from one track to the next. Listeners reach the stream only through
// `createListenServer`: a separate port that serves one secret address and nothing of the app or of Icecast.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { basename, dirname, extname } from 'node:path';
import type { Tags } from '../lib/tags.ts';
import { LISTENER_PAGE, LISTENER_PAGE_CSP } from './listener-page.ts';
import type { Party } from './party.ts';

const MOUNT = '/live.mp3';
export const LISTENERS_MAX = 25;
/** Raw audio between the two ffmpegs: 16-bit stereo, so 4 bytes per sample frame. */
const PCM = ['-f', 's16le', '-ar', '44100', '-ac', '2'];
const FRAME = 4;
/** One loudness for every file, so a quiet download is not followed by a loud one. */
const LEVEL = ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11'];

export interface StationOptions {
  ffmpeg: string;
  /** Base address of the Icecast server, e.g. http://icecast:8000. */
  icecastUrl: string;
  password: string;
  /** Where the secret part of the listen address is kept; empty keeps it in memory. */
  tokenFile: string;
  /** Full path of a playlist item, or undefined if it is gone or outside the downloads folder. */
  resolve: (item: string) => Promise<string | undefined>;
  /** Tags of a resolved file (artist, album, date, lyrics). */
  tags?: (file: string) => Promise<Tags | undefined>;
  duration?: (file: string) => Promise<number | undefined>;
  /** The cover picture inside a resolved file, if it has one. */
  artwork?: (file: string) => Promise<{ type: string; data: Buffer } | undefined>;
  /** Chat, nicknames and requests of the listeners; without it the page only plays. */
  party?: Party;
  /** When the stream is planned to start (ms since epoch), if it is. */
  startsAt?: () => number | undefined;
}

/** A track as listed to people: what it is called, not which file it is. */
export interface Song {
  title: string;
  artist: string;
}

const RECENT_KEPT = 10;
const NEXT_SHOWN = 3;

const songOf = (item: string, tags: Tags | undefined): Song => ({
  title: tags?.title?.trim() || basename(item, extname(item)),
  artist: tags?.artist?.trim() ?? '',
});

export interface StationStatus {
  live: boolean;
  name: string;
  title: string;
  /** The saved playlist being played. */
  playlistId: string;
  index: number;
  count: number;
  /** What plays after the file on now. */
  next: Song[];
  listeners: number;
  /** Path of the audio itself on the listener port (for players such as VLC). */
  path: string;
  /** Path of the listener page: the address to share, which plays in the browser. */
  pagePath: string;
  error: string;
}

interface Show {
  name: string;
  playlistId: string;
  items: string[];
  /** How many of the next items were put there by `playNext`. */
  queued: number;
  index: number;
  title: string;
  encoder: ChildProcess;
  decoder?: ChildProcess;
  /** Cover picture of the file on now. */
  art?: { type: string; data: Buffer };
  /** When the file on now began (ms since epoch) and its length in seconds, if known. */
  startedAt: number;
  length?: number;
  tags: Tags;
  /** Counts the files played, so a page can tell two tracks with the same title apart. */
  seq: number;
  /** Files in a row that produced no sound. */
  failed: number;
  /** The file on now has produced sound. */
  heard: boolean;
  next: Song[];
  /** Counts the look-ups for `next`, so that only the latest one is used. */
  look: number;
  /** Names already looked up for `next`; undefined for a file that is gone. */
  songs: Map<string, Song | undefined>;
}

const readToken = (file: string): string | undefined => {
  try {
    const token = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { token?: unknown }).token : undefined;
    return typeof token === 'string' && /^[\w-]{16,}$/.test(token) ? token : undefined;
  } catch {
    return undefined;
  }
};

export const createStation = (opts: StationOptions) => {
  let show: Show | undefined;
  let error = '';
  /** Newest first. Outlives a show, so the last song can still be looked up after it. */
  let recent: (Song & { endedAt: number })[] = [];
  let token = (opts.tokenFile && readToken(opts.tokenFile)) || '';
  const listeners = new Set<ServerResponse>();

  const newToken = () => {
    token = randomBytes(18).toString('base64url');
    for (const l of listeners) l.destroy(); // whoever had the old link is cut off
    opts.party?.reset();
    recent = [];
    if (!opts.tokenFile) return;
    try {
      mkdirSync(dirname(opts.tokenFile), { recursive: true });
      writeFileSync(`${opts.tokenFile}.tmp`, JSON.stringify({ token }));
      renameSync(`${opts.tokenFile}.tmp`, opts.tokenFile);
    } catch (e) {
      console.error('Could not save the stream link:', (e as Error).message);
    }
  };
  if (!token) newToken();

  const auth = `Basic ${Buffer.from(`source:${opts.password}`).toString('base64')}`;
  /** Shown by players as "now playing". Not essential, so failures are ignored. */
  const announce = (title: string) => {
    const url = new URL('/admin/metadata', opts.icecastUrl);
    url.search = new URLSearchParams({ mount: MOUNT, mode: 'updinfo', song: title, charset: 'UTF-8' }).toString();
    request(url, { headers: { Authorization: auth } }, (res) => res.resume())
      .on('error', () => undefined)
      .end();
  };

  /** The file on now is over: put it in the list of what was played. */
  const remember = (current: Show) => {
    if (!current.heard) return;
    current.heard = false;
    recent = [{ title: current.title, artist: current.tags.artist ?? '', endedAt: Date.now() }, ...recent].slice(0, RECENT_KEPT);
  };

  /** Look up what comes after the file on now. */
  const lookAhead = async (current: Show) => {
    const look = ++current.look;
    const { index, items, songs } = current;
    const ahead = items.slice(index + 1, index + 1 + NEXT_SHOWN);
    ahead.push(...items.slice(0, Math.min(index, NEXT_SHOWN - ahead.length)));
    for (const item of ahead) {
      if (songs.has(item)) continue;
      const file = await opts.resolve(item);
      songs.set(item, file ? songOf(item, await opts.tags?.(file).catch(() => undefined)) : undefined);
    }
    if (current.look !== look) return; // something was skipped or added meanwhile: a newer look is under way
    current.next = ahead.map((item) => songs.get(item)).filter((s) => s !== undefined);
  };

  const stop = (why = '') => {
    const ending = show;
    if (!ending) return;
    remember(ending);
    show = undefined;
    error = why;
    ending.decoder?.kill('SIGKILL');
    ending.encoder.kill('SIGKILL');
    for (const l of listeners) l.end();
    listeners.clear();
  };

  const play = async (current: Show): Promise<void> => {
    const item = current.items[current.index];
    const file = await opts.resolve(item);
    if (show !== current) return; // stopped or replaced while looking the file up
    if (!file) return next(current, false);
    // The title tag if the file has one, else the file name. Tags are read first (a quick probe, but not allowed to
    // hold the music up for long) so the announced title is right from the first second.
    const tags = await Promise.race([opts.tags?.(file).catch(() => undefined), new Promise<undefined>((ok) => setTimeout(ok, 3000))]);
    if (show !== current) return;
    const seq = ++current.seq;
    const still = () => show === current && current.seq === seq;
    current.tags = tags ?? {};
    current.title = songOf(item, tags).title;
    current.next = current.next.slice(1); // until the look-up is done
    void lookAhead(current).catch(() => undefined);
    current.art = undefined;
    current.length = undefined;
    current.startedAt = Date.now();
    announce(current.tags.artist ? `${current.tags.artist} - ${current.title}` : current.title);
    void opts
      .duration?.(file)
      .then((length) => {
        if (still()) current.length = length;
      })
      .catch(() => undefined);
    void opts
      .artwork?.(file)
      .then((art) => {
        if (still()) current.art = art;
      })
      .catch(() => undefined);
    const decoder = spawn(
      opts.ffmpeg,
      ['-v', 'error', '-nostdin', '-re', '-protocol_whitelist', 'file,pipe', '-i', file, '-vn', ...LEVEL, ...PCM, 'pipe:1'],
      { stdio: ['ignore', 'pipe', 'ignore'], shell: false },
    );
    current.decoder = decoder;
    const input = current.encoder.stdin!;
    let rest = Buffer.alloc(0);
    decoder.stdout!.on('data', (chunk: Buffer) => {
      // Only whole sample frames go on, so skipping mid-file cannot swap or shift the channels.
      const data = Buffer.concat([rest, chunk]);
      const whole = data.length - (data.length % FRAME);
      rest = data.subarray(whole);
      if (current.seq === seq) current.heard = true;
      if (whole && show === current && !input.write(data.subarray(0, whole))) {
        decoder.stdout!.pause();
        input.once('drain', () => decoder.stdout!.resume());
      }
    });
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      if (show !== current) return;
      const { heard } = current;
      remember(current);
      next(current, heard);
    };
    decoder.on('error', done);
    decoder.on('close', done);
  };

  const next = (current: Show, played: boolean): void => {
    current.failed = played ? 0 : current.failed + 1;
    if (current.failed >= current.items.length) return stop('None of the files in the playlist could be played');
    if (current.queued > 0) current.queued--;
    current.index = (current.index + 1) % current.items.length; // a station goes round until stopped
    void play(current);
  };

  const start = (name: string, items: string[], playlistId = '') => {
    stop();
    error = '';
    const target = new URL(MOUNT, opts.icecastUrl);
    const source = `icecast://source:${encodeURIComponent(opts.password)}@${target.host}${MOUNT}`;
    const encoder = spawn(
      opts.ffmpeg,
      [
        ...['-v', 'error', ...PCM, '-i', 'pipe:0'],
        ...['-c:a', 'libmp3lame', '-b:a', '128k', '-flush_packets', '1'],
        ...['-content_type', 'audio/mpeg', '-ice_name', name.replace(/[^\x20-\x7e]/g, '?'), '-f', 'mp3', source],
      ],
      { stdio: ['pipe', 'ignore', 'pipe'], shell: false },
    );
    const current: Show = {
      ...{ name, playlistId, items: [...items], index: 0, queued: 0, title: '', encoder },
      ...{ failed: 0, startedAt: Date.now(), tags: {}, seq: 0, heard: false, next: [], look: 0, songs: new Map() },
    };
    show = current;
    let log = '';
    encoder.stderr!.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-2000)));
    encoder.stdin!.on('error', () => undefined); // reported by 'close'
    const lost = () => {
      if (show !== current) return;
      console.error('Stream encoder:', log.replaceAll(encodeURIComponent(opts.password), '***'));
      stop('Lost the connection to the streaming server');
    };
    encoder.on('error', lost);
    encoder.on('close', lost);
    void play(current);
  };

  return {
    start,
    stop: () => stop(),
    skip: () => show?.decoder?.kill('SIGKILL'),
    newLink: newToken,
    /** Tell the host why something that happened by itself did not work. */
    report: (problem: string) => {
      error = problem;
    },
    /** Play a file after the one on now (and after others added this way), if this playlist is on. */
    playNext: (playlistId: string, item: string) => {
      if (show?.playlistId !== playlistId) return;
      show.queued++;
      show.items.splice(show.index + show.queued, 0, item);
      void lookAhead(show).catch(() => undefined);
    },
    status: (): StationStatus => ({
      live: Boolean(show),
      name: show?.name ?? '',
      title: show?.title ?? '',
      playlistId: show?.playlistId ?? '',
      index: show?.index ?? 0,
      count: show?.items.length ?? 0,
      next: show?.next ?? [],
      listeners: listeners.size,
      path: `/listen/${token}.mp3`,
      pagePath: `/listen/${token}`,
      error,
    }),
    /** For the listener port. */
    listen: (req: IncomingMessage, res: ServerResponse) => {
      // Never cached: a CDN keeps ".mp3" addresses by default, and would go on saying "off" after the stream starts.
      const refuse = (code: number, text: string) =>
        res.writeHead(code, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(text);
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      const noindex = {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex',
      };
      if (opts.party && req.method === 'POST' && path === `/listen/${token}.say`) return void opts.party.say(req, res, noindex);
      if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(404, 'Not found');
      if (opts.party && req.method === 'GET' && path === `/listen/${token}.events`) return opts.party.events(req, res, noindex);
      if (path === `/listen/${token}`) {
        const head = { ...noindex, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LISTENER_PAGE_CSP };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : LISTENER_PAGE);
      }
      if (path === `/listen/${token}.json`) {
        const startsAt = opts.startsAt?.();
        const body = JSON.stringify({
          live: Boolean(show),
          name: show?.name ?? '',
          title: show?.title ?? '',
          art: Boolean(show?.art),
          track: show?.seq ?? 0,
          elapsed: show ? (Date.now() - show.startedAt) / 1000 : 0,
          length: show?.length ?? 0,
          artist: show?.tags.artist ?? '',
          album: show?.tags.album ?? '',
          date: show?.tags.date ?? '',
          lyrics: Boolean(show?.tags.lyrics),
          listeners: listeners.size,
          // Seconds, not times of day: the clock of the listener's device may be wrong.
          startsIn: startsAt && !show ? Math.max(0, (startsAt - Date.now()) / 1000) : null,
          recent: recent.map(({ title, artist, endedAt }) => ({ title, artist, ago: (Date.now() - endedAt) / 1000 })),
          next: opts.party?.settings().upNext === false ? [] : (show?.next ?? []),
        });
        return res.writeHead(200, { ...noindex, 'Content-Type': 'application/json' }).end(req.method === 'HEAD' ? undefined : body);
      }
      if (path === `/listen/${token}.lyrics`) {
        const lyrics = show?.tags.lyrics;
        if (!lyrics) return refuse(404, 'No lyrics');
        const head = { ...noindex, 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': 'sandbox' };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : lyrics);
      }
      if (path === `/listen/${token}.art`) {
        const art = show?.art;
        if (!art) return refuse(404, 'No cover art');
        const head = { ...noindex, 'Content-Type': art.type, 'Content-Length': art.data.length, 'Content-Security-Policy': 'sandbox' };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : art.data);
      }
      if (path !== `/listen/${token}.mp3`) return refuse(404, 'Not found');
      if (!show) return refuse(503, 'The stream is off');
      const headers = { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (req.method === 'HEAD') return res.writeHead(200, headers).end();
      if (listeners.size >= LISTENERS_MAX) return refuse(503, 'The stream is full');
      listeners.add(res);
      const icy = req.headers['icy-metadata'];
      const upstream = request(new URL(MOUNT, opts.icecastUrl), { headers: icy ? { 'Icy-MetaData': icy } : {} }, (from) => {
        if (from.statusCode !== 200) {
          from.resume();
          return refuse(503, 'The stream is starting. Try again.');
        }
        const extra = Object.fromEntries(Object.entries(from.headers).filter(([k]) => k.startsWith('icy-')));
        res.writeHead(200, { ...extra, ...headers });
        from.pipe(res);
      });
      upstream.on('error', () => (res.headersSent ? res.destroy() : refuse(503, 'The stream is unavailable')));
      res.on('close', () => {
        listeners.delete(res);
        upstream.destroy();
      });
      upstream.end();
    },
  };
};

export type Station = ReturnType<typeof createStation>;

export const createListenServer = (station: Station): Server => createServer((req, res) => station.listen(req, res));
