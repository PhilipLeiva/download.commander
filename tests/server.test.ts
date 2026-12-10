import { describe, expect, it } from 'vitest';
import { argValues, buildYtDlpArgs } from '../lib/args';
import { isSafeTemplate, parseRunRequest, ValidationError } from '../server/validate';

describe('parseRunRequest', () => {
  it('accepts a minimal valid request', () => {
    const o = parseRunRequest({ url: 'https://example.com/v?x=1', isAudioOnly: true });
    expect(o.url).toBe('https://example.com/v?x=1');
    expect(o.isAudioOnly).toBe(true);
    expect(o.outputTemplate).toBe('%(title)s.%(ext)s');
  });
  it('rejects non-http URLs and junk', () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'not a url', 5, undefined]) {
      expect(() => parseRunRequest({ url })).toThrow(ValidationError);
    }
    expect(() => parseRunRequest(null)).toThrow(ValidationError);
  });
  it('rejects non-boolean flags', () => {
    expect(() => parseRunRequest({ url: 'https://a.b', isAudioOnly: 'yes' })).toThrow(ValidationError);
  });
  it('ignores fields it does not know (no way to pass raw yt-dlp options)', () => {
    const o = parseRunRequest({ url: 'https://a.b', exec: 'calc', binaryPath: '/bin/sh' }) as unknown as Record<string, unknown>;
    expect(o.exec).toBeUndefined();
    expect(o.binaryPath).toBeUndefined();
  });
});

describe('isSafeTemplate', () => {
  it('allows relative templates', () => {
    expect(isSafeTemplate('%(uploader)s/%(title)s.%(ext)s')).toBe(true);
  });
  it('blocks traversal and absolute paths', () => {
    for (const t of ['../x', 'a/../../x', '/etc/x', '\\x', 'C:\\x', 'a\nb', '']) expect(isSafeTemplate(t)).toBe(false);
  });
});

describe('buildYtDlpArgs', () => {
  it('produces an argv with the URL last after --', () => {
    const args = argValues(
      buildYtDlpArgs({
        url: 'https://a.b/v?x=1&utm_source=z',
        isAudioOnly: true,
        embedMetadata: true,
        embedThumbnail: false,
        stripUrlParams: true,
        listFormats: false,
        outputTemplate: '%(title)s.%(ext)s',
        useQuickJS: false,
        enableRemoteSolvers: false,
        outputPath: '/downloads',
        separator: '/',
      }),
    );
    expect(args).toEqual([
      '-x',
      '--audio-format',
      'mp3',
      '--embed-metadata',
      '--output',
      '/downloads/%(title)s.%(ext)s',
      '--',
      'https://a.b/v?x=1',
    ]);
  });
});
