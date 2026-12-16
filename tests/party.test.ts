import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanLine, isPublicLink } from '../lib/party';
import { configFromEnv, createApp, type App } from '../server/app';
import { LISTENER_PAGE } from '../server/listener-page';
import { REACTION_COUNT } from '../server/party';

const FAKE = resolve(__dirname, 'fixtures/fake-yt-dlp.mjs');
const key = (n: number) => String(n).padStart(32, '0');
const listen = async (s: Server) => {
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

let dir = '';
let app: App;
let host = '';
let open = '';
const pages: AbortController[] = [];

const api = async (path: string, body?: unknown) => {
  const init = body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(`${host}/api/${path}`, init || {});
  return { status: res.status, data: await res.json() };
};
const link = async () => open + (await api('stream')).data.pagePath;

/** A listener with the page open: the latest `room` and `chat` it was sent. */
const visit = async (n: number) => {
  const address = await link();
  const stop = new AbortController();
  pages.push(stop);
  const res = await fetch(`${address}.events?k=${key(n)}`, { signal: stop.signal });
  const seen: { status: number; room?: any; chat?: any; reaction?: any; ended: boolean } = { status: res.status, ended: false }; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (res.ok)
    void (async () => {
      let text = '';
      const decoder = new TextDecoder();
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        text += decoder.decode(chunk, { stream: true });
        const parts = text.split('\n\n');
        text = parts.pop()!;
        for (const part of parts) {
          const m = /^event: (room|chat|reaction)\ndata: (.*)$/.exec(part);
          if (m) seen[m[1] as 'room' | 'chat' | 'reaction'] = JSON.parse(m[2]);
        }
      }
    })()
      .catch(() => undefined)
      .finally(() => (seen.ended = true));
  const say = async (type: string, text: string | number) => {
    const r = await fetch(`${address}.say`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: key(n), type, text }),
    });
    return { status: r.status, error: ((await r.json()) as { error?: string }).error };
  };
  return { seen, say, leave: () => stop.abort() };
};
const until = async (test: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 100; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timed out');
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-party-'));
  app = createApp({
    ...configFromEnv({ DATA_DIR: join(dir, 'data'), DOWNLOAD_DIR: dir }),
    ytDlpBin: process.execPath,
    ytDlpPrefix: [FAKE],
    icecastUrl: 'http://127.0.0.1:9',
    icecastPassword: 'pw',
  });
  host = await listen(app.server);
  open = await listen(app.listener!);
});
afterEach(async () => {
  pages.splice(0).forEach((p) => p.abort());
  await app.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('what listeners type', () => {
  it('becomes one plain line', () => {
    expect(cleanLine('  a\n\tb\u202e\u200b  c ', 80)).toBe('a b c');
    expect(cleanLine('👍'.repeat(5), 3)).toBe('👍👍👍');
    expect(cleanLine({ x: 1 }, 5)).toBe('');
  });

  it('is only a usable link when it points at a public host name', () => {
    for (const ok of ['https://youtu.be/abc', 'http://music.example.com/x?y=1']) expect(isPublicLink(ok)).toBe(true);
    for (const bad of [
      'http://localhost/x',
      'http://icecast/admin',
      'http://192.168.1.1/',
      'http://2130706433/',
      'http://[::1]/',
      'http://nas.local/',
      'http://host.docker.internal/',
      'http://example.com:8080/',
      'http://u:p@example.com/',
      'file:///etc/passwd',
      'a title',
    ])
      expect(isPublicLink(bad)).toBe(false);
  });
});

describe('listeners together', () => {
  it('shows who is here by nickname, keeps names apart and reserves the host', async () => {
    const ann = await visit(1);
    await until(() => ann.seen.room);
    expect(ann.seen.room).toMatchObject({ you: { name: 'Guest 1', named: false }, people: [], guests: 1 });
    expect((await ann.say('name', ' Ann ')).status).toBe(200);
    const other = await visit(2);
    await other.say('name', 'ANN');
    await until(() => other.seen.room?.you.named);
    expect(other.seen.room.you.name).toBe('ANN (2)');
    expect((await other.say('name', 'Ｈost')).status).toBe(400); // full-width H
    await until(() => ann.seen.room.people.length === 2);
    other.leave();
    await until(() => ann.seen.room.people.length === 1);

    // A dropped connection gets its name back.
    const again = await visit(2);
    await until(() => again.seen.room);
    expect(again.seen.room.you.name).toBe('ANN (2)');
    expect(JSON.stringify(again.seen.room)).not.toContain(key(1)); // keys of others never leave the server
  });

  it('passes messages round, limits how fast, and lets the host answer, remove and switch off', async () => {
    const ann = await visit(1);
    const bob = await visit(2);
    await ann.say('chat', '<b>hi</b>');
    await until(() => bob.seen.chat?.length === 1);
    expect(bob.seen.chat[0]).toMatchObject({ from: 'Guest 1', text: '<b>hi</b>', kind: 'person' });
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await ann.say('chat', `${i}`)).status);
    expect(codes).toEqual([200, 200, 200, 200, 429, 429]);

    const { data } = await api('party', { action: 'say', text: 'Welcome' });
    expect(data.messages.at(-1)).toMatchObject({ from: 'Host', kind: 'host' });
    await api('party', { action: 'delete', id: bob.seen.chat[0].id });
    await until(() => bob.seen.chat.at(-1)?.kind === 'host' && bob.seen.chat[0].text === '0');

    await api('party', { action: 'settings', settings: { chat: false, requests: true, upNext: true } });
    await until(() => bob.seen.room.chat === false && bob.seen.chat.length === 0);
    expect((await bob.say('chat', 'x')).status).toBe(403);
  });

  it('floats reactions to everyone, as a number the page knows, within limits', async () => {
    expect(/const EMOJI = \[(.*)\]/.exec(LISTENER_PAGE)![1].split(',')).toHaveLength(REACTION_COUNT);
    const ann = await visit(1);
    const bob = await visit(2);
    await ann.say('name', 'Ann <b>');
    expect((await ann.say('react', 2)).status).toBe(200);
    await until(() => ann.seen.reaction && bob.seen.reaction);
    expect(bob.seen.reaction).toEqual({ e: 2, n: 'Ann <b>' });
    expect((await ann.say('react', 3)).status).toBe(429); // too soon after the last one
    for (const bad of [REACTION_COUNT, -1, 1.5, 'x']) expect((await bob.say('react', bad)).status).toBe(400);
  });

  it('downloads a request only once the host approves it, into the chosen playlist', async () => {
    await api('playlists', { rev: 0, playlists: [{ id: 'p', name: 'Mix', items: [] }] });
    const ann = await visit(1);
    expect((await ann.say('request', 'http://192.168.1.1/x.mp3')).status).toBe(400);
    expect((await ann.say('request', 'two-tracks song')).status).toBe(200);
    const bob = await visit(2);
    expect((await bob.say('request', 'Two-Tracks  song')).status).toBe(409);
    expect((await bob.say('request', 'https://example.com/fail')).status).toBe(200);
    expect(app.jobs.size).toBe(0);
    await until(() => ann.seen.room.mine.length === 1 && bob.seen.room?.mine.length === 1);
    expect(bob.seen.room.mine.map((m: { text: string }) => m.text)).toEqual(['https://example.com/fail']); // only their own

    const { data } = await api('party');
    const [song, broken] = data.requests;
    expect((await api('party', { action: 'approve', id: song.id, text: song.text, playlistId: 'nope' })).status).toBe(400);
    expect((await api('party', { action: 'approve', id: song.id, text: 'http://localhost/', playlistId: 'p' })).status).toBe(400);
    expect((await api('party', { action: 'approve', id: song.id, text: song.text, playlistId: 'p' })).status).toBe(200);
    expect((await api('party', { action: 'approve', id: song.id, text: song.text, playlistId: 'p' })).status).toBe(409);
    await until(() => ann.seen.room.mine[0].state === 'added');
    const job = [...app.jobs.values()][0];
    expect(job.lines[0]).toContain('--no-playlist --playlist-items 1');
    expect(job.lines[0]).toMatch(/-- ytsearch1:two-tracks song$/);
    expect((await api('playlists')).data).toMatchObject({ rev: 2, playlists: [{ items: ['1 first.mp3'] }] });
    expect(ann.seen.chat.at(-1)).toMatchObject({ kind: 'note', text: "Guest 1's request was added: 1 first" });

    await api('party', { action: 'approve', id: broken.id, text: broken.text, playlistId: 'p' });
    await until(() => bob.seen.room.mine[0].state === 'failed'); // and can still be declined
    expect((await api('party', { action: 'decline', id: broken.id })).data.requests[1].state).toBe('declined');
  });

  it('is closed to anyone without the link, an open page or JSON, and a new link cuts everybody off', async () => {
    const ann = await visit(1);
    const address = await link();
    const post = (url: string, type = 'application/json', k = key(1)) =>
      fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ k, type: 'chat', text: 'x' }) });
    expect((await post(`${open}/listen/wrong.say`)).status).toBe(404);
    expect((await post(address)).status).toBe(404);
    expect((await post(`${address}.say`, 'text/plain')).status).toBe(415);
    expect((await post(`${address}.say`, 'application/json', key(9))).status).toBe(403);
    expect((await fetch(`${address}.events?k=short`)).status).toBe(400);
    expect((await fetch(`${open}/api/party`)).status).toBe(404);

    await ann.say('chat', 'old');
    await api('stream', { action: 'newLink' });
    await until(() => ann.seen.ended);
    expect((await ann.say('chat', 'x').catch(() => ({ status: 404 }))).status).toBe(404);
    expect((await api('party')).data).toMatchObject({ people: [], guests: 0, messages: [] });
  });

  it('limits how many pages can be open', async () => {
    const same = await Promise.all([1, 1, 1, 1, 1].map(visit));
    expect(same.map((v) => v.seen.status).sort()).toEqual([200, 200, 200, 200, 503]);
  });
});
