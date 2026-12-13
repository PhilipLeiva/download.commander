import React, { useState } from 'react';
import { HiCog6Tooth, HiCommandLine, HiMoon, HiShieldCheck, HiSparkles } from 'react-icons/hi2';
import { BROWSERS, IS_DEMO, type OS, type WindowsTerminal } from '../../constants';
import type { AppConfig, Theme } from '../../types';
import BackupPanel from '../BackupPanel';
import Checkbox from '../Checkbox';

const TEMPLATE_VARIABLES = [
  { label: 'Title', value: '%(title)s' },
  { label: 'ID', value: '%(id)s' },
  { label: 'Ext', value: '%(ext)s' },
  { label: 'Uploader', value: '%(uploader)s' },
  { label: 'Date', value: '%(upload_date)s' },
  { label: 'Playlist #', value: '%(playlist_index)s' },
];

const TEMPLATE_PRESETS = [
  { label: 'Simple', value: '%(title)s.%(ext)s' },
  { label: 'Organized', value: '%(uploader)s/%(title)s.%(ext)s' },
  { label: 'Playlist', value: '%(playlist)s/%(playlist_index)03d - %(title)s.%(ext)s' },
];

/** Marks a setting that only changes the copyable command, not Run here, when connected to the container. */
const CopyOnly: React.FC<{ show: boolean }> = ({ show }) =>
  show ? <span className="ml-2 normal-case tracking-normal font-normal text-amber-400">(copied command only)</span> : null;

interface SettingsViewProps {
  /** Served by the container: Run here exists and ignores the path and target settings. */
  container: boolean;
  downloadFolder: string | null;
  config: AppConfig;
  updateConfig: <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => void;
  os: OS;
  terminal: WindowsTerminal;
  setTarget: (os: OS, terminal: WindowsTerminal) => void;
  rememberApiKey: boolean;
  setRememberApiKey: (remember: boolean) => void;
  onReset: () => void;
  exportText: () => string;
  importFrom: (text: string) => string | null;
  /** Set when the container has a backup folder. */
  backup?: { folder: string | null } | null;
}

