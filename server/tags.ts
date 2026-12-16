// Read tags and cover art with ffprobe/ffmpeg, and rewrite tags without re-encoding.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { maxLength, TAG_FIELDS, type MediaInfo, type TagKey, type Tags } from '../lib/tags.ts';

export interface Tools {
  ffmpeg: string;
  ffprobe: string;
}

/** Hidden from the file list while a rewrite is in progress. */
export const EDIT_PREFIX = '.dlc-edit-';
/** A file that only looks like media must not make ffmpeg fetch anything over the network. */
const LOCAL_ONLY = ['-protocol_whitelist', 'file,pipe'];
/** These containers keep tags on the audio stream rather than on the file. */
const STREAM_TAGGED = ['.ogg', '.oga', '.opus'];

interface Stream {
  index: number;
  codec_type?: string;
  disposition?: { attached_pic?: number };
  tags?: Record<string, string>;
}
interface Probe {
  streams: Stream[];
  format?: { tags?: Record<string, string>; duration?: string };
}

const run = (bin: string, args: string[], timeout: number): Promise<Buffer> =>
  new Promise((ok, fail) => {
    execFile(bin, args, { timeout, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' }, (err, out) => (err ? fail(err) : ok(out)));
  });

const probe = async (tools: Tools, file: string): Promise<Probe> => {
  const out = await run(
    tools.ffprobe,
    ['-v', 'error', ...LOCAL_ONLY, '-print_format', 'json', '-show_format', '-show_streams', file],
    30_000,
  );
  const data = JSON.parse(out.toString('utf8')) as Partial<Probe>;
  return { streams: data.streams ?? [], format: data.format };
};

/** File and audio-stream tags with lower-cased names (Vorbis comments are often upper case). */
const allTags = (p: Probe): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const tags of [p.format?.tags, p.streams.find((s) => s.codec_type === 'audio')?.tags]) {
    for (const [k, v] of Object.entries(tags ?? {})) out[k.toLowerCase()] = String(v);
  }
  return out;
};

const pictureStream = (p: Probe) =>
  p.streams.find((s) => s.disposition?.attached_pic === 1) ??
  p.streams.find((s) => Object.entries(s.tags ?? {}).some(([k, v]) => k.toLowerCase() === 'mimetype' && v.startsWith('image/')));

/** The picture in a base64 FLAC "picture block", which is how Ogg and Opus files carry cover art. */
export const parsePictureBlock = (base64: string): Buffer | undefined => {
  const b = Buffer.from(base64, 'base64');
  let at = 4; // picture type
  const skip = () => {
    if (at + 4 > b.length) return false;
    at += 4 + b.readUInt32BE(at);
    return true;
  };
  if (!skip() || !skip()) return undefined; // MIME type, description
  at += 16; // width, height, depth, colours
  if (at + 4 > b.length) return undefined;
  const length = b.readUInt32BE(at);
  return length > 0 && at + 4 + length <= b.length ? b.subarray(at + 4, at + 4 + length) : undefined;
};

export const pictureBlock = (type: string, image: Buffer): string => {
  const u32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  // Front cover, MIME type, no description, unknown size and depth, then the image.
  return Buffer.concat([u32(3), u32(type.length), Buffer.from(type), u32(0), Buffer.alloc(16), u32(image.length), image]).toString(
    'base64',
  );
};

/** Decide the type from the bytes, never from what the file claims. */
export const imageType = (b: Buffer): string | undefined => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return undefined;
};

/**
 * iTunes and most taggers store mp3 lyrics with a language ("lyrics-eng"), and Vorbis files sometimes use "unsyncedlyrics".
 * Returns every such key present, the one shown first.
 */
const LYRICS_KEY = /^(lyrics(-[a-z0-9]{2,3})?|unsyncedlyrics)$/;
export const lyricsKeys = (all: Record<string, string>): string[] =>
  Object.keys(all)
    .filter((k) => LYRICS_KEY.test(k) && all[k].trim())
    .sort((a, b) => Number(b === 'lyrics') - Number(a === 'lyrics'));

export const readInfo = async (tools: Tools, file: string): Promise<MediaInfo> => {
  const p = await probe(tools, file);
  const all = allTags(p);
  const tags: Tags = {};
  for (const { key } of TAG_FIELDS) {
    const value = key === 'lyrics' ? all[lyricsKeys(all)[0]] : (all[key] ?? (key === 'album_artist' ? all.albumartist : undefined));
    if (value) tags[key] = value;
  }
  return { tags, hasArtwork: Boolean(pictureStream(p) || all.metadata_block_picture) };
};

/** Length in seconds, if the file says. */
export const readDuration = async (tools: Tools, file: string): Promise<number | undefined> => {
  const seconds = Number((await probe(tools, file)).format?.duration);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
};

export const readArtwork = async (tools: Tools, file: string): Promise<{ type: string; data: Buffer } | undefined> => {
  const p = await probe(tools, file);
  const stream = pictureStream(p);
  let data: Buffer | undefined;
  if (stream) {
    data = await run(
      tools.ffmpeg,
      [
        '-v',
        'error',
        ...LOCAL_ONLY,
        '-i',
        file,
        '-map',
        `0:${stream.index}`,
        '-frames:v',
        '1',
        '-c:v',
        'mjpeg',
        '-f',
        'image2pipe',
        'pipe:1',
      ],
      30_000,
    );
  } else {
    const block = allTags(p).metadata_block_picture;
    data = block ? parsePictureBlock(block) : undefined;
  }
  const type = data && imageType(data);
  return data && type ? { type, data } : undefined;
};

