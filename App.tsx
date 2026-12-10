import React, { useState, useEffect } from 'react';
import { HiCog6Tooth, HiCommandLine, HiMusicalNote, HiMagnifyingGlass, HiShieldCheck, HiSparkles, HiQuestionMarkCircle, HiMoon, HiVideoCamera } from 'react-icons/hi2';
import TerminalOutput from './components/TerminalOutput';
import RunPanel from './components/RunPanel';
import { DEFAULT_OUTPUT_TEMPLATE, GEMINI_MODEL, BROWSERS, getOS, getDefaultsForOS, OS, WindowsTerminal } from './constants';
import { CommandConfig } from './types';
import { buildFfmpegTokens, type TokenKind } from './lib/commands';
import { getShellKind } from './lib/shell';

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

interface AppConfig extends CommandConfig {
  apiKey: string; // This is a comment
  darkMode: boolean;
}

let DEFAULT_CONFIG: AppConfig;

interface MetadataFields {
  title: string;
  artist: string;
  album_artist: string;
  album: string;
  track: string;
  disc: string;
  year: string;
  genre: string;
  bpm: string;
  grouping: string;
  composer: string;
  copyright: string;
  description: string;
}

const PLACEHOLDER_EXAMPLES = [
  'YouTube',
  'TikTok',
  'Twitter',
  'Instagram',
  'Facebook',
  'Vimeo',
  'Snapchat',
];

