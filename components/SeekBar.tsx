import React from 'react';

const clock = (seconds: number) => {
  const s = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
  const rest = `${String(Math.floor((s % 3600) / 60)).padStart(s >= 3600 ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
  return s >= 3600 ? `${Math.floor(s / 3600)}:${rest}` : rest;
};

interface Props {
  time: number;
  duration: number;
  onSeek: (time: number) => void;
  /** Times underneath and a taller touch target, for the full-window player. */
  large?: boolean;
}

const SeekBar: React.FC<Props> = ({ time, duration, onSeek, large }) => {
  const input = (
    <input
      type="range"
      aria-label="Seek"
      aria-valuetext={`${clock(time)} of ${clock(duration)}`}
      min={0}
      max={duration || 0}
      step="any"
      value={Math.min(time, duration || 0)}
      onChange={(e) => onSeek(Number(e.target.value))}
      className={`accent-emerald-400 cursor-pointer ${large ? 'w-full h-2' : 'flex-1 h-1'}`}
    />
  );
  return large ? (
    <div>
      {input}
      <div className="flex justify-between mt-1 text-slate-400 tabular-nums">
        <span>{clock(time)}</span>
        <span>{clock(duration)}</span>
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-2 text-slate-400 tabular-nums">
      <span>{clock(time)}</span>
      {input}
      <span>{clock(duration)}</span>
    </div>
  );
};

export default SeekBar;
