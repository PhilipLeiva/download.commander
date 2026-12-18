// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import FileList from '../components/FileList';
import PlaylistSection from '../components/PlaylistSection';
import { usePlaylists } from '../hooks/usePlaylists';
import LocalLibrary from '../components/LocalLibrary';
import { useLocalFiles } from '../hooks/useLocalFiles';
import { serverStorage } from '../lib/playlistStore';
import PlayerBar from '../components/PlayerBar';
import { trackFromFile, usePlayer } from '../hooks/usePlayer';
import { mediaType } from '../lib/media';
import userEvent from '@testing-library/user-event';
import App from '../App';
import Checkbox from '../components/Checkbox';
import InstallExtension from '../components/InstallExtension';
import ErrorBoundary from '../components/ErrorBoundary';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // No container server in tests: the run panel's health check fails and the panel stays hidden.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Checkbox', () => {
  it('toggles with the keyboard and by clicking its label', async () => {
    const onChange = vi.fn();
    render(<Checkbox checked={false} onChange={onChange} label="Add Metadata" />);
    const box = screen.getByRole('checkbox', { name: 'Add Metadata' });
    box.focus();
    await userEvent.keyboard(' ');
    await userEvent.click(screen.getByText('Add Metadata'));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(true);
  });
  it('does not fire when disabled', async () => {
    const onChange = vi.fn();
    render(<Checkbox checked={false} onChange={onChange} label="X" disabled />);
    await userEvent.click(screen.getByText('X'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('PlayerBar', () => {
  const Harness = () => {
    const player = usePlayer();
    return (
      <>
        <button onClick={() => player.play(['a/one.mp3', 'a/two.mp3', 'clip.mp4'].map(trackFromFile), 0)}>start</button>
        <PlayerBar player={player} />
      </>
    );
  };
  const media = () => document.querySelector<HTMLMediaElement>('audio, video')!;

  it('plays through the queue, keeping one element per kind, and offers a download when playback fails', async () => {
    render(<Harness />);
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
    await userEvent.click(screen.getByText('start'));
    const audio = media();
    expect(audio.getAttribute('src')).toBe('/api/media?path=a%2Fone.mp3');
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.ended(audio);
    expect(media()).toBe(audio);
    expect(audio.getAttribute('src')).toBe('/api/media?path=a%2Ftwo.mp3');
    fireEvent.error(audio);
    expect(screen.getByRole('link', { name: /download it/i }).getAttribute('href')).toBe('/api/file?path=a%2Ftwo.mp3');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(media().tagName).toBe('VIDEO');
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /^Queue \(3\/3\)/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove clip from queue' }));
    expect(media().getAttribute('src')).toBe('/api/media?path=a%2Ftwo.mp3');
    await userEvent.click(screen.getByRole('button', { name: 'Clear queue' }));
    expect(document.querySelector('audio, video')).toBeNull();
  });
  it('shows tags and cover art, and saves only the fields that changed', async () => {
    const reply = (tags: object) => ({ ok: true, json: async () => ({ tags, hasArtwork: true }) });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ title: 'Real Title', artist: 'Someone', genre: 'Jazz' }))
      .mockResolvedValue(reply({ title: 'Real Title', artist: 'Someone Else', genre: 'Jazz' }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    expect(await screen.findByText('Real Title')).toBeTruthy();
    expect(screen.getByText('Someone · Jazz')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByRole('img', { name: 'Cover art' }).getAttribute('src')).toBe('/api/artwork?path=a%2Fone.mp3');
    const save = screen.getByRole('button', { name: 'Save to file' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await userEvent.clear(screen.getByLabelText('Artist'));
    await userEvent.type(screen.getByLabelText('Artist'), 'Someone Else');
    await userEvent.click(save);
    expect(await screen.findByRole('status')).toBeTruthy();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST');
    expect(JSON.parse(post![1].body)).toEqual({ tags: { artist: 'Someone Else' } });
  });
  it('offers lyrics only for a track that has them, and can open them by itself', async () => {
    const reply = (tags: object) => ({ ok: true, json: async () => ({ tags, hasArtwork: false }) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply({ title: 'Song', lyrics: 'First line\nSecond <b>line</b>' })));
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(await screen.findByRole('button', { name: 'Lyrics' }));
    const words = screen.getByLabelText('Lyrics', { selector: 'div' });
    expect([...words.querySelectorAll('p')].map((l) => l.textContent)).toEqual(['First line', 'Second <b>line</b>']);
    expect(words.querySelector('b')).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Open lyrics when a track has them' }));
    expect(window.localStorage.getItem('dlc.lyrics.auto')).toBe('1');
    window.localStorage.removeItem('dlc.lyrics.auto');
  });
  it('follows a timed .lrc file beside the track, jumps on click, and can save the words into the file', async () => {
    const lrc = '[ar:Someone]\n[00:01.00]First line\n[00:05.50]Second line';
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.startsWith('/api/lyrics')) return { ok: true, json: async () => ({ kind: 'lrc', name: 'one.lrc', text: lrc }) };
      const lyrics = init?.method === 'POST' ? 'First line\nSecond line' : undefined;
      return { ok: true, json: async () => ({ tags: { title: 'Song', ...(lyrics && { lyrics }) }, hasArtwork: false }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(await screen.findByRole('button', { name: 'Lyrics' }));
    await userEvent.click(screen.getByRole('button', { name: 'Second line' }));
    expect((document.querySelector('audio, video') as HTMLMediaElement).currentTime).toBe(5.5);
    await userEvent.click(screen.getByRole('button', { name: 'Save into the file' }));
    expect(await screen.findByText('Saved into the file.')).toBeTruthy();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')!;
    expect(JSON.parse((post[1] as { body: string }).body)).toEqual({ tags: { lyrics: 'First line\nSecond line' } });
  });
  it('lays plain lyrics out one paragraph per line, each choosing its own direction, whatever the line breaks', async () => {
    const lyrics = 'مرحبا بك\r\nHello\r\n\r\nשלום';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tags: { title: 'Song', lyrics }, hasArtwork: false }) }),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(await screen.findByRole('button', { name: 'Lyrics' }));
    const lines = [...screen.getByLabelText('Lyrics', { selector: 'div' }).querySelectorAll('p')];
    expect(lines.map((p) => p.textContent)).toEqual(['مرحبا بك', 'Hello', '', 'שלום']);
    expect(lines.every((p) => p.getAttribute('dir') === 'auto')).toBe(true);
  });
  it('finds lyrics online, fills the box for review, and can save the timed version as an .lrc file', async () => {
    const found = {
      candidates: [
        {
          source: 'LRCLIB',
          title: 'Song',
          artist: 'Band',
          album: 'LP',
          duration: 200,
          plain: 'one\ntwo',
          synced: '[00:01.00]one\n[00:02.00]two',
          titleMatches: true,
          artistMatches: true,
          durationMatches: true,
        },
        {
          source: 'LRCLIB',
          title: 'Song (Live)',
          artist: 'Band',
          plain: 'live',
          titleMatches: false,
          artistMatches: true,
          durationMatches: false,
        },
      ],
      unavailable: false,
    };
    const fetchMock = vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (url.startsWith('/api/lyrics-lookup')) return { ok: true, json: async () => found };
      if (url.startsWith('/api/lyrics') && init?.method === 'POST')
        return { ok: true, status: 201, json: async () => ({ name: 'one.lrc' }) };
      if (url.startsWith('/api/lyrics')) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => ({ tags: { title: 'Song', artist: 'Band' }, hasArtwork: false }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(await screen.findByRole('button', { name: 'Details' }));
    await userEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    const list = await screen.findByRole('list', { name: 'Lyrics results' });
    expect(list.textContent).toContain('Different title');
    // Each card takes its direction from its own title, so Arabic and Hebrew songs get a mirrored, right-aligned card.
    expect([...list.querySelectorAll('li')].every((li) => li.getAttribute('dir') === 'auto')).toBe(true);
    const lookup = fetchMock.mock.calls.find((c) => c[0] === '/api/lyrics-lookup')!;
    expect(JSON.parse(lookup[1]!.body!)).toMatchObject({ artist: 'Band', title: 'Song' });
    await userEvent.click(screen.getByRole('button', { name: 'Save the timed lyrics of Song by Band as a .lrc file' }));
    expect(await screen.findByText(/as an .lrc file/)).toBeTruthy();
    const saved = fetchMock.mock.calls.find((c) => c[0].startsWith('/api/lyrics?') && c[1]?.method === 'POST')!;
    expect(JSON.parse(saved[1]!.body!)).toEqual({ lrc: '[00:01.00]one\n[00:02.00]two' });
    await userEvent.click(screen.getByRole('button', { name: 'Find lyrics' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Use the lyrics of Song by Band' }));
    expect((screen.getByLabelText('Lyrics', { selector: 'textarea' }) as HTMLTextAreaElement).value).toBe('one\ntwo');
    expect((screen.getByRole('button', { name: 'Save to file' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('shows tag lookup results as cards that follow the direction of their title, and fills the form from one', async () => {
    const found = {
      candidates: [
        {
          source: 'MusicBrainz',
          tags: { title: 'زيديني عشقا', artist: 'كاظم الساهر', album: 'مدرسة الحب' },
          titleMatches: true,
          artistMatches: true,
        },
        {
          source: 'Apple',
          tags: { title: 'Zeidini Ishqan', artist: 'Kadim Al Sahir', album: 'Madrasat Al Hob' },
          titleMatches: false,
          artistMatches: false,
        },
      ],
      unavailable: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/lookup')
          ? { ok: true, json: async () => found }
          : { ok: true, json: async () => ({ tags: { title: 'Song', artist: 'Band' }, hasArtwork: false }) },
      ),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(await screen.findByRole('button', { name: 'Details' }));
    await userEvent.click(screen.getByRole('button', { name: 'Look up tags' }));
    const cards = [...(await screen.findByRole('list', { name: 'Lookup results' })).querySelectorAll('li')];
    expect(cards).toHaveLength(2);
    // `auto` picks each card's direction from its title: the Arabic one mirrors, the Latin one does not (a browser decides, not jsdom).
    expect(cards.every((li) => li.getAttribute('dir') === 'auto')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Use زيديني عشقا from مدرسة الحب' }));
    expect((screen.getByLabelText('Artist') as HTMLInputElement).value).toBe('كاظم الساهر');
  });
  it('hides the lyrics button when the file has none', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tags: { title: 'Song' }, hasArtwork: false }) }));
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    expect(await screen.findByRole('button', { name: 'Details' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lyrics' })).toBeNull();
  });
  it('keeps the old cover on screen until the next one has loaded', async () => {
    const images: { src: string; onload?: () => void }[] = [];
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        constructor() {
          images.push(this);
        }
      },
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ tags: {}, hasArtwork: true }) }));
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(screen.getByRole('button', { name: 'Maximize player' }));
    const cover = () => screen.queryByRole('img', { name: 'Cover art' })?.getAttribute('src');
    const load = (track: string) => act(async () => images.find((i) => i.src.endsWith(`%2F${track}.mp3`))!.onload!());
    await waitFor(() => expect(images).toHaveLength(1));
    await load('one');
    expect(cover()).toBe('/api/artwork?path=a%2Fone.mp3');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(images).toHaveLength(2));
    expect(cover()).toBe('/api/artwork?path=a%2Fone.mp3');
    await load('two');
    expect(cover()).toBe('/api/artwork?path=a%2Ftwo.mp3');
  });
  it('reorders the queue with the arrows and by dragging, without restarting playback', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(screen.getByRole('button', { name: /^Queue \(/ }));
    const rows = () => within(screen.getByRole('list', { name: 'Queue' })).getAllByRole('listitem');
    const order = () => rows().map((li) => li.dataset.title);
    const src = media().getAttribute('src');
    await userEvent.click(screen.getByRole('button', { name: 'Move clip up' }));
    expect(order()).toEqual(['one', 'clip', 'two']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move clip up' }));
    const handle = rows()[0].querySelector('[title="Drag to reorder"]')!;
    fireEvent.pointerDown(handle, { button: 0, clientY: 10 });
    fireEvent.pointerMove(handle, { clientY: 122 }); // two rows down
    fireEvent.pointerUp(handle);
    expect(order()).toEqual(['clip', 'two', 'one']);
    expect(screen.getByRole('button', { name: 'Queue (3/3)' })).toBeTruthy();
    expect(media().getAttribute('src')).toBe(src);
  });
  it('minimizes and maximizes without restarting playback', async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    const audio = media();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Minimize player' }));
    expect(media()).toBe(audio);
    expect(audio.controls).toBe(false);
    expect(screen.queryByRole('button', { name: /^Queue \(/ })).toBeNull();
    fireEvent.play(audio);
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(pause).toHaveBeenCalled();
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Maximize player' }));
    expect(audio.controls).toBe(false); // the full window has its own controls
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Shuffle: off' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Repeat: off' }));
    expect(screen.getByRole('button', { name: 'Repeat: all' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Maximize player' })).toBeTruthy();
    expect(media()).toBe(audio);
  });
  it('switches between the queue and details, and Escape closes the panel before the full window', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    await userEvent.click(screen.getByRole('button', { name: 'Maximize player' }));
    await userEvent.click(screen.getByRole('button', { name: /^Queue \(/ }));
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.queryByRole('list', { name: 'Queue' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('tablist')).toBeNull());
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
  });
  it('knows which files it may play', () => {
    expect(mediaType('x/Song.MP3')).toBe('audio/mpeg');
    expect(mediaType('page.html')).toBeUndefined();
    expect(mediaType('image.svg')).toBeUndefined();
    expect(mediaType('noext')).toBeUndefined();
  });
});

describe('FileList', () => {
  const files = ['sets/one.mp3', 'notes.txt', 'clip.mp4'].map((path) => ({ path, size: 2_097_152, modified: 0 }));
  const Harness = () => {
    const player = usePlayer();
    return (
      <>
        <FileList files={files} player={player} />
        <output>{player.queue.tracks.map((t) => t.title).join()}</output>
      </>
    );
  };

  it('plays and queues media files, and only offers to save the others', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Play notes.txt' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Download notes.txt' }).getAttribute('href')).toBe('/api/file?path=notes.txt');
    await userEvent.click(screen.getByRole('button', { name: 'Play sets/one.mp3' }));
    expect(screen.getByRole('status').textContent).toBe('one,clip');
    expect(screen.getByText('In the player · MP3 · 2.0 MB · sets')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add clip.mp4 to queue' }));
    expect(screen.getByRole('status').textContent).toBe('one,clip,clip');
    expect(screen.getByRole('button', { name: 'Add clip.mp4 to queue' }).title).toBe('Added to queue');
  });
});

describe('ErrorBoundary', () => {
  it('shows the error instead of a blank page', () => {
    const Boom = () => {
      throw new Error('kaboom');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('kaboom')).toBeTruthy();
    expect(screen.getByRole('button', { name: /reset saved settings/i })).toBeTruthy();
  });
});

describe('App', () => {
  it('builds a command when a URL is pasted without any .env defaults', async () => {
    render(<App />);
    await userEvent.type(screen.getByLabelText('Media URL'), 'https://www.youtube.com/watch?v=abc&list=x');
    const code = document.querySelector('code')!;
    expect(code.textContent).toContain('yt-dlp -x --audio-format mp3');
    expect(code.textContent).toContain('watch?v=abc');
    expect(code.textContent).not.toContain('list=x');
  });

  it('keeps paths per target and labels every settings field', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /settings/i }));
    for (const label of [
      'Target Operating System',
      'Theme',
      'Gemini API Key',
      'yt-dlp Binary',
      'FFmpeg Path',
      'Output Path',
      'Output Template',
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    await userEvent.selectOptions(screen.getByLabelText('Target Operating System'), 'linux');
    const binary = screen.getByLabelText('yt-dlp Binary');
    await userEvent.clear(binary);
    await userEvent.type(binary, '/my/yt-dlp');
    await userEvent.selectOptions(screen.getByLabelText('Target Operating System'), 'mac');
    expect((screen.getByLabelText('yt-dlp Binary') as HTMLInputElement).value).not.toBe('/my/yt-dlp');
    await userEvent.selectOptions(screen.getByLabelText('Target Operating System'), 'linux');
    expect((screen.getByLabelText('yt-dlp Binary') as HTMLInputElement).value).toBe('/my/yt-dlp');
  });

  it('keeps the API key out of localStorage unless remembered', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /settings/i }));
    await userEvent.type(screen.getByLabelText('Gemini API Key'), 'k-secret');
    expect(JSON.stringify(localStorage)).not.toContain('k-secret');
    expect(sessionStorage.getItem('dl-commander-api-key')).toBe('k-secret');
    await userEvent.click(screen.getByRole('checkbox', { name: /remember the key/i }));
    expect(localStorage.getItem('dl-commander-api-key')).toBe('k-secret');
  });

  it('asks twice before resetting settings', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /settings/i }));
    await userEvent.selectOptions(screen.getByLabelText('Target Operating System'), 'linux');
    const reset = screen.getByRole('button', { name: 'Reset Defaults' });
    await userEvent.click(reset);
    expect(within(document.body).getByRole('button', { name: /click again to confirm/i })).toBeTruthy();
  });

  it('shows an inline error instead of an alert when the AI key is missing', async () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    render(<App />);
    await userEvent.type(screen.getByLabelText('Media URL'), 'https://vimeo.com/1');
    await userEvent.click(screen.getByRole('button', { name: /ai metadata/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Analyze URL' }));
    expect(screen.getByRole('alert').textContent).toMatch(/api key/i);
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('more options', () => {
  it('changes the generated command and flags invalid text', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Media URL'), 'https://example.com/v');
    await user.click(screen.getByRole('button', { name: /Video/ }));
    await user.click(screen.getByText('More options'));
    await user.selectOptions(screen.getByLabelText('Video quality'), '720');
    expect(document.querySelector('code')?.textContent).toContain('height<=720');
    const speed = screen.getByLabelText('Speed limit');
    await user.type(speed, 'fast');
    expect(speed.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('code')?.textContent).not.toContain('--limit-rate');
  });
  it('remembers a copied command in the recent list', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    await user.type(screen.getByLabelText('Media URL'), 'https://example.com/v');
    await user.click(screen.getByRole('button', { name: /Copy Command/ }));
    expect(screen.getByText(/History \(1\)/)).toBeTruthy();
  });
});

describe('responsible-use notice', () => {
  it('is on the page and the URL hint is not tied to one site', () => {
    render(<App />);
    expect(screen.getByText(/only builds/i).textContent).toMatch(/right to download/);
    expect(document.body.textContent).not.toMatch(/YouTube URL here/);
  });
});

describe('container-aware wording', () => {
  const health = {
    ok: true,
    authRequired: false,
    loggedIn: true,
    ytDlp: '2026.12.06',
    downloadDir: '/downloads',
    hostDownloadDir: './downloads',
    cookiesFile: false,
  };
  const serve = () =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/health')
          ? new Response(JSON.stringify(health), { headers: { 'content-type': 'application/json' } })
          : new Response('[]', { headers: { 'content-type': 'application/json' } }),
      ),
    );

  it('without a container the page says it only builds commands', async () => {
    render(<App />);
    expect(await screen.findByText(/only builds the command/i)).toBeTruthy();
    expect(screen.queryByText(/Container connected/)).toBeNull();
  });

  it('with a container it offers Run here or Copy to my terminal and tags the settings that Run here ignores', async () => {
    serve();
    const user = userEvent.setup();
    render(<App />);
    expect((await screen.findAllByText(/Container connected/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Copy to my terminal/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Run here ?The container/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Settings/ }));
    expect(await screen.findByText(/You are connected to your container/)).toBeTruthy();
    expect(screen.getAllByText(/copied command only/).length).toBeGreaterThanOrEqual(5);
  });
});

