// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LISTENER_PAGE } from '../server/listener-page';

/** Runs the page's own script against stubbed answers, so a mistake in it shows up here and not on a phone. */
let clocks: ReturnType<typeof setInterval>[] = [];
const open = async (status: Record<string, unknown>) => {
  clocks.forEach(clearInterval); // the page opened before this one would go on writing to the same document
  clocks = [];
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
  const page = (run: () => void, ms: number) => {
    const id = setInterval(run, ms);
    clocks.push(id);
    return id;
  };
  new Function('setInterval', script)(page);
  await vi.waitFor(() => expect(document.getElementById('status')!.textContent).not.toBe('Checking...'));
};
const text = (id: string) => document.getElementById(id)!.textContent;

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('listener page link preview', () => {
  it('carries a generic preview and no track data, image or address', () => {
    const head = /<head>([\s\S]*?)<\/head>/.exec(LISTENER_PAGE)![1];
    expect(head).toContain('<meta property="og:title" content="Live Radio">');
    expect(head).toContain('<meta property="og:description"');
    expect(head).not.toMatch(/og:(image|url)/);
    expect(head).not.toMatch(/\/listen\//);
  });
});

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

  it('tints the page from the cover art and goes back to the default for grey or unreadable art', async () => {
    await open({ live: true, name: 'Radio', title: 'Song', art: true, track: 7, listeners: 1 });
    const art = document.getElementById('art') as HTMLImageElement;
    const fake = (rgba: number[]) =>
      vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue({ drawImage: () => undefined, getImageData: () => ({ data: Uint8ClampedArray.from(rgba) }) } as never);
    const fill = (r: number, g: number, b: number) => Array.from({ length: 576 }, () => [r, g, b, 255]).flat();

    fake(fill(0, 0, 255)); // blue: hue 240
    art.dispatchEvent(new Event('load'));
    expect(document.body.style.getPropertyValue('--c1')).toBe('hsl(240,45%,9%)');
    expect(document.body.style.getPropertyValue('--t1')).toContain('hsl(240,');

    fake(fill(128, 128, 128)); // grey: no colour to take
    art.dispatchEvent(new Event('load'));
    expect(document.body.style.getPropertyValue('--c1')).toBe('');

    fake(fill(255, 0, 0));
    art.dispatchEvent(new Event('load'));
    expect(document.body.style.getPropertyValue('--c1')).toBe('hsl(0,45%,9%)');
    art.dispatchEvent(new Event('error')); // art that fails to load puts the default back
    expect(document.body.style.getPropertyValue('--c1')).toBe('');
    vi.restoreAllMocks();
  });

  it('offers keep-screen-on only where the phone supports it, and holds a wake lock while listening', async () => {
    const live = { live: true, name: 'Radio', title: 'Song', track: 1, listeners: 1 };
    await open(live);
    expect((document.getElementById('keep') as HTMLElement).hidden).toBe(true); // jsdom has no wake lock

    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release, addEventListener: () => undefined }));
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { wakeLock: { request } }));
    localStorage.setItem('keepAwake', '1');
    HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
    HTMLMediaElement.prototype.pause = vi.fn();
    HTMLMediaElement.prototype.load = vi.fn();
    await open(live);
    expect((document.getElementById('keep') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('awake') as HTMLInputElement).checked).toBe(true);
    expect(request).not.toHaveBeenCalled(); // not while only looking at the page
    document.getElementById('play')!.click();
    await vi.waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    document.getElementById('play')!.click(); // pause
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
  });
});

