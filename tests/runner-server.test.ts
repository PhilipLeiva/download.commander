import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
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
    expect((await s.call('/send-to-download-commander.xpi')).status).toBe(404);
    writeFileSync(join(s.cfg.staticDir, 'send-to-download-commander.xpi'), 'x');
    const res = await s.call('/send-to-download-commander.xpi', { method: 'HEAD' });
    expect(res.headers.get('content-type')).toBe('application/x-xpinstall');
  });
});
