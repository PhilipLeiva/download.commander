// Joining two MP3 streams. A connection to Icecast breaks off and begins in the middle of a frame; put together as they
// are, the bytes around the seam can look like a frame of another kind (stereo instead of mono), and Chrome gives up with
// "Unsupported midstream configuration change".

const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Length of the Layer III frame whose header is at `at`, or 0 if there is none. */
const frameLength = (data: Buffer, at: number): number => {
  if (at + 4 > data.length || data[at] !== 0xff || (data[at + 1] & 0xe6) !== 0xe2) return 0;
  const version = (data[at + 1] >> 3) & 3;
  const rate = RATES[version]?.[(data[at + 2] >> 2) & 3];
  const kbps = (version === 3 ? KBPS_V1 : KBPS_V2)[data[at + 2] >> 4];
  if (!rate || !kbps) return 0;
  return Math.floor(((version === 3 ? 144 : 72) * kbps * 1000) / rate) + ((data[at + 2] >> 1) & 1);
};

/** Where the first real frame begins: the first of four in a row. The end of `data` if there is none. */
export const firstFrame = (data: Buffer): number => {
  for (let start = 0; start < data.length; start++) {
    let at = start;
    let frames = 0;
    for (let length = frameLength(data, at); length && frames < 4; length = frameLength(data, at)) {
      at += length;
      frames++;
    }
    if (frames === 4) return start;
  }
  return data.length;
};

/** Enough to hold four frames of any level behind half a frame. */
export const JOIN_BYTES = 4096;
/** Completes the frame that was cut off: longer than any frame of ours, and never mistaken for a header. */
export const SEAM = Buffer.alloc(600);
