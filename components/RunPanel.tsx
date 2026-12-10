import React, { useEffect, useRef, useState } from 'react';
import { HiPlay, HiStop } from 'react-icons/hi2';
import type { CommandConfig } from '../types';
import { cancelJob, fetchHealth, startJob, type Health, type JobStatus } from '../lib/runner';

const STATUS_STYLE: Record<JobStatus, string> = {
  running: 'text-yellow-400',
  done: 'text-green-400',
  failed: 'text-red-400',
  cancelled: 'text-slate-400',
};

/** Shown only when the app is served by the container server (GET /api/health succeeds). */
const RunPanel: React.FC<{ config: CommandConfig }> = ({ config }) => {
  const [health, setHealth] = useState<Health | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then(setHealth);
    return () => { ctrl.abort(); sourceRef.current?.close(); };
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
      setJobId(id);
      setStatus('running');
      sourceRef.current?.close();
      const es = new EventSource(`/api/jobs/${id}/events`);
      sourceRef.current = es;
      es.addEventListener('line', (e) => setLines((prev) => [...prev.slice(-1999), JSON.parse((e as MessageEvent).data)]));
      es.addEventListener('end', (e) => {
        setStatus(JSON.parse((e as MessageEvent).data).status);
        es.close();
      });
      es.onerror = () => { es.close(); setStatus((s) => (s === 'running' ? 'failed' : s)); };
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start');
    }
  };

  const running = status === 'running';
  return (
    <div className="mt-6 bg-slate-800/50 rounded-xl border border-slate-700 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          <span className="font-semibold text-slate-200">Run in container</span>
          {' '}· yt-dlp {health.ytDlp ?? 'not found'} · saves to <code className="font-mono">{health.downloadDir}</code>
          {status && <> · <span className={STATUS_STYLE[status]}>{status}</span></>}
        </div>
        {running ? (
          <button onClick={() => jobId && cancelJob(jobId)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold cursor-pointer">
            <HiStop className="w-4 h-4" /> Cancel
          </button>
        ) : (
          <button onClick={run} disabled={!config.url.trim()} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
            <HiPlay className="w-4 h-4" /> Run here
          </button>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {lines.length > 0 && (
        <pre ref={logRef} className="mt-3 max-h-72 overflow-auto bg-slate-950 rounded-lg p-3 text-xs font-mono text-slate-300 whitespace-pre-wrap break-all">{lines.join('\n')}</pre>
      )}
    </div>
  );
};

export default RunPanel;
