import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { configFromEnv, createApp, type App } from '../server/app';
import { cleanName, NAME_MAX, REACTION_COUNT } from '../server/room';

const port = (s: Server) => (s.address() as AddressInfo).port;
const listen = (s: Server) => new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));

interface Event {
  event: string;
  data: Record<string, unknown>;
}

/** One listener's event stream: what has arrived so far, and a way to wait for the next of a kind. */
const watch = (url: string) =>
  new Promise<{ events: Event[]; next: (kind: string, after?: number) => Promise<Event>; res: IncomingMessage; close: () => void }>(
    (ok, fail) => {
      const events: Event[] = [];
      const req = get(url, (res) => {
        let buffer = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          buffer += chunk;
          for (let i = buffer.indexOf('\n\n'); i >= 0; i = buffer.indexOf('\n\n')) {
            const block = buffer.slice(0, i);
            buffer = buffer.slice(i + 2);
            const event = /^event: (.*)$/m.exec(block)?.[1];
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (event && data) events.push({ event, data: JSON.parse(data) });
          }
        });
        const next = async (kind: string, after = 0) => {
          for (let i = 0; i < 50; i++) {
            const found = events.slice(after).find((e) => e.event === kind);
            if (found) return found;
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error(`no ${kind} event`);
        };
        ok({ events, next, res, close: () => req.destroy() });
      });
      req.on('error', fail);
    },
  );

let app: App | undefined;
let dir = '';
afterEach(async () => {
  await app?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('cleanName', () => {
  it('keeps names short, plain and on one line', () => {
    expect(cleanName('  Sam   Lee ')).toBe('Sam Lee');
    expect(cleanName('a‮b\u0000c\nd​e')).toBe('abcde');
    expect([...cleanName('x'.repeat(100))]).toHaveLength(NAME_MAX);
    expect(cleanName('\u{1F600}'.repeat(30))).toBe('\u{1F600}'.repeat(NAME_MAX));
    expect([cleanName(5), cleanName(null), cleanName({})]).toEqual(['', '', '']);
  });
});

describe('room', () => {
  it('shows who is here and floats reactions to everyone, within limits', async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-room-'));
    app = createApp({ ...configFromEnv({ DATA_DIR: dir, DOWNLOAD_DIR: dir }), icecastUrl: 'http://127.0.0.1:1', icecastPassword: 'pw' });
    await listen(app.server);
    await listen(app.listener!);
    const status = await (await fetch(`http://127.0.0.1:${port(app.server)}/api/stream`)).json();
    const open = `http://127.0.0.1:${port(app.listener!)}`;
    const base = open + status.pagePath;
    const post = (part: string, body: unknown, type = 'application/json') =>
      fetch(`${base}.${part}`, {
        method: 'POST',
        headers: { 'Content-Type': type },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });

    const ann = await watch(`${base}.events`);
    const hello = (await ann.next('hello')).data as { id: string; reactions: number };
    expect(hello.reactions).toBe(REACTION_COUNT);
    expect((await ann.next('presence')).data).toEqual({ here: 1, names: [] });

    const bob = await watch(`${base}.events`);
    const bobId = ((await bob.next('hello')).data as { id: string }).id;
    expect(bobId).not.toBe(hello.id);
    await until(() => ann.events.filter((e) => e.event === 'presence').length >= 2);
    expect(ann.events.at(-1)!.data).toEqual({ here: 2, names: [] });

    // names are cleaned on the way in, and shown to everyone
    expect((await post('name', { id: hello.id, name: '  Ann‮   <b>x</b> ' })).status).toBe(204);
    await until(() => (bob.events.at(-1)!.data as { names: string[] }).names?.length === 1);
    expect(bob.events.at(-1)!.data).toEqual({ here: 2, names: ['Ann <b>x</b>'] });

    // a reaction reaches both, carrying the sender's name and only a number
    const seen = bob.events.length;
    expect((await post('react', { id: hello.id, e: 2 })).status).toBe(204);
    expect((await bob.next('reaction', seen)).data).toEqual({ e: 2, n: 'Ann <b>x</b>' });
    expect((await ann.next('reaction')).data).toEqual({ e: 2, n: 'Ann <b>x</b>' });

    // limits and bad input
    expect((await post('react', { id: hello.id, e: 3 })).status).toBe(429); // too soon after the last one
    expect((await post('react', { id: bobId, e: REACTION_COUNT })).status).toBe(400);
    expect((await post('react', { id: bobId, e: 'x' })).status).toBe(400);
    expect((await post('react', { id: 'nope', e: 1 })).status).toBe(404);
    expect((await post('react', '{"id": 1', 'application/json')).status).toBe(400);
    expect((await post('react', { id: bobId, e: 1 }, 'text/plain')).status).toBe(400);
    expect((await post('react', 'x'.repeat(2000))).status).toBe(400);
    expect((await fetch(`${base}.react`)).status).toBe(404); // GET is not how you react
    expect((await fetch(`${open}/listen/wrong.events`)).status).toBe(404);
    expect(
      (await fetch(`${open}/listen/wrong.react`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } })).status,
    ).toBe(404);

    // leaving updates the count
    const before = ann.events.length;
    bob.close();
    expect((await ann.next('presence', before)).data).toEqual({ here: 1, names: ['Ann <b>x</b>'] });

    // a new link ends every stream
    const ended = new Promise((ok) => ann.res.on('close', ok));
    await fetch(`http://127.0.0.1:${port(app.server)}/api/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'newLink' }),
    });
    await ended;
    expect((await fetch(`${base}.events`)).status).toBe(404);
  });
});

const until = async (test: () => boolean) => {
  for (let i = 0; i < 50; i++) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('timed out');
};
