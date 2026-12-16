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

  it('joins the room: reactions are sent by number, shown with the sender, and names are kept', async () => {
    const sources: FakeSource[] = [];
    class FakeSource {
      handlers: Record<string, (e: { data: string }) => void> = {};
      constructor() {
        sources.push(this);
      }
      addEventListener(kind: string, fn: (e: { data: string }) => void) {
        this.handlers[kind] = fn;
      }
      emit(kind: string, data: unknown) {
        this.handlers[kind]({ data: JSON.stringify(data) });
      }
    }
    vi.stubGlobal('EventSource', FakeSource);
    localStorage.setItem('nick', 'Sam');
    await open({ live: true, name: 'Radio', title: 'Song', track: 1, listeners: 1 });
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('#react button')];
    expect(buttons).toHaveLength(6);
    expect(buttons.every((b) => b.disabled)).toBe(true); // not until the room says hello
    expect((document.getElementById('nick') as HTMLInputElement).value).toBe('Sam');

    const fetchMock = vi.mocked(fetch);
    sources[0].emit('hello', { id: 'abc', reactions: 6 });
    expect(buttons.every((b) => !b.disabled)).toBe(true);
    const posted = () =>
      fetchMock.mock.calls
        .filter(([, init]) => init?.method === 'POST')
        .map(([url, init]) => [String(url), JSON.parse(String(init!.body))]);
    expect(posted()).toContainEqual([expect.stringMatching(/\.name$/), { id: 'abc', name: 'Sam' }]);

    buttons[1].click();
    expect(posted()).toContainEqual([expect.stringMatching(/\.react$/), { id: 'abc', e: 1 }]);

    sources[0].emit('presence', { here: 5, names: ['Sam', 'Ann'] });
    expect(text('here')).toBe('Sam, Ann and 3 more here');
    sources[0].emit('presence', { here: 1, names: [] });
    expect(text('here')).toBe('1 here');

    sources[0].emit('reaction', { e: 2, n: '<b>Ann</b>' });
    const floater = document.querySelector('#floaters .fl')!;
    expect(floater.querySelector('small')!.textContent).toBe('<b>Ann</b>');
    expect(floater.querySelector('b')).toBeNull(); // text, never markup
    sources[0].emit('reaction', { e: 99, n: '' }); // a number the page does not know is ignored
    expect(document.querySelectorAll('#floaters .fl')).toHaveLength(1);

    sources[0].emit('error', {});
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });
});
