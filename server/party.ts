// The people listening to the live stream: nicknames, emoji reactions, a short chat and song requests. Reached from two sides: the
// listener port (anyone with the secret link, through `events` and `say`) and the signed-in host (`/api/party`).
// Everything lives in memory, except the two switches. Whatever a listener sends is limited in size and rate, kept as
// plain text, and shown with textContent; a request does nothing until the host approves it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import {
  cleanLine,
  isLink,
  isPublicLink,
  MESSAGE_MAX,
  NAME_MAX,
  REQUEST_MAX,
  type PartyMessage,
  type PartySettings,
  type PartyStatus,
  type RequestState,
  type SongRequest,
} from '../lib/party.ts';
import { readJson } from './json.ts';

/** Pages open at once. A little above the 25 who can listen: a page can be open without playing. */
export const PAGES_MAX = 100;
/** How many reactions the page offers. The page owns the pictures: a number is all that travels. */
export const REACTION_COUNT = 6;
const REACT_GAP_MS = 200;
const PAGES_PER_PERSON = 4;
/** People remembered, and for how long after they leave: a phone that drops out keeps its name and its limits. */
const PEOPLE_MAX = 300;
const REMEMBER_MS = 30 * 60_000;
const MESSAGES_KEPT = 40;
const MESSAGE_AGE_MS = 12 * 3600_000;
const REQUESTS_KEPT = 60;
const WAITING_MAX = 30;
const WAITING_PER_PERSON = 3;
const PING_MS = 20_000;

/** At most `count` in `ms`. Each person has their own, and one more for everyone together stops many fake people. */
const limiter = (count: number, ms: number) => {
  const hits: number[] = [];
  return () => {
    const now = Date.now();
    while (hits.length && now - hits[0] > ms) hits.shift();
    if (hits.length >= count) return false;
    hits.push(now);
    return true;
  };
};

interface Person {
  guest: number;
  /** Empty until a nickname is chosen. */
  name: string;
  pages: Set<ServerResponse>;
  seen: number;
  mayTalk: () => boolean;
  mayRename: () => boolean;
  mayAsk: () => boolean;
  mayReact: () => boolean;
  reactedAt: number;
}

interface Asked extends SongRequest {
  /** Who asked; never sent to anyone. */
  key: string;
}

/** A refusal to tell the listener about. */
class Refused extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/** For comparing names: full-width and other look-alike forms of the same letters count as the same. */
const fold = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

const readSettings = (file: string): PartySettings => {
  const on = { chat: true, requests: true, upNext: true };
  try {
    const raw = file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<PartySettings>) : {};
    return { chat: raw.chat !== false, requests: raw.requests !== false, upNext: raw.upNext !== false };
  } catch {
    return on;
  }
};