/** Accept only known tag names with plain string values. An empty string removes the tag. */
export const parseTagChanges = (body: unknown): Tags => {
  const input = (body as { tags?: unknown } | null)?.tags;
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error('No tags to save');
  const known = new Set<string>(TAG_FIELDS.map((f) => f.key));
  const out: Tags = {};
  for (const [key, value] of Object.entries(input)) {
    if (!known.has(key)) throw new Error(`Unknown tag: ${key}`);
    if (typeof value !== 'string' || value.length > maxLength(key as TagKey) || value.includes('\0'))
      throw new Error(`Invalid value for ${key}`);
    // Line breaks are stored as plain \n, which is what ffprobe reads back.
    out[key as TagKey] = value.replace(/\r\n?/g, '\n').trim();
  }
  if (Object.keys(out).length === 0) throw new Error('No tags to save');
  return out;
};

const kinds = (p: Probe) =>
  p.streams
    .map((s) => s.codec_type)
    .sort()
    .join();

export class TagError extends Error {}

/**
 * ffmpeg cannot write a picture stream into Ogg, so these files are rewritten from the audio alone, with every tag (and the
 * cover art, as a picture block) given in a metadata file: too long for the command line.
 */
const oggArgs = async (tools: Tools, file: string, before: Probe, changes: Tags, metaFile: string): Promise<string[]> => {
  const tags = allTags(before);
  delete tags.encoder;
  const picture = pictureStream(before);
  if (picture) {
    const image = await run(
      tools.ffmpeg,
      ['-v', 'error', ...LOCAL_ONLY, '-i', file, '-map', `0:${picture.index}`, '-c', 'copy', '-f', 'image2pipe', 'pipe:1'],
      30_000,
    );
    const type = imageType(image);
    if (type) tags.metadata_block_picture = pictureBlock(type, image);
  }
  Object.assign(tags, fileChanges(before, changes));
  const escape = (s: string) => s.replace(/[=;#\\\n]/g, '\\$&');
  const lines = Object.entries(tags)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => `${escape(k)}=${escape(v)}`);
  await writeFile(metaFile, [';FFMETADATA1', ...lines, ''].join('\n'));
  return ['-f', 'ffmetadata', '-i', metaFile, '-map', '0:a', '-c', 'copy', '-map_metadata', '-1', '-map_metadata:s:a:0', '1:g'];
};

/**
 * New lyrics replace the frame the file already has (such as "lyrics-eng") instead of adding a second one beside it, and any
 * other language's copy is removed so that what was saved is what is shown.
 */
export const fileChanges = (before: Probe, changes: Tags): Record<string, string> => {
  const { lyrics, ...rest } = changes;
  const out: Record<string, string> = { ...rest };
  if (lyrics === undefined) return out;
  const existing = lyricsKeys(allTags(before));
  for (const key of existing) out[key] = key === existing[0] ? lyrics : '';
  if (existing.length === 0) out.lyrics = lyrics;
  return out;
};

/**
 * Copy the file with new tags, check the copy, then replace the original. Nothing is re-encoded. The original is left alone
 * if ffmpeg fails, a stream or the cover art would be lost, or the format cannot hold one of the values.
 */
export const writeTags = async (tools: Tools, file: string, changes: Tags): Promise<MediaInfo> => {
  const ext = extname(file).toLowerCase();
  const tmp = join(dirname(file), `${EDIT_PREFIX}${randomUUID()}${ext}`);
  const before = await probe(tools, file);
  const times = await stat(file);
  const metaFile = `${tmp}.txt`;
  try {
    let args: string[];
    if (STREAM_TAGGED.includes(ext)) {
      args = await oggArgs(tools, file, before, changes, metaFile);
    } else {
      args = ['-map', '0', '-c', 'copy', '-map_metadata', '0'];
      for (const [key, value] of Object.entries(fileChanges(before, changes))) args.push('-metadata', `${key}=${value}`);
      if (ext === '.mp3') args.push('-id3v2_version', '3');
    }
    await run(tools.ffmpeg, ['-v', 'error', ...LOCAL_ONLY, '-i', file, ...args, tmp], 5 * 60_000).catch(() => {
      throw new TagError('This file could not be rewritten, so it was left unchanged.');
    });
    const after = await probe(tools, tmp);
    const info = await readInfo(tools, tmp);
    const lost = kinds(after) !== kinds(before) || (Boolean(allTags(before).metadata_block_picture) && !info.hasArtwork);
    if (lost) throw new TagError('Saving would drop part of the file (such as its cover art), so it was left unchanged.');
    const refused = Object.entries(changes).filter(([k, v]) => (info.tags[k as TagKey] ?? '').trim() !== v);
    if (refused.length) {
      throw new TagError(`This file type cannot store: ${refused.map(([k]) => k).join(', ')}. The file was left unchanged.`);
    }
    await utimes(tmp, times.atime, times.mtime); // keeps its place in the newest-first list
    await rename(tmp, file);
    return info;
  } finally {
    await rm(tmp, { force: true });
    await rm(metaFile, { force: true });
  }
};
