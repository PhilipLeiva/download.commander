// Live stream of a playlist. One long-running ffmpeg encodes every quality level to the Icecast server; a short-lived ffmpeg per file
// decodes into it, so listeners stay connected from one track to the next. Listeners reach the stream only through
// `createListenServer`: a separate port that serves one secret address and nothing of the app or of Icecast.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, request, type ClientRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { basename, dirname, extname } from 'node:path';
import type { StreamHealth } from '../lib/runner.ts';
import type { Tags } from '../lib/tags.ts';
import { ICON_PNG, ICON_SVG } from './icon.ts';
import { HEAD_START_SECONDS, LEVELS, PROBE_BYTES, SOURCES, type Level } from './levels.ts';
import { LISTENER_PAGE, LISTENER_PAGE_CSP } from './listener-page.ts';
import { firstFrame, JOIN_BYTES, SEAM } from './mp3.ts';
import { createShowFile, type SavedShow } from './onair.ts';
import { createPacer, type Pacer } from './pace.ts';
import type { Party } from './party.ts';

/** All levels together. */
export const LISTENERS_MAX = 25;
/** Random, so nothing on the way can shrink it. */
const PROBE = randomBytes(PROBE_BYTES);
/** Changes when the app is restarted, so a page knows that its connections from before are dead. */
const RUN = randomBytes(4).toString('hex');
/** Raw audio between the two ffmpegs: 16-bit stereo, so 4 bytes per sample frame. */
const PCM = ['-f', 's16le', '-ar', '44100', '-ac', '2'];
const FRAME = 4;
const BYTES_PER_SECOND = 44100 * FRAME;
/** One loudness for every file, so a quiet download is not followed by a loud one. */
const LEVEL = ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11'];

// What keeps the stream going when something behind it does not. Times in ms.
/** How often the show is looked after. */
const BEAT = 250;
/** With less than this many seconds sent ahead and no music to send, silence is sent. Icecast drops a source after 10 s without data. */
const LOW_SECONDS = 2;
/** A file that gives no sound for this long is given up; so is an encoder that takes none. */
const STUCK = 15_000;
/** Tries in a row to get the encoder going again, waiting 0.5, 1, 2, 4, 8, 10, 10 ... s: a minute and a half in all. */
const RESTARTS_MAX = 12;
/** An encoder that ran for this long was all right: the count starts again. */
const STEADY = 30_000;
/** How long a listener's connection is kept open while the encoder or Icecast comes back. */
const HOLD = 10_000;
/** A listener who takes no data for this long is gone (a phone out of reach says no goodbye). */
const GONE = 60_000;
/** Longer than a proxy in front (cloudflared: 90 s) keeps an idle connection, so that it never uses one we just closed. */
const KEEP_ALIVE = 95_000;
/** With less than this many seconds sent ahead, the host is told. A corrected clock alone can take 2 or 3 of the 8. */
const WARN_SECONDS = 4;
const PROBLEMS_KEPT = 5;
/** The same problem again within this time is one problem that lasts. */
const SAME_PROBLEM = 30_000;
/** How often the place in the show is saved. After a crash, up to this much is heard twice. */
const SAVE_EVERY = 5000;
/** A show that went on after a restart and ran for this long is all right. */
const SETTLED = 60_000;
const TRYING_AGAIN = 'Lost the connection to the streaming server. Trying again...';

/** The answer, or undefined if it fails or takes too long: a disk that hangs must not stop the music. */
const within = <T>(ms: number, answer: Promise<T> | undefined): Promise<T | undefined> =>
  Promise.race([answer?.catch(() => undefined), new Promise<undefined>((ok) => setTimeout(ok, ms))]);

export interface StationOptions {
  ffmpeg: string;
  /** Base address of the Icecast server, e.g. http://icecast:8000. */
  icecastUrl: string;
  password: string;
  /** Where the secret part of the listen address is kept; empty keeps it in memory. */
  tokenFile: string;
  /** Where the show on air is kept, to go on with it after a restart; empty or missing: a restart ends it. */
  showFile?: string;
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
  health: StreamHealth | null;
  /** Path of the audio itself, at the best level, on the listener port (for players such as VLC). */
  path: string;
  /** Path of the listener page: the address to share, which plays in the browser. */
  pagePath: string;
  error: string;
}

