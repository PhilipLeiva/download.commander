import React, { useState } from 'react';
import { SettingsIcon, TerminalIcon, MusicIcon, SearchIcon, ShieldIcon } from './components/Icons';
import TerminalOutput from './components/TerminalOutput';
import { DEFAULT_BINARY_PATH, DEFAULT_FFMPEG_PATH, DEFAULT_OUTPUT_TEMPLATE, BROWSERS } from './constants';
import { CommandConfig } from './types';

const App = () => {
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState<CommandConfig>({
    url: '',
    isAudioOnly: true,
    embedMetadata: true,
    embedThumbnail: true,
    listFormats: false,
    binaryPath: DEFAULT_BINARY_PATH,
    ffmpegPath: DEFAULT_FFMPEG_PATH,
    outputTemplate: DEFAULT_OUTPUT_TEMPLATE,
    cookiesBrowser: 'none',
    useQuickJS: false,
    enableRemoteSolvers: false,
  });

  const updateConfig = (key: keyof CommandConfig, value: string | boolean) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-slate-100 font-sans selection:bg-blue-500/30">
      <div className="max-w-4xl mx-auto px-4 py-12 md:py-20">
        
        {/* Header */}
        <header className="mb-12 text-center md:text-left md:flex md:items-end md:justify-between border-b border-slate-700/50 pb-8">
          <div>
            <h1 className="text-4xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
              DL-Commander
            </h1>
            <p className="mt-2 text-slate-400">
              High-precision <span className="text-slate-300 font-mono">yt-dlp</span> command generator for macOS.
            </p>
          </div>
          <div className="mt-4 md:mt-0">
             <div className="flex items-center space-x-2 text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                <span>ENV: CONDA (TARTUBE)</span>
             </div>
          </div>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Main Controls */}
          <div className="lg:col-span-8 space-y-6">
            
            {/* URL Input */}
            <div className="relative group">
              <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-xl opacity-20 group-hover:opacity-40 transition duration-500 blur"></div>
              <div className="relative bg-slate-900 rounded-xl border border-slate-700 p-1">
                <input
                  type="text"
                  value={config.url}
                  onChange={(e) => updateConfig('url', e.target.value)}
                  placeholder="Paste YouTube URL here..."
                  className="w-full bg-transparent text-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none"
                  autoFocus
                />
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
            
            {/* Authentication & Fixes Section */}
            <div className="pt-6 border-t border-slate-700/50">
               <div className="flex items-center gap-2 mb-4 text-orange-400">
                  <ShieldIcon className="w-5 h-5" />
                  <h3 className="font-semibold text-sm uppercase tracking-wider">Authentication & Fixes</h3>
               </div>
               
               <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-800/30 p-4 rounded-xl border border-slate-700/50">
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

          </div>

          {/* Settings Sidebar Toggle (Desktop) */}
          <div className="lg:col-span-4">
             <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                <div className="flex items-center justify-between mb-4">
                   <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                      <SettingsIcon className="w-4 h-4" />
                      Environment Config
                   </h3>
                   <button 
                    onClick={() => setShowSettings(!showSettings)}
                    className="text-xs text-blue-400 hover:text-blue-300 underline"
                   >
                     {showSettings ? 'Hide' : 'Edit'}
                   </button>
                </div>
                
                <div className={`space-y-4 ${showSettings ? 'block' : 'hidden lg:block'}`}>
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
                      <label className="text-xs uppercase text-slate-500 font-bold tracking-wider">Output Template</label>
                      <input 
                        type="text" 
                        value={config.outputTemplate}
                        onChange={(e) => updateConfig('outputTemplate', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-blue-500 focus:outline-none"
                      />
                   </div>
                </div>
                 {!showSettings && (
                     <p className="text-xs text-slate-500 mt-2 italic lg:hidden">
                         Environment paths are configured for your MacBook Pro. Click Edit to change.
                     </p>
                 )}
             </div>
          </div>
        </main>

        {/* Output Section */}
        <section>
           <TerminalOutput config={config} />
           <div className="mt-4 text-center">
             <p className="text-sm text-slate-500">
               Copy the command above and paste it into your preferred terminal application.
             </p>
           </div>
        </section>

      </div>
    </div>
  );
};

export default App;