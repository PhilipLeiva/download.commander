import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelConvert, convertStatus, startConvert, type ConvertStatus } from '../lib/runner';

const POLL_MS = 1000;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface Job extends ConvertStatus {
  file: string;
}

/** "Play anyway" for one file: start the conversion, follow its progress, and say when the converted copy can be played. */
export const useConvert = (file: string | undefined) => {
  const [job, setJob] = useState<Job | null>(null);
  const run = useRef(0);
  // Leaving the file (or the page) ends the watching; the conversion itself carries on in the container.
  useEffect(() => {
    const mine = run;
    return () => {
      mine.current += 1;
    };
  }, [file]);

  const start = useCallback(async () => {
    if (!file) return;
    const token = ++run.current;
    try {
      let status = await startConvert(file);
      while (token === run.current) {
        setJob({ file, ...status });
        if (status.state !== 'running') return;
        await sleep(POLL_MS);
        if (token !== run.current) return;
        status = await convertStatus(file);
      }
    } catch (e) {
      if (token === run.current)
        setJob({ file, state: 'failed', percent: 0, error: e instanceof Error ? e.message : 'Could not convert this file' });
    }
  }, [file]);

  const cancel = useCallback(() => {
    if (file) void cancelConvert(file).catch(() => undefined);
  }, [file]);

  const mine = job?.file === file ? job : null;
  return { status: mine, ready: mine?.state === 'done', start, cancel };
};
