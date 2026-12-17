// The quality levels of the live stream, best first. The station encodes one Icecast mount per level, the listener
// page offers them as options. `icecast/start.sh` sets a burst size per mount: keep it in step (a test checks it).

/** One encoding of a level: an Icecast mount and the address that leads to it. */
export interface Source {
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

export interface Level extends Source {
  kbps: number;
  name: string;
  hint: string;
  /** The same speed with much better sound, for browsers that play it. The MP3 stays for all others. */
  opus?: Source;
}

/** What Opus is sent as, and what a browser is asked about. */
export const OPUS_TYPE = 'audio/ogg; codecs=opus';

// A constant bitrate, although Opus sounds a little better without: in a quiet passage it would send so little that the
// next 32 KB block takes a minute to fill, and Chrome stops. Short pages, so that little waits in the encoder.
const opus = (kbps: number) => ['-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'off', '-page_duration', '200000'];

const mp3 = (kbps: number, ...more: string[]) => ['-c:a', 'libmp3lame', '-b:a', `${kbps}k`, ...more];

export const LEVELS: Level[] = [
  // The first one keeps the address and mount from before there were levels, for saved links and players such as VLC.
  { kbps: 128, name: 'High', hint: '128 kbps, about 58 MB an hour', mount: '/live.mp3', suffix: '.mp3', burst: 131072, encode: mp3(128) },
  {
    ...{ kbps: 64, name: 'Medium', hint: '64 kbps, about 29 MB an hour', mount: '/live-64.mp3', suffix: '.64.mp3', burst: 65536 },
    encode: mp3(64, '-ar', '32000'),
    opus: { mount: '/live-64.ogg', suffix: '.64.ogg', burst: 65536, encode: opus(64) },
  },
  {
    // One channel at half the sample rate: stereo at this rate sounds watery in MP3.
    ...{ kbps: 32, name: 'Low', hint: '32 kbps, about 14 MB an hour', mount: '/live-32.mp3', suffix: '.32.mp3', burst: 49152 },
    encode: mp3(32, '-ar', '24000', '-ac', '1'),
    opus: { mount: '/live-32.ogg', suffix: '.32.ogg', burst: 49152, encode: opus(32) },
  },
];

/** Everything the station encodes. */
export const SOURCES: (Source & { level: Level; type: string; format: string })[] = LEVELS.flatMap((level) => [
  { ...level, level, type: 'audio/mpeg', format: 'mp3' },
  ...(level.opus ? [{ ...level.opus, level, type: 'audio/ogg', format: 'ogg' }] : []),
]);

/** How far listeners are behind the broadcast: the burst in seconds (Low: 12). It is also sent ahead when a show starts. */
export const HEAD_START_SECONDS = 8;

/** What a page downloads to see whether its connection has room for a better level. */
export const PROBE_BYTES = 48 * 1024;