const App = () => {
  const [view, setView] = useState<'generator' | 'settings' | 'metadata' | 'help'>('generator');
  const [targetOS, setTargetOS] = useState<OS>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('dl-commander-os') : null;
    return saved ? (saved as OS) : getOS();
  });
  const [winTerminal, setWinTerminal] = useState<WindowsTerminal>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('dl-commander-terminal') : null;
    return saved ? (saved as WindowsTerminal) : 'native';
  });
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  const [isShimmering, setIsShimmering] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const [isFetchingMeta, setIsFetchingMeta] = useState(false);
  const [metadata, setMetadata] = useState<MetadataFields>({
    title: '', artist: '', album_artist: '', album: '', track: '', disc: '', year: '', genre: '', bpm: '', grouping: '', composer: '', copyright: '', description: ''
  });
  const [inputFilename, setInputFilename] = useState('input.mp4');

  const [config, setConfig] = useState<AppConfig>(() => {
    const osDefaults = getDefaultsForOS(getOS());

    DEFAULT_CONFIG = {
      url: '',
      isAudioOnly: true,
      embedMetadata: true,
      embedThumbnail: true,
      stripUrlParams: true,
      listFormats: false,
      binaryPath: osDefaults.binaryPath,
      ffmpegPath: osDefaults.ffmpegPath,
      outputPath: osDefaults.outputPath,
      outputTemplate: DEFAULT_OUTPUT_TEMPLATE,
      cookiesBrowser: 'none',
      useQuickJS: false,
      enableRemoteSolvers: false,
      hasConfirmedInstall: false,
      apiKey: '',
      darkMode: false,
    };

    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('dl-commander-config');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return { ...DEFAULT_CONFIG, ...parsed };
        } catch (e) {
          console.error('Failed to load config:', e);
        }
      }
    }
    return DEFAULT_CONFIG;
  });

  useEffect(() => {
    // If no config is in local storage, set defaults based on detected OS.
    if (!localStorage.getItem('dl-commander-config')) {
      const osDefaults = getDefaultsForOS(targetOS, winTerminal);
      setConfig(prev => ({ ...prev, ...osDefaults }));
    }
  }, []); // Run only once on initial mount

  useEffect(() => {
    localStorage.setItem('dl-commander-config', JSON.stringify(config));
    localStorage.setItem('dl-commander-os', targetOS);
    localStorage.setItem('dl-commander-terminal', winTerminal);
  }, [config, targetOS, winTerminal]);

  useEffect(() => {
    // When the target OS or terminal changes, update the config with the new defaults.
    const osDefaults = getDefaultsForOS(targetOS, winTerminal);
    setConfig(prev => ({ ...prev, ...osDefaults }));
  }, [targetOS, winTerminal]);

  const updateConfig = (key: keyof AppConfig, value: string | boolean) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };
  const resetConfig = () => {
    if (window.confirm(`Reset all settings to ${targetOS === 'windows' ? 'Windows' : 'macOS'} defaults?`)) {
      const osDefaults = getDefaultsForOS(targetOS, winTerminal);
      setConfig({...DEFAULT_CONFIG, ...osDefaults});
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

  useEffect(() => {
    const intervalId = setInterval(() => {      setPlaceholderIndex(prevIndex => (prevIndex + 1) % PLACEHOLDER_EXAMPLES.length);
    }, 2500); // Change placeholder every 2.5 seconds
    return () => clearInterval(intervalId);
  }, []);

  const fetchMetadata = async () => {
    if (!config.apiKey) {
      alert('Please enter a Gemini API Key first.');
      return;
    }
    if (!config.url) {
      alert('Please enter a URL in the main tab first.');
      return;
    }

    setIsFetchingMeta(true);
    try {
      const prompt = `Analyze this video URL/Title and suggest metadata tags for an iTunes music file. URL: ${config.url}. Return ONLY a raw JSON object (no markdown formatting) with keys: title, artist, album_artist, album, track, disc, year, genre, bpm, grouping (record label), composer, copyright, description. If unknown, use empty strings.`;
      
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `HTTP Error ${response.status}`);
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (text) {
        // Robust JSON extraction
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const meta = JSON.parse(jsonMatch[0]);
          setMetadata(prev => ({ ...prev, ...meta }));
        } else {
          console.error('No JSON found in response:', text);
          alert('Failed to parse AI response. The model did not return valid JSON.');
        }
      } else {
        throw new Error('No content generated by AI');
      }
    } catch (error) {
      console.error('Gemini API Error:', error);
      alert(`Failed to fetch metadata: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsFetchingMeta(false);
    }
  };

  useEffect(() => {
    if (isHovering) return; // Don't run interval while hovering

    const intervalId = setInterval(() => {
      setIsShimmering(true);
      // The animation duration is 2s. We'll remove the class after it finishes.
      setTimeout(() => setIsShimmering(false), 2000);
    }, 13000); // Trigger every 13 seconds

    // Cleanup on hover or unmount
    return () => clearInterval(intervalId);
  }, [isHovering]);

  const ffmpegResult = buildFfmpegTokens(inputFilename, metadata as unknown as Record<string, string>, getShellKind(targetOS, winTerminal));

  const TOKEN_COLORS: Record<TokenKind, string> = { program: 'text-yellow-400', flag: 'text-blue-400', value: 'text-green-400' };

  const shimmerClasses = 'bg-[length:200%_100%] animate-[shimmer_2s_ease-in-out_1]';


  return (
    <div className={`min-h-screen ${config.darkMode ? 'bg-gradient-to-br from-violet-950/25 via-violet-950/25 to-violet-600/25' : 'bg-gradient-to-br from-violet-950 via-violet-950 to-violet-600'} text-violet-100 font-sans selection:bg-blue-500/30`}>
      <div className="max-w-4xl mx-auto px-4 py-12 md:py-20">
        
        {/* Header */}
        <header className="mb-12 text-center md:text-left md:flex md:items-end md:justify-between border-b border-slate-700/50 pb-8">
          <div>
            <h1 className="text-4xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
              Download Commander
            </h1>
            <p className="mt-2 text-slate-400">
              A high-precision <span className="text-slate-300 font-mono">yt-dlp</span> command generator.
            </p>
          </div>
          <div className="mt-4 md:mt-0 flex flex-col items-end gap-3">
            {config.hasConfirmedInstall ? (
              <div className="flex items-center space-x-2 text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                  <span>yt-dlp ready</span>
              </div>
            ) : (
              <button onClick={() => setView('help')} className="flex items-center space-x-2 text-xs font-mono text-slate-500 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700 hover:border-yellow-500 hover:text-yellow-400 transition-colors cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>
                  <span>Setup Required</span>
              </button>
            )}
            <div className="flex gap-2">
              <button
                  onClick={() => setView(view === 'help' ? 'generator' : 'help')}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 border cursor-pointer ${view === 'help' ? 'bg-emerald-600 border-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
              >
                  <HiQuestionMarkCircle className="w-4 h-4" />
                  <span className="font-medium text-sm">{view === 'help' ? 'Close Help' : 'Help'}</span>
              </button>
              <button
                  onClick={() => setView(view === 'metadata' ? 'generator' : 'metadata')}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 border cursor-pointer ${view === 'metadata' ? 'bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
              >
                  <HiSparkles className="w-4 h-4" />
                  <span className="font-medium text-sm">{view === 'metadata' ? 'Close AI Meta' : 'AI Metadata'}</span>
              </button>
              <button
                  onClick={() => setView(view === 'settings' ? 'generator' : 'settings')}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all duration-200 border cursor-pointer ${view === 'settings' ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
              >
                  <HiCog6Tooth className="w-4 h-4" />
                  <span className="font-medium text-sm">{view === 'settings' ? 'Close Settings' : 'Settings'}</span>
              </button>
            </div>
          </div>
        </header>

        <main>
          {view === 'help' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-8">
                 <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                    <HiQuestionMarkCircle className="w-8 h-8 text-emerald-400" />
                    User Guide & Requirements
                 </h2>

                 <div className="space-y-8">
                    <section>
                       <h3 className="text-lg font-semibold text-blue-400 mb-3 border-b border-slate-700 pb-2">1. Install Dependencies</h3>
                       <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50">
                          <ul className="space-y-3 text-sm text-slate-300">
                             <li className="flex items-start gap-3">
                                <span className="bg-blue-500/20 text-blue-400 font-mono text-xs px-2 py-0.5 rounded">Required</span>
                                <div>
                                   <strong className="text-slate-200 block">yt-dlp</strong>
                                   <span className="block">The core command-line tool for downloading videos.</span>
                                   {targetOS === 'mac' ? (
                                      <code className="block mt-1 bg-slate-950 px-2 py-1 rounded text-xs text-slate-400 w-fit">brew install yt-dlp</code>
                                   ) : (
                                      <>
                                         <span className="block mt-1 text-xs text-slate-400">Recommended (via <a href="https://chocolatey.org/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">Chocolatey</a>):</span>
                                         <code className="block mt-1 bg-slate-950 px-2 py-1 rounded text-xs text-slate-400 w-fit">choco install yt-dlp</code>
                                      </>
                                   )}
                                </div>
                             </li>
                             <li className="flex items-start gap-3">
                                <span className="bg-blue-500/20 text-blue-400 font-mono text-xs px-2 py-0.5 rounded">Required</span>
                                <div>
                                   <strong className="text-slate-200 block">FFmpeg</strong>
                                   <span className="block">Essential for audio conversion (mp3) and embedding metadata/thumbnails.</span>
                                   {targetOS === 'mac' ? (
                                      <code className="block mt-1 bg-slate-950 px-2 py-1 rounded text-xs text-slate-400 w-fit">brew install ffmpeg</code>
                                   ) : (
                                      <>
                                         <span className="block mt-1 text-xs text-slate-400">Recommended (via <a href="https://chocolatey.org/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">Chocolatey</a>):</span>
                                         <code className="block mt-1 bg-slate-950 px-2 py-1 rounded text-xs text-slate-400 w-fit">choco install ffmpeg</code>
                                      </>
                                   )}
                                </div>
                             </li>
                          </ul>
                       </div>
                    </section>

                    <section>
                       <h3 className="text-lg font-semibold text-purple-400 mb-3 border-b border-slate-700 pb-2">2. Confirm Installation</h3>
                       <div className="bg-slate-900/50 rounded-lg p-4 border border-slate-700/50 space-y-3">
                          <p className="text-sm text-slate-300">Once you have installed `yt-dlp` and `ffmpeg` and they are available in your system's PATH, click the button below. This will change the status indicator to "yt-dlp ready". If the tools are installed elsewhere, please provide the full paths in the <strong>Settings</strong> panel.</p>
                          <button onClick={() => { updateConfig('hasConfirmedInstall', true); setView('generator'); }} className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-semibold rounded-lg transition-colors">
                            I have installed the required tools
                          </button>
                       </div>
                    </section>

                    <section>
                       <h3 className="text-lg font-semibold text-emerald-400 mb-3 border-b border-slate-700 pb-2">3. Step-by-Step Workflow</h3>
                       <ol className="space-y-4 text-sm text-slate-300 list-decimal list-inside">
                          <li className="pl-2">
                             <strong className="text-slate-200">Paste URL:</strong> Copy a YouTube video or playlist link and paste it into the main input field.
                          </li>
                          <li className="pl-2">
                             <strong className="text-slate-200">Select Options:</strong>
                             <ul className="list-disc list-inside pl-6 mt-1 space-y-1 text-slate-400">
                                <li>Enable <strong>Audio Extraction</strong> for music files (MP3).</li>
                                <li>Enable <strong>Add Metadata</strong> to write metadata (like title and uploader) into the file.</li>
                                <li>Enable <strong>Embed Thumbnail</strong> to use the video cover as album art.</li>
                             </ul>
                          </li>
                          <li className="pl-2">
                             <strong className="text-slate-200">Configure Output (Optional):</strong> In <strong>Settings</strong>, you can customize the output path and filename template.
                          </li>
                          <li className="pl-2">
                             <strong className="text-slate-200">Generate & Execute:</strong> The app automatically builds the command in the terminal window below. Click the copy icon, open your system's terminal, paste, and hit Enter.
                          </li>
                       </ol>
                    </section>

                    <section>
                       <h3 className="text-lg font-semibold text-orange-400 mb-3 border-b border-slate-700 pb-2">4. Troubleshooting</h3>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700/50">
                             <h4 className="font-semibold text-slate-200 text-sm mb-2">Authentication Errors</h4>
                             <p className="text-xs text-slate-400 mb-2">If you see errors like "Sign in to confirm you’re not a bot" or content is unavailable:</p>
                             <ol className="list-decimal list-inside text-xs text-slate-400 space-y-1">
                                <li>Go to <strong>Settings</strong>.</li>
                                <li>Under "Authentication", select the browser where you are logged into YouTube (e.g., Chrome).</li>
                             </ol>
                          </div>
                          <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700/50">
                             <h4 className="font-semibold text-slate-200 text-sm mb-2">AI Metadata Issues</h4>
                             <p className="text-xs text-slate-400 mb-2">The "AI Metadata" feature uses Google's Gemini to suggest tags. If "Analyze URL" fails:</p>
                             <ul className="list-disc list-inside text-xs text-slate-400 space-y-1">
                                <li>Ensure a valid <strong>Gemini API Key</strong> is saved in the <strong>AI Metadata</strong> or <strong>Settings</strong> panel.</li>
                                <li>Check your internet connection.</li>
                                <li>Verify the video title is descriptive enough for AI analysis.</li>
                             </ul>
                          </div>
                       </div>
                    </section>
                 </div>
              </div>
            </div>
          )}

          {view === 'settings' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* Target Environment */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                   <div className="flex items-center gap-2 mb-4 text-cyan-400">
                      <HiCommandLine className="w-5 h-5" />
                      <h3 className="font-semibold text-sm uppercase tracking-wider">Target Environment</h3>
                   </div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                         <label className="block text-xs font-semibold text-slate-400 mb-2">Target Operating System</label>
                         <select
                           value={targetOS}
                           onChange={(e) => setTargetOS(e.target.value as OS)}
                           className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                         >
                           <option value="mac">macOS</option>
                           <option value="windows">Windows</option>
                         </select>
                      </div>
                      {targetOS === 'windows' && (
                        <div className="animate-in fade-in duration-300">
                           <label className="block text-xs font-semibold text-slate-400 mb-2">Windows Terminal</label>
                           <select
                             value={winTerminal}
                             onChange={(e) => setWinTerminal(e.target.value as WindowsTerminal)}
                             className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                           >
                             <option value="native">Command Prompt (CMD)</option>
                             <option value="powershell">PowerShell</option>
                             <option value="wsl">WSL (Linux)</option>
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
                    <div className="space-y-2">
                        <label className="flex items-center space-x-3 cursor-pointer group p-2 rounded hover:bg-slate-700/50 transition-colors">
                            <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.darkMode ? 'bg-blue-500 border-blue-500' : 'border-slate-600 group-hover:border-slate-500'}`}>
                                {config.darkMode && <span className="text-white text-xs">✓</span>}
                            </div>
                            <input type="checkbox" className="hidden" checked={config.darkMode} onChange={(e) => updateConfig('darkMode', e.target.checked)} />
                            <div>
                                <span className="text-slate-300 text-sm block">Dark Mode</span>
                                <span className="text-[10px] text-slate-500">Dims the background for a more focused, darker experience.</span>
                            </div>
                        </label>
                    </div>
                </div>



                {/* AI Configuration */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                   <div className="flex items-center gap-2 mb-4 text-purple-400">
                      <HiSparkles className="w-5 h-5" />
                      <h3 className="font-semibold text-sm uppercase tracking-wider">AI Configuration</h3>
                   </div>
                   <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-2">Gemini API Key</label>
                      <input 
                        type="password" 
                        value={config.apiKey}
                        onChange={(e) => updateConfig('apiKey', e.target.value)}
                        placeholder="Enter your Gemini API Key"
                        className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">Required for AI Metadata features. Key is saved locally.</p>
                   </div>
                </div>

                {/* Authentication & Fixes Section (Moved) */}
                <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                   <div className="flex items-center gap-2 mb-4 text-orange-400">
                      <HiShieldCheck className="w-5 h-5" />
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
                          <HiCog6Tooth className="w-4 h-4" />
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
                            <div className="relative group cursor-pointer">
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
          )}

          {view === 'metadata' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2 text-purple-400">
                    <HiSparkles className="w-5 h-5" />
                    <h3 className="font-semibold text-sm uppercase tracking-wider">AI Metadata Assistant</h3>
                  </div>
                  <div className="flex gap-2">
                    <input 
                      type="password" 
                      placeholder="Gemini API Key"
                      value={config.apiKey}
                      onChange={(e) => updateConfig('apiKey', e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded px-3 py-1 text-xs text-slate-300 w-40 focus:w-64 transition-all focus:border-purple-500 focus:outline-none"
                    />
                    <button
                      onClick={fetchMetadata}
                      disabled={isFetchingMeta || !config.url}
                      className="px-4 py-1 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isFetchingMeta ? 'Analyzing...' : 'Analyze URL'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                  {Object.keys(metadata).map((key) => (
                    <div key={key} className={key === 'description' ? 'md:col-span-2' : ''}>
                      <label className="block text-xs uppercase text-slate-500 font-bold tracking-wider mb-1">{key.replace(/_/g, ' ')}</label>
                      {key === 'description' ? (
                        <textarea
                          value={metadata[key as keyof MetadataFields]}
                          onChange={(e) => setMetadata(prev => ({ ...prev, [key]: e.target.value }))}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none h-24 resize-none"
                        />
                      ) : (
                        <input
                          type="text"
                          value={metadata[key as keyof MetadataFields]}
                          onChange={(e) => setMetadata(prev => ({ ...prev, [key]: e.target.value }))}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="border-t border-slate-700/50 pt-6">
                  <h4 className="text-sm font-semibold text-slate-300 mb-3">Generated FFmpeg Command</h4>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Input Filename (Downloaded File)</label>
                      <input 
                        type="text" 
                        value={inputFilename}
                        onChange={(e) => setInputFilename(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm font-mono text-slate-300 focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div className="relative group">
                      <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-500 to-blue-500 rounded-xl opacity-20 group-hover:opacity-40 transition duration-500 blur"></div>
                      <div className="relative bg-slate-950 rounded-xl border border-slate-800 p-4 font-mono text-sm text-slate-300 break-all whitespace-pre-wrap">
                        {'error' in ffmpegResult
                          ? <span className="text-red-400">{ffmpegResult.error}</span>
                          : ffmpegResult.tokens.map((t, i) => (
                              <React.Fragment key={i}>{i > 0 && ' '}<span className={TOKEN_COLORS[t.kind]}>{t.text}</span></React.Fragment>
                            ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {view === 'generator' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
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
                  ${isShimmering ? shimmerClasses : 'group-hover:bg-[length:200%_100%] group-hover:animate-[shimmer_2s_ease-in-out_infinite]'}`
                }
              ></div>
              <div className="relative bg-slate-900 rounded-xl border border-slate-700 p-0 flex items-center">
                <input
                  id="url-input"
                  type="text"
                  value={config.url}
                  onChange={(e) => updateConfig('url', e.target.value)}                  placeholder=""
                  className="w-full bg-transparent text-lg px-4 py-3 text-white placeholder-transparent focus:outline-none pr-24 relative z-10"
                  autoFocus
                />                
                {!config.url && (
                  <div className="absolute inset-y-0 left-4 py-3 flex items-center pointer-events-none text-base md:text-lg text-slate-500" aria-hidden="true">
                    <span>Paste a&nbsp;</span>
                    <div className="relative">
                      {/* Sizer: This is invisible but sets the width of the container */}
                      <span className="opacity-0 invisible">{PLACEHOLDER_EXAMPLES[placeholderIndex]}</span>
                      {/* Animated examples */}
                      {PLACEHOLDER_EXAMPLES.map((example, index) => (
                        <span key={example} className={`absolute left-0 top-0 transition-opacity duration-200 ${index === placeholderIndex ? 'opacity-100' : 'opacity-0'}`}>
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
                      className="p-2 text-slate-500 hover:text-slate-300 transition-colors rounded-lg hover:bg-slate-800 cursor-pointer"
                      title="Clear URL"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      onClick={handlePaste}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg transition-all cursor-pointer"
                      title="Paste from Clipboard"
                    >
                      PASTE
                    </button>
                  )}
                </div>
              </div>
            </div>

                {/* Mode Toggles */}
                <div className="grid grid-cols-1 gap-4">
                  <div className={`bg-slate-800/50 border border-slate-700 rounded-xl p-1 flex transition-opacity ${config.listFormats ? 'opacity-40' : ''}`}>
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
                  <label className={`flex items-center space-x-3 cursor-pointer group transition-opacity ${config.listFormats ? 'opacity-40 cursor-not-allowed' : ''}`}>
                     <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.embedMetadata && !config.listFormats ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                        {config.embedMetadata && <span className="text-white text-xs">✓</span>}
                     </div>
                     <input type="checkbox" className="hidden" checked={config.embedMetadata} disabled={config.listFormats} onChange={(e) => updateConfig('embedMetadata', e.target.checked)} />
                     <span className="text-slate-300 select-none">Add Metadata</span>
                  </label>
                  <label className={`flex items-center space-x-3 cursor-pointer group transition-opacity ${config.listFormats ? 'opacity-40 cursor-not-allowed' : ''}`}>
                     <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.embedThumbnail && !config.listFormats ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                        {config.embedThumbnail && <span className="text-white text-xs">✓</span>}
                     </div>
                     <input type="checkbox" className="hidden" checked={config.embedThumbnail} disabled={config.listFormats} onChange={(e) => updateConfig('embedThumbnail', e.target.checked)} />
                     <span className="text-slate-300">Embed Thumbnail</span>
                  </label>
                  <label className="flex items-center space-x-3 cursor-pointer group">
                     <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.stripUrlParams ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                        {config.stripUrlParams && <span className="text-white text-xs">✓</span>}
                     </div>
                     <input type="checkbox" className="hidden" checked={config.stripUrlParams} onChange={(e) => updateConfig('stripUrlParams', e.target.checked)} />
                     <span className="text-slate-300">Strip URL Parameters</span>
                  </label>
                  <label className="flex items-center space-x-3 cursor-pointer group">
                     <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${config.listFormats ? 'bg-blue-600 border-blue-600' : 'border-slate-600 group-hover:border-slate-500'}`}>
                        {config.listFormats && <span className="text-white text-xs">✓</span>}
                     </div>
                     <input type="checkbox" className="hidden" checked={config.listFormats} onChange={(e) => updateConfig('listFormats', e.target.checked)} />
                     <span className="text-slate-300">List All Formats</span>
                  </label>
                </div>

              </div>

              {/* Output Section */}
              <div className="lg:col-span-12">
                <section>
                   <div className="relative group">
                     <TerminalOutput config={config} os={targetOS} winTerminal={winTerminal} />
                     <div className="absolute top-2 right-2 text-slate-500 opacity-50 group-hover:opacity-100 transition-opacity">
                       <div className="relative group/tooltip">
                         <HiQuestionMarkCircle className="w-4 h-4" />
                         <span className="absolute bottom-full right-0 mb-2 w-48 bg-slate-900 text-slate-300 text-xs text-center rounded-md p-2 opacity-0 group-hover/tooltip:opacity-100 transition-opacity pointer-events-none shadow-lg border border-slate-700">Web browsers cannot run terminal commands. Copy and paste this command into your terminal app.</span>
                       </div>
                     </div>
                   </div>
                <RunPanel config={config} />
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