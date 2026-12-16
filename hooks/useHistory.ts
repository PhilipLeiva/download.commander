import { useCallback, useEffect, useState } from 'react';
import { HISTORY_KEY, applyOp, parseHistory, type HistoryEntry, type HistoryOp, type LinkInfo, type Snapshot } from '../lib/history';
import { getHistory, sendHistoryOp } from '../lib/runner';

const readLocal = (): HistoryEntry[] => {
  try {
    return parseHistory(window.localStorage.getItem(HISTORY_KEY));
  } catch {
    return [];
  }
};

/** Changes go to the server one after another, so they land in order. */
let sending: Promise<unknown> = Promise.resolve();

/**
 * The saved history. With the container (`server`) it lives in the container's data folder, so every device sees the
 * same list; otherwise in this browser. `keep` off records nothing new, while pinning, removing and clearing still work.
 */
export const useHistory = (server: boolean, keep: boolean) => {
  const [store, setStore] = useState({ server, list: server ? [] : readLocal() });
  const [error, setError] = useState('');
  // Switching between the two places (the container answered, or the user signed out) starts from that place's list.
  if (store.server !== server) setStore({ server, list: server ? [] : readLocal() });

  useEffect(() => {
    if (!server) return;
    let live = true;
    getHistory().then(
      (list) => live && setStore({ server: true, list }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [server]);

  useEffect(() => {
    if (store.server) return;
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(store.list));
    } catch {
      // Storage unavailable: history lasts for this visit only.
    }
  }, [store]);

  /** Shown at once; with the container it is also sent, and the server's answer replaces the list. */
  const change = useCallback(
    (op: HistoryOp) => {
      setStore((s) => ({ ...s, list: applyOp(s.list, op) }));
      if (!server) return;
      sending = sending.then(() =>
        sendHistoryOp(op).then(
          (list) => {
            setError('');
            setStore({ server: true, list });
          },
          (e: unknown) => setError(e instanceof Error ? e.message : 'Could not save the history'),
        ),
      );
    },
    [server],
  );

  const record = useCallback(
    (url: string, command: string, via: HistoryEntry['via'], extra?: { info?: LinkInfo; options?: Snapshot }) => {
      const clean = url.trim();
      if (!clean || !keep) return;
      change({ op: 'add', entry: { at: Date.now(), url: clean, command, via, ...extra } });
    },
    [change, keep],
  );
  const setInfo = useCallback((url: string, info: LinkInfo) => change({ op: 'info', url: url.trim(), info }), [change]);
  const pin = useCallback((e: HistoryEntry, pinned: boolean) => change({ op: 'pin', url: e.url, command: e.command, pinned }), [change]);
  const remove = useCallback((e: HistoryEntry) => change({ op: 'remove', url: e.url, command: e.command }), [change]);
  const clear = useCallback(() => change({ op: 'clear' }), [change]);
  return { history: store.list, error, record, setInfo, pin, remove, clear };
};
