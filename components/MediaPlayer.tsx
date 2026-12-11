import React, { useState } from 'react';
import { isVideo } from '../lib/media';
import { fileUrl, mediaUrl } from '../lib/runner';

/** Plays one downloaded file with the browser's own controls (seeking works through the server's Range support). */
const MediaPlayer: React.FC<{ path: string; onClose: () => void }> = ({ path, onClose }) => {
  const [failed, setFailed] = useState(false);
  const props = {
    src: mediaUrl(path),
    controls: true,
    autoPlay: true,
    preload: 'metadata' as const,
    onError: () => setFailed(true),
    'aria-label': `Playing ${path}`,
  };
  return (
    <div className="mt-4 rounded-lg bg-slate-900/60 p-3">
      <div className="flex items-center justify-between gap-3 mb-2 text-xs">
        <span className="truncate text-slate-300" title={path}>
          Now playing: {path}
        </span>
        <button onClick={onClose} className="shrink-0 text-slate-400 hover:text-slate-200 underline cursor-pointer">
          Close
        </button>
      </div>
      {isVideo(path) ? (
        <video key={path} {...props} className="w-full max-h-96 rounded bg-black" />
      ) : (
        <audio key={path} {...props} className="w-full" />
      )}
      {failed && (
        <p role="alert" className="mt-2 text-xs text-yellow-400">
          Your browser cannot play this file (common for .mkv or some codecs).{' '}
          <a href={fileUrl(path)} download className="underline">
            Download it
          </a>{' '}
          and open it in a media player instead.
        </p>
      )}
    </div>
  );
};

export default MediaPlayer;
