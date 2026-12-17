import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { get, type Server } from 'node:http';
import { createServer, type AddressInfo, type Server as TcpServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { configFromEnv, createApp, type App } from '../server/app';
import { HEAD_START_SECONDS, LEVELS, PROBE_BYTES, SOURCES } from '../server/levels';
import { createListenServer, createStation, type Station, type StationOptions } from '../server/stream';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const port = (s: Server | TcpServer) => (s.address() as AddressInfo).port;
const listen = (s: Server | TcpServer) => new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));

/**
 * Just enough Icecast: takes the source's PUT and passes the bytes on to whoever GETs the mount. Plain sockets,
 * because ffmpeg sends the audio with neither a length nor chunking, which Node's HTTP server does not accept.
 */
const fakeIcecast = () => {
  const listeners = new Map<Socket, string>();
  const open = new Set<Socket>();
  const seen = { auth: '', titles: [] as string[], mounts: new Set<string>(), titled: new Set<string>() };
  const server = createServer((socket) => {
    open.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => listeners.delete(socket));
    let head = '';
    let source = '';
    socket.on('data', (d: Buffer) => {
      if (source) return listeners.forEach((mount, l) => mount === source && l.write(d));
      head += d.toString('latin1');
      if (!head.includes('\r\n\r\n')) return;
      const [method, target] = head.split(' ');
      if (method === 'PUT') {
        source = target;
        seen.mounts.add(target);
        seen.auth = /authorization: (.*)\r\n/i.exec(head)?.[1] ?? '';
        socket.write('HTTP/1.1 100 Continue\r\n\r\n');
      } else if (target.startsWith('/admin/metadata')) {
        const told = new URL(target, 'http://x').searchParams;
        seen.titled.add(told.get('mount')!);
        if (told.get('mount') === '/live.mp3') seen.titles.push(told.get('song')!);
        socket.end('HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n');
      } else {
        if (!seen.mounts.has(target)) return socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n');
        socket.write('HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n');
        listeners.set(socket, target);
      }
    });
  });
  /** Icecast restarts: everybody is cut off. */
  const drop = () => open.forEach((o) => o.destroy());
  const close = () => {
    drop();
    server.close();
  };
  return { server, seen, drop, close };
};

const until = async (test: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
};

let app: App | undefined;
let ice: ReturnType<typeof fakeIcecast> | undefined;
let dir = '';
let station: Station | undefined;
let door: Server | undefined;

