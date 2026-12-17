// "Check link": ask yt-dlp what a link is (title, uploader, length) without downloading anything.
import { execFile } from 'node:child_process';
import { cleanInfo, type LinkInfo } from '../lib/history.ts';

const TIMEOUT_MS = 40_000;
const MAX_JSON = 20 * 1024 * 1024;

/** The few fields worth keeping from yt-dlp's (large) JSON. A playlist or channel reports how many items it lists. */
export const summariseLink = (json: unknown): LinkInfo | undefined => {
  if (typeof json !== 'object' || json === null) return undefined;
  const j = json as Record<string, unknown>;
  const entries = Array.isArray(j.entries) ? j.entries.length : undefined;
  const count = typeof j.playlist_count === 'number' ? j.playlist_count : entries;
  const uploader = [j.uploader, j.channel, j.creator, j.artist].find((v) => typeof v === 'string' && v.trim());
  return cleanInfo({
    title: j.title,
    uploader,
    duration: j.duration,
    count: j._type === 'playlist' || entries !== undefined ? count : undefined,
  });
};

/** Where the site keeps its picture of the link: its own choice, else the largest listed, else the first item's. */
export const pictureOf = (json: unknown): string | undefined => {
  if (typeof json !== 'object' || json === null) return undefined;
  const j = json as Record<string, unknown>;
  const listed = Array.isArray(j.thumbnails) ? (j.thumbnails as ({ url?: unknown } | null)[]).map((t) => t?.url) : [];
  const found = [j.thumbnail, ...listed.reverse()].find((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
  return (found as string | undefined) ?? (Array.isArray(j.entries) ? pictureOf(j.entries[0]) : undefined);
};

export interface LinkQuery {
  bin: string;
  prefix: string[];
  url: string;
  cookiesFile?: string;
}

/** Throws with a short message that is safe to show: never the command line, which may name a cookies file. */
export const lookupLink = ({ bin, prefix, url, cookiesFile }: LinkQuery): Promise<{ info: LinkInfo; picture?: string }> =>
  new Promise((ok, fail) => {
    const args = [
      ...prefix,
      ...['--dump-single-json', '--no-download', '--flat-playlist', '--no-warnings', '--color', 'never'],
      ...['--socket-timeout', '15', '--playlist-end', '200'],
      ...(cookiesFile ? ['--cookies', cookiesFile] : []),
      '--',
      url,
    ];
    execFile(bin, args, { timeout: TIMEOUT_MS, maxBuffer: MAX_JSON, encoding: 'utf8' }, (err, out, errText) => {
      if (err) {
        const why = /Sign in|confirm you.re not a bot|login/i.test(errText) ? 'The site wants a sign-in. Try with cookies.txt.' : undefined;
        return fail(new Error(why ?? (err.killed ? 'The site took too long to answer.' : 'Could not read that link.')));
      }
      try {
        const json: unknown = JSON.parse(out);
        const info = summariseLink(json);
        return info ? ok({ info, picture: pictureOf(json) }) : fail(new Error('The site did not give a title for that link.'));
      } catch {
        return fail(new Error('Could not read that link.'));
      }
    });
  });
