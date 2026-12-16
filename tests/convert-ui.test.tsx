// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PlayerBar from '../components/PlayerBar';
import { trackFromFile, usePlayer } from '../hooks/usePlayer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const Harness = () => {
  const player = usePlayer();
  return (
    <>
      <button onClick={() => player.play(['old/clip.mkv'].map(trackFromFile), 0)}>start</button>
      <PlayerBar player={player} />
    </>
  );
};
const media = () => document.querySelector<HTMLMediaElement>('audio, video')!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('play anyway', () => {
  it('offers to convert what the browser cannot play, shows progress, then plays the converted copy', async () => {
    const calls: string[] = [];
    const answers = [
      json({ state: 'running', percent: 0 }),
      json({ state: 'running', percent: 40 }),
      json({ state: 'done', percent: 100 }),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).startsWith('/api/convert')) {
          calls.push(`${init?.method} ${url}`);
          return answers.shift()!;
        }
        return json({ error: 'no tags' }, 404);
      }),
    );
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    expect(media().getAttribute('src')).toBe('/api/media?path=old%2Fclip.mkv');
    fireEvent.error(media());
    expect(screen.getByRole('alert').textContent).toMatch(/cannot play this file/);

    await userEvent.click(screen.getByRole('button', { name: 'Play anyway' }));
    expect(calls[0]).toBe('POST /api/convert?path=old%2Fclip.mkv');
    expect(await screen.findByText(/Converting so it plays here\.\.\. 0%/)).toBeTruthy();
    // the next look at the container's progress, and the one after
    expect(await screen.findByText(/40%/, undefined, { timeout: 3000 })).toBeTruthy();
    await vi.waitFor(() => expect(media().getAttribute('src')).toBe('/api/media?path=old%2Fclip.mkv&as=mp4'), { timeout: 4000 });
    expect(calls.slice(1).every((c) => c.startsWith('GET '))).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();

    // if even that fails, it says so and points at the download
    fireEvent.error(media());
    expect(screen.getByRole('alert').textContent).toMatch(/Even the converted copy/);
    expect(screen.queryByRole('button', { name: 'Play anyway' })).toBeNull();
    expect(screen.getByRole('link', { name: /download it/i })).toBeTruthy();
  }, 15_000);

  it('says why when the container refuses or fails, and lets the user try again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        String(url).startsWith('/api/convert')
          ? json({ error: 'Another file is being converted. Try again when it is done.' }, 429)
          : json({}, 404),
      ),
    );
    render(<Harness />);
    await userEvent.click(screen.getByText('start'));
    fireEvent.error(media());
    await userEvent.click(screen.getByRole('button', { name: 'Play anyway' }));
    expect(await screen.findByText(/Another file is being converted/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try converting again' })).toBeTruthy();
  });
});