/** `settingsFile` empty keeps the switches in memory. */
export const createParty = (settingsFile: string) => {
  const people = new Map<string, Person>();
  let messages: PartyMessage[] = [];
  let requests: Asked[] = [];
  let settings = readSettings(settingsFile);
  let lastId = 0;
  let guests = 0;
  const everyoneTalks = limiter(60, 60_000);
  const everyoneRenames = limiter(60, 60_000);
  const everyoneReacts = limiter(40, 1000);
  const everyoneAsks = limiter(30, 10 * 60_000);

  const nameOf = (p: Person) => p.name || `Guest ${p.guest}`;
  const here = () => [...people.values()].filter((p) => p.pages.size > 0);
  const recent = () => messages.filter((m) => Date.now() - m.at < MESSAGE_AGE_MS);

  // ---- to the pages ----
  const write = (page: ServerResponse, event: string, data: unknown) => {
    if (page.writableLength > 512 * 1024) return void page.destroy(); // a page that stopped reading; it reconnects
    page.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const room = (key: string, p: Person) => {
    const now = here();
    return {
      you: { name: nameOf(p), named: Boolean(p.name) },
      people: now.filter((o) => o.name).map((o) => o.name),
      guests: now.filter((o) => !o.name).length,
      ...settings,
      mine: requests.filter((r) => r.key === key).map(({ id, text, state }) => ({ id, text, state })),
    };
  };
  const tellRoom = () => {
    for (const [key, p] of people) for (const page of p.pages) write(page, 'room', room(key, p));
  };
  const chat = () => (settings.chat ? recent() : []);
  const tellChat = () => {
    for (const p of people.values()) for (const page of p.pages) write(page, 'chat', chat());
  };

  const forget = () => {
    const gone = [...people].filter(([, p]) => p.pages.size === 0).sort(([, a], [, b]) => a.seen - b.seen);
    let extra = people.size - PEOPLE_MAX + 1;
    for (const [key, p] of gone) if (extra-- > 0 || Date.now() - p.seen > REMEMBER_MS) people.delete(key);
  };
  // Keeps the connections alive through proxies that close quiet ones.
  const ping = setInterval(() => {
    for (const p of people.values()) for (const page of p.pages) page.write(': ping\n\n');
    forget();
  }, PING_MS);
  ping.unref();

  const add = (from: string, text: string, kind: PartyMessage['kind']) => {
    messages = [...recent(), { id: ++lastId, at: Date.now(), from, text, kind }].slice(-MESSAGES_KEPT);
    tellChat();
  };

  // ---- from the listeners ----
  /** Server-sent events: `room` (who is here, your name, your requests), `chat` (the messages), `reaction` and `station`. */
  const events = (req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) => {
    const refuse = (code: number, text: string) => res.writeHead(code, { ...headers, 'Content-Type': 'text/plain' }).end(text);
    // A random value the page made up for itself: it keeps the name and limits across a dropped connection.
    const key = new URL(req.url ?? '/', 'http://x').searchParams.get('k') ?? '';
    if (!/^[0-9a-f]{32}$/.test(key)) return refuse(400, 'Bad request');
    if (here().reduce((n, p) => n + p.pages.size, 0) >= PAGES_MAX) return refuse(503, 'Too many people');
    let person = people.get(key);
    if (!person) {
      forget();
      const limits = {
        mayTalk: limiter(5, 10_000),
        mayRename: limiter(6, 60_000),
        mayAsk: limiter(5, 10 * 60_000),
        mayReact: limiter(8, 5000),
      };
      person = { guest: ++guests, name: '', pages: new Set(), seen: Date.now(), reactedAt: 0, ...limits };
      people.set(key, person);
    }
    if (person.pages.size >= PAGES_PER_PERSON) return refuse(503, 'Open in too many tabs');
    const p = person;
    res.writeHead(200, {
      ...headers,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    p.pages.add(res);
    res.on('close', () => {
      p.pages.delete(res);
      p.seen = Date.now();
      if (p.pages.size === 0) tellRoom();
    });
    write(res, 'chat', chat());
    tellRoom();
  };

  const rename = (p: Person, raw: unknown) => {
    const name = cleanLine(raw, NAME_MAX);
    if (!/[\p{L}\p{N}\p{S}]/u.test(name)) throw new Refused(400, 'Choose a nickname');
    if (/^(host|thehost|guest\d*)$/.test(fold(name))) throw new Refused(400, 'That nickname is reserved. Choose another.');
    if (name === p.name) return;
    if (!p.mayRename() || !everyoneRenames()) throw new Refused(429, 'Too many changes. Wait a minute.');
    const taken = new Set([...people.values()].filter((o) => o !== p && o.name).map((o) => fold(o.name)));
    let free = name;
    for (let n = 2; taken.has(fold(free)); n++) free = `${name} (${n})`;
    p.name = free;
    tellRoom();
  };

  const talk = (p: Person, raw: unknown) => {
    if (!settings.chat) throw new Refused(403, 'The host has turned the chat off');
    const text = cleanLine(raw, MESSAGE_MAX);
    if (!text) throw new Refused(400, 'Write something first');
    if (!p.mayTalk() || !everyoneTalks()) throw new Refused(429, 'Slow down a little');
    add(nameOf(p), text, 'person');
  };

  const react = (p: Person, e: unknown) => {
    if (!Number.isInteger(e) || (e as number) < 0 || (e as number) >= REACTION_COUNT) throw new Refused(400, 'Bad request');
    const now = Date.now();
    if (now - p.reactedAt < REACT_GAP_MS || !p.mayReact() || !everyoneReacts()) throw new Refused(429, 'Slow down a little');
    p.reactedAt = now;
    for (const o of people.values()) for (const page of o.pages) write(page, 'reaction', { e, n: p.name });
  };

  const ask = (key: string, p: Person, raw: unknown) => {
    if (!settings.requests) throw new Refused(403, 'The host is not taking requests');
    const text = cleanLine(raw, REQUEST_MAX + 1);
    if (text.length < 2) throw new Refused(400, 'Write a song title or paste a link');
    if (text.length > REQUEST_MAX) throw new Refused(400, 'That is too long. Try the song title.');
    if (isLink(text) && !isPublicLink(text)) throw new Refused(400, 'That link cannot be used. Try the song title.');
    const waiting = requests.filter((r) => r.state === 'waiting');
    if (waiting.some((r) => fold(r.text) === fold(text))) throw new Refused(409, 'Somebody already asked for that one');
    if (waiting.filter((r) => r.key === key).length >= WAITING_PER_PERSON)
      throw new Refused(429, `You have ${WAITING_PER_PERSON} requests waiting. Let the host catch up.`);
    if (waiting.length >= WAITING_MAX) throw new Refused(429, 'The request list is full. Try later.');
    if (!p.mayAsk() || !everyoneAsks()) throw new Refused(429, 'Too many requests. Try again in a few minutes.');
    requests.push({ id: ++lastId, at: Date.now(), from: nameOf(p), text, state: 'waiting', key });
    // Only answered ones are dropped to make room; those still waiting are limited above.
    const spare = requests.filter((r) => r.state !== 'waiting' && r.state !== 'downloading');
    const drop = new Set(spare.slice(0, Math.max(0, requests.length - REQUESTS_KEPT)));
    requests = requests.filter((r) => !drop.has(r));
    tellRoom();
  };

  /** POST `{ k, type: 'name' | 'chat' | 'request' | 'react', text }` (for `react`, the number of the emoji), from a page that has `events` open. */
  const say = async (req: IncomingMessage, res: ServerResponse, headers: Record<string, string>) => {
    const reply = (code: number, body: unknown) =>
      res.writeHead(code, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    // JSON only: another site cannot send that without asking first, and is never allowed to.
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return reply(415, { error: 'Content-Type must be application/json' });
    try {
      const body = (await readJson(req, 4096)) as { k?: unknown; type?: unknown; text?: unknown } | null;
      const person = typeof body?.k === 'string' ? people.get(body.k) : undefined;
      if (!person || person.pages.size === 0) throw new Refused(403, 'Not connected. Try again in a moment.');
      if (body?.type === 'name') rename(person, body.text);
      else if (body?.type === 'chat') talk(person, body.text);
      else if (body?.type === 'request') ask(body.k as string, person, body.text);
      else if (body?.type === 'react') react(person, body.text);
      else throw new Refused(400, 'Bad request');
      return reply(200, { ok: true });
    } catch (e) {
      return reply(e instanceof Refused ? e.code : 400, { error: e instanceof Refused ? e.message : 'Bad request' });
    }
  };

  // ---- from the host ----
  const status = (): PartyStatus => {
    const now = here();
    return {
      people: now.filter((p) => p.name).map((p) => p.name),
      guests: now.filter((p) => !p.name).length,
      messages: recent(),
      requests: requests.map(({ id, at, from, text, state }) => ({ id, at, from, text, state })),
      settings,
    };
  };

  return {
    events,
    say,
    status,
    /** Something about the station changed: the pages ask for it now instead of at their next look. */
    stationChanged: () => {
      for (const p of people.values()) for (const page of p.pages) write(page, 'station', 0);
    },
    hostSays: (raw: unknown): boolean => {
      const text = cleanLine(raw, MESSAGE_MAX);
      if (text) add('Host', text, 'host');
      return Boolean(text);
    },
    remove: (id: unknown) => {
      messages = messages.filter((m) => m.id !== id);
      tellChat();
    },
    note: (text: string) => {
      if (settings.chat) add('', text, 'note');
    },
    request: (id: unknown): SongRequest | undefined => requests.find((r) => r.id === id),
    setRequest: (id: number, state: RequestState) => {
      requests = requests.map((r) => (r.id === id ? { ...r, state } : r));
      tellRoom();
    },
    settings: () => settings,
    setSettings: (next: PartySettings) => {
      settings = { chat: next.chat, requests: next.requests, upNext: next.upNext };
      tellRoom();
      tellChat();
      if (!settingsFile) return;
      try {
        mkdirSync(dirname(settingsFile), { recursive: true });
        writeFileSync(`${settingsFile}.tmp`, JSON.stringify(settings));
        renameSync(`${settingsFile}.tmp`, settingsFile);
      } catch (e) {
        console.error('Could not save the party settings:', (e as Error).message);
      }
    },
    /** The link was replaced: everybody is cut off, and what they wrote goes with them. Requests stay with the host. */
    reset: () => {
      for (const p of people.values()) for (const page of p.pages) page.destroy();
      people.clear();
      messages = [];
    },
    close: () => {
      clearInterval(ping);
      for (const p of people.values()) for (const page of p.pages) page.destroy();
    },
  };
};

export type Party = ReturnType<typeof createParty>;
