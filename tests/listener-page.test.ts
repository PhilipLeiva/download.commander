// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LISTENER_PAGE } from '../server/listener-page';

/** Runs the page's own script against stubbed answers, so a mistake in it shows up here and not on a phone. */
const open = async (status: Record<string, unknown>) => {
  document.documentElement.innerHTML = LISTENER_PAGE.replace(/<script>[\s\S]*<\/script>/, '').replace(
    /^<!doctype html>\s*<html[^>]*>/i,
    '',
  );
  const script = /<script>([\s\S]*)<\/script>/.exec(LISTENER_PAGE)![1];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('.lyrics') ? new Response('la la\nla') : new Response(JSON.stringify(status), { status: 200 }),
    ),
  );
  new Function(script)();
  await vi.waitFor(() => expect(document.getElementById('status')!.textContent).not.toBe('Checking...'));
};
const text = (id: string) => document.getElementById(id)!.textContent;

afterEach(() => vi.unstubAllGlobals());

describe('listener page script', () => {
  it('shows artist, album, date, time and a lyrics button that opens the lyrics', async () => {
    await open({
      live: true,
      name: 'Radio',
      title: 'Song',
      artist: 'Ann',
      album: 'LP',
      date: '2020-05-01',
      lyrics: true,
      elapsed: 5,
      length: 100,
      listeners: 2,
    });
    expect(text('status')).toBe('2 listening');
    expect(text('title')).toBe('Song');
    expect(text('meta')).toMatch(/^Ann · LP · .*2020/);
    expect(document.getElementById('time')!.hidden).toBe(false);
    const button = document.getElementById('lyrics-btn') as HTMLButtonElement;
    expect(button.hidden).toBe(false);
    button.click();
    await vi.waitFor(() => expect(text('lyrics')).toBe('la la\nla'));
    button.click();
    expect(document.getElementById('lyrics')!.hidden).toBe(true);
  });

  it('hides the lyrics button when there are none and shows the off-air state', async () => {
    await open({ live: true, name: 'Radio', title: 'Song', artist: '', album: '', date: '', lyrics: false, listeners: 1 });
    expect((document.getElementById('lyrics-btn') as HTMLButtonElement).hidden).toBe(true);
    expect(text('meta')).toBe('');
    await open({ live: false, name: '', title: '', listeners: 0 });
    expect(text('status')).toBe('Off air');
  });
});
