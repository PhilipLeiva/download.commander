import React from 'react';
import type { Health } from '../lib/runner';

interface Props {
  /** undefined while checking; null when there is no container server. */
  health: Health | null | undefined;
}

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="bg-slate-900/50 border border-slate-700/60 rounded-lg p-3">
    <h4 className="text-xs font-semibold text-slate-200 mb-1">{title}</h4>
    <p className="text-xs text-slate-400">{children}</p>
  </div>
);

/** Says, next to the command, what you can do with it here: copy it, and (with the container) run it. */
const ModeNotice: React.FC<Props> = ({ health }) => {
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
  const locked = health.authRequired && !health.loggedIn;
  return (
    <div className="mt-8 bg-slate-800/40 border border-emerald-500/30 rounded-xl p-4 text-left">
      <p className="text-sm text-slate-300">
        <span className="font-semibold text-emerald-400">Connected to your container.</span> You can use the command in two ways:
      </p>
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card title="1. Copy it to your own terminal">
          Runs on your computer with the <span className="font-mono">yt-dlp</span> and <span className="font-mono">ffmpeg</span> you
          installed. It follows your Target and path settings in Settings.
        </Card>
        <Card title="2. Run here, inside the container">
          Press <span className="font-semibold">Run here</span> under the command. The container uses its own tools, so nothing needs
          installing, and saves to <span className="font-mono break-all">{folder}</span>. Target and path settings do not apply.
          {locked && ' Sign in below first.'}
        </Card>
      </div>
    </div>
  );
};

export default ModeNotice;
