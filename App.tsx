import React, { useState, useEffect } from 'react';
import { SettingsIcon, TerminalIcon, MusicIcon, SearchIcon, ShieldIcon } from './components/Icons';
import TerminalOutput from './components/TerminalOutput';
import { DEFAULT_BINARY_PATH, DEFAULT_FFMPEG_PATH, DEFAULT_OUTPUT_TEMPLATE, DEFAULT_OUTPUT_FOLDER, BROWSERS } from './constants';
import { CommandConfig } from './types';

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

const DEFAULT_CONFIG: CommandConfig = {
  url: '',
  isAudioOnly: true,
  embedMetadata: true,
  embedThumbnail: true,
  listFormats: false,
  binaryPath: DEFAULT_BINARY_PATH,
  ffmpegPath: DEFAULT_FFMPEG_PATH,
  outputPath: DEFAULT_OUTPUT_FOLDER,
  outputTemplate: DEFAULT_OUTPUT_TEMPLATE,
  cookiesBrowser: 'none',
  useQuickJS: false,
  enableRemoteSolvers: false,
};

const App = () => {
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState<CommandConfig>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('dl-commander-config');
      if (saved) {
        try {
          return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
        } catch (e) {
          console.error('Failed to load config:', e);
        }
      }
    }
    return DEFAULT_CONFIG;
  });

  useEffect(() => {
    localStorage.setItem('dl-commander-config', JSON.stringify(config));
  }, [config]);

  const updateConfig = (key: keyof CommandConfig, value: string | boolean) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const resetConfig = () => {
    if (window.confirm('Reset all settings to default?')) {
      setConfig(DEFAULT_CONFIG);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) updateConfig('url', text);
    } catch (err) {
      console.error('Failed to read clipboard:', err);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        document.getElementById('url-input')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-slate-100 font-sans selection:bg-blue-500/30">
      <div className="max-w-4xl mx-auto px-4 py-12 md:py-20">
        
        {/* Header */}
        <header className="mb-12 text-center md:text-left md:flex md:items-end md:justify-between border-b border-slate-700/50 pb-8">
          <div>
            <h1 className="text-4xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
              Download Commander
            </h1>
            <p className="mt-2 text-slate-400">
              High-precision <span className="text-slate-300 font-mono">yt-dlp</span> command generator for macOS.
            </p>
          </div>
          <div className="mt-4 md:mt-0 flex flex-col items-end gap-3">
             <button
                onClick={() => setShowSettings(!showSettings)}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 border ${showSettings ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
             >
                <SettingsIcon className="w-4 h-4" />
                <span className="font-medium text-sm">{showSettings ? 'Close Settings' : 'Settings'}</span>
             </button>
             <div className="flex items-center space-x-2 text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                <span>online</span>
             </div>
          </div>
        </header>

        <main>
          {showSettings ? (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* Authentication & Fixes Section (Moved) */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                   <div className="flex items-center gap-2 mb-4 text-orange-400">
                      <ShieldIcon className="w-5 h-5" />
                      <h3 className="font-semibold text-sm uppercase tracking-wider">Authentication & Fixes</h3>
                   </div>
                   
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Cookies Selection */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-2">
                          SOLVE: "Sign in to confirm you’re not a bot"
                        </label>
                        <select 
                          value={config.cookiesBrowser}
                          onChange={(e) => updateConfig('cookiesBrowser', e.target.value)}
                          className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-orange-500 focus:outline-none"
                        >
                          {BROWSERS.map(b => (
                            <option key={b.value} value={b.value}>{b.label}</option>
                          ))}
                        </select>
                        <p className="text-[10px] text-slate-500 mt-1">Select the browser where you are logged into YouTube.</p>
                      </div>

                      {/* Javascript Engines */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-2">
                          SOLVE: Javascript & Signature Errors
                        </label>
                        <div className="space-y-2">
                            {/* QuickJS Toggle */}
                            <label className="flex items-center space-x-3 cursor-pointer group p-2 rounded hover:bg-slate-700/50 transition-colors">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.useQuickJS ? 'bg-orange-500 border-orange-500' : 'border-slate-600 group-hover:border-slate-500'}`}>
                                    {config.useQuickJS && <span className="text-white text-xs">✓</span>}
                                </div>
                                <input type="checkbox" className="hidden" checked={config.useQuickJS} onChange={(e) => updateConfig('useQuickJS', e.target.checked)} />
                                <div>
                                    <span className="text-slate-300 text-sm block">Use QuickJS Engine</span>
                                    <span className="text-[10px] text-slate-500">Fixes "No supported runtime" error</span>
                                </div>
                            </label>

                            {/* Remote Solvers Toggle */}
                            <label className="flex items-center space-x-3 cursor-pointer group p-2 rounded hover:bg-slate-700/50 transition-colors">
                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.enableRemoteSolvers ? 'bg-orange-500 border-orange-500' : 'border-slate-600 group-hover:border-slate-500'}`}>
                                    {config.enableRemoteSolvers && <span className="text-white text-xs">✓</span>}
                                </div>
                                <input type="checkbox" className="hidden" checked={config.enableRemoteSolvers} onChange={(e) => updateConfig('enableRemoteSolvers', e.target.checked)} />
                                <div>
                                    <span className="text-slate-300 text-sm block">Enable Remote Solvers</span>
                                    <span className="text-[10px] text-slate-500">Fixes "Signature solving failed" (--remote-components)</span>
                                </div>
                            </label>
                        </div>
                      </div>
                   </div>
                </div>

                {/* Environment Config (Moved) */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                    <div className="flex items-center justify-between mb-4">
                       <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                          <SettingsIcon className="w-4 h-4" />
                          Environment Config
                       </h3>
                       <button
                         onClick={resetConfig}
                         className="text-xs text-red-400 hover:text-red-300 underline"
                       >
                         Reset Defaults
                       </button>
                    </div>
                    
                    <div className="space-y-4">
                       <div className="space-y-1">
                          <label className="text-xs uppercase text-slate-500 font-bold tracking-wider">yt-dlp Binary</label>
                          <input 
                            type="text" 
                            value={config.binaryPath}
                            onChange={(e) => updateConfig('binaryPath', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
                          />
                       </div>
                       <div className="space-y-1">
                          <label className="text-xs uppercase text-slate-500 font-bold tracking-wider">FFmpeg Path</label>
                          <input 
                            type="text" 
                            value={config.ffmpegPath}
                            onChange={(e) => updateConfig('ffmpegPath', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
                          />
                       </div>
                       <div className="space-y-1">
                          <label className="text-xs uppercase text-slate-500 font-bold tracking-wider">Output Path</label>
                          <input 
                            type="text" 
                            value={config.outputPath}
                            onChange={(e) => updateConfig('outputPath', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
                          />
                       </div>
                       <div className="space-y-1">
                          <div className="flex justify-between items-center">
                            <label className="text-xs uppercase text-slate-500 font-bold tracking-wider">Output Template</label>
                            <div className="relative group">
                               <button className="text-[10px] text-blue-400 hover:text-blue-300 cursor-pointer underline decoration-dotted transition-colors">
                                 Presets
                               </button>
                               <div className="absolute right-0 bottom-full mb-2 w-64 bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-1 hidden group-hover:block z-10">
                                  {TEMPLATE_PRESETS.map(p => (
                                    <button 
                                      key={p.label}
                                      onClick={() => updateConfig('outputTemplate', p.value)}
                                      className="block w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-white rounded transition-colors"
                                    >
                                      <span className="font-semibold block text-blue-400">{p.label}</span>
                                      <span className="text-[10px] text-slate-500 truncate block font-mono">{p.value}</span>
                                    </button>
                                  ))}
                               </div>
                            </div>
                          </div>
                          <input 
                            type="text" 
                            value={config.outputTemplate}
                            onChange={(e) => updateConfig('outputTemplate', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {TEMPLATE_VARIABLES.map(v => (
                              <button
                                key={v.label}
                                onClick={() => updateConfig('outputTemplate', config.outputTemplate + v.value)}
                                className="px-2 py-1 text-[10px] bg-slate-700/50 hover:bg-slate-700 border border-slate-600 rounded text-slate-400 hover:text-slate-200 transition-colors"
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
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
              {/* Main Controls */}
              <div className="lg:col-span-12 space-y-6">
                
                {/* URL Input */}
                <div className="relative group">
              <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-xl opacity-20 group-hover:opacity-40 transition duration-500 blur"></div>
              <div className="relative bg-slate-900 rounded-xl border border-slate-700 p-1 flex items-center">
                <input
                  id="url-input"
                  type="text"
                  value={config.url}
                  onChange={(e) => updateConfig('url', e.target.value)}
                  placeholder="Paste YouTube URL here... (Press '/')"
                  className="w-full bg-transparent text-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none pr-24"
                  autoFocus
                />
                <div className="absolute right-2 flex items-center space-x-1">
                  {config.url ? (
                    <button
                      onClick={() => updateConfig('url', '')}
                      className="p-2 text-slate-500 hover:text-slate-300 transition-colors rounded-lg hover:bg-slate-800"
                      title="Clear URL"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      onClick={handlePaste}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-all"
                      title="Paste from Clipboard"
                    >
                      PASTE
                    </button>
                  )}
                </div>
              </div>
            </div>

                {/* Mode Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   {/* Mode Selection */}
                   <button
                      onClick={() => updateConfig('listFormats', !config.listFormats)}
                      className={`
                        flex items-center justify-between p-4 rounded-xl border transition-all duration-200
                        ${config.listFormats 
                          ? 'bg-blue-900/20 border-blue-500/50 text-blue-200' 
                          : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:bg-slate-800'
                        }
                      `}
                   >
                     <div className="flex items-center space-x-3">
                        <SearchIcon className="w-5 h-5" />
                        <div className="text-left">
                            <div className="font-semibold">Check Formats</div>
                            <div className="text-xs opacity-70">--list-formats</div>
                        </div>
                     </div>
                     <div className={`w-4 h-4 rounded-full border ${config.listFormats ? 'bg-blue-500 border-blue-500' : 'border-slate-500'}`}></div>
                   </button>

                   <button
                      onClick={() => updateConfig('isAudioOnly', !config.isAudioOnly)}
                      disabled={config.listFormats}
                      className={`
                        flex items-center justify-between p-4 rounded-xl border transition-all duration-200
                        ${config.listFormats ? 'opacity-40 cursor-not-allowed border-slate-800' : ''}
                        ${!config.listFormats && config.isAudioOnly
                          ? 'bg-emerald-900/20 border-emerald-500/50 text-emerald-200' 
                          : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:bg-slate-800'
                        }
                      `}
                   >
                     <div className="flex items-center space-x-3">
                        <MusicIcon className="w-5 h-5" />
                        <div className="text-left">
                            <div className="font-semibold">Audio Extraction</div>
                            <div className="text-xs opacity-70">MP3 High Quality</div>
                        </div>
                     </div>
                     <div className={`w-4 h-4 rounded-full border ${!config.listFormats && config.isAudioOnly ? 'bg-emerald-500 border-emerald-500' : 'border-slate-500'}`}></div>
                   </button>
                </div>

                {/* Checkbox Options */}
                {!config.listFormats && (
                  <div className="flex flex-wrap gap-4 pt-2">
                    <label className="flex items-center space-x-3 cursor-pointer group">
                       <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.embedMetadata ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                          {config.embedMetadata && <span className="text-white text-xs">✓</span>}
                       </div>
                       <input type="checkbox" className="hidden" checked={config.embedMetadata} onChange={(e) => updateConfig('embedMetadata', e.target.checked)} />
                       <span className="text-slate-300 select-none">Add Metadata</span>
                    </label>
                    <label className="flex items-center space-x-3 cursor-pointer group">
                       <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.embedThumbnail ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                          {config.embedThumbnail && <span className="text-white text-xs">✓</span>}
                       </div>
                       <input type="checkbox" className="hidden" checked={config.embedThumbnail} onChange={(e) => updateConfig('embedThumbnail', e.target.checked)} />
                       <span className="text-slate-300 select-none">Embed Thumbnail</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Output Section */}
              <div className="lg:col-span-12">
                <section>
                   <TerminalOutput config={config} />
                   <div className="mt-4 text-center">
                     <p className="text-sm text-slate-500">
                       Browsers cannot execute system commands. Copy the command above and paste it into your terminal.
                     </p>
                   </div>
                </section>
              </div>
            </div>
          )}
        </main>

      </div>
    </div>
  );
};

export default App;