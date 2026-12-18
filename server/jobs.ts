// Runs yt-dlp with an argv array (never through a shell).
// Download jobs: starting yt-dlp, keeping its log, retries after YouTube's bot check, cancelling, and a history that survives restarts.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { argValues, buildYtDlpArgs } from '../lib/args.ts';
import { mediaType } from '../lib/media.ts';
import { send } from './http.ts';
import { readJson } from './json.ts';
import { yieldToStream } from './priority.ts';
import { parseRunRequest, type RunRequest } from './validate.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ServerConfig } from './config.ts';
import type { NoteStore } from './notes.ts';

const MAX_LOG_LINES = 5000;
const SAVED_LOG_LINES = 300;
const MAX_JOBS_KEPT = 50;
const KILL_GRACE_MS = 5000;

// YouTube's bot check is intermittent: the same link often works on another try. Retries also ask one
// more player client (web_safari), which gets through noticeably more often than yt-dlp's defaults.
const BOT_CHECK = /confirm you.{1,3}re not a bot/i;
const MAX_ATTEMPTS = 3;
/** A link that has failed this many tries in a row is written into the notes, to try again later. */
const FAILS_BEFORE_NOTE = 3;
const RETRY_ARGS = ['--extractor-args', 'youtube:player_client=default,web_safari'];

export type Status = 'running' | 'done' | 'failed' | 'cancelled';
export interface Job {
  id: string;
  url: string;
  status: Status;
  startedAt: number;
  exitCode: number | null;
  lines: string[];
  /** Media files this run produced, relative to the download folder, in the order they were finished. */
  files: string[];
  child?: ChildProcess;
  cancelRequested?: boolean;
  /** How many times yt-dlp has been started for this job. */
  tries?: number;
  /** Set while waiting to run yt-dlp again. */
  retry?: NodeJS.Timeout;
  /** Private copy of cookies.txt for this run: yt-dlp rewrites the file it is given, and the mounted one is read-only. */
  cookiesCopy?: string;
  listeners: Set<ServerResponse>;
  /** Called once when the run is over, whatever the outcome. */
  onEnd?: (job: Job) => void;
}

const isStatus = (v: unknown): v is Status => v === 'running' || v === 'done' || v === 'failed' || v === 'cancelled';

