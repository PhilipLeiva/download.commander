// Lyrics from a sidecar file: .lrc (timed lines) or .srt/.vtt captions. Shared by the UI and tests, so no DOM.
export interface LyricLine {
  /** Seconds from the start; null for a line with no timestamp. */
  time: number | null;
  text: string;
}

export interface Sidecar {
  /** `lrc` is meant as lyrics; `captions` are subtitles that happen to sit beside the file. */
  kind: 'lrc' | 'captions';
  name: string;
  text: string;
}

export const SIDECAR_MAX_BYTES = 512 * 1024;
export const SIDECAR_EXTENSIONS = ['.lrc', '.srt', '.vtt'] as const;

const clean = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).replace(/\r\n?/g, '\n');

const LRC_STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/** `[mm:ss.xx]line`, several stamps per line allowed, `[offset:ms]` honoured, id tags such as `[ar:..]` skipped. */
export const parseLrc = (raw: string): LyricLine[] => {
  const lines: LyricLine[] = [];
  let offset = 0;
  for (const row of clean(raw).split('\n')) {
    const offsetTag = /^\s*\[offset:\s*([+-]?\d+)\s*\]/i.exec(row);
    if (offsetTag) {
      offset = Number(offsetTag[1]) / 1000;
      continue;
    }
    if (/^\s*\[[a-z]{2,}:[^\]]*\]\s*$/i.test(row)) continue; // [ar:], [ti:], [by:] ...
    const stamps = [...row.matchAll(LRC_STAMP)];
    // Word-by-word stamps (<mm:ss.xx>) are dropped; the line keeps its own stamp.
    const text = row
      .replace(LRC_STAMP, '')
      .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .trim();
    if (stamps.length === 0) {
      if (text) lines.push({ time: null, text });
      continue;
    }
    for (const s of stamps) {
      const fraction = s[3] ? Number(`0.${s[3]}`) : 0;
      lines.push({ time: Math.max(0, Number(s[1]) * 60 + Number(s[2]) + fraction - offset), text });
    }
  }
  const timed = lines.some((l) => l.time !== null);
  return timed ? lines.filter((l) => l.time !== null).sort((a, b) => a.time! - b.time!) : lines;
};

const CUE = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*/;

/** SRT and WebVTT cues as lines. Consecutive repeats (common in automatic captions) are merged. */
export const parseCaptions = (raw: string): LyricLine[] => {
  const lines: LyricLine[] = [];
  let at: number | null = null;
  let text: string[] = [];
  const flush = () => {
    const joined = text
      .join(' ')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (at !== null && joined && lines[lines.length - 1]?.text !== joined) lines.push({ time: at, text: joined });
    at = null;
    text = [];
  };
  for (const row of clean(raw).split('\n')) {
    const cue = CUE.exec(row);
    if (cue) {
      flush();
      at = Number(cue[1] ?? 0) * 3600 + Number(cue[2]) * 60 + Number(cue[3]) + Number(`0.${cue[4]}`);
    } else if (row.trim() === '') flush();
    else if (at !== null) text.push(row);
  }
  flush();
  return lines;
};

export const parseSidecar = (s: Sidecar): LyricLine[] => (s.kind === 'lrc' ? parseLrc(s.text) : parseCaptions(s.text));

export const isTimed = (lines: LyricLine[]) => lines.length > 0 && lines.every((l) => l.time !== null);

/** Index of the line being sung at `time`, or -1 before the first one. */
export const activeLine = (lines: LyricLine[], time: number): number => {
  let found = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i].time ?? Infinity) <= time) found = i;
    else break;
  }
  return found;
};

/** Plain text for the file's lyrics tag. Blank lines in an .lrc are gone already, so lines simply follow each other. */
export const toPlainText = (lines: LyricLine[]) => lines.map((l) => l.text).join('\n');

export interface Words {
  /** Lines with times, to follow along; null when there are only plain words. */
  timed: LyricLine[] | null;
  /** The words as plain text, for showing and for saving into the file. */
  text: string;
  /** They come from a file beside the track, not from the track's own tags. */
  fromSidecar: boolean;
}

/** A timed file beside the track wins, since the tag can only hold plain text; then the tag; then an untimed sidecar. */
export const chooseWords = (embedded: string | undefined, sidecar: LyricLine[]): Words | null => {
  if (isTimed(sidecar)) return { timed: sidecar, text: toPlainText(sidecar), fromSidecar: true };
  if (embedded) return { timed: null, text: embedded, fromSidecar: false };
  if (sidecar.length) return { timed: null, text: toPlainText(sidecar), fromSidecar: true };
  return null;
};
