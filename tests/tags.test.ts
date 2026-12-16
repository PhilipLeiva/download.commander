import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { configFromEnv, createApp, type App } from '../server/app';
import { imageType, parsePictureBlock, parseTagChanges, pictureBlock } from '../server/tags';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('tag input and cover art parsing', () => {
  it('accepts only known tags with plain values', () => {
    expect(parseTagChanges({ tags: { artist: ' A ', genre: '' } })).toEqual({ artist: 'A', genre: '' });
    for (const bad of [null, {}, { tags: {} }, { tags: { encoder: 'x' } }, { tags: { title: 1 } }, { tags: { title: 'a\0b' } }]) {
      expect(() => parseTagChanges(bad)).toThrow();
    }
    expect(() => parseTagChanges({ tags: { title: 'x'.repeat(1001) } })).toThrow();
  });
  it('allows long multi-line lyrics and stores line breaks as \\n', () => {
    expect(parseTagChanges({ tags: { lyrics: 'a\r\nb\rc\n' } })).toEqual({ lyrics: 'a\nb\nc' });
    expect(parseTagChanges({ tags: { lyrics: 'x'.repeat(20000) } }).lyrics).toHaveLength(20000);
    expect(() => parseTagChanges({ tags: { lyrics: 'x'.repeat(20001) } })).toThrow();
  });
  it('reads an Ogg picture block and judges the type from the bytes', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const u32 = (n: number) => {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(n);
      return b;
    };
    const block = Buffer.concat([u32(3), u32(9), Buffer.from('text/html'), u32(0), Buffer.alloc(16), u32(jpeg.length), jpeg]);
    expect(parsePictureBlock(block.toString('base64'))).toEqual(jpeg);
    expect(parsePictureBlock(block.subarray(0, 20).toString('base64'))).toBeUndefined();
    expect(imageType(jpeg)).toBe('image/jpeg');
    expect(imageType(Buffer.from('<svg/>'))).toBeUndefined();
  });
});

