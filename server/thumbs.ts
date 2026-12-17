// Pictures of checked links for History. The container fetches the site's picture once and keeps a small copy, so the
// browser never contacts that site. The address of the picture is chosen by the site, so it is treated as hostile: only
// public addresses, small files, and the bytes are re-drawn by ffmpeg before anything is kept.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { join } from 'node:path';
import { THUMB_ID, type HistoryEntry } from '../lib/history.ts';
import { yieldToStream } from './priority.ts';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_MS = 8_000;
const DRAW_MS = 10_000;
/** A tiny file can claim a huge picture; ffmpeg refuses to draw anything larger than this. */
const MAX_PIXELS = 40_000_000;
/** How long a picture nobody uses yet is kept: the link was checked but not downloaded or copied. */
const UNUSED_MS = 24 * 3600_000;

const v4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  v4.addSubnet(net, bits);
/** Only 2000::/3 is public; these parts of it are not (tunnels that can carry a private IPv4 address, documentation). */
const v6Public = new BlockList();
v6Public.addSubnet('2000::', 3, 'ipv6');
const v6 = new BlockList();
for (const [net, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  v6.addSubnet(net, bits, 'ipv6');

/** An address on the open internet: not this machine, the network around it, or another container. */
export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !v4.check(address);
  return family === 6 && v6Public.check(address, 'ipv6') && !v6.check(address, 'ipv6');
};

/**
 * Checks the very addresses the connection is about to use. Checking the name beforehand would not do: it could resolve
 * to something else a moment later.
 */
const publicLookup: LookupFunction = (hostname, options, done) => {
  dnsLookup(hostname, { ...options, all: true }, (err, found) => {
    const list = (found ?? []) as LookupAddress[];
    const refused = err ?? (list.length && list.every((a) => isPublicAddress(a.address)) ? null : new Error('Not a public address'));
    if (refused) return done(refused, '', 0);
    if (options.all) return done(null, list);
    done(null, list[0].address, list[0].family);
  });
};

export interface FetchOptions {
  /** Tests only: allow a picture served by this machine. */
  allowPrivate?: boolean;
}

const get = (url: URL, signal: AbortSignal, allowPrivate: boolean): Promise<IncomingMessage> =>
  new Promise((ok, fail) => {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return fail(new Error('Not a web address'));
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivate) {
      if (url.port) return fail(new Error('Unusual port'));
      // A literal address is connected to without a lookup.
      if (isIP(host) && !isPublicAddress(host)) return fail(new Error('Not a public address'));
    }
    const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
      url,
      {
        signal,
        agent: false, // never a kept connection that skipped the address check
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/jpeg,image/png,image/webp' },
        ...(allowPrivate ? {} : { lookup: publicLookup }),
      },
      ok,
    );
    req.on('error', fail);
    req.end();
  });

/** The bytes of a picture on the open internet. Every redirect is checked like the first address. No cookies are sent. */
export const fetchPicture = async (address: string, { allowPrivate = false }: FetchOptions = {}): Promise<Buffer> => {
  const signal = AbortSignal.timeout(FETCH_MS);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await get(url, signal, allowPrivate);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      throw new Error(`HTTP ${status}`);
    }
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of res) {
      size += (part as Buffer).length;
      if (size > MAX_BYTES) throw new Error('Too large'); // leaving the loop closes the connection
      parts.push(part as Buffer);
    }
    return Buffer.concat(parts);
  }
  throw new Error('Too many redirects');
};

/** Judged from the bytes, never from what the site calls them. SVG and anything else is not a picture here. */
const demuxer = (b: Buffer): string | undefined => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg_pipe';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png_pipe';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp_pipe';
  return undefined;
};

/** Re-drawn as a small JPEG, so none of the site's own bytes are ever stored or served. */
export const drawThumb = (ffmpeg: string, image: Buffer): Promise<Buffer> =>
  new Promise((ok, fail) => {
    const kind = demuxer(image);
    if (!kind) return fail(new Error('Not a JPEG, PNG or WebP picture'));
    const input = ['-protocol_whitelist', 'pipe', '-max_pixels', String(MAX_PIXELS), '-f', kind, '-i', 'pipe:0'];
    const size = "scale='min(240,iw)':'min(480,ih)':force_original_aspect_ratio=decrease";
    const output = ['-frames:v', '1', '-vf', size, '-q:v', '4', '-pix_fmt', 'yuvj420p', '-map_metadata', '-1', '-f', 'mjpeg', 'pipe:1'];
    const child = execFile(
      ffmpeg,
      ['-v', 'error', ...input, ...output],
      { timeout: DRAW_MS, maxBuffer: 1024 * 1024, encoding: 'buffer' },
      (err, out) => (err || !out.length ? fail(err ?? new Error('No picture')) : ok(out)),
    );
    yieldToStream(child);
    child.stdin?.on('error', () => undefined); // ffmpeg may stop reading early
    child.stdin?.end(image);
  });

/** The small copies, named after their content, in one folder. */
export const createThumbs = (dir: string, ffmpeg: string, options: FetchOptions = {}) => {
  const fileOf = (id: string) => join(dir, `${id}.jpg`);
  return {
    /** Fetch, shrink and keep a picture. Its id, or undefined: a link without a picture is not an error. */
    add: async (address: string): Promise<string | undefined> => {
      try {
        const data = await drawThumb(ffmpeg, await fetchPicture(address, options));
        const id = createHash('sha256').update(data).digest('hex').slice(0, 32);
        mkdirSync(dir, { recursive: true });
        writeFileSync(`${fileOf(id)}.tmp`, data);
        renameSync(`${fileOf(id)}.tmp`, fileOf(id));
        return id;
      } catch {
        return undefined;
      }
    },
    read: (id: string): Buffer | undefined => {
      if (!THUMB_ID.test(id)) return undefined;
      try {
        return readFileSync(fileOf(id));
      } catch {
        return undefined;
      }
    },
    /** Delete the pictures that went with removed history entries (all of them on `clear`) and old ones never used. */
    tidy: (before: HistoryEntry[], after: HistoryEntry[], clear: boolean) => {
      const ids = (list: HistoryEntry[]) => new Set(list.map((e) => e.info?.thumb));
      const was = ids(before);
      const used = ids(after);
      let names: string[];
      try {
        names = readdirSync(dir);
      } catch {
        return; // no pictures yet
      }
      for (const name of names) {
        const id = name.replace(/\.jpg$/, '');
        if (used.has(id)) continue;
        try {
          if (clear || was.has(id) || Date.now() - statSync(join(dir, name)).mtimeMs > UNUSED_MS) rmSync(join(dir, name), { force: true });
        } catch {
          /* gone already */
        }
      }
    },
  };
};