afterEach(async () => {
  await app?.close();
  station?.stop();
  door?.closeAllConnections();
  door?.close();
  ice?.close();
  [app, station, door, ice] = [undefined, undefined, undefined, undefined];
  // Not the sync form: Windows holds the files until the killed ffmpegs have exited.
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('Icecast settings', () => {
  it('has a mount for every level, with the burst that level needs', () => {
    const script = readFileSync(resolve(__dirname, '../icecast/start.sh'), 'utf8');
    const mounts = [...script.matchAll(/<mount-name>(.*?)<\/mount-name><burst-size>(\d+)</g)].map(([, name, size]) => [name, Number(size)]);
    expect(mounts.sort()).toEqual(SOURCES.map((s) => [s.mount, s.burst]).sort());
    for (const l of SOURCES) {
      expect((l.burst * 8) / (l.level.kbps * 1000)).toBeGreaterThanOrEqual(HEAD_START_SECONDS);
      expect(l.burst).toBeGreaterThanOrEqual(1.5 * 32768); // Chrome's blocks
    }
    expect(script).toContain(`<sources>${SOURCES.length}</sources>`);
  });
});

describe.skipIf(!hasFfmpeg)('live stream, when something fails', () => {
  const song = (seconds: number) => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-stream-'));
    const file = join(dir, 'one.mp3');
    spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=duration=${seconds}`, file]);
    return file;
  };
  const onAir = async (opts: Partial<StationOptions>, begin = (s: Station) => s.start('Mix', ['one.mp3'], 'p')) => {
    ice?.close();
    ice = fakeIcecast();
    await listen(ice.server);
    station = createStation({
      ...{ ffmpeg: 'ffmpeg', icecastUrl: `http://127.0.0.1:${port(ice.server)}`, password: 'pw', tokenFile: '' },
      ...{ resolve: async (item) => join(dir, item), ...opts },
    });
    door = createListenServer(station);
    await listen(door);
    const heard = { bytes: 0, ended: false, code: 0 };
    begin(station);
    // At once, as a page does that was waiting for the start: the mount is not there yet.
    get(`http://127.0.0.1:${port(door)}${station.status().path}`, (res) => {
      heard.code = res.statusCode!;
      res.on('data', (d: Buffer) => (heard.bytes += d.length));
      res.on('close', () => (heard.ended = true));
    }).on('error', () => undefined);
    return heard;
  };

  it('holds a listener who comes before the stream is ready, and through a restart of Icecast', async () => {
    song(60);
    const heard = await onAir({});
    await until(() => heard.bytes > 20_000);
    expect(heard.code).toBe(200);
    ice!.seen.mounts.clear();
    ice!.drop();
    await until(() => station!.status().error.includes('Trying again'));
    expect(station!.status().health).toMatchObject({ state: 'down', ahead: null });
    const before = heard.bytes;
    await until(() => ice!.seen.mounts.size === SOURCES.length && heard.bytes > before + 20_000);
    expect(heard.ended).toBe(false);
    expect(station!.status()).toMatchObject({ live: true, listeners: 1 });
    await until(() => station!.status().error === '');
    const { health } = station!.status();
    expect(health).toMatchObject({ state: 'good', levels: [{ name: 'High', listeners: 1 }, { listeners: 0 }, { listeners: 0 }] });
    expect(health!.ahead).toBeGreaterThan(4);
    expect(health!.problems).toEqual([{ text: 'Lost the connection to the streaming server', times: 1, ago: expect.any(Number) }]);
    station!.stop();
    expect(station!.status().health).toBeNull();
    await until(() => heard.ended);
  }, 30_000);

  it('sends silence while a file is slow to come, so the stream is not dropped', async () => {
    song(1);
    let asked = 0;
    const slow = () => new Promise<string>((ok) => setTimeout(() => ok(join(dir, 'one.mp3')), 4500));
    const heard = await onAir({ resolve: async () => (++asked === 1 ? join(dir, 'one.mp3') : slow()) });
    await until(() => heard.bytes > 0);
    await until(() => heard.bytes > (128_000 / 8) * 2.5); // the file has one second in it
    const { live, health } = station!.status();
    expect(live).toBe(true);
    expect(health).toMatchObject({ state: 'low', problems: [{ text: expect.stringMatching(/^Silence was sent/) }] });
  }, 30_000);

  it('goes on with the show after a restart, in the same song, but not with one that the host stopped', async () => {
    song(60);
    const showFile = join(dir, 'onair.json');
    const onNow = async () => (await fetch(`http://127.0.0.1:${port(door!)}${station!.status().pagePath}.json`)).json();
    await onAir({ showFile });
    station!.start('Mix', ['gone.mp3', 'one.mp3'], 'p');
    await until(() => (station!.status().health?.ahead ?? 0) > 7.5);
    station!.suspend();
    expect(station!.status().live).toBe(false);
    door!.close();

    await onAir({ showFile }, (s) => s.resume());
    expect(station!.status()).toMatchObject({ live: true, name: 'Mix', playlistId: 'p', index: 1, count: 2 });
    expect(station!.status().health!.problems[0].text).toMatch(/restarted/);
    await until(() => station!.status().health?.state === 'good');
    // Eight seconds had been sent ahead: those are not played again.
    expect((await onNow()).elapsed).toBeGreaterThan(7);
    expect((await onNow()).elapsed).toBeLessThan(15);

    station!.stop();
    station!.resume();
    expect(station!.status().live).toBe(false);
  }, 30_000);

  it('tells the host which file it had to skip', async () => {
    song(20);
    await onAir({ resolve: async (item) => (item === 'one.mp3' ? join(dir, item) : undefined) });
    station!.start('Mix', ['album/gone.mp3', 'one.mp3'], 'p');
    await until(() => station!.status().health?.state === 'good');
    expect(station!.status().health!.problems).toMatchObject([
      { text: 'Skipped a file that is gone or cannot be played: gone.mp3', times: 1 },
    ]);
    // Skipping is not a problem, also when the next song has not begun to sound.
    station!.start('Mix', ['one.mp3', 'one.mp3'], 'p');
    for (let i = 0; i < 4; i++) {
      station!.skip();
      await new Promise((ok) => setTimeout(ok, 30));
    }
    await until(() => station!.status().health?.state === 'good');
    expect(station!.status().health!.problems).toEqual([]);
  }, 30_000);
});

