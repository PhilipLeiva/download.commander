import React, { useEffect, useRef, useState } from 'react';
import { HiPlay, HiStop } from 'react-icons/hi2';
import type { CommandConfig } from '../types';
import { cancelJob, fetchHealth, fileUrl, listFiles, startJob, type FileInfo, type Health, type JobStatus } from '../lib/runner';

const STATUS_STYLE: Record<JobStatus, string> = {
  running: 'text-yellow-400',
  done: 'text-green-400',
  failed: 'text-red-400',
  cancelled: 'text-slate-400',
};

/** Shown only when the app is served by the container server (GET /api/health succeeds). */
const RunPanel: React.FC<{ config: CommandConfig; onRun?: () => void }> = ({ config, onRun }) => {
  const [health, setHealth] = useState<Health | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const sourceRef = useRef<EventSource | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then((h) => {
      setHealth(h);
      if (h) listFiles().then(setFiles);
    });
    return () => {
      ctrl.abort();
      sourceRef.current?.close();
    };
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines]);

  if (!health) return null;

  const run = async () => {
    setError(null);
    setLines([]);
    try {
      const { id } = await startJob(config);
      onRun?.();
      setJobId(id);
      setStatus('running');
      sourceRef.current?.close();
      const es = new EventSource(`/api/jobs/${id}/events`);
      sourceRef.current = es;
      es.addEventListener('line', (e) => setLines((prev) => [...prev.slice(-1999), JSON.parse((e as MessageEvent).data)]));
      es.addEventListener('end', (e) => {
        setStatus(JSON.parse((e as MessageEvent).data).status);
        es.close();
        listFiles().then(setFiles);
      });
      es.onerror = () => {
        es.close();
        setStatus((s) => (s === 'running' ? 'failed' : s));
      };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start');
    }
  };

  const running = status === 'running';
  return (
    <div className="mt-6 bg-slate-800/50 rounded-xl border border-slate-700 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Run in container</span> · yt-dlp {health.ytDlp ?? 'not found'} · files are saved to{' '}
          <code className="font-mono">{health.hostDownloadDir ?? health.downloadDir}</code>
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
            onClick={run}
            disabled={!config.url.trim()}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <HiPlay className="w-4 h-4" /> Run here
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        {health.hostDownloadDir?.startsWith('.')
          ? 'That folder is next to compose.yaml on your computer. '
          : 'That folder is on your computer. '}
        You can also save any file from the list below.
      </p>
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
                  <a href={fileUrl(f.path)} download className="text-emerald-400 hover:underline">
                    Download
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default RunPanel;
