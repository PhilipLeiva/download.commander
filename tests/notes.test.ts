import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { configFromEnv, createApp, type App } from '../server/app';
import { NOTES_MAX_CHARS, findLinks } from '../lib/notes';

describe('findLinks', () => {
  it('finds web links once each, without surrounding punctuation', () => {
    const text =
      'See https://a.example/x, (http://b.example/y). https://en.wikipedia.org/wiki/A_(b) https://a.example/x javascript:alert(1)';
    expect(findLinks(text)).toEqual(['https://a.example/x', 'http://b.example/y', 'https://en.wikipedia.org/wiki/A_(b)']);
  });
});

describe('/api/notes', () => {
  let dir: string;
  let app: App | undefined;
  afterEach(async () => {
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const start = async (dataDir: boolean, authToken = '') => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-notes-'));
    app = createApp({ ...configFromEnv({}), allowedHosts: ['127.0.0.1'], dataDir: dataDir ? dir : '', authToken });
    await new Promise<void>((ok) => app!.server.listen(0, '127.0.0.1', ok));
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/notes`;
    const save = (body: unknown) =>
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { url, save, read: async () => (await fetch(url)).json() };
  };

  it('keeps the text in the data folder and refuses a stale save', async () => {
    const s = await start(true);
    expect(await s.read()).toEqual({ text: '', rev: 0 });
    const long = 'é\n'.repeat(NOTES_MAX_CHARS / 2);
    expect(await (await s.save({ text: long, rev: 0 })).json()).toEqual({ rev: 1 });
    expect((await s.save({ text: 'stale', rev: 0 })).status).toBe(409);
    expect(await s.read()).toEqual({ text: long, rev: 1 });
    expect(JSON.parse(readFileSync(join(dir, 'notes.json'), 'utf8')).rev).toBe(1);
    expect((await s.save({ text: `${long}x`, rev: 1 })).status).toBe(400);
    expect((await s.save({ rev: 1 })).status).toBe(400);
  });
  it('never overwrites a notes file it cannot read', async () => {
    const s = await start(true);
    writeFileSync(join(dir, 'notes.json'), '{broken');
    expect((await fetch(s.url)).status).toBe(500);
    expect((await s.save({ text: 'x', rev: 0 })).status).toBe(500);
    expect(readFileSync(join(dir, 'notes.json'), 'utf8')).toBe('{broken');
  });
  it('answers 404 without a data folder and 401 without sign-in', async () => {
    expect((await fetch((await start(false)).url)).status).toBe(404);
    await app!.close();
    rmSync(dir, { recursive: true, force: true });
    expect((await fetch((await start(true, 'secret-token')).url)).status).toBe(401);
  });
});
