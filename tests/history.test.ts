import { describe, expect, it } from 'vitest';
import {
  HISTORY_LIMIT,
  PINNED_LIMIT,
  addEntry,
  applyOp,
  cleanSnapshot,
  formatDuration,
  parseHistory,
  parseOp,
  type HistoryEntry,
} from '../lib/history';
import { summariseLink } from '../server/linkinfo';

const e = (url: string, command = 'c', extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ at: 1, url, command, via: 'run', ...extra });

describe('saved history', () => {
  it('keeps a pin and what is known about a link when it is used again', () => {
    let list = addEntry([], e('a', 'c1', { info: { title: 'Song' } }));
    list = applyOp(list, { op: 'pin', url: 'a', command: 'c1', pinned: true });
    list = addEntry(list, e('b'));
    list = addEntry(list, e('a', 'c1'));
    expect(list.map((x) => x.url)).toEqual(['a', 'b']);
    expect(list[0]).toMatchObject({ pinned: true, info: { title: 'Song' } });
    // another command on the same link still knows its title
    expect(addEntry(list, e('a', 'c2'))[0].info).toEqual({ title: 'Song' });
  });

  it('caps the recent ones but never drops a pinned one for them', () => {
    let list = addEntry([], e('keep'));
    list = applyOp(list, { op: 'pin', url: 'keep', command: 'c', pinned: true });
    for (let i = 0; i < 60; i++) list = addEntry(list, e(`u${i}`));
    expect(list.filter((x) => !x.pinned)).toHaveLength(HISTORY_LIMIT);
    expect(list.some((x) => x.url === 'keep' && x.pinned)).toBe(true);
    let many: HistoryEntry[] = [];
    for (let i = 0; i < PINNED_LIMIT + 10; i++) many = addEntry(many, e(`p${i}`, 'c', { pinned: true }));
    expect(many).toHaveLength(PINNED_LIMIT);
  });

  it('applies each change: info for every use of a link, unpin, remove, clear', () => {
    let list = [e('a', 'c1'), e('a', 'c2', { pinned: true }), e('b')];
    list = applyOp(list, { op: 'info', url: 'a', info: { title: 'T', duration: 90 } });
    expect(list.map((x) => x.info?.title)).toEqual(['T', 'T', undefined]);
    list = applyOp(list, { op: 'pin', url: 'a', command: 'c2', pinned: false });
    expect(list[1].pinned).toBeUndefined();
    list = applyOp(list, { op: 'remove', url: 'a', command: 'c1' });
    expect(list.map((x) => x.command)).toEqual(['c2', 'c']);
    expect(applyOp(list, { op: 'clear' })).toEqual([]);
  });

  it('reads only what it understands from stored or sent data', () => {
    expect(parseHistory('{bad')).toEqual([]);
    expect(parseHistory(JSON.stringify([{ at: 1 }, e('ok'), e('x', 'c', { via: 'nope' as never })]))).toEqual([e('ok')]);
    const odd = parseHistory([
      { ...e('a'), pinned: 'yes', info: { title: '   ' }, options: { isAudioOnly: 'x', videoQuality: '720', proxy: 'http://secret' } },
    ]);
    expect(odd).toEqual([{ ...e('a'), options: { videoQuality: '720' } }]);
    expect(parseOp({ op: 'add', entry: e('a') })).toEqual({ op: 'add', entry: e('a') });
    expect(parseOp({ op: 'pin', url: 'a' })).toBeUndefined();
    expect(parseOp({ op: 'info', url: 'a', info: { title: '' } })).toBeUndefined();
    expect(parseOp({ op: 'drop' })).toBeUndefined();
    expect(parseOp(null)).toBeUndefined();
  });

  it('snapshots only option values of the right kind, never paths or secrets', () => {
    expect(
      cleanSnapshot({
        isAudioOnly: false,
        videoQuality: '1080',
        videoContainer: 'webm',
        playlistMode: 'single',
        playlistItems: '1-3',
        subtitleLangs: 'en,de',
        proxy: 'http://u:p@h',
        outputPath: '/home/me',
        cookiesBrowser: 'chrome',
        videoQualityX: 1,
      }),
    ).toEqual({
      isAudioOnly: false,
      videoQuality: '1080',
      videoContainer: 'webm',
      playlistMode: 'single',
      playlistItems: '1-3',
      subtitleLangs: 'en,de',
    });
    expect(cleanSnapshot({ videoQuality: '999' })).toBeUndefined();
    expect(cleanSnapshot('x')).toBeUndefined();
  });

  it('formats lengths and summarises what yt-dlp reports', () => {
    expect([formatDuration(9), formatDuration(75), formatDuration(3725)]).toEqual(['0:09', '1:15', '1:02:05']);
    expect(summariseLink({ title: ' Song ', channel: 'Band', duration: 200.6, formats: [1, 2, 3] })).toEqual({
      title: 'Song',
      uploader: 'Band',
      duration: 201,
    });
    expect(summariseLink({ _type: 'playlist', title: 'Mix', entries: [{}, {}] })).toEqual({ title: 'Mix', count: 2 });
    expect(summariseLink({ _type: 'playlist', title: 'Big', playlist_count: 500, entries: [{}] })).toEqual({ title: 'Big', count: 500 });
    expect([summariseLink({}), summariseLink(null), summariseLink({ title: 5 })]).toEqual([undefined, undefined, undefined]);
  });
});
