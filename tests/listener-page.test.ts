// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ICON_PNG, ICON_SVG } from '../server/icon';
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

describe('listener page touch behaviour', () => {
  it('turns off double-tap zoom everywhere but keeps pinch zoom', () => {
    const style = /<style>([\s\S]*?)<\/style>/.exec(LISTENER_PAGE)![1];
    expect(style).toMatch(/\*\{[^}]*touch-action:manipulation/);
    expect(LISTENER_PAGE).not.toMatch(/user-scalable|maximum-scale/);
  });
});

describe('listener page link preview', () => {
  it('carries a generic preview and no track data, image or address', () => {
    const head = /<head>([\s\S]*?)<\/head>/.exec(LISTENER_PAGE)![1];
    expect(head).toContain('<meta property="og:title" content="Live Radio">');
    expect(head).toContain('<meta property="og:description"');
    expect(head).not.toMatch(/og:(image|url)/);
    expect(head).not.toMatch(/\/listen\/(?!icon\.)/); // the icon is public, the secret address is not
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

  it('takes the colours of the cover, greys included, and goes back to the default when there is no picture', async () => {
    await open({ live: true, name: 'Radio', title: 'Song', art: true, track: 7, listeners: 1 });
    const art = document.getElementById('art') as HTMLImageElement;
    const show = (...parts: [number, number, number, number][]) => {
      const data = parts.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat());
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage: () => undefined,
        getImageData: () => ({ data: Uint8ClampedArray.from(data) }),
      } as never);
      art.dispatchEvent(new Event('load'));
    };
    const rgb = (name: string) => {
      const hex = document.body.style.getPropertyValue(name);
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    };

    show([0, 0, 255, 2304]);
    const [r, g, b] = rgb('--c2');
    expect(b).toBeGreaterThan(Math.max(r, g) * 2);
    expect(Math.max(...rgb('--c2'))).toBeLessThan(200); // dark enough for light text

    show([128, 128, 128, 2304]); // a grey cover gives a grey page, not a made-up colour
    const grey = rgb('--c2');
    expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(3);

    // Two colours stay two colours instead of averaging into a third; a few stray pixels are ignored.
    show([220, 20, 20, 1500], [20, 180, 40, 780], [0, 0, 255, 24]);
    const [main, second] = [rgb('--c2'), rgb('--c3')];
    expect(main[0]).toBeGreaterThan(main[1] * 2);
    expect(second[1]).toBeGreaterThan(second[0] * 2);
    for (const name of ['--c1', '--c2', '--c3']) expect(rgb(name)[2]).toBeLessThan(100);
    // The play button takes the strongest colour, brighter than the page behind it.
    expect(Math.max(...rgb('--a1'))).toBeGreaterThan(Math.max(...rgb('--c2')));

    art.dispatchEvent(new Event('error')); // art that fails to load puts the default back
    expect(document.body.style.getPropertyValue('--c2')).toBe('');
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

describe('listener page, settings', () => {
  const live = { live: true, name: 'Radio', title: 'Song', art: true, track: 3, listeners: 1 };
  const gear = () => document.getElementById('settings-btn') as HTMLButtonElement;
  const panel = () => document.getElementById('settings') as HTMLElement;
  const box = (id: string) => document.getElementById(id) as HTMLInputElement;
  const tintTo = (r: number, g: number, b: number) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => ({ data: Uint8ClampedArray.from(Array.from({ length: 576 }, () => [r, g, b, 255]).flat()) }),
    } as never);
    document.getElementById('art')!.dispatchEvent(new Event('load'));
  };

  it('opens from the button as a dialog, holds focus, and closes with Escape, the cross or the backdrop', async () => {
    await open(live);
    expect(panel().hidden).toBe(true);
    expect(gear().getAttribute('aria-label')).toBe('Settings');
    gear().focus();
    gear().click();
    expect(panel().hidden).toBe(false);
    expect(gear().getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[role=dialog]')!.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(document.getElementById('settings-close'));

    // Tab stays inside: from the last control it wraps to the first
    const items = [...panel().querySelectorAll<HTMLElement>('button, input')].filter((el) => !el.closest('[hidden]'));
    items[items.length - 1].focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    items[items.length - 1].dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items[0]);

    panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(gear()); // focus goes back to where it was
    gear().click();
    document.getElementById('settings-close')!.click();
    expect(panel().hidden).toBe(true);
    gear().click();
    panel().click(); // the dark area around the card
    expect(panel().hidden).toBe(true);
    expect(document.body.classList.contains('modal')).toBe(false);
  });

  it('holds the keep-screen-on option, and says so when the browser cannot', async () => {
    await open(live);
    expect(panel().contains(document.getElementById('keep'))).toBe(true);
    expect(document.getElementById('keep')!.hidden).toBe(true); // jsdom has no wake lock
    expect(document.getElementById('keep-none')!.hidden).toBe(false);
  });

  it('turns the cover colours off and on, and remembers the choice', async () => {
    await open(live);
    expect(box('colours').checked).toBe(true);
    tintTo(0, 0, 255);
    const blue = document.body.style.getPropertyValue('--c1');
    expect(blue).toMatch(/^#/);
    box('colours').checked = false;
    box('colours').dispatchEvent(new Event('change'));
    expect(document.body.style.getPropertyValue('--c1')).toBe('');
    expect(localStorage.getItem('pref-colours')).toBe('0');
    tintTo(255, 0, 0); // a new song while they are off: still the plain look
    expect(document.body.style.getPropertyValue('--c1')).toBe('');
    box('colours').checked = true;
    box('colours').dispatchEvent(new Event('change'));
    expect(document.body.style.getPropertyValue('--c1')).toMatch(/^#/);
    expect(document.body.style.getPropertyValue('--c1')).not.toBe(blue); // the newest cover, no new picture needed
    vi.restoreAllMocks();

    localStorage.setItem('pref-colours', '0');
    await open(live);
    expect(box('colours').checked).toBe(false);
    tintTo(0, 0, 255);
    expect(document.body.style.getPropertyValue('--c1')).toBe('');
    vi.restoreAllMocks();
  });

  it('reduces motion on request, follows the phone by default, and lets the listener overrule it', async () => {
    await open(live);
    expect(box('calm').checked).toBe(false);
    box('calm').checked = true;
    box('calm').dispatchEvent(new Event('change'));
    expect(document.body.classList.contains('calm')).toBe(true);
    expect(localStorage.getItem('pref-calm')).toBe('1');
    box('calm').checked = false;
    box('calm').dispatchEvent(new Event('change'));
    expect(document.body.classList.contains('calm')).toBe(false);

    // a phone set to reduce motion starts calm; choosing motion adds the class that switches the style rule off
    localStorage.clear();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => undefined }));
    await open(live);
    expect(box('calm').checked).toBe(true);
    box('calm').checked = false;
    box('calm').dispatchEvent(new Event('change'));
    expect(document.body.classList.contains('motion')).toBe(true);
    expect(localStorage.getItem('pref-calm')).toBe('0');
  });

  it('forgets the nickname and every setting on this device, and says what to do next', async () => {
    for (const [k, v] of Object.entries({
      keepAwake: '1',
      nickname: 'Sam',
      'pref-quality': '32',
      'pref-colours': '0',
      'pref-calm': '1',
      listenerKey: 'a'.repeat(32),
      other: 'x',
    }))
      localStorage.setItem(k, v);
    await open(live);
    expect(box('colours').checked).toBe(false);
    document.getElementById('forget')!.click();
    expect(Object.keys(localStorage)).toEqual(['other']); // only this page's own keys
    expect(document.querySelector<HTMLInputElement>('input[name=quality]:checked')!.value).toBe('auto');
    expect(box('colours').checked).toBe(true);
    expect(box('calm').checked).toBe(false);
    expect(text('forgot')).toMatch(/forgotten your nickname and settings/);
  });
});

