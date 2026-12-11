import React, { useState } from 'react';
import { HiSparkles } from 'react-icons/hi2';
import { GEMINI_MODEL, type OS, type WindowsTerminal } from '../../constants';
import { buildFfmpegTokens, type TokenKind } from '../../lib/commands';
import { fetchMetadataSuggestions, summariseInfo } from '../../lib/gemini';
import { cleanUrl } from '../../lib/args';
import BatchMetadata from '../BatchMetadata';
import { ShellQuoteError, getShellKind, quoteArg } from '../../lib/shell';
import type { AppConfig, MetadataFields } from '../../types';

const TOKEN_COLORS: Record<TokenKind, string> = { program: 'text-yellow-400', flag: 'text-blue-400', value: 'text-green-400' };

interface MetadataViewProps {
  config: AppConfig;
  updateConfig: <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => void;
  os: OS;
  terminal: WindowsTerminal;
  metadata: MetadataFields;
  setMetadata: React.Dispatch<React.SetStateAction<MetadataFields>>;
  inputFilename: string;
  setInputFilename: (name: string) => void;
}

const MetadataView: React.FC<MetadataViewProps> = ({
  config,
  updateConfig,
  os,
  terminal,
  metadata,
  setMetadata,
  inputFilename,
  setInputFilename,
}) => {
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState('');

  const infoCommand = (() => {
    if (!config.url.trim()) return 'yt-dlp --skip-download --dump-single-json --no-playlist <URL>';
    try {
      return `yt-dlp --skip-download --dump-single-json --no-playlist ${quoteArg(cleanUrl(config.url, true), getShellKind(os, terminal))}`;
    } catch (e) {
      if (e instanceof ShellQuoteError) return 'yt-dlp --skip-download --dump-single-json --no-playlist <URL>';
      throw e;
    }
  })();

  const ffmpegResult = buildFfmpegTokens(inputFilename, metadata as unknown as Record<string, string>, getShellKind(os, terminal));

  const analyze = async () => {
    setError(null);
    if (!config.apiKey) return setError('Enter a Gemini API key first.');
    if (!config.url) return setError('Enter a URL in the main tab first.');
    setIsFetching(true);
    try {
      const suggestions = await fetchMetadataSuggestions(config.apiKey, config.url, GEMINI_MODEL, summariseInfo(info));
      setMetadata((prev) => ({ ...prev, ...suggestions }));
    } catch (e) {
      setError(`Failed to fetch metadata: ${e instanceof Error ? e.message : 'Unknown error'}`);
    } finally {
      setIsFetching(false);
    }
  };

  return (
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
              aria-label="Gemini API key"
              placeholder="Gemini API Key"
              value={config.apiKey}
              onChange={(e) => updateConfig('apiKey', e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded px-3 py-1 text-xs text-slate-300 w-40 focus:w-64 transition-all focus:border-purple-500 focus:outline-none"
            />
            <button
              onClick={analyze}
              disabled={isFetching || !config.url}
              className="px-4 py-1 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isFetching ? 'Analyzing...' : 'Analyze URL'}
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mb-4 text-sm text-red-400">
            {error}
          </p>
        )}

        <div className="mb-6">
          <label htmlFor="source-info" className="block text-xs uppercase text-slate-400 font-bold tracking-wider mb-1">
            What the site says (optional, makes the guess much better)
          </label>
          <textarea
            id="source-info"
            value={info}
            onChange={(e) => setInfo(e.target.value)}
            rows={3}
            placeholder="Paste the output of the command below, or just the title and channel"
            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-300 focus:border-purple-500 focus:outline-none"
          />
          <p className="mt-1 text-xs text-slate-400">
            Without this the model only sees the link and cannot know the title. Get it by running:{' '}
            <code className="font-mono text-slate-300 break-all">{infoCommand}</code>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {Object.keys(metadata).map((key) => (
            <div key={key} className={key === 'description' ? 'md:col-span-2' : ''}>
              <label htmlFor={`meta-${key}`} className="block text-xs uppercase text-slate-400 font-bold tracking-wider mb-1">
                {key.replace(/_/g, ' ')}
              </label>
              {key === 'description' ? (
                <textarea
                  id={`meta-${key}`}
                  value={metadata[key as keyof MetadataFields]}
                  onChange={(e) => setMetadata((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-slate-200 focus:border-purple-500 focus:outline-none h-24 resize-none"
                />
              ) : (
                <input
                  id={`meta-${key}`}
                  type="text"
                  value={metadata[key as keyof MetadataFields]}
                  onChange={(e) => setMetadata((prev) => ({ ...prev, [key]: e.target.value }))}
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
              <label htmlFor="ffmpeg-input" className="block text-xs text-slate-400 mb-1">
                Input Filename (Downloaded File)
              </label>
              <input
                id="ffmpeg-input"
                type="text"
                value={inputFilename}
                onChange={(e) => setInputFilename(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm font-mono text-slate-300 focus:border-purple-500 focus:outline-none"
              />
            </div>
            <div className="relative group">
              <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-500 to-blue-500 rounded-xl opacity-20 group-hover:opacity-40 transition duration-500 blur"></div>
              <div className="relative bg-slate-950 rounded-xl border border-slate-800 p-4 font-mono text-sm text-slate-300 break-all whitespace-pre-wrap">
                {'error' in ffmpegResult ? (
                  <span className="text-red-400">{ffmpegResult.error}</span>
                ) : (
                  ffmpegResult.tokens.map((t, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && ' '}
                      <span className={TOKEN_COLORS[t.kind]}>{t.text}</span>
                    </React.Fragment>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <BatchMetadata config={config} setMetadata={setMetadata} />
    </div>
  );
};

export default MetadataView;