describe.skipIf(!hasFfmpeg)('live stream, over a restart of the app', () => {
  it('goes on with the same song', async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-stream-'));
    for (const name of ['one.mp3', 'two.mp3'])
      spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=60', join(dir, name)]);
    ice = fakeIcecast();
    await listen(ice.server);
    const begin = async () => {
      const icecastUrl = `http://127.0.0.1:${port(ice!.server)}`;
      app = createApp({ ...configFromEnv({ DATA_DIR: dir, DOWNLOAD_DIR: dir }), icecastUrl, icecastPassword: 'pw' });
      await listen(app.server);
      return `http://127.0.0.1:${port(app.server)}/api`;
    };
    const send = (url: string, body: unknown) =>
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const ready = (api: string) => until(async () => (await (await fetch(`${api}/stream`)).json()).health?.state === 'good');

    let api = await begin();
    await send(`${api}/playlists`, { rev: 0, playlists: [{ id: 'p', name: 'Mix', items: ['one.mp3', 'two.mp3'] }] });
    await send(`${api}/stream`, { action: 'start', playlistId: 'p' });
    await ready(api);
    await app!.close();

    api = await begin();
    await ready(api);
    expect(await (await fetch(`${api}/stream`)).json()).toMatchObject({
      ...{ live: true, title: 'one', index: 0 },
      health: { problems: [{ text: expect.stringMatching(/restarted/) }] },
    });
  }, 30_000);
});