describe('download mode', () => {
  const health = { ok: true, authRequired: false, loggedIn: true, ytDlp: '2026.12.06', downloadDir: '/downloads', cookiesFile: false };
  const serve = () =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.startsWith('/api/health')
          ? new Response(JSON.stringify(health), { headers: { 'content-type': 'application/json' } })
          : new Response('[]', { headers: { 'content-type': 'application/json' } }),
      ),
    );
  const stored = () => JSON.parse(localStorage.getItem('dl-commander-config')!);

  it('shows only Run here at first, shows only the command after the switch, and remembers the choice', async () => {
    serve();
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await screen.findByText(/Run here \(in the container\)/);
    expect(screen.queryByRole('button', { name: /Copy Command/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Copy to my terminal/ }));
    expect(screen.getByRole('button', { name: /Copy Command/ })).toBeTruthy();
    expect(screen.queryByText(/Run here \(in the container\)/)).toBeNull();
    expect(screen.getByRole('button', { name: /Copy to my terminal/ }).getAttribute('aria-pressed')).toBe('true');
    await vi.waitFor(() => expect(stored().config.downloadMode).toBe('copy'));

    unmount();
    render(<App />);
    expect(await screen.findByRole('button', { name: /Copy Command/ })).toBeTruthy();
    expect(screen.queryByText(/Run here \(in the container\)/)).toBeNull();

    await user.click(screen.getByRole('button', { name: /^Run here ?The container/ }));
    expect(await screen.findByText(/Run here \(in the container\)/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy Command/ })).toBeNull();
  });

  it('has no switch and always shows the command without a container', async () => {
    render(<App />);
    expect(await screen.findByText(/only builds the command/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Copy Command/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy to my terminal/ })).toBeNull();
  });
});

