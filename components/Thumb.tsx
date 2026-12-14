import React, { useState } from 'react';
import { HiMusicalNote } from 'react-icons/hi2';

/** Cover art when the file has some, a note when it does not. Loaded only once scrolled into view. */
const Thumb: React.FC<{ src?: string }> = ({ src }) => {
  const [missing, setMissing] = useState<string | null>(null);
  return !src || missing === src ? (
    <HiMusicalNote aria-hidden="true" className="w-4 h-4 text-slate-500" />
  ) : (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setMissing(src)}
      className="w-full h-full object-cover"
    />
  );
};

export default Thumb;
