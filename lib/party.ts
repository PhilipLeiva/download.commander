// What listeners of the live stream can do together: nicknames, a short chat and song requests.
// Types and checks shared by the server (server/party.ts) and the Party tab; no DOM and no Node here.

export const NAME_MAX = 24;
export const MESSAGE_MAX = 280;
export const REQUEST_MAX = 200;

export interface PartyMessage {
  id: number;
  /** ms since epoch */
  at: number;
  from: string;
  text: string;
  /** `note` is written by the server itself, such as "Added: ..." */
  kind: 'person' | 'host' | 'note';
}

export type RequestState = 'waiting' | 'downloading' | 'added' | 'declined' | 'failed';

export interface SongRequest {
  id: number;
  at: number;
  from: string;
  text: string;
  state: RequestState;
}

export interface PartySettings {
  chat: boolean;
  requests: boolean;
  /** Show listeners what plays next. */
  upNext: boolean;
}

/** What the host sees. Listeners get the same without the requests of others. */
export interface PartyStatus {
  /** Nicknames of those with the page open now. */
  people: string[];
  /** How many more have it open without a nickname. */
  guests: number;
  messages: PartyMessage[];
  requests: SongRequest[];
  settings: PartySettings;
}

export type PartyCommand =
  | { action: 'say'; text: string }
  | { action: 'delete' | 'decline'; id: number }
  | { action: 'settings'; settings: PartySettings }
  | { action: 'approve'; id: number; text: string; playlistId: string };

/** One line of plain text: no control characters, and none of the marks that reorder or hide the text around them. */
export const cleanLine = (raw: unknown, max: number): string =>
  typeof raw === 'string'
    ? [
        ...raw
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
          .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
          .replace(/(\p{M}{3})\p{M}+/gu, '$1')
          .trim()
          .replace(/\s+/g, ' '),
      ]
        .slice(0, max)
        .join('')
        .trim()
    : '';

/** Is this a link rather than a title? */
export const isLink = (text: string) => /^https?:\/\/\S+$/i.test(text);

/**
 * A link to a public host name. Requests come from strangers, so one that names this machine or the network around it
 * (an address, `localhost`, a container name) is refused instead of being fetched by the server.
 */
export const isPublicLink = (text: string): boolean => {
  if (!isLink(text)) return false;
  try {
    const { hostname, username, port } = new URL(text);
    const host = hostname.toLowerCase().replace(/\.$/, '');
    return (
      !username && !port && /\.[a-z][a-z0-9-]+$/.test(host) && !/(^|\.)(localhost|local|internal|lan|home|intranet|test|arpa)$/.test(host)
    );
  } catch {
    return false;
  }
};
