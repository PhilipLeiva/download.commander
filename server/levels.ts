// The quality levels of the live stream, best first. The station encodes one Icecast mount per level, the listener
// page offers them as options. `icecast/start.sh` sets a burst size per mount: keep it in step (a test checks it).

export interface Level {
  kbps: number;
  name: string;
  hint: string;
  mount: string;
  /** What follows the secret token in the address of this level. */
  suffix: string;
  encode: string[];
  /**
   * Bytes a new listener is sent at once. Chrome hands audio on in blocks of 32 KB: it starts promptly only with about
   * four blocks of 128k in hand, and stalls for ever at 32k (8 seconds a block) with less than a block and a half.
   */
  burst: number;
}

const mp3 = (kbps: number, ...more: string[]) => ['-c:a', 'libmp3lame', '-b:a', `${kbps}k`, ...more];

export const LEVELS: Level[] = [
  // The first one keeps the address and mount from before there were levels, for saved links and players such as VLC.
  { kbps: 128, name: 'High', hint: '128 kbps, about 58 MB an hour', mount: '/live.mp3', suffix: '.mp3', burst: 131072, encode: mp3(128) },
  {
    ...{ kbps: 64, name: 'Medium', hint: '64 kbps, about 29 MB an hour', mount: '/live-64.mp3', suffix: '.64.mp3', burst: 65536 },
    encode: mp3(64, '-ar', '32000'),
  },
  {
    // One channel at half the sample rate: stereo at this rate sounds watery in MP3.
    ...{ kbps: 32, name: 'Low', hint: '32 kbps mono, about 14 MB an hour', mount: '/live-32.mp3', suffix: '.32.mp3', burst: 49152 },
    encode: mp3(32, '-ar', '24000', '-ac', '1'),
  },
];

/** How far listeners are behind the broadcast: the burst in seconds (Low: 12). It is also sent ahead when a show starts. */
export const HEAD_START_SECONDS = 8;

/** What a page downloads to see whether its connection has room for a better level. */
export const PROBE_BYTES = 48 * 1024;
