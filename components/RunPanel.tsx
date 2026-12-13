import React, { useEffect, useRef, useState } from 'react';
import { HiPlay, HiStop } from 'react-icons/hi2';
import type { CommandConfig } from '../types';
import { looksLikePlaylist } from '../lib/args';
import { latestProgress, ytDlpAgeDays } from '../lib/progress';
import {
  cancelJob,
  fileUrl,
  getJobLog,
  listFiles,
  listJobs,
  login,
  logout,
  startJob,
  type FileInfo,
  type Health,
  type JobStatus,
  type JobSummary,
} from '../lib/runner';
import { mediaType } from '../lib/media';
import Checkbox from './Checkbox';
import { trackFromFile, type Player } from '../hooks/usePlayer';

const STATUS_STYLE: Record<JobStatus, string> = {
  running: 'text-yellow-400',
  done: 'text-green-400',
  failed: 'text-red-400',
  cancelled: 'text-slate-400',
};

const OLD_YTDLP_DAYS = 90;

interface Props {
  config: CommandConfig;
  health: Health | null | undefined;
  reload: () => void;
  player: Player;
  onRun?: () => void;
}

/** Shown only when the app is served by the container server (GET /api/health succeeds). */
const RunPanel: React.FC<Props> = ({ config, health, reload, player, onRun }) => {
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [past, setPast] = useState<JobSummary[]>([]);
  const [useCookies, setUseCookies] = useState(false);
  // The link and options the user was warned about; a different link or option set is a new question.
  const [warnedKey, setWarnedKey] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  const refresh = () => {
    listFiles().then(setFiles);
    listJobs().then(setPast);
  };

  // Once signed in (or when no sign-in is needed), load the file list and past runs; close the log stream on unmount.
  const ready = Boolean(health?.loggedIn);
  useEffect(() => {
    if (ready) refresh();
  }, [ready]);
  useEffect(() => () => sourceRef.current?.close(), []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines]);

  const requestKey = JSON.stringify([config.url, config.playlistMode, config.playlistItems, config.stripUrlParams]);
  const confirmPlaylist = warnedKey === requestKey;

  if (!health) return null;

  const playable = files.filter((f) => mediaType(f.path));

  if (health.authRequired && !health.loggedIn) {
    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      setLoginError(null);
      const err = await login(token);
      if (err) return setLoginError(err);
      setToken('');
      reload();
    };
    return (
      <form onSubmit={submit} className="mt-6 bg-slate-800/50 rounded-xl border border-slate-700 p-4 text-left">
        <label htmlFor="auth-token" className="block text-xs font-semibold text-slate-200 mb-1">
          Sign in to run downloads in the container
        </label>
        <p className="text-xs text-slate-400 mb-2">This is the AUTH_TOKEN set in compose.yaml or your environment.</p>
        <div className="flex gap-2">
          <input
            id="auth-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="current-password"
            className="flex-1 bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!token}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            Sign in
          </button>
        </div>
        {loginError && (
          <p role="alert" className="mt-2 text-sm text-red-400">
            {loginError}
          </p>
        )}
      </form>
    );
  }

  const attach = (id: string) => {
    sourceRef.current?.close();
    const es = new EventSource(`/api/jobs/${id}/events`);
    sourceRef.current = es;
    es.addEventListener('line', (e) => setLines((prev) => [...prev.slice(-1999), JSON.parse((e as MessageEvent).data)]));
    es.addEventListener('end', (e) => {
      setStatus(JSON.parse((e as MessageEvent).data).status);
      es.close();
      refresh();
    });
    es.onerror = () => {
      es.close();
      setStatus((s) => (s === 'running' ? 'failed' : s));
    };
  };

  const run = async () => {
    setError(null);
    setLines([]);
    setWarnedKey(null);
    try {
      const { id } = await startJob(config, useCookies && Boolean(health.cookiesFile));
      onRun?.();
      setJobId(id);
      setStatus('running');
      attach(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start');
    }
  };

  const onRunClick = () => {
    if (!confirmPlaylist && looksLikePlaylist(config.url, config)) return setWarnedKey(requestKey);
    void run();
  };

  const showPast = async (j: JobSummary) => {
    sourceRef.current?.close();
    setJobId(j.id);
    setStatus(j.status);
    setError(null);
    setLines(await getJobLog(j.id));
    if (j.status === 'running') attach(j.id);
  };

  const running = status === 'running';
  const progress = running ? latestProgress(lines) : null;
  const age = ytDlpAgeDays(health.ytDlp ?? null);
  return (
    <div className="mt-6 bg-slate-800/50 rounded-xl border border-slate-700 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Run here (in the container)</span> · yt-dlp {health.ytDlp ?? 'not found'} · files
          are saved to <code className="font-mono">{health.hostDownloadDir ?? health.downloadDir}</code>
          {status && (
            <>
              {' '}
              · <span className={STATUS_STYLE[status]}>{status}</span>
            </>
          )}
        </div>
        {running ? (
          <button
            onClick={() => jobId && cancelJob(jobId)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold cursor-pointer"
          >
            <HiStop className="w-4 h-4" /> Cancel
          </button>
        ) : (
          <button
            onClick={onRunClick}
            disabled={!config.url.trim()}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <HiPlay className="w-4 h-4" /> {confirmPlaylist ? 'Run the whole playlist' : 'Run here'}
          </button>
        )}
      </div>
      {confirmPlaylist && (
        <p role="alert" className="mt-2 text-sm text-yellow-400">
          This link looks like a playlist, so every item in it will be downloaded. Choose "Only this video" or enter playlist items under
          More options to limit it, or click the green button again to continue.
        </p>
      )}
      {age !== null && age > OLD_YTDLP_DAYS && (
        <p className="mt-2 text-xs text-yellow-400">
          This yt-dlp is {age} days old. Sites change often, so downloads may fail. Update it with{' '}
          <code className="font-mono">npm run docker:update</code>.
        </p>
      )}
      {health.cookiesFile && (
        <div className="mt-3">
          <Checkbox checked={useCookies} onChange={setUseCookies} label="Use cookies.txt (for videos that need a login)" />
        </div>
      )}
      <p className="mt-2 text-xs text-slate-400">
        {health.hostDownloadDir?.startsWith('.')
          ? 'That folder is next to compose.yaml on your computer. '
          : 'That folder is on your computer. '}
        Run here uses the options above and the output template, but not the Target or path settings, because the container has its own
        yt-dlp and ffmpeg. You can also save any file from the list below.
        {health.authRequired && (
          <>
            {' '}
            <button
              onClick={() =>
                logout().then(() => {
                  player.close();
                  reload();
                })
              }
              className="underline hover:text-slate-200 cursor-pointer"
            >
              Sign out
            </button>
          </>
        )}
      </p>
      {progress && (
        <div className="mt-3">
          <div className="flex justify-between text-xs text-slate-400 mb-1">
            <span>{progress.percent.toFixed(1)}%</span>
            <span>{[progress.speed, progress.eta && `ETA ${progress.eta}`].filter(Boolean).join(' · ')}</span>
          </div>
          <progress
            value={progress.percent}
            max={100}
            aria-label="Download progress"
            className="w-full h-2 [&::-webkit-progress-bar]:bg-slate-700 [&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500 rounded"
          />
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {lines.length > 0 && (
        <pre
          role="log"
          aria-live="polite"
          ref={logRef}
          className="mt-3 max-h-72 overflow-auto bg-slate-950 rounded-lg p-3 text-xs font-mono text-slate-300 whitespace-pre-wrap break-all"
        >
          {lines.join('\n')}
        </pre>
      )}
      {files.length > 0 && (
        <div className="mt-4">
          <h4 className="text-xs font-semibold text-slate-300 mb-2">Downloaded files</h4>
          <ul className="space-y-1 max-h-48 overflow-auto">
            {files.map((f) => (
              <li key={f.path} className="flex items-center justify-between gap-3 text-xs bg-slate-900/60 rounded px-3 py-1.5">
                <span className="truncate text-slate-300" title={f.path}>
                  {f.path}
                </span>
                <span className="shrink-0 flex items-center gap-3 text-slate-400">
                  {(f.size / 1_048_576).toFixed(1)} MB
                  {mediaType(f.path) && (
                    <button
                      onClick={() =>
                        player.play(
                          playable.map((p) => trackFromFile(p.path)),
                          playable.indexOf(f),
                        )
                      }
                      aria-label={`Play ${f.path}`}
                      className="text-emerald-400 hover:underline cursor-pointer"
                    >
                      Play
                    </button>
                  )}
                  {mediaType(f.path) && (
                    <button
                      onClick={() => player.enqueue(trackFromFile(f.path))}
                      aria-label={`Add ${f.path} to queue`}
                      className="text-emerald-400 hover:underline cursor-pointer"
                    >
                      Queue
                    </button>
                  )}
                  <a href={fileUrl(f.path)} download className="text-emerald-400 hover:underline">
                    Download
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {past.length > 0 && (
        <details className="mt-4">
          <summary className="text-xs font-semibold text-slate-300 cursor-pointer select-none">Past runs ({past.length})</summary>
          <ul className="mt-2 space-y-1 max-h-48 overflow-auto">
            {past.map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 text-xs bg-slate-900/60 rounded px-3 py-1.5">
                <span className="truncate text-slate-300" title={j.url}>
                  {j.url}
                </span>
                <span className="shrink-0 flex items-center gap-3 text-slate-400">
                  <span className={STATUS_STYLE[j.status]}>{j.status}</span>
                  {new Date(j.startedAt).toLocaleString()}
                  <button onClick={() => showPast(j)} className="text-emerald-400 hover:underline cursor-pointer">
                    View log
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default RunPanel;
