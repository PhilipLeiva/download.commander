import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { get, type Server } from 'node:http';
import { createServer, type AddressInfo, type Server as TcpServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { configFromEnv, createApp, type App } from '../server/app';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const port = (s: Server | TcpServer) => (s.address() as AddressInfo).port;
const listen = (s: Server | TcpServer) => new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));

/**
 * Just enough Icecast: takes the source's PUT and passes the bytes on to whoever GETs the mount. Plain sockets,
 * because ffmpeg sends the audio with neither a length nor chunking, which Node's HTTP server does not accept.
 */
const fakeIcecast = () => {
  const listeners = new Set<Socket>();
  const open = new Set<Socket>();
  const seen = { auth: '', titles: [] as string[] };
  const server = createServer((socket) => {
    open.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => listeners.delete(socket));
    let head = '';
    let source = false;
    socket.on('data', (d: Buffer) => {
      if (source) return listeners.forEach((l) => l.write(d));
      head += d.toString('latin1');
      if (!head.includes('\r\n\r\n')) return;
      const [method, target] = head.split(' ');
      if (method === 'PUT') {
        source = true;
        seen.auth = /authorization: (.*)\r\n/i.exec(head)?.[1] ?? '';
        socket.write('HTTP/1.1 100 Continue\r\n\r\n');
      } else if (target.startsWith('/admin/metadata')) {
        seen.titles.push(new URL(target, 'http://x').searchParams.get('song')!);
        socket.end('HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n');
      } else {
        socket.write('HTTP/1.1 200 OK\r\nContent-Type: audio/mpeg\r\n\r\n');
        listeners.add(socket);
      }
    });
  });
  const close = () => {
    open.forEach((o) => o.destroy());
    server.close();
  };
  return { server, seen, close };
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

afterEach(async () => {
  await app?.close();
  ice?.close();
  // Not the sync form: Windows holds the files until the killed ffmpegs have exited.
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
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
    expect(first.recent.length).toBeGreaterThanOrEqual(2);
    expect(first.recent.at(-1)).toEqual({ title: 'First song', artist: 'Ann', ago: expect.any(Number) });
    const titles = async () => (await (await fetch(`${open}${pagePath}.json`)).json()).next.map((s: { title: string }) => s.title);
    await until(async () => ['First song', 'two'].includes((await titles()).join()));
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
