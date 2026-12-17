import { useEffect, useState } from 'react';
import { listJobs, type JobSummary } from '../lib/runner';

const POLL_MS = 3000;

/** The container's job list (empty without one), read again while something is still running. */
export const useJobList = (server: boolean): JobSummary[] => {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const running = jobs.some((j) => j.status === 'running');

  useEffect(() => {
    if (!server) return;
    let live = true;
    const read = () =>
      listJobs().then(
        (next) => live && setJobs(next),
        () => undefined,
      );
    void read();
    const timer = running ? setInterval(read, POLL_MS) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [server, running]);

  return server ? jobs : [];
};
