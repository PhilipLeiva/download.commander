// "Play anyway": a file the browser cannot play (mkv, some webm or odd codecs) is converted once with ffmpeg to an MP4 the
// browser can play, kept in a cache folder, and served with Range requests like any other file. The original is never
// touched. One conversion runs at a time, and the cache is capped so it cannot fill the disk.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { yieldToStream } from './priority.ts';

export interface ConvertStatus {
  state: 'running' | 'done' | 'failed';
  /** 0 to 100 while running. */
  percent: number;
  /** Why it failed, in words that are safe to show. */
  error?: string;
}

export interface ConverterOptions {
  ffmpeg: string;
  /** Where converted files are kept. */
  dir: string;
  /** Length in seconds, to show progress. */
  duration: (file: string) => Promise<number | undefined>;
  /** Whether the file has a picture stream, to decide between a video and an audio-only result. */
  hasVideo: (file: string) => Promise<boolean>;
  /** The cache is trimmed, oldest first, to stay under this many bytes. */
  maxBytes?: number;
}

const DEFAULT_MAX_BYTES = 3 * 1024 ** 3;

/** The same file (same place, size and modification time) always maps to the same cached name. */
export const cacheKey = (real: string, size: number, mtimeMs: number): string =>
  createHash('sha256')
    .update(`${real}\0${size}\0${Math.round(mtimeMs)}`)
    .digest('hex')
    .slice(0, 32);

/** Seconds from one line of ffmpeg's `-progress` output, if it is the time line. */
export const progressSeconds = (line: string): number | undefined => {
  const m = /^out_time_(?:us|ms)=(\d+)$/.exec(line.trim());
  return m ? Number(m[1]) / 1_000_000 : undefined;
};

export const createConverter = (opts: ConverterOptions) => {
  const jobs = new Map<string, ConvertStatus & { child?: ChildProcess }>();
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const outPath = (key: string) => join(opts.dir, `${key}.mp4`);

  const exists = (key: string): boolean => {
    try {
      return statSync(outPath(key)).size > 0;
    } catch {
      return false;
    }
  };

  /** Drop half-written files from an earlier run, then the oldest conversions until the rest fit. */
  const tidy = () => {
    let names: string[];
    try {
      names = readdirSync(opts.dir);
    } catch {
      return;
    }
    const files = [];
    for (const name of names) {
      const path = join(opts.dir, name);
      if (name.endsWith('.part')) {
        if (![...jobs.values()].some((j) => j.state === 'running')) rmSync(path, { force: true });
        continue;
      }
      try {
        const st = statSync(path);
        files.push({ path, size: st.size, used: Math.max(st.atimeMs, st.mtimeMs) });
      } catch {
        /* gone already */
      }
    }
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files.sort((a, b) => a.used - b.used)) {
      if (total <= maxBytes) break;
      rmSync(f.path, { force: true });
      total -= f.size;
    }
  };

  const run = async (key: string, file: string): Promise<void> => {
    const job: ConvertStatus & { child?: ChildProcess } = { state: 'running', percent: 0 };
    jobs.set(key, job);
    const part = `${outPath(key)}.part`;
    try {
      mkdirSync(opts.dir, { recursive: true });
      tidy();
      const [length, video] = await Promise.all([opts.duration(file).catch(() => undefined), opts.hasVideo(file).catch(() => true)]);
      const args = [
        ...['-v', 'error', '-nostdin', '-y', '-protocol_whitelist', 'file,pipe', '-i', file],
        ...(video
          ? ['-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p']
          : ['-map', '0:a:0', '-vn']),
        ...['-c:a', 'aac', '-b:a', '160k', '-sn', '-movflags', '+faststart'],
        ...['-progress', 'pipe:1', '-nostats', '-f', 'mp4', part],
      ];
      await new Promise<void>((ok, fail) => {
        const child = yieldToStream(spawn(opts.ffmpeg, args, { stdio: ['ignore', 'pipe', 'ignore'], shell: false }));
        job.child = child;
        let rest = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => {
          const lines = (rest + chunk).split('\n');
          rest = lines.pop() ?? '';
          for (const line of lines) {
            const seconds = progressSeconds(line);
            if (seconds !== undefined && length) job.percent = Math.max(job.percent, Math.min(99, Math.round((seconds / length) * 100)));
          }
        });
        child.on('error', fail);
        child.on('close', (code, signal) =>
          code === 0 ? ok() : fail(new Error(signal ? 'Cancelled' : 'ffmpeg could not convert this file')),
        );
      });
      renameSync(part, outPath(key));
      job.state = 'done';
      job.percent = 100;
    } catch (e) {
      rmSync(part, { force: true });
      job.state = 'failed';
      job.error = e instanceof Error && e.message === 'Cancelled' ? 'Cancelled' : 'This file could not be converted.';
    } finally {
      job.child = undefined;
    }
  };

  return {
    /** Begin converting (or report that it is already done or running). `busy` when another file is being converted. */
    start: (key: string, file: string): ConvertStatus | 'busy' => {
      if (exists(key)) return { state: 'done', percent: 100 };
      const current = jobs.get(key);
      if (current?.state === 'running') return { state: 'running', percent: current.percent };
      if ([...jobs.values()].some((j) => j.state === 'running')) return 'busy';
      void run(key, file);
      return { state: 'running', percent: 0 };
    },
    status: (key: string): ConvertStatus | undefined => {
      if (exists(key)) return { state: 'done', percent: 100 };
      const j = jobs.get(key);
      return j && { state: j.state, percent: j.percent, ...(j.error ? { error: j.error } : {}) };
    },
    /** Stop a running conversion. */
    cancel: (key: string) => jobs.get(key)?.child?.kill('SIGKILL'),
    /** The converted file, if it exists. Reading it counts as use, so the trim keeps what is played. */
    output: (key: string): { path: string; size: number } | undefined => {
      try {
        const st = statSync(outPath(key));
        return st.size > 0 ? { path: outPath(key), size: st.size } : undefined;
      } catch {
        return undefined;
      }
    },
    close: () => {
      for (const j of jobs.values()) j.child?.kill('SIGKILL');
    },
  };
};

export type Converter = ReturnType<typeof createConverter>;