describe('listener page, together', () => {
  it('shows who is here and the chat as plain text, restores the nickname, and sends requests', async () => {
    const on: Record<string, (e: { data: string }) => void> = {};
    vi.stubGlobal(
      'EventSource',
      class {
        addEventListener(type: string, f: (e: { data: string }) => void) {
          on[type] = f;
        }
      },
    );
    localStorage.setItem('nickname', 'Ann');
    await open({ live: false, name: '', title: '', listeners: 0 });
    const sent = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).endsWith('.say'))
        .map(([, init]) => JSON.parse(String(init!.body)));
    expect(document.getElementById('party')!.hidden).toBe(true);

    const room = { you: { name: 'Guest 1', named: false }, people: ['Bob'], guests: 2, chat: true, requests: true, mine: [] as unknown[] };
    const tell = (type: string, data: unknown) => on[type]({ data: JSON.stringify(data) });
    tell('room', room);
    tell('room', room);
    expect(text('here')).toBe('Here now: Bob, 2 guests');
    expect(sent()).toEqual([{ k: expect.stringMatching(/^[0-9a-f]{32}$/), type: 'name', text: 'Ann' }]); // once

    tell('chat', [{ id: 1, from: 'Bob', text: '<img src=x>', kind: 'person' }]);
    const first = document.querySelector('#chat li')!;
    expect([first.textContent, document.querySelector('#chat img')]).toEqual(['Bob <img src=x>', null]);
    tell('chat', [
      { id: 1, from: 'Bob', text: '<img src=x>', kind: 'person' },
      { id: 2, from: 'Host', text: 'hi', kind: 'host' },
    ]);
    expect(document.querySelector('#chat li')).toBe(first); // kept, not drawn again
    tell('chat', [{ id: 2, from: 'Host', text: 'hi', kind: 'host' }]);
    expect(document.querySelectorAll('#chat li')).toHaveLength(1);

    const song = document.getElementById('song') as HTMLInputElement;
    song.value = 'A song';
    document.getElementById('ask-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(song.value).toBe(''));
    expect(sent()[1]).toMatchObject({ type: 'request', text: 'A song' });
    tell('room', { ...room, requests: false, mine: [{ id: 3, text: 'A song', state: 'declined' }] });
    expect(text('mine')).toContain('Not this time');
    expect(document.getElementById('ask-form')!.hidden).toBe(true);

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#react button')];
    expect([buttons.length, buttons.some((b) => b.disabled)]).toEqual([6, false]);
    buttons[1].click();
    expect(sent()[2]).toMatchObject({ type: 'react', text: 1 });
    tell('reaction', { e: 2, n: '<b>Ann</b>' });
    tell('reaction', { e: 99, n: '' }); // a number the page does not know is ignored
    const floaters = document.querySelectorAll('#floaters .fl');
    expect(floaters).toHaveLength(1);
    expect([floaters[0].querySelector('small')!.textContent, floaters[0].querySelector('b')]).toEqual(['<b>Ann</b>', null]);
    tell('error', {}); // the line dropped
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });
});

describe('listener page, songs and countdown', () => {
  const songs = { recent: [{ title: 'Old <i>one</i>', artist: 'Ann', ago: 130 }], next: [{ title: 'Coming', artist: '' }] };

  it('lists what was played and what is next', async () => {
    await open({ live: true, name: 'Radio', title: 'Song', track: 1, listeners: 1, ...songs });
    expect(document.querySelector('#played li')!.textContent).toBe('Ann \u2013 Old <i>one</i>2 min ago');
    expect(document.querySelector('#up-next li')!.textContent).toBe('Coming');
    expect(document.getElementById('countdown')!.hidden).toBe(true);
    await open({ live: true, name: 'Radio', title: 'Song', track: 1, listeners: 1, recent: [], next: [] });
    expect([document.getElementById('played')!.hidden, document.getElementById('up-next')!.hidden]).toEqual([true, true]);
  });

  it('counts down to a planned start, and back to plain off air without one', async () => {
    await open({ live: false, name: '', title: '', listeners: 0, startsIn: 3 * 3600 + 65, ...songs, next: [] });
    expect(document.getElementById('countdown')!.hidden).toBe(false);
    expect(text('left')).toBe('3:01:05');
    expect(text('when')).not.toBe('');
    expect(text('title')).toContain('starts by itself');
    expect(document.getElementById('played')!.hidden).toBe(false); // still there after the show
    await open({ live: false, name: '', title: '', listeners: 0, startsIn: 2 * 86400 + 9 });
    expect(text('left')).toBe('2 days 0:00:09');
    await open({ live: false, name: '', title: '', listeners: 0, startsIn: null });
    expect(document.getElementById('countdown')!.hidden).toBe(true);
    expect(text('title')).toContain('The stream is off');
  });
});
