import React from 'react';
import { HiQuestionMarkCircle } from 'react-icons/hi2';
import type { OS } from '../../constants';
import InstallExtension from '../InstallExtension';
import { button } from '../ui';

const INSTALL: Record<'mac' | 'windows' | 'linux', { note?: string; ytdlp: string; ffmpeg: string }> = {
  mac: { ytdlp: 'brew install yt-dlp', ffmpeg: 'brew install ffmpeg' },
  windows: { note: 'Recommended (via Chocolatey):', ytdlp: 'choco install yt-dlp', ffmpeg: 'choco install ffmpeg' },
  linux: { note: 'Debian/Ubuntu example:', ytdlp: 'pipx install yt-dlp', ffmpeg: 'sudo apt install ffmpeg' },
};

const Requirement: React.FC<{ name: string; blurb: string; note?: string; cmd: string }> = ({ name, blurb, note, cmd }) => (
  <li className="flex items-start gap-3">
    <span className="bg-blue-500/20 text-blue-400 font-mono text-xs px-2 py-0.5 rounded">Required</span>
    <div>
      <strong className="text-slate-200 block">{name}</strong>
      <span className="block">{blurb}</span>
      {note && <span className="block mt-1 text-xs text-slate-400">{note}</span>}
      <code className="block mt-1 bg-slate-950 px-2 py-1 rounded text-xs text-slate-400 w-fit">{cmd}</code>
    </div>
  </li>
);

const InstallList: React.FC<{ os: OS }> = ({ os }) => {
  const hints = INSTALL[os === 'mac' || os === 'linux' ? os : 'windows'];
  return (
    <ul className="space-y-3 text-sm text-slate-300">
      <Requirement name="yt-dlp" blurb="The core command-line tool for downloading videos." note={hints.note} cmd={hints.ytdlp} />
      <Requirement
        name="FFmpeg"
        blurb="Essential for audio conversion (mp3) and embedding metadata/thumbnails."
        note={hints.note}
        cmd={hints.ffmpeg}
      />
    </ul>
  );
};

interface HelpViewProps {
  container: boolean;
  os: OS;
  onConfirmInstall: () => void;
}

