// Minimal API + static file server. Runs yt-dlp with an argv array (never through a shell).
// Node >= 22.18 runs this file directly (type stripping): `node server/index.ts`.
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { argValues, buildYtDlpArgs } from '../lib/args.ts';
import { parseRunRequest } from './validate.ts';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '0.0.0.0';
const DOWNLOAD_DIR = resolve(process.env.DOWNLOAD_DIR ?? './downloads');
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? './dist');
const YTDLP_BIN = process.env.YTDLP_BIN ?? 'yt-dlp';
// Shown in the UI: where DOWNLOAD_DIR lives on the user's machine (compose sets it from DOWNLOADS_DIR).
const HOST_DOWNLOAD_HINT = process.env.HOST_DOWNLOAD_HINT ?? '';
const MAX_RUNNING = Number(process.env.MAX_RUNNING_JOBS ?? 2);
const MAX_LOG_LINES = 5000;
const MAX_JOBS_KEPT = 50;
// Hostnames the browser may use to reach this server (DNS-rebinding / cross-site protection).
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS ?? 'localhost,127.0.0.1,[::1]').split(',').map((h) => h.trim());

type Status = 'running' | 'done' | 'failed' | 'cancelled';
interface Job {
  id: string;
  url: string;
  status: Status;
  startedAt: number;
  exitCode: number | null;
  lines: string[];
  child?: ChildProcess;
  listeners: Set<ServerResponse>;
}
const jobs = new Map<string, Job>();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.map': 'application/json',
};

const send = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

const hostnameOf = (hostHeader: string | undefined) => (hostHeader ?? '').replace(/:\d+$/, '').toLowerCase();

/** Reject requests whose Host or Origin is not one we expect. */
const originAllowed = (req: IncomingMessage) => {
  if (!ALLOWED_HOSTS.includes(hostnameOf(req.headers.host))) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host.toLowerCase() !== (req.headers.host ?? '').toLowerCase()) return false;
    } catch {
      return false;
    }
  }
  return true;
};

const readJson = (req: IncomingMessage): Promise<unknown> =>
  new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 16_384) {
        fail(new Error('Request too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        fail(new Error('Invalid JSON'));
      }
    });
    req.on('error', fail);
  });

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

const finish = (job: Job, status: Status, code: number | null) => {
  if (job.status !== 'running') return;
  job.status = status;
  job.exitCode = code;
  job.child = undefined;
  emit(job, 'end', { status, exitCode: code });
  for (const l of job.listeners) l.end();
  job.listeners.clear();
  // Drop the oldest finished jobs.
  const finished = [...jobs.values()].filter((j) => j.status !== 'running');
  for (const j of finished.slice(0, Math.max(0, finished.length - MAX_JOBS_KEPT))) jobs.delete(j.id);
};

const startJob = (body: unknown): Job => {
  const opts = parseRunRequest(body); // throws on invalid input
  const argv = [
    '--newline',
    '--color',
    'never',
    ...argValues(buildYtDlpArgs({ ...opts, ffmpegPath: undefined, outputPath: DOWNLOAD_DIR, separator: '/' })),
  ];
  const job: Job = {
    id: randomUUID(),
    url: opts.url,
    status: 'running',
    startedAt: Date.now(),
    exitCode: null,
    lines: [],
    listeners: new Set(),
  };
  jobs.set(job.id, job);
  addLine(job, `$ ${YTDLP_BIN} ${argv.join(' ')}`);
  const child = spawn(YTDLP_BIN, argv, { cwd: DOWNLOAD_DIR, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  job.child = child;
  for (const stream of [child.stdout, child.stderr]) {
    let tail = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk: string) => {
      const parts = (tail + chunk).split(/\r?\n|\r/);
      tail = parts.pop() ?? '';
      parts.forEach((p) => addLine(job, p));
    });
    stream.on('end', () => addLine(job, tail));
  }
  child.on('error', (err) => {
    addLine(job, `Failed to start: ${err.message}`);
    finish(job, 'failed', null);
  });
  child.on('close', (code, signal) => {
    if (signal) finish(job, 'cancelled', null);
    else finish(job, code === 0 ? 'done' : 'failed', code);
  });
  return job;
};

const summary = (j: Job) => ({ id: j.id, url: j.url, status: j.status, startedAt: j.startedAt, exitCode: j.exitCode });

const versionCache: { ytDlp?: string } = {};
const probeVersion = () =>
  new Promise<string | undefined>((ok) =>
    execFile(YTDLP_BIN, ['--version'], { timeout: 10_000 }, (e, out) => ok(e ? undefined : out.trim())),
  );

