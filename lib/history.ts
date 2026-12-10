// Local command history: pure helpers, persisted by hooks/useHistory.ts. Stored in the browser only.
export interface HistoryEntry {
  at: number;
  url: string;
  command: string;
  /** How it was used: copied to a terminal or run in the container. */
  via: 'copy' | 'run';
}

export const HISTORY_KEY = 'dl-commander-history';
export const HISTORY_LIMIT = 25;

/** Newest first; the same URL and command moves to the top instead of repeating. */
export const addEntry = (list: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] =>
  [entry, ...list.filter((e) => !(e.url === entry.url && e.command === entry.command))].slice(0, HISTORY_LIMIT);

export const parseHistory = (text: string | null): HistoryEntry[] => {
  if (!text) return [];
  try {
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (e): e is HistoryEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof e.at === 'number' &&
          typeof e.url === 'string' &&
          typeof e.command === 'string' &&
          (e.via === 'copy' || e.via === 'run'),
      )
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
};
