import React from 'react';
import { HiCommandLine, HiPlay } from 'react-icons/hi2';
import type { DownloadMode } from '../types';
import type { Health } from '../lib/runner';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
  mode: DownloadMode;
  onMode: (mode: DownloadMode) => void;
}

/** Says, next to the command, what you can do with it here: copy it, and (with the container) run it. */
const ModeNotice: React.FC<Props> = ({ health, mode, onMode }) => {
  if (health === undefined) return null;

  if (!health) {
    return (
      <div className="mt-8 bg-slate-800/40 border border-slate-700 rounded-xl p-4 text-left">
        <p className="text-sm text-slate-300">
          <span className="font-semibold text-slate-100">This page only builds the command.</span> Copy it and run it in your own terminal.
          That needs <span className="font-mono">yt-dlp</span> and <span className="font-mono">ffmpeg</span> installed on your computer (see
          Help). Nothing is downloaded here.
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Prefer one click and no installs? Run Housecast in its Docker container: it adds a Run here button that downloads for you. See the
          README.
        </p>
      </div>
    );
  }

  const folder = health.hostDownloadDir ?? health.downloadDir;
  const option = (value: DownloadMode, title: string, text: React.ReactNode, icon: React.ReactNode) => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => onMode(value)}
      className={`p-3 rounded-lg text-left flex flex-col gap-1 min-w-0 transition-all duration-200 cursor-pointer border ${
        mode === value ? 'bg-emerald-600/20 border-emerald-500/60 text-slate-100' : 'border-transparent text-slate-400 hover:bg-slate-800'
      }`}
    >
      <span className="flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </span>
      <span className="block text-xs opacity-80">{text}</span>
    </button>
  );
  return (
    <div className="mt-8">
      <p className="text-sm text-slate-300 mb-2">
        <span className="font-semibold text-emerald-400">Connected to your container.</span> How do you want to download?
      </p>
      <div
        role="group"
        aria-label="How to download"
        className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-slate-800/50 border border-slate-700 rounded-xl p-1"
      >
        {option(
          'run',
          'Run here',
          <>
            The container downloads for you with its own tools, nothing to install. Saves to{' '}
            <span className="font-mono break-all">{folder}</span>. Target and path settings do not apply.
          </>,
          <HiPlay className="w-5 h-5 shrink-0" />,
        )}
        {option(
          'copy',
          'Copy to my terminal',
          <>
            Shows the command to paste into your own terminal, using the <span className="font-mono">yt-dlp</span> and{' '}
            <span className="font-mono">ffmpeg</span> you installed. Follows your Target and path settings.
          </>,
          <HiCommandLine className="w-5 h-5 shrink-0" />,
        )}
      </div>
    </div>
  );
};

export default ModeNotice;
