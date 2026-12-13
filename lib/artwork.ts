// Many thumbnails are a square cover padded to 16:9 with plain bars. Find them so the player can crop them away.
const TOLERANCE = 14;

/**
 * Width, in columns, of the matching plain bar on each side of an RGBA picture (0 if there is none). Only wide pictures
 * are considered, the two bars must look alike, and what is left is never narrower than square.
 */
export const sideBars = (pixels: Uint8ClampedArray, width: number, height: number): number => {
  if (width < height * 1.1) return 0;
  const at = (x: number, y: number) => (y * width + x) * 4;
  const near = (a: number, b: number) => [0, 1, 2].every((c) => Math.abs(pixels[a + c] - pixels[b + c]) <= TOLERANCE);
  const plain = (x: number, reference: number) => {
    let same = 0;
    for (let y = 0; y < height; y++) if (near(at(x, y), reference)) same++;
    return same >= height * 0.97;
  };
  const middle = Math.floor(height / 2);
  if (!near(at(0, middle), at(width - 1, middle))) return 0;
  const most = Math.ceil((width - height) / 2);
  let left = 0;
  while (left < most && plain(left, at(0, middle))) left++;
  let right = 0;
  while (right < most && plain(width - 1 - right, at(width - 1, middle))) right++;
  const smaller = Math.min(left, right);
  return smaller >= 2 && Math.abs(left - right) <= Math.max(2, smaller * 0.2) ? smaller : 0;
};
