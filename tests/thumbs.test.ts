import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { configFromEnv, createApp, type App } from '../server/app';
import { pictureOf } from '../server/linkinfo';
import { drawThumb, fetchPicture, isPublicAddress } from '../server/thumbs';
import { cleanInfo } from '../lib/history';

const draw = (size: string, codec: string, color = 'red') =>
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=${size}`, '-frames:v', '1', '-c:v', codec, '-f', 'image2pipe', 'pipe:1'],
    { maxBuffer: 64 * 1024 * 1024 },
  );
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

let dir: string;
let servers: Server[] = [];
let app: App | undefined;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'thumbs-'));
});
afterEach(async () => {
  await app?.close();
  app = undefined;
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  servers = [];
  rmSync(dir, { recursive: true, force: true });
});
const serve = async (handler: RequestListener) => {
  const s = createServer(handler);
  servers.push(s);
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

describe('fetching a picture from an address a site chose', () => {
  it('knows public addresses from private ones, in every notation', () => {
    for (const a of ['1.1.1.1', '93.184.215.14', '2606:4700::1111']) expect([a, isPublicAddress(a)]).toEqual([a, true]);
    const inside = ['127.0.0.1', '10.1.2.3', '172.17.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '255.255.255.255'];
    const inside6 = [
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '2001:db8::1',
    ];
    for (const a of [...inside, ...inside6, 'localhost', '']) expect([a, isPublicAddress(a)]).toEqual([a, false]);
  });

  it('never reaches this machine, whether by address, by name, by odd port or by odd spelling', async () => {
    let hits = 0;
    const base = await serve((_q, r) => {
      hits += 1;
      r.end('x');
    });
    const { port } = new URL(base);
    for (const u of [base, `http://localhost:${port}/`, 'http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://2130706433/'])
      await expect(fetchPicture(u)).rejects.toThrow();
    // the name check happens on the resolved address
    await expect(fetchPicture('http://localhost/')).rejects.toThrow('Not a public address');
    for (const u of ['file:///etc/passwd', 'data:image/png;base64,AAAA', 'http://user:pw@example.com/a.jpg'])
      await expect(fetchPicture(u)).rejects.toThrow('Not a web address');
    expect(hits).toBe(0);
  });

  it('follows a few redirects, checks each one, and gives up on loops, errors and large files', async () => {
    const base = await serve((q, r) => {
      if (q.url === '/ok') return r.end('picture');
      if (q.url === '/big') return r.end(Buffer.alloc(6 * 1024 * 1024));
      if (q.url === '/gone') return r.writeHead(404).end();
      const to = q.url === '/hop' ? '/ok' : q.url === '/file' ? 'file:///etc/passwd' : '/loop';
      r.writeHead(302, { Location: to }).end();
    });
    const go = (path: string) => fetchPicture(base + path, { allowPrivate: true });
    expect(String(await go('/hop'))).toBe('picture');
    await expect(go('/loop')).rejects.toThrow('Too many redirects');
    await expect(go('/file')).rejects.toThrow('Not a web address');
    await expect(go('/big')).rejects.toThrow('Too large');
    await expect(go('/gone')).rejects.toThrow('HTTP 404');
  });

  it('finds the picture in what yt-dlp reports', () => {
    expect(pictureOf({ thumbnail: 'https://a/1.jpg', thumbnails: [{ url: 'https://a/2.jpg' }] })).toBe('https://a/1.jpg');
    expect(pictureOf({ thumbnails: [{ url: 'https://a/small.jpg' }, { url: 'https://a/large.jpg' }, {}] })).toBe('https://a/large.jpg');
    expect(pictureOf({ entries: [{ thumbnails: [{ url: 'https://a/first.jpg' }] }] })).toBe('https://a/first.jpg');
    expect([pictureOf({ thumbnail: 'file:///x' }), pictureOf({ entries: [] }), pictureOf(null)]).toEqual([undefined, undefined, undefined]);
  });

  it('keeps only a well-formed picture id in history', () => {
    expect(cleanInfo({ title: 'a', thumb: 'a'.repeat(32) })).toEqual({ title: 'a', thumb: 'a'.repeat(32) });
    for (const thumb of ['../../etc/passwd', 'https://a/1.jpg', 'A'.repeat(32), 5])
      expect(cleanInfo({ title: 'a', thumb })).toEqual({ title: 'a' });
  });
});

