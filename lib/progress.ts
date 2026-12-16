// Pure helpers for reading yt-dlp output in the UI.

export interface Progress {
  percent: number;
  /** e.g. "1.20MiB/s", if yt-dlp printed it. */
  speed?: string;
  /** e.g. "00:03", if yt-dlp printed it. */
  eta?: string;
}

/** Parses a `[download]  42.3% of ~ 5.00MiB at 1.2MiB/s ETA 00:03` line; null for any other line. */
export const parseProgress = (line: string): Progress | null => {
  const m = line.match(/^\[download\]\s+(\d{1,3}(?:\.\d+)?)%/);
  if (!m) return null;
  const percent = Number(m[1]);
  if (percent > 100) return null;
  const speed = line.match(/\bat\s+(\S+\/s)/)?.[1];
  const eta = line.match(/\bETA\s+(\S+)/)?.[1];
  return { percent, speed, eta };
};

/** The latest progress found in a log, scanning from the end. */
export const latestProgress = (lines: string[]): Progress | null => {
  for (let i = lines.length - 1; i >= 0; i--) {
    const p = parseProgress(lines[i]);
    if (p) return p;
  }
  return null;
};

/** Days since a yt-dlp release, from a version like `2026.12.06`; null if the version is not a date. */
export const ytDlpAgeDays = (version: string | null, now: Date = new Date()): number | null => {
  const m = version?.match(/^(\d{4})\.(\d{2})\.(\d{2})/);
  if (!m) return null;
  const released = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.max(0, Math.floor((now.getTime() - released) / 86_400_000));
};

/** True when yt-dlp reported a video as unavailable or login-gated, which a signed-in cookies.txt often fixes. */
export const needsLoginHint = (lines: string[]): boolean =>
  lines.some((l) =>
    /ERROR:.*(Video unavailable|This video is not available|Sign in to confirm|age-restricted|members-only|Private video)/i.test(l),
  );
