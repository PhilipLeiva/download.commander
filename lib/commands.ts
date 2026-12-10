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

export type TokenKind = 'program' | 'flag' | 'value';
export interface Token {
  text: string;
  kind: TokenKind;
}

/** ffmpeg command as typed tokens so the UI can colour them; null if the input cannot be quoted safely. */
export const buildFfmpegTokens = (
  inputFilename: string,
  metadata: Record<string, string>,
  shell: ShellKind,
): { tokens: Token[] } | { error: string } => {
  try {
    const tokens: Token[] = [
      { text: 'ffmpeg', kind: 'program' },
      { text: '-i', kind: 'flag' },
      { text: quoteArg(inputFilename, shell), kind: 'value' },
    ];
    for (const [key, value] of Object.entries(metadata)) {
      if (!value) continue;
      if (!/^[a-z_]+$/.test(key)) continue; // keys are fixed field names
      tokens.push({ text: '-metadata', kind: 'flag' }, { text: quoteArg(`${key}=${value}`, shell), kind: 'value' });
    }
    tokens.push(
      { text: '-c', kind: 'flag' },
      { text: 'copy', kind: 'flag' },
      { text: quoteArg(`tagged_${inputFilename}`, shell), kind: 'value' },
    );
    return { tokens };
  } catch (e) {
    if (e instanceof ShellQuoteError) return { error: `# Cannot generate a safe command: ${e.message}` };
    throw e;
  }
};

/** Plain-text form, used for copying and tests. */
export const buildFfmpegCommand = (
  inputFilename: string,
  metadata: Record<string, string>,
  shell: ShellKind,
): string => {
  const result = buildFfmpegTokens(inputFilename, metadata, shell);
  return 'error' in result ? result.error : result.tokens.map((t) => t.text).join(' ');
};