const SettingsView: React.FC<SettingsViewProps> = ({
  container,
  downloadFolder,
  config,
  updateConfig,
  os,
  terminal,
  setTarget,
  rememberApiKey,
  setRememberApiKey,
  onReset,
  exportText,
  importFrom,
  backup,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [shareMessage, setShareMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportText()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'download-commander-settings.json';
    a.click();
    URL.revokeObjectURL(url);
    setShareMessage({ ok: true, text: 'Saved. The file has your options and paths, but not your API key or the current link.' });
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 100_000) return setShareMessage({ ok: false, text: 'That file is too large to be a settings file.' });
    const error = importFrom(await file.text());
    setShareMessage(error ? { ok: false, text: error } : { ok: true, text: 'Settings imported.' });
  };
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
      {container && (
        <div className="bg-slate-800/50 rounded-xl border border-emerald-500/30 p-6 text-left">
          <h3 className="font-semibold text-emerald-400 mb-2">You are connected to your container</h3>
          <p className="text-sm text-slate-300 mb-3">
            The page offers two ways to use a command, and these settings affect them differently:
          </p>
          <ul className="text-xs text-slate-300 space-y-2 list-disc list-inside">
            <li>
              <span className="font-semibold">Copy to your own terminal:</span> uses everything on this page, including the Target, the
              yt-dlp, FFmpeg and output paths, and your browser for cookies.
            </li>
            <li>
              <span className="font-semibold">Run here (in the container):</span> uses its own yt-dlp and ffmpeg and saves to{' '}
              <span className="font-mono">{downloadFolder ?? '/downloads'}</span>. It follows your download options and the output template,
              but ignores the Target, the three paths and the browser-cookies choice. For logins, put a{' '}
              <span className="font-mono">cookies.txt</span> in the cookies folder and tick &quot;Use cookies.txt&quot; next to Run here.
            </li>
          </ul>
          <p className="text-xs text-slate-400 mt-3">Settings marked (copied command only) do nothing for Run here.</p>
        </div>
      )}

      {/* Target Environment */}
      <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
        <div className="flex items-center gap-2 mb-4 text-cyan-400">
          <HiCommandLine className="w-5 h-5" />
          <h3 className="font-semibold text-sm uppercase tracking-wider">Target Environment</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label htmlFor="os-select" className="block text-xs font-semibold text-slate-400 mb-2">
              Target Operating System
              <CopyOnly show={container} />
            </label>
            <select
              id="os-select"
              value={os}
              onChange={(e) => setTarget(e.target.value as OS, terminal)}
              className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="mac">macOS</option>
              <option value="windows">Windows</option>
              <option value="linux">Linux</option>
            </select>
          </div>
          {os === 'windows' && (
            <div className="animate-in fade-in duration-300">
              <label htmlFor="terminal-select" className="block text-xs font-semibold text-slate-400 mb-2">
                Windows Terminal
                <CopyOnly show={container} />
              </label>
              <select
                id="terminal-select"
                value={terminal}
                onChange={(e) => setTarget(os, e.target.value as WindowsTerminal)}
                className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="native">Command Prompt (CMD)</option>
                <option value="powershell">PowerShell</option>
                <option value="wsl">WSL (Linux)</option>
                <option value="gitbash">Git Bash</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Appearance Settings */}
      <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
        <div className="flex items-center gap-2 mb-4 text-blue-400">
          <HiMoon className="w-5 h-5" />
          <h3 className="font-semibold text-sm uppercase tracking-wider">Appearance</h3>
        </div>
        <div>
          <label htmlFor="theme-select" className="block text-xs font-semibold text-slate-400 mb-2">
            Theme
          </label>
          <select
            id="theme-select"
            value={config.theme}
            onChange={(e) => updateConfig('theme', e.target.value as Theme)}
            className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="system">Match system</option>
            <option value="vivid">Vivid</option>
            <option value="dark">Dark (dimmed background)</option>
          </select>
          <p className="text-xs text-slate-400 mt-1">Match system follows your operating system's light or dark setting.</p>
        </div>
      </div>

      {/* AI Configuration */}
      {!IS_DEMO && (
        <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4 text-purple-400">
            <HiSparkles className="w-5 h-5" />
            <h3 className="font-semibold text-sm uppercase tracking-wider">AI Configuration</h3>
          </div>
          <div>
            <label htmlFor="api-key" className="block text-xs font-semibold text-slate-400 mb-2">
              Gemini API Key
            </label>
            <input
              id="api-key"
              type="password"
              value={config.apiKey}
              onChange={(e) => updateConfig('apiKey', e.target.value)}
              placeholder="Enter your Gemini API Key"
              className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none"
            />
            <p className="text-xs text-slate-400 mt-1">
              Required for AI Metadata features. The key is sent only to Google's API from your browser.
            </p>
            <div className="mt-2">
              <Checkbox
                panel
                accent="blue"
                checked={rememberApiKey}
                onChange={setRememberApiKey}
                label="Remember the key on this device"
                description={
                  rememberApiKey
                    ? 'Stored in this browser profile until you clear it.'
                    : 'Kept for this browser tab only; forgotten when the tab closes.'
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Authentication & Fixes Section (Moved) */}
      <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
        <div className="flex items-center gap-2 mb-4 text-orange-400">
          <HiShieldCheck className="w-5 h-5" />
          <h3 className="font-semibold text-sm uppercase tracking-wider">Authentication & Fixes</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Cookies Selection */}
          <div>
            <label htmlFor="cookies-select" className="block text-xs font-semibold text-slate-400 mb-2">
              Use your browser login (for content you can already access)
              <CopyOnly show={container} />
            </label>
            <select
              id="cookies-select"
              value={config.cookiesBrowser}
              onChange={(e) => updateConfig('cookiesBrowser', e.target.value)}
              className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-orange-500 focus:outline-none"
            >
              {BROWSERS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400 mt-1">Select the browser where you are logged into YouTube.</p>
          </div>

          {/* Javascript Engines */}
          <div>
            <p id="js-fixes-label" className="block text-xs font-semibold text-slate-400 mb-2">
              SOLVE: Javascript & Signature Errors
            </p>
            {container && (
              <p className="text-xs text-slate-400 mb-2">
                The container ships deno, so leave &quot;Use QuickJS Engine&quot; off for Run here: QuickJS is not installed there.
              </p>
            )}
            <div className="space-y-2" role="group" aria-labelledby="js-fixes-label">
              {/* QuickJS Toggle */}
              <Checkbox
                panel
                accent="orange"
                checked={config.useQuickJS}
                onChange={(v) => updateConfig('useQuickJS', v)}
                label="Use QuickJS Engine"
                description='Fixes "No supported runtime" error'
              />

              {/* Remote Solvers Toggle */}
              <Checkbox
                panel
                accent="orange"
                checked={config.enableRemoteSolvers}
                onChange={(v) => updateConfig('enableRemoteSolvers', v)}
                label="Enable Remote Solvers"
                description='Fixes "Signature solving failed" (--remote-components)'
              />
            </div>
          </div>
        </div>
      </div>

      {!IS_DEMO && (
        <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
          <h3 className="font-semibold text-slate-200 mb-1">Share or back up settings</h3>
          <p className="text-xs text-slate-400 mb-4">Export your options and paths to a file, or load one from another computer.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={download}
              className="px-3 py-1.5 rounded text-xs font-medium bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer"
            >
              Export settings
            </button>
            <label
              htmlFor="import-settings"
              className="px-3 py-1.5 rounded text-xs font-medium bg-slate-700 text-slate-200 hover:bg-slate-600 cursor-pointer focus-within:ring-2 focus-within:ring-blue-400"
            >
              Import settings
              <input
                id="import-settings"
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {shareMessage && (
            <p
              role={shareMessage.ok ? 'status' : 'alert'}
              className={`mt-3 text-xs ${shareMessage.ok ? 'text-green-400' : 'text-red-400'}`}
            >
              {shareMessage.text}
            </p>
          )}
        </div>
      )}

      {backup && <BackupPanel folder={backup.folder} exportText={exportText} />}

      {/* Environment Config (Moved) */}
      <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-200 flex items-center gap-2">
            <HiCog6Tooth className="w-4 h-4" />
            Environment Config
          </h3>
          <button
            onClick={() => {
              if (confirmReset) {
                onReset();
                setConfirmReset(false);
              } else setConfirmReset(true);
            }}
            onBlur={() => setConfirmReset(false)}
            className="text-xs text-red-400 hover:text-red-300 underline"
          >
            {confirmReset ? 'Click again to confirm reset' : 'Reset Defaults'}
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="binary-path" className="text-xs uppercase text-slate-400 font-bold tracking-wider">
              yt-dlp Binary
              <CopyOnly show={container} />
            </label>
            <input
              id="binary-path"
              type="text"
              value={config.binaryPath}
              onChange={(e) => updateConfig('binaryPath', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ffmpeg-path" className="text-xs uppercase text-slate-400 font-bold tracking-wider">
              FFmpeg Path
              <CopyOnly show={container} />
            </label>
            <input
              id="ffmpeg-path"
              type="text"
              value={config.ffmpegPath}
              onChange={(e) => updateConfig('ffmpegPath', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="output-path" className="text-xs uppercase text-slate-400 font-bold tracking-wider">
              Output Path
              <CopyOnly show={container} />
            </label>
            <input
              id="output-path"
              type="text"
              value={config.outputPath}
              onChange={(e) => updateConfig('outputPath', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between items-center">
              <label htmlFor="output-template" className="text-xs uppercase text-slate-400 font-bold tracking-wider">
                Output Template
              </label>
              <div className="relative group cursor-pointer">
                <button className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer underline decoration-dotted transition-colors">
                  Presets
                </button>
                <div className="absolute right-0 bottom-full mb-2 w-64 bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-1 hidden group-hover:block group-focus-within:block z-10">
                  {TEMPLATE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => updateConfig('outputTemplate', p.value)}
                      className="block w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-white rounded transition-colors"
                    >
                      <span className="font-semibold block text-blue-400">{p.label}</span>
                      <span className="text-xs text-slate-400 truncate block font-mono">{p.value}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <input
              id="output-template"
              type="text"
              value={config.outputTemplate}
              onChange={(e) => updateConfig('outputTemplate', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.label}
                  onClick={() => updateConfig('outputTemplate', config.outputTemplate + v.value)}
                  className="px-2 py-1 text-xs bg-slate-700/50 hover:bg-slate-700 border border-slate-600 rounded text-slate-400 hover:text-slate-200 transition-colors"
                  title={`Append ${v.value}`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsView;
