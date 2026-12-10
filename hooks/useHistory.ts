import { useCallback, useEffect, useState } from 'react';
import { HISTORY_KEY, addEntry, parseHistory, type HistoryEntry } from '../lib/history';

const read = (): HistoryEntry[] => {
  try {
    return parseHistory(window.localStorage.getItem(HISTORY_KEY));
  } catch {
    return [];
  }
};

export const useHistory = () => {
  const [history, setHistory] = useState<HistoryEntry[]>(read);
  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Storage unavailable: history lasts for this visit only.
    }
  }, [history]);
  const record = useCallback((url: string, command: string, via: HistoryEntry['via']) => {
    if (!url.trim()) return;
    setHistory((h) => addEntry(h, { at: Date.now(), url: url.trim(), command, via }));
  }, []);
  const clear = useCallback(() => setHistory([]), []);
  return { history, record, clear };
};
