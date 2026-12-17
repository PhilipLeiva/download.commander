import { describe, expect, it } from 'vitest';
import { firstFrame, SEAM } from '../server/mp3';

/** Frames of 32 kbps at 24 kHz, mono: 96 bytes each. */
const frames = Buffer.concat(
  Array.from({ length: 10 }, () => Buffer.concat([Buffer.from([0xff, 0xf3, 0x44, 0xc4]), Buffer.alloc(92, 0x55)])),
);

describe('joining MP3 streams', () => {
  it('finds the first real frame behind half a frame', () => {
    expect(firstFrame(frames)).toBe(0);
    expect(firstFrame(frames.subarray(40))).toBe(56);
  });

  it('is not taken in by something that only looks like a header', () => {
    expect(firstFrame(Buffer.concat([Buffer.from([0xff, 0xf3, 0x44, 0x04, 1, 2, 3]), frames]))).toBe(7);
  });

  it('says when there is none', () => {
    expect(firstFrame(Buffer.alloc(0))).toBe(0);
    expect(firstFrame(SEAM)).toBe(SEAM.length);
  });
});
