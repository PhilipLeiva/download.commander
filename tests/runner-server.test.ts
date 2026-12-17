import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { configFromEnv, createApp, type App, type ServerConfig } from '../server/app';

/** Alive and not a zombie (a killed orphan waits to be reaped by init, which is not "running"). */
const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return true;
  }
};

const FAKE = resolve(__dirname, 'fixtures/fake-yt-dlp.mjs');

let dir: string;
let apps: App[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-'));
});
afterEach(async () => {
  await Promise.all(apps.map((a) => a.close()));
  apps = [];
  rmSync(dir, { recursive: true, force: true });
});

const start = async (over: Partial<ServerConfig> = {}) => {
  const cfg: ServerConfig = {
    ...configFromEnv({}),
    host: '127.0.0.1',
    port: 0,
    downloadDir: join(dir, 'downloads'),
    staticDir: join(dir, 'dist'),
    ytDlpBin: process.execPath,
    ytDlpPrefix: [FAKE],
    allowedHosts: ['127.0.0.1'],
    dataDir: '',
    ...over,
  };
  const { mkdirSync } = await import('node:fs');
  mkdirSync(cfg.downloadDir, { recursive: true });
  const app = createApp(cfg);
  apps.push(app);
  await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const call = (path: string, init: RequestInit & { cookie?: string } = {}) => {
    const { cookie, ...rest } = init;
    return fetch(base + path, {
      ...rest,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...rest.headers },
    });
  };
  const post = (path: string, body: unknown, cookie?: string) => call(path, { method: 'POST', body: JSON.stringify(body), cookie });
  const waitDone = async (id: string, cookie?: string) => {
    for (let i = 0; i < 200; i++) {
      const j = await (await call(`/api/jobs/${id}`, { cookie })).json();
      if (j.status !== 'running') return j;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('job did not finish');
  };
  return { app, cfg, base, call, post, waitDone };
};

