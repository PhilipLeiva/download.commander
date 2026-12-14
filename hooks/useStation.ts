import { useCallback, useEffect, useState } from 'react';
import { getStream, sendStream, type StreamCommand, type StreamStatus } from '../lib/runner';

const POLL_MS = 4000;

/** The container's live stream, refreshed while the page is open. */
export const useStation = (ready: boolean) => {
  const [status, setStatus] = useState<StreamStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    const load = () => getStream().then(setStatus, () => undefined);
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [ready]);

  const send = useCallback(async (command: StreamCommand) => {
    try {
      setStatus(await sendStream(command));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the server');
    }
  }, []);

  return { status: ready ? status : null, error, send };
};

export type Station = ReturnType<typeof useStation>;