describe('Notes', () => {
  it('saves what is typed in the browser and puts a link back in the URL box', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Notes' }));
    const box = await screen.findByRole('textbox', { name: 'Notes' });
    await vi.waitFor(() => expect((box as HTMLTextAreaElement).disabled).toBe(false));
    await userEvent.type(box, 'later: https://example.com/v');
    await vi.waitFor(() => expect(localStorage.getItem('dl-commander-notes')).toBe('later: https://example.com/v'), { timeout: 3000 });
    await userEvent.click(screen.getByRole('button', { name: 'Use https://example.com/v' }));
    expect(screen.getByDisplayValue('https://example.com/v')).toBeTruthy();
  });
});

describe('link passed in the address', () => {
  it('fills the URL box, removes it from the address and does not start anything', async () => {
    window.history.replaceState(null, '', `/#url=${encodeURIComponent('https://example.com/clip')}`);
    render(<App />);
    expect((screen.getByRole('textbox', { name: 'Media URL' }) as HTMLInputElement).value).toBe('https://example.com/clip');
    expect(window.location.hash).toBe('');
    expect(vi.mocked(fetch).mock.calls.every(([path]) => path === '/api/health')).toBe(true);
  });
});

describe('extension install button', () => {
  afterEach(() => vi.restoreAllMocks());
  const reply = (type: string) => vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'content-type': type }) });
  const asFirefox = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Gecko/20100101 Firefox/140.0');

  it('shows in Firefox when the server has the signed file', async () => {
    asFirefox();
    vi.stubGlobal('fetch', reply('application/x-xpinstall'));
    render(<InstallExtension />);
    const link = await screen.findByRole('link', { name: 'Install extension' });
    expect(link.getAttribute('href')).toBe('/send-to-housecast.xpi');
  });
  it('stays hidden without the file, or in another browser', async () => {
    const other = reply('application/x-xpinstall');
    vi.stubGlobal('fetch', other);
    render(<InstallExtension />);
    expect(other).not.toHaveBeenCalled();
    cleanup();
    asFirefox();
    vi.stubGlobal('fetch', reply('text/html'));
    render(<InstallExtension />);
    await act(async () => {});
    expect(screen.queryByRole('link', { name: 'Install extension' })).toBeNull();
  });
  it('always offers the bookmark, built for this address', async () => {
    vi.stubGlobal('fetch', reply('text/html'));
    render(<InstallExtension />);
    const link = await screen.findByText('Send to Housecast');
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('javascript:')).toBe(true);
    expect(href).toContain(JSON.stringify(window.location.origin));
    expect(href).toContain('/#url=');
  });
});

