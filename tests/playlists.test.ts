import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addToPlaylist, createPlaylist, parsePlaylists, renamePlaylist, type Playlist } from '../lib/playlists';
import { configFromEnv, createApp, type App } from '../server/app';

const ok = (v: Playlist[] | string) => {
  if (typeof v === 'string') throw new Error(v);
  return v;
};

describe('playlist changes', () => {
  const one = ok(createPlaylist('a', '  Road   trip 🚗 ')([]));

  it('keeps custom names, tidied, and refuses empty, long or repeated ones', () => {
    expect(one[0].name).toBe('Road trip 🚗');
    expect(createPlaylist('b', '  ')(one)).toMatch(/name/i);
    expect(createPlaylist('b', 'x'.repeat(81))(one)).toMatch(/80/);
    expect(createPlaylist('b', 'ROAD trip 🚗')(one)).toMatch(/already exists/);
    expect(ok(renamePlaylist('a', 'road trip 🚗')(one))[0].name).toBe('road trip 🚗');
  });
  it('lists a file once', () => {
    const added = ok(addToPlaylist('a', 'x.mp3')(one));
    expect(ok(addToPlaylist('a', 'x.mp3')(added))[0].items).toEqual(['x.mp3']);
  });
  it('rejects paths outside the downloads folder and files that cannot play', () => {
    for (const item of ['../x.mp3', '/etc/x.mp3', 'x.html'])
      expect(parsePlaylists([{ id: 'a', name: 'n', items: [item] }])).toBeUndefined();
  });
});

describe('/api/playlists', () => {
  let app: App | undefined;
  let dir = '';
  const start = async () => {
    dir ||= mkdtempSync(join(tmpdir(), 'dlc-playlists-'));
    app = createApp(configFromEnv({ DATA_DIR: dir, DOWNLOAD_DIR: dir }));
    await new Promise<void>((done) => app!.server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/playlists`;
    return {
      get: async () => (await fetch(url)).json(),
      post: (body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    };
  };
  afterEach(async () => {
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('saves across restarts and refuses stale or invalid saves', async () => {
    let api = await start();
    const playlists = [{ id: 'a', name: 'Mix', items: ['x.mp3'] }];
    expect((await api.post({ playlists, rev: 0 })).status).toBe(200);
    expect((await api.post({ playlists: [], rev: 0 })).status).toBe(409);
    expect((await api.post({ playlists: [{ id: 'a' }], rev: 1 })).status).toBe(400);
    await app!.close();
    api = await start();
    expect(await api.get()).toEqual({ playlists, rev: 1 });
  });
});
