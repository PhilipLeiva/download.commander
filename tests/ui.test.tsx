// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import MediaPlayer from '../components/MediaPlayer';
import { mediaType } from '../lib/media';
import userEvent from '@testing-library/user-event';
import App from '../App';
import Checkbox from '../components/Checkbox';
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

describe('MediaPlayer', () => {
  it('uses an audio element for music, a video element for video, and offers a download if playback fails', async () => {
    const { rerender } = render(<MediaPlayer path="a/song.mp3" onClose={() => {}} />);
    const audio = document.querySelector('audio')!;
    expect(audio.getAttribute('src')).toBe('/api/media?path=a%2Fsong.mp3');
    expect(document.querySelector('video')).toBeNull();
    fireEvent.error(audio);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('link', { name: /download it/i }).getAttribute('href')).toBe('/api/file?path=a%2Fsong.mp3');
    rerender(<MediaPlayer path="clip.mp4" onClose={() => {}} />);
    expect(document.querySelector('video')).not.toBeNull();
  });
  it('knows which files it may play', () => {
    expect(mediaType('x/Song.MP3')).toBe('audio/mpeg');
    expect(mediaType('page.html')).toBeUndefined();
    expect(mediaType('image.svg')).toBeUndefined();
    expect(mediaType('noext')).toBeUndefined();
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
    expect(screen.getByText(/Recent \(1\)/)).toBeTruthy();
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

  it('with a container it explains copy versus Run here and tags the settings that Run here ignores', async () => {
    serve();
    const user = userEvent.setup();
    render(<App />);
    expect((await screen.findAllByText(/Container connected/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Copy it to your own terminal/)).toBeTruthy();
    expect(screen.getByText('2. Run here, inside the container')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Settings/ }));
    expect(await screen.findByText(/You are connected to your container/)).toBeTruthy();
    expect(screen.getAllByText(/copied command only/).length).toBeGreaterThanOrEqual(5);
  });
});
