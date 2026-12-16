import React from 'react';
import {
  HiArrowPath,
  HiArrowsRightLeft,
  HiBackward,
  HiChatBubbleBottomCenterText,
  HiForward,
  HiInformationCircle,
  HiPause,
  HiPlay,
  HiQueueList,
  HiSpeakerWave,
  HiSpeakerXMark,
} from 'react-icons/hi2';
import type { Repeat } from '../lib/queue';
import SeekBar from './SeekBar';

interface Props {
  video: boolean;
  status: { paused: boolean; muted: boolean; time: number; duration: number };
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  onMute: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  shuffle: boolean;
  onShuffle: () => void;
  repeat: Repeat;
  onRepeat: () => void;
  speedSelect: React.ReactNode;
  panel: 'queue' | 'lyrics' | 'details' | null;
  onPanel: (panel: 'queue' | 'lyrics' | 'details') => void;
  hasDetails: boolean;
  hasLyrics: boolean;
  position: string;
}

const ROUND =
  'relative grid place-items-center rounded-full cursor-pointer transition duration-150 hover:bg-white/10 active:scale-90 disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent';
const PILL =
  'flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 aria-expanded:bg-white aria-expanded:text-slate-900 px-3.5 py-2 cursor-pointer transition active:scale-95';

/** The full-window player's controls. Video keeps the browser's own seek bar and volume on the picture itself. */
const FullControls: React.FC<Props> = (p) => (
  <div className="mt-4 flex flex-col gap-4 text-slate-200">
    {/* Hidden but still taking its space for video, so the buttons stay put between a song and a video. */}
    <div className={p.video ? 'invisible' : undefined}>
      <SeekBar time={p.status.time} duration={p.status.duration} onSeek={p.onSeek} large />
    </div>
    <div className="flex items-center justify-between sm:justify-center sm:gap-6">
      <button
        aria-label={`Shuffle: ${p.shuffle ? 'on' : 'off'}`}
        title={`Shuffle: ${p.shuffle ? 'on' : 'off'}`}
        aria-pressed={p.shuffle}
        onClick={p.onShuffle}
        className={`${ROUND} w-11 h-11 ${p.shuffle ? 'text-emerald-400' : 'text-slate-400'}`}
      >
        <HiArrowsRightLeft className="w-5 h-5" />
      </button>
      <button aria-label="Previous" title="Previous" onClick={p.onPrevious} disabled={!p.onPrevious} className={`${ROUND} w-14 h-14`}>
        <HiBackward className="w-8 h-8" />
      </button>
      <button
        aria-label={p.status.paused ? 'Play' : 'Pause'}
        title={p.status.paused ? 'Play' : 'Pause'}
        onClick={p.onPlayPause}
        className="grid place-items-center w-18 h-18 rounded-full bg-white text-slate-900 shadow-lg shadow-black/40 cursor-pointer transition duration-150 hover:scale-105 active:scale-90"
      >
        {p.status.paused ? <HiPlay className="w-9 h-9 ml-1" /> : <HiPause className="w-9 h-9" />}
      </button>
      <button aria-label="Next" title="Next" onClick={p.onNext} disabled={!p.onNext} className={`${ROUND} w-14 h-14`}>
        <HiForward className="w-8 h-8" />
      </button>
      <button
        aria-label={`Repeat: ${p.repeat}`}
        title={`Repeat: ${p.repeat}`}
        onClick={p.onRepeat}
        className={`${ROUND} w-11 h-11 ${p.repeat === 'off' ? 'text-slate-400' : 'text-emerald-400'}`}
      >
        <HiArrowPath className="w-5 h-5" />
        {p.repeat === 'one' && <span className="absolute bottom-1 right-1.5 text-[10px] font-bold">1</span>}
      </button>
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2 select-none">
      {!p.video && (
        <button
          aria-label={p.status.muted ? 'Unmute' : 'Mute'}
          title={p.status.muted ? 'Unmute' : 'Mute'}
          onClick={p.onMute}
          className={PILL}
        >
          {p.status.muted ? <HiSpeakerXMark className="w-4 h-4" /> : <HiSpeakerWave className="w-4 h-4" />}
        </button>
      )}
      {p.speedSelect}
      {p.hasLyrics && (
        <button onClick={() => p.onPanel('lyrics')} aria-expanded={p.panel === 'lyrics'} className={PILL}>
          <HiChatBubbleBottomCenterText className="w-4 h-4" /> Lyrics
        </button>
      )}
      {p.hasDetails && (
        <button onClick={() => p.onPanel('details')} aria-expanded={p.panel === 'details'} className={PILL}>
          <HiInformationCircle className="w-4 h-4" /> Details
        </button>
      )}
      <button onClick={() => p.onPanel('queue')} aria-expanded={p.panel === 'queue'} className={PILL}>
        <HiQueueList className="w-4 h-4" /> Queue ({p.position})
      </button>
    </div>
  </div>
);

export default FullControls;
