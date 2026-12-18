import React, { useEffect, useState } from 'react';
import { HiMusicalNote, HiQuestionMarkCircle, HiVideoCamera } from 'react-icons/hi2';
import type { OS, WindowsTerminal } from '../../constants';
import type { AppConfig } from '../../types';
import AdvancedOptions from '../AdvancedOptions';
import Checkbox from '../Checkbox';
import HistoryPanel from '../HistoryPanel';
import LinkCheck from '../LinkCheck';
import LinkPreview, { type PreviewSite } from '../LinkPreview';
import { useHistory } from '../../hooks/useHistory';
import type { Player } from '../../hooks/usePlayer';
import { buildYtDlpCommand } from '../../lib/commands';
import { snapshotOf, type HistoryEntry, type LinkInfo } from '../../lib/history';
import ModeNotice from '../ModeNotice';
import RunPanel from '../RunPanel';
import type { Health } from '../../lib/runner';
import TerminalOutput from '../TerminalOutput';

const PLACEHOLDER_EXAMPLES = ['video', 'audio', 'lecture', 'podcast', 'talk', 'playlist'];
const shimmerClasses = 'bg-[length:200%_100%] animate-[shimmer_2s_ease-in-out_1]';

interface GeneratorViewProps {
  config: AppConfig;
  updateConfig: <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => void;
  os: OS;
  terminal: WindowsTerminal;
  health: Health | null | undefined;
  reloadHealth: () => void;
  player: Player;
  runRequest?: string | null;
  onRunRequestHandled?: () => void;
  previewSites: PreviewSite[];
  setPreviewSites: React.Dispatch<React.SetStateAction<PreviewSite[]>>;
}