const HelpView: React.FC<HelpViewProps> = ({ container, os, onConfirmInstall }) => (
  <div className="space-y-6 view-enter">
    <InstallExtension />
    <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-8">
      <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
        <HiQuestionMarkCircle className="w-8 h-8 text-emerald-400" />
        User Guide & Requirements
      </h2>

      <div className="space-y-8">
        <section>
          <h3 className="text-lg font-semibold text-slate-200 mb-3 border-b border-slate-700 pb-2">Two ways to use Download Commander</h3>
          <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50 space-y-2 text-sm text-slate-300">
            <p>
              <span className="font-semibold">Command builder (this page alone):</span> you copy the command and run it in your own
              terminal. You install <span className="font-mono">yt-dlp</span> and <span className="font-mono">ffmpeg</span> yourself (steps
              1 and 2 below).
            </p>
            <p>
              <span className="font-semibold">With the Docker container:</span> the same page also shows a <strong>Run here</strong> button.
              The container has its own yt-dlp, ffmpeg and deno, runs the download for you, and saves to a folder next to{' '}
              <span className="font-mono">compose.yaml</span>, so you can skip steps 1 and 2. You can still copy the command to use in your
              own terminal.
            </p>
            {container ? (
              <p className="text-emerald-400">
                You are using the container now: nothing needs installing on this computer to use Run here.
              </p>
            ) : (
              <p className="text-slate-400">This page is not connected to a container, so it only builds commands.</p>
            )}
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold text-slate-200 mb-3 border-b border-slate-700 pb-2">Party: playlists and live radio</h3>
          <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50 space-y-2 text-sm text-slate-300">
            <p>
              On the Party tab, name a playlist, add files with the list button next to them, then play, reorder, or export it as M3U8.
              These are your own lists, not the playlists on a site that yt-dlp downloads.
            </p>
            {container && (
              <p>
                The broadcast button on a playlist starts a live stream that repeats until you stop it. Anyone with the listen link can hear
                it, so share only audio you have the right to share.
              </p>
            )}
            <p>
              {container
                ? 'They hold downloaded files and are saved by the container. After a download of several files you can save them all as one playlist.'
                : 'Without the container they are saved in this browser and remember file names: open the files again to play them.'}
            </p>
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold text-blue-400 mb-3 border-b border-slate-700 pb-2">
            1. Install Dependencies{container ? ' (only to run commands in your own terminal)' : ''}
          </h3>
          <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50">
            <InstallList os={os} />
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold text-purple-400 mb-3 border-b border-slate-700 pb-2">2. Confirm Installation</h3>
          <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50 space-y-3">
            <p className="text-sm text-slate-300">
              Once you have installed `yt-dlp` and `ffmpeg` and they are available in your system's PATH, click the button below. This will
              change the status indicator to "yt-dlp ready". If the tools are installed elsewhere, please provide the full paths in the{' '}
              <strong>Settings</strong> panel.
            </p>
            <button onClick={onConfirmInstall} className={button('ai', 'md')}>
              I have installed the required tools
            </button>
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold text-emerald-400 mb-3 border-b border-slate-700 pb-2">3. Step-by-Step Workflow</h3>
          <ol className="space-y-4 text-sm text-slate-300 list-decimal list-inside">
            <li className="pl-2">
              <strong className="text-slate-200">Paste URL:</strong> Copy a YouTube video or playlist link and paste it into the input on
              the Download tab field.
            </li>
            <li className="pl-2">
              <strong className="text-slate-200">Select Options:</strong>
              <ul className="list-disc list-inside pl-6 mt-1 space-y-1 text-slate-400">
                <li>
                  Enable <strong>Audio Extraction</strong> for music files (MP3).
                </li>
                <li>
                  Enable <strong>Add Metadata</strong> to write metadata (like title and uploader) into the file.
                </li>
                <li>
                  Enable <strong>Embed Thumbnail</strong> to use the video cover as album art.
                </li>
              </ul>
            </li>
            <li className="pl-2">
              <strong className="text-slate-200">Configure Output (Optional):</strong> In <strong>Settings</strong>, you can customize the
              output path and filename template.
            </li>
            <li className="pl-2">
              <strong className="text-slate-200">Generate & Execute:</strong> The app automatically builds the command in the terminal
              window below. Click the copy icon, open your system's terminal, paste, and hit Enter.
            </li>
          </ol>
        </section>

        <section>
          <h3 className="text-lg font-semibold text-orange-400 mb-3 border-b border-slate-700 pb-2">4. Troubleshooting</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700/50">
              <h4 className="font-semibold text-slate-200 text-sm mb-2">Authentication Errors</h4>
              <p className="text-xs text-slate-400 mb-2">
                If a site asks you to sign in to something your account is allowed to watch, yt-dlp can reuse your browser login:
              </p>
              <ol className="list-decimal list-inside text-xs text-slate-400 space-y-1">
                <li>
                  Go to <strong>Settings</strong>.
                </li>
                <li>Under "Authentication", select the browser where you are logged in (e.g., Chrome).</li>
              </ol>
            </div>
            <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700/50">
              <h4 className="font-semibold text-slate-200 text-sm mb-2">AI Metadata Issues</h4>
              <p className="text-xs text-slate-400 mb-2">
                The "AI Metadata" feature uses Google's Gemini to suggest tags. If "Analyze URL" fails:
              </p>
              <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                <li>
                  Ensure a valid <strong>Gemini API Key</strong> is saved in the <strong>AI Metadata</strong> or <strong>Settings</strong>{' '}
                  panel.
                </li>
                <li>Check your internet connection.</li>
                <li>Verify the video title is descriptive enough for AI analysis.</li>
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
);

export default HelpView;