const handleApi = async (req: IncomingMessage, res: ServerResponse, path: string) => {
  const method = req.method ?? 'GET';
  if (path === '/api/health' && method === 'GET') {
    versionCache.ytDlp ??= await probeVersion(); // retried on the next call while undefined
    return send(res, 200, {
      ok: true,
      ytDlp: versionCache.ytDlp ?? null,
      downloadDir: DOWNLOAD_DIR,
      hostDownloadDir: HOST_DOWNLOAD_HINT || null,
    });
  }
  if (path === '/api/jobs' && method === 'GET') {
    return send(res, 200, [...jobs.values()].map(summary).reverse());
  }
  if (path === '/api/jobs' && method === 'POST') {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    if ([...jobs.values()].filter((j) => j.status === 'running').length >= MAX_RUNNING)
      return send(res, 429, { error: 'Too many running jobs' });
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
  }
  if (path === '/api/files' && method === 'GET') return send(res, 200, await listFiles());
  if (path === '/api/file' && method === 'GET') {
    const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
    return await sendFile(res, rel);
  }
  const m = path.match(/^\/api\/jobs\/([0-9a-f-]{36})(\/events)?$/);
  const job = m ? jobs.get(m[1]) : undefined;
  if (m && !job) return send(res, 404, { error: 'Unknown job' });
  if (job && m![2] && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    for (const l of job.lines) res.write(`event: line\ndata: ${JSON.stringify(l)}\n\n`);
    if (job.status !== 'running') {
      res.write(`event: end\ndata: ${JSON.stringify({ status: job.status, exitCode: job.exitCode })}\n\n`);
      return res.end();
    }
    job.listeners.add(res);
    req.on('close', () => job.listeners.delete(res));
    return;
  }
  if (job && !m![2] && method === 'GET') return send(res, 200, { ...summary(job), lines: job.lines });
  if (job && !m![2] && method === 'DELETE') {
    job.child?.kill('SIGTERM');
    return send(res, 202, summary(job));
  }
  return send(res, 404, { error: 'Not found' });
};

interface FileInfo {
  path: string;
  size: number;
  modified: number;
}

/** Files under DOWNLOAD_DIR, newest first (bounded depth and count). */
const listFiles = async (): Promise<FileInfo[]> => {
  const out: FileInfo[] = [];
  const walk = async (dir: string, depth: number) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (out.length >= 500) return;
      const full = join(dir, e.name);
      if (e.isDirectory() && depth < 4) await walk(full, depth + 1);
      else if (e.isFile() && !e.name.endsWith('.part') && !e.name.endsWith('.ytdl')) {
        const st = await stat(full);
        out.push({ path: relative(DOWNLOAD_DIR, full).split(sep).join('/'), size: st.size, modified: st.mtimeMs });
      }
    }
  };
  await walk(DOWNLOAD_DIR, 0).catch(() => undefined);
  return out.sort((a, b) => b.modified - a.modified);
};

const sendFile = async (res: ServerResponse, rel: string) => {
  const target = resolve(DOWNLOAD_DIR, rel);
  let real: string;
  try {
    real = await realpath(target);
  } catch {
    return send(res, 404, { error: 'Not found' });
  }
  const root = await realpath(DOWNLOAD_DIR);
  if (!rel || !real.startsWith(root + sep) || !(await stat(real)).isFile()) return send(res, 404, { error: 'Not found' });
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': (await stat(real)).size,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(basename(real))}`,
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(real).pipe(res);
};

const serveStatic = (req: IncomingMessage, res: ServerResponse, path: string) => {
  let rel: string;
  try {
    rel = decodeURIComponent(path);
  } catch {
    res.writeHead(400).end();
    return;
  }
  let file = normalize(join(STATIC_DIR, rel));
  if (file !== STATIC_DIR && !file.startsWith(STATIC_DIR + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(STATIC_DIR, 'index.html'); // SPA fallback
  if (!existsSync(file)) {
    res.writeHead(404).end('Frontend not built. Run `npm run build`.');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
};

const server = createServer(async (req, res) => {
  try {
    if (!originAllowed(req)) return send(res, 403, { error: 'Host or origin not allowed' });
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path.startsWith('/api/')) return await handleApi(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
    serveStatic(req, res, path);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Internal error' });
  }
});

server.listen(PORT, HOST, () => console.log(`dl-commander listening on http://${HOST}:${PORT}, downloads in ${DOWNLOAD_DIR}`));

const shutdown = () => {
  for (const j of jobs.values()) j.child?.kill('SIGTERM');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