describe('container server with a fake yt-dlp', () => {
  it('reports health, runs a job, lists and serves the file', async () => {
    const s = await start();
    const health = await (await s.call('/api/health')).json();
    expect(health).toMatchObject({ ok: true, ytDlp: '2026.01.01', authRequired: false, cookiesFile: false });

    const res = await s.post('/api/jobs', { url: 'https://example.com/ok', isAudioOnly: false, videoQuality: '720' });
    expect(res.status).toBe(201);
    const job = await s.waitDone((await res.json()).id);
    expect(job.status).toBe('done');
    expect(job.lines.join('\n')).toContain('height<=720');
    const files = await (await s.call('/api/files')).json();
    expect(files.map((f: { path: string }) => f.path)).toContain('video.txt');
    const file = await s.call('/api/file?path=video.txt');
    expect(await file.text()).toBe('hello');
  });

  it('streams media inline with ranges, and never serves other types or paths outside the folder inline', async () => {
    const s = await start();
    writeFileSync(join(s.cfg.downloadDir, 'song.mp3'), '0123456789');
    writeFileSync(join(s.cfg.downloadDir, 'page.html'), '<script>alert(1)</script>');
    writeFileSync(join(dir, 'secret.mp3'), 'nope');

    const all = await s.call('/api/media?path=song.mp3');
    expect(all.status).toBe(200);
    expect(all.headers.get('content-type')).toBe('audio/mpeg');
    expect(all.headers.get('accept-ranges')).toBe('bytes');
    expect(all.headers.get('content-disposition')).toMatch(/^inline/);
    expect(all.headers.get('x-content-type-options')).toBe('nosniff');
    expect(all.headers.get('content-security-policy')).toBe('sandbox');
    expect(await all.text()).toBe('0123456789');

    const part = await s.call('/api/media?path=song.mp3', { headers: { Range: 'bytes=2-5' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(await part.text()).toBe('2345');
    const tail = await s.call('/api/media?path=song.mp3', { headers: { Range: 'bytes=-3' } });
    expect(await tail.text()).toBe('789');
    const open = await s.call('/api/media?path=song.mp3', { headers: { Range: 'bytes=8-' } });
    expect(await open.text()).toBe('89');
    const bad = await s.call('/api/media?path=song.mp3', { headers: { Range: 'bytes=50-60' } });
    expect(bad.status).toBe(416);
    expect(bad.headers.get('content-range')).toBe('bytes */10');
    expect((await s.call('/api/media?path=song.mp3', { method: 'HEAD' })).status).toBe(200);

    expect((await s.call('/api/media?path=page.html')).status).toBe(415);
    expect((await s.call('/api/media?path=..%2Fsecret.mp3')).status).toBe(404);
    expect((await s.call('/api/media?path=missing.mp3')).status).toBe(404);
    expect((await s.call('/api/media')).status).toBe(415);
  });

  it('media endpoint requires sign-in when a token is set', async () => {
    const s = await start({ authToken: 'correct horse battery' });
    writeFileSync(join(s.cfg.downloadDir, 'song.mp3'), 'x');
    expect((await s.call('/api/media?path=song.mp3')).status).toBe(401);
  });

  it('reports the media files a run produced, in order', async () => {
    const s = await start();
    const { id } = await (await s.post('/api/jobs', { url: 'https://example.com/two-tracks' })).json();
    const job = await s.waitDone(id);
    expect(job.files).toEqual(['1 first.mp3', '2 second.mp3']);
    expect(job.lines[0]).not.toContain('--print-to-file');
  });

  it('marks a failing job as failed with its exit code', async () => {
    const s = await start();
    const { id } = await (await s.post('/api/jobs', { url: 'https://example.com/fail' })).json();
    const job = await s.waitDone(id);
    expect(job).toMatchObject({ status: 'failed', exitCode: 1 });
    const [listed] = await (await s.call('/api/jobs')).json();
    expect(listed.error).toEqual(expect.any(String));
  });

  it("retries when YouTube's bot check blocks a run, then gives up", async () => {
    const s = await start({ retryDelayMs: 0 });
    const run = async (url: string) => {
      const { id } = await (await s.post('/api/jobs', { url })).json();
      return s.waitDone(id);
    };
    const passed = await run('https://example.com/botcheck');
    expect(passed.status).toBe('done');
    expect(passed.lines.join('\n')).toContain('player_client=default,web_safari -- https://example.com/botcheck');

    const blocked = await run('https://example.com/botcheck-always');
    expect(blocked).toMatchObject({ status: 'failed', exitCode: 1 });
    expect(blocked.lines.filter((l: string) => l.startsWith('$ '))).toHaveLength(3);
    expect(blocked.lines.at(-1)).toContain('cookies.txt');
  });

  it('saves a link in the notes after three failed tries, once', async () => {
    const s = await start({ retryDelayMs: 0, dataDir: join(dir, 'data') });
    const run = async (url: string) => {
      const { id } = await (await s.post('/api/jobs', { url })).json();
      return s.waitDone(id);
    };
    const notes = async () => (await (await s.call('/api/notes')).json()).text as string;

    await run('https://example.com/fail');
    await run('https://example.com/fail');
    expect(await notes()).toBe('');
    const third = await run('https://example.com/fail');
    expect(third.lines.at(-1)).toContain('saved in Notes');
    await run('https://example.com/fail');
    expect((await notes()).match(/https:\/\/example\.com\/fail/g)).toHaveLength(1);

    // One run that the bot check blocks already makes three tries.
    await run('https://example.com/botcheck-always');
    expect(await notes()).toContain('https://example.com/botcheck-always (failed 3 times');
  });

  it('cancel works while waiting to retry', async () => {
    const s = await start({ retryDelayMs: 60_000 });
    const { id } = await (await s.post('/api/jobs', { url: 'https://example.com/botcheck' })).json();
    for (let i = 0; i < 100; i++) {
      const j = await (await s.call(`/api/jobs/${id}`)).json();
      if (j.lines.some((l: string) => l.includes('retrying'))) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect((await s.call(`/api/jobs/${id}`, { method: 'DELETE' })).status).toBe(202);
    expect((await s.waitDone(id)).status).toBe('cancelled');
  });

  it('refuses bad input and unknown hosts', async () => {
    const s = await start();
    expect((await s.post('/api/jobs', { url: 'file:///etc/passwd' })).status).toBe(400);
    expect((await s.call('/api/jobs', { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })).status).toBe(415);
    const res = await fetch(`${s.base}/api/health`, { headers: { Origin: 'http://evil.example' } });
    expect(res.status).toBe(403);
  });

  it.skipIf(process.platform === 'win32')('cancel stops the whole process group, not only yt-dlp', async () => {
    const pidFile = join(dir, 'child.pid');
    process.env.FAKE_PID_FILE = pidFile;
    const s = await start();
    const { id } = await (await s.post('/api/jobs', { url: 'https://example.com/sleep' })).json();
    for (let i = 0; i < 100 && !existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
    const grandchild = Number(readFileSync(pidFile, 'utf8'));
    expect(isRunning(grandchild)).toBe(true);
    expect((await s.call(`/api/jobs/${id}`, { method: 'DELETE' })).status).toBe(202);
    const job = await s.waitDone(id);
    expect(job.status).toBe('cancelled');
    for (let i = 0; i < 40 && isRunning(grandchild); i++) await new Promise((r) => setTimeout(r, 50));
    expect(isRunning(grandchild)).toBe(false);
    delete process.env.FAKE_PID_FILE;
  });

  it('keeps job history across restarts and marks interrupted jobs failed', async () => {
    const data = join(dir, 'data');
    const first = await start({ dataDir: data });
    const { id } = await (await first.post('/api/jobs', { url: 'https://example.com/ok' })).json();
    await first.waitDone(id);
    await first.app.close();
    apps = [];
    writeFileSync(
      join(data, 'jobs.json'),
      JSON.stringify([
        ...JSON.parse(readFileSync(join(data, 'jobs.json'), 'utf8')),
        { id: '11111111-1111-1111-1111-111111111111', url: 'https://x.y', status: 'running', startedAt: 1, exitCode: null, lines: ['a'] },
      ]),
    );
    const second = await start({ dataDir: data });
    const list = await (await second.call('/api/jobs')).json();
    expect(list.map((j: { id: string }) => j.id)).toContain(id);
    const interrupted = await (await second.call('/api/jobs/11111111-1111-1111-1111-111111111111')).json();
    expect(interrupted.status).toBe('failed');
    expect(interrupted.lines.at(-1)).toContain('interrupted');
  });

  it('cookies file: only used when mounted and asked for', async () => {
    const none = await start();
    expect((await none.post('/api/jobs', { url: 'https://example.com/ok', useCookiesFile: true })).status).toBe(400);
    const cookies = join(dir, 'cookies.txt');
    writeFileSync(cookies, '# Netscape HTTP Cookie File\n');
    const s = await start({ cookiesFile: cookies });
    expect(await (await s.call('/api/health')).json()).toMatchObject({ cookiesFile: true });
    const { id } = await (await s.post('/api/jobs', { url: 'https://example.com/ok', useCookiesFile: true })).json();
    const job = await s.waitDone(id);
    // yt-dlp rewrites the cookie file it is given, so it gets a private copy that is removed afterwards.
    const used = job.lines.join('\n').match(/--cookies (\S+)/)?.[1] ?? '';
    expect(used).toContain('dlc-cookies-');
    expect(used).not.toBe(cookies);
    expect(existsSync(used)).toBe(false);
  });

  it('sign-in: API locked until the right token, wrong tries are limited', async () => {
    const s = await start({ authToken: 'correct horse battery' });
    expect(await (await s.call('/api/health')).json()).toEqual({ ok: true, authRequired: true, loggedIn: false });
    expect((await s.call('/api/jobs')).status).toBe(401);
    expect((await s.call('/api/files')).status).toBe(401);
    expect((await s.post('/api/login', { token: 'nope' })).status).toBe(401);
    const ok = await s.post('/api/login', { token: 'correct horse battery' });
    expect(ok.status).toBe(200);
    const cookie = (ok.headers.get('set-cookie') ?? '').split(';')[0];
    expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Strict/);
    expect((await s.call('/api/jobs', { cookie })).status).toBe(200);
    expect((await s.call('/api/jobs', { cookie: 'dlc_session=forged' })).status).toBe(401);
    for (let i = 0; i < 4; i++) await s.post('/api/login', { token: 'bad' });
    expect((await s.post('/api/login', { token: 'correct horse battery' })).status).toBe(429);
  });
});

describe('signed extension file', () => {
  it('is served with the type Firefox installs, and is a real 404 when missing', async () => {
    const s = await start();
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(s.cfg.staticDir, { recursive: true });
    writeFileSync(join(s.cfg.staticDir, 'index.html'), '<html></html>');
    expect((await s.call('/send-to-housecast.xpi')).status).toBe(404);
    writeFileSync(join(s.cfg.staticDir, 'send-to-housecast.xpi'), 'x');
    const res = await s.call('/send-to-housecast.xpi', { method: 'HEAD' });
    expect(res.headers.get('content-type')).toBe('application/x-xpinstall');
  });

  it('checks a link without downloading, and keeps a shared history with changes applied on the server', async () => {
    const s = await start({ dataDir: join(dir, 'data'), cookiesFile: join(dir, 'cookies.txt') });
    writeFileSync(join(dir, 'cookies.txt'), '# Netscape HTTP Cookie File\n');

    // link check: only the useful fields come back, and nothing is downloaded
    expect(await (await s.post('/api/linkinfo', { url: 'https://example.com/watch' })).json()).toEqual({
      title: 'A song',
      uploader: 'The Band',
      duration: 215,
    });
    expect(await (await s.post('/api/linkinfo', { url: 'https://example.com/playlist' })).json()).toEqual({
      title: 'Mix',
      uploader: 'DJ',
      count: 3,
    });
    expect(existsSync(join(s.cfg.downloadDir, 'video.txt'))).toBe(false);
    // a sign-in answer is explained, and cookies are tried only when asked for
    const wall = await s.post('/api/linkinfo', { url: 'https://example.com/signin' });
    expect([wall.status, (await wall.json()).error]).toEqual([502, 'The site wants a sign-in. Try with cookies.txt.']);
    expect((await s.post('/api/linkinfo', { url: 'https://example.com/signin', useCookiesFile: true })).status).toBe(200);
    // failures never show the command line or paths
    const failed = await (await s.post('/api/linkinfo', { url: 'https://example.com/fail' })).json();
    expect(failed.error).toBe('Could not read that link.');
    for (const url of ['file:///etc/passwd', 'not a url', '', 42]) expect((await s.post('/api/linkinfo', { url })).status).toBe(400);
    expect((await s.call('/api/linkinfo', { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })).status).toBe(415);

    // history: the server applies each change to its own copy
    const entry = { at: 1, url: 'https://example.com/a', command: 'c', via: 'run', options: { isAudioOnly: true, secret: 'no' } };
    expect((await (await s.call('/api/history')).json()).entries).toEqual([]);
    let list = (await (await s.post('/api/history', { op: 'add', entry })).json()).entries;
    expect(list).toEqual([{ at: 1, url: 'https://example.com/a', command: 'c', via: 'run', options: { isAudioOnly: true } }]);
    await s.post('/api/history', { op: 'info', url: 'https://example.com/a', info: { title: 'Song', uploader: 'Me', duration: 61 } });
    list = (await (await s.post('/api/history', { op: 'pin', url: 'https://example.com/a', command: 'c', pinned: true })).json()).entries;
    expect(list[0]).toMatchObject({ pinned: true, info: { title: 'Song', duration: 61 } });
    expect((await s.post('/api/history', { op: 'bogus' })).status).toBe(400);
    expect((await s.post('/api/history', { op: 'add', entry: { url: 5 } })).status).toBe(400);
    // survives a restart: the file is on disk
    expect(JSON.parse(readFileSync(join(dir, 'data', 'history.json'), 'utf8'))).toHaveLength(1);
    expect((await (await s.post('/api/history', { op: 'remove', url: 'https://example.com/a', command: 'c' })).json()).entries).toEqual([]);
  });

  it('moves a deleted file to a trash folder, out of the list and every playlist, and refuses anything outside', async () => {
    const s = await start({ dataDir: join(dir, 'data') });
    const files = s.cfg.downloadDir;
    mkdirSync(join(files, 'album'), { recursive: true });
    writeFileSync(join(files, 'album', 'one.mp3'), 'one');
    writeFileSync(join(files, 'two.mp3'), 'two');
    writeFileSync(join(dir, 'outside.mp3'), 'secret');
    await s.post('/api/playlists', {
      rev: 0,
      playlists: [
        { id: 'a', name: 'A', items: ['album/one.mp3', 'two.mp3'] },
        { id: 'b', name: 'B', items: ['two.mp3'] },
      ],
    });
    const del = (path: string) => s.call(`/api/file?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
    const listed = async () => ((await (await s.call('/api/files')).json()) as { path: string }[]).map((f) => f.path).sort();
    expect(await listed()).toEqual(['album/one.mp3', 'two.mp3']);

    const res = await del('album/one.mp3');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.removedFromPlaylists).toBe(1);
    expect(body.moved).toMatch(/^\.trash\/\d+-one\.mp3$/);
    expect(readFileSync(join(files, body.moved), 'utf8')).toBe('one'); // kept, not erased
    expect(existsSync(join(files, 'album', 'one.mp3'))).toBe(false);
    expect(await listed()).toEqual(['two.mp3']); // the trash is not listed
    const lists = (await (await s.call('/api/playlists')).json()).playlists;
    expect(lists.map((p: { items: string[] }) => p.items)).toEqual([['two.mp3'], ['two.mp3']]);

    // a name used twice does not overwrite what is in the trash
    writeFileSync(join(files, 'two.mp3'), 'again');
    expect((await del('two.mp3')).status).toBe(200);
    expect(await del('two.mp3')).toMatchObject({ status: 404 }); // already gone
    // nothing outside the downloads folder, nothing already in the trash, nothing that is not there
    for (const path of ['../outside.mp3', '/etc/passwd', `.trash/${body.moved.split('/')[1]}`, 'missing.mp3', ''])
      expect((await del(path)).status).toBe(404);
    expect(existsSync(join(dir, 'outside.mp3'))).toBe(true);
  });
});
