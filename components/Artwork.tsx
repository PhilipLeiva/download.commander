import React, { useEffect, useState } from 'react';
import { HiMusicalNote } from 'react-icons/hi2';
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

export interface Picture extends ArtworkShape {
  src: string;
}

/**
 * The picture to show. A new one replaces the old only once it has loaded, so changing track never leaves a gap that
 * moves the controls. `src`: an address; null while it is not known yet (keep what is there); undefined for no picture.
 */
export const useArtwork = (src: string | null | undefined): Picture | undefined => {
  const [picture, setPicture] = useState<Picture>();
  if (src === undefined && picture) setPicture(undefined);

  useEffect(() => {
    if (!src) return;
    let live = true;
    const img = new Image();
    img.onload = () => live && setPicture({ src, ...measure(img) });
    img.onerror = () => live && setPicture(undefined);
    img.src = src;
    return () => {
      live = false;
    };
  }, [src]);

  return src === undefined ? undefined : picture;
};

/**
 * Cover art in a square slot that keeps its size whatever the picture (or without one). The frame inside takes the
 * picture's own shape, so there are no bars.
 */
const Artwork: React.FC<{ picture?: Picture; playing: boolean }> = ({ picture, playing }) => (
  <div className="w-full aspect-square flex items-center justify-center">
    <div
      style={{ aspectRatio: picture?.ratio ?? 1 }}
      className={`${(picture?.ratio ?? 1) >= 1 ? 'w-full' : 'h-full'} overflow-hidden bg-white/5 sm:rounded-2xl shadow-2xl shadow-black/60 transition duration-500 ease-out ${playing ? 'scale-100' : 'sm:scale-95 scale-[0.97]'}`}
    >
      {picture ? (
        <img src={picture.src} alt="Cover art" decoding="async" className="w-full h-full object-cover" />
      ) : (
        <span aria-hidden="true" className="w-full h-full grid place-items-center text-slate-600">
          <HiMusicalNote className="w-1/4 h-1/4" />
        </span>
      )}
    </div>
  </div>
);

export default Artwork;
