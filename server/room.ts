// The listener page's "room": who is here (an optional nickname each) and emoji reactions that float up on everyone's
// screen. Server-sent events carry things to the pages; two tiny POSTs carry a reaction or a nickname back. Nothing is
// stored or logged, and the only text a listener can send is a short nickname that pages write with `textContent`.
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** How many reactions the page offers. The page owns the pictures: a number is all that travels. */
export const REACTION_COUNT = 6;
export const VIEWERS_MAX = 100;
export const NAME_MAX = 20;
const NAMES_SHOWN = 8;
const BODY_MAX = 512;
const BEAT_MS = 20_000;
/** One viewer may send this many reactions in a window, and no two closer than the gap. */
const REACT_MAX = 8;
const REACT_WINDOW_MS = 5_000;
const REACT_GAP_MS = 200;
/** Across the whole room, so a crowd cannot flood the pages. */
const ROOM_REACT_PER_SECOND = 40;

interface Viewer {
  res: ServerResponse;
  name: string;
  recent: number[];
  renamedAt: number;
}

/** A nickname as shown: no control, format or line characters, one space between words, at most NAME_MAX characters. */
export const cleanName = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  const text = raw
    .normalize('NFC')
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\p{Zs}+/gu, ' ')
    .trim();
  return [...text].slice(0, NAME_MAX).join('').trim();
};

export type RoomPart = 'events' | 'react' | 'name';

export const createRoom = (now: () => number = Date.now) => {
  const viewers = new Map<string, Viewer>();
  let second = { at: 0, count: 0 };

  const send = (res: ServerResponse, event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const broadcast = (event: string, data: unknown) => {
    for (const v of viewers.values()) send(v.res, event, data);
  };
  const announce = () => {
    const names = [...viewers.values()].map((v) => v.name).filter(Boolean);
    broadcast('presence', { here: viewers.size, names: names.slice(0, NAMES_SHOWN) });
  };

  const readJson = (req: IncomingMessage): Promise<Record<string, unknown> | undefined> =>
    new Promise((ok) => {
      if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return ok(undefined);
      let size = 0;
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > BODY_MAX) return ok(undefined); // answered below; the connection is closed after the answer
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          ok(body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined);
        } catch {
          ok(undefined);
        }
      });
      req.on('error', () => ok(undefined));
    });

  const open = (req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) => {
    if (viewers.size >= VIEWERS_MAX) return res.writeHead(503, headers).end('The room is full');
    const id = randomBytes(9).toString('base64url');
    res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    viewers.set(id, { res, name: '', recent: [], renamedAt: 0 });
    send(res, 'hello', { id, reactions: REACTION_COUNT });
    announce();
    const beat = setInterval(() => res.write(': ping\n\n'), BEAT_MS);
    req.on('close', () => {
      clearInterval(beat);
      if (viewers.delete(id)) announce();
    });
  };

  const react = (v: Viewer, e: unknown): number => {
    if (!Number.isInteger(e) || (e as number) < 0 || (e as number) >= REACTION_COUNT) return 400;
    const t = now();
    v.recent = v.recent.filter((at) => t - at < REACT_WINDOW_MS);
    if (v.recent.length >= REACT_MAX || (v.recent.length && t - v.recent[v.recent.length - 1] < REACT_GAP_MS)) return 429;
    if (t - second.at >= 1000) second = { at: t, count: 0 };
    if (second.count >= ROOM_REACT_PER_SECOND) return 429;
    second.count += 1;
    v.recent.push(t);
    broadcast('reaction', { e, n: v.name });
    return 204;
  };

  /** POST `.react` `{ id, e }` or `.name` `{ id, name }`: answers 204, or says why not. */
  const post = async (part: 'react' | 'name', req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) => {
    const body = await readJson(req);
    if (!body) return res.writeHead(400, { ...headers, Connection: 'close' }).end('Send JSON');
    const v = typeof body.id === 'string' ? viewers.get(body.id) : undefined;
    if (!v) return res.writeHead(404, headers).end('Not in the room');
    let code = 204;
    if (part === 'react') code = react(v, body.e);
    else {
      const t = now();
      if (t - v.renamedAt < 500) code = 429;
      else {
        v.renamedAt = t;
        v.name = cleanName(body.name);
        announce();
      }
    }
    res.writeHead(code, headers).end();
  };

  return {
    /** Answers one request for `part`; the caller has already matched the secret address and the method. */
    serve: (part: RoomPart, req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) =>
      part === 'events' ? open(req, res, headers) : void post(part, req, res, headers),
    /** Everyone out (a new link was made). */
    closeAll: () => {
      for (const v of viewers.values()) v.res.destroy();
      viewers.clear();
    },
    size: () => viewers.size,
  };
};

export type Room = ReturnType<typeof createRoom>;
