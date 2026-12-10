import { describe, expect, it } from 'vitest';
import { quoteArg, quoteProgram, ShellQuoteError, getShellKind } from '../lib/shell';
import { buildFfmpegCommand, buildYtDlpCommand } from '../lib/commands';
import type { CommandConfig } from '../types';

const base: CommandConfig = {
  url: 'https://www.youtube.com/watch?v=abc&list=x',
  isAudioOnly: true,
  embedMetadata: true,
  embedThumbnail: true,
  stripUrlParams: true,
  hasConfirmedInstall: true,
  listFormats: false,
  binaryPath: 'yt-dlp',
  ffmpegPath: '/usr/bin/ffmpeg',
  outputPath: '/home/u/Music',
  outputTemplate: '%(title)s.%(ext)s',
  cookiesBrowser: 'none',
  useQuickJS: false,
  enableRemoteSolvers: false,
};

describe('quoteArg', () => {
  it('posix: neutralises quotes, substitutions and backticks', () => {
    expect(quoteArg(`a'b`, 'posix')).toBe(`'a'\\''b'`);
    expect(quoteArg('$(calc) `id` ; rm -rf /', 'posix')).toBe(`'$(calc) \`id\` ; rm -rf /'`);
  });
  it('powershell: doubles single quotes incl. curly ones', () => {
    expect(quoteArg(`a'b`, 'powershell')).toBe(`'a''b'`);
    expect(quoteArg('a\u2019b', 'powershell')).toBe(`'a\u2019\u2019b'`);
    expect(quoteArg('$(calc)', 'powershell')).toBe(`'$(calc)'`);
  });
  it('cmd: rejects double quotes, allows % for yt-dlp templates', () => {
    expect(() => quoteArg('a" & calc & "b', 'cmd')).toThrow(ShellQuoteError);
    expect(quoteArg('%(title)s.%(ext)s', 'cmd')).toBe('"%(title)s.%(ext)s"');
  });
  it('rejects line breaks in every shell', () => {
    for (const s of ['posix', 'cmd', 'powershell'] as const) {
      expect(() => quoteArg('a\nb', s)).toThrow(ShellQuoteError);
    }
  });
});

describe('quoteProgram', () => {
  it('leaves simple names bare and quotes the rest', () => {
    expect(quoteProgram('yt-dlp', 'posix')).toBe('yt-dlp');
    expect(quoteProgram('/opt/my tools/yt-dlp', 'posix')).toBe(`'/opt/my tools/yt-dlp'`);
    expect(quoteProgram('C:\\my tools\\yt-dlp.exe', 'powershell')).toBe(`& 'C:\\my tools\\yt-dlp.exe'`);
    expect(quoteProgram('yt-dlp; calc', 'posix')).toBe(`'yt-dlp; calc'`);
  });
});

describe('getShellKind', () => {
  it('maps OS and terminal to shell syntax', () => {
    expect(getShellKind('mac', 'native')).toBe('posix');
    expect(getShellKind('windows', 'native')).toBe('cmd');
    expect(getShellKind('windows', 'powershell')).toBe('powershell');
    expect(getShellKind('windows', 'gitbash')).toBe('posix');
  });
});

describe('buildYtDlpCommand', () => {
  it('shows a placeholder without a URL', () => {
    expect(buildYtDlpCommand({ ...base, url: '' }, 'mac', 'native')).toMatch(/^#/);
  });
  it('builds a quoted posix command ending with the URL', () => {
    expect(buildYtDlpCommand(base, 'mac', 'native')).toBe(
      `yt-dlp -x --audio-format mp3 --embed-metadata --embed-thumbnail --ffmpeg-location '/usr/bin/ffmpeg' --output '/home/u/Music/%(title)s.%(ext)s' -- 'https://www.youtube.com/watch?v=abc'`,
    );
  });
  it('does not crash when path settings are missing', () => {
    const cfg = { ...base, binaryPath: undefined, ffmpegPath: undefined, outputPath: undefined } as unknown as CommandConfig;
    expect(buildYtDlpCommand(cfg, 'mac', 'native')).toBe(
      `yt-dlp -x --audio-format mp3 --embed-metadata --embed-thumbnail --output './%(title)s.%(ext)s' -- 'https://www.youtube.com/watch?v=abc'`,
    );
  });
  it('does not let a malicious URL escape quoting', () => {
    const cmd = buildYtDlpCommand({ ...base, url: `x'; calc; echo '` }, 'mac', 'native');
    expect(cmd).toContain(`-- 'x'\\''; calc; echo '\\'''`);
  });
  it('refuses unsafe values on cmd.exe', () => {
    const cmd = buildYtDlpCommand({ ...base, url: 'x" & calc & "' }, 'windows', 'native');
    expect(cmd).toMatch(/^# Cannot generate a safe command/);
  });
  it('rejects an unknown cookies browser value', () => {
    const cmd = buildYtDlpCommand({ ...base, cookiesBrowser: 'chrome; calc' }, 'mac', 'native');
    expect(cmd).toMatch(/^# Cannot generate/);
  });
});

describe('buildFfmpegCommand', () => {
  it('quotes metadata values', () => {
    expect(buildFfmpegCommand('in.mp3', { title: `It's "x" $(id)`, artist: '' }, 'posix')).toBe(
      `ffmpeg -i 'in.mp3' -metadata 'title=It'\\''s "x" $(id)' -c copy 'tagged_in.mp3'`,
    );
  });
});