export const createJobs = (cfg: ServerConfig, { notes }: { notes: NoteStore }) => {
  const jobs = new Map<string, Job>();
  // ---- persistence ----
  const jobsFile = cfg.dataDir ? join(cfg.dataDir, 'jobs.json') : '';
  const persist = () => {
    if (!jobsFile) return;
    try {
      mkdirSync(cfg.dataDir, { recursive: true });
      const data = [...jobs.values()].map((j) => ({
        id: j.id,
        url: j.url,
        status: j.status,
        startedAt: j.startedAt,
        exitCode: j.exitCode,
        lines: j.lines.slice(-SAVED_LOG_LINES),
        files: j.files,
        tries: j.tries,
      }));
      writeFileSync(`${jobsFile}.tmp`, JSON.stringify(data));
      renameSync(`${jobsFile}.tmp`, jobsFile);
    } catch (e) {
      console.error('Could not save job history:', (e as Error).message);
    }
  };
  if (jobsFile && existsSync(jobsFile)) {
    try {
      const raw: unknown = JSON.parse(readFileSync(jobsFile, 'utf8'));
      for (const r of Array.isArray(raw) ? raw.slice(-MAX_JOBS_KEPT) : []) {
        if (typeof r?.id !== 'string' || typeof r.url !== 'string' || !isStatus(r.status) || !/^[0-9a-f-]{36}$/.test(r.id)) continue;
        const interrupted = r.status === 'running';
        const lines: string[] = Array.isArray(r.lines) ? r.lines.filter((l: unknown) => typeof l === 'string') : [];
        if (interrupted) lines.push('(interrupted: the server restarted while this was running)');
        jobs.set(r.id, {
          id: r.id,
          url: r.url,
          status: interrupted ? 'failed' : r.status,
          startedAt: Number(r.startedAt) || 0,
          exitCode: typeof r.exitCode === 'number' ? r.exitCode : null,
          lines,
          files: Array.isArray(r.files) ? r.files.filter((f: unknown) => typeof f === 'string') : [],
          tries: Number(r.tries) || undefined,
          listeners: new Set(),
        });
      }
    } catch {
      // Unreadable history: start empty.
    }
  }

  const emit = (job: Job, event: string, data: unknown) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const l of job.listeners) l.write(msg);
  };

  const addLine = (job: Job, line: string) => {
    if (!line) return;
    job.lines.push(line);
    if (job.lines.length > MAX_LOG_LINES) job.lines.shift();
    emit(job, 'line', line);
  };

  /** yt-dlp appends each finished file's path here (--print-to-file). */
  const producedList = (id: string) => join(tmpdir(), `dlc-files-${id}`);
  const collectFiles = (job: Job) => {
    try {
      const paths = readFileSync(producedList(job.id), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => relative(cfg.downloadDir, resolve(cfg.downloadDir, line)).split(sep).join('/'))
        .filter((path) => !path.startsWith('../') && mediaType(path));
      job.files = [...new Set(paths)];
      rmSync(producedList(job.id), { force: true });
    } catch {
      // Nothing was finished.
    }
  };

  /** Failed tries for this link since it last downloaded, across this job and earlier ones. Cancelled runs do not count. */
  const failedTries = (url: string) => {
    let total = 0;
    for (const j of [...jobs.values()].reverse()) {
      if (j.url !== url) continue;
      if (j.status === 'done') break;
      if (j.status === 'failed') total += j.tries ?? 1;
    }
    return total;
  };

  const finish = (job: Job, status: Status, code: number | null) => {
    if (job.status !== 'running') return;
    job.status = status;
    job.exitCode = code;
    job.child = undefined;
    if (job.cookiesCopy) rmSync(job.cookiesCopy, { force: true });
    job.cookiesCopy = undefined;
    collectFiles(job);
    if (status === 'failed') {
      const tries = failedTries(job.url);
      if (tries >= FAILS_BEFORE_NOTE && notes.noteFailedLink(job.url, tries))
        addLine(job, `(Failed ${tries} times. The link is saved in Notes to try again later.)`);
    }
    emit(job, 'end', { status, exitCode: code, files: job.files });
    for (const l of job.listeners) l.end();
    job.listeners.clear();
    const finished = [...jobs.values()].filter((j) => j.status !== 'running');
    for (const j of finished.slice(0, Math.max(0, finished.length - MAX_JOBS_KEPT))) jobs.delete(j.id);
    persist();
    job.onEnd?.(job);
  };

  /** Signal yt-dlp and everything it started (ffmpeg, the PyInstaller child): they share a process group. */
  const killGroup = (child: ChildProcess, signal: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch {
      // Already gone.
    }
  };

  const cancel = (job: Job) => {
    if (job.retry) {
      clearTimeout(job.retry);
      job.retry = undefined;
      finish(job, 'cancelled', null);
      return;
    }
    const child = job.child;
    if (!child) return;
    job.cancelRequested = true;
    killGroup(child, 'SIGTERM');
    setTimeout(() => {
      if (job.child === child) killGroup(child, 'SIGKILL');
    }, KILL_GRACE_MS).unref();
  };

  const busy = () => [...jobs.values()].filter((j) => j.status === 'running').length >= cfg.maxRunning;
  const startJob = (body: unknown): Job => launch(parseRunRequest(body)); // throws on invalid input

  const launch = ({ useCookiesFile, ...opts }: RunRequest, onEnd?: Job['onEnd']): Job => {
    if (useCookiesFile && !(cfg.cookiesFile && existsSync(cfg.cookiesFile))) throw new Error('No cookies file is mounted in the container');
    const id = randomUUID();
    let cookiesCopy: string | undefined;
    if (useCookiesFile) {
      cookiesCopy = join(tmpdir(), `dlc-cookies-${id}.txt`);
      copyFileSync(cfg.cookiesFile, cookiesCopy);
      chmodSync(cookiesCopy, 0o600);
    }
    const report = ['--print-to-file', 'after_move:filepath', producedList(id)];
    const argv = [
      ...cfg.ytDlpPrefix,
      '--newline',
      '--color',
      'never',
      ...report,
      ...argValues(
        buildYtDlpArgs({
          ...opts,
          cookiesFile: cookiesCopy,
          ffmpegPath: undefined,
          outputPath: cfg.downloadDir,
          separator: '/',
        }),
      ),
    ];
    const job: Job = {
      id,
      url: opts.url,
      status: 'running',
      startedAt: Date.now(),
      exitCode: null,
      lines: [],
      files: [],
      listeners: new Set(),
      cookiesCopy,
      onEnd,
    };
    jobs.set(job.id, job);
    const run = (attempt: number) => {
      job.retry = undefined;
      job.tries = attempt;
      const end = argv.lastIndexOf('--'); // options must come before the URL separator
      const args = attempt === 1 ? argv : [...argv.slice(0, end), ...RETRY_ARGS, ...argv.slice(end)];
      addLine(
        job,
        `$ ${cfg.ytDlpBin} ${args
          .slice(cfg.ytDlpPrefix.length)
          .filter((a) => !report.includes(a))
          .join(' ')}`,
      );
      const child = spawn(cfg.ytDlpBin, args, {
        cwd: cfg.downloadDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        detached: process.platform !== 'win32', // own process group, so cancel can stop ffmpeg too
      });
      job.child = yieldToStream(child);
      let blocked = false;
      const read = (line: string) => {
        blocked ||= BOT_CHECK.test(line);
        addLine(job, line);
      };
      for (const stream of [child.stdout, child.stderr]) {
        let tail = '';
        stream.setEncoding('utf8');
        stream.on('data', (chunk: string) => {
          const parts = (tail + chunk).split(/\r?\n|\r/);
          tail = parts.pop() ?? '';
          parts.forEach(read);
        });
        stream.on('end', () => read(tail));
      }
      child.on('error', (err) => {
        addLine(job, `Failed to start: ${err.message}`);
        finish(job, 'failed', null);
      });
      child.on('close', (code, signal) => {
        if (signal || job.cancelRequested) return finish(job, 'cancelled', null);
        if (code === 0) return finish(job, 'done', code);
        if (blocked && job.status === 'running') {
          if (attempt < MAX_ATTEMPTS) {
            job.child = undefined;
            addLine(job, `(YouTube's bot check blocked this try; retrying, ${attempt + 1} of ${MAX_ATTEMPTS})`);
            job.retry = setTimeout(() => run(attempt + 1), cfg.retryDelayMs);
            return;
          }
          addLine(job, `(Still blocked after ${MAX_ATTEMPTS} tries. Try again later, or add a cookies.txt: see the README.)`);
        }
        finish(job, 'failed', code);
      });
    };
    run(1);
    return job;
  };

  /** Why a run failed: yt-dlp's last error, or else the last thing the log says. */
  const failureOf = (j: Job) => ([...j.lines].reverse().find((l) => l.startsWith('ERROR:')) ?? j.lines.at(-1))?.slice(0, 300);
  const summary = (j: Job) => ({
    id: j.id,
    url: j.url,
    status: j.status,
    startedAt: j.startedAt,
    exitCode: j.exitCode,
    ...(j.status === 'failed' ? { error: failureOf(j) } : {}),
  });

  /** GET /api/jobs: every job, newest first. */
  const handleList = (res: ServerResponse) => send(res, 200, [...jobs.values()].map(summary).reverse());

  /** POST /api/jobs: start a download. */
  const handleStart = async (req: IncomingMessage, res: ServerResponse) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    if (busy()) return send(res, 429, { error: 'Too many running jobs' });
    let body: unknown;
    try {
      body = await readJson(req);
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    try {
      return send(res, 201, summary(startJob(body)));
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
  };

  /** /api/jobs/<id> (GET the job, DELETE cancels it) and /api/jobs/<id>/events (GET the log as a stream). False: not a job path. */
  const handleOne = (req: IncomingMessage, res: ServerResponse, path: string): boolean => {
    const m = path.match(/^\/api\/jobs\/([0-9a-f-]{36})(\/events)?$/);
    if (!m) return false;
    const job = jobs.get(m[1]);
    if (!job) {
      send(res, 404, { error: 'Unknown job' });
      return true;
    }
    const method = req.method ?? 'GET';
    if (m[2] && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      for (const l of job.lines) res.write(`event: line\ndata: ${JSON.stringify(l)}\n\n`);
      if (job.status !== 'running') {
        res.write(`event: end\ndata: ${JSON.stringify({ status: job.status, exitCode: job.exitCode, files: job.files })}\n\n`);
        res.end();
        return true;
      }
      job.listeners.add(res);
      req.on('close', () => job.listeners.delete(res));
      return true;
    }
    if (!m[2] && method === 'GET') {
      send(res, 200, { ...summary(job), lines: job.lines, files: job.files });
      return true;
    }
    if (!m[2] && method === 'DELETE') {
      cancel(job);
      send(res, 202, summary(job));
      return true;
    }
    return false;
  };

  /** Stop everything that is running, when the server shuts down. */
  const stopAll = () => {
    for (const j of jobs.values()) {
      clearTimeout(j.retry);
      if (j.child) killGroup(j.child, 'SIGTERM');
    }
  };

  return { jobs, launch, busy, handleList, handleStart, handleOne, stopAll };
};

export type JobRunner = ReturnType<typeof createJobs>;