describe.skipIf(!hasFfmpeg)('tag endpoints with real ffmpeg', () => {
  let dir: string;
  let app: App;
  let base: string;
  const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-tags-'));
    ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', 'c.jpg');
    ffmpeg('-f', 'lavfi', '-i', 'sine=duration=1', 'a.wav');
    for (const ext of ['mp3', 'm4a', 'flac']) {
      ffmpeg('-i', 'a.wav', '-i', 'c.jpg', '-map', '0', '-map', '1', '-c:v', 'copy', '-disposition:v', 'attached_pic', `art.${ext}`);
    }
    ffmpeg('-i', 'a.wav', '-c:a', 'libopus', '-metadata:s:a:0', 'title=Old', 'plain.opus');
    ffmpeg('-f', 'lavfi', '-i', 'color=blue:s=2000x1500', '-frames:v', '1', 'big.png');
    for (const ext of ['mp3', 'm4a', 'flac']) ffmpeg('-i', 'a.wav', '-metadata', 'title=Keep me', '-metadata', 'artist=Ann', `bare.${ext}`);
    const cover = pictureBlock('image/jpeg', readFileSync(join(dir, 'c.jpg')));
    ffmpeg('-i', 'a.wav', '-c:a', 'libopus', '-metadata:s:a:0', `METADATA_BLOCK_PICTURE=${cover}`, 'art.opus');
    writeFileSync(join(dir, 'broken.mp3'), 'not audio');
    app = createApp({ ...configFromEnv({}), downloadDir: dir, allowedHosts: ['127.0.0.1'], dataDir: '' });
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  }, 60_000);
  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const save = (file: string, tags: object, type = 'application/json') =>
    fetch(`${base}/api/tags?path=${file}`, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ tags }) });
  const read = async (file: string) => (await fetch(`${base}/api/tags?path=${file}`)).json();

  it.each(['art.mp3', 'art.m4a', 'art.flac', 'art.opus', 'plain.opus'])(
    'writes tags to %s and keeps its cover art and date on disk',
    async (file) => {
      const modified = statSync(join(dir, file)).mtimeMs;
      const tags = { title: 'New title', artist: 'Ärtist = "x"', genre: 'Jazz', date: '2020', track: '3' };
      const res = await save(file, tags);
      expect(await res.json()).toEqual({ tags, hasArtwork: file.startsWith('art') });
      expect(await read(file)).toMatchObject({ tags });
      expect(Math.abs(statSync(join(dir, file)).mtimeMs - modified)).toBeLessThan(2000);
      const art = await fetch(`${base}/api/artwork?path=${file}`);
      expect(art.status).toBe(file.startsWith('art') ? 200 : 404);
      if (art.ok) {
        expect(art.headers.get('content-type')).toBe('image/jpeg');
        const headers = { 'If-None-Match': art.headers.get('etag')! };
        expect((await fetch(`${base}/api/artwork?path=${file}`, { headers })).status).toBe(304);
      }
      expect((await save(file, { genre: '' })).status).toBe(200);
      expect((await read(file)).tags.genre).toBeUndefined();
    },
    60_000,
  );

  it.each(['art.mp3', 'art.m4a', 'art.flac', 'art.opus', 'plain.opus'])(
    'stores multi-line lyrics in %s, keeping its cover art, and removes them again',
    async (file) => {
      const lyrics = `Verse one, with = and ; and # and "quotes"\n\nÄ second verse\n${'la '.repeat(2000)}`.trim();
      expect(await (await save(file, { lyrics })).json()).toMatchObject({ tags: { lyrics }, hasArtwork: file.startsWith('art') });
      expect((await read(file)).tags.lyrics).toBe(lyrics);
      expect((await save(file, { lyrics: '' })).status).toBe(200);
      expect((await read(file)).tags.lyrics).toBeUndefined();
    },
    60_000,
  );

  it('reads and replaces lyrics stored with a language, as iTunes does, without adding a second copy', async () => {
    ffmpeg('-i', 'a.wav', '-metadata', 'lyrics-eng=Hello\nWorld', '-id3v2_version', '3', 'itunes.mp3');
    expect((await read('itunes.mp3')).tags.lyrics).toBe('Hello\nWorld');
    expect((await (await save('itunes.mp3', { lyrics: 'New words' })).json()).tags.lyrics).toBe('New words');
    const keys = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', join(dir, 'itunes.mp3')]).toString(),
    ).format.tags;
    expect(Object.keys(keys).filter((k) => k.startsWith('lyrics'))).toEqual(['lyrics-eng']);
    expect((await save('itunes.mp3', { lyrics: '' })).status).toBe(200);
    expect((await read('itunes.mp3')).tags.lyrics).toBeUndefined();
  });

  it('serves the .lrc or caption file beside a track, and only from inside the downloads folder', async () => {
    writeFileSync(join(dir, 'a.lrc'), '[00:01.00]Hi');
    writeFileSync(join(dir, 'art.mp3.x'), '');
    writeFileSync(join(dir, 'art.en.vtt'), 'WEBVTT\n\n00:01.000 --> 00:02.000\nHi');
    const get = async (file: string) => ({ status: 0, ...(await (await fetch(`${base}/api/lyrics?path=${file}`)).json()) });
    expect(await get('a.wav')).toMatchObject({ kind: 'lrc', name: 'a.lrc', text: '[00:01.00]Hi' });
    expect(await get('art.mp3')).toMatchObject({ kind: 'captions', name: 'art.en.vtt' });
    expect((await fetch(`${base}/api/lyrics?path=plain.opus`)).status).toBe(404);
    expect((await fetch(`${base}/api/lyrics?path=c.jpg`)).status).toBe(415);
    expect((await fetch(`${base}/api/lyrics?path=..%2Fa.wav`)).status).toBe(404);
  });

  const replaceCover = (file: string, body: Buffer | string, type = 'image/png') =>
    fetch(`${base}/api/artwork?path=${file}`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const width = (bytes: Buffer) => {
    writeFileSync(join(dir, 'probe.jpg'), bytes);
    return Number(
      execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', 'probe.jpg'], { cwd: dir })
        .toString()
        .trim(),
    );
  };

  it.each(['art.mp3', 'art.m4a', 'art.flac', 'art.opus', 'plain.opus', 'bare.mp3', 'bare.m4a', 'bare.flac'])(
    'puts a new cover in %s, drawn as a JPEG of at most 1200 pixels, and keeps its tags',
    async (file) => {
      const before = (await read(file)).tags;
      const res = await replaceCover(file, readFileSync(join(dir, 'big.png')));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ tags: before, hasArtwork: true });
      const art = await fetch(`${base}/api/artwork?path=${file}`);
      expect([art.status, art.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
      expect(width(Buffer.from(await art.arrayBuffer()))).toBe(1200);
      expect((await read(file)).tags).toEqual(before);
      expect(readdirSync(dir).filter((f) => f.startsWith('.dlc-edit-'))).toEqual([]);
    },
    60_000,
  );

  it('refuses a cover that is not a picture, too large, or for a file that cannot have one, and changes nothing', async () => {
    const size = statSync(join(dir, 'bare.mp3')).size;
    expect((await replaceCover('bare.mp3', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml')).status).toBe(415);
    expect((await replaceCover('bare.mp3', 'not a picture at all')).status).toBe(422); // claims PNG, is text
    expect((await replaceCover('bare.mp3', Buffer.alloc(9 * 1024 * 1024, 1))).status).toBe(413);
    expect((await replaceCover('c.jpg', readFileSync(join(dir, 'c.jpg')), 'image/jpeg')).status).toBe(415); // not a media file
    expect((await replaceCover('broken.mp3', readFileSync(join(dir, 'big.png')))).status).toBe(422);
    expect((await replaceCover('..%2Fx.mp3', readFileSync(join(dir, 'big.png')))).status).toBe(404);
    expect(statSync(join(dir, 'bare.mp3')).size).toBe(size);
    expect(readFileSync(join(dir, 'broken.mp3'), 'utf8')).toBe('not audio');
    expect(readdirSync(dir).filter((f) => f.startsWith('.dlc-edit-'))).toEqual([]);
  });

  it('saves the longest allowed lyrics, which is far bigger than any other tag', async () => {
    const lyrics = `${'ŝ'.repeat(50)}\n`.repeat(390).trim(); // about 20,000 characters, two bytes each in JSON and UTF-8
    expect(lyrics.length).toBeGreaterThan(19_000);
    const res = await save('art.mp3', { lyrics });
    expect(res.status).toBe(200);
    expect((await read('art.mp3')).tags.lyrics).toBe(lyrics);
    expect((await save('art.mp3', { lyrics: '' })).status).toBe(200);
  }, 60_000);

  it('leaves the file alone and no temporary copy when it cannot be saved, and refuses other requests', async () => {
    expect((await save('broken.mp3', { title: 'x' })).status).toBe(422);
    expect(statSync(join(dir, 'broken.mp3')).size).toBe('not audio'.length);
    expect(readdirSync(dir).filter((f) => f.startsWith('.dlc-edit-'))).toEqual([]);
    expect((await save('art.mp3', { title: 'x' }, 'text/plain')).status).toBe(415);
    expect((await save('art.mp3', { evil: 'x' })).status).toBe(400);
    expect((await save('c.jpg', { title: 'x' })).status).toBe(415);
    expect((await save('..%2Fx.mp3', { title: 'x' })).status).toBe(404);
  });
});

const hasX264 = (() => {
  try {
    return /libx264/.test(execFileSync('ffmpeg', ['-hide_banner', '-encoders']).toString());
  } catch {
    return false;
  }
})();

describe.skipIf(!hasFfmpeg || !hasX264)('play anyway: converting what the browser cannot play', () => {
  let dir: string;
  let app: App;
  let base: string;
  const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dlc-convert-'));
    ffmpeg(
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=2:size=160x120:rate=10',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=2',
      '-c:v',
      'mpeg4',
      '-c:a',
      'libmp3lame',
      'clip.mkv',
    );
    writeFileSync(join(dir, 'broken.mkv'), 'not video');
    app = createApp({ ...configFromEnv({}), downloadDir: dir, allowedHosts: ['127.0.0.1'], dataDir: join(dir, 'data') });
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  }, 60_000);
  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });

  const convert = (file: string, method = 'POST') => fetch(`${base}/api/convert?path=${file}`, { method });
  const waitFor = async (file: string, state: string) => {
    for (let i = 0; i < 150; i++) {
      const status = await (await convert(file, 'GET')).json();
      if (status.state === state) return status;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`never ${state}`);
  };

  it('converts once, then serves an MP4 with seeking, leaving the original alone', async () => {
    const original = readFileSync(join(dir, 'clip.mkv'));
    expect((await fetch(`${base}/api/media?path=clip.mkv&as=mp4`)).status).toBe(404); // not converted yet
    expect((await (await convert('clip.mkv', 'GET')).json()).state).toBe('none');

    const started = await (await convert('clip.mkv')).json();
    expect(['running', 'done']).toContain(started.state);
    expect(await waitFor('clip.mkv', 'done')).toEqual({ state: 'done', percent: 100 });
    expect(await (await convert('clip.mkv')).json()).toEqual({ state: 'done', percent: 100 }); // cached, nothing runs again

    const whole = await fetch(`${base}/api/media?path=clip.mkv&as=mp4`);
    expect([whole.status, whole.headers.get('content-type'), whole.headers.get('accept-ranges')]).toEqual([200, 'video/mp4', 'bytes']);
    const bytes = Buffer.from(await whole.arrayBuffer());
    writeFileSync(join(dir, 'out.mp4'), bytes);
    const codec = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', 'out.mp4'],
      { cwd: dir },
    );
    expect(codec.toString().trim()).toBe('h264');
    const part = await fetch(`${base}/api/media?path=clip.mkv&as=mp4`, { headers: { Range: 'bytes=0-99' } });
    expect([part.status, (await part.arrayBuffer()).byteLength]).toEqual([206, 100]);

    expect(readFileSync(join(dir, 'clip.mkv')).equals(original)).toBe(true);
    expect(readdirSync(join(dir, 'data', 'converted')).filter((f) => f.endsWith('.part'))).toEqual([]);
  }, 60_000);

  it('says so when a file cannot be converted, and refuses paths outside the downloads folder', async () => {
    await convert('broken.mkv');
    const failed = await waitFor('broken.mkv', 'failed');
    expect(failed.error).toBe('This file could not be converted.');
    expect(readdirSync(join(dir, 'data', 'converted')).filter((f) => f.endsWith('.part'))).toEqual([]);
    for (const path of ['..%2Fx.mkv', 'missing.mkv']) expect((await convert(path)).status).toBe(404);
    expect((await convert('c.txt')).status).toBe(415);
  }, 60_000);
});
