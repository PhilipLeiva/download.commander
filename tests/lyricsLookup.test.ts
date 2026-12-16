import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { rankLyrics } from '../lib/lyricsLookup';
import { configFromEnv, createApp, type App } from '../server/app';
import { DEFAULT_SOURCES } from '../server/lookup';
import { parseLyricsLookup } from '../server/lyricsLookup';

const port = (s: Server) => (s.address() as AddressInfo).port;
const listen = (s: Server) => new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));

describe('lyrics lookup input and ranking', () => {
  it('accepts a title with an optional artist and length, and refuses the rest', () => {
    expect(parseLyricsLookup({ artist: ' A ', title: ' T ', duration: 200.5 })).toEqual({ artist: 'A', title: 'T', duration: 200.5 });
    expect(parseLyricsLookup({ title: 'T', duration: -3 }).duration).toBeUndefined();
    expect(parseLyricsLookup({ title: 'T', duration: 'x' }).duration).toBeUndefined();
    for (const bad of [null, {}, { title: ' ' }, { title: 5 }, { title: 'x'.repeat(201) }, { title: 'T', artist: 7 }]) {
      expect(() => parseLyricsLookup(bad)).toThrow();
    }
  });
  it('puts the recording of the right length first, then title and artist', () => {
    const row = (title: string, artist: string, duration: number, synced?: string) => ({
      source: 'LRCLIB' as const,
      title,
      artist,
      duration,
      synced,
      plain: 'x',
    });
    const ranked = rankLyrics('Band', 'Song', 200, [row('Other', 'Band', 200), row('Song', 'Band', 260), row('Song', 'Band', 201)]);
    expect(ranked.map((r) => [r.title, r.duration])).toEqual([
      ['Song', 201],
      ['Other', 200],
      ['Song', 260],
    ]);
    expect(ranked[0]).toMatchObject({ titleMatches: true, artistMatches: true, durationMatches: true });
    expect(ranked[2].durationMatches).toBe(false);
  });
});

describe('lyrics endpoints', () => {
  let fake: Server;
  let app: App;
  let base: string;
  let dir: string;
  const asked: string[] = [];
  const post = (path: string, body: unknown, type = 'application/json') =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-lyr-'));
    writeFileSync(join(dir, 'song.mp3'), 'x');
    writeFileSync(join(dir, 'other.mp3'), 'x');
    fake = createServer((req, res) => {
      asked.push(decodeURIComponent((req.url ?? '').replaceAll('+', ' ')));
      if (req.url?.includes('boom')) return res.writeHead(500).end();
      res.end(
        JSON.stringify([
          {
            trackName: 'Song',
            artistName: 'Band',
            albumName: 'LP',
            duration: 200.4,
            plainLyrics: 'one\r\ntwo',
            syncedLyrics: '[00:01.00]one\n[00:02.00]two',
          },
          { trackName: 'Song', artistName: 'Band', instrumental: true, plainLyrics: 'nope' },
          { trackName: 'Song', artistName: 'Band', plainLyrics: null, syncedLyrics: null },
          { trackName: 'Song (Live)', artistName: 'Band', duration: 300, plainLyrics: 'live words' },
          { trackName: 'Song', artistName: 'Band', plainLyrics: 'x'.repeat(20_001) },
          'junk',
        ]),
      );
    });
    await listen(fake);
    app = createApp({
      ...configFromEnv({}),
      downloadDir: dir,
      allowedHosts: ['127.0.0.1'],
      dataDir: '',
      lookupSources: { ...DEFAULT_SOURCES, lrclib: `http://127.0.0.1:${port(fake)}/search` },
    });
    await listen(app.server);
    base = `http://127.0.0.1:${port(app.server)}`;
  });
  afterAll(async () => {
    await app.close();
    fake.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('asks LRCLIB with the cleaned title and artist, and keeps only usable, ranked answers', async () => {
    const res = await post('/api/lyrics-lookup', { artist: 'Band', title: 'Band - Song (Official Video)', duration: 200 });
    const body = await res.json();
    expect(asked[0]).toBe('/search?track_name=Song&artist_name=Band');
    expect(body.unavailable).toBe(false);
    expect(body.candidates.map((c: { title: string }) => c.title)).toEqual(['Song', 'Song (Live)']);
    expect(body.candidates[0]).toMatchObject({
      plain: 'one\ntwo',
      synced: '[00:01.00]one\n[00:02.00]two',
      durationMatches: true,
      duration: 200,
    });
    expect(body.candidates[1].synced).toBeUndefined();
  });
  it('says the source is unavailable instead of failing, and checks its input', async () => {
    expect(await (await post('/api/lyrics-lookup', { title: 'boom' })).json()).toEqual({ candidates: [], unavailable: true });
    expect((await post('/api/lyrics-lookup', { title: '' })).status).toBe(400);
    expect((await post('/api/lyrics-lookup', { title: 'x' }, 'text/plain')).status).toBe(415);
  });
  it('saves timed lyrics beside a track once, and never over an existing file', async () => {
    const lrc = '[00:01.00]one\r\n[00:02.00]two';
    const res = await post('/api/lyrics?path=song.mp3', { lrc });
    expect([res.status, await res.json()]).toEqual([201, { name: 'song.lrc' }]);
    expect(readFileSync(join(dir, 'song.lrc'), 'utf8')).toBe('[00:01.00]one\n[00:02.00]two\n');
    expect((await post('/api/lyrics?path=song.mp3', { lrc })).status).toBe(409);
    expect(readFileSync(join(dir, 'song.lrc'), 'utf8')).toContain('one');
    const get = await (await fetch(`${base}/api/lyrics?path=song.mp3`)).json();
    expect(get).toMatchObject({ kind: 'lrc', name: 'song.lrc' });
  });
  it('refuses lyrics that are not timed, odd paths and other content types', async () => {
    expect((await post('/api/lyrics?path=other.mp3', { lrc: 'just words' })).status).toBe(400);
    expect((await post('/api/lyrics?path=other.mp3', { lrc: 5 })).status).toBe(400);
    expect((await post('/api/lyrics?path=other.mp3', { lrc: '[00:01.00]a\0b' })).status).toBe(400);
    expect((await post('/api/lyrics?path=..%2Fother.mp3', { lrc: '[00:01.00]a' })).status).toBe(404);
    expect((await post('/api/lyrics?path=missing.mp3', { lrc: '[00:01.00]a' })).status).toBe(404);
    expect((await post('/api/lyrics?path=other.mp3', { lrc: '[00:01.00]a' }, 'text/plain')).status).toBe(415);
    expect((await post('/api/lyrics?path=song.lrc', { lrc: '[00:01.00]a' })).status).toBe(415);
  });
});
