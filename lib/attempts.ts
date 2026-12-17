// What has been tried for a link saved in Notes: runs from the container's job list, copies from the saved history.
import { cleanUrl } from './args.ts';
import type { HistoryEntry } from './history.ts';
import type { JobStatus, JobSummary } from './runner.ts';

export interface Attempt {
  at: number;
  via: 'copy' | 'run';
  /** Missing when nothing can say how it ended: a copied command, or a run whose job is no longer kept. */
  status?: JobStatus;
  error?: string;
}

/** `done` once any attempt downloaded it; otherwise how the newest attempt went. */
export type LinkState = JobStatus | 'unknown' | 'untried';

/** Links differing only in tracking parameters are the same link. */
const keyOf = (url: string) => cleanUrl(url, true);

/** Newest first. */
export const attemptsFor = (link: string, jobs: readonly JobSummary[], history: readonly HistoryEntry[]): Attempt[] => {
  const key = keyOf(link);
  const runs: Attempt[] = jobs
    .filter((j) => keyOf(j.url) === key)
    .map((j) => ({ at: j.startedAt, via: 'run', status: j.status, ...(j.error ? { error: j.error } : {}) }));
  // History also notes runs; those are only worth showing once the job that says how they ended is gone.
  const saved: Attempt[] = history
    .filter((e) => keyOf(e.url) === key && (e.via === 'copy' || runs.length === 0))
    .map((e) => ({ at: e.at, via: e.via }));
  return [...runs, ...saved].sort((a, b) => b.at - a.at);
};

export const linkState = (attempts: readonly Attempt[]): LinkState => {
  if (attempts.some((a) => a.status === 'done')) return 'done';
  if (attempts.some((a) => a.status === 'running')) return 'running';
  if (attempts.length === 0) return 'untried';
  return attempts[0].status ?? 'unknown';
};
