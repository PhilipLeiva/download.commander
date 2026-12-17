import { describe, expect, it } from 'vitest';
import { bookmarkletFor } from '../lib/incoming';
import { latestProgress, needsLoginHint, parseProgress, ytDlpAgeDays } from '../lib/progress';
import { looksLikePlaylist } from '../lib/args';
import { MAX_BATCH_URLS, parseUrlList } from '../lib/urls';

describe('parseProgress', () => {
  it('reads percent, speed and ETA', () => {
    expect(parseProgress('[download]  42.3% of ~ 5.00MiB at 1.20MiB/s ETA 00:03')).toEqual({
      percent: 42.3,
      speed: '1.20MiB/s',
      eta: '00:03',
    });
    expect(parseProgress('[download] 100% of 5.00MiB in 00:04 at 1.2MiB/s')).toMatchObject({ percent: 100 });
  });
  it('ignores other lines and takes the newest from a log', () => {
    expect(parseProgress('[youtube] Extracting URL')).toBeNull();
    expect(parseProgress('[download] 250% of')).toBeNull();
    expect(latestProgress(['[download]  10.0% of 1MiB', 'noise', '[download]  60.0% of 1MiB', 'tail'])?.percent).toBe(60);
    expect(latestProgress([])).toBeNull();
  });
});

describe('ytDlpAgeDays', () => {
  it('counts days since the release date in the version', () => {
    expect(ytDlpAgeDays('2026.12.01', new Date('2026-12-11T12:00:00Z'))).toBe(10);
    expect(ytDlpAgeDays('nightly', new Date())).toBeNull();
    expect(ytDlpAgeDays(null)).toBeNull();
  });
});

describe('looksLikePlaylist', () => {
  const o = { stripUrlParams: true, playlistMode: 'default' as const, playlistItems: '' };
  it('flags playlist pages but not a video that happens to carry a list', () => {
    expect(looksLikePlaylist('https://www.youtube.com/playlist?list=PL1', o)).toBe(true);
    expect(looksLikePlaylist('https://www.youtube.com/watch?v=a&list=PL1', o)).toBe(false);
    expect(looksLikePlaylist('https://www.youtube.com/watch?v=a&list=PL1', { ...o, stripUrlParams: false })).toBe(true); // yt-dlp takes the list
    expect(looksLikePlaylist('https://soundcloud.com/artist/sets/mix', o)).toBe(true);
    expect(looksLikePlaylist('https://example.com/video/1', o)).toBe(false);
  });
  it('respects the playlist options', () => {
    const list = 'https://www.youtube.com/playlist?list=PL1';
    expect(looksLikePlaylist(list, { ...o, playlistMode: 'single' })).toBe(false);
    expect(looksLikePlaylist(list, { ...o, playlistItems: '1-3' })).toBe(false);
    expect(looksLikePlaylist('https://example.com/v', { ...o, playlistMode: 'playlist' })).toBe(true);
    expect(looksLikePlaylist('not a url', o)).toBe(false);
  });
});

describe('parseUrlList', () => {
  it('keeps unique http(s) links, counts the rest, and caps the length', () => {
    const r = parseUrlList('https://a.b/1\nhttps://a.b/1\nftp://x.y\njunk, https://c.d/2');
    expect(r.urls).toEqual(['https://a.b/1', 'https://c.d/2']);
    expect(r.ignored).toBe(3);
    const many = Array.from({ length: MAX_BATCH_URLS + 3 }, (_, i) => `https://a.b/${i}`).join('\n');
    const m = parseUrlList(many);
    expect(m.urls).toHaveLength(MAX_BATCH_URLS);
    expect(m.truncated).toBe(true);
  });
});

describe('listener page', () => {
  it('has a policy that allows exactly its own style and script, and nothing from outside', async () => {
    const { createHash } = await import('node:crypto');
    const { LISTENER_PAGE, LISTENER_PAGE_CSP } = await import('../server/listener-page.ts');
    const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
    const inline = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(LISTENER_PAGE)![1];
    expect(LISTENER_PAGE_CSP).toContain(`script-src ${hash(inline('script'))}`);
    expect(LISTENER_PAGE_CSP).toContain(`style-src ${hash(inline('style'))}`);
    expect(LISTENER_PAGE_CSP).toContain("default-src 'none'");
    const own = LISTENER_PAGE.replace(/<link [^>]*href="\/listen\/icon\.(svg|png)"[^>]*>/g, ''); // its own icon
    expect(own).not.toMatch(/<(script|link|img|iframe)[^>]+(src|href)=/);
  });
});

describe('needsLoginHint', () => {
  it('detects unavailable and login-gated errors', () => {
    expect(needsLoginHint(['[youtube] x: Downloading webpage', 'ERROR: [youtube] x: Video unavailable. This video is not available'])).toBe(
      true,
    );
    expect(needsLoginHint(["ERROR: [youtube] x: Sign in to confirm you're not a bot"])).toBe(true);
  });
  it('ignores other output', () => {
    expect(needsLoginHint(['[download] 50% of 3MiB', 'ERROR: unable to write file'])).toBe(false);
  });
});

describe('bookmarkletFor', () => {
  it('opens the app with the encoded page address', () => {
    const code = bookmarkletFor('http://localhost:8080');
    expect(code).toBe(
      "javascript:(()=>{window.open(\"http://localhost:8080\"+'/#url='+encodeURIComponent(location.href),'_blank','noopener')})()",
    );
  });
});
