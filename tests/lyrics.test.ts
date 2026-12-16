import { describe, expect, it } from 'vitest';
import { activeLine, chooseWords, isTimed, parseCaptions, parseLrc, toPlainText } from '../lib/lyrics';

describe('lyrics files', () => {
  it('parses .lrc lines, repeated stamps, word stamps, id tags and the offset', () => {
    const lines = parseLrc('[ti:Song]\n[offset:+500]\n[00:12.30]<00:12.30>Hello <00:13.00>there\n[00:01.00][00:20.00]Chorus\n\n');
    expect(lines).toEqual([
      { time: 0.5, text: 'Chorus' },
      { time: 11.8, text: 'Hello there' },
      { time: 19.5, text: 'Chorus' },
    ]);
    expect(isTimed(lines)).toBe(true);
  });
  it('keeps an .lrc without stamps as plain lines', () => {
    const lines = parseLrc('\uFEFFOne\r\nTwo');
    expect(lines).toEqual([
      { time: null, text: 'One' },
      { time: null, text: 'Two' },
    ]);
    expect(isTimed(lines)).toBe(false);
  });
  it('parses SRT and WebVTT cues, strips markup and merges repeats', () => {
    const srt = '1\n00:00:01,000 --> 00:00:03,000\n<i>Hi</i>\nthere\n\n2\n00:01:02,500 --> 00:01:04,000\nBye\n';
    expect(parseCaptions(srt)).toEqual([
      { time: 1, text: 'Hi there' },
      { time: 62.5, text: 'Bye' },
    ]);
    const vtt = 'WEBVTT\n\nNOTE x\n\n00:02.000 --> 00:04.000 align:start\nSame\n\n00:04.000 --> 00:05.000\nSame\n';
    expect(parseCaptions(vtt)).toEqual([{ time: 2, text: 'Same' }]);
  });
  it('finds the line being sung and prefers a timed file to the tag', () => {
    const lines = parseLrc('[00:05.00]a\n[00:10.00]b');
    expect([0, 5, 9.9, 10, 99].map((t) => activeLine(lines, t))).toEqual([-1, 0, 0, 1, 1]);
    expect(chooseWords('tag text', lines)?.fromSidecar).toBe(true);
    expect(chooseWords('tag text', [])).toEqual({ timed: null, text: 'tag text', fromSidecar: false });
    expect(chooseWords(undefined, parseLrc('plain'))).toMatchObject({ timed: null, text: 'plain', fromSidecar: true });
    expect(chooseWords(undefined, [])).toBeNull();
    expect(toPlainText(lines)).toBe('a\nb');
  });
});