describe.skipIf(!hasFfmpeg)('live stream', () => {
  it('plays a playlist round to the server and serves listeners only the secret address', async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-stream-'));
    for (const name of ['one.mp3', 'two.mp3'])
      spawnSync('ffmpeg', [
        ...['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1'],
        ...(name === 'one.mp3' ? ['-metadata', 'title=First song'] : []),
        ...['-metadata', 'artist=Ann', '-metadata', 'date=2020-05-01', '-metadata', 'lyrics=la la'],
        join(dir, name),
      ]);
    ice = fakeIcecast();
    await listen(ice.server);
    app = createApp({
      ...configFromEnv({ DATA_DIR: dir, DOWNLOAD_DIR: dir }),
      icecastUrl: `http://127.0.0.1:${port(ice.server)}`,
      icecastPassword: 'pw',
      ytDlpBin: process.execPath,
      ytDlpPrefix: [resolve(__dirname, 'fixtures/fake-yt-dlp.mjs')],
    });
    await listen(app.server);
    await listen(app.listener!);
    const api = `http://127.0.0.1:${port(app.server)}/api`;
    const post = (path: string, body: unknown) =>
      fetch(`${api}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const status = async () => (await fetch(`${api}/stream`)).json();
    const open = `http://127.0.0.1:${port(app.listener!)}`;

    await post('playlists', { rev: 0, playlists: [{ id: 'p', name: 'Mix', items: ['one.mp3', 'gone.mp3', 'two.mp3'] }] });
    const { path } = await status();
    const off = await fetch(open + path);
    expect([off.status, off.headers.get('cache-control')]).toEqual([503, 'no-store']);
    expect((await post('stream', { action: 'start', playlistId: 'nope' })).status).toBe(400);

    expect((await post('stream', { action: 'start', playlistId: 'p' })).status).toBe(200);
    let heard = 0;
    const req = get(open + path, (res) => res.on('data', (d: Buffer) => (heard += d.length)));
    req.on('error', () => undefined);
    // one, the missing file skipped, two, then round to one again
    await until(() => ice!.seen.titles.join(',').startsWith('Ann - First song,Ann - two,Ann - First song'));
    expect(ice.seen.auth).toBe(`Basic ${Buffer.from('source:pw').toString('base64')}`);
    await until(() => heard > 0);
    expect(await status()).toMatchObject({ listeners: 1, playlistId: 'p' });

    // every level is encoded, announced and served at its own address, at the rate it says
    expect([...ice.seen.mounts].sort()).toEqual(SOURCES.map((s) => s.mount).sort());
    await until(() => ice!.seen.titled.size === LEVELS.length);
    for (const level of SOURCES) {
      const parts: Buffer[] = [];
      const one = get(open + path.replace(/\.mp3$/, level.suffix), (res) => res.on('data', (d: Buffer) => parts.push(d)));
      one.on('error', () => undefined);
      await until(() => Buffer.concat(parts).length > 8000);
      one.destroy();
      const file = join(dir, `level${level.suffix}`);
      writeFileSync(file, Buffer.concat(parts));
      const said = spawnSync('ffmpeg', ['-hide_banner', '-f', level.format, '-i', file]).stderr.toString();
      if (level.format === 'ogg')
        expect(Buffer.concat(parts).includes('OggS')).toBe(true); // real headers come from a real Icecast
      else {
        expect(said).toMatch(new RegExp(`Audio: mp3.* ${level.level.kbps} kb/s`));
        expect(said).toContain(level.level.kbps === 32 ? 'mono' : 'stereo');
      }
    }
    const probe = await fetch(open + path.replace(/\.mp3$/, '.probe'));
    expect([probe.headers.get('cache-control'), (await probe.arrayBuffer()).byteLength]).toEqual(['no-store', PROBE_BYTES]);
    expect((await fetch(open + path.replace(/\.mp3$/, '.48.mp3'))).status).toBe(404);
    for (const [file, type] of [
      ['icon.svg', 'image/svg+xml'],
      ['icon.png', 'image/png'],
    ]) {
      const icon = await fetch(`${open}/listen/${file}`);
      expect([icon.status, icon.headers.get('content-type')]).toEqual([200, type]);
    }
    await until(async () => (await status()).listeners === 1);

    const { pagePath } = await status();
    expect(pagePath).toBe(path.replace(/\.mp3$/, ''));
    const page = await fetch(open + pagePath);
    expect([page.status, page.headers.get('content-type'), page.headers.get('cache-control'), page.headers.get('referrer-policy')]).toEqual(
      [200, 'text/html; charset=utf-8', 'no-store', 'no-referrer'],
    );
    expect(await page.text()).toContain('<audio id="audio"');
    expect(await (await fetch(`${open}${pagePath}.json`)).json()).toMatchObject({
      live: true,
      name: 'Mix',
      art: false,
      length: expect.any(Number),
      listeners: 1,
    });
    expect((await (await fetch(`${open}${pagePath}.json`)).json()).elapsed).toBeGreaterThanOrEqual(0);
    // every test file carries tags
    const first = await (await fetch(`${open}${pagePath}.json`)).json();
    expect(first).toMatchObject({ artist: 'Ann', date: '2020-05-01', lyrics: true });
    const lyrics = await fetch(`${open}${pagePath}.lyrics`);
    expect([lyrics.status, await lyrics.text()]).toEqual([200, 'la la']);
    expect((await fetch(`${open}${pagePath}.art`)).status).toBe(404); // these test files carry no picture

    // what was played and what comes next, by title; the missing file is left out and the host can hide the rest
    const played = async () => (await (await fetch(`${open}${pagePath}.json`)).json()).recent;
    // Songs are sent ahead: a listener is told of one when it is heard, the host as soon as it is sent.
    expect(first.track).toBeLessThan(ice.seen.titles.length);
    await until(async () => (await played()).length >= 2);
    expect(await played()).toContainEqual({ title: 'First song', artist: 'Ann', ago: expect.any(Number) });
    const titles = async () => (await (await fetch(`${open}${pagePath}.json`)).json()).next.map((s: { title: string }) => s.title);
    await until(async () => {
      const next = await titles();
      return next.length > 0 && next.length <= 3 && next.every((t: string) => ['First song', 'two'].includes(t));
    });
    const settings = { chat: true, requests: true, upNext: false };
    await post('party', { action: 'settings', settings });
    expect(await titles()).toEqual([]);
    await post('party', { action: 'settings', settings: { ...settings, upNext: true } });

    // A listener's request, once approved, joins the playlist on air and is played without waiting for the next round.
    const k = 'a'.repeat(32);
    const stay = new AbortController();
    await fetch(`${open}${pagePath}.events?k=${k}`, { signal: stay.signal });
    const asked = { k, type: 'request', text: 'two-tracks' };
    const headers = { 'Content-Type': 'application/json' };
    expect((await fetch(`${open}${pagePath}.say`, { method: 'POST', headers, body: JSON.stringify(asked) })).status).toBe(200);
    const { id } = (await (await fetch(`${api}/party`)).json()).requests[0];
    const playedBefore = ice.seen.titles.length;
    await post('party', { action: 'approve', id, text: asked.text, playlistId: 'p' });
    await until(() => ice!.seen.titles.includes('1 first'));
    expect(ice.seen.titles.indexOf('1 first') - playedBefore).toBeLessThanOrEqual(1);
    expect((await status()).count).toBe(4);
    stay.abort();

    for (const other of ['/api/stream', '/', '/listen/wrong.mp3', '/listen/wrong', '/listen/wrong.json'])
      expect((await fetch(open + other)).status).toBe(404);
    await post('stream', { action: 'newLink' });
    expect((await status()).path).not.toBe(path);
    expect((await fetch(open + path)).status).toBe(404);
    expect([(await fetch(open + pagePath)).status, (await fetch(`${open}${pagePath}.json`)).status]).toEqual([404, 404]);

    expect((await (await post('stream', { action: 'stop' })).json()).live).toBe(false);
    const { pagePath: newPage } = await status();
    const after = await (await fetch(`${open}${newPage}.json`)).json();
    expect(after).toMatchObject({ live: false, startsIn: null, next: [] });

    // planned: the page counts down, and it starts by itself
    for (const at of [Date.now() - 1000, Date.now() + 15 * 24 * 3600_000, 'x', null])
      expect((await post('stream', { action: 'schedule', playlistId: 'p', at })).status).toBe(400);
    expect((await post('stream', { action: 'schedule', playlistId: 'nope', at: Date.now() + 9000 })).status).toBe(400);
    const soon = Date.now() + 1500;
    expect((await (await post('stream', { action: 'schedule', playlistId: 'p', at: soon })).json()).planned).toEqual({
      at: soon,
      playlistId: 'p',
    });
    const { startsIn } = await (await fetch(`${open}${newPage}.json`)).json();
    expect(startsIn).toBeGreaterThan(0);
    expect(startsIn).toBeLessThan(1.6);
    await until(async () => (await status()).live);
    expect(Date.now()).toBeGreaterThanOrEqual(soon);
    expect((await status()).planned).toBeNull();
    req.destroy();
  }, 45_000);
});