describe('playlists', () => {
  const Harness = () => {
    const player = usePlayer();
    const store = usePlaylists(serverStorage);
    const files = [{ path: 'a/one.mp3', size: 1, modified: 1 }];
    return (
      <>
        <FileList files={files} player={player} playlists={store} />
        {store.available && <PlaylistSection files={files} player={player} store={store} />}
      </>
    );
  };

  it('creates a playlist with a custom name, adds a file and renames it', async () => {
    let saved = { playlists: [] as unknown[], rev: 0 };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') saved = { ...JSON.parse(init.body as string), rev: saved.rev + 1 };
        return { ok: true, status: 200, json: async () => saved };
      }),
    );
    render(<Harness />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Playlist name' }), 'Road trip{Enter}');
    expect(await screen.findByRole('button', { name: 'Play playlist Road trip' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Add a/one.mp3 to a playlist' }));
    await userEvent.click(within(screen.getByRole('group')).getByRole('button', { name: 'Road trip' }));
    expect(await screen.findByText('1 file')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Rename Road trip' }));
    const box = screen.getByRole('textbox', { name: 'New name for Road trip' });
    await userEvent.clear(box);
    await userEvent.type(box, 'Commute{Enter}');
    expect(await screen.findByRole('button', { name: 'Play playlist Commute' })).toBeTruthy();
  });
});

describe('playlists without the container', () => {
  const Harness = () => <LocalLibrary local={useLocalFiles()} player={usePlayer()} />;

  it('keeps a playlist in the browser, and plays it once its file is opened again', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    const song = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    const first = render(<Harness />);
    await userEvent.upload(screen.getByLabelText('Open files'), song);
    await userEvent.click(screen.getByRole('button', { name: 'Add song.mp3 to a playlist' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'New playlist name' }), 'Mine{Enter}');
    await screen.findByRole('button', { name: 'Play playlist Mine' });
    first.unmount();

    render(<Harness />);
    const play = (await screen.findByRole('button', { name: 'Play playlist Mine' })) as HTMLButtonElement;
    expect(play.disabled).toBe(true);
    await userEvent.upload(screen.getByLabelText('Open files'), song);
    expect(play.disabled).toBe(false);
  });
  it('imports an M3U8 file', async () => {
    render(<Harness />);
    const file = new File(['#EXTM3U\n#PLAYLIST:From elsewhere\nmusic/a.mp3\n'], 'x.m3u8');
    await userEvent.upload(await screen.findByLabelText('Import M3U8'), file);
    expect(await screen.findByRole('button', { name: 'Play playlist From elsewhere' })).toBeTruthy();
  });
});

describe('main tabs', () => {
  it('switches between Download and Party and returns to the last one', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Party' }));
    expect(screen.queryByLabelText('Media URL')).toBeNull();
    expect(await screen.findByRole('region', { name: 'Your files' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Settings/ }));
    await user.click(screen.getByRole('button', { name: /Settings/ }));
    expect(screen.getByRole('button', { name: 'Party' }).getAttribute('aria-current')).toBe('page');

    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(screen.getByLabelText('Media URL')).toBeTruthy();
  });
});