describe.skipIf(!hasFfmpeg)('small copies of link pictures', () => {
  it('re-draws JPEG, PNG and WebP small, and refuses anything else or a huge one', async () => {
    for (const codec of ['mjpeg', 'png', 'libwebp']) {
      const out = await drawThumb('ffmpeg', draw('1280x720', codec));
      expect([codec, out[0], out[1], out.length < 20_000]).toEqual([codec, 0xff, 0xd8, true]);
    }
    await expect(drawThumb('ffmpeg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toThrow('Not a JPEG');
    await expect(drawThumb('ffmpeg', Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]))).rejects.toThrow();
    await expect(drawThumb('ffmpeg', draw('8000x8000', 'png'))).rejects.toThrow();
  });

  it('keeps a picture only when asked, serves it signed in only, and deletes it with the history entry', async () => {
    const jpeg = draw('1280x720', 'mjpeg');
    const other = draw('640x360', 'mjpeg', 'blue');
    const site = await serve((q, r) => r.end(q.url === '/other.jpg' ? other : jpeg));
    const dataDir = join(dir, 'data');
    const make = async (over: object) => {
      await app?.close();
      app = createApp({
        ...configFromEnv({}),
        downloadDir: join(dir, 'downloads'),
        staticDir: join(dir, 'dist'),
        ytDlpBin: process.execPath,
        ytDlpPrefix: [resolve(__dirname, 'fixtures/fake-yt-dlp.mjs')],
        allowedHosts: ['127.0.0.1'],
        dataDir,
        ...over,
      });
      await new Promise<void>((ok) => app!.server.listen(0, '127.0.0.1', ok));
      return `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    };
    const post = async (base: string, path: string, body: unknown) =>
      (await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    const link = (pic: string) => `https://example.com/watch?pic=${encodeURIComponent(site + pic)}`;
    const thumbs = join(dataDir, 'thumbs');

    // the real rules refuse this machine: the check still answers, without a picture
    const strict = await make({});
    expect(await post(strict, '/api/linkinfo', { url: link('/a.jpg'), picture: true })).not.toHaveProperty('thumb');

    const base = await make({ allowPrivatePictures: true });
    expect(await post(base, '/api/linkinfo', { url: link('/a.jpg') })).not.toHaveProperty('thumb');
    expect(existsSync(thumbs)).toBe(false);
    const a = await post(base, '/api/linkinfo', { url: link('/a.jpg'), picture: true });
    const b = await post(base, '/api/linkinfo', { url: link('/other.jpg'), picture: true });
    expect(a.thumb).toMatch(/^[0-9a-f]{32}$/);
    const picture = await fetch(`${base}/api/thumb?id=${a.thumb}`);
    expect([picture.status, picture.headers.get('content-type'), picture.headers.get('x-content-type-options')]).toEqual([
      200,
      'image/jpeg',
      'nosniff',
    ]);
    for (const id of ['', 'f'.repeat(32), '../history', '..%2Fhistory.json'])
      expect((await fetch(`${base}/api/thumb?id=${id}`)).status).toBe(404);

    const add = (url: string, info: unknown) =>
      post(base, '/api/history', { op: 'add', entry: { at: 1, url, command: 'c', via: 'run', info } });
    await add('https://example.com/1', a);
    await add('https://example.com/2', a);
    expect(readdirSync(thumbs)).toHaveLength(2); // b was checked a moment ago and may still be used
    await post(base, '/api/history', { op: 'remove', url: 'https://example.com/1', command: 'c' });
    expect(existsSync(join(thumbs, `${a.thumb}.jpg`))).toBe(true); // the other entry still shows it
    await post(base, '/api/history', { op: 'remove', url: 'https://example.com/2', command: 'c' });
    expect(readdirSync(thumbs)).toEqual([`${b.thumb}.jpg`]);
    utimesSync(join(thumbs, `${b.thumb}.jpg`), 1, 1); // checked long ago, never used
    await add('https://example.com/3', { title: 'x' });
    expect(readdirSync(thumbs)).toEqual([]);
    await post(base, '/api/linkinfo', { url: link('/a.jpg'), picture: true });
    await post(base, '/api/history', { op: 'clear' });
    expect(readdirSync(thumbs)).toEqual([]);

    const locked = await make({ authToken: 'secret', allowPrivatePictures: true });
    expect((await fetch(`${locked}/api/thumb?id=${a.thumb}`)).status).toBe(401);
  }, 30_000);
});
