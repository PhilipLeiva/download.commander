// Feeds the broadcast at the speed of the clock on the wall. Not left to ffmpeg's `-re`: that follows the machine's
// running clock, which in a virtual machine (Docker Desktop) can be several percent slow, and it starts anew with every
// file, so each track change costs a moment. Either way listeners slowly run out of music, however good their line is.

/** Off by more than this, the clock was changed or the machine slept: start over rather than catch up. */
const SLACK_SECONDS = 10;

export const createPacer = (bytesPerSecond: number, leadSeconds: number, now: () => number = Date.now) => {
  let origin = now();
  let sent = 0;
  /** Seconds of audio sent beyond what the clock says should have been heard. */
  const ahead = (): number => {
    const seconds = sent / bytesPerSecond - (now() - origin) / 1000;
    if (seconds >= -SLACK_SECONDS && seconds <= leadSeconds + SLACK_SECONDS) return seconds;
    origin = now();
    sent = 0;
    return 0;
  };
  return {
    ahead,
    add: (bytes: number) => {
      sent += bytes;
    },
    /** Milliseconds until more audio is due; 0 means now. */
    wait: (): number => Math.max(0, (ahead() - leadSeconds) * 1000),
  };
};

export type Pacer = ReturnType<typeof createPacer>;