const GeneratorView: React.FC<GeneratorViewProps> = ({
  config,
  updateConfig,
  os,
  terminal,
  health,
  reloadHealth,
  player,
  runRequest,
  onRunRequestHandled,
  previewSites,
  setPreviewSites,
}) => {
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isShimmering, setIsShimmering] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const server = Boolean(health?.ok && health.loggedIn);
  // Without a container there is only the command. While that is still being checked, show nothing for a user who chose Run here.
  const showRun = Boolean(health) && config.downloadMode === 'run';
  const showCommand = health ? config.downloadMode === 'copy' : health === null || config.downloadMode === 'copy';
  const { history, error: historyError, record, setInfo, pin, remove, clear } = useHistory(server, config.keepHistory);
  /** What a check just found, until the link changes. History supplies what was found before. */
  const [checked, setChecked] = useState<{ url: string; info: LinkInfo } | null>(null);
  const url = config.url.trim();
  const known = checked?.url === url ? checked.info : history.find((e) => e.url === url && e.info)?.info;
  const options = () => snapshotOf(config as unknown as Record<string, unknown>);
  const save = (command: string, via: HistoryEntry['via']) => record(config.url, command, via, { info: known, options: options() });
  /** Put back the link and the options it was used with. The settings that are not about the link stay as they are. */
  const reuse = (e: HistoryEntry) => {
    updateConfig('url', e.url);
    for (const [key, value] of Object.entries(e.options ?? {})) updateConfig(key as keyof AppConfig, value as never);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) updateConfig('url', text);
    } catch (err) {
      console.error('Failed to read clipboard:', err);
    }
  };

  // "/" focuses the URL box unless the user is already typing somewhere.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        document.getElementById('url-input')?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setPlaceholderIndex((i) => (i + 1) % PLACEHOLDER_EXAMPLES.length), 2500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (isHovering) return; // no periodic shimmer while hovering
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      setIsShimmering(true);
      timeout = setTimeout(() => setIsShimmering(false), 2000); // animation lasts 2s
    }, 13000);
    return () => {
      clearInterval(id);
      clearTimeout(timeout);
    };
  }, [isHovering]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 view-enter">
      {/* Main Controls */}
      <div
        className="lg:col-span-12 space-y-6 text-center md:text-left"
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
      >
        {/* URL Input */}
        <div className="relative group">
          <div
            className={`absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-indigo-500 rounded-xl opacity-20 group-hover:opacity-75 transition duration-500 blur-lg
              ${isShimmering ? shimmerClasses : 'group-hover:bg-[length:200%_100%] group-hover:animate-[shimmer_2s_ease-in-out_infinite]'}`}
          ></div>
          <div className="relative bg-slate-900 rounded-xl border border-slate-700 p-0 flex items-center">
            <input
              id="url-input"
              type="text"
              value={config.url}
              onChange={(e) => updateConfig('url', e.target.value)}
              placeholder=""
              aria-label="Media URL"
              className="w-full bg-transparent text-lg px-4 py-3 text-white placeholder-transparent focus:outline-none pr-24 relative z-10"
              autoFocus
            />
            {!config.url && (
              <div
                className="absolute inset-y-0 left-4 py-3 flex items-center pointer-events-none text-base md:text-lg text-slate-400"
                aria-hidden="true"
              >
                <span>Paste a&nbsp;</span>
                <div className="relative">
                  {/* Sizer: This is invisible but sets the width of the container */}
                  <span className="opacity-0 invisible">{PLACEHOLDER_EXAMPLES[placeholderIndex]}</span>
                  {/* Animated examples */}
                  {PLACEHOLDER_EXAMPLES.map((example, index) => (
                    <span
                      key={example}
                      className={`absolute left-0 top-0 transition-opacity duration-200 ${index === placeholderIndex ? 'opacity-100' : 'opacity-0'}`}
                    >
                      {example}
                    </span>
                  ))}
                </div>
                <span>
                  &nbsp;URL here...
                  <span className="hidden md:inline">&nbsp;(Press '/')</span>
                </span>
              </div>
            )}
            <div className="absolute right-2 flex items-center space-x-1 z-20">
              {config.url ? (
                <button
                  onClick={() => updateConfig('url', '')}
                  aria-label="Clear URL"
                  className="p-2 text-slate-400 hover:text-slate-300 transition-colors rounded-lg hover:bg-slate-800 cursor-pointer"
                  title="Clear URL"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              ) : (
                <button
                  onClick={handlePaste}
                  aria-label="Paste from clipboard"
                  className="px-3 py-1.5 text-xs font-semibold text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-all cursor-pointer"
                  title="Paste from Clipboard"
                >
                  PASTE
                </button>
              )}
            </div>
          </div>
        </div>

        <LinkCheck
          url={config.url}
          enabled={server}
          cookies={Boolean(health?.cookiesFile)}
          picture={config.keepHistory}
          known={known}
          onInfo={(u, info) => {
            setChecked({ url: u, info });
            setInfo(u, info);
          }}
        />

        <LinkPreview
          url={config.url}
          allowed={previewSites}
          onAllow={(site) => setPreviewSites((s) => [...s, site])}
          onStop={(site) => setPreviewSites((s) => s.filter((x) => x !== site))}
        />

        {/* Mode Toggles */}
        <div className="grid grid-cols-1 gap-4">
          <div
            className={`bg-slate-800/50 border border-slate-700 rounded-xl p-1 flex transition-opacity ${config.listFormats ? 'opacity-40' : ''}`}
          >
            <button
              onClick={() => updateConfig('isAudioOnly', false)}
              disabled={config.listFormats}
              className={`w-1/2 p-3 rounded-lg flex flex-col items-center justify-center transition-all duration-200 cursor-pointer disabled:cursor-not-allowed ${!config.isAudioOnly ? 'bg-blue-600 text-white shadow-md shadow-blue-500/10' : 'text-slate-400 hover:bg-slate-800'}`}
            >
              <div className="flex items-center gap-2">
                <HiVideoCamera className="w-5 h-5" />
                <span className="font-semibold">Video</span>
              </div>
              <span className="block text-xs opacity-70">Best Quality Available</span>
            </button>
            <button
              onClick={() => updateConfig('isAudioOnly', true)}
              disabled={config.listFormats}
              className={`w-1/2 p-3 rounded-lg flex flex-col items-center justify-center transition-all duration-200 cursor-pointer disabled:cursor-not-allowed ${config.isAudioOnly ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/10' : 'text-slate-400 hover:bg-slate-800'}`}
            >
              <div className="flex items-center gap-2">
                <HiMusicalNote className="w-5 h-5" />
                <span className="font-semibold">Audio</span>
              </div>
              <span className="block text-xs opacity-70">MP3 High Quality</span>
            </button>
          </div>
        </div>

        {/* Checkbox Options */}
        <div className="flex flex-wrap gap-4 pt-2 select-none">
          <Checkbox
            checked={config.embedMetadata}
            onChange={(v) => updateConfig('embedMetadata', v)}
            label="Add Metadata"
            disabled={config.listFormats}
          />
          <Checkbox
            checked={config.embedThumbnail}
            onChange={(v) => updateConfig('embedThumbnail', v)}
            label="Embed Thumbnail"
            disabled={config.listFormats}
          />
          {os === 'mac' && (
            <Checkbox
              checked={config.addToAppleMusic}
              onChange={(v) => updateConfig('addToAppleMusic', v)}
              label={health ? 'Add to Apple Music after download (copied command only)' : 'Add to Apple Music after download'}
              disabled={config.listFormats || !config.isAudioOnly}
            />
          )}
          <Checkbox checked={config.stripUrlParams} onChange={(v) => updateConfig('stripUrlParams', v)} label="Strip URL Parameters" />
          <Checkbox checked={config.listFormats} onChange={(v) => updateConfig('listFormats', v)} label="List All Formats" />
        </div>
        <AdvancedOptions config={config} updateConfig={updateConfig} />
      </div>

      {/* Output Section */}
      <div className="lg:col-span-12">
        <section>
          <ModeNotice health={health} mode={config.downloadMode} onMode={(m) => updateConfig('downloadMode', m)} />
          {showCommand && (
            <div className="relative group">
              <TerminalOutput config={config} os={os} winTerminal={terminal} onCopy={(c) => save(c, 'copy')} />
              <div className="absolute top-2 right-2 text-slate-400 opacity-50 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <div
                  className="relative group/tooltip rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  tabIndex={0}
                  role="note"
                  aria-label="Web browsers cannot run terminal commands. Copy and paste this command into your terminal app."
                >
                  <HiQuestionMarkCircle className="w-4 h-4" />
                  <span className="absolute bottom-full right-0 mb-2 w-48 bg-slate-900 text-slate-300 text-xs text-center rounded-md p-2 opacity-0 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 transition-opacity pointer-events-none shadow-lg border border-slate-700">
                    Web browsers cannot run terminal commands. Copy and paste this command into your terminal app.
                  </span>
                </div>
              </div>
            </div>
          )}
          {showRun && (
            <RunPanel
              config={config}
              health={health}
              reload={reloadHealth}
              player={player}
              runRequest={runRequest}
              onRunRequestHandled={onRunRequestHandled}
              onRun={() => save(buildYtDlpCommand(config, os, terminal), 'run')}
            />
          )}
          <HistoryPanel
            history={history}
            where={server ? 'container' : 'browser'}
            keep={config.keepHistory}
            error={historyError}
            onUse={reuse}
            onPin={pin}
            onRemove={remove}
            onClear={clear}
          />
        </section>
      </div>
    </div>
  );
};

export default GeneratorView;