/** A file being sent. Listeners hear it some seconds later, so what they are told about it comes from `onAir`. */
interface Track {
  title: string;
  tags: Tags;
  /** Cover picture. */
  art?: { type: string; data: Buffer };
  /** When listeners hear it begin (ms since epoch) and its length in seconds, if known. */
  startedAt: number;
  length?: number;
  /** Counts the files played, so a page can tell two tracks with the same title apart. */
  seq: number;
}

interface Show {
  name: string;
  playlistId: string;
  items: string[];
  /** How many of the next items were put there by `playNext`. */
  queued: number;
  index: number;
  encoder?: ChildProcess;
  /** When the encoder was started (`performance.now()`). */
  since: number;
  /** Times the encoder was lost in a row. */
  lost: number;
  /** When it was lost, while there is none (ms since epoch), and how many seconds had been sent ahead. */
  lostAt: number;
  lostAhead: number;
  pacer: Pacer;
  beat?: ReturnType<typeof setInterval>;
  /** Since when there is no music to send (`performance.now()`); 0 if there is. */
  hungry: number;
  /** Since when the encoder takes no more; 0 if it does. */
  blocked: number;
  /** Goes on with the file on now once the encoder takes data again. */
  resume?: () => void;
  decoder?: ChildProcess;
  /** The one being heard, then those already being sent; the last is the file on now. */
  tracks: Track[];
  seq: number;
  /** Files in a row that produced no sound. */
  failed: number;
  /** The file on now has produced sound. */
  heard: boolean;
  /** Any file has. */
  sounded: boolean;
  /** The file on now was ended on purpose: no sound from it is not a fault of the file. */
  cut: boolean;
  /** Where to begin in the next file, in seconds: after a restart, the place where it was. */
  from: number;
  /** When the show began or went on (`performance.now()`), and the tries so far (see `SavedShow`). */
  begun: number;
  tries: number;
  savedAt: number;
  /** Ended by the host: does not count as a file that failed, or a few quick skips would end the show. */
  skipped: boolean;
  next: Song[];
  /** Counts the look-ups for `next`, so that only the latest one is used. */
  look: number;
  /** Names already looked up for `next`; undefined for a file that is gone. */
  songs: Map<string, Song | undefined>;
}

