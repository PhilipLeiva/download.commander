import React, { useState } from 'react';
import { sideBars } from '../lib/artwork';

const SAMPLE_WIDTH = 96;

export interface ArtworkShape {
  /** Width over height of the part worth showing. */
  ratio: number;
  /** A few pixels of the picture: stretched full screen it makes a soft backdrop without any blur filter. */
  backdrop?: string;
}

/** One pass over a tiny copy of the picture. */
const measure = (img: HTMLImageElement): ArtworkShape => {
  const ratio = img.naturalWidth / img.naturalHeight || 1;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_WIDTH;
    canvas.height = Math.max(1, Math.round(SAMPLE_WIDTH / ratio));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return { ratio };
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const bars = sideBars(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    const shown = canvas.width - bars * 2;
    const tiny = document.createElement('canvas');
    tiny.width = tiny.height = 6;
    tiny.getContext('2d')?.drawImage(canvas, bars, 0, shown, canvas.height, 0, 0, 6, 6);
    let cropped = bars ? (ratio * shown) / canvas.width : ratio;
    // Snap to square and trim a hair more, so no sliver of a bar is left at the edges.
    if (bars && cropped < 1.08) cropped = 0.98;
    return { ratio: cropped, backdrop: tiny.toDataURL() };
  } catch {
    return { ratio };
  }
};

/** Cover art filling the full width of its column: the frame takes the picture's own shape, so there are no bars. */
const Artwork: React.FC<{ src: string; playing: boolean; onShape: (shape: ArtworkShape) => void }> = ({ src, playing, onShape }) => {
  const [ratio, setRatio] = useState<number | null>(null);
  return (
    <div
      style={{ aspectRatio: ratio ?? 1 }}
      className={`w-full overflow-hidden bg-white/5 sm:rounded-2xl shadow-2xl shadow-black/60 transition duration-500 ease-out ${playing ? 'scale-100' : 'sm:scale-95 scale-[0.97]'}`}
    >
      <img
        src={src}
        alt="Cover art"
        decoding="async"
        onLoad={(e) => {
          const shape = measure(e.currentTarget);
          setRatio(shape.ratio);
          onShape(shape);
        }}
        className={`w-full h-full object-cover transition-opacity duration-500 ${ratio === null ? 'opacity-0' : 'opacity-100'}`}
      />
    </div>
  );
};

export default Artwork;
