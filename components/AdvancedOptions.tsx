import React from 'react';
import { isValidPlaylistItems, isValidProxy, isValidRateLimit, isValidSubtitleLangs } from '../lib/args';
import {
  PLAYLIST_MODES,
  VIDEO_CONTAINERS,
  VIDEO_QUALITIES,
  type AppConfig,
  type PlaylistMode,
  type VideoContainer,
  type VideoQuality,
} from '../types';
import Checkbox from './Checkbox';

interface Props {
  config: AppConfig;
  updateConfig: <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => void;
}

const field =
  'w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none aria-[invalid=true]:border-red-500';
const label = 'block text-xs font-semibold text-slate-300 mb-1';

const QUALITY_LABEL: Record<VideoQuality, string> = {
  best: 'Best available',
  '2160': 'Up to 4K (2160p)',
  '1440': 'Up to 1440p',
  '1080': 'Up to 1080p',
  '720': 'Up to 720p',
  '480': 'Up to 480p',
};
const CONTAINER_LABEL: Record<VideoContainer, string> = { auto: 'Automatic', mp4: 'MP4', mkv: 'MKV', webm: 'WebM' };
const PLAYLIST_LABEL: Record<PlaylistMode, string> = {
  default: 'Let yt-dlp decide',
  single: 'Only this video',
  playlist: 'Whole playlist',
};

const Text: React.FC<{
  id: string;
  title: string;
  value: string;
  onChange: (v: string) => void;
  valid: boolean;
  placeholder: string;
  hint: string;
  disabled?: boolean;
}> = ({ id, title, value, onChange, valid, placeholder, hint, disabled }) => (
  <div>
    <label htmlFor={id} className={label}>
      {title}
    </label>
    <input
      id={id}
      type="text"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-invalid={!valid}
      aria-describedby={`${id}-hint`}
      className={`${field} disabled:opacity-40`}
    />
    <p id={`${id}-hint`} className={`mt-1 text-xs ${valid ? 'text-slate-400' : 'text-red-400'}`}>
      {valid ? hint : `Not valid, so it is left out of the command. ${hint}`}
    </p>
  </div>
);

const AdvancedOptions: React.FC<Props> = ({ config, updateConfig }) => {
  const audio = config.isAudioOnly;
  const off = config.listFormats;
  return (
    <details className="bg-slate-800/50 border border-slate-700 rounded-xl text-left">
      <summary className="px-4 py-3 cursor-pointer text-sm font-semibold text-slate-200 select-none">More options</summary>
      <div className="px-4 pb-4 pt-1 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="video-quality" className={label}>
              Video quality
            </label>
            <select
              id="video-quality"
              value={config.videoQuality}
              disabled={audio || off}
              onChange={(e) => updateConfig('videoQuality', e.target.value as VideoQuality)}
              className={`${field} disabled:opacity-40`}
            >
              {VIDEO_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {QUALITY_LABEL[q]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="video-container" className={label}>
              Video container
            </label>
            <select
              id="video-container"
              value={config.videoContainer}
              disabled={audio || off}
              onChange={(e) => updateConfig('videoContainer', e.target.value as VideoContainer)}
              className={`${field} disabled:opacity-40`}
            >
              {VIDEO_CONTAINERS.map((c) => (
                <option key={c} value={c}>
                  {CONTAINER_LABEL[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="playlist-mode" className={label}>
              If the link is in a playlist
            </label>
            <select
              id="playlist-mode"
              value={config.playlistMode}
              disabled={off}
              onChange={(e) => updateConfig('playlistMode', e.target.value as PlaylistMode)}
              className={`${field} disabled:opacity-40`}
            >
              {PLAYLIST_MODES.map((m) => (
                <option key={m} value={m}>
                  {PLAYLIST_LABEL[m]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {audio && <p className="text-xs text-slate-400">Quality and container apply to Video mode. Audio is always MP3.</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Text
            id="playlist-items"
            title="Playlist items"
            value={config.playlistItems}
            onChange={(v) => updateConfig('playlistItems', v)}
            valid={isValidPlaylistItems(config.playlistItems)}
            placeholder="1-3,7"
            hint="Only these positions, e.g. 1-3,7. Empty means all."
            disabled={off}
          />
          <Text
            id="rate-limit"
            title="Speed limit"
            value={config.rateLimit}
            onChange={(v) => updateConfig('rateLimit', v)}
            valid={isValidRateLimit(config.rateLimit)}
            placeholder="2M"
            hint="Per second, e.g. 500K or 2M. Empty means unlimited."
            disabled={off}
          />
          <Text
            id="proxy"
            title="Proxy"
            value={config.proxy}
            onChange={(v) => updateConfig('proxy', v)}
            valid={isValidProxy(config.proxy)}
            placeholder="socks5://127.0.0.1:9050"
            hint="http, https, socks4 or socks5 URL. Empty means none."
            disabled={off}
          />
          <Text
            id="subtitle-langs"
            title="Subtitle languages"
            value={config.subtitleLangs}
            onChange={(v) => updateConfig('subtitleLangs', v)}
            valid={config.subtitleLangs === '' || isValidSubtitleLangs(config.subtitleLangs)}
            placeholder="en,de"
            hint="Language codes, comma separated."
            disabled={off || audio || !config.subtitles}
          />
        </div>

        <div className="flex flex-wrap gap-4 select-none">
          <Checkbox
            checked={config.subtitles}
            onChange={(v) => updateConfig('subtitles', v)}
            label="Download subtitles"
            disabled={off || audio}
          />
          <Checkbox
            checked={config.embedSubtitles}
            onChange={(v) => updateConfig('embedSubtitles', v)}
            label="Embed subtitles"
            disabled={off || audio || !config.subtitles}
          />
          <Checkbox
            checked={config.sponsorBlock}
            onChange={(v) => updateConfig('sponsorBlock', v)}
            label="Remove sponsor segments"
            disabled={off}
          />
          <Checkbox
            checked={config.useArchive}
            onChange={(v) => updateConfig('useArchive', v)}
            label="Skip already downloaded (archive.txt)"
            disabled={off}
          />
        </div>
      </div>
    </details>
  );
};

export default AdvancedOptions;
