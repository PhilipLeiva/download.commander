import { describe, expect, it } from 'vitest';
import { EMPTY_QUEUE, enqueue, nextIndex, previousIndex, moveTrack, removeAt, startQueue, toggleShuffle, type Track } from '../lib/queue';
import { POSITIONS_KEY, resumeAt, savePosition } from '../lib/resume';

const t = (id: string): Track => ({ id, title: id, src: id, video: false });
const ids = (tracks: Track[]) => tracks.map((x) => x.id).join('');
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(t);

describe('play queue', () => {
  it('moves forward and back according to repeat', () => {
    const q = startQueue(EMPTY_QUEUE, [a, b], 1);
    expect(nextIndex(q, 'off')).toBeNull();
    expect(nextIndex(q, 'all')).toBe(0);
    expect(nextIndex(q, 'one', true)).toBe(1);
    expect(nextIndex({ ...q, index: 0 }, 'one')).toBe(1);
    expect(previousIndex(q, 'off')).toBe(0);
    expect(previousIndex({ ...q, index: 0 }, 'off')).toBeNull();
    expect(previousIndex({ ...q, index: 0 }, 'all')).toBe(1);
  });
  it('keeps the current track when removing another one', () => {
    const q = startQueue(EMPTY_QUEUE, [a, b, c], 1);
    expect(removeAt(q, 0)).toMatchObject({ index: 0 });
    expect(removeAt(q, 2)).toMatchObject({ index: 1 });
    expect(removeAt({ ...q, index: 2 }, 2).index).toBe(1);
  });
  it('reorders without changing what is playing', () => {
    const q = startQueue(EMPTY_QUEUE, [a, b, c, d], 1);
    for (const [from, to] of [
      [0, 3],
      [3, 0],
      [1, 2],
      [2, 1],
      [3, 1],
    ]) {
      const moved = moveTrack(q, from, to);
      expect(moved.tracks[moved.index]).toBe(b);
    }
    expect(ids(moveTrack(q, 0, 2).tracks)).toBe('bcad');
    expect(moveTrack(q, 0, -1)).toBe(q);
    expect(moveTrack(q, 3, 4)).toBe(q);
  });
  it('shuffles only what is coming and restores the order afterwards', () => {
    const q = toggleShuffle(startQueue(EMPTY_QUEUE, [a, b, c], 1), () => 0);
    expect(ids(q.tracks).slice(0, 2)).toBe('ab');
    const grown = enqueue(q, d);
    const back = toggleShuffle(grown);
    expect(ids(back.tracks)).toBe('abcd');
    expect(back.tracks[back.index]).toBe(b);
    const again = startQueue(grown, [a, b, c], 2, () => 0);
    expect(again.tracks[0]).toBe(c);
    expect(ids(removeAt(again, 1).unshuffled!)).toHaveLength(2);
  });
});

describe('resume positions', () => {
  it('remembers long files only, and forgets them near the end', () => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
    savePosition('song', 100, 200);
    expect(resumeAt('song')).toBe(0);
    savePosition('talk', 700.6, 3600);
    expect(resumeAt('talk')).toBe(700);
    savePosition('talk', 3599, 3600);
    expect(resumeAt('talk')).toBe(0);
    store.set(POSITIONS_KEY, 'not json');
    expect(resumeAt('talk')).toBe(0);
  });
});