describe('listener page, quality', () => {
  const MINUTE = 60_000;
  let now = 0;
  let room = true;
  let track = 1;
  const audio = () => document.getElementById('audio') as HTMLAudioElement;
  const playing = () => /\/?([^/]*mp3)\?/.exec(audio().getAttribute('src') ?? '')?.[1];
  const choice = (value: string) => document.querySelector<HTMLInputElement>(`input[name=quality][value="${value}"]`)!;
  const pick = (value: string) => {
    choice(value).click(); // as a person would: a choice that is already ticked does nothing
    expect(choice(value).checked).toBe(true);
  };
  /** Where the player is: it moves with the clock, except while the music has stopped. */
  let frozenAt: number | undefined;
  const hear = (type: string) => {
    if (type === 'waiting') frozenAt = now / 1000;
    if (type === 'playing') frozenAt = undefined;
    audio().dispatchEvent(new Event(type));
  };
  const pass = async (ms: number) => {
    now += ms;
    await vi.advanceTimersByTimeAsync(ms);
  };
  /** The music stops, the page tests the connection, and the music goes on. */
  const hiccup = async () => {
    hear('waiting');
    await vi.advanceTimersByTimeAsync(0);
    hear('playing');
  };

  const listen = async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
    HTMLMediaElement.prototype.pause = vi.fn();
    HTMLMediaElement.prototype.load = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => frozenAt ?? now / 1000);
    const status = () => ({ live: true, name: 'Radio', title: 'Song', track, listeners: 1 });
    await open(status());
    vi.mocked(fetch).mockImplementation(async (url) => {
      if (!String(url).includes('.probe')) return new Response(JSON.stringify(status()));
      if (!room) throw new Error('too slow');
      return new Response(new Uint8Array(48 * 1024));
    });
    document.getElementById('play')!.click();
    await vi.advanceTimersByTimeAsync(0);
    hear('playing');
  };

  beforeEach(() => {
    [now, room, track, frozenAt] = [1000, true, 1, undefined];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('plays the best level by default, changes at once when told to, and remembers it', async () => {
    await listen();
    expect(playing()).toBe('.mp3');
    expect(choice('auto').checked).toBe(true);
    pick('32');
    expect(playing()).toMatch(/\.32\.mp3$/);
    expect(localStorage.getItem('pref-quality')).toBe('32');
    hear('playing');
    expect(text('level-now')).toBe('Now: Low (32 kbps, MP3)');

    await listen();
    expect(choice('32').checked).toBe(true);
    pick('128');
    expect(playing()).toBe('.mp3');
    pick('32');
    expect(playing()).toMatch(/\.32\.mp3$/);
    pick('auto'); // goes on as it is, and works its way up
    expect(playing()).toMatch(/\.32\.mp3$/);
  });

  it('goes down when the music keeps stopping on a slow connection', async () => {
    await listen();
    room = false;
    await hiccup();
    expect(playing()).not.toContain('64'); // once can happen to anyone
    await pass(2 * MINUTE);
    await hiccup();
    expect(playing()).not.toContain('64'); // the first one is long ago
    await pass(10_000);
    await hiccup();
    expect(playing()).toMatch(/\.64\.mp3$/);
    hear('playing');
    hear('waiting'); // one long stop is enough
    hear('timeupdate'); // sent by Chrome although nothing plays
    await pass(7000);
    expect(playing()).toMatch(/\.32\.mp3$/);
    hear('playing');
    await hiccup();
    await hiccup();
    expect(playing()).toMatch(/\.32\.mp3$/); // nothing lower
  });

  it('stays when the station paused and not the connection, or when the listener chose the level', async () => {
    await listen();
    for (let i = 0; i < 4; i++) await hiccup();
    expect(playing()).not.toContain('64');
    room = false;
    pick('128');
    for (let i = 0; i < 4; i++) await hiccup();
    expect(playing()).not.toContain('64');
  });

  it('connects again when the connection ends, but stays off when the listener paused it elsewhere', async () => {
    await listen();
    const ended = vi.spyOn(audio(), 'ended', 'get').mockReturnValue(true);
    hear('pause'); // browsers send both, in this order
    hear('ended');
    expect(text('msg')).toBe('Reconnecting...');
    ended.mockReturnValue(false);
    await pass(1000);
    expect(playing()).toBe('.mp3');
    hear('playing');
    hear('pause'); // lock screen, headphones
    await pass(15_000);
    expect(audio().getAttribute('src')).toBeNull();
  });

  it('starts the music again when the browser has stopped without saying so', async () => {
    await listen();
    const before = audio().getAttribute('src');
    frozenAt = now / 1000;
    for (let i = 0; i < 14; i++) await pass(1000);
    expect(audio().getAttribute('src')).toBe(before);
    for (let i = 0; i < 4; i++) await pass(1000);
    expect(audio().getAttribute('src')).not.toBe(before);
  });

  it('connects at once when the music runs out after a change of network', async () => {
    await listen();
    const connections = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    window.dispatchEvent(new Event('online'));
    await pass(3000);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(connections); // what is in hand plays on
    hear('waiting');
    await pass(300);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(connections + 1);
  });

  it('keeps playing and reconnecting when the page cannot get the station details', async () => {
    await listen();
    vi.mocked(fetch).mockRejectedValue(new Error('no line'));
    await pass(5000);
    expect(text('status')).toBe('1 listening'); // once can happen to anyone
    await pass(5000);
    expect(text('status')).toBe('Cannot reach the stream');
    expect(audio().getAttribute('src')).not.toBeNull();
    const ended = vi.spyOn(audio(), 'ended', 'get').mockReturnValue(true);
    hear('ended');
    ended.mockReturnValue(false);
    await pass(300);
    expect(playing()).toBe('.mp3');
  });

  it('connects anew when the app was restarted and the old connection hangs', async () => {
    await listen();
    const restart = (run: string) =>
      vi
        .mocked(fetch)
        .mockImplementation(
          async () => new Response(JSON.stringify({ live: true, run, name: 'Radio', title: 'Song', track, listeners: 1 })),
        );
    const plays = () => vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    restart('a');
    await pass(5000);
    const before = plays();
    restart('b');
    await pass(5000);
    expect(plays()).toBe(before); // what is in hand plays on
    hear('waiting');
    await pass(300);
    expect(plays()).toBe(before + 1);
    hear('waiting'); // silent already when the page learns of it
    restart('c');
    await pass(5000);
    await pass(300);
    expect(plays()).toBe(before + 2);
  });

  it('does not sit out a long wait once the server is back', async () => {
    await listen();
    const answer = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockRejectedValue(new Error('restarting'));
    hear('waiting');
    for (let i = 0; i < 5; i++) {
      hear('error'); // refused again and again: the waits get longer
      await pass(2000);
    }
    vi.mocked(fetch).mockImplementation(answer);
    hear('error');
    expect(audio().getAttribute('src')).toBeNull();
    await pass(5000);
    expect(playing()).toBe('.mp3');
  });

  const browserBy = (vendor: string) => Object.create(navigator, { vendor: { value: vendor } });

  it('plays Opus at the lower levels where the browser can, and MP3 where it cannot or will not start', async () => {
    const can = vi.fn((type: string): CanPlayTypeResult => (type.includes('opus') ? 'probably' : ''));
    HTMLMediaElement.prototype.canPlayType = can;
    vi.stubGlobal('navigator', browserBy('Google Inc.'));
    const src = () => audio().getAttribute('src') ?? '';
    const now = () => document.getElementById('level-now')!.textContent;
    await listen();
    expect(playing()).toBe('.mp3'); // the best level has only the one
    expect(now()).toBe('Now: High (128 kbps, MP3)');
    pick('32');
    expect(src()).toContain('.32.ogg?');
    expect(now()).toBe('Now: Low (32 kbps, Opus)');
    hear('playing');
    for (let i = 0; i < 4; i++) {
      hear('error');
      await pass(4100);
    }
    expect(src()).toContain('.32.mp3?');
    expect(now()).toBe('Now: Low (32 kbps, MP3)');

    vi.stubGlobal('navigator', browserBy('Apple Computer, Inc.'));
    await listen();
    expect(src()).toContain('.32.mp3?');
    location.hash = '#opus';
    window.dispatchEvent(new Event('hashchange')); // typed into the address of a page that is already open
    expect(src()).toContain('.32.ogg?');
    expect(now()).toBe('Now: Low (32 kbps, Opus)');
    await listen();
    expect(src()).toContain('.32.ogg?');
    location.hash = '';
    can.mockReturnValue('');
    vi.stubGlobal('navigator', browserBy('Google Inc.'));
    await listen();
    expect(src()).toContain('.32.mp3?');
  });

  it('goes up at a new track after a calm spell if there is room, and waits longer after a try that failed', async () => {
    await listen();
    const sink = async () => {
      room = false;
      await hiccup();
      await hiccup();
      hear('playing');
      room = true;
    };
    const newTrack = async () => {
      track++;
      await pass(5000);
      hear('playing');
    };
    await sink();
    expect(playing()).toMatch(/\.64\.mp3$/);
    await pass(MINUTE);
    await newTrack();
    expect(playing()).toMatch(/\.64\.mp3$/); // too soon
    await pass(2 * MINUTE);
    expect(playing()).toMatch(/\.64\.mp3$/); // calm, but in the middle of a song
    room = false;
    await newTrack();
    expect(playing()).toMatch(/\.64\.mp3$/); // no room: the calm is counted anew
    room = true;
    await pass(3 * MINUTE);
    await newTrack();
    expect(playing()).not.toContain('64');

    await sink(); // the better level did not hold
    expect(playing()).toMatch(/\.64\.mp3$/);
    await pass(4 * MINUTE);
    await newTrack();
    expect(playing()).toMatch(/\.64\.mp3$/); // 3 minutes are no longer enough
    await pass(2 * MINUTE);
    await newTrack();
    expect(playing()).not.toContain('64');
  });
});

describe('listener page icon', () => {
  it('is linked, and the copy served to listeners matches the app icon', () => {
    expect(LISTENER_PAGE).toContain('href="/listen/icon.svg"');
    expect(LISTENER_PAGE).toContain('href="/listen/icon.png"');
    expect(ICON_SVG.trim()).toBe(readFileSync('public/favicon.svg', 'utf8').replace(/\r\n/g, '\n').trim());
    expect(ICON_PNG.equals(readFileSync('public/apple-touch-icon.png'))).toBe(true);
  });
});
