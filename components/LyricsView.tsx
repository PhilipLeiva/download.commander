import React from 'react';

interface Props {
  lyrics: string;
  auto: boolean;
  onAuto: (on: boolean) => void;
}

/** The words of the current track: plain text, line breaks kept. Rendered as text, never as markup. */
const LyricsView: React.FC<Props> = ({ lyrics, auto, onAuto }) => (
  <div className="flex flex-col min-h-0">
    <div
      tabIndex={0}
      aria-label="Lyrics"
      className="panel-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pb-3 whitespace-pre-wrap break-words text-base leading-relaxed text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
    >
      {lyrics}
    </div>
    <label className="flex items-center gap-2 border-t border-white/5 px-5 py-3 text-slate-400 cursor-pointer">
      <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} className="accent-emerald-500" />
      Open lyrics when a track has them
    </label>
  </div>
);

export default LyricsView;
