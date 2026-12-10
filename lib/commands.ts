import { BROWSERS, type OS, type WindowsTerminal } from '../constants';
import type { CommandConfig } from '../types';
import { ShellQuoteError, getShellKind, quoteArg, quoteProgram, type ShellKind } from './shell';

export const WAITING_MESSAGE = '# Waiting for URL input...';

/** Keep only the first query parameter group before '&' (see backlog #14 for a better approach). */
const cleanUrl = (url: string, strip: boolean) => (strip ? url.trim().split('&')[0] : url.trim());

export const buildYtDlpCommand = (config: CommandConfig, os: OS, winTerminal: WindowsTerminal): string => {
  if (!config.url.trim()) return WAITING_MESSAGE;
  const shell = getShellKind(os, winTerminal);
  try {
    const parts: string[] = [quoteProgram(config.binaryPath.trim() || 'yt-dlp', shell)];

    if (config.cookiesBrowser && config.cookiesBrowser !== 'none') {
      // Whitelist: the value comes from localStorage and must not reach the shell unchecked.
      if (!BROWSERS.some((b) => b.value === config.cookiesBrowser)) {
        throw new ShellQuoteError('Unknown browser selected for cookies.');
      }
      parts.push('--cookies-from-browser', config.cookiesBrowser);
    }
    if (config.useQuickJS) parts.push('--js-runtimes', 'quickjs');
    if (config.enableRemoteSolvers) parts.push('--remote-components', 'ejs:github');

    if (config.listFormats) {
      parts.push('--list-formats');
    } else {
      if (config.isAudioOnly) parts.push('-x', '--audio-format', 'mp3');
      if (config.embedMetadata) parts.push('--embed-metadata');
      if (config.embedThumbnail) parts.push('--embed-thumbnail');
      if (config.ffmpegPath) parts.push('--ffmpeg-location', quoteArg(config.ffmpegPath, shell));
      if (config.outputTemplate) {
        const separator = os === 'windows' ? '\\' : '/';
        const base = (config.outputPath || '.').replace(/[/\\]$/, '');
        parts.push('--output', quoteArg(`${base}${separator}${config.outputTemplate}`, shell));
      }
    }

    // A URL is always last; "--" stops a URL starting with "-" from being read as an option.
    parts.push('--', quoteArg(cleanUrl(config.url, config.stripUrlParams), shell));
    return parts.join(' ');
  } catch (e) {
    if (e instanceof ShellQuoteError) return `# Cannot generate a safe command: ${e.message}`;
    throw e;
  }
};

export const isPlaceholder = (command: string) => command.startsWith('#');

export const buildFfmpegCommand = (
  inputFilename: string,
  metadata: Record<string, string>,
  shell: ShellKind,
): string => {
  try {
    const parts: string[] = ['ffmpeg', '-i', quoteArg(inputFilename, shell)];
    for (const [key, value] of Object.entries(metadata)) {
      if (!value) continue;
      if (!/^[a-z_]+$/.test(key)) continue; // keys are fixed field names
      parts.push('-metadata', quoteArg(`${key}=${value}`, shell));
    }
    parts.push('-c', 'copy', quoteArg(`tagged_${inputFilename}`, shell));
    return parts.join(' ');
  } catch (e) {
    if (e instanceof ShellQuoteError) return `# Cannot generate a safe command: ${e.message}`;
    throw e;
  }
};