/** What listeners hear now. */
const onAir = (show: Show | undefined): Track | undefined =>
  show?.tracks.filter((t) => t.startedAt <= Date.now()).at(-1) ?? show?.tracks[0];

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
  const listeners = new Map<ServerResponse, Level>();
  const showFile = createShowFile(opts.showFile ?? '');
  const save = (current: Show) => {
    current.savedAt = performance.now();
    if (current.savedAt - current.begun > SETTLED) current.tries = 0;
    const { name, playlistId, items, queued, index, tries } = current;
    const track = current.tracks.at(-1);
    const ahead = current.lostAt ? current.lostAhead - (Date.now() - current.lostAt) / 1000 : current.pacer.ahead();
    const sent = current.heard && track ? Math.max(0, (Date.now() - track.startedAt) / 1000 + ahead) : current.from;
    showFile.write({ name, playlistId, items, queued, index, position: sent, at: Date.now(), tries });
  };
  /** What went wrong in this show, newest first, for the host. */
  let problems: { text: string; times: number; at: number }[] = [];
  const note = (text: string) => {
    const before = problems.find((p) => p.text === text);
    const times = !before ? 1 : Date.now() - before.at < SAME_PROBLEM ? before.times : before.times + 1;
    problems = [{ text, times, at: Date.now() }, ...problems.filter((p) => p !== before)].slice(0, PROBLEMS_KEPT);
  };
  const health = (): StreamHealth | null => {
    if (!show) return null;
    const down = show.lostAt > 0 || error === TRYING_AGAIN;
    const ahead = down || !show.sounded ? null : Math.max(0, show.pacer.ahead());
    return {
      state: down ? 'down' : ahead === null ? 'starting' : ahead < WARN_SECONDS ? 'low' : 'good',
      ahead,
      problems: problems.map(({ text, times, at }) => ({ text, times, ago: Math.max(0, (Date.now() - at) / 1000) })),
      levels: LEVELS.map((level) => ({ name: level.name, listeners: [...listeners.values()].filter((l) => l === level).length })),
    };
  };

  const newToken = () => {
    token = randomBytes(18).toString('base64url');
    for (const l of listeners.keys()) l.destroy(); // whoever had the old link is cut off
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
    for (const { mount } of LEVELS) {
      const url = new URL('/admin/metadata', opts.icecastUrl);
      url.search = new URLSearchParams({ mount, mode: 'updinfo', song: title, charset: 'UTF-8' }).toString();
      request(url, { headers: { Authorization: auth } }, (res) => res.resume())
        .on('error', () => undefined)
        .end();
    }
  };

  const announceTrack = (current: Show) => {
    const track = current.tracks.at(-1);
    if (track) announce(track.tags.artist ? `${track.tags.artist} - ${track.title}` : track.title);
  };

  /** The file on now is over: put it in the list of what was played. */
  const remember = (current: Show) => {
    if (!current.heard) return;
    current.heard = false;
    const { title, tags } = current.tracks.at(-1)!;
    const endedAt = Date.now() + current.pacer.ahead() * 1000;
    recent = [{ title, artist: tags.artist ?? '', endedAt }, ...recent].slice(0, RECENT_KEPT);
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

  /** End the file on now at once, with what was read of it but not yet sent. */
  const cut = (current: Show | undefined) => {
    if (current) current.cut = true;
    current?.decoder?.kill('SIGKILL');
    current?.decoder?.stdout?.destroy();
  };

  const stop = (why = '') => {
    const ending = show;
    if (!ending) return;
    remember(ending);
    show = undefined;
    error = why;
    showFile.clear();
    clearInterval(ending.beat);
    cut(ending);
    ending.encoder?.kill('SIGKILL');
    for (const l of listeners.keys()) l.end();
    listeners.clear();
    opts.party?.stationChanged();
  };

  /** Tell the pages when listeners hear this file begin. */
  const tellWhenHeard = (current: Show, track: Track) => {
    const tell = () => show === current && onAir(current) === track && opts.party?.stationChanged();
    setTimeout(tell, Math.max(0, track.startedAt - Date.now()) + 50).unref();
  };

  /** Called several times a second: covers for a file or an encoder that has stopped giving or taking data. */
  const lookAfter = (current: Show) => {
    const now = performance.now();
    if (now - current.savedAt > SAVE_EVERY) save(current);
    if (current.lostAt) return; // being restarted
    if (error === TRYING_AGAIN && now - current.since > 3000) error = '';
    if (current.blocked) {
      if (now - current.blocked < STUCK) return;
      console.error('Stream: the encoder takes no more audio, starting it again');
      note('The streaming server stopped taking audio');
      current.blocked = 0;
      current.encoder?.kill('SIGKILL');
      return;
    }
    if (!current.hungry) return;
    const hungry = now - current.hungry;
    if (hungry > STUCK && current.decoder) {
      console.error('Stream: a file gives no sound, going on with the next');
      note(`Skipped a file that hung: ${basename(current.items[current.index])}`);
      current.hungry = now;
      cut(current);
    }
    // Before the first sound nobody is waiting for the rest of a song, so silence would only delay the start.
    const short = LOW_SECONDS - current.pacer.ahead();
    if (short <= 0 || hungry < (current.sounded ? 2 * BEAT : 5000)) return;
    const bytes = Math.ceil((short + BEAT / 1000) * 44100) * FRAME;
    current.pacer.add(bytes);
    if (current.sounded) note('Silence was sent because a file was slow to come');
    current.encoder?.stdin?.write(Buffer.alloc(bytes));
  };

  const play = async (current: Show): Promise<void> => {
    const item = current.items[current.index];
    const { from } = current;
    // Begun near its end, a file may have nothing left to play: not a fault.
    current.cut = current.skipped = from > 0;
    current.hungry ||= performance.now();
    const file = await within(5000, opts.resolve(item));
    if (show !== current) return; // stopped or replaced while looking the file up
    if (!file) return next(current, false);
    // The title tag if the file has one, else the file name. Tags are read first (a quick probe, but not allowed to
    // hold the music up for long) so the announced title is right from the first second.
    const tags = await within(3000, opts.tags?.(file));
    if (show !== current) return;
    const seq = ++current.seq;
    const heardFrom = () => Date.now() + (Math.max(0, current.pacer.ahead()) - from) * 1000;
    const startedAt = heardFrom();
    const track: Track = { title: songOf(item, tags).title, tags: tags ?? {}, startedAt, seq };
    const heard = onAir(current);
    current.tracks = [...current.tracks.slice(heard ? current.tracks.indexOf(heard) : 0), track];
    current.next = current.next.slice(1); // until the look-up is done
    void lookAhead(current).catch(() => undefined);
    announceTrack(current);
    void opts
      .duration?.(file)
      .then((length) => {
        track.length = length;
      })
      .catch(() => undefined);
    void opts
      .artwork?.(file)
      .then((art) => {
        track.art = art;
        if (art && show === current && onAir(current) === track) opts.party?.stationChanged();
      })
      .catch(() => undefined);
    const decoder = spawn(
      opts.ffmpeg,
      [
        '-v',
        'error',
        '-nostdin',
        '-protocol_whitelist',
        'file,pipe',
        ...(from ? ['-ss', from.toFixed(2)] : []),
        '-i',
        file,
        '-vn',
        ...LEVEL,
        ...PCM,
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], shell: false },
    );
    current.decoder = decoder;
    let rest = Buffer.alloc(0);
    decoder.stdout!.on('data', (chunk: Buffer) => {
      // Only whole sample frames go on, so skipping mid-file cannot swap or shift the channels.
      const data = Buffer.concat([rest, chunk]);
      const whole = data.length - (data.length % FRAME);
      rest = data.subarray(whole);
      if (!whole || show !== current || current.seq !== seq) return;
      if (!current.heard) {
        current.heard = current.sounded = true;
        current.from = 0;
        track.startedAt = heardFrom();
        tellWhenHeard(current, track);
      }
      current.hungry = 0;
      current.pacer.add(whole);
      decoder.stdout!.pause();
      const more = () => {
        if (show !== current || current.decoder !== decoder) return;
        const wait = current.pacer.wait();
        if (wait) return void setTimeout(more, Math.min(wait, BEAT));
        current.hungry = performance.now();
        decoder.stdout!.resume();
      };
      // Called by the encoder that takes the data, or by the one that replaces it. Once only.
      const resume = () => {
        if (current.resume !== resume) return;
        current.resume = undefined;
        current.blocked = 0;
        more();
      };
      current.resume = resume;
      const input = current.encoder?.stdin;
      if (input?.write(data.subarray(0, whole))) return resume();
      current.blocked = performance.now();
      input?.once('drain', resume);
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
    current.from = 0;
    if (!played && !current.cut) note(`Skipped a file that is gone or cannot be played: ${basename(current.items[current.index])}`);
    current.failed = played ? 0 : current.failed + (current.skipped ? 0 : 1);
    if (current.failed >= current.items.length) return stop('None of the files in the playlist could be played');
    if (current.queued > 0) current.queued--;
    current.index = (current.index + 1) % current.items.length; // a station goes round until stopped
    void play(current);
  };

  /** Start the encoder, and start it again whenever it ends: the show goes on where it was. */
  const encode = (current: Show) => {
    const source = `icecast://source:${encodeURIComponent(opts.password)}@${new URL(opts.icecastUrl).host}`;
    const label = ['-ice_name', current.name.replace(/[^\x20-\x7e]/g, '?')];
    const encoder = spawn(
      opts.ffmpeg,
      [
        ...['-v', 'error', ...PCM, '-i', 'pipe:0'],
        // One process for all levels: they stay in time with each other, and start and fail together.
        ...SOURCES.flatMap((s) => [
          ...['-map', '0:a', ...s.encode, '-flush_packets', '1', '-content_type', s.type, ...label],
          ...['-f', s.format, source + s.mount],
        ]),
      ],
      { stdio: ['pipe', 'ignore', 'pipe'], shell: false },
    );
    current.encoder = encoder;
    current.since = performance.now();
    let log = '';
    encoder.stderr!.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-2000)));
    encoder.stdin!.on('error', () => undefined); // reported by 'close'
    const lost = () => {
      if (show !== current || current.encoder !== encoder) return;
      console.error('Stream encoder:', log.replaceAll(encodeURIComponent(opts.password), '***') || 'ended');
      current.encoder = undefined;
      current.lost = performance.now() - current.since > STEADY ? 1 : current.lost + 1;
      if (current.lost > RESTARTS_MAX) return stop('Lost the connection to the streaming server');
      error = TRYING_AGAIN;
      note('Lost the connection to the streaming server');
      if (!current.lostAt) {
        current.lostAt = Date.now();
        current.lostAhead = Math.max(0, current.pacer.ahead());
      }
      setTimeout(() => show === current && encode(current), Math.min(500 * 2 ** (current.lost - 1), 10_000));
    };
    encoder.on('error', lost);
    encoder.on('close', lost);
    if (!current.lostAt) return;
    // A new timeline, so the new connection gets its whole head start at once. What had been sent ahead is heard while the
    // encoder is away; a longer absence moves everything after it.
    const late = Math.max(0, Date.now() - current.lostAt - current.lostAhead * 1000);
    for (const t of current.tracks) t.startedAt += late;
    current.lostAt = 0;
    current.blocked = 0;
    current.pacer = createPacer(BYTES_PER_SECOND, HEAD_START_SECONDS);
    announceTrack(current);
    current.resume?.();
  };

  const start = (name: string, items: string[], playlistId = '', saved?: SavedShow) => {
    stop();
    error = '';
    problems = [];
    const current: Show = {
      ...{ name, playlistId, items: [...items], index: saved?.index ?? 0, queued: saved?.queued ?? 0 },
      ...{ from: saved?.position ?? 0, tries: saved ? saved.tries + 1 : 0, begun: performance.now(), savedAt: 0 },
      ...{ since: 0, lost: 0, lostAt: 0, lostAhead: 0, hungry: 0, blocked: 0, sounded: false, cut: false, skipped: false },
      ...{ failed: 0, tracks: [], seq: 0, heard: false, next: [], look: 0, songs: new Map() },
      pacer: createPacer(BYTES_PER_SECOND, HEAD_START_SECONDS),
    };
    show = current;
    save(current); // at once: a crash on the way up has to count as a try
    current.beat = setInterval(() => lookAfter(current), BEAT);
    encode(current);
    void play(current);
    opts.party?.stationChanged();
  };

  return {
    start: (name: string, items: string[], playlistId = '') => start(name, items, playlistId),
    stop: () => stop(),
    /** Go on with the show that was on when the app ended, if that was not long ago. */
    resume: () => {
      const saved = showFile.read();
      if (!saved) return showFile.clear();
      console.log('Stream: going on with the show that was on before the restart');
      start(saved.name, saved.items, saved.playlistId, saved);
      note('The app was restarted, and the show went on by itself');
    },
    /** The app is closing: stop, but remember the show for `resume`. */
    suspend: () => {
      if (!show) return;
      save(show);
      const saved = showFile.read();
      stop();
      if (saved) showFile.write(saved);
    },
    skip: () => {
      if (show) show.skipped = true;
      cut(show);
    },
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
      title: show?.tracks.at(-1)?.title ?? '',
      playlistId: show?.playlistId ?? '',
      index: show?.index ?? 0,
      count: show?.items.length ?? 0,
      next: show?.next ?? [],
      listeners: listeners.size,
      health: health(),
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
      // The page's icon is the same for everyone, so it needs no token and may be cached.
      const icon = path === '/listen/icon.svg' ? ICON_SVG : path === '/listen/icon.png' ? ICON_PNG : undefined;
      if (icon && (req.method === 'GET' || req.method === 'HEAD')) {
        const type = icon === ICON_SVG ? 'image/svg+xml' : 'image/png';
        const head = { 'Content-Type': type, 'Cache-Control': 'max-age=86400', 'X-Content-Type-Options': 'nosniff' };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : icon);
      }
      if (opts.party && req.method === 'POST' && path === `/listen/${token}.say`) return void opts.party.say(req, res, noindex);
      if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(404, 'Not found');
      if (opts.party && req.method === 'GET' && path === `/listen/${token}.events`) return opts.party.events(req, res, noindex);
      if (path === `/listen/${token}`) {
        const head = { ...noindex, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LISTENER_PAGE_CSP };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : LISTENER_PAGE);
      }
      if (path === `/listen/${token}.json`) {
        const startsAt = opts.startsAt?.();
        const on = onAir(show);
        const coming = show && on ? show.tracks.slice(show.tracks.indexOf(on) + 1) : []; // sent, but not heard yet
        const next = [...coming.map((t) => ({ title: t.title, artist: t.tags.artist ?? '' })), ...(show?.next ?? [])];
        const body = JSON.stringify({
          live: Boolean(show),
          run: RUN,
          name: show?.name ?? '',
          title: on?.title ?? '',
          art: Boolean(on?.art),
          track: on?.seq ?? 0,
          elapsed: on ? Math.max(0, (Date.now() - on.startedAt) / 1000) : 0,
          length: on?.length ?? 0,
          artist: on?.tags.artist ?? '',
          album: on?.tags.album ?? '',
          date: on?.tags.date ?? '',
          lyrics: Boolean(on?.tags.lyrics),
          listeners: listeners.size,
          // Seconds, not times of day: the clock of the listener's device may be wrong.
          startsIn: startsAt && !show ? Math.max(0, (startsAt - Date.now()) / 1000) : null,
          recent: recent
            .filter((r) => !show || r.endedAt <= Date.now())
            .map(({ title, artist, endedAt }) => ({ title, artist, ago: (Date.now() - endedAt) / 1000 })),
          next: opts.party?.settings().upNext === false ? [] : next.slice(0, NEXT_SHOWN),
        });
        return res.writeHead(200, { ...noindex, 'Content-Type': 'application/json' }).end(req.method === 'HEAD' ? undefined : body);
      }
      if (path === `/listen/${token}.lyrics`) {
        const lyrics = onAir(show)?.tags.lyrics;
        if (!lyrics) return refuse(404, 'No lyrics');
        const head = { ...noindex, 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': 'sandbox' };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : lyrics);
      }
      if (path === `/listen/${token}.art`) {
        const art = onAir(show)?.art;
        if (!art) return refuse(404, 'No cover art');
        const head = { ...noindex, 'Content-Type': art.type, 'Content-Length': art.data.length, 'Content-Security-Policy': 'sandbox' };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : art.data);
      }
      if (path === `/listen/${token}.probe`) {
        const head = { ...noindex, 'Content-Type': 'application/octet-stream', 'Content-Length': PROBE.length };
        return res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : PROBE);
      }
      const wanted = SOURCES.find((s) => path === `/listen/${token}${s.suffix}`);
      if (!wanted) return refuse(404, 'Not found');
      if (!show) return refuse(503, 'The stream is off');
      const headers = { 'Content-Type': wanted.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (req.method === 'HEAD') return res.writeHead(200, headers).end();
      if (listeners.size >= LISTENERS_MAX) return refuse(503, 'The stream is full');
      listeners.set(res, wanted.level);
      const current = show;
      const icy = req.headers['icy-metadata'];
      let upstream: ClientRequest | undefined;
      let again: ReturnType<typeof setTimeout> | undefined;
      let missing = performance.now();
      // Icecast may not have the stream yet, or lose it for a moment: the listener stays connected and simply gets what
      // comes next (MP3 can be joined at any frame, and Ogg begins anew with its own headers). Not with titles mixed into the audio: those come at fixed distances.
      const attach = () => {
        const up = (upstream = request(
          new URL(wanted.mount, opts.icecastUrl),
          { headers: icy ? { 'Icy-MetaData': icy } : {}, agent: false },
          (from) => {
            from.on('error', () => undefined); // 'close' follows
            from.on('close', () => {
              if (from.statusCode === 200) missing = performance.now();
              gone();
            });
            if (from.statusCode !== 200) return void from.resume();
            if (!res.headersSent) {
              const extra = Object.fromEntries(Object.entries(from.headers).filter(([k]) => k.startsWith('icy-')));
              res.writeHead(200, { ...extra, ...headers });
            } else if (wanted.format === 'mp3') {
              let start = Buffer.alloc(0);
              const join = (data: Buffer) => {
                start = Buffer.concat([start, data]);
                if (start.length < JOIN_BYTES) return;
                from.off('data', join);
                res.write(Buffer.concat([SEAM, start.subarray(firstFrame(start))]));
                from.pipe(res, { end: false });
              };
              return void from.on('data', join);
            }
            from.pipe(res, { end: false });
          },
        ));
        let left = false;
        const gone = () => {
          if (left || res.destroyed || res.writableEnded) return;
          left = true;
          up.destroy();
          if (show === current && performance.now() - missing < HOLD && !(icy && res.headersSent)) again = setTimeout(attach, BEAT);
          else if (res.headersSent) res.end();
          else refuse(503, 'The stream is starting. Try again.');
        };
        up.on('error', gone);
        up.end();
      };
      res.setTimeout(GONE, () => res.destroy());
      res.on('close', () => {
        listeners.delete(res);
        clearTimeout(again);
        upstream?.destroy();
      });
      attach();
    },
  };
};

export type Station = ReturnType<typeof createStation>;

export const createListenServer = (station: Station): Server => {
  const server = createServer((req, res) => station.listen(req, res));
  server.keepAliveTimeout = KEEP_ALIVE;
  return server;
};
